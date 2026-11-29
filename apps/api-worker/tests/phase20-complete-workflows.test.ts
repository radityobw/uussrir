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
import { createSeededDemoStore, DEMO_LIVE_PIN, DEMO_WORKSPACE_ID } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase20Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase20-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase20-master-key-32-chars-minimum-len',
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

  return { app, store, loginAs };
}

describe('Phase 20 Gate: Nested Folders, RPM References, Projector Class/Year Linking, Multifunctional Forms & Grading Connection', () => {
  it('supports arbitrary nested folders and rejects self/ancestor cycles', async () => {
    const { app, loginAs } = await buildPhase20Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const seededRes = await app.request('/api/v1/folders', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(seededRes.status).toBe(200);
    const seededBody = (await seededRes.json()) as {
      items: Array<{ id: string; name: string; parentId: string | null }>;
    };
    const nestedSeed = seededBody.items.find((f) => f.name === 'Teks Deskriptif Banten');
    expect(nestedSeed).toBeDefined();
    expect(nestedSeed?.parentId).not.toBeNull();

    const rootRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Semester Genap', parentId: null }),
    });
    expect(rootRes.status).toBe(201);
    const rootFolder = ((await rootRes.json()) as { folder: { id: string } }).folder;

    const childRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Recount Text', parentId: rootFolder.id }),
    });
    expect(childRes.status).toBe(201);
    const childFolder = ((await childRes.json()) as { folder: { id: string; parentId: string | null } }).folder;
    expect(childFolder.parentId).toBe(rootFolder.id);

    const grandChildRes = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Latihan Soal', parentId: childFolder.id }),
    });
    expect(grandChildRes.status).toBe(201);
    const grandChildFolder = ((await grandChildRes.json()) as { folder: { id: string; parentId: string | null } }).folder;
    expect(grandChildFolder.parentId).toBe(childFolder.id);

    // Moving rootFolder under its descendant grandChildFolder must fail with 422 FOLDER_CYCLE_DETECTED
    const cycleRes = await app.request(`/api/v1/folders/${rootFolder.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentId: grandChildFolder.id }),
    });
    expect(cycleRes.status).toBe(422);
    const cycleBody = (await cycleRes.json()) as { code: string };
    expect(cycleBody.code).toBe('FOLDER_CYCLE_DETECTED');
  });

  it('lists seeded official RPM reference template and inherits chosen custom reference in AI draft', async () => {
    const { app, loginAs } = await buildPhase20Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const tplListRes = await app.request('/api/v1/rpm-templates', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(tplListRes.status).toBe(200);
    const tplListBody = (await tplListRes.json()) as {
      items: Array<{ id: string; name: string }>;
    };
    expect(tplListBody.items.some((t) => t.name.includes('Kemendikdasmen 2025/2026'))).toBe(true);

    const createTplRes = await app.request('/api/v1/rpm-templates', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Contoh Praktik Menulis Kelas 8B',
        standardType: 'custom',
        defaultContent: {
          graduateProfileDimensions: ['Kemandirian', 'Komunikasi'],
          pedagogicalPractice: 'Workshop Menulis Terbimbing Berpasangan',
          learningPartnership: 'Pendampingan teman sebaya dalam menyunting teks',
          digitalTechnology: 'Papan kelas digital dan lembar kosakata',
          reflection: 'Siswa menulis satu kalimat refleksi pencapaian pribadi.',
          customSections: [{ heading: 'Catatan Khusus Kelas', body: 'Berikan contoh kosakata lokal Serang.' }],
        },
      }),
    });
    expect(createTplRes.status).toBe(201);
    const createdTpl = ((await createTplRes.json()) as { template: { id: string; name: string } }).template;

    const draftRes = await app.request('/api/v1/rpms/ai-draft', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Descriptive Text Tempat Wisata',
        className: '8B',
        semester: '1',
        durationMinutes: 80,
        templateId: createdTpl.id,
      }),
    });
    expect(draftRes.status).toBe(200);
    const draftBody = (await draftRes.json()) as {
      usedTemplateName: string | null;
      draftContent: {
        pedagogicalPractice: string;
        customSections: Array<{ heading: string; body: string }>;
      };
    };
    expect(draftBody.usedTemplateName).toBe('Contoh Praktik Menulis Kelas 8B');
    expect(draftBody.draftContent.pedagogicalPractice).toBe('Workshop Menulis Terbimbing Berpasangan');
    expect(draftBody.draftContent.customSections[0]?.heading).toBe('Catatan Khusus Kelas');
  });

  it('links assessments & live sessions to class and academic year, identifies quiz on projector cleanly without PII, and resolves gradebook class snapshots', async () => {
    const { app, loginAs } = await buildPhase20Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    const classesRes = await app.request('/api/v1/classes', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    const yearsRes = await app.request('/api/v1/academic-years', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(classesRes.status).toBe(200);
    expect(yearsRes.status).toBe(200);
    const classes = ((await classesRes.json()) as { items: Array<{ id: string; name: string }> }).items;
    const years = ((await yearsRes.json()) as { items: Array<{ id: string; label: string }> }).items;
    const class8A = classes.find((c) => c.name === '8A');
    const class8B = classes.find((c) => c.name === '8B');
    const year2627 = years[0];
    expect(class8A).toBeDefined();
    expect(class8B).toBeDefined();
    expect(year2627).toBeDefined();

    // Verify seeded live session stream exposes quiz title, className, academicYearLabel and zero PII
    const sessionsRes = await app.request('/api/v1/live-sessions', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(sessionsRes.status).toBe(200);
    const sessionsBody = (await sessionsRes.json()) as {
      items: Array<{
        id: string;
        roomPin: string;
        assessmentTitle: string;
        className: string | null;
        academicYearLabel: string | null;
      }>;
    };
    const seededLive = sessionsBody.items.find((s) => s.roomPin === DEMO_LIVE_PIN);
    expect(seededLive).toBeDefined();
    expect(seededLive?.assessmentTitle).toContain('Descriptive Text');
    expect(seededLive?.className).toBe('8A');
    expect(seededLive?.academicYearLabel).toContain('2026/2027');

    const projRes = await app.request(`/api/v1/live-sessions/${seededLive!.id}/stream?view=projector&snapshot=1`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(projRes.status).toBe(200);
    const projBody = (await projRes.json()) as Record<string, unknown>;
    expect(projBody.assessmentTitle).toBe(seededLive?.assessmentTitle);
    expect(projBody.className).toBe('8A');
    expect(projBody.academicYearLabel).toContain('2026/2027');
    expect(projBody.participants).toBeUndefined();

    // Create and publish a new assessment linked to Class 8B + Academic Year 2026/2027 and submit as student -> gradebook gets class 8B snapshot
    const createAsmtRes = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Kuis Kosakata Kelas 8B',
        category: 'standard_quiz',
        mode: 'standard',
        classId: class8B!.id,
        academicYearId: year2627.id,
        questions: [
          {
            id: 'q1',
            type: 'multiple_choice',
            prompt: 'Meaning of "tower"?',
            points: 100,
            options: [
              { id: 'a', label: 'Menara' },
              { id: 'b', label: 'Sungai' },
            ],
            answerKey: 'a',
          },
        ],
      }),
    });
    expect(createAsmtRes.status).toBe(201);
    const createdAsmt = ((await createAsmtRes.json()) as {
      assessment: { id: string; classId: string | null; academicYearId: string | null };
    }).assessment;
    expect(createdAsmt.classId).toBe(class8B!.id);
    expect(createdAsmt.academicYearId).toBe(year2627.id);

    const listAsmtRes = await app.request('/api/v1/assessments', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(listAsmtRes.status).toBe(200);
    const listedItem = ((await listAsmtRes.json()) as {
      items: Array<{ id: string; className: string | null; academicYearLabel: string | null }>;
    }).items.find((a) => a.id === createdAsmt.id);
    expect(listedItem?.className).toBe('8B');
    expect(listedItem?.academicYearLabel).toContain('2026/2027');

    const publishRes = await app.request(`/api/v1/assessments/${createdAsmt.id}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(publishRes.status).toBe(200);

    const liveRes = await app.request('/api/v1/live-sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assessmentId: createdAsmt.id,
        pacingMode: 'student_paced',
        projectorPrivacyMode: 'aggregate_only',
      }),
    });
    expect(liveRes.status).toBe(201);
    const liveData = (await liveRes.json()) as {
      liveSession: { id: string; assessmentTitle: string; className: string | null; academicYearLabel: string | null };
    };
    expect(liveData.liveSession.className).toBe('8B');

    const startAttRes = await app.request(`/api/v1/assessments/${createdAsmt.id}/attempts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(startAttRes.status).toBe(201);
    const attemptId = ((await startAttRes.json()) as { attempt: { id: string } }).attempt.id;

    const saveAnsRes = await app.request(`/api/v1/attempts/${attemptId}/answers`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: [{ questionId: 'q1', payload: 'a' }] }),
    });
    expect(saveAnsRes.status).toBe(200);

    const submitRes = await app.request(`/api/v1/attempts/${attemptId}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(submitRes.status).toBe(200);

    const gbRes = await app.request('/api/v1/gradebook', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(gbRes.status).toBe(200);
    const gbBody = (await gbRes.json()) as {
      grades: Array<{ assessmentTitleSnapshot: string; classNameSnapshot: string }>;
    };
    const newGrade = gbBody.grades.find((g) => g.assessmentTitleSnapshot === 'Kuis Kosakata Kelas 8B');
    expect(newGrade).toBeDefined();
    expect(newGrade?.classNameSnapshot).toBe('8B');
  });

  it('supports multifunctional general forms with checkbox, rating, linear_scale, PATCH edit, public submit without creating student, and CSV export', async () => {
    const { app, store, loginAs } = await buildPhase20Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentsBefore = (await store.listActiveStudents(DEMO_WORKSPACE_ID)).length;

    const createFormRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Evaluasi Ekstrakurikuler & Minat Baca',
        purpose: 'general',
        status: 'published',
        maxSubmissions: 100,
        schema: {
          description: 'Formulir terbuka untuk seluruh siswa dan wali.',
          confirmationMessage: 'Terima kasih atas masukan Anda!',
          requireParentalConsent: false,
          fields: [
            { id: 'nama', label: 'Nama Lengkap', type: 'short_text', required: true },
            { id: 'bintang', label: 'Kepuasan Kegiatan', type: 'rating', required: true },
            { id: 'skala', label: 'Kesiapan Jadwal (1-5)', type: 'linear_scale', required: true },
            {
              id: 'topik',
              label: 'Topik Diminati',
              type: 'checkbox',
              required: true,
              options: ['Storytelling', 'Reading Club', 'Drama'],
            },
          ],
        },
      }),
    });
    expect(createFormRes.status).toBe(201);
    const form = ((await createFormRes.json()) as { form: { id: string; purpose: string } }).form;
    expect(form.purpose).toBe('general');

    const patchFormRes = await app.request(`/api/v1/forms/${form.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Evaluasi Ekstrakurikuler Bahasa Inggris',
        status: 'published',
      }),
    });
    expect(patchFormRes.status).toBe(200);
    const patchedTitle = ((await patchFormRes.json()) as { form: { title: string } }).form.title;
    expect(patchedTitle).toBe('Evaluasi Ekstrakurikuler Bahasa Inggris');

    const linkRes = await app.request(`/api/v1/forms/${form.id}/share-links`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(linkRes.status).toBe(201);
    const { token } = (await linkRes.json()) as { token: string };

    const getPubRes = await app.request(`/api/v1/public/forms/${token}`);
    expect(getPubRes.status).toBe(200);
    const pubBody = (await getPubRes.json()) as {
      form: { schema: { description?: string; confirmationMessage?: string } };
    };
    expect(pubBody.form.schema.description).toBe('Formulir terbuka untuk seluruh siswa dan wali.');
    expect(pubBody.form.schema.confirmationMessage).toBe('Terima kasih atas masukan Anda!');

    const submitPubRes = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: {
          nama: 'Nadia Putri',
          bintang: 5,
          skala: 4,
          topik: ['Storytelling', 'Drama'],
        },
      }),
    });
    expect(submitPubRes.status).toBe(201);
    const { submissionId } = (await submitPubRes.json()) as { submissionId: string };

    // Approving a non-registration form submission marks it approved without adding a student record
    const approveRes = await app.request(`/api/v1/forms/${form.id}/submissions/${submissionId}/approve`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as { provisionedStudentId: string | null };
    expect(approveBody.provisionedStudentId).toBeNull();
    const studentsAfter = (await store.listActiveStudents(DEMO_WORKSPACE_ID)).length;
    expect(studentsAfter).toBe(studentsBefore);

    const exportRes = await app.request(`/api/v1/forms/${form.id}/export?format=csv`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(exportRes.status).toBe(200);
    const csvText = await exportRes.text();
    expect(csvText).toContain('Storytelling; Drama');
  });

  it('verifies Phase 20 UI wiring across Materials, RPM Templates, Projector Live Quiz, Forms Builder, and Gradebook Rubrics', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const readWeb = (relPath: string) => fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'src', relPath), 'utf8');

    const materialsTsx = readWeb('components/MaterialsVault.tsx');
    expect(materialsTsx).toContain('renderFolderBranch');
    expect(materialsTsx).toContain('newFolderParentId');

    const rpmTsx = readWeb('components/RpmBuilderView.tsx');
    expect(rpmTsx).toContain('Contoh &amp; Template RPM');
    expect(rpmTsx).toContain('usedTemplateName');

    const liveTsx = readWeb('components/AssessmentLiveView.tsx');
    expect(liveTsx).toContain('selectedClassId');
    expect(liveTsx).toContain('selectedAcademicYearId');
    expect(liveTsx).toContain('assessmentTitle');

    const formsTsx = readWeb('components/FormsBuilderView.tsx');
    expect(formsTsx).toContain('FORM_STARTER_PRESETS');
    expect(formsTsx).toContain('linear_scale');
    expect(formsTsx).toContain('Ubah Formulir');

    const publicFormTsx = readWeb('components/PublicFormRunner.tsx');
    expect(publicFormTsx).toContain('linear_scale');
    expect(publicFormTsx).toContain('confirmationMessage');

    const gradebookTsx = readWeb('components/GradebookView.tsx');
    expect(gradebookTsx).toContain('Minta Saran Skor Rubrik');
    expect(gradebookTsx).toContain('Buka di Bantu Koreksi Esai');
  });
});
