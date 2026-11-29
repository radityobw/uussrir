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
import { createSeededDemoStore, DEMO_LIVE_PIN } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase14Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase14-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase14-master-key-32-chars-minimum-len',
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

describe('Phase 14 Gate: Multimodal Grading Finalization, Score History Edit & Per-Student Live Controls', () => {
  it('persists OCR transcript edit + job finalization to Gradebook and records subsequent score edit history', async () => {
    const { app, loginAs } = await buildPhase14Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const initRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'lembar-8a.png',
        mimeType: 'image/png',
        sizeBytes: 128,
        category: 'image',
      }),
    });
    expect(initRes.status).toBe(200);
    const { fileId, objectKey } = (await initRes.json()) as { fileId: string; objectKey: string };

    // Valid 8-byte PNG signature + IHDR bytes
    const sampleBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');
    const compRes = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId,
        objectKey,
        sampleBase64,
        extractedText: 'Nama: Siti Aminah\nMasjid Agung Banten is tall and historic.',
      }),
    });
    expect(compRes.status).toBe(200);

    const ocrRes = await app.request('/api/v1/grading/ocr/upload', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artifactFileId: fileId,
        privacyMaskEnabled: true,
      }),
    });
    expect(ocrRes.status).toBe(201);
    const { job } = (await ocrRes.json()) as { job: { id: string } };

    const editRes = await app.request(`/api/v1/grading/jobs/${job.id}/transcript`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ extractedText: '[HEADER_PII_MASKED]\nMasjid Agung Banten is tall and historic.' }),
    });
    expect(editRes.status).toBe(200);

    const finRes = await app.request(`/api/v1/grading/jobs/${job.id}/finalize`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        score: 86,
        studentNameSnapshot: 'Siti Aminah',
        classNameSnapshot: '8A',
        assessmentTitleSnapshot: 'Tugas Foto Lembar Kertas',
        reason: 'Koreksi lembar kerja deskriptif',
      }),
    });
    expect(finRes.status).toBe(200);
    const finBody = (await finRes.json()) as {
      job: { status: string; retentionExpiresAt: string | null };
      grade: { id: string; score: number };
      retentionDays: number;
    };
    expect(finBody.job.status).toBe('finalized');
    expect(finBody.job.retentionExpiresAt).not.toBeNull();
    expect(finBody.retentionDays).toBe(180);
    expect(finBody.grade.score).toBe(86);

    const gbRes = await app.request('/api/v1/gradebook', { headers: { Cookie: ownerCookie } });
    const gbBody = (await gbRes.json()) as { grades: Array<{ id: string; score: number }> };
    expect(gbBody.grades.some((g) => g.id === finBody.grade.id && g.score === 86)).toBe(true);

    // Owner edits score to 92 + publishes with reason
    const updRes = await app.request(`/api/v1/grades/${finBody.grade.id}/confirm`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        score: 92,
        status: 'published',
        reason: 'Tambahan poin presentasi',
      }),
    });
    expect(updRes.status).toBe(200);

    const histRes = await app.request(`/api/v1/grades/${finBody.grade.id}/history`, {
      headers: { Cookie: ownerCookie },
    });
    expect(histRes.status).toBe(200);
    const histBody = (await histRes.json()) as {
      items: Array<{ oldScore: number | null; newScore: number; newStatus: string; reason: string | null }>;
    };
    expect(
      histBody.items.some(
        (h) => h.oldScore === 86 && h.newScore === 92 && h.newStatus === 'published' && h.reason === 'Tambahan poin presentasi'
      )
    ).toBe(true);
  });

  it('grants per-student +5m extra time and blocks kicked participants immediately', async () => {
    const { app, loginAs } = await buildPhase14Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const joinRes = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomPin: DEMO_LIVE_PIN, guestName: 'Peserta Uji 8A' }),
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as {
      liveSession: { id: string };
      attempt: { id: string; effectiveDeadline: string };
      participantToken: string;
    };

    const beforeMs = new Date(joined.attempt.effectiveDeadline).getTime();

    const accRes = await app.request(`/api/v1/attempts/${joined.attempt.id}/accommodate`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ extraMinutes: 5 }),
    });
    expect(accRes.status).toBe(200);
    const accBody = (await accRes.json()) as {
      attempt: { accommodationMinutes: number; effectiveDeadline: string };
    };
    expect(accBody.attempt.accommodationMinutes).toBe(5);
    expect(new Date(accBody.attempt.effectiveDeadline).getTime() - beforeMs).toBeGreaterThanOrEqual(4 * 60_000);

    // Teacher kicks participant from live classroom
    const kickRes = await app.request(`/api/v1/live-sessions/${joined.liveSession.id}/control`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'kick', attemptId: joined.attempt.id }),
    });
    expect(kickRes.status).toBe(200);

    // Kicked participant cannot save answers afterward
    const blockedSave = await app.request(`/api/v1/attempts/${joined.attempt.id}/answers`, {
      method: 'PATCH',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        'x-participant-token': joined.participantToken,
      },
      body: JSON.stringify({ answers: [{ questionId: 'q1', payload: 'b' }] }),
    });
    expect(blockedSave.status).toBe(403);
    expect(((await blockedSave.json()) as { code: string }).code).toBe('PARTICIPANT_KICKED');
  });
});
