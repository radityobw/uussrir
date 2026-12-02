import type { Hono } from 'hono';
import type { AdapterRegistry } from '@uussrir/adapters';
import {
  computePurgeAt,
  CreateFormSchema,
  createProblem,
  exportRowsToSafeCsv,
  exportRowsToSafeExcelXml,
  generateOpaqueToken,
  gradeFormSubmission,
  hashToken,
  PublicFormSubmitSchema,
  ShareLinkCreateSchema,
  toPublicFormSchema,
  UpdateFormSchema,
  validateFormDag,
  validateSubmissionAgainstForm,
  type AppEnv,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { extractClientIp, problemJson, requireOwnerRole, requireSession } from './http.js';

export function registerFormsRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  // Teacher Form Builder CRUD (M03 Data Collection)
  app.get('/api/v1/forms', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const forms = await deps.store.listActiveForms(auth.user.workspaceId);
    const withCounts = await Promise.all(
      forms.map(async (f) => ({
        ...f,
        submissionCount: await deps.store.countFormSubmissions(auth.user.workspaceId, f.id),
      }))
    );
    return c.json({ items: withCounts });
  });

  app.post('/api/v1/forms', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateFormSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Skema Formulir Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa daftar field formulir.',
        })
      );
    }

    const dagCheck = validateFormDag(parsed.data.schema.fields);
    if (!dagCheck.valid) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'FORM_CONDITIONAL_CYCLE',
          title: 'Aturan Kondisi Formulir Tidak Valid',
          detail: dagCheck.reason ?? 'Aturan conditional logic membentuk siklus atau merujuk field yang tidak ada.',
        })
      );
    }

    if (parsed.data.folderId) {
      const targetFolder = await deps.store.getActiveFolder(auth.user.workspaceId, parsed.data.folderId);
      if (!targetFolder || targetFolder.scope !== 'forms') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Folder Formulir Tidak Valid',
            detail: 'Folder tujuan tidak ditemukan pada kategori Formulir.',
          })
        );
      }
    }

    const form = await deps.store.createForm({
      workspaceId: auth.user.workspaceId,
      folderId: parsed.data.folderId ?? null,
      title: parsed.data.title,
      purpose: parsed.data.purpose,
      status: parsed.data.status,
      maxSubmissions: parsed.data.maxSubmissions ?? null,
      schemaJson: parsed.data.schema,
    });
    return c.json({ form }, 201);
  });

  app.patch('/api/v1/forms/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateFormSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Formulir Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa data formulir.',
        })
      );
    }

    if (parsed.data.schema) {
      const dagCheck = validateFormDag(parsed.data.schema.fields);
      if (!dagCheck.valid) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FORM_CONDITIONAL_CYCLE',
            title: 'Aturan Kondisi Formulir Tidak Valid',
            detail: dagCheck.reason ?? 'Aturan conditional logic membentuk siklus.',
          })
        );
      }
    }

    if (parsed.data.folderId) {
      const targetFolder = await deps.store.getActiveFolder(auth.user.workspaceId, parsed.data.folderId);
      if (!targetFolder || targetFolder.scope !== 'forms') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Folder Formulir Tidak Valid',
            detail: 'Folder tujuan tidak ditemukan pada kategori Formulir.',
          })
        );
      }
    }

    const form = await deps.store.updateForm(auth.user.workspaceId, c.req.param('id'), {
      folderId: parsed.data.folderId,
      title: parsed.data.title,
      purpose: parsed.data.purpose,
      status: parsed.data.status,
      maxSubmissions: parsed.data.maxSubmissions,
      schemaJson: parsed.data.schema,
    });
    if (!form) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_FOUND',
          title: 'Formulir Tidak Ditemukan',
          detail: 'Formulir aktif tidak tersedia.',
        })
      );
    }
    return c.json({ form });
  });

  app.delete('/api/v1/forms/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const deleted = await deps.store.softDeleteForm({
      workspaceId: auth.user.workspaceId,
      formId: c.req.param('id'),
      deletedBy: auth.user.id,
      purgeAt: computePurgeAt(new Date(), 30),
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_FOUND',
          title: 'Formulir Tidak Ditemukan',
          detail: 'Formulir tidak ada atau sudah di Trash.',
        })
      );
    }
    return c.json({ ok: true, trashRecord: deleted.record });
  });

  app.post('/api/v1/forms/:id/share-links', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const formId = c.req.param('id');
    const form = await deps.store.getActiveFormById(auth.user.workspaceId, formId);
    if (!form) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_FOUND',
          title: 'Formulir Tidak Ditemukan',
          detail: 'Formulir aktif tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => ({}));
    const parsed = ShareLinkCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Konfigurasi Tautan Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa parameter tautan.',
        })
      );
    }

    const rawToken = generateOpaqueToken(16);
    const expiresAt = parsed.data.expiresInHours
      ? new Date(Date.now() + parsed.data.expiresInHours * 3600_000)
      : null;

    const link = await deps.store.createShareLink({
      workspaceId: auth.user.workspaceId,
      resourceType: 'form',
      resourceId: formId,
      tokenHash: hashToken(rawToken),
      accessCodeHash: parsed.data.accessCode ? hashToken(parsed.data.accessCode) : null,
      maxAttempts: parsed.data.maxAttempts ?? null,
      expiresAt,
    });

    return c.json(
      {
        shareLinkId: link.id,
        token: rawToken,
        shortUrl: `${deps.env.PUBLIC_PORTFOLIO_URL}/s/${rawToken}`,
        appUrl: `${deps.env.APP_BASE_URL}/s/${rawToken}`,
        requiresAccessCode: Boolean(parsed.data.accessCode),
        expiresAt: link.expiresAt,
      },
      201
    );
  });

  // Public Form Gate & Submit (/api/v1/public/forms/:token)
  app.get('/api/v1/public/forms/:token', async (c) => {
    const token = c.req.param('token');
    const link = await deps.store.findShareLinkByTokenHash(hashToken(token));
    if (
      !link ||
      link.resourceType !== 'form' ||
      link.revokedAt !== null ||
      (link.expiresAt && link.expiresAt.getTime() < Date.now())
    ) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_LINK_INVALID',
          title: 'Tautan Formulir Tidak Berlaku',
          detail: 'Tautan tidak ditemukan, sudah kedaluwarsa, atau dicabut.',
        })
      );
    }

    if (link.accessCodeHash) {
      const ip = extractClientIp(c);
      const rl = await deps.adapters.cache.rateLimit(`rl:form-code:${link.id}:${ip}`, 5, 60);
      if (!rl.allowed) {
        return problemJson(
          c,
          createProblem({
            status: 429,
            code: 'TOO_MANY_ACCESS_ATTEMPTS',
            title: 'Terlalu Banyak Percobaan Kode Akses',
            detail: 'Tunggu 60 detik sebelum mencoba kembali.',
          })
        );
      }

      const code = (c.req.header('x-access-code') ?? c.req.query('code') ?? '').trim();
      if (!code || hashToken(code) !== link.accessCodeHash) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'ACCESS_CODE_REQUIRED',
            title: 'Kode Akses Diperlukan',
            detail: 'Masukkan kode akses formulir yang benar.',
          })
        );
      }
    }

    const form = await deps.store.getActiveFormById(link.workspaceId, link.resourceId);
    if (!form || form.status !== 'published') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_PUBLISHED',
          title: 'Formulir Belum Dibuka',
          detail: 'Formulir belum dipublikasikan atau sudah ditutup oleh guru.',
        })
      );
    }

    return c.json({
      form: {
        id: form.id,
        title: form.title,
        purpose: form.purpose,
        schema: toPublicFormSchema(form.schemaJson),
        maxSubmissions: form.maxSubmissions,
      },
    });
  });

  app.post('/api/v1/public/forms/:token/submit', async (c) => {
    const token = c.req.param('token');
    const link = await deps.store.findShareLinkByTokenHash(hashToken(token));
    if (
      !link ||
      link.resourceType !== 'form' ||
      link.revokedAt !== null ||
      (link.expiresAt && link.expiresAt.getTime() < Date.now())
    ) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_LINK_INVALID',
          title: 'Tautan Formulir Tidak Berlaku',
          detail: 'Tautan tidak ditemukan atau kedaluwarsa.',
        })
      );
    }

    const clientIp = extractClientIp(c);
    const submitRl = await deps.adapters.cache.rateLimit(`rl:form-submit:${link.id}:${clientIp}`, 20, 60);
    if (!submitRl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_SUBMISSIONS',
          title: 'Terlalu Banyak Pengiriman Formulir',
          detail: 'Tunggu 60 detik sebelum mengirim formulir kembali.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = PublicFormSubmitSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Payload Submisi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa format jawaban.',
        })
      );
    }

    if (link.accessCodeHash) {
      const rl = await deps.adapters.cache.rateLimit(`rl:form-submit-code:${link.id}:${clientIp}`, 5, 60);
      if (!rl.allowed) {
        return problemJson(
          c,
          createProblem({
            status: 429,
            code: 'TOO_MANY_ACCESS_ATTEMPTS',
            title: 'Terlalu Banyak Percobaan Kode Akses',
            detail: 'Tunggu 60 detik sebelum mencoba kembali.',
          })
        );
      }

      const code = (parsed.data.accessCode ?? c.req.header('x-access-code') ?? '').trim();
      if (!code || hashToken(code) !== link.accessCodeHash) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'ACCESS_CODE_REQUIRED',
            title: 'Kode Akses Salah',
            detail: 'Kode akses formulir tidak cocok.',
          })
        );
      }
    }

    const captcha = await deps.adapters.captcha.verifyToken(
      parsed.data.captchaToken,
      clientIp,
      'public_form_submit'
    );
    if (!captcha.valid) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'CAPTCHA_FAILED',
          title: 'Verifikasi Captcha Gagal',
          detail: captcha.reason ?? 'Selesaikan verifikasi anti-bot sebelum mengirim.',
        })
      );
    }

    const form = await deps.store.getActiveFormById(link.workspaceId, link.resourceId);
    if (!form || form.status !== 'published') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_PUBLISHED',
          title: 'Formulir Ditutup',
          detail: 'Formulir sedang tidak menerima tanggapan.',
        })
      );
    }

    if (form.maxSubmissions !== null) {
      const currentCount = await deps.store.countFormSubmissions(link.workspaceId, form.id);
      if (currentCount >= form.maxSubmissions) {
        return problemJson(
          c,
          createProblem({
            status: 409,
            code: 'FORM_QUOTA_EXCEEDED',
            title: 'Kuota Pendaftaran Penuh',
            detail: `Formulir telah mencapai batas maksimal ${form.maxSubmissions} kiriman.`,
          })
        );
      }
    }

    const evalResult = validateSubmissionAgainstForm(form.schemaJson, parsed.data.answers);
    if (!evalResult.valid) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'FORM_SUBMISSION_INVALID',
          title: 'Jawaban Formulir Belum Lengkap',
          detail: evalResult.errors[0]?.message ?? 'Periksa kembali isian wajib.',
          errors: evalResult.errors,
        })
      );
    }

    if (form.schemaJson.requireParentalConsent) {
      if (!parsed.data.consent || !parsed.data.consent.agreed) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'PARENTAL_CONSENT_REQUIRED',
            title: 'Persetujuan Orang Tua / Wali Wajib Dicentang',
            detail: 'Formulir pendaftaran siswa wajib menyertakan persetujuan orang tua/wali sesuai Pasal 25 UU PDP.',
          })
        );
      }
    }

    const submission = await deps.store.createFormSubmission({
      workspaceId: form.workspaceId,
      formId: form.id,
      answersJson: evalResult.sanitizedAnswers,
      consentMeta: parsed.data.consent ? { ...parsed.data.consent, policyVersion: 'v1.0-uupdp' } : null,
    });

    const grading = gradeFormSubmission(form.schemaJson, evalResult.sanitizedAnswers);
    const quizResult =
      form.schemaJson.isQuiz && form.schemaJson.showScoreAfterSubmit && grading.isGraded
        ? {
            earnedPoints: grading.earnedPoints,
            maxPoints: grading.maxPoints,
            score100: grading.score100,
            correctCount: grading.correctCount,
            gradedCount: grading.gradedCount,
          }
        : undefined;

    return c.json(
      {
        submissionId: submission.id,
        status: submission.approvalStatus,
        ...(quizResult ? { quizResult } : {}),
      },
      201
    );
  });

  // Submissions Review, Student Provisioning, & Safe Export (M03 + M05)
  app.get('/api/v1/forms/:id/submissions', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const form = await deps.store.getActiveFormById(auth.user.workspaceId, c.req.param('id'));
    if (!form) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_FOUND',
          title: 'Formulir Tidak Ditemukan',
          detail: 'Formulir tidak tersedia.',
        })
      );
    }

    const items = await deps.store.listFormSubmissions(auth.user.workspaceId, form.id);
    const isScoredForm =
      form.purpose === 'quiz' ||
      Boolean(form.schemaJson.isQuiz) ||
      form.schemaJson.fields.some((f) => typeof f.points === 'number' && f.points > 0);
    return c.json({
      items: isScoredForm
        ? items.map((s) => ({ ...s, grading: gradeFormSubmission(form.schemaJson, s.answersJson) }))
        : items,
    });
  });

  app.post('/api/v1/forms/:id/submissions/:subId/approve', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const formId = c.req.param('id');
    const subId = c.req.param('subId');
    const form = await deps.store.getActiveFormById(auth.user.workspaceId, formId);
    const sub = await deps.store.getFormSubmissionById(auth.user.workspaceId, formId, subId);
    if (!form || !sub) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'SUBMISSION_NOT_FOUND',
          title: 'Kiriman Tidak Ditemukan',
          detail: 'Data formulir atau kiriman tidak tersedia.',
        })
      );
    }
    if (sub.approvalStatus !== 'pending') {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'SUBMISSION_ALREADY_REVIEWED',
          title: 'Kiriman Sudah Diproses',
          detail: `Status kiriman saat ini: ${sub.approvalStatus}.`,
        })
      );
    }

    let provisionedStudentId: string | null = null;
    if (form.purpose === 'registration') {
      const body = (await c.req.json().catch(() => ({}))) as { classId?: string; academicYearId?: string };
      const studentCode = String(
        sub.answersJson.studentCode ?? sub.answersJson.student_code ?? sub.answersJson.nis ?? ''
      ).trim();
      const fullName = String(
        sub.answersJson.fullName ?? sub.answersJson.full_name ?? sub.answersJson.nama ?? ''
      ).trim();
      if (!studentCode || !fullName) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'MISSING_STUDENT_IDENTITY',
            title: 'Field NIS / Nama Lengkap Hilang',
            detail: 'Formulir registrasi harus memiliki jawaban studentCode (atau nis) dan fullName (atau nama).',
          })
        );
      }

      const dup = await deps.store.findActiveStudentByCode(auth.user.workspaceId, studentCode);
      if (dup) {
        return problemJson(
          c,
          createProblem({
            status: 409,
            code: 'DUPLICATE_STUDENT_CODE',
            title: 'NIS Sudah Terdaftar',
            detail: `NIS ${studentCode} sudah dimiliki siswa aktif.`,
          })
        );
      }

      const consentMeta = sub.consentMeta as { guardianName?: string; guardianRelation?: string; agreed?: boolean } | null;
      const student = await deps.store.createStudentProfile({
        workspaceId: auth.user.workspaceId,
        studentCode,
        fullName,
        email: typeof sub.answersJson.email === 'string' ? sub.answersJson.email : null,
        guardianName: consentMeta?.guardianName ?? null,
        guardianContact:
          typeof sub.answersJson.guardianContact === 'string' ? sub.answersJson.guardianContact : null,
        isMinor: true,
      });
      provisionedStudentId = student.id;

      if (consentMeta?.agreed && consentMeta.guardianName) {
        await deps.store.grantConsent({
          workspaceId: auth.user.workspaceId,
          studentId: student.id,
          consentType: 'account_activation',
          policyVersion: 'v1.0-uupdp',
          guardianName: consentMeta.guardianName,
          guardianRelation: consentMeta.guardianRelation ?? 'Orang Tua / Wali',
          evidenceMeta: { formSubmissionId: sub.id, approvedByUserId: auth.user.id },
        });
      }

      const targetClassId = body.classId ?? form.schemaJson.targetClassId ?? undefined;
      if (targetClassId) {
        let academicYearId = body.academicYearId;
        if (!academicYearId) {
          const cls = await deps.store.getActiveClassById(auth.user.workspaceId, targetClassId);
          academicYearId = cls?.academicYearId;
        }
        if (academicYearId) {
          await deps.store.enrollStudent({
            workspaceId: auth.user.workspaceId,
            studentId: student.id,
            classId: targetClassId,
            academicYearId,
          });
        }
      }
    }

    const updated = await deps.store.updateFormSubmissionStatus(auth.user.workspaceId, sub.id, {
      approvalStatus: 'approved',
      provisionedStudentId,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'FORM_SUBMISSION_APPROVED',
      resourceType: 'form_submission',
      resourceId: sub.id,
      metadata: { formId, provisionedStudentId },
    });

    return c.json({ submission: updated, provisionedStudentId });
  });

  app.post('/api/v1/forms/:id/submissions/:subId/reject', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const updated = await deps.store.updateFormSubmissionStatus(auth.user.workspaceId, c.req.param('subId'), {
      approvalStatus: 'rejected',
    });
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'SUBMISSION_NOT_FOUND',
          title: 'Kiriman Tidak Ditemukan',
          detail: 'Data kiriman tidak tersedia.',
        })
      );
    }
    return c.json({ submission: updated });
  });

  app.get('/api/v1/forms/:id/export', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const form = await deps.store.getActiveFormById(auth.user.workspaceId, c.req.param('id'));
    if (!form) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FORM_NOT_FOUND',
          title: 'Formulir Tidak Ditemukan',
          detail: 'Formulir tidak tersedia.',
        })
      );
    }

    const format = (c.req.query('format') ?? 'csv').toLowerCase();
    const submissions = await deps.store.listFormSubmissions(auth.user.workspaceId, form.id);
    const targetCls = form.schemaJson.targetClassId
      ? await deps.store.getActiveClassById(auth.user.workspaceId, form.schemaJson.targetClassId)
      : null;

    const isScoredForm =
      form.purpose === 'quiz' ||
      Boolean(form.schemaJson.isQuiz) ||
      form.schemaJson.fields.some((f) => typeof f.points === 'number' && f.points > 0);
    const fieldDefs = form.schemaJson.fields.filter((f) => f.type !== 'section');
    const headers = [
      'Submission ID',
      'Status',
      'Submitted At',
      ...(isScoredForm ? ['Skor Diperoleh', 'Skor Maksimal', 'Nilai (Skala 100)', 'Jumlah Benar'] : []),
      ...fieldDefs.map((f) => f.label),
      'Kelas Tujuan',
      'Nama Orang Tua / Wali (Izin)',
      'Hubungan Wali',
      'Persetujuan Wali',
      'Guardian Consent',
    ];
    const rows = submissions.map((s) => {
      const consentInfo = s.consentMeta as {
        guardianName?: string;
        guardianRelation?: string;
        agreed?: boolean;
      } | null;
      const consentText = consentInfo?.agreed ? `Granted (${consentInfo.guardianName ?? '-'})` : 'None';
      const grading = isScoredForm ? gradeFormSubmission(form.schemaJson, s.answersJson) : null;
      return [
        s.id,
        s.approvalStatus,
        s.createdAt.toISOString(),
        ...(grading
          ? [grading.earnedPoints, grading.maxPoints, grading.score100, grading.correctCount]
          : []),
        ...fieldDefs.map((f) => {
          const v = s.answersJson[f.id];
          return Array.isArray(v) ? v.join('; ') : (v ?? '');
        }),
        targetCls?.name ?? '',
        consentInfo?.guardianName ?? '',
        consentInfo?.guardianRelation ?? '',
        consentInfo?.agreed ? 'Ya' : 'Belum',
        consentText,
      ];
    });

    if (format === 'json') {
      return c.json({ formTitle: form.title, count: submissions.length, items: submissions });
    }

    if (format === 'xlsx') {
      const xml = exportRowsToSafeExcelXml(form.title, headers, rows);
      return c.body(xml, 200, {
        'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
        'Content-Disposition': `attachment; filename="form-${form.id.slice(0, 8)}.xls"`,
      });
    }

    const csv = exportRowsToSafeCsv(headers, rows);
    return c.body(csv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="form-${form.id.slice(0, 8)}.csv"`,
    });
  });
}
