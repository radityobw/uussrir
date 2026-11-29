import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  SafeRuleBasedAIGateway,
  type AdapterRegistry,
} from '@uussrir/adapters';
import { parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase25Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase25-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase25-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
  });

  const embeddings = new LocalHashEmbeddingAdapter(128);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings,
    aiGateway: new SafeRuleBasedAIGateway(),
  };

  const store = await createSeededDemoStore(embeddings);
  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0];
  }

  return { app, loginAs };
}

describe('Phase 25 Gate: Universal File Explorer Folders & Full CRUD (Tahun Ajaran, Kelas, Siswa, Pengumuman)', () => {
  it('organizes forms, assessments, and RPMs in scoped nested folders without bumping RPM version numbers on folder moves', async () => {
    const { app, loginAs } = await buildPhase25Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    // Verify seeded scopes return isolated lists
    const materialsFolders = (await (
      await app.request('/api/v1/folders?scope=materials', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { items: Array<{ id: string; scope: string }> };
    expect(materialsFolders.items.every((f) => f.scope === 'materials')).toBe(true);

    // Create nested folder tree for forms
    const parentFormFolderRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Survei Semester 1', parentId: null, scope: 'forms' }),
    });
    expect(parentFormFolderRes.status).toBe(201);
    const parentFormFolder = ((await parentFormFolderRes.json()) as { folder: { id: string; scope: string } }).folder;
    expect(parentFormFolder.scope).toBe('forms');

    const childFormFolderRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Kelas 8A', parentId: parentFormFolder.id, scope: 'forms' }),
    });
    expect(childFormFolderRes.status).toBe(201);
    const childFormFolder = ((await childFormFolderRes.json()) as { folder: { id: string; parentId: string } }).folder;
    expect(childFormFolder.parentId).toBe(parentFormFolder.id);

    // Reject cross-scope parent nesting (forms parent for assessments folder -> 422)
    const crossScopeRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Invalid Cross Scope', parentId: parentFormFolder.id, scope: 'assessments' }),
    });
    expect(crossScopeRes.status).toBe(422);

    // Reject moving parent folder into its own descendant (cycle -> 422)
    const cycleRes = await app.request(`/api/v1/folders/${parentFormFolder.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentId: childFormFolder.id }),
    });
    expect(cycleRes.status).toBe(422);

    // Create & move Form across nested folders
    const createFormRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Survei Minat Membaca 8A',
        purpose: 'survey',
        folderId: parentFormFolder.id,
        status: 'published',
        schema: {
          fields: [{ id: 'q1', label: 'Topik favorit', type: 'short_text', required: true }],
          requireParentalConsent: false,
        },
      }),
    });
    expect(createFormRes.status).toBe(201);
    const form = ((await createFormRes.json()) as { form: { id: string; folderId: string | null } }).form;
    expect(form.folderId).toBe(parentFormFolder.id);

    const moveFormRes = await app.request(`/api/v1/forms/${form.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: childFormFolder.id }),
    });
    expect(moveFormRes.status).toBe(200);
    const movedForm = ((await moveFormRes.json()) as { form: { folderId: string | null } }).form;
    expect(movedForm.folderId).toBe(childFormFolder.id);

    // Deleting folder safely unassigns folderId -> null
    const delChildFolderRes = await app.request(`/api/v1/folders/${childFormFolder.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delChildFolderRes.status).toBe(200);
    const formsAfterFolderDelete = (await (
      await app.request('/api/v1/forms', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { items: Array<{ id: string; folderId: string | null }> };
    expect(formsAfterFolderDelete.items.find((f) => f.id === form.id)?.folderId).toBeNull();

    // Scoped folder & move for Assessments
    const quizFolderRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Latihan Harian Grammar', parentId: null, scope: 'assessments' }),
    });
    expect(quizFolderRes.status).toBe(201);
    const quizFolder = ((await quizFolderRes.json()) as { folder: { id: string } }).folder;

    const createAssRes = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Kuis Past Tense',
        category: 'standard_quiz',
        mode: 'standard',
        durationMinutes: 20,
        questions: [
          {
            id: 'q1',
            type: 'short_answer',
            prompt: 'Past tense of go?',
            points: 10,
            answerKey: 'went',
          },
        ],
      }),
    });
    expect(createAssRes.status).toBe(201);
    const ass = ((await createAssRes.json()) as { assessment: { id: string; folderId: string | null } }).assessment;
    expect(ass.folderId).toBeNull();

    const moveAssRes = await app.request(`/api/v1/assessments/${ass.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: quizFolder.id }),
    });
    expect(moveAssRes.status).toBe(200);
    const movedAss = ((await moveAssRes.json()) as { assessment: { folderId: string | null } }).assessment;
    expect(movedAss.folderId).toBe(quizFolder.id);

    // Moving an RPM into an RPM folder does NOT bump currentVersionNumber
    const rpmFolderRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Arsip RPM 2026', parentId: null, scope: 'rpms' }),
    });
    expect(rpmFolderRes.status).toBe(201);
    const rpmFolder = ((await rpmFolderRes.json()) as { folder: { id: string } }).folder;

    const createRpmRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Recount Text 8A',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        content: { topic: 'Recount Text', className: '8A' },
      }),
    });
    expect(createRpmRes.status).toBe(201);
    const rpm = ((await createRpmRes.json()) as { rpm: { id: string; currentVersionNumber: number } }).rpm;
    expect(rpm.currentVersionNumber).toBe(1);

    const moveRpmRes = await app.request(`/api/v1/rpms/${rpm.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: rpmFolder.id }),
    });
    expect(moveRpmRes.status).toBe(200);
    const moveRpmBody = (await moveRpmRes.json()) as {
      rpm: { id: string; folderId: string | null; currentVersionNumber: number };
      version?: unknown;
    };
    expect(moveRpmBody.rpm.folderId).toBe(rpmFolder.id);
    expect(moveRpmBody.rpm.currentVersionNumber).toBe(1);
    expect(moveRpmBody.version).toBeUndefined();
  });

  it('enforces full CRUD for Tahun Ajaran, Kelas, Siswa (NIS sync), and Pengumuman', async () => {
    const { app, loginAs } = await buildPhase25Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    // Create 2 academic years
    const ay1Res = await app.request('/api/v1/academic-years', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '2027/2028', semester: '1', isActive: true }),
    });
    expect(ay1Res.status).toBe(201);
    const ay1 = ((await ay1Res.json()) as { academicYear: { id: string; label: string } }).academicYear;

    const ay2Res = await app.request('/api/v1/academic-years', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '2027/2028', semester: '2', isActive: false }),
    });
    expect(ay2Res.status).toBe(201);
    const ay2 = ((await ay2Res.json()) as { academicYear: { id: string } }).academicYear;

    // Create class under ay1
    const clsRes = await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay1.id, name: '9Z', gradeLevel: '9' }),
    });
    expect(clsRes.status).toBe(201);
    const cls = ((await clsRes.json()) as { cls: { id: string; academicYearId: string; name: string } }).cls;

    // Cannot delete ay1 while class references it -> 409 ACADEMIC_YEAR_HAS_CLASSES
    const blockedDelYear = await app.request(`/api/v1/academic-years/${ay1.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(blockedDelYear.status).toBe(409);

    // Update ay1 label & semester
    const updateAyRes = await app.request(`/api/v1/academic-years/${ay1.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '2028/2029', isActive: false }),
    });
    expect(updateAyRes.status).toBe(200);
    expect(((await updateAyRes.json()) as { academicYear: { label: string } }).academicYear.label).toBe('2028/2029');

    // Create second class in ay2 to verify conflict guard when renaming/moving
    await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay2.id, name: '9Y', gradeLevel: '9' }),
    });
    const conflictMoveRes = await app.request(`/api/v1/classes/${cls.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay2.id, name: '9Y' }),
    });
    expect(conflictMoveRes.status).toBe(409);

    // Valid class edit + move from ay1 to ay2
    const updateClsRes = await app.request(`/api/v1/classes/${cls.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay2.id, name: '9X', gradeLevel: '9' }),
    });
    expect(updateClsRes.status).toBe(200);
    const updatedCls = ((await updateClsRes.json()) as { cls: { name: string; academicYearId: string } }).cls;
    expect(updatedCls.name).toBe('9X');
    expect(updatedCls.academicYearId).toBe(ay2.id);

    // Now ay1 has no active classes, so DELETE succeeds
    const okDelYear = await app.request(`/api/v1/academic-years/${ay1.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(okDelYear.status).toBe(200);

    // Soft-delete class 9X and verify it disappears from active classes list
    const delClsRes = await app.request(`/api/v1/classes/${cls.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delClsRes.status).toBe(200);
    const clsListBody = (await (
      await app.request('/api/v1/classes', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { items: Array<{ id: string }> };
    expect(clsListBody.items.some((c) => c.id === cls.id)).toBe(false);

    // Student CRUD: activate student, update NIS & fullName, and verify user can log in with updated NIS
    const stRes = await app.request('/api/v1/students', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: '20269901',
        fullName: 'Dewi Anggraini',
        guardianName: 'Ibu Sari',
        isMinor: false,
      }),
    });
    expect(stRes.status).toBe(201);
    const student = ((await stRes.json()) as { student: { id: string } }).student;

    const actIssueRes = await app.request(`/api/v1/students/${student.id}/issue-activation`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(actIssueRes.status).toBe(200);
    const { activationToken } = (await actIssueRes.json()) as { activationToken: string };

    const actRes = await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'StudentPass!2026' }),
    });
    expect(actRes.status).toBe(200);

    const resetRes = await app.request(`/api/v1/students/${student.id}/reset-password`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(resetRes.status).toBe(200);
    const tempPwd = ((await resetRes.json()) as { temporaryPassword: string }).temporaryPassword;

    const patchStudentRes = await app.request(`/api/v1/students/${student.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: '20269902',
        fullName: 'Dewi Anggraini Putri',
        guardianName: 'Bapak Budi',
      }),
    });
    expect(patchStudentRes.status).toBe(200);
    const patchedStudent = ((await patchStudentRes.json()) as { student: { studentCode: string; fullName: string } }).student;
    expect(patchedStudent.studentCode).toBe('20269902');
    expect(patchedStudent.fullName).toBe('Dewi Anggraini Putri');

    // Login succeeds using the updated NIS!
    await loginAs('20269902', tempPwd);

    // Announcement CRUD: create -> edit -> delete
    const createAnnRes = await app.request('/api/v1/announcements', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Tugas Kosakata', body: 'Harap membawa kamus besok.' }),
    });
    expect(createAnnRes.status).toBe(201);
    const ann = ((await createAnnRes.json()) as { announcement: { id: string } }).announcement;

    const patchAnnRes = await app.request(`/api/v1/announcements/${ann.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Tugas Kosakata Revisi', body: 'Bawa kamus dan buku catatan.' }),
    });
    expect(patchAnnRes.status).toBe(200);
    expect(((await patchAnnRes.json()) as { announcement: { title: string } }).announcement.title).toBe(
      'Tugas Kosakata Revisi'
    );

    const delAnnRes = await app.request(`/api/v1/announcements/${ann.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delAnnRes.status).toBe(200);
    const annsAfter = (await (
      await app.request('/api/v1/announcements', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { items: Array<{ id: string }> };
    expect(annsAfter.items.some((a) => a.id === ann.id)).toBe(false);
  });

  it('wires reusable File Explorer kit and CRUD controls cleanly in web UI components without Unicode dashes', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const webDir = path.resolve(here, '../../web/src/components');

    const files = [
      'FileExplorerKit.tsx',
      'FormsBuilderView.tsx',
      'AssessmentLiveView.tsx',
      'RpmBuilderView.tsx',
      'StudentsClassesView.tsx',
    ];

    for (const file of files) {
      const content = fs.readFileSync(path.join(webDir, file), 'utf8');
      expect(content.includes('\u2014')).toBe(false);
      expect(content.includes('\u2013')).toBe(false);
    }

    const formsUi = fs.readFileSync(path.join(webDir, 'FormsBuilderView.tsx'), 'utf8');
    expect(formsUi).toContain('ExplorerFolderSidebar');
    expect(formsUi).toContain('ExplorerMoveModal');
    expect(formsUi).toContain('Lokasi:');

    const assessmentUi = fs.readFileSync(path.join(webDir, 'AssessmentLiveView.tsx'), 'utf8');
    expect(assessmentUi).toContain('ExplorerFolderSidebar');
    expect(assessmentUi).toContain('ExplorerBreadcrumbBar');
    expect(assessmentUi).toContain('Pindahkan ke Folder...');

    const rpmUi = fs.readFileSync(path.join(webDir, 'RpmBuilderView.tsx'), 'utf8');
    expect(rpmUi).toContain('Daftar &amp; Folder RPM');
    expect(rpmUi).toContain('ExplorerFolderSidebar');
    expect(rpmUi).toContain('ExplorerMoveModal');

    const studentsUi = fs.readFileSync(path.join(webDir, 'StudentsClassesView.tsx'), 'utf8');
    expect(studentsUi).toContain('Penjelajah Kelas');
    expect(studentsUi).toContain('updateAcademicYearApi');
    expect(studentsUi).toContain('updateClassApi');
    expect(studentsUi).toContain('updateStudentApi');
    expect(studentsUi).toContain('updateAnnouncementApi');
  });
});
