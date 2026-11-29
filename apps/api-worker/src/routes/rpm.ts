import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import { LocalHashEmbeddingAdapter, type AdapterRegistry } from '@uussrir/adapters/worker';
import {
  bm25LexicalScore,
  computeCalendarStats,
  computePurgeAt,
  cosineSimilarity,
  createProblem,
  CreateAcademicCalendarSchema,
  CreateCurriculumItemSchema,
  CreateRpmSchema,
  CreateRpmTemplateSchema,
  DuplicateRpmSchema,
  extractCalendarEventsFromText,
  generateAnnualEnglishSchedule,
  GenerateRpmDraftSchema,
  INDONESIA_BUILTIN_HOLIDAYS_BY_YEAR,
  reciprocalRankFusion,
  RpmContentSchema,
  sanitizeRichDocumentHtml,
  scanRpmContentForSsrf,
  SMPN4_SERANG_2026_2027_EVENTS,
  tokenizeForSearch,
  UpdateAcademicCalendarSchema,
  UpdateCurriculumItemSchema,
  UpdateRpmSchema,
  UpdateRpmTemplateSchema,
  validateStandardizedRpmContent,
  type AppEnv,
  type CalendarEvent,
  type RpmContent,
  type RpmStandardType,
} from '@uussrir/validators';
import { extractHtmlFromDocxBytes } from '../exporters/docx-importer.js';
import { renderRpmDocx, renderRpmPdf, renderRpmPrintHtml } from '../exporters/rpm-exporter.js';
import type { WorkspaceStore } from '../store/types.js';
import { problemJson, requireOwnerRole, requireSession } from './http.js';

function sanitizeFilenameSlug(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'dokumen-rpm';
}

const ALLOWED_RPM_REFERENCE_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
]);

function assertNoSsrf(content: RpmContent, trustedAssetBaseUrl: string) {
  return scanRpmContentForSsrf(content, trustedAssetBaseUrl);
}

