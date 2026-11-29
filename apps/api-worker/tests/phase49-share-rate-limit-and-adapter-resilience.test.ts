import fs from 'node:fs';
import path from 'node:path';
import {
  DisabledCaptchaAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  SafeRuleBasedAIGateway,
  TurnstileCaptchaAdapter,
  type AdapterRegistry,
} from '@uussrir/adapters';
import { parseEnv } from '@uussrir/validators';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const ORIGIN = 'http://127.0.0.1:5174';

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') ?? '';
  const match = setCookie.match(/uussrir_session=[^;]+/);
  return match ? match[0] : '';
}

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase49-test-auth-secret-32-chars-min',
    ENCRYPTION_MASTER_KEY: 'phase49-test-master-key-32-chars-min',
    DATABASE_URL: 'memory://local',
  });

  const embeddings = new LocalHashEmbeddingAdapter(128);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL, env.AUTH_SECRET),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings,
    aiGateway: new SafeRuleBasedAIGateway(),
  };

  const store = await createSeededDemoStore(embeddings);
  return createApp({ env, adapters, store });
}

describe('Phase 49: Share Access-Code Rate Limiting & Cache/Captcha Adapter Resilience', () => {
  it('enforces per-IP access-code rate limits on public material shares and centralizes client IP extraction', async () => {
    const app = await buildTestApp();

    const ownerLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
    });
    expect(ownerLogin.status).toBe(200);
    const cookie = extractSessionCookie(ownerLogin);

    const listRes = await app.request('/api/v1/materials', {
      method: 'GET',
      headers: { cookie },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { items: Array<{ id: string }> };
    expect(listBody.items.length).toBeGreaterThan(0);
    const materialId = listBody.items[0].id;

    const shareRes = await app.request(`/api/v1/materials/${materialId}/share-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
      body: JSON.stringify({ accessCode: 'KELAS8A' }),
    });
    expect(shareRes.status).toBe(201);
    const { token } = (await shareRes.json()) as { token: string };

    for (let i = 0; i < 5; i++) {
      const wrongRes = await app.request(`/api/v1/public/share/${token}?code=SALAH`, {
        method: 'GET',
        headers: { 'x-forwarded-for': '198.51.100.20' },
      });
      expect(wrongRes.status).toBe(403);
      expect(((await wrongRes.json()) as { code: string }).code).toBe('ACCESS_CODE_REQUIRED');
    }

    const limitedRes = await app.request(`/api/v1/public/share/${token}?code=SALAH`, {
      method: 'GET',
      headers: { 'x-forwarded-for': '198.51.100.20' },
    });
    expect(limitedRes.status).toBe(429);
    expect(((await limitedRes.json()) as { code: string }).code).toBe('TOO_MANY_ACCESS_ATTEMPTS');

    const okFromOtherIp = await app.request(`/api/v1/public/share/${token}?code=KELAS8A`, {
      method: 'GET',
      headers: { 'x-forwarded-for': '198.51.100.21' },
    });
    expect(okFromOtherIp.status).toBe(200);

    const routesDir = path.join(ROOT_DIR, 'apps', 'api-worker', 'src', 'routes');
    const directIpHeaderReads: string[] = [];
    for (const file of fs.readdirSync(routesDir).filter((n) => n.endsWith('.ts') && n !== 'http.ts')) {
      const src = fs.readFileSync(path.join(routesDir, file), 'utf8');
      if (src.includes('x-forwarded-for') || src.includes('x-real-ip')) {
        directIpHeaderReads.push(file);
      }
    }
    expect(directIpHeaderReads).toEqual([]);
  });

  it('expires MemoryCacheAdapter hashes cleanly, sweeps expired entries, and catches Turnstile failures gracefully', async () => {
    try {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-29T12:00:00Z'));

      const cache = new MemoryCacheAdapter();
      await cache.hincrby('hash:test', 'hits', 1, 1);
      expect(await cache.hgetall('hash:test')).toEqual({ hits: '1' });

      vi.advanceTimersByTime(1500);
      expect(await cache.hgetall('hash:test')).toEqual({});

      for (let i = 0; i < 505; i++) {
        await cache.set(`temp:${i}`, { idx: i }, 1);
      }
      vi.advanceTimersByTime(1500);
      await cache.set('fresh', { ok: true }, 60);
      expect(await cache.get<{ ok: boolean }>('fresh')).toEqual({ ok: true });
      expect(await cache.get('temp:0')).toBeNull();
      expect(await cache.get('temp:504')).toBeNull();

      vi.useRealTimers();

      const turnstile = new TurnstileCaptchaAdapter('test-secret');
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
      const networkErrResult = await turnstile.verifyToken('tok-123', '198.51.100.20');
      expect(networkErrResult.valid).toBe(false);
      expect(networkErrResult.reason).toBeTruthy();

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response('<html>502 Bad Gateway</html>', { status: 502 }))
      );
      const httpErrResult = await turnstile.verifyToken('tok-123', '198.51.100.20');
      expect(httpErrResult.valid).toBe(false);
      expect(httpErrResult.reason).toBeTruthy();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
