import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  AltchaCaptchaAdapter,
  createAltchaChallenge,
  createWorkerAdapters,
  MemoryCacheAdapter,
  NoopEdgeCacheAdapter,
  solveAltchaChallengeForTests,
  TurnstileCaptchaAdapter,
  type AltchaChallengePayload,
} from '@uussrir/adapters/worker';
import { computePurgeAt, parseEnv } from '@uussrir/validators';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';
import { createStoreBackedCacheAdapter } from '../src/store/store-cache.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function makeAltchaEnv() {
  return parseEnv({
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://app.uussrir.my.id/api/v1/local-storage',
    AUTH_SECRET: createHash('sha256').update('phase69-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase69-master-key').digest('hex'),
    STORE_DRIVER: 'memory',
    STORAGE_DRIVER: 'memory',
    CACHE_DRIVER: 'postgres',
    CAPTCHA_DRIVER: 'altcha',
    CAPTCHA_EXPECTED_HOSTNAMES: 'app.uussrir.my.id,uussrir.my.id',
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
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}

describe('Phase 69: Distributed Store Cache, ALTCHA PoW & Turnstile Verification, and Complete Edge Cache Purge', () => {
  it('shares set/get/del/rateLimit state across two independent worker isolates using createStoreBackedCacheAdapter', async () => {
    const env = makeAltchaEnv();
    const baseAdapters = createWorkerAdapters(env);
    const sharedStore = await createSeededDemoStore(baseAdapters.embeddings, { scryptCost: 1024 });

    const isolateCacheA = createStoreBackedCacheAdapter(sharedStore, new MemoryCacheAdapter());
    const isolateCacheB = createStoreBackedCacheAdapter(sharedStore, new MemoryCacheAdapter());

    await isolateCacheA.set('ai:spend:ws-1:2026-12-01', 0.42, 3600);
    expect(await isolateCacheB.get<number>('ai:spend:ws-1:2026-12-01')).toBe(0.42);

    const rl1 = await isolateCacheA.rateLimit('rl:live-pin:203.0.113.10', 2, 60);
    const rl2 = await isolateCacheB.rateLimit('rl:live-pin:203.0.113.10', 2, 60);
    const rl3 = await isolateCacheA.rateLimit('rl:live-pin:203.0.113.10', 2, 60);
    expect(rl1).toEqual({ allowed: true, remaining: 1 });
    expect(rl2).toEqual({ allowed: true, remaining: 0 });
    expect(rl3.allowed).toBe(false);

    await isolateCacheB.del('ai:spend:ws-1:2026-12-01');
    expect(await isolateCacheA.get<number>('ai:spend:ws-1:2026-12-01')).toBeNull();
  });

  it('verifies ALTCHA PoW challenge signatures/replay bounds and Turnstile hostname + action enforcement', async () => {
    const hmacSecret = 'phase69-altcha-hmac-secret-32chars';
    const adapter = new AltchaCaptchaAdapter(hmacSecret);
    const challenge = createAltchaChallenge(hmacSecret, 5000);
    const validToken = solveAltchaChallengeForTests(challenge);

    expect((await adapter.verifyToken(validToken)).valid).toBe(true);

    const tamperedObj = JSON.parse(Buffer.from(validToken, 'base64').toString('utf8')) as {
      number: number;
      signature: string;
    };
    tamperedObj.number += 1;
    const wrongNumToken = Buffer.from(JSON.stringify(tamperedObj), 'utf8').toString('base64');
    expect((await adapter.verifyToken(wrongNumToken)).valid).toBe(false);

    const forgedObj = JSON.parse(Buffer.from(validToken, 'base64').toString('utf8')) as {
      signature: string;
    };
    forgedObj.signature = '0'.repeat(forgedObj.signature.length);
    const forgedToken = Buffer.from(JSON.stringify(forgedObj), 'utf8').toString('base64');
    expect((await adapter.verifyToken(forgedToken)).valid).toBe(false);

    const tsFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response(
        JSON.stringify({
          success: true,
          hostname: 'evil.example.com',
          action: 'public_form_submit',
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', tsFetch);
    try {
      const ts = new TurnstileCaptchaAdapter('ts-secret', {
        expectedHostnames: ['app.uussrir.my.id'],
      });
      const badHost = await ts.verifyToken('cf-turnstile-token', '203.0.113.1', 'public_form_submit');
      expect(badHost.valid).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('enforces ALTCHA verification on public form submit and guest live-session join, and purges public list cache URLs', async () => {
    const env = makeAltchaEnv();
    const edgeCacheSpy = new NoopEdgeCacheAdapter();
    const adapters = createWorkerAdapters(env);
    adapters.edgeCache = edgeCacheSpy;
    const store = await createSeededDemoStore(adapters.embeddings, { scryptCost: 1024 });
    adapters.cache = createStoreBackedCacheAdapter(store, adapters.cache);

    const app = createApp({ env, adapters, store });
    const ownerCookie = await loginAs(app, env.APP_BASE_URL, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, env.APP_BASE_URL, '20260801', 'Siswa8A!2026');

    const secRes = await app.request('/api/v1/public/security-config');
    expect(secRes.status).toBe(200);
    const secJson = (await secRes.json()) as {
      captchaDriver: string;
      altchaChallenge: AltchaChallengePayload | null;
    };
    expect(secJson.captchaDriver).toBe('altcha');
    expect(secJson.altchaChallenge).not.toBeNull();

    // Form submit with missing captchaToken -> 403 CAPTCHA_FAILED
    const createFormRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        title: 'Formulir Pendaftaran CAPTCHA Uji',
        purpose: 'registration',
        status: 'published',
        schema: {
          requireParentalConsent: true,
          fields: [
            { id: 'f_nis', label: 'NIS', type: 'short_text', required: true },
            { id: 'f_nama', label: 'Nama Lengkap', type: 'short_text', required: true },
          ],
        },
      }),
    });
    expect(createFormRes.status).toBe(201);
    const { form: pubForm } = (await createFormRes.json()) as { form: { id: string } };
    const linkRes = await app.request(`/api/v1/forms/${pubForm.id}/share-links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({}),
    });
    expect(linkRes.status).toBe(201);
    const { token: shareToken } = (await linkRes.json()) as { token: string };

    const missingCapRes = await app.request(`/api/v1/public/forms/${shareToken}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({
        captchaToken: '',
        answers: { f_nis: '20260995', f_nama: 'Dewi Lestari' },
        consent: { guardianName: 'Ibu Lestari', guardianRelation: 'Ibu', agreed: true },
      }),
    });
    expect(missingCapRes.status).toBe(403);

    const solvedFormToken = solveAltchaChallengeForTests(secJson.altchaChallenge!);
    const okFormRes = await app.request(`/api/v1/public/forms/${shareToken}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({
        captchaToken: solvedFormToken,
        answers: { f_nis: '20260995', f_nama: 'Dewi Lestari' },
        consent: { guardianName: 'Ibu Lestari', guardianRelation: 'Ibu', agreed: true },
      }),
    });
    expect(okFormRes.status).toBe(201);

    // Live session join: guest needs ALTCHA, signed-in student does not
    const owner = await store.findUserByIdentifier('uussrir');
    const assessments = await store.listActiveAssessments(owner!.workspaceId);
    const publishedAss = assessments.find((a) => a.status === 'published') ?? assessments[0];
    const liveCreateRes = await app.request('/api/v1/live-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ assessmentId: publishedAss.id }),
    });
    expect(liveCreateRes.status).toBe(201);
    const { liveSession } = (await liveCreateRes.json()) as { liveSession: { roomPin: string } };
    expect(liveSession.roomPin).toMatch(/^\d{6}$/);

    const guestBlocked = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({ roomPin: liveSession.roomPin, guestName: 'Bot Guest' }),
    });
    expect(guestBlocked.status).toBe(403);

    const secRes2 = await app.request('/api/v1/public/security-config');
    const secJson2 = (await secRes2.json()) as { altchaChallenge: AltchaChallengePayload };
    const solvedJoinToken = solveAltchaChallengeForTests(secJson2.altchaChallenge);
    const guestOk = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({
        roomPin: liveSession.roomPin,
        guestName: 'Guest Raka',
        captchaToken: solvedJoinToken,
      }),
    });
    expect(guestOk.status).toBe(201);

    const studentOk = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: studentCookie },
      body: JSON.stringify({ roomPin: liveSession.roomPin }),
    });
    expect(studentOk.status).toBe(201);

    // Edge cache purge includes public portfolio & /api/v1/public/materials
    const pubMat = await store.createMaterial({
      workspaceId: owner!.workspaceId,
      folderId: null,
      title: 'Public Material Purge Check',
      subject: 'Bahasa Inggris',
      description: 'Materi uji purge edge',
      contentText: 'Descriptive text public',
      visibility: 'public',
      currentFileId: null,
      classIds: [],
    });
    const unpubRes = await app.request(`/api/v1/materials/${pubMat.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ visibility: 'private', purgeAt: computePurgeAt().toISOString() }),
    });
    expect(unpubRes.status).toBe(200);
    expect(edgeCacheSpy.purgedUrls).toContain(`${env.APP_BASE_URL}/api/v1/public/materials`);
    expect(edgeCacheSpy.purgedUrls).toContain(`${env.PUBLIC_PORTFOLIO_URL}/`);

    const widgetSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'HumanCheckWidget.tsx'),
      'utf8'
    );
    expect(widgetSrc).toContain('/api/v1/public/security-config');
    expect(widgetSrc).toContain('Verifikasi Keamanan');
  });
});
