import type { Hono } from 'hono';
import type { AdapterRegistry } from '@uussrir/adapters';
import {
  ConfirmGradeSchema,
  CreateGradeItemSchema,
  CreateManualGradeSchema,
  createProblem,
  sanitizeSpreadsheetCell,
  type AppEnv,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { problemJson, requireOwnerRole, requireSession } from './http.js';

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function registerGradingRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  app.get('/api/v1/gradebook', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const [gradeItems, grades] = await Promise.all([
      deps.store.listGradeItems(auth.user.workspaceId),
      deps.store.listGrades(auth.user.workspaceId),
    ]);
    return c.json({ gradeItems, grades });
  });

  app.post('/api/v1/grade-items', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateGradeItemSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Item Nilai Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa parameter item penilaian.',
        })
      );
    }

    const item = await deps.store.createGradeItem({
      workspaceId: auth.user.workspaceId,
      classId: parsed.data.classId,
      assessmentId: parsed.data.assessmentId,
      title: parsed.data.title,
      category: parsed.data.category,
      weight: parsed.data.weight,
      maxScore: parsed.data.maxScore,
    });
    return c.json({ item }, 201);
  });

  app.post('/api/v1/grades/:id/confirm', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = ConfirmGradeSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Konfirmasi Nilai Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Skor harus berupa angka non-negatif.',
        })
      );
    }

    const updated = await deps.store.confirmOrPublishGrade({
      workspaceId: auth.user.workspaceId,
      gradeId: c.req.param('id'),
      score: parsed.data.score,
      status: parsed.data.status,
      actorId: auth.user.id,
      reason: parsed.data.reason,
    });
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'GRADE_NOT_FOUND',
          title: 'Nilai Tidak Ditemukan',
          detail: 'Entri nilai tidak ditemukan.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'GRADE_CONFIRMED',
      resourceType: 'grade',
      resourceId: updated.grade.id,
      metadata: {
        oldScore: updated.history.oldScore,
        newScore: updated.grade.score,
        status: updated.grade.status,
        reason: parsed.data.reason,
      },
    });

    return c.json(updated);
  });

  app.post('/api/v1/grades', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateManualGradeSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Nilai Manual Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa nama tugas, nama siswa, dan nilai angka.',
        })
      );
    }

    let studentName = parsed.data.studentNameSnapshot?.trim() ?? '';
    let className = parsed.data.classNameSnapshot?.trim() ?? '';

    if (parsed.data.studentId) {
      const student = await deps.store.getActiveStudentById(auth.user.workspaceId, parsed.data.studentId);
      if (!student) {
        return problemJson(
          c,
          createProblem({
            status: 404,
            code: 'STUDENT_NOT_FOUND',
            title: 'Siswa Tidak Ditemukan',
            detail: 'Profil siswa tidak ditemukan atau berada di Tempat Sampah.',
          })
        );
      }
      if (!studentName) studentName = student.fullName;
      if (!className) {
        const enrollments = await deps.store.listStudentEnrollments(auth.user.workspaceId, student.id);
        const activeEnr = enrollments.find((e) => e.status === 'active') ?? enrollments[0];
        if (activeEnr) {
          const cls = await deps.store.getActiveClassById(auth.user.workspaceId, activeEnr.classId);
          if (cls) className = cls.name;
        }
      }
    }

    if (!studentName || studentName.length < 2) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Nama Siswa Diperlukan',
          detail: 'Pilih siswa dari daftar atau ketik nama lengkap siswa.',
        })
      );
    }
    if (!className) className = 'Umum';

    const created = await deps.store.createManualGrade({
      workspaceId: auth.user.workspaceId,
      studentId: parsed.data.studentId ?? null,
      studentNameSnapshot: studentName,
      classNameSnapshot: className,
      assessmentTitleSnapshot: parsed.data.assessmentTitleSnapshot,
      score: parsed.data.score,
      status: parsed.data.status,
      actorId: auth.user.id,
      reason: parsed.data.reason,
    });

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'GRADE_MANUAL_CREATED',
      resourceType: 'grade',
      resourceId: created.grade.id,
      metadata: {
        studentNameSnapshot: created.grade.studentNameSnapshot,
        score: created.grade.score,
        status: created.grade.status,
      },
    });

    return c.json(created, 201);
  });

  app.delete('/api/v1/grades/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const gradeId = c.req.param('id');
    const deleted = await deps.store.deleteGradeEntry(auth.user.workspaceId, gradeId);
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'GRADE_NOT_FOUND',
          title: 'Nilai Tidak Ditemukan',
          detail: 'Entri nilai tidak ditemukan.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'GRADE_DELETED',
      resourceType: 'grade',
      resourceId: gradeId,
      metadata: {},
    });

    return c.json({ deleted: true });
  });

  app.get('/api/v1/grades/:id/history', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listGradeHistory(auth.user.workspaceId, c.req.param('id'));
    return c.json({ items });
  });

  app.get('/api/v1/student/grades', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    if (auth.user.role === 'owner') {
      const grades = await deps.store.listGrades(auth.user.workspaceId);
      return c.json({ items: grades });
    }

    const profile = await deps.store.getActiveStudentByUserId(auth.user.workspaceId, auth.user.id);
    if (!profile) {
      return c.json({ items: [] });
    }
    // Strictly returns ONLY published grades for this student
    const items = await deps.store.listPublishedStudentGrades(auth.user.workspaceId, profile.id);
    return c.json({ items });
  });

  app.get('/api/v1/gradebook/export', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const format = (c.req.query('format') ?? 'csv').toLowerCase();
    const grades = await deps.store.listGrades(auth.user.workspaceId);
    const headers = ['ID', 'Nama Siswa', 'Kelas', 'Judul Asesmen', 'Skor', 'Status', 'Tanggal'];
    const rows = grades.map((g) => [
      g.id,
      g.studentNameSnapshot,
      g.classNameSnapshot,
      g.assessmentTitleSnapshot,
      String(g.score),
      g.status,
      g.createdAt.toISOString(),
    ]);

    if (format === 'xlsx') {
      const xmlRows = [
        `<Row>${headers.map((h) => `<Cell><Data ss:Type="String">${escapeXml(sanitizeSpreadsheetCell(h))}</Data></Cell>`).join('')}</Row>`,
        ...rows.map(
          (cols) =>
            `<Row>${cols.map((val, idx) => (idx === 4 ? `<Cell><Data ss:Type="Number">${Number(val)}</Data></Cell>` : `<Cell><Data ss:Type="String">${escapeXml(sanitizeSpreadsheetCell(val))}</Data></Cell>`)).join('')}</Row>`
        ),
      ].join('');
      const xml = `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Gradebook"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
      return new Response(xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
          'Content-Disposition': 'attachment; filename="gradebook-uussrir.xls"',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const csvLines = [
      headers.map((h) => `"${sanitizeSpreadsheetCell(h).replace(/"/g, '""')}"`).join(','),
      ...rows.map((cols) =>
        cols.map((v) => `"${sanitizeSpreadsheetCell(v).replace(/"/g, '""')}"`).join(',')
      ),
    ];
    return new Response(csvLines.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="gradebook-uussrir.csv"',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}
