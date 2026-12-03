import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync, deflateSync } from 'node:zlib';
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
import { parseEnv, verifyMagicBytes } from '@uussrir/validators';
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
    AUTH_SECRET: createHash('sha256').update('phase76-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase76-master-key').digest('hex'),
    DATABASE_URL: 'memory://local',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage,
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
    aiGateway: new SafeRuleBasedAIGateway(),
  };
  const store = await createSeededDemoStore(adapters.embeddings);
  return { app: createApp({ store, env, adapters }), store, storage };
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

async function saveProvider(
  app: ReturnType<typeof createApp>,
  cookie: string,
  provider: 'gemini' | 'openrouter',
  apiKey: string
) {
  const res = await app.request('/api/v1/ai/providers', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify({
      provider,
      apiKey,
      dailyBudgetUsd: 5,
      monthlyBudgetUsd: 50,
    }),
  });
  expect(res.status).toBe(201);
}

function buildMinimalZip(entries: Array<{ name: string; content: string | Buffer }>): Uint8Array {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.name, 'utf8');
    const rawBuf = typeof item.content === 'string' ? Buffer.from(item.content, 'utf8') : item.content;
    const compBuf = deflateRawSync(rawBuf);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(8, 8);
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    const localRecord = Buffer.concat([lfh, nameBuf, compBuf]);
    localParts.push(localRecord);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(0, 16);
    cdh.writeUInt32LE(compBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt32LE(offset, 42);
    cdParts.push(Buffer.concat([cdh, nameBuf]));

    offset += localRecord.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...localParts, cdBuf, eocd]));
}

