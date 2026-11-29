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

async function buildDemoAppHarness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'demo-test-auth-secret-32-characters-len',
    ENCRYPTION_MASTER_KEY: 'demo-test-master-key-32-characters-len',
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
  return { app };
}

describe('Phase 9 Gate: Zero-Docker Seeded Demo Mode, Loopback CSRF Parity, & End-to-End API Smoke', () => {
  it('supports seeded owner login, dashboard counts, Hybrid RAG citations, and branded PDF/DOCX RPM export', async () => {
    const { app } = await buildDemoAppHarness();

    // Verify dev loopback origin parity (localhost origin against 127.0.0.1 APP_BASE_URL in development)
    const loginRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: 'http://localhost:5174', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'uussrir', password: process.env.DEMO_OWNER_PASSWORD || 'GuruUus!2026' }),
    });
    expect(loginRes.status).toBe(200);
    const ownerCookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];

    const summaryRes = await app.request('/api/v1/dashboard/summary', {
      headers: { Cookie: ownerCookie },
    });
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as {
      counts: {
        activeMaterials: number;
        activeRpms: number;
        pendingGrades: number;
        pendingConsentStudents: number;
        activeLiveSessions: number;
      };
    };
    expect(summary.counts.activeMaterials).toBe(3);
    expect(summary.counts.activeRpms).toBe(1);
    expect(summary.counts.pendingGrades).toBe(1);
    expect(summary.counts.pendingConsentStudents).toBe(1);
    expect(summary.counts.activeLiveSessions).toBe(1);

    // Hybrid RAG search returns indexed Banten material
    const ragRes = await app.request('/api/v1/rag/search', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Masjid Agung Banten descriptive', topK: 3 }),
    });
    expect(ragRes.status).toBe(200);
    const ragBody = (await ragRes.json()) as { citations: Array<{ title: string }> };
    expect(ragBody.citations.length).toBeGreaterThan(0);
    expect(ragBody.citations[0].title).toContain('Masjid Agung Banten');

    // RPM list & PDF + DOCX binary export
    const rpmsRes = await app.request('/api/v1/rpms', { headers: { Cookie: ownerCookie } });
    const rpmsData = (await rpmsRes.json()) as { items: Array<{ id: string }> };
    expect(rpmsData.items).toHaveLength(1);

    const pdfRes = await app.request(`/api/v1/rpms/${rpmsData.items[0].id}/export?format=pdf&letterhead=1`, {
      headers: { Cookie: ownerCookie },
    });
    expect(pdfRes.status).toBe(200);
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const docxRes = await app.request(`/api/v1/rpms/${rpmsData.items[0].id}/export?format=docx&letterhead=1`, {
      headers: { Cookie: ownerCookie },
    });
    expect(docxRes.status).toBe(200);
    const docxBytes = Buffer.from(await docxRes.arrayBuffer());
    expect(docxBytes.subarray(0, 2).toString('utf8')).toBe('PK');
  });

  it('supports seeded student portal isolation and live room join via seeded PIN without leaking answer keys', async () => {
    const { app } = await buildDemoAppHarness();

    const stuLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '20260801', password: process.env.DEMO_STUDENT_PASSWORD || 'Siswa8A!2026' }),
    });
    expect(stuLogin.status).toBe(200);
    const studentCookie = (stuLogin.headers.get('set-cookie') ?? '').split(';')[0];

    const gradesRes = await app.request('/api/v1/student/grades', { headers: { Cookie: studentCookie } });
    expect(gradesRes.status).toBe(200);
    const gradesJson = (await gradesRes.json()) as { items: Array<{ score: number; status: string }> };
    expect(gradesJson.items).toHaveLength(1);
    expect(gradesJson.items[0].score).toBe(92);
    expect(gradesJson.items[0].status).toBe('published');

    const ownerDashDenied = await app.request('/api/v1/dashboard/summary', { headers: { Cookie: studentCookie } });
    expect(ownerDashDenied.status).toBe(403);

    const joinRes = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'X-Forwarded-For': '10.99.0.15', 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomPin: DEMO_LIVE_PIN, guestName: 'Peserta Uji 8A' }),
    });
    expect(joinRes.status).toBe(201);
    const joinRaw = await joinRes.text();
    expect(joinRaw).not.toContain('answerKey');
    expect(joinRaw).not.toContain('explanation');
  });
});
