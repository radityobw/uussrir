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

async function buildPhase17Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase17-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase17-master-key-32-chars-minimum-len',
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

  async function loginOwner(): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0];
  }

  return { app, loginOwner };
}

describe('Phase 17 Gate: Live Public Materials API, Reader Isolation & Production SEO', () => {
  it('exposes only active public materials via GET /api/v1/public/materials and revokes immediately', async () => {
    const { app, loginOwner } = await buildPhase17Harness();

    const initialRes = await app.request('/api/v1/public/materials');
    expect(initialRes.status).toBe(200);
    expect(initialRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(initialRes.headers.get('cache-control')).toContain('public');

    const initialBody = (await initialRes.json()) as {
      items: Array<Record<string, unknown>>;
    };
    const initialTitles = initialBody.items.map((item) => item.title);
    expect(initialTitles).toContain('Descriptive Text: Masjid Agung Banten');
    expect(initialTitles).not.toContain('Panduan Simple Present Tense Kelas 8A');

    // Public projection must never leak internal metadata fields
    for (const item of initialBody.items) {
      expect(item).not.toHaveProperty('workspaceId');
      expect(item).not.toHaveProperty('classIds');
      expect(item).not.toHaveProperty('ragStatus');
      expect(item).not.toHaveProperty('deletedBy');
      expect(item).not.toHaveProperty('currentFileId');
    }

    const ownerCookie = await loginOwner();
    const createRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Recount Text Open Handout',
        subject: 'Bahasa Inggris',
        description: 'Ringkasan teks pengalaman untuk belajar mandiri.',
        contentText: 'Yesterday our class visited Old Banten and observed its historic mosque.',
        visibility: 'public',
        classIds: [],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { material: { id: string } };
    const createdId = created.material.id;

    const afterCreateRes = await app.request('/api/v1/public/materials');
    const afterCreateBody = (await afterCreateRes.json()) as {
      items: Array<{ id: string; title: string }>;
    };
    expect(afterCreateBody.items.some((item) => item.id === createdId)).toBe(true);

    // Switching visibility from public to private hides it immediately
    const toPrivateRes = await app.request(`/api/v1/materials/${createdId}`, {
      method: 'PATCH',
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ visibility: 'private' }),
    });
    expect(toPrivateRes.status).toBe(200);

    const afterPrivateRes = await app.request('/api/v1/public/materials');
    const afterPrivateBody = (await afterPrivateRes.json()) as {
      items: Array<{ id: string }>;
    };
    expect(afterPrivateBody.items.some((item) => item.id === createdId)).toBe(false);

    // Restore to public, then soft-delete and verify instant removal
    const backPublicRes = await app.request(`/api/v1/materials/${createdId}`, {
      method: 'PATCH',
      headers: {
        Origin: ORIGIN,
        Cookie: ownerCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ visibility: 'public' }),
    });
    expect(backPublicRes.status).toBe(200);

    const delRes = await app.request(`/api/v1/materials/${createdId}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delRes.status).toBe(200);

    const afterDeleteRes = await app.request('/api/v1/public/materials');
    const afterDeleteBody = (await afterDeleteRes.json()) as {
      items: Array<{ id: string }>;
    };
    expect(afterDeleteBody.items.some((item) => item.id === createdId)).toBe(false);
  });

  it('verifies portfolio SEO, structured data without PII/NIP, redirects, and web crawler blocklist', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const portfolioRobots = fs.readFileSync(path.join(repoRoot, 'apps', 'portfolio', 'public', 'robots.txt'), 'utf8');
    const portfolioSitemap = fs.readFileSync(path.join(repoRoot, 'apps', 'portfolio', 'public', 'sitemap.xml'), 'utf8');
    const portfolioRedirects = fs.readFileSync(path.join(repoRoot, 'apps', 'portfolio', 'public', '_redirects'), 'utf8');
    const portfolioHtml = fs.readFileSync(path.join(repoRoot, 'apps', 'portfolio', 'index.html'), 'utf8');
    const webRobots = fs.readFileSync(path.join(repoRoot, 'apps', 'web', 'public', 'robots.txt'), 'utf8');

    expect(portfolioRobots).toContain('Allow: /');
    expect(portfolioRobots).toContain('Allow: /privacy');
    expect(portfolioRobots).toContain('Disallow: /join');
    expect(portfolioRobots).toContain('Disallow: /login');
    expect(portfolioRobots).toContain('Disallow: /s/');
    expect(portfolioRobots).toContain('Sitemap: https://uussrir.my.id/sitemap.xml');

    expect(portfolioSitemap).toContain('https://uussrir.my.id/');
    expect(portfolioSitemap).toContain('https://uussrir.my.id/privacy');

    expect(portfolioRedirects).toContain('/join https://app.uussrir.my.id/join 302');
    expect(portfolioRedirects).toContain('/login https://app.uussrir.my.id/login 302');
    expect(portfolioRedirects).toContain('/s/:token https://app.uussrir.my.id/s/:token 302');
    expect(portfolioRedirects).toContain('/privacy /index.html 200');

    expect(webRobots).toContain('User-agent: *');
    expect(webRobots).toContain('Disallow: /');

    expect(portfolioHtml).toContain('<link rel="canonical" href="https://uussrir.my.id/" />');
    expect(portfolioHtml).toContain('https://uussrir.my.id/assets/uussrir-logo.png');
    expect(portfolioHtml).toContain('name="twitter:card" content="summary_large_image"');

    const jsonLdMatch = portfolioHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(jsonLdMatch).not.toBeNull();
    const personLd = JSON.parse((jsonLdMatch?.[1] ?? '').trim()) as Record<string, unknown>;
    expect(personLd['@type']).toBe('Person');
    expect(personLd.name).toBe('Uus Sri Rahayuningsih, S.Pd.');
    expect(JSON.stringify(personLd)).toContain('SMP Negeri 4 Kota Serang');
    expect(JSON.stringify(personLd)).toContain('Universitas Pendidikan Indonesia');
    expect(portfolioHtml).not.toMatch(/\bNIP\b/);
    expect(personLd).not.toHaveProperty('birthDate');
  });
});
