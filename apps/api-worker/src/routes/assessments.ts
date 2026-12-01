import type { Context, Hono } from 'hono';
import type { AdapterRegistry } from '@uussrir/adapters';
import {
  AccommodateAttemptSchema,
  computePurgeAt,
  CreateAssessmentSchema,
  CreateLiveSessionSchema,
  createProblem,
  generateOpaqueToken,
  gradeObjectiveQuestion,
  hashToken,
  HeartbeatSchema,
  JoinLiveSessionSchema,
  LiveControlActionSchema,
  SaveAnswersSchema,
  toStudentQuestionsDto,
  UpdateAssessmentSchema,
  verifySebHeaders,
  type AppEnv,
  type ProjectorPrivacyMode,
} from '@uussrir/validators';
import type { StoredAssessmentAnswer, StoredAssessmentAttempt, StoredUser, WorkspaceStore } from '../store/types.js';
import { extractClientIp, getOptionalSession, problemJson, requireOwnerRole, requireSession } from './http.js';

async function authorizeAttemptActor(
  c: Context,
  store: WorkspaceStore,
  attempt: StoredAssessmentAttempt
): Promise<{ user: StoredUser | null; isOwner: boolean } | Response> {
  const token = c.req.header('x-participant-token')?.trim();
  if (token && attempt.participantTokenHash && hashToken(token) === attempt.participantTokenHash) {
    return { user: null, isOwner: false };
  }

  const optional = await getOptionalSession(c, store);
  if (optional) {
    if (optional.user.role === 'owner' && optional.user.workspaceId === attempt.workspaceId) {
      return { user: optional.user, isOwner: true };
    }
    if (optional.user.role === 'student' && attempt.studentId) {
      const profile = await store.getActiveStudentByUserId(optional.user.workspaceId, optional.user.id);
      if (profile && profile.id === attempt.studentId) {
        return { user: optional.user, isOwner: false };
      }
    }
    return problemJson(
      c,
      createProblem({
        status: 403,
        code: 'FORBIDDEN',
        title: 'Akses Attempt Ditolak',
        detail: 'Anda tidak berhak mengakses pengerjaan ujian milik peserta lain.',
      })
    );
  }

  return problemJson(
    c,
    createProblem({
      status: 401,
      code: 'UNAUTHORIZED',
      title: 'Autentikasi Ujian Diperlukan',
      detail: 'Masuk dengan akun Anda atau sertakan token peserta ruang live yang sah.',
    })
  );
}

function generateSixDigitPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function resolveClassAndYearLabels(
  store: WorkspaceStore,
  workspaceId: string,
  classId: string | null | undefined,
  academicYearId: string | null | undefined
): Promise<{ className: string | null; academicYearLabel: string | null }> {
  const [classesList, yearsList] = await Promise.all([
    classId ? store.listActiveClasses(workspaceId) : Promise.resolve([]),
    academicYearId ? store.listAcademicYears(workspaceId) : Promise.resolve([]),
  ]);
  const cls = classId ? classesList.find((c) => c.id === classId) : undefined;
  const yr = academicYearId ? yearsList.find((y) => y.id === academicYearId) : undefined;
  return {
    className: cls?.name ?? null,
    academicYearLabel: yr ? `${yr.label} Semester ${yr.semester}` : null,
  };
}