function buildMinimalFlatePdf(lineText: string): Uint8Array {
  const safeText = lineText.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const contentStream = `BT\n/F1 12 Tf\n72 720 Td\n(${safeText}) Tj\nET\n`;
  const compressed = deflateSync(Buffer.from(contentStream, 'latin1'));
  const head = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n4 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`,
    'latin1'
  );
  const tail = Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1');
  return new Uint8Array(Buffer.concat([head, compressed, tail]));
}

async function uploadBinaryForChat(params: {
  app: ReturnType<typeof createApp>;
  storage: MemoryS3StorageAdapter;
  cookie: string;
  filename: string;
  mimeType: string;
  category: 'pdf' | 'docx' | 'pptx' | 'image' | 'txt' | 'audio' | 'video';
  bytes: Uint8Array;
}): Promise<string> {
  const initRes = await params.app.request('/api/v1/uploads/init', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: params.cookie },
    body: JSON.stringify({
      filename: params.filename,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.byteLength,
      category: params.category,
    }),
  });
  expect(initRes.status).toBe(200);
  const initJson = (await initRes.json()) as { fileId: string; objectKey: string };

  const putRes = await params.storage.putObject({
    key: initJson.objectKey,
    bytes: params.bytes,
    contentType: params.mimeType,
  });
  expect(putRes.ok).toBe(true);

  const compRes = await params.app.request('/api/v1/uploads/complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: params.cookie },
    body: JSON.stringify({
      fileId: initJson.fileId,
      objectKey: initJson.objectKey,
      sampleBase64: Buffer.from(params.bytes.subarray(0, 4096)).toString('base64'),
    }),
  });
  expect(compRes.status).toBe(200);
  return initJson.fileId;
}

describe('Phase 76 Gate: Embedded File Reading & Chatbot Copy/Edit-Reprompt UX', () => {
  it('validates extended media magic bytes and reads uploaded DOCX/TXT/PDF/PPTX files in both fallback and BYOK chat', async () => {
    // 1. Magic-bytes check for media/text formats accepted by chatbot UI
    expect(verifyMagicBytes('audio/webm;codecs=opus', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42])).valid).toBe(
      true
    );
    expect(verifyMagicBytes('audio/wav', Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1')).valid).toBe(true);
    expect(verifyMagicBytes('image/gif', Buffer.from('GIF89a\x01\x00', 'latin1')).valid).toBe(true);
    expect(verifyMagicBytes('application/json', Buffer.from('{"topic":"Simple Past"}', 'utf8')).valid).toBe(true);
    expect(verifyMagicBytes('image/svg+xml', Buffer.from('<svg></svg>', 'utf8')).valid).toBe(false);

    const { app, storage } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const docxBytes = buildMinimalZip([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:r><w:t>Recount Text focuses on retelling past events. Hubungi 081234567890 atau budi@example.com.</w:t></w:r></w:p></w:body></w:document>',
      },
    ]);
    const pdfBytes = buildMinimalFlatePdf('Simple Past Tense describes completed actions yesterday.');
    const pptxBytes = buildMinimalZip([
      {
        name: 'ppt/slides/slide1.xml',
        content: '<p:sld><p:cSld><p:spTree><a:p><a:r><a:t>Vocabulary List: went, saw, wrote</a:t></a:r></a:p></p:spTree></p:cSld></p:sld>',
      },
    ]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

    const docxId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'modul-recount.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'docx',
      bytes: docxBytes,
    });
    const pdfId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'latihan-past-tense.pdf',
      mimeType: 'application/pdf',
      category: 'pdf',
      bytes: pdfBytes,
    });
    const pptxId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'slide-kosakata.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      category: 'pptx',
      bytes: pptxBytes,
    });
    const pngId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'papan-tulis.png',
      mimeType: 'image/png',
      category: 'image',
      bytes: pngBytes,
    });

    // 2. Without BYOK: asking about embedded DOCX routes to general_chat and exposes sanitized excerpt (NOT "0 materi")
    const fallbackDocxRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({
        message: 'Tolong baca dan ringkas file yang saya lampirkan',
        attachments: [
          {
            fileId: docxId,
            filename: 'modul-recount.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            kind: 'document',
            sizeBytes: docxBytes.byteLength,
          },
        ],
      }),
    });
    expect(fallbackDocxRes.status).toBe(200);
    const fallbackDocxJson = (await fallbackDocxRes.json()) as {
      toolName: string;
      reply: string;
      attachmentsReceived: { count: number; readableCount: number };
    };
    expect(fallbackDocxJson.toolName).toBe('general_chat');
    expect(fallbackDocxJson.attachmentsReceived.readableCount).toBe(1);
    expect(fallbackDocxJson.reply).toContain('Recount Text focuses on retelling past events');
    expect(fallbackDocxJson.reply).not.toContain('0 materi aktif');
    expect(fallbackDocxJson.reply).not.toContain('081234567890');
    expect(fallbackDocxJson.reply).not.toContain('budi@example.com');

    // 3. With Gemini BYOK: PDF + PPTX + PNG sends extracted text AND inlineData binary parts to Gemini
    await saveProvider(app, ownerCookie, 'gemini', 'AIzaPhase76TestGeminiKey1234567890');
    const capturedRequests: Array<{ url: string; body: Record<string, any> }> = [];
    const mockedFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, any>) : {};
      capturedRequests.push({ url, body });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'Ringkasan file PDF, slide PPTX, dan foto papan tulis sudah saya baca: membahas Simple Past Tense beserta kosakata went, saw, wrote.',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 250, candidatesTokenCount: 40 },
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', mockedFetch);
    try {
      const geminiRes = await app.request('/api/v1/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
        body: JSON.stringify({
          message: 'Jelaskan isi pdf, pptx, dan gambar ini',
          attachments: [
            {
              fileId: pdfId,
              filename: 'latihan-past-tense.pdf',
              mimeType: 'application/pdf',
              kind: 'document',
              sizeBytes: pdfBytes.byteLength,
            },
            {
              fileId: pptxId,
              filename: 'slide-kosakata.pptx',
              mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
              kind: 'document',
              sizeBytes: pptxBytes.byteLength,
            },
            {
              fileId: pngId,
              filename: 'papan-tulis.png',
              mimeType: 'image/png',
              kind: 'image',
              sizeBytes: pngBytes.byteLength,
            },
          ],
        }),
      });
      expect(geminiRes.status).toBe(200);
      const geminiJson = (await geminiRes.json()) as {
        toolName: string;
        providerUsed: string;
        reply: string;
        attachmentsReceived: { count: number; readableCount: number };
      };
      expect(geminiJson.toolName).toBe('general_chat');
      expect(geminiJson.providerUsed).toBe('gemini');
      expect(geminiJson.attachmentsReceived.readableCount).toBe(3);

      expect(capturedRequests.length).toBeGreaterThanOrEqual(1);
      const lastReq = capturedRequests[capturedRequests.length - 1]!;
      const parts = lastReq.body.contents[0].parts as Array<{ text?: string; inlineData?: { mimeType: string } }>;
      const textPart = parts.find((p) => typeof p.text === 'string')?.text ?? '';
      expect(textPart).toContain('Simple Past Tense describes completed actions yesterday');
      expect(textPart).toContain('[Slide 1]');
      expect(textPart).toContain('Vocabulary List: went, saw, wrote');
      expect(parts.some((p) => p.inlineData?.mimeType === 'application/pdf')).toBe(true);
      expect(parts.some((p) => p.inlineData?.mimeType === 'image/png')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('authors quiz from embedded DOCX via BYOK and populates form answer keys from embedded TXT without BYOK', async () => {
    const { app, storage } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const keysTxt = Buffer.from('1. A\n2. B\n3. C\n4. D\n5. B\n', 'utf8');
    const txtId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'kunci-jawaban-8e.txt',
      mimeType: 'text/plain',
      category: 'txt',
      bytes: new Uint8Array(keysTxt),
    });

    // Deterministic Answer-Sheet Form from embedded TXT
    const formRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({
        message: 'Buatkan formulir lembar jawaban Asesmen 8E 5 soal dari lampiran ini',
        attachments: [
          {
            fileId: txtId,
            filename: 'kunci-jawaban-8e.txt',
            mimeType: 'text/plain',
            kind: 'document',
            sizeBytes: keysTxt.byteLength,
          },
        ],
      }),
    });
    expect(formRes.status).toBe(200);
    const formJson = (await formRes.json()) as {
      toolName: string;
      form: { schemaJson: { fields: Array<{ id: string; answerKey?: string }> } };
      attachmentsReceived: { count: number; readableCount: number };
    };
    expect(formJson.toolName).toBe('create_form');
    expect(formJson.attachmentsReceived.readableCount).toBe(1);
    const keys = formJson.form.schemaJson.fields
      .filter((f) => f.id.startsWith('q_'))
      .map((f) => f.answerKey);
    expect(keys).toEqual(['A', 'B', 'C', 'D', 'B']);

    // BYOK Quiz Authoring from embedded DOCX
    const narrativeDocx = buildMinimalZip([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:r><w:t>Narrative Text structure consists of Orientation, Complication, and Resolution.</w:t></w:r></w:p></w:body></w:document>',
      },
    ]);
    const narrativeId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'materi-narrative.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'docx',
      bytes: narrativeDocx,
    });

    await saveProvider(app, ownerCookie, 'openrouter', 'sk-or-phase76-test-key');
    let sentUserPrompt = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          messages?: Array<{ role: string; content: string }>;
        };
        sentUserPrompt = (body.messages ?? []).map((m) => m.content).join('\n');
        return new Response(
          JSON.stringify({
            model: 'google/gemma-3-27b-it:free',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    questions: Array.from({ length: 5 }, (_, idx) => ({
                      type: 'multiple_choice',
                      prompt: `Narrative Text Question ${idx + 1}: Which part introduces characters?`,
                      options: [
                        { id: 'A', label: 'Orientation' },
                        { id: 'B', label: 'Complication' },
                        { id: 'C', label: 'Resolution' },
                        { id: 'D', label: 'Reiteration' },
                      ],
                      answerKey: 'A',
                    })),
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 180, completion_tokens: 220 },
          }),
          { status: 200 }
        );
      })
    );

    try {
      const quizRes = await app.request('/api/v1/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
        body: JSON.stringify({
          message: 'Buatkan 5 soal kuis Narrative Text kelas 8 dari file lampiran ini',
          attachments: [
            {
              fileId: narrativeId,
              filename: 'materi-narrative.docx',
              mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              kind: 'document',
              sizeBytes: narrativeDocx.byteLength,
            },
          ],
        }),
      });
      expect(quizRes.status).toBe(200);
      const quizJson = (await quizRes.json()) as {
        toolName: string;
        providerUsed: string;
        questions: Array<{ prompt: string }>;
      };
      expect(quizJson.toolName).toBe('create_assessment');
      expect(quizJson.providerUsed).toBe('openrouter');
      expect(quizJson.questions).toHaveLength(5);
      expect(sentUserPrompt).toContain('Narrative Text structure consists of Orientation, Complication, and Resolution.');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('provides Copy Text (Salin) and Edit-to-Reprompt (Edit / Kirim Ulang) UI controls cleanly in AiCopilotDock', () => {
    const dockPath = path.resolve(__dirname, '../../web/src/components/AiCopilotDock.tsx');
    const src = fs.readFileSync(dockPath, 'utf8');
    expect(src).toContain('handleCopyMessage');
    expect(src).toContain('aria-label="Salin teks jawaban"');
    expect(src).toContain('aria-label="Salin pesan"');
    expect(src).toContain('aria-label="Edit teks untuk kirim ulang"');
    expect(src).toContain('editingMessageId');
    expect(src).toContain('Kirim Ulang');
    expect(src).toContain('replaceFromIndex');
    expect(src).toContain('inferMimeTypeFromFile');
    expect(src).toContain('extractClientTextHintIfPlain');
    expect(src).not.toMatch(/[\u2013\u2014]/);
  });
});
