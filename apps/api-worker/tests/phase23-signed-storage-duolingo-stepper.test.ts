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

async function buildPhase23Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:5174/api/v1/local-storage',
    PORT: '8080',
    AUTH_SECRET: 'phase23-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase23-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
  });

  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL, env.AUTH_SECRET);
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

describe('Phase 23 Gate: HMAC Signed Local Storage URLs, Duolingo Practice Feedback, & Multi-Section Form Stepper', () => {
  it('enforces HMAC signature and expiration on GET /api/v1/local-storage while serving exact bytes cleanly', async () => {
    const { app, loginAs } = await buildPhase23Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const pdfPayload = new TextEncoder().encode('%PDF-1.4\n%Phase23 Signed PDF\n%%EOF\n');
    const initRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'dokumen-uji.pdf',
        mimeType: 'application/pdf',
        sizeBytes: pdfPayload.byteLength,
        category: 'pdf',
      }),
    });
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as { fileId: string; objectKey: string; putUrl: string };
    const putPath = new URL(initBody.putUrl).pathname + new URL(initBody.putUrl).search;

    const putRes = await app.request(putPath, {
      method: 'PUT',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/pdf' },
      body: pdfPayload,
    });
    expect(putRes.status).toBe(200);

    const completeRes = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: initBody.fileId, objectKey: initBody.objectKey }),
    });
    expect(completeRes.status).toBe(200);

    const tplRes = await app.request('/api/v1/rpm-templates', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Template Signed HMAC Check',
        standardType: 'custom',
        defaultContent: { referenceFileId: initBody.fileId },
      }),
    });
    expect(tplRes.status).toBe(201);
    const tplId = ((await tplRes.json()) as { template: { id: string } }).template.id;

    const urlRes = await app.request(`/api/v1/rpm-templates/${tplId}/file-url?download=1`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(urlRes.status).toBe(200);
    const { url } = (await urlRes.json()) as { url: string };
    const signedUrl = new URL(url);
    expect(signedUrl.searchParams.get('sig')).toBeTruthy();

    // Valid signed GET succeeds
    const validRes = await app.request(signedUrl.pathname + signedUrl.search);
    expect(validRes.status).toBe(200);
    expect(validRes.headers.get('content-disposition')).toBe('attachment; filename="dokumen-uji.pdf"');
    expect(validRes.headers.get('content-security-policy')).toContain("default-src 'none'; sandbox");
    expect(Array.from(new Uint8Array(await validRes.arrayBuffer()))).toEqual(Array.from(pdfPayload));

    // Tampered signature rejected 403
    const tamperedUrl = new URL(url);
    tamperedUrl.searchParams.set('sig', '0000000000000000deadbeef');
    const tamperedRes = await app.request(tamperedUrl.pathname + tamperedUrl.search);
    expect(tamperedRes.status).toBe(403);
    expect(((await tamperedRes.json()) as { code: string }).code).toBe('INVALID_PRESIGNED_SIGNATURE');

    // Backdated expired timestamp rejected 403
    const expiredUrl = new URL(url);
    expiredUrl.searchParams.set('exp', '1700000000');
    const expiredRes = await app.request(expiredUrl.pathname + expiredUrl.search);
    expect(expiredRes.status).toBe(403);
    expect(((await expiredRes.json()) as { code: string }).code).toBe('PRESIGNED_URL_EXPIRED');
  });

  it('supports instant Duolingo practice check with retry + post-submit breakdown while locking strict exams', async () => {
    const { app, loginAs } = await buildPhase23Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const sitiCookie = await loginAs('20260801', 'Siswa8A!2026');

    const stuListRes = await app.request('/api/v1/student/assessments', {
      headers: { Origin: ORIGIN, Cookie: sitiCookie },
    });
    expect(stuListRes.status).toBe(200);
    const duolingoQuiz = ((await stuListRes.json()) as { items: Array<{ id: string; title: string }> }).items.find((i) =>
      i.title.includes('Ala Duolingo')
    );
    expect(duolingoQuiz).toBeDefined();

    const startRes = await app.request(`/api/v1/assessments/${duolingoQuiz!.id}/attempts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(startRes.status).toBe(201);
    const attemptId = ((await startRes.json()) as { attempt: { id: string } }).attempt.id;

    // Wrong answer first -> instant check returns false + explanation, never leaks answerKey
    const wrongCheckRes = await app.request(`/api/v1/attempts/${attemptId}/check-question`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId: 'iq4', payload: 'study' }),
    });
    expect(wrongCheckRes.status).toBe(200);
    const wrongCheck = (await wrongCheckRes.json()) as {
      correct: boolean | null;
      earnedPoints: number;
      explanation: string | null;
    };
    expect(wrongCheck.correct).toBe(false);
    expect(wrongCheck.earnedPoints).toBe(0);
    expect(wrongCheck.explanation).toBeTruthy();
    expect(JSON.stringify(wrongCheck)).not.toContain('answerKey');

    // Retry iq4 with correct answer -> returns true + 20 points
    const rightCheckRes = await app.request(`/api/v1/attempts/${attemptId}/check-question`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId: 'iq4', payload: 'studies' }),
    });
    expect(rightCheckRes.status).toBe(200);
    const rightCheck = (await rightCheckRes.json()) as {
      correct: boolean | null;
      earnedPoints: number;
    };
    expect(rightCheck.correct).toBe(true);
    expect(rightCheck.earnedPoints).toBe(20);

    // Submit attempt and verify full questionResults breakdown
    const submitRes = await app.request(`/api/v1/attempts/${attemptId}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as {
      summary: {
        questionResults: Array<{
          questionId: string;
          correct: boolean | null;
          explanation: string | null;
        }>;
      };
    };
    expect(submitBody.summary.questionResults).toHaveLength(5);
    const iq4Res = submitBody.summary.questionResults.find((r) => r.questionId === 'iq4');
    expect(iq4Res?.correct).toBe(true);
    expect(iq4Res?.explanation).toBeTruthy();

    // Formal strict exam must reject instant practice check (403 PRACTICE_MODE_ONLY) and suppress explanations
    const classesRes = await app.request('/api/v1/classes', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    const class8A = ((await classesRes.json()) as { items: Array<{ id: string; name: string }> }).items.find(
      (c) => c.name === '8A'
    );
    const strictRes = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Ujian Formal Bahasa Inggris Ketat',
        category: 'formal_exam',
        mode: 'strict',
        classId: class8A?.id ?? null,
        durationMinutes: 45,
        questions: [
          {
            id: 'sq1',
            type: 'multiple_choice',
            prompt: 'He ___ breakfast before school.',
            points: 100,
            options: [
              { id: 'a', label: 'has' },
              { id: 'b', label: 'have' },
            ],
            answerKey: 'a',
            explanation: 'Secret teacher rationale should stay hidden in strict mode.',
          },
        ],
      }),
    });
    expect(strictRes.status).toBe(201);
    const strictId = ((await strictRes.json()) as { assessment: { id: string } }).assessment.id;
    await app.request(`/api/v1/assessments/${strictId}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });

    const strictAttemptRes = await app.request(`/api/v1/assessments/${strictId}/attempts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(strictAttemptRes.status).toBe(201);
    const strictAttemptId = ((await strictAttemptRes.json()) as { attempt: { id: string } }).attempt.id;

    const strictCheckRes = await app.request(`/api/v1/attempts/${strictAttemptId}/check-question`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId: 'sq1', payload: 'a' }),
    });
    expect(strictCheckRes.status).toBe(403);
    expect(((await strictCheckRes.json()) as { code: string }).code).toBe('PRACTICE_MODE_ONLY');

    const strictSubmitRes = await app.request(`/api/v1/attempts/${strictAttemptId}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(strictSubmitRes.status).toBe(200);
    const strictSubmit = (await strictSubmitRes.json()) as {
      summary: { questionResults: Array<{ explanation: string | null }> };
    };
    expect(strictSubmit.summary.questionResults[0]?.explanation).toBeNull();
  });

  it('wires presigned helper, instant practice check UI, and Google Forms multi-section stepper in web source', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '..', '..', 'web', 'src');

    const apiTs = fs.readFileSync(path.join(webSrc, 'lib', 'api.ts'), 'utf8');
    const copilot = fs.readFileSync(path.join(webSrc, 'components', 'AiCopilotDock.tsx'), 'utf8');
    const gradebook = fs.readFileSync(path.join(webSrc, 'components', 'GradebookView.tsx'), 'utf8');
    const examRunner = fs.readFileSync(path.join(webSrc, 'components', 'ExamRunnerView.tsx'), 'utf8');
    const formRunner = fs.readFileSync(path.join(webSrc, 'components', 'PublicFormRunner.tsx'), 'utf8');

    expect(apiTs).toContain('uploadFileToPresignedUrl');
    expect(copilot).toContain('uploadFileToPresignedUrl');
    expect(gradebook).toContain('uploadFileToPresignedUrl');

    expect(examRunner).toContain('checkPracticeQuestionApi');
    expect(examRunner).toContain('Periksa Jawaban');
    expect(examRunner).toContain('Rincian Hasil Per Soal');

    expect(formRunner).toContain('Bagian');
    expect(formRunner).toContain('Berikutnya');
    expect(formRunner).toContain('Sebelumnya');
    expect(formRunner).toContain('handleNextSection');
  });
});
