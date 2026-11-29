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
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';
import { ApiProblemError, apiFetch, uploadFileToPresignedUrl } from '../../web/src/lib/api.js';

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
    AUTH_SECRET: 'phase48-test-auth-secret-32-chars-min',
    ENCRYPTION_MASTER_KEY: 'phase48-test-master-key-32-chars-min',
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

describe('Phase 48: Public Endpoint Rate Limiting & Web API Client Resilience', () => {
  it('enforces per-IP rate limits on student activation, PKCE exchange, and public form submission', async () => {
    const app = await buildTestApp();

    // 1. Student activation token rate limit (10 attempts / 60s -> 11th returns 429)
    for (let i = 0; i < 10; i++) {
      const res = await app.request('/api/v1/student/activate/non-existent-token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.10' },
        body: JSON.stringify({ password: 'StudentPass!2026' }),
      });
      expect(res.status).toBe(404);
    }
    const actLimited = await app.request('/api/v1/student/activate/non-existent-token', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ password: 'StudentPass!2026' }),
    });
    expect(actLimited.status).toBe(429);
    expect(((await actLimited.json()) as { code: string }).code).toBe('TOO_MANY_ACTIVATION_ATTEMPTS');

    // 2. PKCE exchange rate limit (15 attempts / 60s -> 16th returns 429)
    for (let i = 0; i < 15; i++) {
      const res = await app.request('/api/v1/auth/pkce/exchange', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.11' },
        body: JSON.stringify({
          authCode: 'invalid-auth-code-0123456789',
          codeVerifier: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJK',
        }),
      });
      expect(res.status).toBe(401);
    }
    const pkceLimited = await app.request('/api/v1/auth/pkce/exchange', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        authCode: 'invalid-auth-code-0123456789',
        codeVerifier: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJK',
      }),
    });
    expect(pkceLimited.status).toBe(429);
    expect(((await pkceLimited.json()) as { code: string }).code).toBe('TOO_MANY_PKCE_ATTEMPTS');

    // 3. Public form submit per-IP rate limit (20 submissions / 60s -> 21st returns 429)
    const ownerLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
    });
    expect(ownerLogin.status).toBe(200);
    const cookie = extractSessionCookie(ownerLogin);

    const formRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
      body: JSON.stringify({
        title: 'Survei Minat Baca 8A',
        purpose: 'survey',
        status: 'published',
        schema: {
          requireParentalConsent: false,
          fields: [{ id: 'nama', label: 'Nama', type: 'short_text', required: true }],
        },
      }),
    });
    expect(formRes.status).toBe(201);
    const createdForm = (await formRes.json()) as { form: { id: string } };

    const linkRes = await app.request(`/api/v1/forms/${createdForm.form.id}/share-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
      body: JSON.stringify({}),
    });
    expect(linkRes.status).toBe(201);
    const { token } = (await linkRes.json()) as { token: string };

    for (let i = 0; i < 20; i++) {
      const subRes = await app.request(`/api/v1/public/forms/${token}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.12' },
        body: JSON.stringify({ answers: { nama: `Siswa ${i + 1}` } }),
      });
      expect(subRes.status).toBe(201);
    }
    const subLimited = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '203.0.113.12' },
      body: JSON.stringify({ answers: { nama: 'Siswa 21' } }),
    });
    expect(subLimited.status).toBe(429);
    expect(((await subLimited.json()) as { code: string }).code).toBe('TOO_MANY_SUBMISSIONS');
  });

  it('surfaces clear Indonesian ApiProblemError messages for offline networks, non-JSON payloads, and failed uploads', async () => {
    try {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
      await expect(apiFetch('/api/v1/test')).rejects.toSatisfy((err: unknown) => {
        return (
          err instanceof ApiProblemError &&
          err.status === 0 &&
          err.code === 'NETWORK_UNREACHABLE' &&
          !err.message.includes('Failed to fetch')
        );
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } })
        )
      );
      await expect(apiFetch('/api/v1/test')).rejects.toSatisfy((err: unknown) => {
        return (
          err instanceof ApiProblemError &&
          err.status === 502 &&
          !err.message.includes('Request failed') &&
          err.message.includes('502')
        );
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } })
        )
      );
      await expect(apiFetch('/api/v1/test')).rejects.toSatisfy((err: unknown) => {
        return err instanceof ApiProblemError && err.code === 'INVALID_SERVER_RESPONSE';
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ code: 'FILE_TOO_LARGE', detail: 'Maksimal 25 MB per file.' }), {
            status: 413,
            headers: { 'content-type': 'application/json' },
          })
        )
      );
      await expect(
        uploadFileToPresignedUrl('/api/v1/local-storage/test.pdf', new Blob(['abc']), 'application/pdf')
      ).rejects.toSatisfy((err: unknown) => {
        return err instanceof ApiProblemError && err.status === 413 && err.code === 'FILE_TOO_LARGE';
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
