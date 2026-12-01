import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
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
  SigV4S3StorageAdapter,
  type AdapterRegistry,
} from '@uussrir/adapters/worker';
import { parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';
import apiWorker, { extractStringEnv, resetWorkerCacheForTests } from '../src/worker.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8').replace(/\r\n/g, '\n');
const ORIGIN = 'http://127.0.0.1:5174';

async function buildPersistentTestContext() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: createHash('sha256').update('phase66-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase66-master-key').digest('hex'),
    DATABASE_URL: 'memory://local',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
  const cache = new MemoryCacheAdapter();
  const adapters: AdapterRegistry = {
    cache,
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
    aiGateway: new SafeRuleBasedAIGateway(),
  };
  const store = await createSeededDemoStore(adapters.embeddings);
  return { app: createApp({ store, env, adapters }), store, env, adapters };
}

async function loginAs(app: ReturnType<typeof createApp>, identifier: string, password: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  const rawCookie = res.headers.get('set-cookie') ?? '';
  return rawCookie.split(';')[0];
}

describe('Phase 66 Gate: Portfolio Footer Snap Fix & Production Persistence Readiness', () => {
  it('makes portfolio footer smoothly reachable via scroll-snap and without hidden reveal lock', () => {
    const snapSrc = readRepo('apps/portfolio/src/hooks/useSmoothSectionSnap.ts');
    const portApp = readRepo('apps/portfolio/src/App.tsx');

    expect(snapSrc).toContain('function getMaxScroll()');
    expect(snapSrc).toContain('effectiveLastTop');
    expect(snapSrc).toContain('window.scrollY >= maxScroll - 24 || window.scrollY > effectiveLastTop + 8');
    expect(snapSrc).toContain('glideToY(maxScroll, 560)');
    expect(snapSrc).toContain('startIdx === lastIdx && delta > threshold');

    expect(portApp).toContain('<footer id="site-footer"');
    expect(portApp).not.toMatch(/<footer id="site-footer"[\s\S]{0,200}data-reveal=/);
    expect(portApp).not.toContain('footer className="snap-section');

    expect(snapSrc).not.toMatch(/[\u2013\u2014]/);
    expect(portApp).not.toMatch(/[\u2013\u2014]/);
  });

  it('persists AI providers, AI chatroom sessions, and sync ledger in WorkspaceStore across cache resets', async () => {
    const { env, adapters, store, app } = await buildPersistentTestContext();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const saveProvRes = await app.request('/api/v1/ai/providers', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai',
        apiKey: 'sk-phase66-store-backed-provider-9999',
        dailyBudgetUsd: 4,
        monthlyBudgetUsd: 40,
      }),
    });
    expect(saveProvRes.status).toBe(201);

    const createSessRes = await app.request('/api/v1/ai/sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Sesi Persist Phase 66', pinned: true }),
    });
    expect(createSessRes.status).toBe(201);

    const pushSyncRes = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mutations: [
          {
            entityType: 'rpm',
            entityId: 'rpm-sync-66',
            baseVersion: 0,
            resolution: 'fail_on_conflict',
            title: 'RPM Recount Text Kelas 8',
            contentSummary: 'Tersimpan saat jaringan tidak stabil',
          },
        ],
      }),
    });
    expect(pushSyncRes.status).toBe(200);

    // Wipe transient cache completely and rebuild Hono app backed by the same WorkspaceStore
    const freshCache = new MemoryCacheAdapter();
    const freshApp = createApp({
      store,
      env,
      adapters: { ...adapters, cache: freshCache },
    });

    const listProvAfterReset = await freshApp.request('/api/v1/ai/providers', {
      headers: { Cookie: ownerCookie },
    });
    expect(listProvAfterReset.status).toBe(200);
    const provJson = (await listProvAfterReset.json()) as { items: Array<{ provider: string; maskedKey: string }> };
    expect(provJson.items.some((p) => p.provider === 'openai' && p.maskedKey === '****9999')).toBe(true);

    const listSessAfterReset = await freshApp.request('/api/v1/ai/sessions', {
      headers: { Cookie: ownerCookie },
    });
    expect(listSessAfterReset.status).toBe(200);
    const sessJson = (await listSessAfterReset.json()) as { sessions: Array<{ title: string }> };
    expect(sessJson.sessions.some((s) => s.title === 'Sesi Persist Phase 66')).toBe(true);

    const syncStatusAfterReset = await freshApp.request('/api/v1/sync/status', {
      headers: { Cookie: ownerCookie },
    });
    expect(syncStatusAfterReset.status).toBe(200);
    const syncJson = (await syncStatusAfterReset.json()) as {
      serverRevision: number;
      records: Array<{ entityId: string; title: string }>;
    };
    expect(syncJson.serverRevision).toBe(1);
    expect(syncJson.records.some((r) => r.entityId === 'rpm-sync-66')).toBe(true);

    const pgStoreSrc = readRepo('apps/api-worker/src/store/postgres-store.ts');
    const dbClientSrc = readRepo('packages/db/src/client.ts');
    expect(pgStoreSrc).toContain('async listAiProviderConfigs(');
    expect(pgStoreSrc).toContain('async upsertAiProviderConfig(');
    expect(pgStoreSrc).toContain('async deleteAiProviderConfig(');
    expect(pgStoreSrc).toContain('async getSystemSetting<');
    expect(pgStoreSrc).toContain('async upsertSystemSetting(');
    expect(pgStoreSrc).toContain('workerMode');
    expect(dbClientSrc).toContain('prepare: false');
    expect(dbClientSrc).toContain('fetch_types: false');
  });

  it('resolves Hyperdrive connectionString and returns 503 when STORE_DRIVER=postgres lacks database URL', async () => {
    resetWorkerCacheForTests();
    const resolved = extractStringEnv(
      {
        NODE_ENV: 'production',
        STORE_DRIVER: 'postgres',
        AUTH_SECRET: '0123456789abcdef0123456789abcdef',
        ENCRYPTION_MASTER_KEY: 'fedcba9876543210fedcba9876543210',
        DATABASE_URL: 'postgres://direct-user:pass@db.example.com:5432/uussrir',
        HYPERDRIVE: { connectionString: 'postgres://hyperdrive-user:pass@localhost:5432/uussrir' },
      },
      'https://app.uussrir.my.id'
    );
    expect(resolved.DATABASE_URL).toBe('postgres://hyperdrive-user:pass@localhost:5432/uussrir');

    const wranglerRaw = readRepo('apps/api-worker/wrangler.jsonc');
    const wranglerCfg = JSON.parse(wranglerRaw) as {
      hyperdrive?: Array<{ binding: string; id: string }>;
      vars?: Record<string, string>;
    };
    expect(wranglerCfg.hyperdrive).toEqual([
      {
        binding: 'HYPERDRIVE',
        id: '5a95ce83461848cda95b513feaf935b3',
      },
    ]);
    expect(wranglerCfg.vars?.STORE_DRIVER).toBe('postgres');
    expect(wranglerCfg.vars?.STORAGE_DRIVER).toBe('s3');
    expect(wranglerCfg.vars?.S3_BUCKET).toBe('uussrir-files');
    expect(wranglerCfg.vars?.S3_REGION).toBe('auto');
    expect(wranglerCfg.vars?.S3_FORCE_PATH_STYLE).toBe('true');
    expect(wranglerCfg.vars?.DATABASE_URL).toBeUndefined();
    expect(wranglerCfg.vars?.S3_ACCESS_KEY_ID).toBeUndefined();
    expect(wranglerCfg.vars?.S3_SECRET_ACCESS_KEY).toBeUndefined();

    const unconfiguredRes = await apiWorker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/dashboard/summary'),
      {
        NODE_ENV: 'production',
        STORE_DRIVER: 'postgres',
        AUTH_SECRET: '0123456789abcdef0123456789abcdef',
        ENCRYPTION_MASTER_KEY: 'fedcba9876543210fedcba9876543210',
        APP_BASE_URL: 'https://app.uussrir.my.id',
        PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
      }
    );
    expect(unconfiguredRes.status).toBe(503);
    const errBody = (await unconfiguredRes.json()) as { code: string };
    expect(errBody.code).toBe('DATABASE_NOT_CONFIGURED');
  });

  it('exposes Owner-only /api/v1/system/runtime-status, AI Copilot Tier 0 parity, and layman settings card', async () => {
    const { app } = await buildPersistentTestContext();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const deniedRes = await app.request('/api/v1/system/runtime-status', {
      headers: { Cookie: studentCookie },
    });
    expect(deniedRes.status).toBe(403);

    const statusRes = await app.request('/api/v1/system/runtime-status', {
      headers: { Cookie: ownerCookie },
    });
    expect(statusRes.status).toBe(200);
    const statusText = await statusRes.text();
    const statusJson = JSON.parse(statusText) as {
      databaseMode: string;
      fileStorageMode: string;
      aiMode: string;
    };
    expect(statusJson.databaseMode).toBe('preview_memory');
    expect(statusJson.fileStorageMode).toBe('preview_memory');
    expect(statusJson.aiMode).toBe('school_default');
    expect(statusText).not.toContain('AUTH_SECRET');
    expect(statusText).not.toContain('ENCRYPTION_MASTER_KEY');

    const copilotRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Cek status penyimpanan sistem saat ini' }),
    });
    expect(copilotRes.status).toBe(200);
    const copilotJson = (await copilotRes.json()) as { toolName: string; actionRoute: string; reply: string };
    expect(copilotJson.toolName).toBe('get_system_runtime_status');
    expect(copilotJson.actionRoute).toBe('/teacher/settings');
    expect(copilotJson.reply).toContain('Mode Pratinjau');

    const settingsSrc = readRepo('apps/web/src/components/AccountSettingsView.tsx');
    const dockSrc = readRepo('apps/web/src/components/AiCopilotDock.tsx');
    expect(settingsSrc).toContain('Status Penyimpanan &amp; Kesiapan Ruang Kerja');
    expect(settingsSrc).toContain('Tersimpan Permanen');
    expect(settingsSrc).toContain('Mode Pratinjau (Sementara)');
    expect(dockSrc).toContain("case 'get_system_runtime_status':");
    expect(settingsSrc).not.toMatch(/[\u2013\u2014]/);
    expect(dockSrc).not.toMatch(/[\u2013\u2014]/);
  });

  it('preserves existing Worker secrets during deploys unless -RotateSecrets is passed', () => {
    const deployPs1 = readRepo('infra/scripts/deploy-cloudflare.ps1');
    expect(deployPs1).toContain('[switch]$RotateSecrets');
    expect(deployPs1).toContain('Get-ExistingSecretNames');
    expect(deployPs1).toContain('Preserving existing AUTH_SECRET and ENCRYPTION_MASTER_KEY');
    expect(deployPs1).not.toContain('&&');
    expect(deployPs1).not.toMatch(/[\u2013\u2014]/);
  });

  it('supports same-origin streaming upload fallback, SigV4 putObject/health check, Owner storage probe, and Copilot parity', async () => {
    const badLenSigv4 = new SigV4S3StorageAdapter({
      endpoint: 'https://r2.example.cloudflarestorage.com',
      region: 'auto',
      bucket: 'uussrir-files',
      accessKeyId: 'short-key',
      secretAccessKey: 'short-secret',
      forcePathStyle: true,
    });
    const badHealth = await badLenSigv4.checkStorageHealth();
    expect(badHealth.ok).toBe(false);
    expect(badHealth.errorCode).toBe('INVALID_STORAGE_CREDENTIALS_FORMAT');
    expect(badHealth.detail).not.toContain('short-key');
    expect(badHealth.detail).not.toContain('short-secret');

    const storedObjects = new Map<string, { bytes: Uint8Array; contentType: string }>();
    const validKeyId = '0123456789abcdef0123456789abcdef';
    const validSecret = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
    const sigv4 = new SigV4S3StorageAdapter({
      endpoint: 'https://r2.example.cloudflarestorage.com',
      region: 'auto',
      bucket: 'uussrir-files',
      accessKeyId: validKeyId,
      secretAccessKey: validSecret,
      forcePathStyle: true,
      fetchImpl: async (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
        const method = (init?.method ?? 'GET').toUpperCase();
        const key = decodeURIComponent(url.pathname.replace(/^\/uussrir-files\//, ''));
        if (method === 'PUT') {
          const body = init?.body ? new Uint8Array(init.body as Uint8Array) : new Uint8Array();
          const hdrs = new Headers(init?.headers);
          storedObjects.set(key, { bytes: body, contentType: hdrs.get('content-type') || 'application/pdf' });
          return new Response(null, { status: 200 });
        }
        if (method === 'HEAD') {
          if (key === '__uussrir_healthcheck__') return new Response(null, { status: 404 });
          const found = storedObjects.get(key);
          if (!found) return new Response(null, { status: 404 });
          return new Response(null, {
            status: 200,
            headers: { 'content-length': String(found.bytes.byteLength), 'content-type': found.contentType },
          });
        }
        if (method === 'GET') {
          const found = storedObjects.get(key);
          if (!found) return new Response(null, { status: 404 });
          return new Response(new Uint8Array(found.bytes), { status: 206 });
        }
        return new Response(null, { status: 204 });
      },
    });

    const healthyProbe = await sigv4.checkStorageHealth();
    expect(healthyProbe.ok).toBe(true);
    expect(healthyProbe.statusCode).toBe(404);

    const unauthSigv4 = new SigV4S3StorageAdapter({
      endpoint: 'https://r2.example.cloudflarestorage.com',
      region: 'auto',
      bucket: 'uussrir-files',
      accessKeyId: validKeyId,
      secretAccessKey: validSecret,
      forcePathStyle: true,
      fetchImpl: async () =>
        new Response('<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>', { status: 403 }),
    });
    const deniedHealth = await unauthSigv4.checkStorageHealth();
    expect(deniedHealth.ok).toBe(false);
    expect(deniedHealth.statusCode).toBe(403);
    expect(deniedHealth.errorCode).toBe('AccessDenied');

    const baseCtx = await buildPersistentTestContext();
    const proxyApp = createApp({
      store: baseCtx.store,
      env: baseCtx.env,
      adapters: { ...baseCtx.adapters, storage: sigv4 },
    });
    const ownerCookie = await loginAs(proxyApp, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(proxyApp, '20260801', 'Siswa8A!2026');

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a]);
    const initRes = await proxyApp.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'modul-proxy.pdf',
        mimeType: 'application/pdf',
        sizeBytes: pdfBytes.byteLength,
        category: 'pdf',
      }),
    });
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as { fileId: string; objectKey: string };

    const putProxyRes = await proxyApp.request(`/api/v1/uploads/${initJson.fileId}/content`, {
      method: 'PUT',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/pdf' },
      body: pdfBytes,
    });
    expect(putProxyRes.status).toBe(200);
    const putProxyJson = (await putProxyRes.json()) as { ok: boolean; via: string };
    expect(putProxyJson.ok).toBe(true);
    expect(putProxyJson.via).toBe('same_origin_proxy');

    const completeRes = await proxyApp.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: initJson.fileId, objectKey: initJson.objectKey }),
    });
    expect(completeRes.status).toBe(200);

    const deniedTestRes = await proxyApp.request('/api/v1/system/storage/test', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(deniedTestRes.status).toBe(403);

    const ownerTestRes = await proxyApp.request('/api/v1/system/storage/test', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(ownerTestRes.status).toBe(200);
    const ownerTestJson = (await ownerTestRes.json()) as { reachable: boolean; statusCode: number };
    expect(ownerTestJson.reachable).toBe(true);

    const copilotStorageRes = await proxyApp.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Uji koneksi penyimpanan berkas sekarang' }),
    });
    expect(copilotStorageRes.status).toBe(200);
    const copilotStorageJson = (await copilotStorageRes.json()) as { toolName: string; reply: string };
    expect(copilotStorageJson.toolName).toBe('test_storage_connection');
    expect(copilotStorageJson.reply).toContain('Terhubung lancar');

    const settingsSrc = readRepo('apps/web/src/components/AccountSettingsView.tsx');
    expect(settingsSrc).toContain('Uji Penyimpanan');
    expect(settingsSrc).toContain("case 'STORAGE_CONNECTION_TESTED':");

    for (const uploaderPath of [
      'apps/web/src/components/MaterialsVault.tsx',
      'apps/web/src/components/RpmBuilderView.tsx',
      'apps/web/src/components/AcademicCalendarPanel.tsx',
      'apps/web/src/components/AiCopilotDock.tsx',
      'apps/web/src/components/GradebookView.tsx',
      'apps/web/src/components/WordProcessorEditor.tsx',
    ]) {
      const src = readRepo(uploaderPath);
      expect(src).toContain('init.fileId');
    }
  });
});
