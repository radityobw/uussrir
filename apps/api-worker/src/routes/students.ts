import type { Hono } from 'hono';
import type { AdapterRegistry } from '@uussrir/adapters';
import {
  ActivateStudentAccountSchema,
  BulkStudentImportSchema,
  computePurgeAt,
  ConsentGrantSchema,
  CreateAcademicYearSchema,
  CreateAnnouncementSchema,
  CreateClassSchema,
  CreateStudentSchema,
  createProblem,
  detectBulkStudentColumnMapping,
  EnrollStudentSchema,
  exportRowsToSafeCsv,
  exportRowsToSafeExcelXml,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  parseStudentSpreadsheetBuffer,
  PromoteStudentSchema,
  ResetStudentPasswordSchema,
  UpdateAcademicYearSchema,
  UpdateAnnouncementSchema,
  UpdateClassSchema,
  UpdateStudentSchema,
  type AppEnv,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { extractClientIp, problemJson, requireOwnerRole, requireSession } from './http.js';

export function registerStudentsRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  // Academic years & classes
  app.get('/api/v1/academic-years', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;
    const items = await deps.store.listAcademicYears(auth.user.workspaceId);
    return c.json({ items });
  });

  app.post('/api/v1/academic-years', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAcademicYearSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Input Tahun Ajaran Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa label dan semester.',
        })
      );
    }

    const academicYear = await deps.store.createAcademicYear({
      workspaceId: auth.user.workspaceId,
      label: parsed.data.label,
      semester: parsed.data.semester,
      isActive: parsed.data.isActive,
    });
    return c.json({ academicYear }, 201);
  });

  app.patch('/api/v1/academic-years/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateAcademicYearSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Tahun Ajaran Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa label dan semester tahun ajaran.',
        })
      );
    }

    const updated = await deps.store.updateAcademicYear(auth.user.workspaceId, c.req.param('id'), parsed.data);
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACADEMIC_YEAR_NOT_FOUND',
          title: 'Tahun Ajaran Tidak Ditemukan',
          detail: 'Data tahun ajaran tidak tersedia.',
        })
      );
    }
    return c.json({ academicYear: updated });
  });

  app.delete('/api/v1/academic-years/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const result = await deps.store.deleteAcademicYear(auth.user.workspaceId, c.req.param('id'));
    if (!result.deleted) {
      if (result.reason === 'has_classes') {
        return problemJson(
          c,
          createProblem({
            status: 409,
            code: 'ACADEMIC_YEAR_HAS_CLASSES',
            title: 'Tahun Ajaran Masih Memiliki Kelas Aktif',
            detail: 'Pindahkan atau hapus seluruh kelas di tahun ajaran ini terlebih dahulu sebelum menghapus.',
          })
        );
      }
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACADEMIC_YEAR_NOT_FOUND',
          title: 'Tahun Ajaran Tidak Ditemukan',
          detail: 'Data tahun ajaran tidak tersedia.',
        })
      );
    }
    return c.json({ ok: true });
  });

  app.get('/api/v1/classes', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const all = await deps.store.listActiveClasses(auth.user.workspaceId);
    if (auth.user.role === 'owner') {
      return c.json({ items: all });
    }
    const enrolled = new Set(auth.user.enrolledClassIds ?? []);
    return c.json({ items: all.filter((cls) => enrolled.has(cls.id)) });
  });

  app.post('/api/v1/classes', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateClassSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Input Kelas Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa nama kelas dan tahun ajaran.',
        })
      );
    }

    const dup = await deps.store.findActiveClassByName(
      auth.user.workspaceId,
      parsed.data.academicYearId,
      parsed.data.name
    );
    if (dup) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'CLASS_NAME_CONFLICT',
          title: 'Nama Kelas Sudah Terdaftar',
          detail: `Kelas "${parsed.data.name}" sudah aktif di tahun ajaran tersebut.`,
        })
      );
    }

    const cls = await deps.store.createClass({
      workspaceId: auth.user.workspaceId,
      academicYearId: parsed.data.academicYearId,
      name: parsed.data.name,
      gradeLevel: parsed.data.gradeLevel,
    });
    return c.json({ cls }, 201);
  });

  app.patch('/api/v1/classes/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const classId = c.req.param('id');
    const existing = await deps.store.getActiveClassById(auth.user.workspaceId, classId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'CLASS_NOT_FOUND',
          title: 'Kelas Tidak Ditemukan',
          detail: 'Kelas tidak ada atau sudah berada di Tempat Sampah.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateClassSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Kelas Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa nama kelas, tingkat, atau tahun ajaran.',
        })
      );
    }

    const targetYearId = parsed.data.academicYearId ?? existing.academicYearId;
    const targetName = parsed.data.name ?? existing.name;
    const dup = await deps.store.findActiveClassByName(auth.user.workspaceId, targetYearId, targetName);
    if (dup && dup.id !== existing.id) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'CLASS_NAME_CONFLICT',
          title: 'Nama Kelas Sudah Terdaftar',
          detail: `Kelas "${targetName}" sudah aktif di tahun ajaran tersebut.`,
        })
      );
    }

    const cls = await deps.store.updateClass(auth.user.workspaceId, classId, parsed.data);
    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'CLASS_UPDATED',
      resourceType: 'class',
      resourceId: classId,
      metadata: { name: cls?.name, gradeLevel: cls?.gradeLevel, academicYearId: cls?.academicYearId },
    });
    return c.json({ cls });
  });

  app.delete('/api/v1/classes/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const deleted = await deps.store.softDeleteClass({
      workspaceId: auth.user.workspaceId,
      classId: c.req.param('id'),
      deletedBy: auth.user.id,
      purgeAt: computePurgeAt(new Date(), 30),
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'CLASS_NOT_FOUND',
          title: 'Kelas Tidak Ditemukan',
          detail: 'Kelas tidak ada atau sudah dipindahkan ke Trash.',
        })
      );
    }
    return c.json({ ok: true, trashRecord: deleted.record });
  });

  app.get('/api/v1/classes/:id/roster', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const classId = c.req.param('id');
    if (auth.user.role === 'student' && !(auth.user.enrolledClassIds ?? []).includes(classId)) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Akses Kelas Ditolak',
          detail: 'Anda tidak terdaftar pada kelas yang diminta.',
        })
      );
    }

    const cls = await deps.store.getActiveClassById(auth.user.workspaceId, classId);
    if (!cls) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'CLASS_NOT_FOUND',
          title: 'Kelas Tidak Ditemukan',
          detail: 'Kelas tidak aktif atau tidak ada.',
        })
      );
    }

    const roster = await deps.store.listClassRoster(auth.user.workspaceId, classId);
    return c.json({
      cls,
      items: roster.map((r) => ({
        studentId: r.student.id,
        studentCode: auth.user.role === 'owner' ? r.student.studentCode : undefined,
        fullName: r.student.fullName,
        accountStatus: r.student.accountStatus,
        enrollmentStatus: r.enrollment.status,
      })),
    });
  });

  // Students management & Anti-IDOR
  app.get('/api/v1/students', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listActiveStudents(auth.user.workspaceId);
    const enriched = await Promise.all(
      items.map(async (s) => {
        const hasActivationConsent = await deps.store.hasGrantedConsent(
          auth.user.workspaceId,
          s.id,
          'account_activation'
        );
        const enrollments = await deps.store.listStudentEnrollments(auth.user.workspaceId, s.id);
        return { ...s, activationTokenHash: undefined, hasActivationConsent, enrollments };
      })
    );
    return c.json({ items: enriched });
  });

  app.post('/api/v1/students', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateStudentSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Siswa Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa NIS dan nama siswa.',
        })
      );
    }

    const dup = await deps.store.findActiveStudentByCode(auth.user.workspaceId, parsed.data.studentCode);
    if (dup) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'DUPLICATE_STUDENT_CODE',
          title: 'NIS Sudah Terdaftar',
          detail: `NIS ${parsed.data.studentCode} sudah digunakan oleh siswa aktif lain.`,
          errors: [{ field: 'studentCode', message: 'NIS sudah digunakan' }],
        })
      );
    }

    const student = await deps.store.createStudentProfile({
      workspaceId: auth.user.workspaceId,
      studentCode: parsed.data.studentCode,
      fullName: parsed.data.fullName,
      email: parsed.data.email ?? null,
      guardianName: parsed.data.guardianName ?? null,
      guardianContact: parsed.data.guardianContact ?? null,
      isMinor: parsed.data.isMinor,
    });

    if (parsed.data.classId && parsed.data.academicYearId) {
      await deps.store.enrollStudent({
        workspaceId: auth.user.workspaceId,
        studentId: student.id,
        classId: parsed.data.classId,
        academicYearId: parsed.data.academicYearId,
      });
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'STUDENT_CREATED',
      resourceType: 'student',
      resourceId: student.id,
      metadata: { studentCode: student.studentCode, isMinor: student.isMinor },
    });

    return c.json({ student: { ...student, activationTokenHash: undefined } }, 201);
  });

  app.get('/api/v1/students/bulk-template', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const format = (c.req.query('format') ?? 'csv').toLowerCase();
    const headers = [
      'NIS',
      'Nama Lengkap Siswa',
      'Kelas',
      'Email (Opsional)',
      'Nama Orang Tua / Wali',
      'Hubungan Wali',
      'Nomor WhatsApp Wali',
      'Persetujuan Wali',
    ];
    const sampleRows = [
      ['20260810', 'Aulia Putri', '8A', '', 'Hendrik Setiawan', 'Ayah Kandung', '081280009901', 'Ya'],
      ['20260811', 'Farhan Maulana', '8B', '', 'Yuni Kartika', 'Ibu Kandung', '081280009902', 'Ya'],
    ];

    if (format === 'xlsx') {
      const xml = exportRowsToSafeExcelXml('Template Akun Siswa', headers, sampleRows);
      return c.body(xml, 200, {
        'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
        'Content-Disposition': 'attachment; filename="template-impor-akun-siswa.xls"',
      });
    }

    const csv = exportRowsToSafeCsv(headers, sampleRows);
    return c.body(csv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="template-impor-akun-siswa.csv"',
    });
  });

  app.post('/api/v1/students/bulk-parse', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = (await c.req.json().catch(() => null)) as { filename?: unknown; contentBase64?: unknown } | null;
    const filename = typeof raw?.filename === 'string' && raw.filename.trim() ? raw.filename.trim() : 'impor.csv';
    const contentBase64 = typeof raw?.contentBase64 === 'string' ? raw.contentBase64.trim() : '';
    if (!contentBase64) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Berkas Belum Dipilih',
          detail: 'Unggah file CSV atau Excel (.xls/.xlsx) terlebih dahulu.',
        })
      );
    }

    const cleanedB64 = contentBase64.includes(',') ? contentBase64.split(',').pop() ?? '' : contentBase64;
    const bytes = new Uint8Array(Buffer.from(cleanedB64, 'base64'));
    if (bytes.byteLength > 5 * 1024 * 1024) {
      return problemJson(
        c,
        createProblem({
          status: 413,
          code: 'FILE_TOO_LARGE',
          title: 'Ukuran Berkas Terlalu Besar',
          detail: 'Maksimal ukuran file impor adalah 5 MB.',
        })
      );
    }

    try {
      const parsed = parseStudentSpreadsheetBuffer(bytes, filename);
      const suggestedMapping = detectBulkStudentColumnMapping(parsed.headers);
      return c.json({
        format: parsed.format,
        headers: parsed.headers,
        totalRows: parsed.rows.length,
        suggestedMapping,
        rows: parsed.rows,
      });
    } catch (err) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_SPREADSHEET',
          title: 'Format Tabel Tidak Dapat Dibaca',
          detail: err instanceof Error ? err.message : 'Pastikan file berisi tabel CSV atau Excel yang sah.',
        })
      );
    }
  });

  app.post('/api/v1/students/bulk-import', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    c.header('Cache-Control', 'no-store');
    const raw = await c.req.json().catch(() => null);
    const parsed = BulkStudentImportSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Impor Massal Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa pemetaan kolom dan daftar baris siswa.',
        })
      );
    }

    const [activeClasses, academicYears] = await Promise.all([
      deps.store.listActiveClasses(auth.user.workspaceId),
      deps.store.listAcademicYears(auth.user.workspaceId),
    ]);
    const yearById = new Map(academicYears.map((y) => [y.id, y]));
    const activeYear = academicYears.find((y) => y.isActive) ?? academicYears[0];
    const defaultClass = parsed.data.defaultClassId
      ? activeClasses.find((cls) => cls.id === parsed.data.defaultClassId) ?? null
      : null;

    const resolveTargetClass = (rawClassName?: string | null, rawYearLabel?: string | null) => {
      const cleanClass = (rawClassName ?? '').trim().replace(/^kelas\s+/i, '').toLowerCase();
      if (cleanClass) {
        const matches = activeClasses.filter((cls) => cls.name.trim().toLowerCase() === cleanClass);
        if (matches.length > 0) {
          const cleanYear = (rawYearLabel ?? '').trim().toLowerCase();
          const yearMatch = cleanYear
            ? matches.find((cls) => {
                const yr = yearById.get(cls.academicYearId);
                return yr ? `${yr.label} semester ${yr.semester}`.toLowerCase().includes(cleanYear) || yr.label.toLowerCase() === cleanYear : false;
              })
            : activeYear
              ? matches.find((cls) => cls.academicYearId === activeYear.id)
              : undefined;
          const picked = yearMatch ?? matches[0];
          return {
            classId: picked.id,
            className: picked.name,
            academicYearId: picked.academicYearId,
          };
        }
      }
      if (defaultClass) {
        return {
          classId: defaultClass.id,
          className: defaultClass.name,
          academicYearId: parsed.data.defaultAcademicYearId ?? defaultClass.academicYearId,
        };
      }
      return null;
    };

    const seenCodes = new Set<string>();
    const results: Array<{
      rowNumber: number;
      studentCode: string;
      fullName: string;
      className: string | null;
      status:
        | 'created_active'
        | 'created_ready_activation'
        | 'created_profile_only'
        | 'created_pending_consent'
        | 'skipped_duplicate'
        | 'failed';
      accountStatus: string | null;
      studentId: string | null;
      activationUrl: string | null;
      temporaryPassword: string | null;
      note: string;
    }> = [];

    const summary = {
      totalRows: parsed.data.rows.length,
      createdActive: 0,
      createdReadyActivation: 0,
      createdProfileOnly: 0,
      createdPendingConsent: 0,
      skippedDuplicates: 0,
      failed: 0,
    };

    for (const row of parsed.data.rows) {
      const studentCode = row.studentCode.trim();
      const fullName = row.fullName.trim();
      const target = resolveTargetClass(row.className, row.academicYearLabel);

      if (studentCode.length < 3 || fullName.length < 2) {
        summary.failed++;
        results.push({
          rowNumber: row.rowNumber,
          studentCode,
          fullName,
          className: target?.className ?? row.className ?? null,
          status: 'failed',
          accountStatus: null,
          studentId: null,
          activationUrl: null,
          temporaryPassword: null,
          note: 'NIS (minimal 3 karakter) atau Nama Siswa (minimal 2 karakter) masih kosong.',
        });
        continue;
      }

      const codeLower = studentCode.toLowerCase();
      const existing = seenCodes.has(codeLower)
        ? { id: 'duplicate' }
        : await deps.store.findActiveStudentByCode(auth.user.workspaceId, studentCode);

      if (existing) {
        if (parsed.data.skipExistingCodes) {
          summary.skippedDuplicates++;
          results.push({
            rowNumber: row.rowNumber,
            studentCode,
            fullName,
            className: target?.className ?? row.className ?? null,
            status: 'skipped_duplicate',
            accountStatus: null,
            studentId: null,
            activationUrl: null,
            temporaryPassword: null,
            note: `NIS ${studentCode} sudah terdaftar (dilewati).`,
          });
        } else {
          summary.failed++;
          results.push({
            rowNumber: row.rowNumber,
            studentCode,
            fullName,
            className: target?.className ?? row.className ?? null,
            status: 'failed',
            accountStatus: null,
            studentId: null,
            activationUrl: null,
            temporaryPassword: null,
            note: `NIS ${studentCode} sudah digunakan oleh siswa aktif lain.`,
          });
        }
        continue;
      }

      seenCodes.add(codeLower);
      const validEmail =
        row.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim()) ? row.email.trim() : null;
      const cleanGuardianName = row.guardianName?.trim() || null;
      const cleanGuardianContact = row.guardianContact?.trim() || null;

      const student = await deps.store.createStudentProfile({
        workspaceId: auth.user.workspaceId,
        studentCode,
        fullName,
        email: validEmail,
        guardianName: cleanGuardianName,
        guardianContact: cleanGuardianContact,
        isMinor: row.isMinor,
      });

      if (target && target.academicYearId) {
        await deps.store.enrollStudent({
          workspaceId: auth.user.workspaceId,
          studentId: student.id,
          classId: target.classId,
          academicYearId: target.academicYearId,
        });
      }

      const hasValidConsent = Boolean(row.consentGranted && cleanGuardianName && cleanGuardianName.length >= 2);
      if (hasValidConsent && cleanGuardianName) {
        await deps.store.grantConsent({
          workspaceId: auth.user.workspaceId,
          studentId: student.id,
          consentType: 'account_activation',
          policyVersion: 'v1.0-uupdp',
          guardianName: cleanGuardianName,
          guardianRelation: row.guardianRelation?.trim() || 'Orang Tua / Wali',
          evidenceMeta: {
            source: 'bulk_import',
            rowNumber: row.rowNumber,
            importedByUserId: auth.user.id,
          },
        });
      }

      const canActivate = !row.isMinor || hasValidConsent;
      if (!canActivate) {
        summary.createdPendingConsent++;
        results.push({
          rowNumber: row.rowNumber,
          studentCode,
          fullName,
          className: target?.className ?? null,
          status: 'created_pending_consent',
          accountStatus: 'pending_consent',
          studentId: student.id,
          activationUrl: null,
          temporaryPassword: null,
          note: 'Profil tersimpan. Akun menunggu persetujuan orang tua/wali sesuai UU PDP Pasal 25.',
        });
        continue;
      }

      if (parsed.data.activationMode === 'direct_activate') {
        const tempPwd =
          row.initialPassword && row.initialPassword.trim().length >= 8
            ? row.initialPassword.trim()
            : `Siswa${generateOpaqueToken(4).slice(0, 6)}!`;
        const passwordHash = await hashPassword(tempPwd);
        await deps.store.activateStudentUserAccount({
          workspaceId: auth.user.workspaceId,
          studentId: student.id,
          passwordHash,
          email: validEmail,
        });
        summary.createdActive++;
        results.push({
          rowNumber: row.rowNumber,
          studentCode,
          fullName,
          className: target?.className ?? null,
          status: 'created_active',
          accountStatus: 'active',
          studentId: student.id,
          activationUrl: null,
          temporaryPassword: tempPwd,
          note: 'Akun aktif dan langsung siap dipakai masuk dengan NIS.',
        });
      } else if (parsed.data.activationMode === 'activation_link') {
        const rawToken = generateOpaqueToken(16);
        const expiresAt = new Date(Date.now() + 72 * 3600_000);
        await deps.store.setStudentActivationToken(
          auth.user.workspaceId,
          student.id,
          hashToken(rawToken),
          expiresAt
        );
        summary.createdReadyActivation++;
        results.push({
          rowNumber: row.rowNumber,
          studentCode,
          fullName,
          className: target?.className ?? null,
          status: 'created_ready_activation',
          accountStatus: 'ready_for_activation',
          studentId: student.id,
          activationUrl: `${deps.env.APP_BASE_URL}/student/activate/${rawToken}`,
          temporaryPassword: null,
          note: 'Tautan aktivasi 72 jam siap dibagikan ke siswa.',
        });
      } else {
        summary.createdProfileOnly++;
        results.push({
          rowNumber: row.rowNumber,
          studentCode,
          fullName,
          className: target?.className ?? null,
          status: 'created_profile_only',
          accountStatus: 'ready_for_activation',
          studentId: student.id,
          activationUrl: null,
          temporaryPassword: null,
          note: 'Profil dan izin orang tua tersimpan.',
        });
      }
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'STUDENTS_BULK_IMPORTED',
      resourceType: 'student',
      resourceId: null,
      metadata: {
        activationMode: parsed.data.activationMode,
        ...summary,
      },
    });

    return c.json({ summary, results }, 201);
  });

  app.get('/api/v1/students/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const studentId = c.req.param('id');
    const student = await deps.store.getActiveStudentById(auth.user.workspaceId, studentId);
    if (!student) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak tersedia.',
        })
      );
    }

    if (auth.user.role === 'student' && student.userId !== auth.user.id) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Akses Profil Ditolak',
          detail: 'Siswa hanya diizinkan melihat profil pribadinya sendiri.',
        })
      );
    }

    const enrollments = await deps.store.listStudentEnrollments(auth.user.workspaceId, student.id);
    const consents = await deps.store.listStudentConsents(auth.user.workspaceId, student.id);
    return c.json({
      student: { ...student, activationTokenHash: undefined },
      enrollments,
      consents,
    });
  });

  app.patch('/api/v1/students/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const studentId = c.req.param('id');
    const existing = await deps.store.getActiveStudentById(auth.user.workspaceId, studentId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateStudentSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Data Siswa Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa NIS, nama siswa, atau kontak wali.',
        })
      );
    }

    if (parsed.data.studentCode !== undefined) {
      const dup = await deps.store.findActiveStudentByCode(auth.user.workspaceId, parsed.data.studentCode);
      if (dup && dup.id !== existing.id) {
        return problemJson(
          c,
          createProblem({
            status: 409,
            code: 'DUPLICATE_STUDENT_CODE',
            title: 'NIS Sudah Terdaftar',
            detail: `NIS ${parsed.data.studentCode} sudah dimiliki siswa aktif lain.`,
          })
        );
      }
    }

    const student = await deps.store.updateStudentProfile(auth.user.workspaceId, studentId, parsed.data);
    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'STUDENT_UPDATED',
      resourceType: 'student',
      resourceId: studentId,
      metadata: { studentCode: student?.studentCode, fullName: student?.fullName },
    });
    return c.json({ student: student ? { ...student, activationTokenHash: undefined } : null });
  });

  app.delete('/api/v1/students/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const deleted = await deps.store.softDeleteStudentProfile({
      workspaceId: auth.user.workspaceId,
      studentId: c.req.param('id'),
      deletedBy: auth.user.id,
      purgeAt: computePurgeAt(new Date(), 30),
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak ada atau sudah dipindahkan ke Trash.',
        })
      );
    }
    return c.json({ ok: true, trashRecord: deleted.record });
  });

  app.post('/api/v1/students/:id/enrollments', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = EnrollStudentSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Penempatan Kelas Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa ID kelas dan tahun ajaran.',
        })
      );
    }

    const student = await deps.store.getActiveStudentById(auth.user.workspaceId, c.req.param('id'));
    if (!student) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak tersedia.',
        })
      );
    }

    const enrollment = await deps.store.enrollStudent({
      workspaceId: auth.user.workspaceId,
      studentId: student.id,
      classId: parsed.data.classId,
      academicYearId: parsed.data.academicYearId,
    });
    return c.json({ enrollment }, 201);
  });

  app.post('/api/v1/students/:id/promote', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = PromoteStudentSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Kenaikan Kelas Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa kelas dan tahun ajaran tujuan.',
        })
      );
    }

    const student = await deps.store.getActiveStudentById(auth.user.workspaceId, c.req.param('id'));
    if (!student) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak tersedia.',
        })
      );
    }

    const enrollment = await deps.store.promoteStudent({
      workspaceId: auth.user.workspaceId,
      studentId: student.id,
      targetClassId: parsed.data.targetClassId,
      targetAcademicYearId: parsed.data.targetAcademicYearId,
    });
    return c.json({ enrollment }, 201);
  });

  // UU PDP Pasal 25 Parental Consent & Single-Use 72h Account Activation
  app.get('/api/v1/students/:id/consents', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listStudentConsents(auth.user.workspaceId, c.req.param('id'));
    return c.json({ items });
  });

  app.post('/api/v1/students/:id/consents', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const studentId = c.req.param('id');
    const student = await deps.store.getActiveStudentById(auth.user.workspaceId, studentId);
    if (!student) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = ConsentGrantSchema.safeParse({
      ...(typeof raw === 'object' && raw !== null ? raw : {}),
      studentId,
    });
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Data Persetujuan Wali Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Lengkapi nama wali, relasi, dan versi kebijakan.',
        })
      );
    }

    const consent = await deps.store.grantConsent({
      workspaceId: auth.user.workspaceId,
      studentId,
      consentType: parsed.data.consentType,
      policyVersion: parsed.data.policyVersion,
      guardianName: parsed.data.guardianName,
      guardianRelation: parsed.data.guardianRelation,
      evidenceMeta: { recordedByUserId: auth.user.id, uupdpArticle: 'Pasal 25' },
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'UUPDP_PARENTAL_CONSENT_GRANTED',
      resourceType: 'consent',
      resourceId: consent.id,
      metadata: { studentId, consentType: consent.consentType },
    });

    return c.json({ consent }, 201);
  });

  app.post('/api/v1/consents/:id/revoke', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const consent = await deps.store.revokeConsent(auth.user.workspaceId, c.req.param('id'));
    if (!consent) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'CONSENT_NOT_FOUND',
          title: 'Catatan Persetujuan Tidak Ditemukan',
          detail: 'Data persetujuan tidak tersedia.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'UUPDP_PARENTAL_CONSENT_REVOKED',
      resourceType: 'consent',
      resourceId: consent.id,
      metadata: { studentId: consent.studentId },
    });

    return c.json({ consent });
  });

  app.post('/api/v1/students/:id/issue-activation', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const student = await deps.store.getActiveStudentById(auth.user.workspaceId, c.req.param('id'));
    if (!student) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak tersedia.',
        })
      );
    }

    if (student.isMinor) {
      const granted = await deps.store.hasGrantedConsent(auth.user.workspaceId, student.id, 'account_activation');
      if (!granted) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'PARENTAL_CONSENT_REQUIRED',
            title: 'Persetujuan Orang Tua / Wali Diperlukan',
            detail:
              'Sesuai Pasal 25 UU PDP, akun siswa di bawah 18 tahun belum dapat diaktifkan sebelum persetujuan wali berstatus granted.',
          })
        );
      }
    }

    const rawToken = generateOpaqueToken(16);
    const expiresAt = new Date(Date.now() + 72 * 3600_000);
    await deps.store.setStudentActivationToken(auth.user.workspaceId, student.id, hashToken(rawToken), expiresAt);

    const activationUrl = `${deps.env.APP_BASE_URL}/student/activate/${rawToken}`;
    if (student.email) {
      await deps.adapters.email.send({
        to: student.email,
        subject: 'Aktivasi Akun Siswa - Uus Teaching Workspace',
        text: `Halo ${student.fullName}, aktifkan akun NIS ${student.studentCode} melalui tautan ini (berlaku 72 jam): ${activationUrl}`,
        html: `<p>Halo <strong>${student.fullName}</strong>, aktifkan akun NIS <code>${student.studentCode}</code> melalui <a href="${activationUrl}">tautan aktivasi ini</a> (berlaku 72 jam).</p>`,
      });
    }

    return c.json({
      activationToken: rawToken,
      activationUrl,
      expiresAt: expiresAt.toISOString(),
    });
  });

  app.post('/api/v1/student/activate/:token', async (c) => {
    const rl = await deps.adapters.cache.rateLimit(`rl:student-activate:${extractClientIp(c)}`, 10, 60);
    if (!rl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_ACTIVATION_ATTEMPTS',
          title: 'Terlalu Banyak Percobaan Aktivasi',
          detail: 'Tunggu 60 detik sebelum mencoba aktivasi akun kembali.',
        })
      );
    }

    const token = c.req.param('token');
    const student = await deps.store.findStudentByActivationTokenHash(hashToken(token));
    if (!student || !student.activationExpiresAt || student.activationExpiresAt.getTime() < Date.now()) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ACTIVATION_TOKEN_INVALID',
          title: 'Token Aktivasi Tidak Berlaku',
          detail: 'Token aktivasi tidak ditemukan atau sudah melewati masa 72 jam.',
        })
      );
    }

    if (student.isMinor) {
      const granted = await deps.store.hasGrantedConsent(student.workspaceId, student.id, 'account_activation');
      if (!granted) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'PARENTAL_CONSENT_REQUIRED',
            title: 'Persetujuan Orang Tua / Wali Diperlukan',
            detail: 'Persetujuan wali belum aktif atau telah dicabut (UU PDP Pasal 25).',
          })
        );
      }
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = ActivateStudentAccountSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Kata Sandi Aktivasi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Gunakan kata sandi minimal 6 karakter.',
        })
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const activated = await deps.store.activateStudentUserAccount({
      workspaceId: student.workspaceId,
      studentId: student.id,
      passwordHash,
      email: parsed.data.email ?? student.email,
    });

    await deps.store.appendAuditLog({
      workspaceId: student.workspaceId,
      actorType: 'student',
      actorId: activated.user.id,
      action: 'STUDENT_ACCOUNT_ACTIVATED',
      resourceType: 'student',
      resourceId: student.id,
      metadata: { studentCode: student.studentCode },
    });

    return c.json({
      activated: true,
      username: activated.user.username,
      studentId: activated.student.id,
    });
  });

  // Student Portal authenticated overview & class-scoped Announcements (M05)
  app.get('/api/v1/student/overview', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const student = await deps.store.getActiveStudentByUserId(auth.user.workspaceId, auth.user.id);
    const enrollments = student ? await deps.store.listStudentEnrollments(auth.user.workspaceId, student.id) : [];
    const announcements = await deps.store.listAccessibleAnnouncements({
      workspaceId: auth.user.workspaceId,
      role: auth.user.role,
      enrolledClassIds: auth.user.enrolledClassIds ?? [],
    });

    return c.json({
      user: {
        id: auth.user.id,
        username: auth.user.username,
        displayName: auth.user.displayName,
        role: auth.user.role,
      },
      student: student ? { ...student, activationTokenHash: undefined } : null,
      enrollments,
      announcements,
    });
  });

  app.get('/api/v1/announcements', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const classIdFilter = c.req.query('classId') || undefined;
    if (
      auth.user.role === 'student' &&
      classIdFilter &&
      !(auth.user.enrolledClassIds ?? []).includes(classIdFilter)
    ) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Akses Pengumuman Ditolak',
          detail: 'Siswa tidak dapat membaca pengumuman kelas lain.',
        })
      );
    }

    const items = await deps.store.listAccessibleAnnouncements({
      workspaceId: auth.user.workspaceId,
      role: auth.user.role,
      enrolledClassIds: auth.user.enrolledClassIds ?? [],
      classId: classIdFilter,
    });
    return c.json({ items });
  });

  app.post('/api/v1/announcements', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAnnouncementSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Input Pengumuman Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa judul dan isi pengumuman.',
        })
      );
    }

    const announcement = await deps.store.createAnnouncement({
      workspaceId: auth.user.workspaceId,
      classId: parsed.data.classId ?? null,
      title: parsed.data.title,
      body: parsed.data.body,
    });
    return c.json({ announcement }, 201);
  });

  app.patch('/api/v1/announcements/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateAnnouncementSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Pengumuman Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa judul dan isi pengumuman.',
        })
      );
    }

    const announcement = await deps.store.updateAnnouncement(auth.user.workspaceId, c.req.param('id'), parsed.data);
    if (!announcement) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ANNOUNCEMENT_NOT_FOUND',
          title: 'Pengumuman Tidak Ditemukan',
          detail: 'Pengumuman tidak tersedia.',
        })
      );
    }
    return c.json({ announcement });
  });

  app.delete('/api/v1/announcements/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const ok = await deps.store.softDeleteAnnouncement(auth.user.workspaceId, c.req.param('id'));
    if (!ok) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'ANNOUNCEMENT_NOT_FOUND',
          title: 'Pengumuman Tidak Ditemukan',
          detail: 'Pengumuman tidak tersedia.',
        })
      );
    }
    return c.json({ ok: true });
  });

  app.post('/api/v1/students/:id/reset-password', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const student = await deps.store.getActiveStudentById(auth.user.workspaceId, c.req.param('id'));
    if (!student) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'STUDENT_NOT_FOUND',
          title: 'Siswa Tidak Ditemukan',
          detail: 'Profil siswa tidak ditemukan atau sudah berada di Tempat Sampah.',
        })
      );
    }

    if (!student.userId) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'STUDENT_NOT_ACTIVATED',
          title: 'Akun Siswa Belum Aktif',
          detail: 'Siswa ini belum mengaktifkan akun sehingga belum memiliki kata sandi.',
        })
      );
    }

    const raw = await c.req.json().catch(() => ({}));
    const parsed = ResetStudentPasswordSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Kata Sandi Sementara Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Kata sandi baru minimal 6 karakter.',
        })
      );
    }

    const randomSuffix = generateOpaqueToken(6).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || '8A2026';
    const temporaryPassword = parsed.data.newPassword ?? `Siswa-${randomSuffix}`;
    const nextHash = await hashPassword(temporaryPassword);

    await deps.store.updateUserPassword?.(student.userId, nextHash);
    await deps.store.deleteSessionsForUser?.(student.userId);

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'STUDENT_PASSWORD_RESET',
      resourceType: 'student',
      resourceId: student.id,
      metadata: { studentCode: student.studentCode },
    });

    return c.json({
      ok: true,
      studentId: student.id,
      studentCode: student.studentCode,
      fullName: student.fullName,
      temporaryPassword,
    });
  });
}
