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

async function buildPhase43Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase43-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase43-master-key-32-chars-minimum-len',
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

describe('Phase 43 Gate: API Cache-Control & RFC 7807 404, Service Worker Offline Fallback, & Portfolio SEO', () => {
  it('enforces Cache-Control: no-store across all private /api/v1 routes while keeping /api/v1/public/* public and returns RFC 7807 404', async () => {
    const { app } = await buildPhase43Harness();

    const loginRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0]!;

    for (const route of [
      '/api/v1/forms',
      '/api/v1/rpms',
      '/api/v1/assessments',
      '/api/v1/dashboard/summary',
      '/api/v1/trash',
    ]) {
      const res = await app.request(route, { headers: { Cookie: cookie } });
      expect(res.status, `Expected 200 for ${route}`).toBe(200);
      expect(res.headers.get('cache-control'), `Expected no-store for ${route}`).toBe('no-store');
    }

    const publicRes = await app.request('/api/v1/public/materials');
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers.get('cache-control')).toContain('public');

    const missingRes = await app.request('/api/v1/does-not-exist');
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get('content-type')).toContain('application/problem+json');
    expect(missingRes.headers.get('cache-control')).toBe('no-store');
    const missingBody = (await missingRes.json()) as { code: string; status: number };
    expect(missingBody.status).toBe(404);
    expect(missingBody.code).toBe('ROUTE_NOT_FOUND');
  });

  it('hardens sw.js cold-offline HTML fallback and removes AI-slop phrase from portfolio index.html', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const sw = fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'public', 'sw.js'), 'utf8');
    const portfolioHtml = fs.readFileSync(path.join(repoRoot, 'apps', 'portfolio', 'index.html'), 'utf8');
    const appTs = fs.readFileSync(path.join(repoRoot, 'apps', 'api-worker', 'src', 'app.ts'), 'utf8');

    expect(sw).toContain('uussrir-shell-v3');
    expect(sw).toContain("'/api/'");
    expect(sw).toContain("'/student/activate/'");
    expect(sw).toContain("'/s/'");
    expect(sw).toContain("'/exam/'");
    expect(sw).toContain('new Response(');
    expect(sw).toContain('503');

    expect(portfolioHtml).not.toContain('25+ Years of Inspiring Learning');
    expect(portfolioHtml).toContain('<meta name="theme-color" content="#0D3B66" />');
    expect(portfolioHtml).toContain('<link rel="apple-touch-icon" href="/assets/uussrir-logo.png" />');
    expect(portfolioHtml).not.toMatch(/\bNIP\b/);

    for (const src of [sw, portfolioHtml, appTs]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