export function registerRpmRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  // === Curriculum Repository (CP / TP) ===

  app.get('/api/v1/curriculum', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listActiveCurriculum(auth.user.workspaceId, {
      gradeLevel: c.req.query('gradeLevel') || undefined,
      semester: c.req.query('semester') || undefined,
      subject: c.req.query('subject') || undefined,
    });
    return c.json({ items });
  });

  app.post('/api/v1/curriculum', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateCurriculumItemSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Kurikulum Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa isian Capaian dan Tujuan Pembelajaran.',
        })
      );
    }

    const item = await deps.store.createCurriculumItem({
      workspaceId: auth.user.workspaceId,
      ...parsed.data,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'CURRICULUM_CREATED',
      resourceType: 'curriculum',
      resourceId: item.id,
      metadata: { gradeLevel: item.gradeLevel, semester: item.semester, topic: item.topic },
    });

    return c.json({ item }, 201);
  });

  app.patch('/api/v1/curriculum/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateCurriculumItemSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Kurikulum Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa isian Capaian dan Tujuan Pembelajaran.',
        })
      );
    }

    const updated = await deps.store.updateCurriculumItem(auth.user.workspaceId, c.req.param('id'), parsed.data);
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'CURRICULUM_NOT_FOUND',
          title: 'Item Kurikulum Tidak Ditemukan',
          detail: 'Item tidak ditemukan atau sudah dihapus.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'CURRICULUM_UPDATED',
      resourceType: 'curriculum',
      resourceId: updated.id,
      metadata: { gradeLevel: updated.gradeLevel, semester: updated.semester, topic: updated.topic },
    });

    return c.json({ item: updated });
  });

  app.delete('/api/v1/curriculum/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const itemId = c.req.param('id');
    const deleted = await deps.store.softDeleteCurriculumItem({
      workspaceId: auth.user.workspaceId,
      itemId,
      deletedBy: auth.user.id,
      purgeAt: computePurgeAt(),
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'CURRICULUM_NOT_FOUND',
          title: 'Item Kurikulum Tidak Ditemukan',
          detail: 'Item tidak ditemukan atau sudah berada di Smart Trash.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'CURRICULUM_SOFT_DELETED',
      resourceType: 'curriculum',
      resourceId: itemId,
      metadata: { trashRecordId: deleted.record.id },
    });

    return c.json({ deleted: true, trashRecord: deleted.record });
  });

  // === RPM Templates ===

  app.get('/api/v1/rpm-templates', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listRpmTemplates(auth.user.workspaceId);
    return c.json({ items });
  });

  app.post('/api/v1/rpm-templates', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateRpmTemplateSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Template RPM Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa struktur default template RPM.',
        })
      );
    }

    const ssrf = assertNoSsrf(parsed.data.defaultContent, deps.env.ASSET_PUBLIC_BASE_URL);
    if (!ssrf.safe) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'SSRF_URL_BLOCKED',
          title: 'URL Aset Eksternal/Internal Diblokir (Anti-SSRF)',
          detail: ssrf.blockedUrls[0]?.reason ?? 'Terdapat URL aset tidak sah di dalam template RPM.',
          errors: ssrf.blockedUrls.map((b) => ({ field: 'defaultContent', message: `${b.url}: ${b.reason}` })),
        })
      );
    }

    const refFileId = parsed.data.defaultContent.referenceFileId;
    if (refFileId) {
      const refFile = await deps.store.findFileById(auth.user.workspaceId, refFileId);
      if (!refFile || refFile.scanStatus !== 'ready') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'REFERENCE_FILE_NOT_READY',
            title: 'Dokumen Referensi Belum Siap',
            detail: 'Pastikan unggahan file PDF/DOCX referensi sudah selesai diverifikasi.',
          })
        );
      }
      if (!ALLOWED_RPM_REFERENCE_MIMES.has(refFile.mimeType.toLowerCase())) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'UNSUPPORTED_REFERENCE_FILE',
            title: 'Format Referensi Tidak Didukung',
            detail: 'Lampiran referensi RPM hanya mendukung PDF, Word (.docx), TXT, atau Markdown.',
          })
        );
      }
      if (!parsed.data.defaultContent.referenceFileName) {
        parsed.data.defaultContent.referenceFileName = refFile.originalName;
      }
      if (!parsed.data.defaultContent.referenceFileMime) {
        parsed.data.defaultContent.referenceFileMime = refFile.mimeType;
      }
    }

    const template = await deps.store.createRpmTemplate({
      workspaceId: auth.user.workspaceId,
      ...parsed.data,
    });
    return c.json({ template }, 201);
  });

  app.patch('/api/v1/rpm-templates/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const templateId = c.req.param('id');
    const existingList = await deps.store.listRpmTemplates(auth.user.workspaceId);
    const existing = existingList.find((t) => t.id === templateId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_TEMPLATE_NOT_FOUND',
          title: 'Contoh Referensi RPM Tidak Ditemukan',
          detail: 'Contoh referensi RPM tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateRpmTemplateSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Template RPM Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa nama dan detail contoh referensi RPM.',
        })
      );
    }

    let mergedContent = existing.defaultContent;
    if (parsed.data.defaultContent) {
      mergedContent = RpmContentSchema.parse({
        ...existing.defaultContent,
        ...parsed.data.defaultContent,
      });
      const ssrf = assertNoSsrf(mergedContent, deps.env.ASSET_PUBLIC_BASE_URL);
      if (!ssrf.safe) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'SSRF_URL_BLOCKED',
            title: 'URL Aset Eksternal/Internal Diblokir',
            detail: ssrf.blockedUrls[0]?.reason ?? 'URL tidak valid.',
          })
        );
      }
      if (mergedContent.referenceFileId && mergedContent.referenceFileId !== existing.defaultContent.referenceFileId) {
        const refFile = await deps.store.findFileById(auth.user.workspaceId, mergedContent.referenceFileId);
        if (!refFile || refFile.scanStatus !== 'ready') {
          return problemJson(
            c,
            createProblem({
              status: 422,
              code: 'REFERENCE_FILE_NOT_READY',
              title: 'File Referensi Belum Terverifikasi',
              detail: 'File lampiran referensi RPM tidak ditemukan atau belum siap.',
            })
          );
        }
      }
    }

    const template = await deps.store.updateRpmTemplate(auth.user.workspaceId, templateId, {
      name: parsed.data.name,
      standardType: parsed.data.standardType,
      description: parsed.data.description,
      defaultContent: parsed.data.defaultContent ? mergedContent : undefined,
    });
    if (!template) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_TEMPLATE_NOT_FOUND',
          title: 'Contoh Referensi RPM Tidak Ditemukan',
          detail: 'Contoh referensi RPM tidak tersedia.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_TEMPLATE_UPDATED',
      resourceType: 'rpm_template',
      resourceId: template.id,
      metadata: { name: template.name },
    });

    return c.json({ template });
  });

  app.delete('/api/v1/rpm-templates/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const templateId = c.req.param('id');
    const deleted = await deps.store.deleteRpmTemplate(auth.user.workspaceId, templateId);
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_TEMPLATE_NOT_FOUND',
          title: 'Contoh Referensi RPM Tidak Ditemukan',
          detail: 'Contoh referensi RPM tidak tersedia.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_TEMPLATE_DELETED',
      resourceType: 'rpm_template',
      resourceId: templateId,
      metadata: {},
    });

    return c.json({ deleted: true });
  });

  app.get('/api/v1/rpm-templates/:id/file-url', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;
    c.header('Cache-Control', 'no-store');

    const tplId = c.req.param('id');
    const allTemplates = await deps.store.listRpmTemplates(auth.user.workspaceId);
    const tpl = allTemplates.find((t) => t.id === tplId);
    if (!tpl) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_TEMPLATE_NOT_FOUND',
          title: 'Contoh Referensi RPM Tidak Ditemukan',
          detail: 'Contoh referensi RPM tidak tersedia.',
        })
      );
    }

    const refFileId = tpl.defaultContent.referenceFileId;
    if (!refFileId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'REFERENCE_FILE_NOT_ATTACHED',
          title: 'Tidak Ada File Referensi Terlampir',
          detail: 'Contoh referensi RPM ini tidak memiliki lampiran file PDF atau DOCX.',
        })
      );
    }

    const refFile = await deps.store.findFileById(auth.user.workspaceId, refFileId);
    if (!refFile || refFile.scanStatus !== 'ready') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_NOT_READY',
          title: 'File Referensi Belum Siap',
          detail: 'File lampiran belum terverifikasi atau sudah dihapus.',
        })
      );
    }

    const disposition = c.req.query('download') === '1' ? 'attachment' : 'inline';
    const url = await deps.adapters.storage.createPresignedGetUrl({
      key: refFile.storageKey,
      filename: refFile.originalName,
      disposition,
      expiresInSec: 600,
    });

    return c.json({
      url,
      filename: refFile.originalName,
      mimeType: refFile.mimeType,
      expiresInSec: 600,
    });
  });

  // === RPM Documents, Versions & Branded Export ===

  app.get('/api/v1/rpms', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const std = c.req.query('standardType');
    const items = await deps.store.listActiveRpms(auth.user.workspaceId, {
      gradeLevel: c.req.query('gradeLevel') || undefined,
      semester: c.req.query('semester') || undefined,
      standardType: std === 'standardized' || std === 'custom' ? std : undefined,
      q: c.req.query('q') || undefined,
    });
    return c.json({ items });
  });

  app.post('/api/v1/rpms/ai-draft', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = GenerateRpmDraftSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Permintaan Draf RPM Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa topik dan kelas tujuan RPM.',
        })
      );
    }

    const { topic, gradeLevel, semester, className, durationMinutes, templateId } = parsed.data;
    const embeddings = deps.adapters.embeddings ?? new LocalHashEmbeddingAdapter(deps.env.EMBEDDING_DIMS);
    const savedTemplates = await deps.store.listRpmTemplates(auth.user.workspaceId);
    const chosenTemplate = templateId
      ? savedTemplates.find((t) => t.id === templateId) ?? savedTemplates[0] ?? null
      : savedTemplates[0] ?? null;

    // Pre-Retrieval RBAC + deleted_at IS NULL filtering over active materials
    const candidates = await deps.store.listAccessibleChunksForRag({
      workspaceId: auth.user.workspaceId,
      role: 'owner',
      enrolledClassIds: [],
    });

    const queryTokens = tokenizeForSearch(topic);
    const queryVec = await embeddings.embed(topic);
    const scored = candidates.map((cand) => ({
      id: cand.chunk.id,
      cand,
      lexicalScore: bm25LexicalScore(queryTokens, `${cand.material.title} ${cand.chunk.content}`),
      vectorScore: cosineSimilarity(queryVec, cand.chunk.embeddingJson),
    }));

    const lexicalRanked = scored
      .slice()
      .sort((a, b) => b.lexicalScore - a.lexicalScore);

    const vectorRanked = scored
      .slice()
      .sort((a, b) => b.vectorScore - a.vectorScore);

    const fused = reciprocalRankFusion(lexicalRanked, vectorRanked, 60);
    const seenMatIds = new Set<string>();
    const citations: Array<{ materialId: string; title: string; snippet: string }> = [];

    for (const entry of fused) {
      const cand = entry.item.cand;
      if (seenMatIds.has(cand.material.id)) continue;
      seenMatIds.add(cand.material.id);
      citations.push({
        materialId: cand.material.id,
        title: cand.material.title,
        snippet: cand.chunk.content.slice(0, 180),
      });
      if (citations.length >= 3) break;
    }

    const openingMin = Math.max(10, Math.round(durationMinutes * 0.15));
    const closingMin = Math.max(10, Math.round(durationMinutes * 0.15));
    const coreMin = Math.max(10, durationMinutes - openingMin - closingMin);

    const citedSummary =
      citations.length > 0
        ? citations.map((cit) => `${cit.title}: ${cit.snippet}`).join(' | ')
        : `Materi inti Bahasa Inggris Kelas ${gradeLevel} tentang ${topic}.`;

    const tplContent = chosenTemplate?.defaultContent;
    const draftContent: RpmContent = RpmContentSchema.parse({
      schoolName: tplContent?.schoolName || 'SMP Negeri 4 Kota Serang',
      teacherName: tplContent?.teacherName || 'Uus Sri Rahayuningsih, S.Pd.',
      academicYear: tplContent?.academicYear || '2026/2027',
      phase: tplContent?.phase || 'Fase D',
      semester,
      className,
      durationMinutes,
      meetingCount: tplContent?.meetingCount ?? 1,
      topic,
      studentCharacteristics: `Peserta didik kelas ${className} siap mengikuti pembelajaran aktif berbasis teks kontekstual.`,
      cpText: `Pada akhir Fase D, peserta didik memahami gagasan utama dan informasi rinci serta memproduksi teks terkait ${topic} secara runtut.`,
      tpList: [
        `Mengidentifikasi struktur dan kosakata penting pada teks tentang ${topic}.`,
        `Menyusun serta mempresentasikan draf singkat mengenai ${topic} dalam kelompok.`,
      ],
      learningMaterials: citedSummary,
      graduateProfileDimensions:
        tplContent?.graduateProfileDimensions && tplContent.graduateProfileDimensions.length > 0
          ? tplContent.graduateProfileDimensions
          : ['Penalaran Kritis', 'Kolaborasi', 'Komunikasi'],
      pedagogicalPractice: tplContent?.pedagogicalPractice || 'Pembelajaran berbasis teks dan diskusi berpasangan.',
      learningPartnership: tplContent?.learningPartnership || 'Kolaborasi antar siswa serta umpan balik teman sebaya.',
      learningEnvironment: `Ruang kelas ${className} SMP Negeri 4 Kota Serang dengan papan proyektor interaktif.`,
      digitalTechnology: tplContent?.digitalTechnology || 'Bahan ajar digital kelas dan kuis interaktif.',
      learningExperience: {
        opening: {
          durationMinutes: openingMin,
          activities: [`Salam pembuka, apersepsi topik ${topic}, dan penyampaian tujuan belajar.`],
        },
        core: {
          durationMinutes: coreMin,
          activities: [
            `Membaca bahan ajar sumber tentang ${topic} dan mencatat kosakata utama.`,
            `Berdiskusi berpasangan menyusun latihan atau paragraf pendek sesuai konteks.`,
          ],
        },
        closing: {
          durationMinutes: closingMin,
          activities: ['Refleksi pemahaman kelas, konfirmasi hasil kerja, dan rencana pertemuan berikutnya.'],
        },
      },
      assessmentPlan: `Penilaian pemahaman konsep, ketepatan kosakata, dan keaktifan diskusi topik ${topic}.`,
      reflection: tplContent?.reflection || 'Guru mencatat bagian materi yang perlu penguatan tambahan pada pertemuan selanjutnya.',
      resources: [
        'Buku Bahasa Inggris Kelas VIII Kurikulum Merdeka',
        ...(tplContent?.referenceFileName ? [`Referensi Resmi: ${tplContent.referenceFileName}`] : []),
        ...citations.map((cit) => cit.title),
      ],
      linkedMaterialIds: citations.map((cit) => cit.materialId),
      embeddedImageUrls: [],
      customSections: [
        ...(tplContent?.customSections ?? []),
        ...(tplContent?.referenceFileExcerpt
          ? [{ heading: 'Ringkasan Dokumen Referensi', body: tplContent.referenceFileExcerpt.slice(0, 2000) }]
          : []),
      ],
      includeLetterhead: tplContent?.includeLetterhead ?? true,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_AI_DRAFT_GENERATED',
      resourceType: 'rpm',
      resourceId: null,
      metadata: { topic, citedCount: citations.length, templateId: chosenTemplate?.id ?? null },
    });

    return c.json({
      title: `RPM - ${topic} (Kelas ${className})`,
      draftContent,
      citations,
      usedTemplateName: chosenTemplate?.name ?? null,
    });
  });

  app.post('/api/v1/rpms', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateRpmSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Dokumen RPM Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa kelengkapan kolom RPM.',
          errors: parsed.error.issues.map((iss) => ({ field: iss.path.join('.'), message: iss.message })),
        })
      );
    }

    const ssrf = assertNoSsrf(parsed.data.content, deps.env.ASSET_PUBLIC_BASE_URL);
    if (!ssrf.safe) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'SSRF_URL_BLOCKED',
          title: 'URL Aset Eksternal/Internal Diblokir (Anti-SSRF)',
          detail: ssrf.blockedUrls[0]?.reason ?? 'URL aset pada RPM ditolak oleh filter keamanan Anti-SSRF.',
          errors: ssrf.blockedUrls.map((b) => ({ field: 'content', message: `${b.url}: ${b.reason}` })),
        })
      );
    }

    if (parsed.data.folderId) {
      const targetFolder = await deps.store.getActiveFolder(auth.user.workspaceId, parsed.data.folderId);
      if (!targetFolder || targetFolder.scope !== 'rpms') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Folder RPM Tidak Valid',
            detail: 'Folder tujuan tidak ditemukan pada kategori RPM.',
          })
        );
      }
    }

    const sanitizedCreateContent: RpmContent = parsed.data.content.richDocumentHtml
      ? {
          ...parsed.data.content,
          richDocumentHtml: sanitizeRichDocumentHtml(parsed.data.content.richDocumentHtml, deps.env.ASSET_PUBLIC_BASE_URL),
        }
      : parsed.data.content;

    const created = await deps.store.createRpmDocument({
      workspaceId: auth.user.workspaceId,
      folderId: parsed.data.folderId ?? null,
      title: parsed.data.title,
      subject: parsed.data.subject,
      gradeLevel: parsed.data.gradeLevel,
      semester: parsed.data.semester,
      standardType: parsed.data.standardType,
      content: sanitizedCreateContent,
      changeSummary: parsed.data.changeSummary,
      createdBy: auth.user.id,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_CREATED',
      resourceType: 'rpm',
      resourceId: created.rpm.id,
      metadata: { title: created.rpm.title, standardType: created.rpm.standardType, version: created.version.versionNumber },
    });

    return c.json(created, 201);
  });

  app.get('/api/v1/rpms/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const rpm = await deps.store.getActiveRpmById(auth.user.workspaceId, rpmId);
    if (!rpm) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'RPM tidak ditemukan atau sudah dipindahkan ke Smart Trash.',
        })
      );
    }

    const versions = await deps.store.listRpmVersions(auth.user.workspaceId, rpmId);
    return c.json({ rpm, versions });
  });

  app.patch('/api/v1/rpms/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const existing = await deps.store.getActiveRpmById(auth.user.workspaceId, rpmId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'RPM tidak ditemukan atau sudah berada di Smart Trash.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateRpmSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan RPM Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa format pembaruan RPM.',
        })
      );
    }

    if (parsed.data.folderId) {
      const targetFolder = await deps.store.getActiveFolder(auth.user.workspaceId, parsed.data.folderId);
      if (!targetFolder || targetFolder.scope !== 'rpms') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Folder RPM Tidak Valid',
            detail: 'Folder tujuan tidak ditemukan pada kategori RPM.',
          })
        );
      }
    }

    const isFolderOnlyMove =
      parsed.data.folderId !== undefined &&
      parsed.data.title === undefined &&
      parsed.data.subject === undefined &&
      parsed.data.gradeLevel === undefined &&
      parsed.data.semester === undefined &&
      parsed.data.standardType === undefined &&
      parsed.data.content === undefined;

    if (isFolderOnlyMove) {
      const moved = await deps.store.moveRpmDocument(auth.user.workspaceId, rpmId, parsed.data.folderId ?? null);
      return c.json({ rpm: moved });
    }

    const mergedRaw = {
      ...existing.content,
      ...(parsed.data.content ?? {}),
      learningExperience: parsed.data.content?.learningExperience
        ? {
          opening: parsed.data.content.learningExperience.opening ?? existing.content.learningExperience.opening,
          core: parsed.data.content.learningExperience.core ?? existing.content.learningExperience.core,
          closing: parsed.data.content.learningExperience.closing ?? existing.content.learningExperience.closing,
        }
        : existing.content.learningExperience,
    };

    const validatedContent = RpmContentSchema.safeParse(mergedRaw);
    if (!validatedContent.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Struktur Konten RPM Tidak Valid',
          detail: validatedContent.error.issues[0]?.message ?? 'Konten RPM tidak memenuhi skema.',
        })
      );
    }

    const targetStandardType: RpmStandardType = parsed.data.standardType ?? existing.standardType;
    const stdIssues = validateStandardizedRpmContent(targetStandardType, validatedContent.data);
    if (stdIssues.length > 0) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'RPM Standar Kurikulum Belum Lengkap',
          detail: stdIssues[0].message,
          errors: stdIssues.map((iss) => ({ field: iss.path.join('.'), message: iss.message })),
        })
      );
    }

    const ssrf = assertNoSsrf(validatedContent.data, deps.env.ASSET_PUBLIC_BASE_URL);
    if (!ssrf.safe) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'SSRF_URL_BLOCKED',
          title: 'URL Aset Eksternal/Internal Diblokir (Anti-SSRF)',
          detail: ssrf.blockedUrls[0]?.reason ?? 'URL aset pada RPM ditolak oleh filter keamanan Anti-SSRF.',
          errors: ssrf.blockedUrls.map((b) => ({ field: 'content', message: `${b.url}: ${b.reason}` })),
        })
      );
    }

    const sanitizedPatchContent: RpmContent = validatedContent.data.richDocumentHtml
      ? {
          ...validatedContent.data,
          richDocumentHtml: sanitizeRichDocumentHtml(validatedContent.data.richDocumentHtml, deps.env.ASSET_PUBLIC_BASE_URL),
        }
      : validatedContent.data;

    const updated = await deps.store.updateRpmDocument({
      workspaceId: auth.user.workspaceId,
      rpmId,
      folderId: parsed.data.folderId,
      title: parsed.data.title,
      subject: parsed.data.subject,
      gradeLevel: parsed.data.gradeLevel,
      semester: parsed.data.semester,
      standardType: targetStandardType,
      content: sanitizedPatchContent,
      changeSummary: parsed.data.changeSummary,
      updatedBy: auth.user.id,
    });
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'Gagal memperbarui RPM.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_UPDATED',
      resourceType: 'rpm',
      resourceId: rpmId,
      metadata: { version: updated.version.versionNumber, changeSummary: parsed.data.changeSummary },
    });

    return c.json(updated);
  });

  app.delete('/api/v1/rpms/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const deleted = await deps.store.softDeleteRpmDocument({
      workspaceId: auth.user.workspaceId,
      rpmId,
      deletedBy: auth.user.id,
      purgeAt: computePurgeAt(),
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'RPM tidak ditemukan atau sudah berada di Smart Trash.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_SOFT_DELETED',
      resourceType: 'rpm',
      resourceId: rpmId,
      metadata: { trashRecordId: deleted.record.id },
    });

    return c.json({ deleted: true, trashRecord: deleted.record });
  });

  app.post('/api/v1/rpms/:id/duplicate', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => ({}));
    const parsed = DuplicateRpmSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Parameter Duplikasi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa target kelas atau semester duplikasi.',
        })
      );
    }

    const sourceRpmId = c.req.param('id');
    const duplicated = await deps.store.duplicateRpmDocument({
      workspaceId: auth.user.workspaceId,
      sourceRpmId,
      ...parsed.data,
      createdBy: auth.user.id,
    });
    if (!duplicated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Sumber Tidak Ditemukan',
          detail: 'RPM sumber tidak ditemukan atau sudah dihapus.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_DUPLICATED',
      resourceType: 'rpm',
      resourceId: duplicated.rpm.id,
      metadata: { sourceRpmId, targetClass: duplicated.rpm.content.className },
    });

    return c.json(duplicated, 201);
  });

  app.get('/api/v1/rpms/:id/versions', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const rpm = await deps.store.getActiveRpmById(auth.user.workspaceId, rpmId);
    if (!rpm) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'RPM tidak ditemukan atau sudah berada di Smart Trash.',
        })
      );
    }

    const items = await deps.store.listRpmVersions(auth.user.workspaceId, rpmId);
    return c.json({ items });
  });

  app.post('/api/v1/rpms/:id/versions/:versionNumber/restore', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const versionNumber = Number(c.req.param('versionNumber'));
    if (!Number.isInteger(versionNumber) || versionNumber < 1) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_VERSION_NUMBER',
          title: 'Nomor Versi Tidak Valid',
          detail: 'Nomor versi harus berupa bilangan bulat positif.',
        })
      );
    }

    const restored = await deps.store.restoreRpmVersion({
      workspaceId: auth.user.workspaceId,
      rpmId,
      versionNumber,
      actorId: auth.user.id,
    });
    if (!restored) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_VERSION_NOT_FOUND',
          title: 'Versi RPM Tidak Ditemukan',
          detail: `Versi v${versionNumber} tidak ditemukan pada dokumen ini.`,
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_VERSION_RESTORED',
      resourceType: 'rpm',
      resourceId: rpmId,
      metadata: { restoredFromVersion: versionNumber, newVersionNumber: restored.version.versionNumber, auditRef: randomUUID() },
    });

    return c.json(restored);
  });

  app.get('/api/v1/rpms/:id/export', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const rpm = await deps.store.getActiveRpmById(auth.user.workspaceId, rpmId);
    if (!rpm) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'RPM tidak ditemukan atau sudah dipindahkan ke Smart Trash.',
        })
      );
    }

    // Defense-in-depth TM-10 Anti-SSRF check immediately prior to export rendering
    const ssrf = assertNoSsrf(rpm.content, deps.env.ASSET_PUBLIC_BASE_URL);
    if (!ssrf.safe) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'SSRF_URL_BLOCKED',
          title: 'Ekspor Diblokir oleh Filter Anti-SSRF',
          detail: ssrf.blockedUrls[0]?.reason ?? 'Dokumen mengandung URL aset tidak sah.',
          errors: ssrf.blockedUrls.map((b) => ({ field: 'content', message: `${b.url}: ${b.reason}` })),
        })
      );
    }

    const format = (c.req.query('format') ?? 'pdf').toLowerCase();
    if (format !== 'pdf' && format !== 'docx' && format !== 'html') {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'UNSUPPORTED_EXPORT_FORMAT',
          title: 'Format Ekspor Tidak Didukung',
          detail: 'Gunakan format=pdf, format=docx, atau format=html.',
        })
      );
    }

    const letterheadParam = c.req.query('letterhead');
    const includeLetterhead =
      letterheadParam === undefined
        ? rpm.content.includeLetterhead !== false
        : letterheadParam === '1' || letterheadParam === 'true';

    const docPartRaw = (c.req.query('docPart') ?? 'rpm').toLowerCase();
    const docPart: 'rpm' | 'lkm' | 'combined' =
      docPartRaw === 'lkm' ? 'lkm' : docPartRaw === 'combined' ? 'combined' : 'rpm';
    const sourceRaw = (c.req.query('source') ?? 'auto').toLowerCase();
    const source: 'auto' | 'structured' | 'word' =
      sourceRaw === 'word' ? 'word' : sourceRaw === 'structured' ? 'structured' : 'auto';

    const slug = sanitizeFilenameSlug(rpm.title);
    const prefix = docPart === 'lkm' ? 'LKM' : docPart === 'combined' ? 'Perangkat-Ajar' : 'RPM';

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_EXPORTED',
      resourceType: 'rpm',
      resourceId: rpm.id,
      metadata: { format, docPart, source, includeLetterhead, version: rpm.currentVersionNumber },
    });

    if (format === 'html') {
      const html = renderRpmPrintHtml(rpm, { includeLetterhead, docPart, source });
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://files.uussrir.my.id",
          'Cache-Control': 'private, no-store',
        },
      });
    }

    if (format === 'docx') {
      const bytes = renderRpmDocx(rpm, { includeLetterhead, docPart, source });
      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${prefix}-Uus-Sri-Rahayuningsih-${slug}.docx"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    const pdfBytes = renderRpmPdf(rpm, { includeLetterhead, docPart, source });
    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${prefix}-Uus-Sri-Rahayuningsih-${slug}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  });

  app.post('/api/v1/rpms/import-docx', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = (await c.req.json().catch(() => null)) as {
      filename?: string;
      contentBase64?: string;
    } | null;
    if (!raw || !raw.contentBase64 || typeof raw.contentBase64 !== 'string') {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_DOCX_PAYLOAD',
          title: 'File Word Belum Dipilih',
          detail: 'Unggah file Word (.docx) untuk diimpor ke pengolah kata.',
        })
      );
    }

    const cleanB64 = raw.contentBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    const bytes = Buffer.from(cleanB64, 'base64');
    try {
      const result = extractHtmlFromDocxBytes(new Uint8Array(bytes));
      const baseName = (raw.filename || 'Dokumen Word').replace(/\.docx$/i, '').trim();
      return c.json({
        html: result.html,
        plainTextPreview: result.plainTextPreview,
        wordCount: result.wordCount,
        titleSuggestion: baseName || 'Dokumen Impor Word',
      });
    } catch (err) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_DOCX_ARCHIVE',
          title: 'Gagal Membaca File Word (.docx)',
          detail: err instanceof Error ? err.message : 'Pastikan file berformat .docx (Microsoft Word modern).',
        })
      );
    }
  });

  app.get('/api/v1/rpms/assets/:fileId/url', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const fileId = c.req.param('fileId');
    const rec = await deps.store.findFileById(auth.user.workspaceId, fileId);
    if (!rec || rec.scanStatus !== 'ready') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ASSET_NOT_FOUND',
          title: 'Gambar Tidak Ditemukan',
          detail: 'File gambar belum terverifikasi atau sudah dihapus.',
        })
      );
    }
    if (rec.mimeType !== 'image/png' && rec.mimeType !== 'image/jpeg') {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'UNSUPPORTED_IMAGE_FORMAT',
          title: 'Format Gambar Tidak Didukung',
          detail: 'Hanya gambar PNG dan JPEG yang dapat disisipkan ke pengolah kata.',
        })
      );
    }

    const url = await deps.adapters.storage.createPresignedGetUrl({
      key: rec.storageKey,
      filename: rec.originalName,
      disposition: 'inline',
      expiresInSec: 3600,
    });
    return c.json({
      url,
      filename: rec.originalName,
      mimeType: rec.mimeType,
    });
  });

  app.post('/api/v1/rpms/:id/publish-lkm-material', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rpmId = c.req.param('id');
    const rpm = await deps.store.getActiveRpmById(auth.user.workspaceId, rpmId);
    if (!rpm) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'RPM_NOT_FOUND',
          title: 'Dokumen RPM Tidak Ditemukan',
          detail: 'RPM tidak ditemukan atau sudah berada di Tempat Sampah.',
        })
      );
    }

    const raw = (await c.req.json().catch(() => ({}))) as {
      classIds?: string[];
      visibility?: 'class' | 'public' | 'private';
    };
    const classIds = Array.isArray(raw.classIds) ? raw.classIds : [];
    const visibility = raw.visibility === 'public' || raw.visibility === 'private' ? raw.visibility : 'class';

    const ws = rpm.content.worksheet;
    const lkmTitle = ws?.title?.trim() || `LKM - ${rpm.title}`;
    const objectives = (ws?.learningObjectives ?? rpm.content.tpList ?? [])
      .map((t, i) => `${i + 1}. ${t}`)
      .join('\n');
    const activitiesText = (ws?.activities ?? [])
      .map(
        (act) =>
          `${act.title}\n${act.instruction ? `${act.instruction}\n` : ''}${(act.prompts ?? []).map((p) => `- ${p}`).join('\n')}`
      )
      .join('\n\n');
    const reflectionsText = (ws?.reflectionPrompts ?? []).map((r, i) => `${i + 1}. ${r}`).join('\n');

    const contentText = [
      ws?.subtitle || `${rpm.subject} | Kelas ${rpm.gradeLevel} (${rpm.content.className || ''})`,
      objectives ? `Tujuan Pembelajaran:\n${objectives}` : '',
      ws?.materialSummary ? `Ringkasan Materi:\n${ws.materialSummary}` : rpm.content.learningMaterials || '',
      ws?.instructions ? `Petunjuk Kerja:\n${ws.instructions}` : '',
      activitiesText,
      reflectionsText ? `Refleksi Murid:\n${reflectionsText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const material = await deps.store.createMaterial({
      workspaceId: auth.user.workspaceId,
      folderId: null,
      title: lkmTitle,
      subject: rpm.subject,
      description: `Lembar Kerja Murid terhubung dengan ${rpm.title}.`,
      contentText,
      visibility,
      classIds: visibility === 'class' ? classIds : [],
      currentFileId: null,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'RPM_LKM_PUBLISHED',
      resourceType: 'material',
      resourceId: material.id,
      metadata: { rpmId: rpm.id, visibility, classCount: classIds.length },
    });

    return c.json({ material }, 201);
  });

  // === Academic Calendars (1-Year 2-Semester Planning + Reference Embed + Holiday Sync) ===

  const ALLOWED_CALENDAR_REF_MIMES = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'image/png',
    'image/jpeg',
    'image/jpg',
  ]);

  app.get('/api/v1/academic-calendars', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const calendars = await deps.store.listAcademicCalendars(auth.user.workspaceId);
    return c.json({
      items: calendars.map((cal) => ({
        ...cal,
        stats: computeCalendarStats(cal.scheduleEntries, cal.events),
      })),
    });
  });

  app.post('/api/v1/academic-calendars', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAcademicCalendarSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Kalender Akademik Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa tanggal semester dan hari pertemuan.',
        })
      );
    }

    let refName = parsed.data.referenceFileName ?? null;
    let refMime = parsed.data.referenceFileMime ?? null;
    if (parsed.data.referenceFileId) {
      const refFile = await deps.store.findFileById(auth.user.workspaceId, parsed.data.referenceFileId);
      if (!refFile || refFile.scanStatus !== 'ready') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'REFERENCE_FILE_NOT_READY',
            title: 'File Kalender Referensi Belum Siap',
            detail: 'File lampiran kalender belum ditemukan atau gagal melewati pemeriksaan.',
          })
        );
      }
      if (!ALLOWED_CALENDAR_REF_MIMES.has(refFile.mimeType.toLowerCase())) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'UNSUPPORTED_CALENDAR_REFERENCE_FORMAT',
            title: 'Format Lampiran Kalender Tidak Didukung',
            detail: 'Unggah kalender pendidikan dalam format PDF, Word (.docx), PNG, atau JPEG (SVG ditolak).',
          })
        );
      }
      refName = refName ?? refFile.originalName;
      refMime = refMime ?? refFile.mimeType;
    }

    const baseEvents: CalendarEvent[] =
      parsed.data.events.length > 0 ? parsed.data.events : SMPN4_SERANG_2026_2027_EVENTS;
    const extractedFromNotes =
      parsed.data.referenceExcerpt.trim().length > 0
        ? extractCalendarEventsFromText(parsed.data.referenceExcerpt)
        : [];
    const mergedEvents = [...baseEvents];
    for (const ev of extractedFromNotes) {
      if (!mergedEvents.some((m) => m.date === ev.date && m.title.toLowerCase() === ev.title.toLowerCase())) {
        mergedEvents.push(ev);
      }
    }

    const scheduleResult =
      parsed.data.scheduleEntries.length > 0
        ? {
            entries: parsed.data.scheduleEntries,
            stats: computeCalendarStats(parsed.data.scheduleEntries, mergedEvents),
          }
        : generateAnnualEnglishSchedule({
            semester1Start: parsed.data.semester1Start,
            semester1End: parsed.data.semester1End,
            semester2Start: parsed.data.semester2Start,
            semester2End: parsed.data.semester2End,
            meetingDays: parsed.data.meetingDays,
            events: mergedEvents,
          });

    const calendar = await deps.store.createAcademicCalendar({
      workspaceId: auth.user.workspaceId,
      academicYearId: parsed.data.academicYearId ?? null,
      title: parsed.data.title,
      schoolName: parsed.data.schoolName,
      subject: parsed.data.subject,
      gradeLevel: parsed.data.gradeLevel,
      meetingsPerWeek: parsed.data.meetingDays.length,
      meetingDays: parsed.data.meetingDays,
      semester1Start: parsed.data.semester1Start,
      semester1End: parsed.data.semester1End,
      semester2Start: parsed.data.semester2Start,
      semester2End: parsed.data.semester2End,
      referenceFileId: parsed.data.referenceFileId ?? null,
      referenceFileName: refName,
      referenceFileMime: refMime,
      referenceExcerpt: parsed.data.referenceExcerpt,
      events: mergedEvents,
      scheduleEntries: scheduleResult.entries,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'ACADEMIC_CALENDAR_CREATED',
      resourceType: 'academic_calendar',
      resourceId: calendar.id,
      metadata: { title: calendar.title, totalMeetings: scheduleResult.stats.totalMeetings },
    });

    return c.json({ calendar: { ...calendar, stats: scheduleResult.stats }, stats: scheduleResult.stats }, 201);
  });

  app.patch('/api/v1/academic-calendars/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const calendarId = c.req.param('id');
    const existing = await deps.store.getAcademicCalendarById(auth.user.workspaceId, calendarId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACADEMIC_CALENDAR_NOT_FOUND',
          title: 'Kalender Akademik Tidak Ditemukan',
          detail: 'Kalender akademik tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateAcademicCalendarSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Kalender Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa format tanggal atau jadwal pertemuan.',
        })
      );
    }

    let nextRefName = parsed.data.referenceFileName !== undefined ? parsed.data.referenceFileName : existing.referenceFileName;
    let nextRefMime = parsed.data.referenceFileMime !== undefined ? parsed.data.referenceFileMime : existing.referenceFileMime;

    if (parsed.data.referenceFileId && parsed.data.referenceFileId !== existing.referenceFileId) {
      const refFile = await deps.store.findFileById(auth.user.workspaceId, parsed.data.referenceFileId);
      if (!refFile || refFile.scanStatus !== 'ready') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'REFERENCE_FILE_NOT_READY',
            title: 'File Kalender Referensi Belum Siap',
            detail: 'File lampiran kalender tidak ditemukan atau belum siap.',
          })
        );
      }
      if (!ALLOWED_CALENDAR_REF_MIMES.has(refFile.mimeType.toLowerCase())) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'UNSUPPORTED_CALENDAR_REFERENCE_FORMAT',
            title: 'Format Lampiran Kalender Tidak Didukung',
            detail: 'Unggah kalender pendidikan dalam format PDF, Word (.docx), PNG, atau JPEG (SVG ditolak).',
          })
        );
      }
      nextRefName = refFile.originalName;
      nextRefMime = refFile.mimeType;
    }

    const nextEvents = parsed.data.events ?? existing.events;
    const nextSem1Start = parsed.data.semester1Start ?? existing.semester1Start;
    const nextSem1End = parsed.data.semester1End ?? existing.semester1End;
    const nextSem2Start = parsed.data.semester2Start ?? existing.semester2Start;
    const nextSem2End = parsed.data.semester2End ?? existing.semester2End;
    const nextMeetingDays = parsed.data.meetingDays ?? existing.meetingDays;

    let nextEntries = parsed.data.scheduleEntries ?? existing.scheduleEntries;
    if (parsed.data.regenerateSchedule) {
      nextEntries = generateAnnualEnglishSchedule({
        semester1Start: nextSem1Start,
        semester1End: nextSem1End,
        semester2Start: nextSem2Start,
        semester2End: nextSem2End,
        meetingDays: nextMeetingDays,
        events: nextEvents,
        existingEntries: nextEntries,
      }).entries;
    }

    const updated = await deps.store.updateAcademicCalendar(auth.user.workspaceId, calendarId, {
      ...parsed.data,
      meetingsPerWeek: nextMeetingDays.length,
      meetingDays: nextMeetingDays,
      referenceFileName: nextRefName,
      referenceFileMime: nextRefMime,
      events: nextEvents,
      scheduleEntries: nextEntries,
    });
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACADEMIC_CALENDAR_NOT_FOUND',
          title: 'Kalender Akademik Tidak Ditemukan',
          detail: 'Gagal memperbarui kalender akademik.',
        })
      );
    }

    const stats = computeCalendarStats(updated.scheduleEntries, updated.events);
    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'ACADEMIC_CALENDAR_UPDATED',
      resourceType: 'academic_calendar',
      resourceId: updated.id,
      metadata: { totalMeetings: stats.totalMeetings, regenerated: Boolean(parsed.data.regenerateSchedule) },
    });

    return c.json({ calendar: { ...updated, stats }, stats });
  });

  app.delete('/api/v1/academic-calendars/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const calendarId = c.req.param('id');
    const deleted = await deps.store.deleteAcademicCalendar(auth.user.workspaceId, calendarId);
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACADEMIC_CALENDAR_NOT_FOUND',
          title: 'Kalender Akademik Tidak Ditemukan',
          detail: 'Kalender akademik tidak tersedia.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'ACADEMIC_CALENDAR_DELETED',
      resourceType: 'academic_calendar',
      resourceId: calendarId,
      metadata: {},
    });

    return c.json({ deleted: true });
  });

  app.get('/api/v1/academic-calendars/:id/file-url', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;
    c.header('Cache-Control', 'no-store');

    const cal = await deps.store.getAcademicCalendarById(auth.user.workspaceId, c.req.param('id'));
    if (!cal || !cal.referenceFileId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'REFERENCE_FILE_NOT_ATTACHED',
          title: 'Lampiran Kalender Belum Tersedia',
          detail: 'Kalender ini belum memiliki file lampiran PDF, DOCX, PNG, atau JPEG.',
        })
      );
    }

    const refFile = await deps.store.findFileById(auth.user.workspaceId, cal.referenceFileId);
    if (!refFile || refFile.scanStatus !== 'ready') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_NOT_READY',
          title: 'File Kalender Belum Siap',
          detail: 'File lampiran belum terverifikasi atau sudah dihapus.',
        })
      );
    }

    const disposition = c.req.query('download') === '1' ? 'attachment' : 'inline';
    const url = await deps.adapters.storage.createPresignedGetUrl({
      key: refFile.storageKey,
      filename: refFile.originalName,
      disposition,
      expiresInSec: 600,
    });

    return c.json({
      url,
      filename: refFile.originalName,
      mimeType: refFile.mimeType,
      expiresInSec: 600,
    });
  });

  app.get('/api/v1/academic-calendars/:id/export.ics', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const cal = await deps.store.getAcademicCalendarById(auth.user.workspaceId, c.req.param('id'));
    if (!cal) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACADEMIC_CALENDAR_NOT_FOUND',
          title: 'Kalender Akademik Tidak Ditemukan',
          detail: 'Kalender akademik tidak tersedia.',
        })
      );
    }

    const escapeIcsText = (raw: string) =>
      raw
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');

    const toCompactDate = (iso: string) => iso.replace(/-/g, '').slice(0, 8);
    const nextCompactDay = (iso: string) => {
      const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return toCompactDate(iso);
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
      return d.toISOString().slice(0, 10).replace(/-/g, '');
    };

    const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Uus Teaching Workspace//SMP Negeri 4 Kota Serang//ID',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeIcsText(cal.title)}`,
    ];

    for (const slot of cal.scheduleEntries) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${slot.id}@uussrir.my.id`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toCompactDate(slot.date)}`,
        `DTEND;VALUE=DATE:${nextCompactDay(slot.date)}`,
        `SUMMARY:${escapeIcsText(`${cal.subject} P${slot.meetingNumber} (Sem ${slot.semester}) - ${slot.topic}`)}`,
        `LOCATION:${escapeIcsText(cal.schoolName)}`,
        `DESCRIPTION:${escapeIcsText(`Kelas ${cal.gradeLevel} | Pekan ${slot.weekNumber} | Cakupan ${slot.meetingSpan} pertemuan${slot.notes ? ` | ${slot.notes}` : ''}`)}`,
        'END:VEVENT'
      );
    }

    for (const ev of cal.events) {
      const endIso = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${ev.id}@uussrir.my.id`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toCompactDate(ev.date)}`,
        `DTEND;VALUE=DATE:${nextCompactDay(endIso)}`,
        `SUMMARY:${escapeIcsText(ev.title)}`,
        `LOCATION:${escapeIcsText(cal.schoolName)}`,
        `DESCRIPTION:${escapeIcsText(ev.blocksTeaching ? 'Tidak ada KBM reguler' : 'Agenda kegiatan sekolah')}`,
        'END:VEVENT'
      );
    }

    lines.push('END:VCALENDAR');
    const slug = sanitizeFilenameSlug(cal.title);
    return new Response(`${lines.join('\r\n')}\r\n`, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${slug}.ics"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  });

  app.post('/api/v1/academic-calendars/sync-holidays', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = (await c.req.json().catch(() => ({}))) as { years?: number[] };
    const years = Array.isArray(raw.years) && raw.years.length > 0 ? raw.years.slice(0, 3) : [2026, 2027];
    const events: CalendarEvent[] = [];
    let usedPublicApi = false;

    for (const yr of years) {
      let fetchedOk = false;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`https://tanggalmerah.upset.dev/api/holidays?year=${encodeURIComponent(String(yr))}`, {
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { data?: Array<{ date?: string; name?: string; description?: string }> };
          if (Array.isArray(json.data) && json.data.length > 0) {
            fetchedOk = true;
            usedPublicApi = true;
            for (const item of json.data) {
              if (!item.date || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
              events.push({
                id: `pub-${yr}-${item.date}`,
                date: item.date,
                endDate: null,
                title: (item.name || item.description || 'Hari Libur Nasional').slice(0, 180),
                category: 'holiday',
                blocksTeaching: true,
                source: 'national_holiday',
              });
            }
          }
        }
      } catch {
        // Network unreachable inside local/offline mode -> fall back cleanly to built-in SKB holidays
        fetchedOk = false;
      }

      if (!fetchedOk) {
        const builtin = INDONESIA_BUILTIN_HOLIDAYS_BY_YEAR[yr] ?? [];
        for (const ev of builtin) events.push({ ...ev });
      }
    }

    return c.json({
      source: usedPublicApi ? 'public_api' : 'builtin_skb',
      years,
      events,
    });
  });
}
