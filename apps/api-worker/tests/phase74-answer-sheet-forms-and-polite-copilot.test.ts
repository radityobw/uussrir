import { createHash } from 'node:crypto';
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
import {
  distributeQuestionPoints,
  gradeFormSubmission,
  parseAnswerKeyText,
  parseEnv,
  toPublicFormSchema,
} from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { resolveCopilotIntent } from '../src/ai/copilot-crud-engine.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: createHash('sha256').update('phase74-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase74-master-key').digest('hex'),
    DATABASE_URL: 'memory://local',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
    aiGateway: new SafeRuleBasedAIGateway(),
  };
  const store = await createSeededDemoStore(adapters.embeddings);
  return { app: createApp({ store, env, adapters }), store };
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  identifier: string,
  password: string
): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie');
  expect(setCookie).toBeTruthy();
  return setCookie!.split(';')[0]!;
}

async function postChat(
  app: ReturnType<typeof createApp>,
  cookie: string,
  body: Record<string, unknown>
) {
  const res = await app.request('/api/v1/ai/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, any>;
  return { status: res.status, body: json };
}

describe('Phase 74 Gate: Answer-Sheet Forms, Exact Weighting, & Polite Indonesian AI Copilot', () => {
  it('distributes exact total=100 question weights and parses answer keys cleanly', () => {
    for (const count of [30, 35, 40, 50]) {
      const weights = distributeQuestionPoints(count, 100);
      expect(weights).toHaveLength(count);
      const sumCents = Math.round(weights.reduce((a, b) => a + b, 0) * 100);
      expect(sumCents).toBe(10000);
    }

    expect(parseAnswerKeyText('1.A 2) c 3:B 4 - d', ['A', 'B', 'C', 'D'])).toEqual({
      1: 'A',
      2: 'C',
      3: 'B',
      4: 'D',
    });
    expect(parseAnswerKeyText('A, B, D, C', ['A', 'B', 'C', 'D'])).toEqual({
      1: 'A',
      2: 'B',
      3: 'D',
      4: 'C',
    });
  });

  it('creates an exact 8 EFGH answer-sheet form from the exact polite user prompt, supports follow-up edits & Undo', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const owner = await store.findUserByIdentifier('uussrir');
    expect(owner).toBeTruthy();
    const workspaceId = owner!.workspaceId;

    const years = await store.listAcademicYears(workspaceId);
    const activeYear = years.find((y) => y.isActive) ?? years[0]!;

    // Seed classes 8E & 8F with real students, and 8G with 0 students (leaving 8H absent)
    const cls8E = await store.createClass({ workspaceId, academicYearId: activeYear.id, name: '8E', gradeLevel: '8' });
    const cls8F = await store.createClass({ workspaceId, academicYearId: activeYear.id, name: '8F', gradeLevel: '8' });
    await store.createClass({ workspaceId, academicYearId: activeYear.id, name: '8G', gradeLevel: '8' });

    const sE2 = await store.createStudentProfile({ workspaceId, studentCode: '20260852', fullName: 'Budi Santoso' });
    const sE1 = await store.createStudentProfile({ workspaceId, studentCode: '20260851', fullName: 'Ani Wijaya' });
    const sF1 = await store.createStudentProfile({ workspaceId, studentCode: '20260861', fullName: 'Citra Lestari' });
    await store.enrollStudent({ workspaceId, studentId: sE1.id, classId: cls8E.id, academicYearId: activeYear.id });
    await store.enrollStudent({ workspaceId, studentId: sE2.id, classId: cls8E.id, academicYearId: activeYear.id });
    await store.enrollStudent({ workspaceId, studentId: sF1.id, classId: cls8F.id, academicYearId: activeYear.id });

    const exactPrompt =
      'bisakah kamu buatkan forms asesmen sumatif akhir semester bahasa inggris kelas 8 EFGH 2026 2027 yang berisikan tanpa soal dan hanya kunci jawabannya saja\n\n' +
      'dengan opsi awal memilih nama yang isinya 8E01 NAMA PANJANG dan seterusnya\n\n' +
      'pastikan pembobotan nilai per soalnya benar';

    const createdRes = await postChat(app, ownerCookie, { message: exactPrompt });
    expect(createdRes.status).toBe(200);
    expect(createdRes.body.toolName).toBe('create_form');
    expect(createdRes.body.tier).toBe(1);
    expect(createdRes.body.actionRoute).toBe('/teacher/forms');
    expect(createdRes.body.mutationSnapshot?.id).toBeTruthy();

    const createdForm = createdRes.body.form as {
      id: string;
      title: string;
      purpose: string;
      schemaJson: {
        isQuiz?: boolean;
        totalPointsTarget?: number;
        fields: Array<{
          id: string;
          label: string;
          type: string;
          options?: string[];
          points?: number;
          answerKey?: string;
        }>;
      };
    };

    expect(createdForm.purpose).toBe('quiz');
    expect(createdForm.schemaJson.isQuiz).toBe(true);
    expect(createdForm.title).toContain('Asesmen Sumatif Akhir Semester');
    expect(createdForm.title).toContain('2026/2027');

    const nameField = createdForm.schemaJson.fields.find((f) => f.id === 'f_nama_siswa');
    expect(nameField?.type).toBe('dropdown');
    expect(nameField?.options).toContain('8E01 ANI WIJAYA');
    expect(nameField?.options).toContain('8E02 BUDI SANTOSO');
    expect(nameField?.options).toContain('8F01 CITRA LESTARI');
    expect(nameField?.options).toContain('8G01 NAMA PANJANG');
    expect(nameField?.options).toContain('8H01 NAMA PANJANG');

    const questionFields = createdForm.schemaJson.fields.filter((f) => f.id.startsWith('q_'));
    expect(questionFields).toHaveLength(40);
    expect(questionFields[0].label).toBe('Nomor 1');
    expect(questionFields[0].options).toEqual(['A', 'B', 'C', 'D']);
    expect(questionFields[0].points).toBe(2.5);
    const totalPoints40 = Math.round(questionFields.reduce((sum, q) => sum + (q.points ?? 0), 0) * 100);
    expect(totalPoints40).toBe(10000);

    // Follow-up 1: resize question count to 30 and check exact 100-point sum + Undo
    const resizeRes = await postChat(app, ownerCookie, {
      message: 'Tolong ubah jumlah soal formulir Asesmen Sumatif menjadi 30 soal',
    });
    expect(resizeRes.status).toBe(200);
    expect(resizeRes.body.toolName).toBe('update_form');
    const resizedForm = resizeRes.body.form as typeof createdForm;
    const resizedQuestions = resizedForm.schemaJson.fields.filter((f) => f.id.startsWith('q_'));
    expect(resizedQuestions).toHaveLength(30);
    const totalPoints30 = Math.round(resizedQuestions.reduce((sum, q) => sum + (q.points ?? 0), 0) * 100);
    expect(totalPoints30).toBe(10000);
    const resizeSnapId = resizeRes.body.mutationSnapshot?.id as string;

    // Follow-up 2: populate answer keys in bulk
    const keyRes = await postChat(app, ownerCookie, {
      message: 'Bisa bantu isi kunci jawaban formulir Asesmen Sumatif: 1.A 2.B 3.C 4.D',
    });
    expect(keyRes.status).toBe(200);
    expect(keyRes.body.toolName).toBe('update_form');
    const keyedForm = keyRes.body.form as typeof createdForm;
    const keyedQuestions = keyedForm.schemaJson.fields.filter((f) => f.id.startsWith('q_'));
    expect(keyedQuestions[0].answerKey).toBe('A');
    expect(keyedQuestions[1].answerKey).toBe('B');
    expect(keyedQuestions[2].answerKey).toBe('C');
    expect(keyedQuestions[3].answerKey).toBe('D');

    // Undo resize mutation -> restores 40-question schema cleanly
    const undoRes = await app.request(`/api/v1/ai/mutations/${resizeSnapId}/undo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({}),
    });
    expect(undoRes.status).toBe(200);
    const restoredForm = await store.getActiveFormById(workspaceId, createdForm.id);
    expect(restoredForm?.schemaJson.fields.filter((f) => f.id.startsWith('q_'))).toHaveLength(40);
  });

  it('enforces TM-12 answer-key isolation on public form runner, computes auto-grading, and exports scored CSV/Excel', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const createRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({
        title: 'Uji Jawaban Berbobot 8E',
        purpose: 'quiz',
        status: 'published',
        schema: {
          description: 'Uji penilaian otomatis.',
          confirmationMessage: 'Jawaban diterima.',
          requireParentalConsent: false,
          isQuiz: true,
          totalPointsTarget: 100,
          showScoreAfterSubmit: true,
          fields: [
            { id: 'f_nama_siswa', label: 'Nama Lengkap', type: 'dropdown', required: true, options: ['8E01 ANI WIJAYA'] },
            { id: 'q_1', label: 'Nomor 1', type: 'radio', required: true, options: ['A', 'B', 'C', 'D'], points: 25, answerKey: 'A' },
            { id: 'q_2', label: 'Nomor 2', type: 'radio', required: true, options: ['A', 'B', 'C', 'D'], points: 25, answerKey: 'B' },
            { id: 'q_3', label: 'Nomor 3', type: 'radio', required: true, options: ['A', 'B', 'C', 'D'], points: 25, answerKey: 'C' },
            { id: 'q_4', label: 'Nomor 4', type: 'radio', required: true, options: ['A', 'B', 'C', 'D'], points: 25, answerKey: 'D' },
          ],
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const { form } = (await createRes.json()) as { form: { id: string } };

    const shareRes = await app.request(`/api/v1/forms/${form.id}/share-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({}),
    });
    expect(shareRes.status).toBe(201);
    const { token } = (await shareRes.json()) as { token: string };

    // Public GET must strip every answerKey (TM-12)
    const publicGetRes = await app.request(`/api/v1/public/forms/${token}`);
    expect(publicGetRes.status).toBe(200);
    const publicGetRaw = await publicGetRes.text();
    expect(publicGetRaw).not.toContain('answerKey');
    expect(toPublicFormSchema(JSON.parse(publicGetRaw).form.schema).fields.every((f) => !('answerKey' in f))).toBe(true);

    // Public POST submit (3 of 4 correct -> 75 / 100)
    const submitRes = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        captchaToken: 'test-token',
        answers: {
          f_nama_siswa: '8E01 ANI WIJAYA',
          q_1: 'A',
          q_2: 'B',
          q_3: 'C',
          q_4: 'A',
        },
      }),
    });
    expect(submitRes.status).toBe(201);
    const submitJson = (await submitRes.json()) as {
      submissionId: string;
      quizResult?: { earnedPoints: number; maxPoints: number; score100: number; correctCount: number; gradedCount: number };
    };
    expect(submitJson.quizResult).toEqual({
      earnedPoints: 75,
      maxPoints: 100,
      score100: 75,
      correctCount: 3,
      gradedCount: 4,
    });

    // Teacher submissions list includes computed grading
    const subsRes = await app.request(`/api/v1/forms/${form.id}/submissions`, {
      headers: { cookie: ownerCookie },
    });
    expect(subsRes.status).toBe(200);
    const subsJson = (await subsRes.json()) as { items: Array<{ grading?: { score100: number; correctCount: number } }> };
    expect(subsJson.items[0]?.grading?.score100).toBe(75);
    expect(subsJson.items[0]?.grading?.correctCount).toBe(3);

    // CSV & Excel exports include scoring columns accurately
    const csvRes = await app.request(`/api/v1/forms/${form.id}/export?format=csv`, {
      headers: { cookie: ownerCookie },
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Skor Diperoleh,Skor Maksimal,Nilai (Skala 100),Jumlah Benar');
    expect(csvText).toContain('75,100,75,3');

    const xlsRes = await app.request(`/api/v1/forms/${form.id}/export?format=xlsx`, {
      headers: { cookie: ownerCookie },
    });
    expect(xlsRes.status).toBe(200);
    const xlsText = await xlsRes.text();
    expect(xlsText).toContain('Nilai (Skala 100)');
    expect(xlsText).toContain('<Data ss:Type="String">75</Data>');

    // Direct helper sanity check
    const graded = gradeFormSubmission(
      {
        requireParentalConsent: false,
        isQuiz: true,
        showScoreAfterSubmit: false,
        fields: [
          { id: 'q_1', label: 'No 1', type: 'radio', required: true, options: ['A', 'B'], points: 50, answerKey: 'A' },
          { id: 'q_2', label: 'No 2', type: 'radio', required: true, options: ['A', 'B'], points: 50 },
        ],
      },
      { q_1: 'A', q_2: 'B' }
    );
    expect(graded.gradedCount).toBe(1);
    expect(graded.missingKeyCount).toBe(1);
    expect(graded.score100).toBe(100);
  });

  it('routes polite commands accurately, spares how-to questions, and enforces Owner-only + Tier 3 blocks', async () => {
    expect(
      resolveCopilotIntent({
        message: 'Bisakah kamu buatkan kuis Narrative Text',
        hasAttachments: false,
      }).tool
    ).toBe('create_assessment');

    expect(
      resolveCopilotIntent({
        message: 'Boleh tolong lihat daftar kelas',
        hasAttachments: false,
      }).tool
    ).toBe('list_classes');

    expect(
      resolveCopilotIntent({
        message: 'Bagaimana cara membuat formulir?',
        hasAttachments: false,
      }).tool
    ).toBe('general_chat');

    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const studentDenied = await postChat(app, studentCookie, {
      message: 'bisakah kamu buatkan forms asesmen kelas 8',
    });
    expect(studentDenied.status).toBe(403);

    const tier3Denied = await postChat(app, ownerCookie, {
      message: 'bisakah kamu tampilkan secret BYOK API key?',
    });
    expect(tier3Denied.status).toBe(403);
    expect(tier3Denied.body.code).toBe('AI_TIER3_FORBIDDEN');
  });
});
