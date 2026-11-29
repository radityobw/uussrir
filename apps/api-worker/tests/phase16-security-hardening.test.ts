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
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase16Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase16-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase16-master-key-32-chars-minimum-len',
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

  return { app, loginAs };
}

describe('Phase 16 Gate: Security Headers, Private No-Store Cache & Production Infra Hardening', () => {
  it('enforces baseline security headers and Cache-Control: no-store across auth, UU PDP, and grade routes', async () => {
    const { app, loginAs } = await buildPhase16Harness();

    const health = await app.request('/healthz');
    expect(health.status).toBe(200);
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('DENY');
    expect(health.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(health.headers.get('permissions-policy')).toContain('geolocation=()');

    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    for (const req of [
      { path: '/api/v1/auth/me', cookie: ownerCookie },
      { path: '/api/v1/students', cookie: ownerCookie },
      { path: '/api/v1/gradebook', cookie: ownerCookie },
      { path: '/api/v1/student/overview', cookie: studentCookie },
    ]) {
      const res = await app.request(req.path, { headers: { Cookie: req.cookie } });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('verifies hardened Caddyfile, non-root compiled Dockerfile, and privacy-preserving Service Worker', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const caddy = fs.readFileSync(path.join(repoRoot, 'infra', 'caddy', 'Caddyfile'), 'utf8');
    const dockerfile = fs.readFileSync(path.join(repoRoot, 'infra', 'docker', 'Dockerfile.api-worker'), 'utf8');
    const sw = fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'public', 'sw.js'), 'utf8');

    expect(caddy).toContain('redir /join* https://app.uussrir.my.id{uri} 302');
    expect(caddy).toContain('try_files {path} /index.html');
    expect(caddy).toContain("Content-Security-Policy \"default-src 'none'; sandbox\"");

    expect(dockerfile).toContain('--filter @uussrir/api-worker... build');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('apps/api-worker/dist/index.js');

    expect(sw).toContain("'/api/'");
    expect(sw).toContain("'/student/activate/'");
    expect(sw).toContain("'/s/'");
    expect(sw).toContain("'/exam/'");
  });
});
