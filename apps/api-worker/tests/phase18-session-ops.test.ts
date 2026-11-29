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
import { generateTotpAt, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase18Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase18-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase18-master-key-32-chars-minimum-len',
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

function walkTypeScriptFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTypeScriptFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('Phase 18 Gate: Multi-Device Session Control, MFA Audit Log & Production Runtime Parity', () => {
  it('revokes other active sessions for both Owner and Student while preserving current session', async () => {
    const { app, loginAs } = await buildPhase18Harness();

    const ownerCookie1 = await loginAs('uussrir', 'GuruUus!2026');
    const ownerCookie2 = await loginAs('uussrir', 'GuruUus!2026');

    const revokeOwnerRes = await app.request('/api/v1/auth/logout-other-sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(revokeOwnerRes.status).toBe(200);
    expect(revokeOwnerRes.headers.get('cache-control')).toBe('no-store');
    const revokeOwnerBody = (await revokeOwnerRes.json()) as {
      ok: boolean;
      revokedOtherSessions: boolean;
    };
    expect(revokeOwnerBody).toEqual({ ok: true, revokedOtherSessions: true });

    const meOwner1 = await app.request('/api/v1/auth/me', { headers: { Cookie: ownerCookie1 } });
    const meOwner2 = await app.request('/api/v1/auth/me', { headers: { Cookie: ownerCookie2 } });
    expect(meOwner1.status).toBe(200);
    expect(meOwner2.status).toBe(401);

    const logsRes = await app.request('/api/v1/audit-logs', { headers: { Cookie: ownerCookie1 } });
    expect(logsRes.status).toBe(200);
    const logsBody = (await logsRes.json()) as { items: Array<{ action: string }> };
    expect(logsBody.items.some((item) => item.action === 'OTHER_SESSIONS_REVOKED')).toBe(true);

    // Student multi-device session revocation
    const stuCookie1 = await loginAs('20260801', 'Siswa8A!2026');
    const stuCookie2 = await loginAs('20260801', 'Siswa8A!2026');

    const revokeStuRes = await app.request('/api/v1/auth/logout-other-sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: stuCookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(revokeStuRes.status).toBe(200);

    const meStu1 = await app.request('/api/v1/auth/me', { headers: { Cookie: stuCookie1 } });
    const meStu2 = await app.request('/api/v1/auth/me', { headers: { Cookie: stuCookie2 } });
    expect(meStu1.status).toBe(200);
    expect(meStu2.status).toBe(401);
  });

  it('appends MFA_ENABLED audit event when Owner verifies 2-step authenticator setup', async () => {
    const { app, loginAs } = await buildPhase18Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const setupRes = await app.request('/api/v1/auth/mfa/setup', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(setupRes.status).toBe(200);
    const setupBody = (await setupRes.json()) as { otpauthUri: string };
    const secret = new URL(setupBody.otpauthUri).searchParams.get('secret') ?? '';
    expect(secret.length).toBeGreaterThan(8);

    const totpCode = generateTotpAt(secret, Date.now());
    const verifyRes = await app.request('/api/v1/auth/mfa/verify', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: totpCode }),
    });
    expect(verifyRes.status).toBe(200);

    const logsRes = await app.request('/api/v1/audit-logs', { headers: { Cookie: ownerCookie } });
    expect(logsRes.status).toBe(200);
    const logsBody = (await logsRes.json()) as { items: Array<{ action: string }> };
    expect(logsBody.items.some((item) => item.action === 'MFA_ENABLED')).toBe(true);
  });

  it('verifies Docker Postgres parity, graceful shutdown hooks, and 100% Indonesian audit action translations', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const compose = fs.readFileSync(path.join(repoRoot, 'infra', 'docker', 'docker-compose.yml'), 'utf8');
    const apiIndex = fs.readFileSync(path.join(repoRoot, 'apps', 'api-worker', 'src', 'index.ts'), 'utf8');
    const settingsUi = fs.readFileSync(
      path.join(repoRoot, 'apps', 'web', 'src', 'components', 'AccountSettingsView.tsx'),
      'utf8'
    );

    expect(compose).toContain('STORE_DRIVER: postgres');
    expect(compose).toContain('restart: unless-stopped');
    expect(compose).toContain('condition: service_healthy');

    expect(apiIndex).toContain('SIGTERM');
    expect(apiIndex).toContain('SIGINT');

    const backendFiles = walkTypeScriptFiles(path.join(repoRoot, 'apps', 'api-worker', 'src'));
    const backendActions = new Set<string>();
    for (const file of backendFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const match of content.matchAll(/action:\s*'([A-Z0-9_]+)'/g)) {
        if (match[1]) backendActions.add(match[1]);
      }
    }

    expect(backendActions.size).toBeGreaterThanOrEqual(25);
    for (const action of backendActions) {
      expect(settingsUi).toContain(`case '${action}':`);
    }
  });
});
