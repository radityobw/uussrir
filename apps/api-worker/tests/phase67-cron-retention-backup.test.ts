import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createWorkerAdapters } from '@uussrir/adapters/worker';
import { computePurgeAt, parseEnv } from '@uussrir/validators';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';
import apiWorker, { resetWorkerCacheForTests, type WorkerEnv } from '../src/worker.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function makeEnv() {
  return parseEnv({
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://app.uussrir.my.id/api/v1/local-storage',
    AUTH_SECRET: createHash('sha256').update('phase67-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase67-master-key').digest('hex'),
    STORE_DRIVER: 'memory',
    STORAGE_DRIVER: 'memory',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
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
  const cookie = res.headers.get('set-cookie') ?? '';
  return cookie.split(';')[0];
}

describe('Phase 67: Scheduled Cron Retention, Encrypted Backup Snapshots & AI Copilot Parity', () => {
  afterEach(() => {
    resetWorkerCacheForTests();
  });

  it('declares Cloudflare Cron trigger in wrangler.jsonc and nightly R2 PostgreSQL backup workflow cleanly', () => {
    const appCfg = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'apps', 'api-worker', 'wrangler.jsonc'), 'utf8')
    ) as {
      triggers?: { crons?: string[] };
      vars?: Record<string, string>;
      env?: { staging?: { vars?: Record<string, string> } };
    };
    expect(appCfg.triggers?.crons).toEqual(['0 19 * * *']);
    expect(appCfg.vars?.CACHE_DRIVER).toBe('postgres');
    expect(appCfg.vars?.CAPTCHA_DRIVER).toBe('altcha');
    expect(appCfg.env?.staging?.vars?.STORE_DRIVER).toBe('memory');

    const backupYml = fs.readFileSync(
      path.join(ROOT_DIR, '.github', 'workflows', 'backup-postgres.yml'),
      'utf8'
    );
    expect(backupYml).toContain('cron:');
    expect(backupYml).toContain('infra/scripts/backup-pg.sh');
    expect(backupYml).toContain('INSERT INTO backup_runs');
    expect(backupYml).not.toMatch(/[\u2013\u2014]/);
  });

  it('executes worker scheduled() cron handler running 30-day trash purge and 180-day artifact sweep', async () => {
    const workerEnv: WorkerEnv = {
      NODE_ENV: 'production',
      STORE_DRIVER: 'memory',
      STORAGE_DRIVER: 'memory',
      CACHE_DRIVER: 'memory',
      CAPTCHA_DRIVER: 'disabled',
      APP_BASE_URL: 'https://app.uussrir.my.id',
      PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
      ASSET_PUBLIC_BASE_URL: 'auto',
      PASSWORD_SCRYPT_N: '1024',
      AUTH_SECRET: createHash('sha256').update('phase67-worker-cron-secret').digest('hex'),
      ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase67-worker-cron-master').digest('hex'),
    };

    await expect(
      apiWorker.scheduled({ cron: '0 19 * * *', scheduledTime: Date.now() }, workerEnv)
    ).resolves.toBeUndefined();

    const loginRes = await apiWorker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://app.uussrir.my.id' },
        body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
      }),
      workerEnv
    );
    expect(loginRes.status).toBe(200);
    const ownerCookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];

    const statusRes = await apiWorker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/system/runtime-status', {
        headers: { Cookie: ownerCookie },
      }),
      workerEnv
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      maintenance?: { cronSchedule: string; lastRun: { cron: string; triggerSource: string; status: string } | null };
    };
    expect(statusJson.maintenance?.cronSchedule).toBe('0 19 * * *');
    expect(statusJson.maintenance?.lastRun?.triggerSource).toBe('cron');
    expect(statusJson.maintenance?.lastRun?.status).toBe('completed');
  });

  it('runs Owner maintenance sweep & encrypted backup snapshot while blocking Student role with 403', async () => {
    const env = makeEnv();
    const adapters = createWorkerAdapters(env);
    const store = await createSeededDemoStore(adapters.embeddings, { scryptCost: 1024 });
    const app = createApp({ env, adapters, store });

    const ownerCookie = await loginAs(app, env.APP_BASE_URL, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, env.APP_BASE_URL, '20260801', 'Siswa8A!2026');

    const owner = await store.findUserByIdentifier('uussrir');
    expect(owner).not.toBeNull();
    const mat = await store.createMaterial({
      workspaceId: owner!.workspaceId,
      folderId: null,
      title: 'Expired Trash Material',
      subject: 'Bahasa Inggris',
      description: 'Kedaluwarsa',
      contentText: 'Sample expired content',
      visibility: 'private',
      currentFileId: null,
      classIds: [],
    });
    const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await store.softDeleteMaterial({
      workspaceId: owner!.workspaceId,
      materialId: mat.id,
      deletedBy: owner!.id,
      purgeAt: computePurgeAt(pastDate, 0),
    });

    const studentMaintRes = await app.request('/api/v1/system/maintenance/run', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: studentCookie },
    });
    expect(studentMaintRes.status).toBe(403);

    const studentBackupRes = await app.request('/api/v1/system/backups/snapshot', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: studentCookie },
    });
    expect(studentBackupRes.status).toBe(403);

    const maintRes = await app.request('/api/v1/system/maintenance/run', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(maintRes.status).toBe(200);
    const maintJson = (await maintRes.json()) as {
      ok: boolean;
      summary: { trashedPurgedCount: number; triggerSource: string; status: string };
    };
    expect(maintJson.ok).toBe(true);
    expect(maintJson.summary.trashedPurgedCount).toBe(1);
    expect(maintJson.summary.triggerSource).toBe('manual');

    const backupRes = await app.request('/api/v1/system/backups/snapshot', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(backupRes.status).toBe(201);
    const backupJson = (await backupRes.json()) as {
      ok: boolean;
      backup: { id: string; objectKey: string; sha256Checksum: string | null; sizeBytes: number | null; status: string };
    };
    expect(backupJson.ok).toBe(true);
    expect(backupJson.backup.status).toBe('completed');
    expect(backupJson.backup.objectKey).toContain('backups/snapshots/');
    expect((backupJson.backup.sha256Checksum ?? '').length).toBe(64);
    expect((backupJson.backup.sizeBytes ?? 0)).toBeGreaterThan(20);

    const storedObj = await adapters.storage.getObjectRange(
      backupJson.backup.objectKey,
      0,
      Math.max(0, (backupJson.backup.sizeBytes ?? 1) - 1)
    );
    expect(storedObj).not.toBeNull();
    const rawCipherPayload = new TextDecoder().decode(storedObj!);
    expect(rawCipherPayload).toContain('ciphertext');
    expect(rawCipherPayload).not.toContain('GuruUus!2026');

    const listBackupsRes = await app.request('/api/v1/system/backups', {
      headers: { Cookie: ownerCookie },
    });
    expect(listBackupsRes.status).toBe(200);
    const listBackupsJson = (await listBackupsRes.json()) as { items: Array<{ id: string }> };
    expect(listBackupsJson.items.some((item) => item.id === backupJson.backup.id)).toBe(true);
  });

  it('exposes Phase 67 maintenance & backup tools with full AI Copilot Tier 0/2/3 CRUD parity', async () => {
    const env = makeEnv();
    const adapters = createWorkerAdapters(env);
    const store = await createSeededDemoStore(adapters.embeddings, { scryptCost: 1024 });
    const app = createApp({ env, adapters, store });

    const ownerCookie = await loginAs(app, env.APP_BASE_URL, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, env.APP_BASE_URL, '20260801', 'Siswa8A!2026');

    const studentToolsRes = await app.request('/api/v1/ai/tools', {
      headers: { Cookie: studentCookie },
    });
    expect(studentToolsRes.status).toBe(403);

    const ownerToolsRes = await app.request('/api/v1/ai/tools', {
      headers: { Cookie: ownerCookie },
    });
    expect(ownerToolsRes.status).toBe(200);
    const toolsJson = (await ownerToolsRes.json()) as { tools: Array<{ name: string; tier: number }> };
    expect(toolsJson.tools.some((t) => t.name === 'get_maintenance_backup_status' && t.tier === 0)).toBe(true);
    expect(toolsJson.tools.some((t) => t.name === 'run_maintenance_sweep' && t.tier === 2)).toBe(true);
    expect(toolsJson.tools.some((t) => t.name === 'create_workspace_backup_snapshot' && t.tier === 2)).toBe(true);

    // Natural language Tier 0 read
    const tier0Res = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Cek jadwal pembersihan dan status cadangan data' }),
    });
    expect(tier0Res.status).toBe(200);
    const tier0Json = (await tier0Res.json()) as { toolName: string; reply: string };
    expect(tier0Json.toolName).toBe('get_maintenance_backup_status');

    // Natural language Tier 2 confirmation -> create_workspace_backup_snapshot
    const tier2AskRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Cadangkan data sekarang' }),
    });
    expect(tier2AskRes.status).toBe(202);
    const tier2AskJson = (await tier2AskRes.json()) as {
      tier: number;
      toolName: string;
      workflow: { id: string } | null;
    };
    expect(tier2AskJson.tier).toBe(2);
    expect(tier2AskJson.toolName).toBe('create_workspace_backup_snapshot');
    expect(tier2AskJson.workflow?.id).toBeDefined();

    const confirmRes = await app.request(
      `/api/v1/ai/workflows/${tier2AskJson.workflow!.id}/confirm`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
        body: JSON.stringify({ decision: 'approve' }),
      }
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = (await confirmRes.json()) as { workflow: { status: string } };
    expect(confirmJson.workflow.status).toBe('completed');

    // Tier 3 hard block verification
    const tier3Res = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Jalankan raw_sql sekarang', requestedTool: 'raw_sql' }),
    });
    expect(tier3Res.status).toBe(403);
    const tier3Json = (await tier3Res.json()) as { code: string };
    expect(tier3Json.code).toBe('AI_TIER3_FORBIDDEN');
  });
});
