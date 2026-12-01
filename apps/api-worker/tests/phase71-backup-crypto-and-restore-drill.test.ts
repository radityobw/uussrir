import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkerAdapters } from '@uussrir/adapters/worker';
import { parseEnv } from '@uussrir/validators';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function makeEnv() {
  return parseEnv({
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://app.uussrir.my.id/api/v1/local-storage',
    AUTH_SECRET: createHash('sha256').update('phase71-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase71-master-key').digest('hex'),
    STORE_DRIVER: 'memory',
    STORAGE_DRIVER: 'memory',
  });
}

async function loginAs(app: ReturnType<typeof createApp>, identifier: string, password: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://app.uussrir.my.id' },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}

describe('Phase 71: Authenticated AES-256-GCM Backup Encryption & Restore Verification Drill', () => {
  it('encrypts and decrypts backup archives via backup-crypto.mjs without OpenSSL AEAD failure and rejects wrong passphrase or tampering', () => {
    const cryptoScript = path.join(ROOT_DIR, 'infra', 'scripts', 'backup-crypto.mjs');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uussrir-p71-'));
    try {
      const plainPath = path.join(tmpDir, 'sample.dump');
      const encPath = path.join(tmpDir, 'sample.dump.enc');
      const decPath = path.join(tmpDir, 'sample.restored.dump');
      const sourceBytes = Buffer.from('PGDMP-UUS-TEST-SNAPSHOT-PAYLOAD-2026', 'utf8');
      fs.writeFileSync(plainPath, sourceBytes);

      const goodEnv = { ...process.env, UUSS_PASS: 'SuperStrongPassphrase2026!' };
      execFileSync(process.execPath, [cryptoScript, 'encrypt', plainPath, encPath], { env: goodEnv });
      const encrypted = fs.readFileSync(encPath);
      expect(encrypted.subarray(0, 4).toString('ascii')).toBe('UUS1');
      expect(encrypted.length).toBeGreaterThan(48);
      expect(encrypted.includes(sourceBytes)).toBe(false);

      execFileSync(process.execPath, [cryptoScript, 'decrypt', encPath, decPath], { env: goodEnv });
      expect(fs.readFileSync(decPath).equals(sourceBytes)).toBe(true);

      // Wrong passphrase fails
      const badEnv = { ...process.env, UUSS_PASS: 'WrongPassphrase999!' };
      expect(() =>
        execFileSync(process.execPath, [cryptoScript, 'decrypt', encPath, decPath], { env: badEnv, stdio: 'pipe' })
      ).toThrow();

      // Tampered ciphertext fails GCM auth tag check
      const tampered = Buffer.from(encrypted);
      tampered[tampered.length - 1] ^= 0xff;
      const tamperedPath = path.join(tmpDir, 'tampered.enc');
      fs.writeFileSync(tamperedPath, tampered);
      expect(() =>
        execFileSync(process.execPath, [cryptoScript, 'decrypt', tamperedPath, decPath], {
          env: goodEnv,
          stdio: 'pipe',
        })
      ).toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const shSrc = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'scripts', 'backup-pg.sh'), 'utf8');
    const psSrc = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'scripts', 'backup-pg.ps1'), 'utf8');
    const wfSrc = fs.readFileSync(path.join(ROOT_DIR, '.github', 'workflows', 'backup-postgres.yml'), 'utf8');
    expect(shSrc).toContain('backup-crypto.mjs');
    expect(shSrc).not.toContain('openssl enc -aes-256-gcm');
    expect(psSrc).toContain('backup-crypto.mjs');
    expect(psSrc).not.toContain('openssl enc -aes-256-gcm');
    expect(wfSrc).toContain('actions/setup-node@v4');
    expect(wfSrc).toContain('uussrir-files');
  });

  it('verifies backup restore drill via Owner API and AI Copilot verify_backup_restore tool, updating restoreVerifiedAt', async () => {
    const env = makeEnv();
    const adapters = createWorkerAdapters(env);
    const store = await createSeededDemoStore(adapters.embeddings, { scryptCost: 1024 });
    const app = createApp({ env, adapters, store });

    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const createRes = await app.request('/api/v1/system/backups/snapshot', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(createRes.status).toBe(201);
    const { backup } = (await createRes.json()) as {
      backup: { id: string; restoreVerifiedAt: string | null };
    };
    expect(backup.restoreVerifiedAt).toBeNull();

    const studentVerify = await app.request(`/api/v1/system/backups/${backup.id}/verify-restore`, {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: studentCookie },
    });
    expect(studentVerify.status).toBe(403);

    const verifyRes = await app.request(`/api/v1/system/backups/${backup.id}/verify-restore`, {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      ok: boolean;
      verified: boolean;
      checksumMatched: boolean;
      backup: { restoreVerifiedAt: string | null };
      counts: { materials: number };
    };
    expect(verifyJson.ok).toBe(true);
    expect(verifyJson.verified).toBe(true);
    expect(verifyJson.checksumMatched).toBe(true);
    expect(verifyJson.backup.restoreVerifiedAt).not.toBeNull();
    expect(verifyJson.counts.materials).toBeGreaterThan(0);

    const aiRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Uji pemulihan cadangan data terbaru' }),
    });
    expect(aiRes.status).toBe(200);
    const aiJson = (await aiRes.json()) as { toolName: string; reply: string };
    expect(aiJson.toolName).toBe('verify_backup_restore');
    expect(aiJson.reply).toContain('Uji dekripsi');
  });
});
