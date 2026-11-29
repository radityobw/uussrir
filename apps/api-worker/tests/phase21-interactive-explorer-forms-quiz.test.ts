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

async function buildPhase21Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase21-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase21-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
  });

  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL);
  const embeddings = new LocalHashEmbeddingAdapter(128);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage,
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

  return { app, storage, loginAs };
}

describe('Phase 21 Gate: RPM PDF/DOCX Embed, File Explorer Operations, Class-Year Sync, Google Forms Sections & Duolingo Interactive Quizzes', () => {
  it('supports embedding verified PDF and DOCX files inside RPM reference templates, resolves signed URLs, and inherits reference info in AI drafts', async () => {
    const { app, storage, loginAs } = await buildPhase21Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    // Upload valid DOCX (ZIP header PK\x03\x04)
    const docxInit = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'panduan-rpm-2026.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: 4096,
        category: 'docx',
      }),
    });
    expect(docxInit.status).toBe(200);
    const docxMeta = (await docxInit.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(
      docxMeta.objectKey,
      new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    const docxComplete = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId: docxMeta.fileId,
        objectKey: docxMeta.objectKey,
      }),
    });
    expect(docxComplete.status).toBe(200);

    // Reject unverified bogus referenceFileId with 422 REFERENCE_FILE_NOT_READY
    const badTplRes = await app.request('/api/v1/rpm-templates', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Template Invalid File',
        standardType: 'custom',
        defaultContent: {
          referenceFileId: '00000000-0000-4000-8000-000000000999',
        },
      }),
    });
    expect(badTplRes.status).toBe(422);
    expect(((await badTplRes.json()) as { code: string }).code).toBe('REFERENCE_FILE_NOT_READY');

    // Create RPM template with verified DOCX reference + excerpt
    const tplRes = await app.request('/api/v1/rpm-templates', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Referensi Resmi Kemendikdasmen DOCX',
        standardType: 'standardized',
        description: 'Dokumen resmi format pembelajaran mendalam beserta kutipan poin inti.',
        defaultContent: {
          referenceFileId: docxMeta.fileId,
          referenceFileExcerpt: 'Komponen wajib mencakup Memahami, Mengaplikasi, dan Merefleksi.',
        },
      }),
    });
    expect(tplRes.status).toBe(201);
    const tpl = ((await tplRes.json()) as {
      template: { id: string; defaultContent: { referenceFileName: string; referenceFileMime: string } };
    }).template;
    expect(tpl.defaultContent.referenceFileName).toBe('panduan-rpm-2026.docx');
    expect(tpl.defaultContent.referenceFileMime).toContain('wordprocessingml');

    const fileUrlRes = await app.request(`/api/v1/rpm-templates/${tpl.id}/file-url?download=1`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(fileUrlRes.status).toBe(200);
    const fileUrlBody = (await fileUrlRes.json()) as { url: string; filename: string };
    expect(fileUrlBody.filename).toBe('panduan-rpm-2026.docx');
    expect(fileUrlBody.url).toContain('disposition=attachment');

    const draftRes = await app.request('/api/v1/rpms/ai-draft', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Recount Text',
        className: '8A',
        semester: '1',
        durationMinutes: 80,
        templateId: tpl.id,
      }),
    });
    expect(draftRes.status).toBe(200);
    const draftBody = (await draftRes.json()) as {
      draftContent: {
        resources: string[];
        customSections: Array<{ heading: string; body: string }>;
      };
    };
    expect(draftBody.draftContent.resources).toContain('Referensi Resmi: panduan-rpm-2026.docx');
    expect(
      draftBody.draftContent.customSections.some((s) => s.heading === 'Ringkasan Dokumen Referensi')
    ).toBe(true);
  });

  it('supports File Explorer folder rename, folder reparenting, and dragging materials across folders or back to root', async () => {
    const { app, loginAs } = await buildPhase21Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const f1Res = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Arsip Lama', parentId: null }),
    });
    const f1 = ((await f1Res.json()) as { folder: { id: string } }).folder;

    const f2Res = await app.request('/api/v1/folders', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Kelas 8 Ganjil', parentId: null }),
    });
    const f2 = ((await f2Res.json()) as { folder: { id: string } }).folder;

    // Rename & move folder into f2 (File Explorer rename + drag-drop folder)
    const patchFolderRes = await app.request(`/api/v1/folders/${f1.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Modul Praktik', parentId: f2.id }),
    });
    expect(patchFolderRes.status).toBe(200);
    const updatedFolder = ((await patchFolderRes.json()) as { folder: { name: string; parentId: string | null } }).folder;
    expect(updatedFolder.name).toBe('Modul Praktik');
    expect(updatedFolder.parentId).toBe(f2.id);

    // Move material to nested folder and back to root
    const matsRes = await app.request('/api/v1/materials', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    const firstMat = ((await matsRes.json()) as { items: Array<{ id: string }> }).items[0];
    expect(firstMat).toBeDefined();

    const moveInRes = await app.request(`/api/v1/materials/${firstMat.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: f1.id }),
    });
    expect(moveInRes.status).toBe(200);
    expect(((await moveInRes.json()) as { material: { folderId: string | null } }).material.folderId).toBe(f1.id);

    const moveRootRes = await app.request(`/api/v1/materials/${firstMat.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: null }),
    });
    expect(moveRootRes.status).toBe(200);
    expect(((await moveRootRes.json()) as { material: { folderId: string | null } }).material.folderId).toBeNull();
  });

  it('supports Google Forms-style section dividers and question descriptions without breaking validation or CSV exports', async () => {
    const { app, loginAs } = await buildPhase21Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const createRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Survei Pembelajaran Semester 1',
        purpose: 'survey',
        status: 'published',
        schema: {
          description: 'Formulir umpan balik dengan pemisah bagian.',
          confirmationMessage: 'Terima kasih atas partisipasinya!',
          requireParentalConsent: false,
          fields: [
            { id: 'sec_a', label: 'Bagian Identitas', description: 'Isi nama Anda.', type: 'section', required: false },
            { id: 'nama', label: 'Nama Lengkap', description: 'Tulis nama lengkap.', type: 'short_text', required: true },
            { id: 'nilai', label: 'Kepuasan Kelas', type: 'rating', required: true },
          ],
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const form = ((await createRes.json()) as { form: { id: string } }).form;

    const linkRes = await app.request(`/api/v1/forms/${form.id}/share-links`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const { token } = (await linkRes.json()) as { token: string };

    const submitRes = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: { nama: 'Dewi Sartika', nilai: 5 },
      }),
    });
    expect(submitRes.status).toBe(201);

    const csvRes = await app.request(`/api/v1/forms/${form.id}/export?format=csv`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(csvRes.status).toBe(200);
    const csvBody = await csvRes.text();
    expect(csvBody).toContain('Nama Lengkap');
    expect(csvBody).not.toContain('Bagian Identitas');
  });

  it('auto-grades Duolingo-style interactive questions (word_arrangement, matching, ordering, fill_in_blanks, multiple_select) while stripping answer keys from student payloads', async () => {
    const { app, loginAs } = await buildPhase21Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    const createAssRes = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Latihan Interaktif Ala Duolingo',
        category: 'practice',
        mode: 'practice',
        durationMinutes: 20,
        questions: [
          {
            id: 'q_words',
            type: 'word_arrangement',
            prompt: 'Susun kata berikut:',
            points: 20,
            options: [
              { id: 'w1', label: 'good' },
              { id: 'w2', label: 'She' },
              { id: 'w3', label: 'is' },
              { id: 'w4', label: 'student' },
            ],
            answerKey: ['She', 'is', 'good', 'student'],
          },
          {
            id: 'q_match',
            type: 'matching',
            prompt: 'Pasangkan kosakata:',
            points: 20,
            options: [
              { id: 'L:p1', label: 'Tall' },
              { id: 'L:p2', label: 'Clean' },
              { id: 'R:1', label: 'Bersih' },
              { id: 'R:2', label: 'Tinggi' },
            ],
            answerKey: { 'L:p1': 'Tinggi', 'L:p2': 'Bersih' },
          },
          {
            id: 'q_order',
            type: 'ordering',
            prompt: 'Urutkan struktur:',
            points: 20,
            options: [
              { id: 'ord_1', label: 'Description' },
              { id: 'ord_2', label: 'Identification' },
            ],
            answerKey: ['Identification', 'Description'],
          },
          {
            id: 'q_blank',
            type: 'fill_in_blanks',
            prompt: 'They ___ happy today.',
            points: 20,
            answerKey: 'are',
          },
          {
            id: 'q_multi',
            type: 'multiple_select',
            prompt: 'Pilih kata sifat:',
            points: 20,
            options: [
              { id: 'a', label: 'Beautiful' },
              { id: 'b', label: 'Run' },
              { id: 'c', label: 'Kind' },
            ],
            answerKey: ['a', 'c'],
          },
        ],
      }),
    });
    expect(createAssRes.status).toBe(201);
    const assessmentId = ((await createAssRes.json()) as { assessment: { id: string } }).assessment.id;

    const pubRes = await app.request(`/api/v1/assessments/${assessmentId}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(pubRes.status).toBe(200);

    const startRes = await app.request(`/api/v1/assessments/${assessmentId}/attempts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(startRes.status).toBe(201);
    const attemptBody = (await startRes.json()) as {
      attempt: { id: string };
      questions: Array<Record<string, unknown>>;
    };
    for (const qDto of attemptBody.questions) {
      expect(qDto.answerKey).toBeUndefined();
    }

    const saveRes = await app.request(`/api/v1/attempts/${attemptBody.attempt.id}/answers`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [
          { questionId: 'q_words', payload: ['She', 'is', 'good', 'student'] },
          { questionId: 'q_match', payload: { 'L:p1': 'Tinggi', 'L:p2': 'Bersih' } },
          { questionId: 'q_order', payload: ['Identification', 'Description'] },
          { questionId: 'q_blank', payload: 'are' },
          { questionId: 'q_multi', payload: ['a', 'c'] },
        ],
      }),
    });
    expect(saveRes.status).toBe(200);

    const submitRes = await app.request(`/api/v1/attempts/${attemptBody.attempt.id}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(submitRes.status).toBe(200);
    const summary = ((await submitRes.json()) as {
      summary: { autoScore: number; maxTotalScore: number };
    }).summary;
    expect(summary.autoScore).toBe(100);
    expect(summary.maxTotalScore).toBe(100);
  });

  it('verifies Phase 21 UI wiring across File Explorer, RPM PDF/DOCX embeds, Class-Year linking, Google Forms canvas, and Duolingo interactive widgets', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const readWeb = (relPath: string) => fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'src', relPath), 'utf8');

    const materialsTsx = readWeb('components/MaterialsVault.tsx');
    expect(materialsTsx).toContain('openContextMenu');
    expect(materialsTsx).toContain('handleDropIntoTarget');
    expect(materialsTsx).toContain('Lokasi: {folderPath}');

    const rpmTsx = readWeb('components/RpmBuilderView.tsx');
    expect(rpmTsx).toContain('.pdf,.docx,.txt,.md');
    expect(rpmTsx).toContain('Pratinjau Dokumen Referensi RPM');

    const studentsTsx = readWeb('components/StudentsClassesView.tsx');
    expect(studentsTsx).toContain('Hubungan Tahun Ajaran dan Kelas');
    expect(studentsTsx).toContain('newClassYearId');

    const gradebookTsx = readWeb('components/GradebookView.tsx');
    expect(gradebookTsx).toContain('selectedYearId');

    const formsTsx = readWeb('components/FormsBuilderView.tsx');
    expect(formsTsx).toContain('Ringkasan Grafik');
    expect(formsTsx).toContain('Tambah Bagian');

    const publicFormTsx = readWeb('components/PublicFormRunner.tsx');
    expect(publicFormTsx).toContain("fld.type === 'section'");

    const widgetsTsx = readWeb('components/InteractiveQuestionWidgets.tsx');
    expect(widgetsTsx).toContain('word_arrangement');
    expect(widgetsTsx).toContain('matching');
    expect(widgetsTsx).toContain('ordering');

    const assessmentsTsx = readWeb('components/AssessmentLiveView.tsx');
    expect(assessmentsTsx).toContain('Coba Kerjakan (Pratinjau Interaktif)');

    const runnerTsx = readWeb('components/ExamRunnerView.tsx');
    expect(runnerTsx).toContain('InteractiveQuestionInput');
  });
});
