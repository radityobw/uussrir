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

async function buildPhase22Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:5174/api/v1/local-storage',
    PORT: '8080',
    AUTH_SECRET: 'phase22-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase22-master-key-32-chars-minimum-len',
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

  return { app, loginAs };
}

describe('Phase 22 Gate: Real Local Binary Storage Serving, Saved Quiz Edit/Preview & Student Portal Quiz Launcher', () => {
  it('uploads real binary bytes via presigned local-storage PUT and serves them back with sandbox CSP headers', async () => {
    const { app, loginAs } = await buildPhase22Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const pdfPayload = new TextEncoder().encode('%PDF-1.4\n%UusSRIR Test Reference Document\n%%EOF\n');
    const initRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'pedoman-rpm-fase-d.pdf',
        mimeType: 'application/pdf',
        sizeBytes: pdfPayload.byteLength,
        category: 'pdf',
      }),
    });
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as { fileId: string; objectKey: string; putUrl: string };
    const putPath = new URL(initBody.putUrl).pathname + new URL(initBody.putUrl).search;
    expect(putPath).toContain('/api/v1/local-storage/');

    // Upload actual binary bytes via PUT
    const putRes = await app.request(putPath, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
        'Content-Type': 'application/pdf',
      },
      body: pdfPayload,
    });
    expect(putRes.status).toBe(200);

    // Reject cross-workspace object key injection
    const badPutRes = await app.request(`/api/v1/local-storage/${encodeURIComponent('wrong-workspace/evil.pdf')}`, {
      method: 'PUT',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/pdf' },
      body: pdfPayload,
    });
    expect(badPutRes.status).toBe(403);

    const completeRes = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: initBody.fileId, objectKey: initBody.objectKey }),
    });
    expect(completeRes.status).toBe(200);

    // Attach to RPM template and verify signed file URL resolves to exact PDF bytes
    const tplRes = await app.request('/api/v1/rpm-templates', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Template PDF Terverifikasi Live',
        standardType: 'custom',
        defaultContent: {
          referenceFileId: initBody.fileId,
        },
      }),
    });
    expect(tplRes.status).toBe(201);
    const tpl = ((await tplRes.json()) as { template: { id: string } }).template;

    const fileUrlRes = await app.request(`/api/v1/rpm-templates/${tpl.id}/file-url?download=1`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(fileUrlRes.status).toBe(200);
    const { url } = (await fileUrlRes.json()) as { url: string };
    const getPath = new URL(url).pathname + new URL(url).search;

    const getRes = await app.request(getPath, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-security-policy')).toContain("default-src 'none'; sandbox");
    expect(getRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(getRes.headers.get('content-disposition')).toContain('attachment');
    const fetchedBytes = new Uint8Array(await getRes.arrayBuffer());
    expect(Array.from(fetchedBytes)).toEqual(Array.from(pdfPayload));
  });

  it('seeds Duolingo practice quiz for Class 8A and supports teacher fetch/edit plus student class isolation', async () => {
    const { app, loginAs } = await buildPhase22Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const sitiCookie = await loginAs('20260801', 'Siswa8A!2026');
    const budiCookie = await loginAs('20260802', 'Siswa8A!2026');

    // Teacher sees seeded Duolingo practice quiz and can inspect full answerKeys for editing
    const listRes = await app.request('/api/v1/assessments', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(listRes.status).toBe(200);
    const { items } = (await listRes.json()) as { items: Array<{ id: string; title: string; mode: string }> };
    const duolingoQuiz = items.find((item) => item.title.includes('Ala Duolingo'));
    expect(duolingoQuiz).toBeDefined();
    expect(duolingoQuiz?.mode).toBe('practice');

    const detailRes = await app.request(`/api/v1/assessments/${duolingoQuiz!.id}`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as {
      assessment: { id: string; title: string };
      version: {
        questionsSnapshot: Array<{ id: string; type: string }>;
        answerKeysSnapshot: Record<string, unknown>;
      };
    };
    expect(detail.version.questionsSnapshot.map((q) => q.type)).toEqual([
      'word_arrangement',
      'matching',
      'ordering',
      'fill_in_blanks',
      'multiple_choice',
    ]);
    expect(detail.version.answerKeysSnapshot.iq1).toEqual([
      'Masjid',
      'Agung',
      'Banten',
      'is',
      'a',
      'historic',
      'mosque',
    ]);

    // Student Siti (Class 8A) sees the Class 8A quiz in Student Portal with zero answerKey leak
    const sitiListRes = await app.request('/api/v1/student/assessments', {
      headers: { Origin: ORIGIN, Cookie: sitiCookie },
    });
    expect(sitiListRes.status).toBe(200);
    const sitiBody = (await sitiListRes.json()) as {
      items: Array<{ id: string; title: string; className: string | null; questionCount: number }>;
    };
    const sitiQuiz = sitiBody.items.find((i) => i.id === duolingoQuiz!.id);
    expect(sitiQuiz).toBeDefined();
    expect(sitiQuiz?.className).toBe('8A');
    expect(sitiQuiz?.questionCount).toBe(5);
    expect(JSON.stringify(sitiBody)).not.toContain('answerKey');

    // Student Budi (Class 8B) does NOT see the Class 8A-only quiz
    const budiListRes = await app.request('/api/v1/student/assessments', {
      headers: { Origin: ORIGIN, Cookie: budiCookie },
    });
    expect(budiListRes.status).toBe(200);
    const budiBody = (await budiListRes.json()) as { items: Array<{ id: string }> };
    expect(budiBody.items.some((i) => i.id === duolingoQuiz!.id)).toBe(false);

    // Siti starts the interactive practice quiz from Student Portal, saves answers, and submits
    const startRes = await app.request(`/api/v1/assessments/${duolingoQuiz!.id}/attempts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(startRes.status).toBe(201);
    const startBody = (await startRes.json()) as {
      attempt: { id: string };
      questions: Array<{ id: string; type: string }>;
    };
    expect(startBody.questions).toHaveLength(5);
    expect(JSON.stringify(startBody.questions)).not.toContain('answerKey');

    const saveRes = await app.request(`/api/v1/attempts/${startBody.attempt.id}/answers`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [
          { questionId: 'iq1', payload: ['Masjid', 'Agung', 'Banten', 'is', 'a', 'historic', 'mosque'] },
          { questionId: 'iq2', payload: { 'L:p1': 'Tinggi', 'L:p2': 'Bersih', 'L:p3': 'Tenang' } },
          { questionId: 'iq3', payload: ['Identification', 'Description', 'Conclusion'] },
          { questionId: 'iq4', payload: 'studies' },
          { questionId: 'iq5', payload: 'a' },
        ],
      }),
    });
    expect(saveRes.status).toBe(200);

    const submitRes = await app.request(`/api/v1/attempts/${startBody.attempt.id}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as {
      summary: { autoScore: number; maxTotalScore: number };
    };
    expect(submitBody.summary.autoScore).toBe(100);
    expect(submitBody.summary.maxTotalScore).toBe(100);

    // Teacher edits the saved quiz and republishes cleanly
    const editRes = await app.request(`/api/v1/assessments/${duolingoQuiz!.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Latihan Interaktif Bahasa Inggris Kelas 8A (Edisi Revisi)',
        durationMinutes: 25,
      }),
    });
    expect(editRes.status).toBe(200);
    const editBody = (await editRes.json()) as { assessment: { title: string; durationMinutes: number } };
    expect(editBody.assessment.title).toContain('Edisi Revisi');
    expect(editBody.assessment.durationMinutes).toBe(25);

    const republishRes = await app.request(`/api/v1/assessments/${duolingoQuiz!.id}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(republishRes.status).toBe(200);
  });

  it('wires binary PUT uploads, quiz edit/preview actions, and Student Portal quiz launcher in web source', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '..', '..', 'web', 'src');

    const rpmView = fs.readFileSync(path.join(webSrc, 'components', 'RpmBuilderView.tsx'), 'utf8');
    const materialsView = fs.readFileSync(path.join(webSrc, 'components', 'MaterialsVault.tsx'), 'utf8');
    const apiTs = fs.readFileSync(path.join(webSrc, 'lib', 'api.ts'), 'utf8');
    const assessmentView = fs.readFileSync(path.join(webSrc, 'components', 'AssessmentLiveView.tsx'), 'utf8');
    const appTsx = fs.readFileSync(path.join(webSrc, 'App.tsx'), 'utf8');

    expect(apiTs).toContain("method: 'PUT'");
    expect(rpmView).toContain('uploadFileToPresignedUrl(init.putUrl');
    expect(rpmView).toContain('init.putUrl');
    expect(materialsView).toContain('uploadFileToPresignedUrl(');
    expect(materialsView).toContain('init.putUrl');

    expect(assessmentView).toContain('getAssessmentDetailApi');
    expect(assessmentView).toContain('updateAssessmentApi');
    expect(assessmentView).toContain('hydrateDraftQuestionsFromVersion');
    expect(assessmentView).toContain('handleEditAssessment');
    expect(assessmentView).toContain('handlePreviewSavedAssessment');
    expect(assessmentView).toContain('Ubah Soal');

    expect(appTsx).toContain('listStudentAssessmentsApi');
    expect(appTsx).toContain('startStudentAttemptApi');
    expect(appTsx).toContain('Latihan &amp; Kuis Kelas Tersedia');
    expect(appTsx).toContain('Kerjakan Sekarang');
  });
});