export function registerAssessmentRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  // === Authoring (Owner-only) ===

  app.get('/api/v1/assessments', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listActiveAssessments(auth.user.workspaceId);
    const [classesList, yearsList] = await Promise.all([
      deps.store.listActiveClasses(auth.user.workspaceId),
      deps.store.listAcademicYears(auth.user.workspaceId),
    ]);
    const classById = new Map(classesList.map((cl) => [cl.id, cl.name]));
    const yearById = new Map(yearsList.map((yr) => [yr.id, `${yr.label} Semester ${yr.semester}`]));

    return c.json({
      items: items.map((ass) => ({
        ...ass,
        className: ass.classId ? classById.get(ass.classId) ?? null : null,
        academicYearLabel: ass.academicYearId ? yearById.get(ass.academicYearId) ?? null : null,
      })),
    });
  });

  // Student-facing list of published assessments scoped to student's enrolled classes (TM-12 zero answer keys)
  app.get('/api/v1/student/assessments', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    c.header('Cache-Control', 'no-store');

    const [allAssessments, classesList, yearsList] = await Promise.all([
      deps.store.listActiveAssessments(auth.user.workspaceId),
      deps.store.listActiveClasses(auth.user.workspaceId),
      deps.store.listAcademicYears(auth.user.workspaceId),
    ]);

    const enrolledSet = new Set(auth.user.enrolledClassIds ?? []);
    const visible = allAssessments.filter((ass) => {
      if (ass.status !== 'published') return false;
      if (auth.user.role === 'student' && ass.classId && !enrolledSet.has(ass.classId)) {
        return false;
      }
      return true;
    });

    const classById = new Map(classesList.map((cl) => [cl.id, cl.name]));
    const yearById = new Map(yearsList.map((yr) => [yr.id, `${yr.label} Semester ${yr.semester}`]));

    const items = await Promise.all(
      visible.map(async (ass) => {
        const latestVer = await deps.store.getLatestAssessmentVersion(auth.user.workspaceId, ass.id);
        return {
          id: ass.id,
          title: ass.title,
          category: ass.category,
          mode: ass.mode,
          durationMinutes: ass.durationMinutes,
          classId: ass.classId,
          className: ass.classId ? classById.get(ass.classId) ?? null : null,
          academicYearLabel: ass.academicYearId ? yearById.get(ass.academicYearId) ?? null : null,
          questionCount: latestVer?.questionsSnapshot.length ?? 0,
        };
      })
    );

    return c.json({ items });
  });

  app.post('/api/v1/assessments', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAssessmentSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Skema Asesmen Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa judul, durasi, dan daftar soal.',
        })
      );
    }

    if (parsed.data.folderId) {
      const targetFolder = await deps.store.getActiveFolder(auth.user.workspaceId, parsed.data.folderId);
      if (!targetFolder || targetFolder.scope !== 'assessments') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Folder Kuis Tidak Valid',
            detail: 'Folder tujuan tidak ditemukan pada kategori Kuis.',
          })
        );
      }
    }

    const created = await deps.store.createAssessment({
      workspaceId: auth.user.workspaceId,
      folderId: parsed.data.folderId ?? null,
      classId: parsed.data.classId ?? null,
      academicYearId: parsed.data.academicYearId ?? null,
      title: parsed.data.title,
      category: parsed.data.category,
      mode: parsed.data.mode,
      durationMinutes: parsed.data.durationMinutes,
      startAt: parsed.data.startAt ? new Date(parsed.data.startAt) : null,
      endAt: parsed.data.endAt ? new Date(parsed.data.endAt) : null,
      maxAttempts: parsed.data.maxAttempts,
      requireSeb: parsed.data.requireSeb,
      sebConfigKeyHash: parsed.data.sebConfigKeyHash,
      questions: parsed.data.questions,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'ASSESSMENT_CREATED',
      resourceType: 'assessment',
      resourceId: created.assessment.id,
      metadata: { category: created.assessment.category, mode: created.assessment.mode },
    });

    return c.json(created, 201);
  });

  app.get('/api/v1/assessments/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const assessmentId = c.req.param('id');
    const assessment = await deps.store.getActiveAssessmentById(auth.user.workspaceId, assessmentId);
    if (!assessment) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_NOT_FOUND',
          title: 'Asesmen Tidak Ditemukan',
          detail: 'Asesmen tidak ditemukan atau sudah berada di Smart Trash.',
        })
      );
    }
    const version = await deps.store.getLatestAssessmentVersion(auth.user.workspaceId, assessment.id);
    const attemptCount = version ? await deps.store.countAttemptsForVersion(version.id) : 0;
    return c.json({ assessment, version, attemptCount });
  });

  app.patch('/api/v1/assessments/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateAssessmentSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Asesmen Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa data pembaruan asesmen.',
        })
      );
    }

    if (parsed.data.folderId) {
      const targetFolder = await deps.store.getActiveFolder(auth.user.workspaceId, parsed.data.folderId);
      if (!targetFolder || targetFolder.scope !== 'assessments') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Folder Kuis Tidak Valid',
            detail: 'Folder tujuan tidak ditemukan pada kategori Kuis.',
          })
        );
      }
    }

    const updated = await deps.store.updateAssessment({
      workspaceId: auth.user.workspaceId,
      assessmentId: c.req.param('id'),
      folderId: parsed.data.folderId,
      classId: parsed.data.classId,
      academicYearId: parsed.data.academicYearId,
      title: parsed.data.title,
      category: parsed.data.category,
      mode: parsed.data.mode,
      durationMinutes: parsed.data.durationMinutes,
      startAt: parsed.data.startAt === undefined ? undefined : parsed.data.startAt ? new Date(parsed.data.startAt) : null,
      endAt: parsed.data.endAt === undefined ? undefined : parsed.data.endAt ? new Date(parsed.data.endAt) : null,
      maxAttempts: parsed.data.maxAttempts,
      requireSeb: parsed.data.requireSeb,
      sebConfigKeyHash: parsed.data.sebConfigKeyHash,
      questions: parsed.data.questions,
    });
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_NOT_FOUND',
          title: 'Asesmen Tidak Ditemukan',
          detail: 'Asesmen tidak ditemukan.',
        })
      );
    }
    return c.json(updated);
  });

  app.post('/api/v1/assessments/:id/publish', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const published = await deps.store.publishAssessment(auth.user.workspaceId, c.req.param('id'));
    if (!published) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_NOT_FOUND',
          title: 'Asesmen Tidak Ditemukan',
          detail: 'Asesmen tidak ditemukan.',
        })
      );
    }
    return c.json(published);
  });

  app.delete('/api/v1/assessments/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const deleted = await deps.store.softDeleteAssessment({
      workspaceId: auth.user.workspaceId,
      assessmentId: c.req.param('id'),
      deletedBy: auth.user.id,
      purgeAt: computePurgeAt(),
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_NOT_FOUND',
          title: 'Asesmen Tidak Ditemukan',
          detail: 'Asesmen tidak ditemukan atau sudah di Smart Trash.',
        })
      );
    }
    return c.json({ deleted: true, trashRecord: deleted.record });
  });

  // === Attempt Runtime (Student / Owner / Live Guest) ===

  app.post('/api/v1/assessments/:id/attempts', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const assessmentId = c.req.param('id');
    const assessment = await deps.store.getActiveAssessmentById(auth.user.workspaceId, assessmentId);
    if (!assessment || assessment.status !== 'published') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_NOT_AVAILABLE',
          title: 'Asesmen Belum Tersedia',
          detail: 'Asesmen tidak ditemukan atau belum dipublikasikan oleh guru.',
        })
      );
    }

    if (assessment.requireSeb) {
      const seb = verifySebHeaders({
        requestUrl: c.req.url,
        expectedConfigKeyHash: assessment.sebConfigKeyHash,
        headerRequestHash: c.req.header('x-safeexambrowser-requesthash'),
        headerConfigKeyHash: c.req.header('x-safeexambrowser-configkeyhash'),
      });
      if (!seb.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'SEB_VERIFICATION_FAILED',
            title: 'Verifikasi Safe Exam Browser Ditolak',
            detail: seb.reason ?? 'Ujian ini mewajibkan Safe Exam Browser yang sah.',
          })
        );
      }
    }

    const version = await deps.store.getLatestAssessmentVersion(auth.user.workspaceId, assessment.id);
    if (!version) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_VERSION_MISSING',
          title: 'Versi Soal Tidak Tersedia',
          detail: 'Paket soal belum dikunci.',
        })
      );
    }

    let studentId: string | null = null;
    let attemptNumber = 1;
    if (auth.user.role === 'student') {
      const profile = await deps.store.getActiveStudentByUserId(auth.user.workspaceId, auth.user.id);
      if (!profile) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'STUDENT_PROFILE_NOT_FOUND',
            title: 'Profil Siswa Tidak Aktif',
            detail: 'Akun belum terhubung dengan profil siswa.',
          })
        );
      }
      const prevCount = await deps.store.countStudentAttemptsForAssessment(
        auth.user.workspaceId,
        assessment.id,
        profile.id
      );
      if (prevCount >= assessment.maxAttempts) {
        return problemJson(
          c,
          createProblem({
            status: 409,
            code: 'MAX_ATTEMPTS_REACHED',
            title: 'Batas Percobaan Tercapai',
            detail: `Anda sudah mencapai batas maksimal ${assessment.maxAttempts} percobaan.`,
          })
        );
      }
      studentId = profile.id;
      attemptNumber = prevCount + 1;
    }

    const now = Date.now();
    const durationMs = assessment.durationMinutes * 60_000;
    const endWindowMs = assessment.endAt ? assessment.endAt.getTime() : Number.POSITIVE_INFINITY;
    const effectiveDeadline = new Date(Math.min(now + durationMs, endWindowMs));

    const attempt = await deps.store.createAssessmentAttempt({
      workspaceId: auth.user.workspaceId,
      assessmentVersionId: version.id,
      liveSessionId: null,
      studentId,
      guestName: auth.user.displayName,
      participantTokenHash: null,
      attemptNumber,
      effectiveDeadline,
      questionOrder: version.questionsSnapshot.map((q) => q.id),
    });

    await deps.store.appendIntegrityEvents(attempt.id, [
      { eventType: 'ASSESSMENT_STARTED', severity: 'LOW', metadata: { mode: assessment.mode } },
    ]);

    return c.json(
      {
        attempt,
        mode: assessment.mode,
        title: assessment.title,
        questions: toStudentQuestionsDto(version.questionsSnapshot, assessment.mode, false),
      },
      201
    );
  });

  app.get('/api/v1/attempts/:id', async (c) => {
    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Ujian Tidak Ditemukan',
          detail: 'ID pengerjaan tidak valid.',
        })
      );
    }

    const authz = await authorizeAttemptActor(c, deps.store, attempt);
    if (authz instanceof Response) return authz;

    const verForSeb = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const assForSeb = verForSeb
      ? await deps.store.getActiveAssessmentById(attempt.workspaceId, verForSeb.assessmentId)
      : null;
    if (assForSeb?.requireSeb && !authz.isOwner) {
      const seb = verifySebHeaders({
        requestUrl: c.req.url,
        expectedConfigKeyHash: assForSeb.sebConfigKeyHash,
        headerRequestHash: c.req.header('x-safeexambrowser-requesthash'),
        headerConfigKeyHash: c.req.header('x-safeexambrowser-configkeyhash'),
      });
      if (!seb.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'SEB_VERIFICATION_FAILED',
            title: 'Verifikasi Safe Exam Browser Ditolak',
            detail: seb.reason ?? 'Header Safe Exam Browser tidak valid.',
          })
        );
      }
    }

    const version = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    if (!version) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_VERSION_MISSING',
          title: 'Versi Asesmen Tidak Ditemukan',
          detail: 'Paket soal tidak tersedia.',
        })
      );
    }
    const assessment = await deps.store.getActiveAssessmentById(attempt.workspaceId, version.assessmentId);
    if (assessment?.requireSeb && !authz.isOwner) {
      const seb = verifySebHeaders({
        requestUrl: c.req.url,
        expectedConfigKeyHash: assessment.sebConfigKeyHash,
        headerRequestHash: c.req.header('x-safeexambrowser-requesthash'),
        headerConfigKeyHash: c.req.header('x-safeexambrowser-configkeyhash'),
      });
      if (!seb.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'SEB_VERIFICATION_FAILED',
            title: 'Verifikasi Safe Exam Browser Ditolak',
            detail: seb.reason ?? 'Header Safe Exam Browser tidak valid.',
          })
        );
      }
    }
    const mode = assessment?.mode ?? 'standard';
    const answers = await deps.store.listAttemptAnswers(attempt.id);
    const remainingSeconds = Math.max(0, Math.floor((attempt.effectiveDeadline.getTime() - Date.now()) / 1000));

    return c.json({
      attempt,
      title: assessment?.title ?? 'Asesmen Bahasa Inggris',
      mode,
      remainingSeconds,
      questions: toStudentQuestionsDto(version.questionsSnapshot, mode, false),
      answers: answers.map((a) => ({
        questionId: a.questionId,
        payload: a.answerPayload,
        savedAt: a.savedAt,
      })),
    });
  });

  app.patch('/api/v1/attempts/:id/answers', async (c) => {
    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Ujian Tidak Ditemukan',
          detail: 'Attempt tidak ditemukan.',
        })
      );
    }

    const authz = await authorizeAttemptActor(c, deps.store, attempt);
    if (authz instanceof Response) return authz;

    const verForSeb = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const assForSeb = verForSeb
      ? await deps.store.getActiveAssessmentById(attempt.workspaceId, verForSeb.assessmentId)
      : null;
    if (assForSeb?.requireSeb && !authz.isOwner) {
      const seb = verifySebHeaders({
        requestUrl: c.req.url,
        expectedConfigKeyHash: assForSeb.sebConfigKeyHash,
        headerRequestHash: c.req.header('x-safeexambrowser-requesthash'),
        headerConfigKeyHash: c.req.header('x-safeexambrowser-configkeyhash'),
      });
      if (!seb.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'SEB_VERIFICATION_FAILED',
            title: 'Verifikasi Safe Exam Browser Ditolak',
            detail: seb.reason ?? 'Header Safe Exam Browser tidak valid.',
          })
        );
      }
    }

    if (attempt.kickedAt) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'PARTICIPANT_KICKED',
          title: 'Akses Ruang Live Dicabut',
          detail: 'Guru telah mengeluarkan peserta ini dari ruang live.',
        })
      );
    }

    if (attempt.status !== 'in_progress') {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'ATTEMPT_ALREADY_SUBMITTED',
          title: 'Ujian Sudah Dikumpulkan',
          detail: 'Jawaban tidak dapat diubah setelah ujian dikumpulkan.',
        })
      );
    }

    if (attempt.liveSessionId) {
      const liveSession = await deps.store.getLiveSessionById(attempt.liveSessionId);
      if (liveSession?.status === 'paused') {
        return problemJson(
          c,
          createProblem({
            status: 423,
            code: 'LIVE_SESSION_PAUSED',
            title: 'Ujian Dijeda Sementara oleh Guru',
            detail: 'Tunggu hingga guru melanjutkan sesi kelas live sebelum menyimpan jawaban.',
          })
        );
      }
      if (liveSession?.status === 'ended') {
        return problemJson(
          c,
          createProblem({
            status: 410,
            code: 'LIVE_SESSION_ENDED',
            title: 'Sesi Kelas Live Telah Berakhir',
            detail: 'Waktu pengerjaan ruang live telah ditutup oleh guru.',
          })
        );
      }
    }

    // TM-13: Server-authoritative effectiveDeadline + 30s grace buffer
    if (Date.now() > attempt.effectiveDeadline.getTime() + 30_000) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'ATTEMPT_DEADLINE_EXCEEDED',
          title: 'Batas Waktu Pengerjaan Berakhir',
          detail: 'Jawaban terlambat melewati batas waktu otoritatif server (termasuk grace period 30 detik).',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = SaveAnswersSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Payload Jawaban Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa format jawaban.',
        })
      );
    }

    const saved = await deps.store.upsertAttemptAnswers(
      attempt.id,
      parsed.data.answers.map((a) => ({ questionId: a.questionId, payload: a.payload ?? null }))
    );
    return c.json({
      savedCount: saved.length,
      savedAt: saved[0]?.savedAt ?? new Date(),
    });
  });

  app.post('/api/v1/attempts/:id/check-question', async (c) => {
    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Latihan Tidak Ditemukan',
          detail: 'Attempt tidak ditemukan.',
        })
      );
    }

    const authz = await authorizeAttemptActor(c, deps.store, attempt);
    if (authz instanceof Response) return authz;

    if (attempt.status !== 'in_progress') {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'ATTEMPT_ALREADY_SUBMITTED',
          title: 'Latihan Sudah Dikumpulkan',
          detail: 'Pemeriksaan per soal tidak tersedia setelah latihan dikumpulkan.',
        })
      );
    }

    const version = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const assessment = version
      ? await deps.store.getActiveAssessmentById(attempt.workspaceId, version.assessmentId)
      : null;
    if (!version || !assessment) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_VERSION_MISSING',
          title: 'Versi Asesmen Tidak Ditemukan',
          detail: 'Paket soal tidak tersedia.',
        })
      );
    }

    if (assessment.mode !== 'practice') {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'PRACTICE_MODE_ONLY',
          title: 'Hanya Tersedia pada Mode Latihan',
          detail: 'Pemeriksaan jawaban langsung per soal hanya tersedia pada mode Latihan.',
        })
      );
    }

    const raw = (await c.req.json().catch(() => null)) as { questionId?: unknown; payload?: unknown } | null;
    const questionId = typeof raw?.questionId === 'string' ? raw.questionId.trim() : '';
    if (!questionId) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'ID Soal Diperlukan',
          detail: 'Sertakan questionId yang valid untuk diperiksa.',
        })
      );
    }

    const q = version.questionsSnapshot.find((item) => item.id === questionId);
    if (!q) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'QUESTION_NOT_FOUND',
          title: 'Soal Tidak Ditemukan',
          detail: 'Soal tidak ada dalam paket latihan ini.',
        })
      );
    }

    await deps.store.upsertAttemptAnswers(attempt.id, [
      { questionId: q.id, payload: raw?.payload ?? null },
    ]);

    const res = gradeObjectiveQuestion(q, version.answerKeysSnapshot[q.id], raw?.payload);
    return c.json({
      questionId: q.id,
      autoGraded: res.autoGraded,
      correct: res.autoGraded ? (res.score ?? 0) >= q.points : null,
      earnedPoints: res.score ?? 0,
      maxPoints: q.points,
      explanation: q.explanation ?? null,
    });
  });

  // Server-enforced media / Listening Comprehension replay limit (Phase 5 / v1.1)
  app.post('/api/v1/attempts/:id/questions/:questionId/media-url', async (c) => {
    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Ujian Tidak Ditemukan',
          detail: 'Attempt tidak ditemukan.',
        })
      );
    }
    const authz = await authorizeAttemptActor(c, deps.store, attempt);
    if (authz instanceof Response) return authz;
    if (attempt.status !== 'in_progress') {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'ATTEMPT_ALREADY_SUBMITTED',
          title: 'Ujian Sudah Selesai',
          detail: 'Media tidak lagi dapat diputar setelah pengumpulan.',
        })
      );
    }

    const version = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const questionId = c.req.param('questionId');
    const q = version?.questionsSnapshot.find((x) => x.id === questionId);
    if (!q || !q.mediaFileId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'QUESTION_MEDIA_NOT_FOUND',
          title: 'Media Soal Tidak Ditemukan',
          detail: 'Soal ini tidak memiliki berkas media audio/gambar.',
        })
      );
    }

    const maxReplays = q.maxAudioReplays ?? 10;
    const playCount = await deps.store.incrementAudioReplayCount(attempt.id, questionId);
    if (playCount > maxReplays) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'MAX_AUDIO_REPLAYS_EXCEEDED',
          title: 'Batas Pemutaran Audio Tercapai',
          detail: `Audio listening pada soal ini maksimal diputar ${maxReplays} kali.`,
        })
      );
    }

    const file = await deps.store.findFileById(attempt.workspaceId, q.mediaFileId);
    if (!file) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_NOT_FOUND',
          title: 'Berkas Media Hilang',
          detail: 'Berkas media tidak ditemukan di penyimpanan.',
        })
      );
    }

    const signedUrl = await deps.adapters.storage.createPresignedGetUrl({
      key: file.storageKey,
      filename: file.originalName,
      disposition: 'inline',
      expiresInSec: 600,
    });

    return c.json({
      url: signedUrl,
      playCount,
      maxReplays,
      remainingReplays: Math.max(0, maxReplays - playCount),
    });
  });

  app.post('/api/v1/attempts/:id/heartbeat', async (c) => {
    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Ujian Tidak Ditemukan',
          detail: 'Attempt tidak ditemukan.',
        })
      );
    }

    const authz = await authorizeAttemptActor(c, deps.store, attempt);
    if (authz instanceof Response) return authz;

    const verForSeb = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const assForSeb = verForSeb
      ? await deps.store.getActiveAssessmentById(attempt.workspaceId, verForSeb.assessmentId)
      : null;
    if (assForSeb?.requireSeb && !authz.isOwner) {
      const seb = verifySebHeaders({
        requestUrl: c.req.url,
        expectedConfigKeyHash: assForSeb.sebConfigKeyHash,
        headerRequestHash: c.req.header('x-safeexambrowser-requesthash'),
        headerConfigKeyHash: c.req.header('x-safeexambrowser-configkeyhash'),
      });
      if (!seb.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'SEB_VERIFICATION_FAILED',
            title: 'Verifikasi Safe Exam Browser Ditolak',
            detail: seb.reason ?? 'Header Safe Exam Browser tidak valid.',
          })
        );
      }
    }

    const raw = await c.req.json().catch(() => ({}));
    const parsed = HeartbeatSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Format Heartbeat Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Format event telemetri tidak sah.',
        })
      );
    }

    const now = new Date();
    const eventsToAppend = [...parsed.data.events];
    if (attempt.lastHeartbeatAt && attempt.status === 'in_progress') {
      const gapMs = now.getTime() - attempt.lastHeartbeatAt.getTime();
      if (gapMs > 90_000) {
        eventsToAppend.unshift({
          eventType: 'TELEMETRY_INTERRUPTED',
          severity: 'MEDIUM',
          metadata: { gapSeconds: Math.round(gapMs / 1000) },
        });
      }
    }

    await deps.store.updateAttemptHeartbeat(attempt.id, now);
    const stats = await deps.store.appendIntegrityEvents(attempt.id, eventsToAppend);

    return c.json({
      ok: true,
      inserted: stats.inserted,
      totalEvents: stats.total,
      capped: stats.capped,
      serverTime: now,
    });
  });

  app.post('/api/v1/attempts/:id/accommodate', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt || attempt.workspaceId !== auth.user.workspaceId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Ujian Tidak Ditemukan',
          detail: 'Attempt tidak ditemukan.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = AccommodateAttemptSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Durasi Akomodasi Tidak Valid',
          detail: 'extraMinutes harus antara 1 dan 180 menit.',
        })
      );
    }

    const newAcc = attempt.accommodationMinutes + parsed.data.extraMinutes;
    const newDeadline = new Date(attempt.effectiveDeadline.getTime() + parsed.data.extraMinutes * 60_000);
    const updated = await deps.store.updateAttemptDeadline(auth.user.workspaceId, attempt.id, {
      accommodationMinutes: newAcc,
      effectiveDeadline: newDeadline,
    });
    return c.json({ attempt: updated });
  });

  app.post('/api/v1/attempts/:id/submit', async (c) => {
    const attempt = await deps.store.getAttemptById(c.req.param('id'));
    if (!attempt) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ATTEMPT_NOT_FOUND',
          title: 'Sesi Ujian Tidak Ditemukan',
          detail: 'Attempt tidak ditemukan.',
        })
      );
    }

    const authz = await authorizeAttemptActor(c, deps.store, attempt);
    if (authz instanceof Response) return authz;

    const verForSeb = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const assForSeb = verForSeb
      ? await deps.store.getActiveAssessmentById(attempt.workspaceId, verForSeb.assessmentId)
      : null;
    if (assForSeb?.requireSeb && !authz.isOwner) {
      const seb = verifySebHeaders({
        requestUrl: c.req.url,
        expectedConfigKeyHash: assForSeb.sebConfigKeyHash,
        headerRequestHash: c.req.header('x-safeexambrowser-requesthash'),
        headerConfigKeyHash: c.req.header('x-safeexambrowser-configkeyhash'),
      });
      if (!seb.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'SEB_VERIFICATION_FAILED',
            title: 'Verifikasi Safe Exam Browser Ditolak',
            detail: seb.reason ?? 'Header Safe Exam Browser tidak valid.',
          })
        );
      }
    }

    if (Date.now() > attempt.effectiveDeadline.getTime() + 30_000) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'ATTEMPT_DEADLINE_EXCEEDED',
          title: 'Waktu Pengumpulan Sudah Lewat',
          detail: 'Pengumpulan melewati batas deadline server + 30 detik grace period.',
        })
      );
    }

    // TM-13: Atomic optimistic lock prevents double-submit races
    const submitted = await deps.store.submitAttemptAtomic(attempt.id, new Date());
    if (!submitted) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'ATTEMPT_ALREADY_SUBMITTED',
          title: 'Ujian Sudah Dikumpulkan Sebelumnya',
          detail: 'Pengajuan ganda ditolak karena status pengerjaan sudah final.',
        })
      );
    }

    const version = await deps.store.getAssessmentVersionById(attempt.assessmentVersionId);
    const assessment = version
      ? await deps.store.getActiveAssessmentById(attempt.workspaceId, version.assessmentId)
      : null;
    const answers = await deps.store.listAttemptAnswers(attempt.id);
    const answerByQ = new Map(answers.map((a) => [a.questionId, a.answerPayload]));

    let autoScoreSum = 0;
    let maxTotalScore = 0;
    let pendingManualCount = 0;
    const objectiveScores: Array<{ questionId: string; autoScore: number }> = [];
    const questionResults: Array<{
      questionId: string;
      prompt: string;
      type: string;
      autoGraded: boolean;
      correct: boolean | null;
      earnedPoints: number;
      maxPoints: number;
      explanation: string | null;
    }> = [];

    for (const q of version?.questionsSnapshot ?? []) {
      maxTotalScore += q.points;
      const result = gradeObjectiveQuestion(q, version?.answerKeysSnapshot[q.id], answerByQ.get(q.id));
      if (result.autoGraded && result.score !== null) {
        autoScoreSum += result.score;
        objectiveScores.push({ questionId: q.id, autoScore: result.score });
      } else {
        pendingManualCount++;
      }
      questionResults.push({
        questionId: q.id,
        prompt: q.prompt,
        type: q.type,
        autoGraded: result.autoGraded,
        correct: result.autoGraded ? (result.score ?? 0) >= q.points : null,
        earnedPoints: result.score ?? 0,
        maxPoints: q.points,
        explanation: assessment?.mode !== 'strict' ? (q.explanation ?? null) : null,
      });
    }

    await deps.store.setAttemptAnswerAutoScores(attempt.id, objectiveScores);
    await deps.store.appendIntegrityEvents(attempt.id, [
      { eventType: 'ASSESSMENT_COMPLETED', severity: 'LOW', metadata: { autoScoreSum } },
    ]);

    const liveSession = attempt.liveSessionId
      ? await deps.store.getLiveSessionById(attempt.liveSessionId)
      : null;

    let studentNameSnapshot = attempt.guestName ?? 'Peserta Live';
    let resolvedClassId: string | null = liveSession?.classId ?? assessment?.classId ?? null;
    let classNameSnapshot = 'Kelas Aktif';
    if (attempt.studentId) {
      const student = await deps.store.getActiveStudentById(attempt.workspaceId, attempt.studentId);
      if (student) studentNameSnapshot = student.fullName;
      if (!resolvedClassId) {
        const enrollments = await deps.store.listStudentEnrollments(attempt.workspaceId, attempt.studentId);
        const activeEnr = enrollments.find((e) => e.status === 'active') ?? enrollments[0];
        if (activeEnr) {
          resolvedClassId = activeEnr.classId;
          if (activeEnr.className) classNameSnapshot = activeEnr.className;
        }
      }
    }
    if (resolvedClassId) {
      const cls = await deps.store.getActiveClassById(attempt.workspaceId, resolvedClassId);
      if (cls) classNameSnapshot = cls.name;
    }

    const gradeItem = await deps.store.getOrCreateGradeItemForAssessment({
      workspaceId: attempt.workspaceId,
      classId: resolvedClassId,
      assessmentId: assessment?.id ?? version?.assessmentId ?? attempt.assessmentVersionId,
      title: assessment?.title ?? 'Asesmen Bahasa Inggris',
      category: assessment?.category === 'formal_exam' ? 'uas' : 'quiz',
      maxScore: Math.max(1, maxTotalScore),
    });

    const grade = await deps.store.upsertGradeFromAttempt({
      workspaceId: attempt.workspaceId,
      gradeItemId: gradeItem.id,
      studentId: attempt.studentId,
      studentNameSnapshot,
      classNameSnapshot,
      assessmentTitleSnapshot: assessment?.title ?? 'Asesmen Bahasa Inggris',
      score: Number(autoScoreSum.toFixed(2)),
      status: pendingManualCount > 0 ? 'needs_review' : 'auto_draft',
    });

    return c.json({
      attempt: submitted,
      summary: {
        autoScore: Number(autoScoreSum.toFixed(2)),
        maxTotalScore: Number(maxTotalScore.toFixed(2)),
        pendingManualCount,
        gradeId: grade.id,
        gradeStatus: grade.status,
        questionResults,
      },
    });
  });

  // === Live Classroom & Dual-Screen Smartboard (ADR-014, TM-17, TM-18) ===

  app.get('/api/v1/live-sessions', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const [sessions, classesList, yearsList] = await Promise.all([
      deps.store.listLiveSessions(auth.user.workspaceId),
      deps.store.listActiveClasses(auth.user.workspaceId),
      deps.store.listAcademicYears(auth.user.workspaceId),
    ]);
    const classById = new Map(classesList.map((cl) => [cl.id, cl.name]));
    const yearById = new Map(yearsList.map((yr) => [yr.id, `${yr.label} Semester ${yr.semester}`]));

    const enriched = await Promise.all(
      sessions.map(async (s) => {
        const ver = await deps.store.getAssessmentVersionById(s.assessmentVersionId);
        const ass = ver ? await deps.store.getActiveAssessmentById(auth.user.workspaceId, ver.assessmentId) : null;
        const effectiveClassId = s.classId ?? ass?.classId ?? null;
        const effectiveYearId = s.academicYearId ?? ass?.academicYearId ?? null;
        return {
          ...s,
          classId: effectiveClassId,
          academicYearId: effectiveYearId,
          assessmentTitle: ass?.title ?? 'Kuis Live Kelas',
          className: effectiveClassId ? classById.get(effectiveClassId) ?? null : null,
          academicYearLabel: effectiveYearId ? yearById.get(effectiveYearId) ?? null : null,
        };
      })
    );
    return c.json({ items: enriched });
  });

  app.post('/api/v1/live-sessions', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateLiveSessionSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Konfigurasi Ruang Live Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa parameter ruang live.',
        })
      );
    }

    const assessment = await deps.store.getActiveAssessmentById(auth.user.workspaceId, parsed.data.assessmentId);
    if (!assessment) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_NOT_FOUND',
          title: 'Asesmen Tidak Ditemukan',
          detail: 'Asesmen tidak ditemukan.',
        })
      );
    }
    const published = await deps.store.publishAssessment(auth.user.workspaceId, assessment.id);
    if (!published) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_VERSION_MISSING',
          title: 'Versi Asesmen Tidak Tersedia',
          detail: 'Gagal mengunci versi asesmen untuk ruang live.',
        })
      );
    }

    // TM-17: Strict exams lock projector mode to aggregate_only
    const privacyMode: ProjectorPrivacyMode =
      assessment.mode === 'strict' ? 'aggregate_only' : parsed.data.projectorPrivacyMode;

    let roomPin = generateSixDigitPin();
    for (let i = 0; i < 6; i++) {
      const collision = await deps.store.findActiveLiveSessionByPin(roomPin);
      if (!collision) break;
      roomPin = generateSixDigitPin();
    }

    const liveSession = await deps.store.createLiveSession({
      workspaceId: auth.user.workspaceId,
      assessmentVersionId: published.version.id,
      classId: parsed.data.classId ?? assessment.classId ?? null,
      academicYearId: parsed.data.academicYearId ?? assessment.academicYearId ?? null,
      hostUserId: auth.user.id,
      roomPin,
      pacingMode: parsed.data.pacingMode,
      projectorPrivacyMode: privacyMode,
      maxParticipants: parsed.data.maxParticipants,
    });

    const labels = await resolveClassAndYearLabels(
      deps.store,
      auth.user.workspaceId,
      liveSession.classId,
      liveSession.academicYearId
    );
    return c.json(
      {
        liveSession: {
          ...liveSession,
          assessmentTitle: assessment.title,
          className: labels.className,
          academicYearLabel: labels.academicYearLabel,
        },
      },
      201
    );
  });

  app.post('/api/v1/live-sessions/join', async (c) => {
    const clientIp = extractClientIp(c);

    // TM-18: Brute-force PIN protection per IP (max 5 attempts / 60s)
    const rl = await deps.adapters.cache.rateLimit(`rl:live-pin:${clientIp}`, 5, 60);
    if (!rl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_PIN_ATTEMPTS',
          title: 'Terlalu Banyak Percobaan PIN Ruang Live',
          detail: 'Tunggu 60 detik sebelum mencoba PIN kembali.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = JoinLiveSessionSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Format PIN Ruang Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Masukkan 6 digit angka PIN.',
        })
      );
    }

    const optional = await getOptionalSession(c, deps.store);
    if (!optional) {
      const captcha = await deps.adapters.captcha.verifyToken(
        parsed.data.captchaToken ?? '',
        clientIp,
        'live_join'
      );
      if (!captcha.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'CAPTCHA_FAILED',
            title: 'Verifikasi Keamanan Diperlukan',
            detail: captcha.reason ?? 'Selesaikan verifikasi keamanan sebelum masuk ruang live.',
          })
        );
      }
    }

    const session = await deps.store.findActiveLiveSessionByPin(parsed.data.roomPin);
    if (!session) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'LIVE_PIN_NOT_FOUND',
          title: 'PIN Ruang Live Tidak Ditemukan',
          detail: 'Periksa kembali 6 angka PIN pada layar Smartboard.',
        })
      );
    }

    if (session.isLocked) {
      return problemJson(
        c,
        createProblem({
          status: 423,
          code: 'LIVE_ROOM_LOCKED',
          title: 'Ruang Live Sedang Dikunci Guru',
          detail: 'Penerimaan peserta baru telah dikunci oleh pengajar.',
        })
      );
    }

    const existingAttempts = await deps.store.listAttemptsByLiveSession(session.workspaceId, session.id);
    if (existingAttempts.length >= session.maxParticipants) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'LIVE_ROOM_FULL',
          title: 'Kapasitas Ruang Live Penuh',
          detail: `Maksimal ${session.maxParticipants} peserta per sesi.`,
        })
      );
    }

    const version = await deps.store.getAssessmentVersionById(session.assessmentVersionId);
    if (!version) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSESSMENT_VERSION_MISSING',
          title: 'Paket Soal Ruang Live Tidak Ditemukan',
          detail: 'Paket soal sesi live tidak tersedia.',
        })
      );
    }

    const assessment = await deps.store.getActiveAssessmentById(session.workspaceId, version.assessmentId);
    let studentId: string | null = null;
    let displayName = parsed.data.guestName ?? 'Peserta Live';
    if (optional?.user.role === 'student') {
      const profile = await deps.store.getActiveStudentByUserId(optional.user.workspaceId, optional.user.id);
      if (profile) {
        studentId = profile.id;
        displayName = parsed.data.guestName ?? profile.fullName;
      }
    }

    const participantToken = generateOpaqueToken(24);
    const effectiveDeadline = new Date(Date.now() + (assessment?.durationMinutes ?? 45) * 60_000);
    const attempt = await deps.store.createAssessmentAttempt({
      workspaceId: session.workspaceId,
      assessmentVersionId: version.id,
      liveSessionId: session.id,
      studentId,
      guestName: displayName,
      participantTokenHash: hashToken(participantToken),
      attemptNumber: 1,
      effectiveDeadline,
      questionOrder: version.questionsSnapshot.map((q) => q.id),
    });

    return c.json(
      {
        liveSession: {
          id: session.id,
          roomPin: session.roomPin,
          status: session.status,
          pacingMode: session.pacingMode,
          projectorPrivacyMode: session.projectorPrivacyMode,
        },
        attempt,
        participantToken,
        title: assessment?.title ?? 'Kuis Live Bahasa Inggris',
        mode: assessment?.mode ?? 'standard',
        questions: toStudentQuestionsDto(version.questionsSnapshot, assessment?.mode ?? 'standard', false),
      },
      201
    );
  });

  app.post('/api/v1/live-sessions/:id/control', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const sessionId = c.req.param('id');
    const session = await deps.store.getLiveSessionById(sessionId);
    if (!session || session.workspaceId !== auth.user.workspaceId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'LIVE_SESSION_NOT_FOUND',
          title: 'Sesi Live Tidak Ditemukan',
          detail: 'Sesi ruang live tidak ditemukan.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = LiveControlActionSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Aksi Kontrol Live Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa aksi kontrol sesi live.',
        })
      );
    }

    const { action, extraMinutes, attemptId } = parsed.data;
    if (action === 'kick') {
      if (!attemptId) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'VALIDATION_FAILED',
            title: 'Attempt ID Diperlukan',
            detail: 'Sertakan attemptId peserta yang akan dikeluarkan.',
          })
        );
      }
      const kicked = await deps.store.kickAttemptFromLiveSession(auth.user.workspaceId, session.id, attemptId);
      return c.json({ liveSession: session, kickedAttempt: kicked });
    }

    if (action === 'add_time') {
      const addMin = extraMinutes ?? 5;
      const attempts = await deps.store.listAttemptsByLiveSession(auth.user.workspaceId, session.id);
      for (const att of attempts) {
        if (att.status === 'in_progress') {
          await deps.store.updateAttemptDeadline(auth.user.workspaceId, att.id, {
            accommodationMinutes: att.accommodationMinutes + addMin,
            effectiveDeadline: new Date(att.effectiveDeadline.getTime() + addMin * 60_000),
          });
        }
      }
      return c.json({ liveSession: session, addedMinutes: addMin, affectedAttempts: attempts.length });
    }

    const patch: Parameters<WorkspaceStore['updateLiveSession']>[2] = {};
    if (action === 'start') {
      patch.status = 'active';
      patch.startedAt = new Date();
      patch.pausedAt = null;
    } else if (action === 'pause') {
      patch.status = 'paused';
      patch.pausedAt = new Date();
    } else if (action === 'resume') {
      patch.status = 'active';
      patch.pausedAt = null;
    } else if (action === 'next') {
      patch.currentQuestionIndex = session.currentQuestionIndex + 1;
    } else if (action === 'lock') {
      patch.isLocked = true;
    } else if (action === 'unlock') {
      patch.isLocked = false;
    } else if (action === 'end') {
      patch.status = 'ended';
      patch.endedAt = new Date();
    }

    const updated = await deps.store.updateLiveSession(auth.user.workspaceId, session.id, patch);
    return c.json({ liveSession: updated });
  });

  app.get('/api/v1/live-sessions/:id/stream', async (c) => {
    const session = await deps.store.getLiveSessionById(c.req.param('id'));
    if (!session) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'LIVE_SESSION_NOT_FOUND',
          title: 'Sesi Live Tidak Ditemukan',
          detail: 'Sesi ruang live tidak ditemukan.',
        })
      );
    }

    const view = (c.req.query('view') ?? 'projector').toLowerCase();
    const asSnapshot = c.req.query('snapshot') === '1';

    if (view === 'control' || view === 'projector') {
      const auth = await requireSession(c, deps.store);
      if (auth instanceof Response) return auth;
      const denied = requireOwnerRole(c, auth.user);
      if (denied) return denied;
    }

    const attempts = await deps.store.listAttemptsByLiveSession(session.workspaceId, session.id);
    const totalParticipants = attempts.length;
    const submittedCount = attempts.filter((a) => a.status === 'submitted' || a.status === 'auto_submitted').length;
    const activeCount = attempts.filter((a) => a.status === 'in_progress' && !a.kickedAt).length;

    const version = await deps.store.getAssessmentVersionById(session.assessmentVersionId);
    const parentAssessment = version
      ? await deps.store.getActiveAssessmentById(session.workspaceId, version.assessmentId)
      : null;
    const effectiveClassId = session.classId ?? parentAssessment?.classId ?? null;
    const effectiveYearId = session.academicYearId ?? parentAssessment?.academicYearId ?? null;
    const classYearLabels = await resolveClassAndYearLabels(
      deps.store,
      session.workspaceId,
      effectiveClassId,
      effectiveYearId
    );
    const assessmentTitle = parentAssessment?.title ?? 'Kuis Live Bahasa Inggris';
    const assessmentCategory = parentAssessment?.category ?? 'standard_quiz';
    const assessmentMode = parentAssessment?.mode ?? 'standard';
    const answersByAttempt = new Map<string, StoredAssessmentAnswer[]>();
    await Promise.all(
      attempts.map(async (att) => {
        answersByAttempt.set(att.id, await deps.store.listAttemptAnswers(att.id));
      })
    );

    const questions = version?.questionsSnapshot ?? [];
    const totalQuestions = questions.length;
    const boundedIdx = totalQuestions > 0 ? Math.min(session.currentQuestionIndex, totalQuestions - 1) : 0;
    const activeQuestion = questions[boundedIdx] ?? null;
    const currentQuestion = activeQuestion ? toStudentQuestionsDto([activeQuestion], 'standard', false)[0] ?? null : null;

    let optionDistribution: Array<{ optionId: string; label: string; count: number; pct: number }> = [];
    if (activeQuestion) {
      const choices =
        activeQuestion.options && activeQuestion.options.length > 0
          ? activeQuestion.options
          : activeQuestion.type === 'true_false'
            ? [
                { id: 'true', label: 'Benar' },
                { id: 'false', label: 'Salah' },
              ]
            : [];
      if (choices.length > 0) {
        const counts = new Map<string, number>(choices.map((ch) => [ch.id, 0]));
        let totalAnsweredForQ = 0;
        for (const att of attempts) {
          const ansList = answersByAttempt.get(att.id) ?? [];
          const ans = ansList.find((a) => a.questionId === activeQuestion.id);
          if (!ans || ans.answerPayload === null || ans.answerPayload === undefined) continue;
          totalAnsweredForQ++;
          if (Array.isArray(ans.answerPayload)) {
            for (const val of ans.answerPayload) {
              const key = String(val).trim();
              if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
            }
          } else {
            const key = String(ans.answerPayload).trim();
            if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        }
        optionDistribution = choices.map((ch) => {
          const count = counts.get(ch.id) ?? 0;
          const pct = totalAnsweredForQ === 0 ? 0 : Math.round((count / totalAnsweredForQ) * 100);
          return { optionId: ch.id, label: ch.label, count, pct };
        });
      }
    }

    const questionHeatmap = questions.map((q, idx) => {
      let answeredCount = 0;
      let correctCount = 0;
      const isObjective =
        q.type !== 'essay' && q.type !== 'file_submission' && q.type !== 'speaking_response';
      for (const att of attempts) {
        const ansList = answersByAttempt.get(att.id) ?? [];
        const ans = ansList.find((a) => a.questionId === q.id);
        if (!ans || ans.answerPayload === null || ans.answerPayload === undefined) continue;
        answeredCount++;
        if (isObjective) {
          const graded = gradeObjectiveQuestion(q, version?.answerKeysSnapshot[q.id], ans.answerPayload);
          if (graded.autoGraded && graded.score !== null && graded.score >= q.points * 0.99) {
            correctCount++;
          }
        }
      }
      const accuracyPct =
        answeredCount === 0 || !isObjective ? null : Math.round((correctCount / answeredCount) * 100);
      return {
        questionId: q.id,
        index: idx + 1,
        answeredCount,
        correctCount,
        accuracyPct,
      };
    });

    let payload: Record<string, unknown>;
    if (view === 'control') {
      const participants = await Promise.all(
        attempts.map(async (att) => {
          const answers = answersByAttempt.get(att.id) ?? [];
          const events = await deps.store.listIntegrityEvents(att.id);
          return {
            attemptId: att.id,
            displayName: att.guestName ?? 'Siswa',
            status: att.status,
            answeredCount: answers.length,
            totalQuestions: att.questionOrder.length,
            integrityEventCount: events.length,
            kicked: Boolean(att.kickedAt),
          };
        })
      );
      payload = {
        view: 'control',
        sessionId: session.id,
        roomPin: session.roomPin,
        assessmentTitle,
        assessmentCategory,
        assessmentMode,
        className: classYearLabels.className,
        academicYearLabel: classYearLabels.academicYearLabel,
        status: session.status,
        pacingMode: session.pacingMode,
        projectorPrivacyMode: session.projectorPrivacyMode,
        isLocked: session.isLocked,
        currentQuestionIndex: session.currentQuestionIndex,
        totalQuestions,
        currentQuestion,
        optionDistribution,
        questionHeatmap,
        totalParticipants,
        activeCount,
        submittedCount,
        participants,
      };
    } else {
      // TM-17: Server-side DTO projection guarantees ZERO PII / low scores / flags on projector view
      const avgProgressPct =
        totalParticipants === 0
          ? 0
          : Math.round((submittedCount / totalParticipants) * 100);
      const projectorPayload: Record<string, unknown> = {
        view: view === 'student' ? 'student' : 'projector',
        mode: session.projectorPrivacyMode,
        sessionId: session.id,
        roomPin: session.roomPin,
        assessmentTitle,
        assessmentCategory,
        assessmentMode,
        className: classYearLabels.className,
        academicYearLabel: classYearLabels.academicYearLabel,
        status: session.status,
        pacingMode: session.pacingMode,
        isLocked: session.isLocked,
        currentQuestionIndex: session.currentQuestionIndex,
        totalQuestions,
        currentQuestion,
        optionDistribution,
        questionHeatmap,
        totalParticipants,
        activeCount,
        submittedCount,
        averageProgressPct: avgProgressPct,
      };
      if (view === 'projector' && session.projectorPrivacyMode === 'top5_only') {
        const scored = attempts.map((att, idx) => {
          const ansList = answersByAttempt.get(att.id) ?? [];
          const ansMap = new Map(ansList.map((a) => [a.questionId, a.answerPayload]));
          let score = 0;
          for (const q of questions) {
            const g = gradeObjectiveQuestion(q, version?.answerKeysSnapshot[q.id], ansMap.get(q.id));
            if (g.autoGraded && g.score !== null) score += g.score;
          }
          const rawName = (att.guestName ?? '').trim();
          const parts = rawName.split(/\s+/).filter(Boolean);
          const displayLabel =
            parts.length >= 2
              ? `${parts[0]} ${parts[1][0]?.toUpperCase() ?? ''}.`
              : parts[0]
                ? `${parts[0].slice(0, 8)}`
                : `Peserta #${idx + 1}`;
          return {
            displayLabel,
            score: Number(score.toFixed(2)),
          };
        });
        scored.sort((a, b) => b.score - a.score);
        projectorPayload.topLeaderboard = scored.slice(0, 5).map((entry, idx) => ({
          rank: idx + 1,
          displayLabel: entry.displayLabel,
          score: entry.score,
        }));
      }
      payload = projectorPayload;
    }

    if (asSnapshot) {
      return c.json(payload);
    }

    const sseBody = `event: live_update\ndata: ${JSON.stringify(payload)}\n\n`;
    return new Response(sseBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  });
}
