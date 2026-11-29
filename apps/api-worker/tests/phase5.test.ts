import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  LocalDeterministicOCRAdapter,
  LocalDeterministicSTTAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  SafeRuleBasedAIGateway,
  type AdapterRegistry,
} from '@uussrir/adapters';
import { computeSebRequestHash, hashPassword, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const ORIGIN = 'https://app.uussrir.my.id';
const SEB_CONFIG_HASH = 'a'.repeat(64);

async function buildPhase5Harness() {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: 'test-master-key-32-chars-minimum-len',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
  });

  const ownerHash = await hashPassword('OwnerPass!2026');
  const studentHash = await hashPassword('StudentPass!2026');

  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
    aiGateway: new SafeRuleBasedAIGateway(),
    ocr: new LocalDeterministicOCRAdapter(),
    stt: new LocalDeterministicSTTAdapter(),
  };

  const store = createInMemoryWorkspaceStore([
    {
      id: '00000000-0000-4000-8000-000000000001',
      workspaceId: WS_ID,
      role: 'owner',
      username: 'uussrir',
      email: 'uus@uussrir.my.id',
      displayName: 'Uus Sri Rahayuningsih, S.Pd.',
      passwordHash: ownerHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
    },
  ]);

  const studentProfile = await store.createStudentProfile({
    workspaceId: WS_ID,
    studentCode: '20260901',
    fullName: 'Siti Aminah',
    email: null,
    guardianName: 'Aminah Wali',
    guardianContact: '081234567899',
    isMinor: true,
  });
  await store.grantConsent({
    workspaceId: WS_ID,
    studentId: studentProfile.id,
    consentType: 'account_activation',
    policyVersion: 'v1.0-uupdp',
    guardianName: 'Aminah Wali',
    guardianRelation: 'Ibu Kandung',
  });
  await store.activateStudentUserAccount({
    workspaceId: WS_ID,
    studentId: studentProfile.id,
    passwordHash: studentHash,
  });

  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return res.headers.get('set-cookie')?.split(';')[0] ?? '';
  }

  return { app, adapters, store, studentProfile, loginAs };
}

