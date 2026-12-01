import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  ByokHttpOCRAdapter,
  ByokHttpSTTAdapter,
  clearCachedGeminiModels,
  createWorkerAdapters,
} from '@uussrir/adapters/worker';
import { applyOcrPiiHeaderMask, parseEnv } from '@uussrir/validators';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function makeEnv() {
  return parseEnv({
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://app.uussrir.my.id/api/v1/local-storage',
    AUTH_SECRET: createHash('sha256').update('phase68-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase68-master-key').digest('hex'),
    STORE_DRIVER: 'memory',
    STORAGE_DRIVER: 'memory',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  origin: string,
  identifier: string,
  password: string
): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  const cookie = res.headers.get('set-cookie') ?? '';
  return cookie.split(';')[0];
}

function makeFakeJpeg(): Uint8Array {
  const buf = new Uint8Array(64);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  for (let i = 4; i < 64; i++) buf[i] = (i * 13) & 0xff;
  return buf;
}

describe('Phase 68: Real Vision OCR & Audio STT via Encrypted BYOK with UU PDP Gates', () => {
  it('calls Gemini/OpenAI/Anthropic Vision APIs in ByokHttpOCRAdapter and falls back safely on upstream 500', async () => {
    const sampleImage = makeFakeJpeg();

    const geminiFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      const parsedBody = JSON.parse(String(init?.body)) as {
        contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
      };
      expect(parsedBody.contents[0].parts[1].inlineData?.mimeType).toBe('image/jpeg');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      text: '1. Masjid Agung Banten has a historical minaret.',
                      confidenceScore: 0.93,
                      lowConfidenceSpans: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    });

    const geminiOcr = new ByokHttpOCRAdapter({
      provider: 'gemini',
      apiKey: 'AIzaTestKey123456',
      fetchImpl: geminiFetch as unknown as typeof fetch,
    });
    const geminiOut = await geminiOcr.extractHandwriting({
      maskedBytes: sampleImage,
      mimeType: 'image/jpeg',
    });
    expect(geminiOut.text).toContain('Masjid Agung Banten');
    expect(geminiOut.confidenceScore).toBe(0.93);

    const openaiFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: unknown }> };
      expect(Array.isArray(body.messages[1].content)).toBe(true);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"text":"My school has [unclear: library] rooms.","confidenceScore":0.71,"lowConfidenceSpans":["[unclear: library]"]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    });
    const openaiOcr = new ByokHttpOCRAdapter({
      provider: 'openai',
      apiKey: 'sk-test-openai-key',
      fetchImpl: openaiFetch as unknown as typeof fetch,
    });
    const openaiOut = await openaiOcr.extractHandwriting({
      maskedBytes: sampleImage,
      mimeType: 'image/jpeg',
    });
    expect(openaiOut.lowConfidenceSpans).toContain('[unclear: library]');

    const anthropicFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: '{"text":"Good morning everyone.","confidenceScore":0.95,"lowConfidenceSpans":[]}' }],
        }),
        { status: 200 }
      );
    });
    const anthropicOcr = new ByokHttpOCRAdapter({
      provider: 'anthropic',
      apiKey: 'sk-ant-test-key',
      fetchImpl: anthropicFetch as unknown as typeof fetch,
    });
    const antOut = await anthropicOcr.extractHandwriting({
      maskedBytes: sampleImage,
      mimeType: 'image/jpeg',
    });
    expect(antOut.text).toBe('Good morning everyone.');

    const failingOcr = new ByokHttpOCRAdapter({
      provider: 'gemini',
      apiKey: 'AIzaTestKey123456',
      fetchImpl: (async () => new Response('upstream error', { status: 500 })) as unknown as typeof fetch,
    });
    const fallbackOut = await failingOcr.extractHandwriting({
      maskedBytes: sampleImage,
      mimeType: 'image/jpeg',
      hintText: 'Fallback readable sentence.',
    });
    expect(fallbackOut.text).toBe('Fallback readable sentence.');
    expect(fallbackOut.confidenceScore).toBe(0.89);

    clearCachedGeminiModels();
    try {
      const discoveryOcr = new ByokHttpOCRAdapter({
        provider: 'gemini',
        apiKey: 'AIzaOcrDiscovery9999',
        fetchImpl: (async (input: string | URL | Request) => {
          const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
          if (url.endsWith('/v1beta/models')) {
            return new Response(
              JSON.stringify({
                models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }],
              }),
              { status: 200 }
            );
          }
          if (url.includes('/gemini-3.8-flash:generateContent')) {
            return new Response(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [
                        { text: 'ocr thought', thought: true },
                        {
                          text: JSON.stringify({
                            text: 'Banten Lama is located in Serang.',
                            confidenceScore: 0.96,
                            lowConfidenceSpans: [],
                          }),
                        },
                      ],
                    },
                  },
                ],
              }),
              { status: 200 }
            );
          }
          return new Response('Not found', { status: 404 });
        }) as unknown as typeof fetch,
      });
      const recoveredOcr = await discoveryOcr.extractHandwriting({
        maskedBytes: sampleImage,
        mimeType: 'image/jpeg',
      });
      expect(recoveredOcr.text).toBe('Banten Lama is located in Serang.');
      expect(recoveredOcr.confidenceScore).toBe(0.96);
    } finally {
      clearCachedGeminiModels();
    }
  });

  it('calls OpenAI Whisper FormData and Gemini Audio in ByokHttpSTTAdapter and falls back on unsupported providers', async () => {
    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x10]);

    const whisperFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toContain('/audio/transcriptions');
      expect(init?.body).toBeInstanceOf(FormData);
      return new Response(
        JSON.stringify({
          text: 'Hello, my name is student speaker and I live in Serang City.',
          segments: [{ start: 0, end: 4.5, text: 'Hello, my name is student speaker and I live in Serang City.' }],
        }),
        { status: 200 }
      );
    });
    const whisperStt = new ByokHttpSTTAdapter({
      provider: 'openai',
      apiKey: 'sk-whisper-test',
      fetchImpl: whisperFetch as unknown as typeof fetch,
    });
    const whisperOut = await whisperStt.transcribeAudio({
      audioBytes,
      mimeType: 'audio/mpeg',
      language: 'en',
    });
    expect(whisperOut.transcript).toContain('Serang City');
    expect(whisperOut.segments[0].endSec).toBe(4.5);

    const antStt = new ByokHttpSTTAdapter({
      provider: 'anthropic',
      apiKey: 'sk-ant-key',
    });
    const antSttOut = await antStt.transcribeAudio({
      audioBytes,
      mimeType: 'audio/mpeg',
      language: 'id',
      hintText: 'Selamat pagi ibu guru bahasa Inggris',
    });
    expect(antSttOut.transcript).toBe('Selamat pagi ibu guru bahasa Inggris');
  });

  it('preserves visually masked image bytes on server while scrubbing PII and enforcing voice_assessment consent before STT', async () => {
    const sampleJpeg = makeFakeJpeg();
    const preservedMask = applyOcrPiiHeaderMask({
      rawBytes: sampleJpeg,
      rawText: 'Nama: Siti Aminah\nNIS: 20260801\n1. Descriptive Text describes Old Banten.',
      cropBox: { topPct: 0, heightPct: 18 },
      privacyMaskEnabled: true,
      headerVisuallyMasked: true,
      headerPiiValues: { studentName: 'Siti Aminah', studentCode: '20260801' },
    });
    expect(preservedMask.piiMasked).toBe(true);
    expect(preservedMask.maskedByteRange).toEqual([0, 0]);
    expect(Array.from(preservedMask.maskedBytes)).toEqual(Array.from(sampleJpeg));
    expect(preservedMask.sanitizedText).not.toContain('Siti Aminah');
    expect(preservedMask.sanitizedText).not.toContain('20260801');

    const env = makeEnv();
    const adapters = createWorkerAdapters(env);
    const store = await createSeededDemoStore(adapters.embeddings, { scryptCost: 1024 });
    const app = createApp({ env, adapters, store });
    const ownerCookie = await loginAs(app, env.APP_BASE_URL, 'uussrir', 'GuruUus!2026');

    const saveKeyRes = await app.request('/api/v1/ai/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        provider: 'openai',
        apiKey: 'sk-phase68-test-key-123456',
        dailyBudgetUsd: 5,
        monthlyBudgetUsd: 50,
      }),
    });
    expect(saveKeyRes.status).toBe(201);

    const owner = await store.findUserByIdentifier('uussrir');
    const jpegFile = await store.createPendingFile({
      workspaceId: owner!.workspaceId,
      storageKey: 'uploads/phase68-sheet.jpg',
      bucket: env.S3_BUCKET,
      originalName: 'sheet-page1.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: sampleJpeg.length,
    });
    await store.markFileReady(jpegFile.id, {
      sha256Hash: createHash('sha256').update(sampleJpeg).digest('hex'),
      sizeBytes: sampleJpeg.length,
      exifStripped: true,
    });
    await adapters.storage.putObject!({
      key: jpegFile.storageKey,
      bytes: sampleJpeg,
      contentType: 'image/jpeg',
    });

    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x01, 0x02, 0x03, 0x04]);
    const audioFile = await store.createPendingFile({
      workspaceId: owner!.workspaceId,
      storageKey: 'uploads/phase68-speaking.mp3',
      bucket: env.S3_BUCKET,
      originalName: 'speaking-test.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: audioBytes.length,
    });
    await store.markFileReady(audioFile.id, {
      sha256Hash: createHash('sha256').update(audioBytes).digest('hex'),
      sizeBytes: audioBytes.length,
      exifStripped: false,
    });
    await adapters.storage.putObject!({
      key: audioFile.storageKey,
      bytes: audioBytes,
      contentType: 'audio/mpeg',
    });

    const student = await store.createStudentProfile({
      workspaceId: owner!.workspaceId,
      studentCode: '20260991',
      fullName: 'Budi Santoso',
      guardianName: 'Pak Santoso',
      isMinor: true,
    });

    const mockedFetch = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes('/chat/completions')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    text: 'Nama: Siti Aminah\nOld Banten Mosque stands in Serang.',
                    confidenceScore: 0.94,
                    lowConfidenceSpans: [],
                  }),
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (target.includes('/audio/transcriptions')) {
        return new Response(
          JSON.stringify({
            text: 'My favorite historical building in Banten is Old Mosque.',
            segments: [{ start: 0, end: 3.2, text: 'My favorite historical building in Banten is Old Mosque.' }],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', mockedFetch);
    try {
      const ocrRes = await app.request('/api/v1/grading/ocr/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
        body: JSON.stringify({
          artifactFileId: jpegFile.id,
          privacyMaskEnabled: true,
          headerVisuallyMasked: true,
          headerPiiValues: { studentName: 'Siti Aminah' },
        }),
      });
      expect(ocrRes.status).toBe(201);
      const ocrJson = (await ocrRes.json()) as {
        engineMode: string;
        job: { extractedText: string; piiMasked: boolean };
      };
      expect(ocrJson.engineMode).toBe('personal_ai');
      expect(ocrJson.job.piiMasked).toBe(true);
      expect(ocrJson.job.extractedText).not.toContain('Siti Aminah');
      expect(ocrJson.job.extractedText).toContain('Old Banten Mosque');

      // Voice STT blocked BEFORE fetching external API if consent is missing
      const blockedSttRes = await app.request('/api/v1/grading/stt/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
        body: JSON.stringify({
          artifactFileId: audioFile.id,
          studentId: student.id,
          language: 'en',
        }),
      });
      expect(blockedSttRes.status).toBe(403);
      const blockedJson = (await blockedSttRes.json()) as { code: string };
      expect(blockedJson.code).toBe('VOICE_CONSENT_REQUIRED');
      expect(mockedFetch).toHaveBeenCalledTimes(1);

      await store.grantConsent({
        workspaceId: owner!.workspaceId,
        studentId: student.id,
        consentType: 'voice_assessment',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Pak Santoso',
        guardianRelation: 'Ayah',
      });

      const okSttRes = await app.request('/api/v1/grading/stt/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
        body: JSON.stringify({
          artifactFileId: audioFile.id,
          studentId: student.id,
          language: 'en',
        }),
      });
      expect(okSttRes.status).toBe(201);
      const sttJson = (await okSttRes.json()) as {
        engineMode: string;
        job: { extractedText: string };
      };
      expect(sttJson.engineMode).toBe('personal_ai');
      expect(sttJson.job.extractedText).toContain('Old Mosque');
    } finally {
      vi.unstubAllGlobals();
    }

    const gradebookSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'GradebookView.tsx'),
      'utf8'
    );
    expect(gradebookSrc).toContain('maskImageHeaderForPrivacy');
    expect(gradebookSrc).toContain('IDENTITAS SISWA DISAMARKAN');
    expect(gradebookSrc).toContain('headerVisuallyMasked');
  });
});
