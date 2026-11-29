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
import { generateTotpAt, hashPassword, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const ORIGIN = 'https://app.uussrir.my.id';

async function buildPhase8Harness() {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: 'test-master-key-32-chars-minimum-len',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
    AI_DAILY_DEFAULT_BUDGET_USD: '4.0',
  });

  const ownerHash = await hashPassword('OwnerPass!2026');
  const studentHash = await hashPassword('StudentPass!2026');

  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
    aiGateway: new SafeRuleBasedAIGateway(),
  };

  const store = createInMemoryWorkspaceStore([
    {
      id: '00000000-0000-4000-8000-000000000001',
      workspaceId: WS_ID,
      role: 'owner',
      username: 'uussrir',
      email: 'uus@uussrir.my.id',
      displayName: 'Uus Sri Rahayuningsih, S.Pd.',
      passwordHash: ownerHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
    },
  ]);

  const studentProfile = await store.createStudentProfile({
    workspaceId: WS_ID,
    studentCode: '20260901',
    fullName: 'Citra Dewi',
    email: null,
    guardianName: 'Dewi Rahmawati',
    guardianContact: '081299990000',
    isMinor: true,
  });
  await store.grantConsent({
    workspaceId: WS_ID,
    studentId: studentProfile.id,
    consentType: 'account_activation',
    policyVersion: 'v1.0-uupdp',
    guardianName: 'Dewi Rahmawati',
    guardianRelation: 'Ibu Kandung',
  });
  await store.activateStudentUserAccount({
    workspaceId: WS_ID,
    studentId: studentProfile.id,
    passwordHash: studentHash,
  });

  // Also create a pending-consent student to verify dashboard pendingConsentStudents count
  await store.createStudentProfile({
    workspaceId: WS_ID,
    studentCode: '20260902',
    fullName: 'Dimas Pratama',
    email: null,
    guardianName: null,
    guardianContact: null,
    isMinor: true,
  });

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

describe('Phase 8 Release Gate: Live Dashboard Summary (deleted_at IS NULL) & Owner 2-Step MFA UI Flow', () => {
  it('returns accurate live workspace counts on GET /api/v1/dashboard/summary, excludes trashed items, and blocks students', async () => {
    const { app, loginAs } = await buildPhase8Harness();
    const ownerRes = await loginAs('uussrir', 'OwnerPass!2026');
    const ownerCookie = (ownerRes.headers.get('set-cookie') ?? '').split(';')[0];
    const stuRes = await loginAs('20260901', 'StudentPass!2026');
    const studentCookie = (stuRes.headers.get('set-cookie') ?? '').split(';')[0];

    // Student blocked (403)
    const deniedRes = await app.request('/api/v1/dashboard/summary', {
      headers: { Cookie: studentCookie },
    });
    expect(deniedRes.status).toBe(403);

    // Create 2 materials then soft-delete 1 to Trash
    const m1 = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Materi Aktif Kelas 8',
        subject: 'Bahasa Inggris',
        description: 'Aktif',
        contentText: 'Narrative text guide.',
        visibility: 'public',
      }),
    });
    expect(m1.status).toBe(201);

    const m2 = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Materi Dihapus',
        subject: 'Bahasa Inggris',
        description: 'Trashed',
        contentText: 'Old draft',
        visibility: 'private',
      }),
    });
    const m2Json = (await m2.json()) as { material: { id: string } };
    await app.request(`/api/v1/materials/${m2Json.material.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });

    const summaryRes = await app.request('/api/v1/dashboard/summary', {
      headers: { Cookie: ownerCookie },
    });
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as {
      counts: {
        activeMaterials: number;
        publicMaterials: number;
        activeStudents: number;
        pendingConsentStudents: number;
        trashItems: number;
      };
      aiQuota: {
        dailyBudgetUsd: number;
      };
    };

    expect(summary.counts.activeMaterials).toBe(1);
    expect(summary.counts.publicMaterials).toBe(1);
    expect(summary.counts.activeStudents).toBe(2);
    expect(summary.counts.pendingConsentStudents).toBe(1);
    expect(summary.counts.trashItems).toBe(1);
    expect(summary.aiQuota.dailyBudgetUsd).toBe(4.0);
  });

  it('completes Owner 2-step authenticator setup, enforces MFA on subsequent login, and reflects state on /auth/me', async () => {
    const { app, loginAs } = await buildPhase8Harness();
    const ownerRes = await loginAs('uussrir', 'OwnerPass!2026');
    const ownerCookie = (ownerRes.headers.get('set-cookie') ?? '').split(';')[0];

    const setupRes = await app.request('/api/v1/auth/mfa/setup', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(setupRes.status).toBe(200);
    const setupData = (await setupRes.json()) as { otpauthUri: string; recoveryCodes: string[] };
    expect(setupData.recoveryCodes).toHaveLength(10);

    const parsedUri = new URL(setupData.otpauthUri);
    const secret = parsedUri.searchParams.get('secret');
    expect(secret).toBeTruthy();

    const codeNow = generateTotpAt(secret!, Date.now());
    const verifyRes = await app.request('/api/v1/auth/mfa/verify', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: codeNow }),
    });
    expect(verifyRes.status).toBe(200);

    // Next login without code returns 401 MFA_REQUIRED
    const missingCodeLogin = await loginAs('uussrir', 'OwnerPass!2026');
    expect(missingCodeLogin.status).toBe(401);
    const missingBody = (await missingCodeLogin.json()) as { code: string };
    expect(missingBody.code).toBe('MFA_REQUIRED');

    // Login with valid 6-digit code succeeds and /auth/me shows mfaEnabled: true
    const fullLogin = await loginAs('uussrir', 'OwnerPass!2026', generateTotpAt(secret!, Date.now()));
    expect(fullLogin.status).toBe(200);
    const verifiedCookie = (fullLogin.headers.get('set-cookie') ?? '').split(';')[0];

    const meRes = await app.request('/api/v1/auth/me', {
      headers: { Cookie: verifiedCookie },
    });
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as { user: { mfaEnabled: boolean } };
    expect(meData.user.mfaEnabled).toBe(true);
  });
});