describe('Phase 5 Gate (v1.1): SEB Hash Verification, 14 Advanced Types, Audio Replay Cap, OCR Masking & 180-Day Retention', () => {
  it('verifies Safe Exam Browser cryptographic SHA-256 request hashes on formal exams', async () => {
    const { app, loginAs } = await buildPhase5Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');
    const studentCookie = await loginAs('20260901', 'StudentPass!2026');

    const createAss = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Ujian Akhir SEB Terverifikasi',
        category: 'formal_exam',
        mode: 'strict',
        durationMinutes: 60,
        requireSeb: true,
        sebConfigKeyHash: SEB_CONFIG_HASH,
        questions: [
          {
            id: 'q1',
            type: 'sentence_construction',
            prompt: 'Arrange words: school / goes / every / she / day / to',
            points: 100,
            answerKey: ['she', 'goes', 'to', 'school', 'every', 'day'],
          },
        ],
      }),
    });
    expect(createAss.status).toBe(201);
    const { assessment } = (await createAss.json()) as { assessment: { id: string } };
    await app.request(`/api/v1/assessments/${assessment.id}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const startPath = `/api/v1/assessments/${assessment.id}/attempts`;
    const missingSeb = await app.request(startPath, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(missingSeb.status).toBe(403);
    expect((await missingSeb.json() as { code: string }).code).toBe('SEB_VERIFICATION_FAILED');

    const validUrl = `http://localhost${startPath}`;
    const validSebStart = await app.request(validUrl, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: studentCookie,
        'Content-Type': 'application/json',
        'X-SafeExamBrowser-ConfigKeyHash': SEB_CONFIG_HASH,
        'X-SafeExamBrowser-RequestHash': computeSebRequestHash(validUrl, SEB_CONFIG_HASH),
      },
      body: JSON.stringify({}),
    });
    expect(validSebStart.status).toBe(201);
    const { attempt } = (await validSebStart.json()) as { attempt: { id: string } };

    // Saving answers without SEB header rejected
    const savePath = `/api/v1/attempts/${attempt.id}/answers`;
    const unverifiedSave = await app.request(savePath, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: [{ questionId: 'q1', payload: ['she', 'goes', 'to', 'school', 'every', 'day'] }] }),
    });
    expect(unverifiedSave.status).toBe(403);

    const saveUrl = `http://localhost${savePath}`;
    const verifiedSave = await app.request(saveUrl, {
      method: 'PATCH',
      headers: {
        Origin: ORIGIN,
        Cookie: studentCookie,
        'Content-Type': 'application/json',
        'X-SafeExamBrowser-ConfigKeyHash': SEB_CONFIG_HASH,
        'X-SafeExamBrowser-RequestHash': computeSebRequestHash(saveUrl, SEB_CONFIG_HASH),
      },
      body: JSON.stringify({ answers: [{ questionId: 'q1', payload: ['she', 'goes', 'to', 'school', 'every', 'day'] }] }),
    });
    expect(verifiedSave.status).toBe(200);
  });

  it('auto-grades v1.1 advanced question types and enforces Listening maxAudioReplays cap', async () => {
    const { app, adapters, store, loginAs } = await buildPhase5Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');
    const studentCookie = await loginAs('20260901', 'StudentPass!2026');

    const audioKey = `${WS_ID}/uploads/listening-clip.mp3`;
    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10]);
    const storageMem = adapters.storage as MemoryS3StorageAdapter;
    storageMem.putObjectBytes(audioKey, audioBytes, 'audio/mpeg');
    const audioFile = await store.createPendingFile({
      workspaceId: WS_ID,
      storageKey: audioKey,
      bucket: 'uussrir-files',
      originalName: 'listening-clip.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: audioBytes.length,
    });
    await store.markFileReady(audioFile.id, { sha256Hash: 'b'.repeat(64), sizeBytes: audioBytes.length, exifStripped: true });

    const createAss = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Evaluasi Multimodal 14 Tipe Soal v1.1',
        category: 'standard_quiz',
        mode: 'standard',
        durationMinutes: 40,
        questions: [
          {
            id: 'q-sentence',
            type: 'sentence_construction',
            prompt: 'Arrange into a polite request',
            points: 25,
            answerKey: 'could you open the window',
          },
          {
            id: 'q-cat',
            type: 'categorization',
            prompt: 'Match verb vs adjective',
            points: 25,
            answerKey: { run: 'verb', tall: 'adjective' },
          },
          {
            id: 'q-hotspot',
            type: 'hotspot',
            prompt: 'Click the minaret on the mosque image',
            points: 25,
            answerKey: { x: 120, y: 80, radius: 20 },
          },
          {
            id: 'q-listen',
            type: 'listening_comprehension',
            prompt: 'What is the main topic of the audio?',
            points: 25,
            mediaFileId: audioFile.id,
            maxAudioReplays: 2,
            options: [
              { id: 'a', label: 'Daily Routine' },
              { id: 'b', label: 'Banten Museum Tour' },
            ],
            answerKey: 'b',
          },
          {
            id: 'q-speak',
            type: 'speaking_response',
            prompt: 'Describe your favorite Indonesian landmark in 3 sentences.',
            points: 20,
          },
        ],
      }),
    });
    expect(createAss.status).toBe(201);
    const { assessment } = (await createAss.json()) as { assessment: { id: string } };
    await app.request(`/api/v1/assessments/${assessment.id}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const attRes = await app.request(`/api/v1/assessments/${assessment.id}/attempts`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const { attempt } = (await attRes.json()) as { attempt: { id: string } };

    // Audio replay cap = 2
    const play1 = await app.request(`/api/v1/attempts/${attempt.id}/questions/q-listen/media-url`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(play1.status).toBe(200);
    const play2 = await app.request(`/api/v1/attempts/${attempt.id}/questions/q-listen/media-url`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(play2.status).toBe(200);
    const play3Blocked = await app.request(`/api/v1/attempts/${attempt.id}/questions/q-listen/media-url`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(play3Blocked.status).toBe(429);

    await app.request(`/api/v1/attempts/${attempt.id}/answers`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [
          { questionId: 'q-sentence', payload: 'Could you open the window' },
          { questionId: 'q-cat', payload: { run: 'verb', tall: 'adjective' } },
          { questionId: 'q-hotspot', payload: { x: 125, y: 85 } },
          { questionId: 'q-listen', payload: 'b' },
          { questionId: 'q-speak', payload: 'audio-recording-uploaded' },
        ],
      }),
    });

    const subRes = await app.request(`/api/v1/attempts/${attempt.id}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(subRes.status).toBe(200);
    const subJson = (await subRes.json()) as { summary: { autoScore: number; pendingManualCount: number } };
    expect(subJson.summary.autoScore).toBe(100);
    expect(subJson.summary.pendingManualCount).toBe(1);
  });

  it('masks UU PDP student header PII before OCR, stitches multi-page sheets, gates STT on voice consent, and purges expired 180-day artifacts while preserving grades', async () => {
    const { app, adapters, store, studentProfile, loginAs } = await buildPhase5Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');
    const storageMem = adapters.storage as MemoryS3StorageAdapter;

    // Seed two photo sheet pages + one audio file in Storage & Files table
    const p1Key = `${WS_ID}/uploads/sheet-p1.png`;
    const p2Key = `${WS_ID}/uploads/sheet-p2.png`;
    const voiceKey = `${WS_ID}/uploads/speaking-01.mp3`;

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(64).fill(0x41)]);
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, ...Array(40).fill(0x22)]);

    storageMem.putObjectBytes(p1Key, pngBytes, 'image/png');
    storageMem.putObjectBytes(p2Key, pngBytes, 'image/png');
    storageMem.putObjectBytes(voiceKey, mp3Bytes, 'audio/mpeg');

    const f1 = await store.createPendingFile({ workspaceId: WS_ID, storageKey: p1Key, bucket: 'uussrir-files', originalName: 'sheet-p1.png', mimeType: 'image/png', sizeBytes: pngBytes.length });
    const f2 = await store.createPendingFile({ workspaceId: WS_ID, storageKey: p2Key, bucket: 'uussrir-files', originalName: 'sheet-p2.png', mimeType: 'image/png', sizeBytes: pngBytes.length });
    const fVoice = await store.createPendingFile({ workspaceId: WS_ID, storageKey: voiceKey, bucket: 'uussrir-files', originalName: 'speaking-01.mp3', mimeType: 'audio/mpeg', sizeBytes: mp3Bytes.length });
    await store.markFileReady(f1.id, { sha256Hash: '1'.repeat(64), sizeBytes: pngBytes.length, exifStripped: true });
    await store.markFileReady(f2.id, { sha256Hash: '2'.repeat(64), sizeBytes: pngBytes.length, exifStripped: true });
    await store.markFileReady(fVoice.id, { sha256Hash: '3'.repeat(64), sizeBytes: mp3Bytes.length, exifStripped: true });

    // Multi-page OCR upload with UU PDP header masking
    const sheetGroupId = randomUUID();
    const ocrPage1 = await app.request('/api/v1/grading/ocr/upload', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheetGroupId,
        pageOrder: 1,
        artifactFileId: f1.id,
        studentId: studentProfile.id,
        privacyMaskEnabled: true,
        headerPiiValues: { studentName: 'Siti Aminah', studentCode: '20260901' },
        rawExtractedHint: 'Nama: Siti Aminah\nNIS: 20260901\n1. Masjid Agung Banten has an octagonal minaret.',
      }),
    });
    expect(ocrPage1.status).toBe(201);
    const p1Json = (await ocrPage1.json()) as { job: { id: string; piiMasked: boolean }; ocrPayloadSanitizedText: string };
    expect(p1Json.job.piiMasked).toBe(true);
    expect(p1Json.ocrPayloadSanitizedText).toContain('[HEADER_PII_MASKED]');
    expect(p1Json.ocrPayloadSanitizedText).not.toContain('Siti Aminah');
    expect(p1Json.ocrPayloadSanitizedText).not.toContain('20260901');

    const ocrPage2 = await app.request('/api/v1/grading/ocr/upload', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheetGroupId,
        pageOrder: 2,
        artifactFileId: f2.id,
        studentId: studentProfile.id,
        privacyMaskEnabled: true,
        rawExtractedHint: '2. Visitors come every weekend.',
      }),
    });
    expect(ocrPage2.status).toBe(201);

    const groupRes = await app.request(`/api/v1/grading/ocr/groups/${sheetGroupId}`, {
      headers: { Cookie: ownerCookie },
    });
    expect(groupRes.status).toBe(200);
    const groupJson = (await groupRes.json()) as { pages: Array<{ pageOrder: number }>; mergedText: string };
    expect(groupJson.pages.map((p) => p.pageOrder)).toEqual([1, 2]);
    expect(groupJson.mergedText).toContain('[Halaman 1]');
    expect(groupJson.mergedText).toContain('[Halaman 2]');

    // STT Speaking Bridge blocked without voice_assessment consent -> 403 VOICE_CONSENT_REQUIRED
    const sttBlocked = await app.request('/api/v1/grading/stt/transcribe', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artifactFileId: fVoice.id,
        studentId: studentProfile.id,
        language: 'en',
        spokenTranscriptHint: 'My favorite place in Serang is Old Banten Mosque.',
      }),
    });
    expect(sttBlocked.status).toBe(403);
    expect((await sttBlocked.json() as { code: string }).code).toBe('VOICE_CONSENT_REQUIRED');

    // Grant voice_assessment consent -> STT succeeds
    await store.grantConsent({
      workspaceId: WS_ID,
      studentId: studentProfile.id,
      consentType: 'voice_assessment',
      policyVersion: 'v1.0-uupdp',
      guardianName: 'Aminah Wali',
      guardianRelation: 'Ibu Kandung',
    });

    const sttOk = await app.request('/api/v1/grading/stt/transcribe', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artifactFileId: fVoice.id,
        studentId: studentProfile.id,
        language: 'en',
        spokenTranscriptHint: 'My favorite place in Serang is Old Banten Mosque.',
      }),
    });
    expect(sttOk.status).toBe(201);
    const { job: sttJob } = (await sttOk.json()) as { job: { id: string } };

    // Teacher corrects transcript and finalizes both jobs
    await app.request(`/api/v1/grading/jobs/${sttJob.id}/transcript`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ extractedText: 'My favorite landmark in Serang is Masjid Agung Banten.' }),
    });

    const finOcr = await app.request(`/api/v1/grading/jobs/${p1Json.job.id}/finalize`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        score: 90,
        studentNameSnapshot: 'Siti Aminah',
        classNameSnapshot: '8A',
        assessmentTitleSnapshot: 'Ulangan Kertas Descriptive Text',
      }),
    });
    expect(finOcr.status).toBe(200);

    const finStt = await app.request(`/api/v1/grading/jobs/${sttJob.id}/finalize`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        score: 92,
        studentNameSnapshot: 'Siti Aminah',
        classNameSnapshot: '8A',
        assessmentTitleSnapshot: 'Speaking Test Masjid Agung Banten',
      }),
    });
    expect(finStt.status).toBe(200);

    // 100 days later: artifacts MUST STILL exist
    const sweep100 = await app.request('/api/v1/grading/retention/sweep', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nowIso: new Date(Date.now() + 100 * 86_400_000).toISOString() }),
    });
    expect((await sweep100.json() as { purgedArtifactCount: number }).purgedArtifactCount).toBe(0);
    expect(await storageMem.headObject(p1Key)).not.toBeNull();
    expect(await storageMem.headObject(voiceKey)).not.toBeNull();

    // 181 days later: raw photo + audio artifacts are purged from S3 (p1Key, p2Key, voiceKey)
    const sweep181 = await app.request('/api/v1/grading/retention/sweep', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nowIso: new Date(Date.now() + 181 * 86_400_000).toISOString() }),
    });
    const sweep181Json = (await sweep181.json()) as { purgedArtifactCount: number };
    expect(sweep181Json.purgedArtifactCount).toBe(3);
    expect(await storageMem.headObject(p1Key)).toBeNull();
    expect(await storageMem.headObject(voiceKey)).toBeNull();

    // Confirmed grades stay 100% intact!
    const gradebookAfter = (await (await app.request('/api/v1/gradebook', { headers: { Cookie: ownerCookie } })).json()) as {
      grades: Array<{ score: number; assessmentTitleSnapshot: string }>;
    };
    expect(gradebookAfter.grades.some((g) => g.assessmentTitleSnapshot === 'Ulangan Kertas Descriptive Text' && g.score === 90)).toBe(true);
    expect(gradebookAfter.grades.some((g) => g.assessmentTitleSnapshot === 'Speaking Test Masjid Agung Banten' && g.score === 92)).toBe(true);
  });

  it('supports multimodal attachments (image, video, audio, document) in Owner AI chat while blocking SVG and redacting student PII hints', async () => {
    const { app, loginAs } = await buildPhase5Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    const okRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: '',
        attachments: [
          {
            filename: 'papan-tulis.png',
            mimeType: 'image/png',
            kind: 'image',
            sizeBytes: 24500,
            extractedTextHint: 'Hubungi wali di 081234567890 atau budi@example.com tentang teks deskriptif.',
          },
          {
            filename: 'rekaman-speaking.mp3',
            mimeType: 'audio/mpeg',
            kind: 'audio',
            sizeBytes: 512000,
          },
          {
            filename: 'cuplikan-kelas.mp4',
            mimeType: 'video/mp4',
            kind: 'video',
            sizeBytes: 2048000,
          },
          {
            filename: 'modul-kelas-8.pdf',
            mimeType: 'application/pdf',
            kind: 'document',
            sizeBytes: 128000,
          },
        ],
      }),
    });
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      reply: string;
      attachmentsReceived: { count: number; kinds: string[]; filenames: string[] };
    };
    expect(okJson.attachmentsReceived.count).toBe(4);
    expect(okJson.attachmentsReceived.kinds).toEqual(['image', 'audio', 'video', 'document']);
    expect(okJson.attachmentsReceived.filenames).toContain('rekaman-speaking.mp3');
    expect(okJson.reply).not.toContain('081234567890');
    expect(okJson.reply).not.toContain('budi@example.com');

    const svgRejected = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Periksa gambar ini',
        attachments: [
          {
            filename: 'payload.svg',
            mimeType: 'image/svg+xml',
            kind: 'image',
            sizeBytes: 1024,
          },
        ],
      }),
    });
    expect(svgRejected.status).toBe(422);
  });
});
