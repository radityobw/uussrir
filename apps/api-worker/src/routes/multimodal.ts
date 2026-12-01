import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import {
  ByokHttpOCRAdapter,
  ByokHttpSTTAdapter,
  LocalDeterministicOCRAdapter,
  LocalDeterministicSTTAdapter,
  type AdapterRegistry,
} from '@uussrir/adapters/worker';
import {
  applyOcrPiiHeaderMask,
  computeMultimodalRetentionExpiry,
  CreateOcrGradingJobSchema,
  createProblem,
  CreateSttGradingJobSchema,
  FinalizeGradingJobSchema,
  pseudonymizeStudentText,
  redactOcrPiiText,
  UpdateTranscriptSchema,
  type AppEnv,
} from '@uussrir/validators';
import { checkAndTrackAiBudget, resolveActiveByokProvider } from '../ai/byok-provider.js';
import type { WorkspaceStore } from '../store/types.js';
import { executeJob } from '../workers/job-executor.js';
import { problemJson, requireOwnerRole, requireSession } from './http.js';

export function registerMultimodalRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  const ocr = deps.adapters.ocr ?? new LocalDeterministicOCRAdapter();
  const stt = deps.adapters.stt ?? new LocalDeterministicSTTAdapter();

  app.get('/api/v1/grading/jobs', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const jt = c.req.query('jobType');
    const items = await deps.store.listGradingJobs(
      auth.user.workspaceId,
      jt === 'ocr_photo' || jt === 'stt_voice' ? jt : undefined
    );
    return c.json({ items });
  });

  app.post('/api/v1/grading/ocr/upload', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateOcrGradingJobSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Permintaan OCR Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa ID file artefak dan nomor halaman.',
        })
      );
    }

    const file = await deps.store.findFileById(auth.user.workspaceId, parsed.data.artifactFileId);
    if (!file) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ARTIFACT_FILE_NOT_FOUND',
          title: 'File Artefak OCR Tidak Ditemukan',
          detail: 'Unggah dan selesaikan validasi foto lembar jawaban terlebih dahulu.',
        })
      );
    }

    const fetched = await deps.adapters.storage.getObjectRange(
      file.storageKey,
      0,
      Math.max(0, file.sizeBytes - 1)
    );
    const rawBytes = fetched ?? new Uint8Array(file.sizeBytes);

    // UU PDP Privacy Mask: crop/scrub student header identity BEFORE external OCR
    const masked = applyOcrPiiHeaderMask({
      rawBytes,
      rawText: parsed.data.rawExtractedHint ?? file.extractedText ?? '',
      cropBox: parsed.data.cropBox,
      privacyMaskEnabled: parsed.data.privacyMaskEnabled,
      headerPiiValues: parsed.data.headerPiiValues,
      headerVisuallyMasked: parsed.data.headerVisuallyMasked,
    });

    const hasCustomOcr = Boolean(deps.adapters.ocr && !(deps.adapters.ocr instanceof LocalDeterministicOCRAdapter));
    let activeOcr = ocr;
    let engineMode: 'personal_ai' | 'school_default' = 'school_default';
    if (!hasCustomOcr && file.mimeType.toLowerCase().startsWith('image/')) {
      const activeProvider = await resolveActiveByokProvider(
        deps.store,
        deps.adapters,
        auth.user.workspaceId,
        deps.env.ENCRYPTION_MASTER_KEY
      );
      if (activeProvider) {
        const budget = await checkAndTrackAiBudget(
          deps.adapters,
          auth.user.workspaceId,
          deps.env.AI_DAILY_DEFAULT_BUDGET_USD,
          0.015
        );
        if (budget.allowed) {
          activeOcr = new ByokHttpOCRAdapter({
            provider: activeProvider.provider,
            apiKey: activeProvider.apiKey,
          });
          engineMode = 'personal_ai';
        }
      }
    }

    const ocrResult = await activeOcr.extractHandwriting({
      maskedBytes: masked.maskedBytes,
      mimeType: file.mimeType,
      hintText: masked.sanitizedText,
    });

    const safeExtractedText = parsed.data.privacyMaskEnabled
      ? pseudonymizeStudentText(redactOcrPiiText(ocrResult.text, parsed.data.headerPiiValues), {
        fullName: parsed.data.headerPiiValues?.studentName,
        studentCode: parsed.data.headerPiiValues?.studentCode,
      })
      : ocrResult.text;

    const sheetGroupId = parsed.data.sheetGroupId ?? randomUUID();
    const jobStatus = ocrResult.confidenceScore < 0.75 ? 'needs_review' : 'ready';
    const job = await deps.store.createGradingJob({
      workspaceId: auth.user.workspaceId,
      jobType: 'ocr_photo',
      sheetGroupId,
      pageOrder: parsed.data.pageOrder,
      artifactFileId: file.id,
      studentId: parsed.data.studentId ?? null,
      attemptId: null,
      questionId: null,
      gradeItemId: parsed.data.gradeItemId ?? null,
      piiMasked: masked.piiMasked,
      extractedText: safeExtractedText,
      confidenceScore: ocrResult.confidenceScore,
      status: jobStatus,
      retentionExpiresAt: computeMultimodalRetentionExpiry(),
    });

    return c.json(
      {
        job,
        ocrPayloadSanitizedText: masked.sanitizedText,
        lowConfidenceSpans: ocrResult.lowConfidenceSpans,
        engineMode,
      },
      201
    );
  });

  app.get('/api/v1/grading/ocr/groups/:sheetGroupId', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const sheetGroupId = c.req.param('sheetGroupId');
    const pages = await deps.store.listGradingJobsBySheetGroup(auth.user.workspaceId, sheetGroupId);
    const mergedText = pages
      .map((p) => `[Halaman ${p.pageOrder}] ${p.extractedText ?? ''}`.trim())
      .join('\n');
    const confs = pages.map((p) => p.confidenceScore ?? 1);
    const lowestConfidence = confs.length > 0 ? Math.min(...confs) : 1;

    return c.json({
      sheetGroupId,
      pages,
      mergedText,
      lowestConfidence,
      needsReview: pages.some((p) => p.status === 'needs_review') || lowestConfidence < 0.75,
    });
  });

  app.post('/api/v1/grading/stt/transcribe', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateSttGradingJobSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Permintaan Transkripsi STT Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa ID audio dan bahasa.',
        })
      );
    }

    // UU PDP Pasal 4 & Pasal 25: Verify voice_assessment consent before STT processing
    if (parsed.data.studentId) {
      const hasVoiceConsent = await deps.store.hasGrantedConsent(
        auth.user.workspaceId,
        parsed.data.studentId,
        'voice_assessment'
      );
      if (!hasVoiceConsent) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'VOICE_CONSENT_REQUIRED',
            title: 'Persetujuan Rekaman Suara Diperlukan (UU PDP)',
            detail: 'Siswa ini belum memiliki persetujuan aktif untuk pemrosesan audio/STT.',
          })
        );
      }
    }

    const file = await deps.store.findFileById(auth.user.workspaceId, parsed.data.artifactFileId);
    if (!file) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ARTIFACT_FILE_NOT_FOUND',
          title: 'File Audio Tidak Ditemukan',
          detail: 'Berkas rekaman suara tidak ditemukan.',
        })
      );
    }

    const fetched = await deps.adapters.storage.getObjectRange(
      file.storageKey,
      0,
      Math.max(0, file.sizeBytes - 1)
    );
    const audioBytes = fetched ?? new Uint8Array(file.sizeBytes);

    const hasCustomStt = Boolean(deps.adapters.stt && !(deps.adapters.stt instanceof LocalDeterministicSTTAdapter));
    let activeStt = stt;
    let engineMode: 'personal_ai' | 'school_default' = 'school_default';
    if (!hasCustomStt) {
      const activeProvider = await resolveActiveByokProvider(
        deps.store,
        deps.adapters,
        auth.user.workspaceId,
        deps.env.ENCRYPTION_MASTER_KEY
      );
      if (
        activeProvider &&
        (activeProvider.provider === 'openai' ||
          activeProvider.provider === 'gemini' ||
          activeProvider.provider === 'local')
      ) {
        const budget = await checkAndTrackAiBudget(
          deps.adapters,
          auth.user.workspaceId,
          deps.env.AI_DAILY_DEFAULT_BUDGET_USD,
          0.015
        );
        if (budget.allowed) {
          activeStt = new ByokHttpSTTAdapter({
            provider: activeProvider.provider,
            apiKey: activeProvider.apiKey,
          });
          engineMode = 'personal_ai';
        }
      }
    }

    const sttResult = await activeStt.transcribeAudio({
      audioBytes,
      mimeType: file.mimeType,
      language: parsed.data.language,
      hintText: parsed.data.spokenTranscriptHint ?? file.extractedText ?? undefined,
    });

    const job = await deps.store.createGradingJob({
      workspaceId: auth.user.workspaceId,
      jobType: 'stt_voice',
      sheetGroupId: null,
      pageOrder: 1,
      artifactFileId: file.id,
      studentId: parsed.data.studentId ?? null,
      attemptId: parsed.data.attemptId ?? null,
      questionId: parsed.data.questionId ?? null,
      gradeItemId: parsed.data.gradeItemId ?? null,
      piiMasked: true,
      extractedText: sttResult.transcript,
      confidenceScore: sttResult.confidenceScore,
      status: sttResult.confidenceScore < 0.75 ? 'needs_review' : 'ready',
      retentionExpiresAt: computeMultimodalRetentionExpiry(),
    });

    return c.json({ job, segments: sttResult.segments, engineMode }, 201);
  });

  app.patch('/api/v1/grading/jobs/:id/transcript', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateTranscriptSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Teks Transkrip Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Masukkan hasil suntingan teks.',
        })
      );
    }

    const updated = await deps.store.updateGradingJobTranscript(
      auth.user.workspaceId,
      c.req.param('id'),
      parsed.data.extractedText
    );
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'GRADING_JOB_NOT_FOUND',
          title: 'Antrean Multimodal Tidak Ditemukan',
          detail: 'Job OCR/STT tidak ditemukan.',
        })
      );
    }
    return c.json({ job: updated });
  });

  app.post('/api/v1/grading/jobs/:id/finalize', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const jobId = c.req.param('id');
    const existing = await deps.store.getGradingJobById(auth.user.workspaceId, jobId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'GRADING_JOB_NOT_FOUND',
          title: 'Antrean Multimodal Tidak Ditemukan',
          detail: 'Job OCR/STT tidak ditemukan.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = FinalizeGradingJobSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Finalisasi Nilai Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa skor dan nama asesmen.',
        })
      );
    }

    const finalizedAt = new Date();
    const retentionExpiresAt = computeMultimodalRetentionExpiry(finalizedAt, 180);
    const finalizedJob = await deps.store.finalizeGradingJob(auth.user.workspaceId, jobId, {
      finalizedAt,
      retentionExpiresAt,
    });

    const gradeItem = existing.gradeItemId
      ? { id: existing.gradeItemId }
      : await deps.store.createGradeItem({
        workspaceId: auth.user.workspaceId,
        classId: null,
        assessmentId: null,
        title: parsed.data.assessmentTitleSnapshot,
        category: 'offline',
        weight: 1,
        maxScore: 100,
      });

    const createdGrade = await deps.store.upsertGradeFromAttempt({
      workspaceId: auth.user.workspaceId,
      gradeItemId: gradeItem.id,
      studentId: existing.studentId,
      studentNameSnapshot: parsed.data.studentNameSnapshot,
      classNameSnapshot: parsed.data.classNameSnapshot,
      assessmentTitleSnapshot: parsed.data.assessmentTitleSnapshot,
      score: parsed.data.score,
      status: 'confirmed',
    });

    const confirmed = await deps.store.confirmOrPublishGrade({
      workspaceId: auth.user.workspaceId,
      gradeId: createdGrade.id,
      score: parsed.data.score,
      status: 'confirmed',
      actorId: auth.user.id,
      reason: parsed.data.reason,
    });

    return c.json({
      job: finalizedJob,
      grade: confirmed?.grade ?? createdGrade,
      retentionDays: 180,
    });
  });

  app.post('/api/v1/grading/retention/sweep', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = (await c.req.json().catch(() => ({}))) as { nowIso?: string };
    const result = await executeJob(
      {
        jobId: randomUUID(),
        type: 'grading_artifact_retention_sweep',
        payload: raw.nowIso ? { nowIso: raw.nowIso } : {},
      },
      { store: deps.store, adapters: deps.adapters }
    );
    return c.json(result.details);
  });
}
