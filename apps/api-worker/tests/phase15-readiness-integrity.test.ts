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
import { createSeededDemoStore, DEMO_LIVE_PIN } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase15Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase15-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase15-master-key-32-chars-minimum-len',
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

describe('Phase 15 Gate: Submit Lock, Draft-Grade Isolation & ADR-015 WebGL Boundary', () => {
  it('enforces idempotent submit lock (409) and hides draft student grades until teacher publishes', async () => {
    const { app, loginAs } = await buildPhase15Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const sitiCookie = await loginAs('20260801', 'Siswa8A!2026');

    const beforeGradesRes = await app.request('/api/v1/student/grades', { headers: { Cookie: sitiCookie } });
    const beforeCount = ((await beforeGradesRes.json()) as { items: unknown[] }).items.length;

    const joinRes = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomPin: DEMO_LIVE_PIN }),
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as {
      attempt: { id: string };
      questions: Array<{ id: string }>;
    };

    const saveRes = await app.request(`/api/v1/attempts/${joined.attempt.id}/answers`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [{ questionId: joined.questions[0].id, payload: 'b' }],
      }),
    });
    expect(saveRes.status).toBe(200);

    const submitRes = await app.request(`/api/v1/attempts/${joined.attempt.id}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as { summary: { gradeId: string; gradeStatus: string } };
    expect(['auto_draft', 'needs_review']).toContain(submitBody.summary.gradeStatus);

    // Duplicate submit is idempotently rejected with 409
    const duplicateSubmit = await app.request(`/api/v1/attempts/${joined.attempt.id}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sitiCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(duplicateSubmit.status).toBe(409);
    expect(((await duplicateSubmit.json()) as { code: string }).code).toBe('ATTEMPT_ALREADY_SUBMITTED');

    // Draft grade must remain invisible to Siti until published
    const midGradesRes = await app.request('/api/v1/student/grades', { headers: { Cookie: sitiCookie } });
    const midItems = ((await midGradesRes.json()) as { items: Array<{ id: string }> }).items;
    expect(midItems.length).toBe(beforeCount);
    expect(midItems.some((g) => g.id === submitBody.summary.gradeId)).toBe(false);

    // Owner publishes the grade -> immediately visible on Student Portal
    const pubRes = await app.request(`/api/v1/grades/${submitBody.summary.gradeId}/confirm`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        score: 95,
        status: 'published',
        reason: 'Nilai kuis sudah diperiksa',
      }),
    });
    expect(pubRes.status).toBe(200);

    const afterGradesRes = await app.request('/api/v1/student/grades', { headers: { Cookie: sitiCookie } });
    const afterItems = ((await afterGradesRes.json()) as { items: Array<{ id: string; score: number }> }).items;
    expect(afterItems.some((g) => g.id === submitBody.summary.gradeId && g.score === 95)).toBe(true);
  });

  it('keeps Three.js / WebGL strictly isolated out of apps/web (ADR-015) and handles shortlink redirects in portfolio', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const webAppSrc = fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'src', 'App.tsx'), 'utf8');
    const portfolioSrc = fs.readFileSync(path.join(repoRoot, 'apps', 'portfolio', 'src', 'App.tsx'), 'utf8');

    expect(webAppSrc).not.toMatch(/from\s+['"]three['"]|Logo3DStage/);
    expect(portfolioSrc).toContain('/join');
    expect(portfolioSrc).toContain('/login');
    expect(portfolioSrc).toContain('/s/');
  });
});
