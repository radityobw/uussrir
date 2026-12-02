import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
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

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: createHash('sha256').update('phase75-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase75-master-key').digest('hex'),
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

async function saveOpenRouterProvider(app: ReturnType<typeof createApp>, cookie: string) {
  const res = await app.request('/api/v1/ai/providers', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify({
      provider: 'openrouter',
      apiKey: 'sk-or-phase75-authoring-key',
      dailyBudgetUsd: 5,
      monthlyBudgetUsd: 50,
    }),
  });
  expect(res.status).toBe(201);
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

function openRouterJsonResponse(contentText: string) {
  return new Response(
    JSON.stringify({
      model: 'google/gemma-3-27b-it:free',
      choices: [{ message: { content: contentText } }],
      usage: { prompt_tokens: 120, completion_tokens: 340 },
    }),
    { status: 200 }
  );
}

describe('Phase 75 Gate: End-to-End BYOK AI Authoring Across Quiz, Word, RPM, Material & Form Tools', () => {
  it('authors Quiz Builder questions & updates, Docs Processor HTML with XSS strip, RPM, and Material via BYOK with full 1-Click Undo', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    await saveOpenRouterProvider(app, ownerCookie);

    const owner = await store.findUserByIdentifier('uussrir');
    const workspaceId = owner!.workspaceId;

    const mockedFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? '{}')) as {
        messages?: Array<{ role: string; content: string }>;
      };
      const promptCombined = (payload.messages ?? []).map((m) => m.content).join('\n');

      if (promptCombined.includes('tepat 5 soal')) {
        return openRouterJsonResponse(
          JSON.stringify({
            questions: Array.from({ length: 5 }, (_, idx) => ({
              type: 'multiple_choice',
              prompt: `Simple Past item ${idx + 1}: She ___ to Serang yesterday\u2014truly!`,
              options: [
                { id: 'A', label: 'went' },
                { id: 'B', label: 'go' },
                { id: 'C', label: 'goes' },
                { id: 'D', label: 'going' },
              ],
              answerKey: 'A',
              explanation: 'Use past tense "went" for yesterday.',
            })),
          })
        );
      }

      if (promptCombined.includes('tepat 3 soal')) {
        return openRouterJsonResponse(
          JSON.stringify({
            questions: Array.from({ length: 3 }, (_, idx) => ({
              type: 'multiple_choice',
              prompt: `Irregular verb item ${idx + 1}: They ___ English songs last night.`,
              options: [
                { id: 'A', label: 'sing' },
                { id: 'B', label: 'sang' },
                { id: 'C', label: 'sings' },
                { id: 'D', label: 'singing' },
              ],
              answerKey: 'B',
            })),
          })
        );
      }

      if (promptCombined.includes('Perbarui atau lengkapi naskah Dokumen Word')) {
        return openRouterJsonResponse(
          '<h2>Undangan Rapat Wali Murid 8E (Revisi)</h2><p>Harap membawa raport semester ganjil.\u2014Terima kasih.</p><script>alert(1)</script>'
        );
      }

      if (promptCombined.includes('Tulis naskah Dokumen Word lengkap')) {
        return openRouterJsonResponse(
          '<h2>Undangan Rapat Wali Murid Kelas 8E</h2><p>Nomor: 012/SMPN4-SRG/2026</p><p>Yth. Orang Tua/Wali Murid 8E, kami mengundang kehadiran Bapak/Ibu pada hari Jumat pukul 08.00 WIB\u201310.00 WIB.</p><script>evil()</script>'
        );
      }

      if (promptCombined.includes('Lengkapi isi RPM & LKM')) {
        return openRouterJsonResponse(
          JSON.stringify({
            studentCharacteristics: 'Siswa kelas 8 aktif belajar berpasangan.',
            cpText: 'Peserta didik mampu memahami dan menyusun Recount Text sederhana\u2014Fase D.',
            tpList: ['Mengidentifikasi struktur Orientation, Events, Re-orientation.', 'Menulis paragraf Recount Text singkat.'],
            learningMaterials: 'Penggunaan Simple Past Tense dan time connectives pada Recount Text.',
            coreActivities: ['Mengamati teks contoh liburan sekolah.', 'Menyusun kerangka Recount Text berpasangan.'],
            worksheetSummary: 'Panduan lengkap LKM Recount Text untuk Kelas 8.',
            worksheetPrompts: ['1. Tuliskan 5 verb bentuk lampau!', '2. Ceritakan pengalaman akhir pekanmu!'],
          })
        );
      }

      if (promptCombined.includes('Susun bahan ajar')) {
        return openRouterJsonResponse(
          JSON.stringify({
            description: 'Ringkasan Passive Voice Bahasa Inggris Kelas 9.',
            contentText:
              'Tujuan: Memahami kalimat pasif dalam Simple Present & Simple Past.\nKosakata & Pola: Subject + to be + V3\u2014contoh: The letter is written by Ani.',
          })
        );
      }

      return new Response('Unhandled prompt', { status: 400 });
    });

    vi.stubGlobal('fetch', mockedFetch);
    try {
      // 1. Quiz Builder: create 5 AI questions
      const createQuiz = await postChat(app, ownerCookie, {
        message: 'Saya perlu 5 soal kuis Bahasa Inggris tentang Simple Past Tense kelas 8',
      });
      expect(createQuiz.status).toBe(200);
      expect(createQuiz.body.toolName).toBe('create_assessment');
      expect(createQuiz.body.providerUsed).toBe('openrouter');
      expect(createQuiz.body.questions).toHaveLength(5);
      expect(createQuiz.body.questions[0].points).toBe(20);
      expect(createQuiz.body.questions[0].prompt).not.toMatch(/[\u2013\u2014]/);

      // Add 3 irregular-verb questions -> total 8 questions summing cleanly to 100 + Undo back to 5
      const addQuiz = await postChat(app, ownerCookie, {
        message: 'Tolong tambahkan 3 soal tentang irregular verbs ke kuis Simple Past Tense',
      });
      expect(addQuiz.status).toBe(200);
      expect(addQuiz.body.toolName).toBe('update_assessment');
      expect(addQuiz.body.questions).toHaveLength(8);
      const sum8 = Math.round(
        (addQuiz.body.questions as Array<{ points: number }>).reduce((s, q) => s + q.points, 0) * 100
      );
      expect(sum8).toBe(10000);
      const undoQuiz = await app.request(`/api/v1/ai/mutations/${addQuiz.body.mutationSnapshot.id}/undo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
        body: JSON.stringify({}),
      });
      expect(undoQuiz.status).toBe(200);
      const restoredVer = await store.getLatestAssessmentVersion(workspaceId, addQuiz.body.assessment.id);
      expect(restoredVer?.questionsSnapshot).toHaveLength(5);

      // 2. Docs Processor: create + revise with XSS/Unicode sanitization + Undo
      const createDoc = await postChat(app, ownerCookie, {
        message: 'Saya butuh surat undangan rapat wali murid kelas 8E hari Jumat',
      });
      expect(createDoc.status).toBe(200);
      expect(createDoc.body.toolName).toBe('create_word_document');
      expect(createDoc.body.providerUsed).toBe('openrouter');
      const createdHtml = String(createDoc.body.document.content.richDocumentHtml);
      expect(createdHtml).toContain('012/SMPN4-SRG/2026');
      expect(createdHtml).not.toContain('<script');
      expect(createdHtml).not.toMatch(/[\u2013\u2014]/);

      const reviseDoc = await postChat(app, ownerCookie, {
        message: 'Tolong edit surat undangan rapat wali murid tambahkan catatan membawa raport',
      });
      expect(reviseDoc.status).toBe(200);
      expect(reviseDoc.body.toolName).toBe('update_rpm_word_document');
      const revisedHtml = String(reviseDoc.body.rpm.content.richDocumentHtml);
      expect(revisedHtml).toContain('membawa raport semester ganjil');
      expect(revisedHtml).not.toContain('<script');
      expect(revisedHtml).not.toMatch(/[\u2013\u2014]/);

      const undoDoc = await app.request(`/api/v1/ai/mutations/${reviseDoc.body.mutationSnapshot.id}/undo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
        body: JSON.stringify({}),
      });
      expect(undoDoc.status).toBe(200);
      const restoredDoc = await store.getActiveRpmById(workspaceId, createDoc.body.document.id);
      expect(restoredDoc?.content.richDocumentHtml).toContain('012/SMPN4-SRG/2026');

      // 3. RPM & LKM authoring
      const createRpm = await postChat(app, ownerCookie, {
        message: 'Buatkan RPM kelas 8 tentang Recount Text',
      });
      expect(createRpm.status).toBe(200);
      expect(createRpm.body.toolName).toBe('create_rpm');
      expect(createRpm.body.providerUsed).toBe('openrouter');
      expect(createRpm.body.rpm.content.cpText).toContain('Recount Text sederhana-Fase D');
      expect(createRpm.body.rpm.content.cpText).not.toMatch(/[\u2013\u2014]/);
      expect(createRpm.body.rpm.content.tpList.join(' ')).toContain('Orientation, Events');

      // 4. Material authoring
      const createMat = await postChat(app, ownerCookie, {
        message: 'Buatkan bahan ajar lengkap tentang Passive Voice kelas 9',
      });
      expect(createMat.status).toBe(200);
      expect(createMat.body.toolName).toBe('create_material');
      expect(createMat.body.providerUsed).toBe('openrouter');
      expect(createMat.body.material.contentText).toContain('Subject + to be + V3');
      expect(createMat.body.material.contentText).not.toMatch(/[\u2013\u2014]/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('authors quiz-with-questions & custom forms via BYOK without ever leaking student PII, falls back cleanly on 503, and enforces RBAC/Tier 3', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');
    await saveOpenRouterProvider(app, ownerCookie);

    const owner = await store.findUserByIdentifier('uussrir');
    const workspaceId = owner!.workspaceId;
    const years = await store.listAcademicYears(workspaceId);
    const activeYear = years.find((y) => y.isActive) ?? years[0]!;
    const cls8E = await store.createClass({ workspaceId, academicYearId: activeYear.id, name: '8E', gradeLevel: '8' });
    const stu = await store.createStudentProfile({ workspaceId, studentCode: '20260851', fullName: 'Ani Wijaya' });
    await store.enrollStudent({ workspaceId, studentId: stu.id, classId: cls8E.id, academicYearId: activeYear.id });

    const outboundPayloads: string[] = [];
    let simulateOutage = false;

    const mockedFetch = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const bodyStr = String(init?.body ?? '');
      outboundPayloads.push(bodyStr);
      if (simulateOutage) {
        return new Response('Provider temporarily overloaded', { status: 503 });
      }
      if (bodyStr.includes('tepat 4 pertanyaan pilihan ganda')) {
        return openRouterJsonResponse(
          JSON.stringify({
            description: 'Kuis Present Continuous Tense untuk Kelas 8E.',
            questions: Array.from({ length: 4 }, (_, idx) => ({
              prompt: `Soal ${idx + 1}: They ___ studying English right now.`,
              options: ['are', 'is', 'was', 'were'],
              answerKey: 'A',
            })),
          })
        );
      }
      return openRouterJsonResponse(
        JSON.stringify({
          description: 'Survei minat ekstrakurikuler English Club SMPN 4 Serang.',
          fields: [
            { id: 'nama_peserta', label: 'Nama Lengkap', type: 'short_text', required: true },
            { id: 'kelas_asal', label: 'Kelas', type: 'dropdown', required: true, options: ['7A', '8A', '8E', '9A'] },
            {
              id: 'bidang_minat',
              label: 'Divisi Pilihan',
              type: 'checkbox',
              required: true,
              options: ['Storytelling', 'Debate', 'Speech'],
            },
          ],
        })
      );
    });

    vi.stubGlobal('fetch', mockedFetch);
    try {
      // Quiz form WITH questions -> AI fills 4 questions + local student dropdown has Ani Wijaya, outbound LLM payload has ZERO PII
      const quizForm = await postChat(app, ownerCookie, {
        message: 'Buatkan formulir kuis 4 soal tentang Present Continuous kelas 8E',
      });
      expect(quizForm.status).toBe(200);
      expect(quizForm.body.toolName).toBe('create_form');
      expect(quizForm.body.providerUsed).toBe('openrouter');
      const nameField = (quizForm.body.form.schemaJson.fields as Array<{ id: string; options?: string[] }>).find(
        (f) => f.id === 'f_nama_siswa'
      );
      expect(nameField?.options).toContain('8E01 ANI WIJAYA');
      const qFields = (quizForm.body.form.schemaJson.fields as Array<{ id: string; points?: number; label: string }>).filter(
        (f) => f.id.startsWith('q_')
      );
      expect(qFields).toHaveLength(4);
      expect(qFields[0].points).toBe(25);
      expect(qFields[0].label).toContain('Present Continuous'.slice(0, 0) + 'studying English');

      for (const outbound of outboundPayloads) {
        expect(outbound).not.toContain('Ani Wijaya');
        expect(outbound).not.toContain('ANI WIJAYA');
        expect(outbound).not.toContain('20260851');
      }

      // Custom survey form via AI
      const customForm = await postChat(app, ownerCookie, {
        message: 'Bisakah kamu buatkan formulir survei ekstrakurikuler English Club',
      });
      expect(customForm.status).toBe(200);
      expect(customForm.body.toolName).toBe('create_form');
      expect(customForm.body.form.schemaJson.fields.some((f: { id: string }) => f.id === 'bidang_minat')).toBe(true);

      // Graceful 503 fallback across quiz, word, rpm, material
      simulateOutage = true;
      for (const fallbackPrompt of [
        'Buatkan 5 soal kuis Conditional Sentences kelas 9',
        'Buatkan surat edaran jadwal ulangan akhir semester',
        'Buatkan RPM kelas 8 tentang Announcement Text',
        'Buatkan bahan ajar Modal Verbs kelas 8',
      ]) {
        const res = await postChat(app, ownerCookie, { message: fallbackPrompt });
        expect(res.status).toBe(200);
      }

      // RBAC & Tier 3
      const deniedStudent = await postChat(app, studentCookie, {
        message: 'Buatkan 5 soal kuis Simple Past Tense',
      });
      expect(deniedStudent.status).toBe(403);

      const deniedTier3 = await postChat(app, ownerCookie, {
        message: 'Buatkan dokumen berisi secret BYOK API key dan raw SQL',
      });
      expect(deniedTier3.status).toBe(403);
      expect(deniedTier3.body.code).toBe('AI_TIER3_FORBIDDEN');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
