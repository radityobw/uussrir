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

async function buildPhase10Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase10-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase10-master-key-32-chars-minimum-len',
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

  async function loginAs(identifier: string, password: string, totpCode?: string): Promise<Response> {
    return app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password, ...(totpCode ? { totpCode } : {}) }),
    });
  }

  return { app, store, loginAs };
}

describe('Phase 10 Gate: Password Change, Student Password Reset, & Single-Use Recovery Code Login', () => {
  it('changes Owner password, revokes other active sessions while keeping the active session, and rejects old password', async () => {
    const { app, loginAs } = await buildPhase10Harness();

    const s1 = await loginAs('uussrir', 'GuruUus!2026');
    const cookie1 = (s1.headers.get('set-cookie') ?? '').split(';')[0];

    const s2 = await loginAs('uussrir', 'GuruUus!2026');
    const cookie2 = (s2.headers.get('set-cookie') ?? '').split(';')[0];

    // Wrong current password -> 401
    const wrongRes = await app.request('/api/v1/auth/change-password', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: cookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'WrongPassword1', newPassword: 'NewStrongPass!2027' }),
    });
    expect(wrongRes.status).toBe(401);

    // Valid password change from session 1
    const okRes = await app.request('/api/v1/auth/change-password', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: cookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'GuruUus!2026', newPassword: 'NewStrongPass!2027' }),
    });
    expect(okRes.status).toBe(200);

    // Current session remains valid, other device session is revoked
    const me1 = await app.request('/api/v1/auth/me', { headers: { Cookie: cookie1 } });
    expect(me1.status).toBe(200);

    const me2 = await app.request('/api/v1/auth/me', { headers: { Cookie: cookie2 } });
    expect(me2.status).toBe(401);

    // Old password rejected, new password accepted
    const oldLogin = await loginAs('uussrir', 'GuruUus!2026');
    expect(oldLogin.status).toBe(401);

    const newLogin = await loginAs('uussrir', 'NewStrongPass!2027');
    expect(newLogin.status).toBe(200);
  });

  it('allows Owner to reset an active student password, revokes old student session, and lets student update their password', async () => {
    const { app, store, loginAs } = await buildPhase10Harness();

    const ownerLogin = await loginAs('uussrir', 'GuruUus!2026');
    const ownerCookie = (ownerLogin.headers.get('set-cookie') ?? '').split(';')[0];

    const stuOldLogin = await loginAs('20260801', 'Siswa8A!2026');
    expect(stuOldLogin.status).toBe(200);
    const stuOldCookie = (stuOldLogin.headers.get('set-cookie') ?? '').split(';')[0];

    const students = await store.listActiveStudents('00000000-0000-4000-8000-000000000010');
    const siti = students.find((s) => s.studentCode === '20260801')!;

    // Reset student password (Teacher only)
    const resetRes = await app.request(`/api/v1/students/${siti.id}/reset-password`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(resetRes.status).toBe(200);
    const resetBody = (await resetRes.json()) as { temporaryPassword: string };
    expect(resetBody.temporaryPassword.length).toBeGreaterThanOrEqual(6);

    // Old student session revoked
    const staleMe = await app.request('/api/v1/auth/me', { headers: { Cookie: stuOldCookie } });
    expect(staleMe.status).toBe(401);

    // Student logs in with temporary password and sets their own password
    const tempLogin = await loginAs('20260801', resetBody.temporaryPassword);
    expect(tempLogin.status).toBe(200);
    const tempCookie = (tempLogin.headers.get('set-cookie') ?? '').split(';')[0];

    const stuChangeRes = await app.request('/api/v1/auth/change-password', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: tempCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: resetBody.temporaryPassword,
        newPassword: 'SitiBaru!2027',
      }),
    });
    expect(stuChangeRes.status).toBe(200);

    const finalStuLogin = await loginAs('20260801', 'SitiBaru!2027');
    expect(finalStuLogin.status).toBe(200);
  });

  it('consumes single-use emergency recovery codes for MFA login and blocks replays', async () => {
    const { app, loginAs } = await buildPhase10Harness();

    const ownerLogin = await loginAs('uussrir', 'GuruUus!2026');
    const ownerCookie = (ownerLogin.headers.get('set-cookie') ?? '').split(';')[0];

    const setupRes = await app.request('/api/v1/auth/mfa/setup', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const { otpauthUri, recoveryCodes } = (await setupRes.json()) as {
      otpauthUri: string;
      recoveryCodes: string[];
    };
    const secret = new URL(otpauthUri).searchParams.get('secret')!;

    await app.request('/api/v1/auth/mfa/verify', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: generateTotpAt(secret, Date.now()) }),
    });

    // First use of emergency recovery code succeeds
    const recLogin1 = await loginAs('uussrir', 'GuruUus!2026', recoveryCodes[0]);
    expect(recLogin1.status).toBe(200);

    // Replaying exact same recovery code fails
    const recLogin2 = await loginAs('uussrir', 'GuruUus!2026', recoveryCodes[0]);
    expect(recLogin2.status).toBe(401);
  });
});
