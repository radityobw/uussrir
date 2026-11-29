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
import { computePkceS256Challenge, hashPassword, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const ORIGIN = 'https://app.uussrir.my.id';

async function buildPhase6Harness() {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: 'test-master-key-32-chars-minimum-len',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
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
    studentCode: '20260601',
    fullName: 'Dewi Anggraini',
    email: null,
    guardianName: 'Hendra Anggraini',
    guardianContact: '081211112222',
    isMinor: true,
  });
  await store.grantConsent({
    workspaceId: WS_ID,
    studentId: studentProfile.id,
    consentType: 'account_activation',
    policyVersion: 'v1.0-uupdp',
    guardianName: 'Hendra Anggraini',
    guardianRelation: 'Ayah Kandung',
  });
  await store.activateStudentUserAccount({
    workspaceId: WS_ID,
    studentId: studentProfile.id,
    passwordHash: studentHash,
  });

  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return res.headers.get('set-cookie')?.split(';')[0] ?? '';
  }

  return { app, loginAs };
}

describe('Phase 6 Gate (v2.0): Dual-Auth PKCE S256 / Bearer Session & Optimistic Offline Sync Conflict Resolution', () => {
  it('issues one-time PKCE S256 authorization codes, exchanges for Bearer access tokens, blocks replays, and revokes on logout', async () => {
    const { app, loginAs } = await buildPhase6Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    const verifier = 'uussrir-mobile-pkce-verifier-2026-serang-english-workspace-998877';
    const challenge = computePkceS256Challenge(verifier);

    const chalRes = await app.request('/api/v1/auth/pkce/challenge', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ codeChallenge: challenge, deviceLabel: 'Tablet Android Ibu Uus' }),
    });
    expect(chalRes.status).toBe(201);
    const { authCode } = (await chalRes.json()) as { authCode: string };

    // Wrong verifier fails with 401 and consumes one-time code
    const wrongExchange = await app.request('/api/v1/auth/pkce/exchange', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authCode,
        codeVerifier: 'wrong-verifier-with-minimum-forty-three-characters-length',
      }),
    });
    expect(wrongExchange.status).toBe(401);

    // Issue fresh code and exchange with valid verifier
    const chalRes2 = await app.request('/api/v1/auth/pkce/challenge', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ codeChallenge: challenge, deviceLabel: 'Laptop Rumah' }),
    });
    const { authCode: authCode2 } = (await chalRes2.json()) as { authCode: string };

    const okExchange = await app.request('/api/v1/auth/pkce/exchange', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ authCode: authCode2, codeVerifier: verifier }),
    });
    expect(okExchange.status).toBe(200);
    const tokenBody = (await okExchange.json()) as { accessToken: string; tokenType: string };
    expect(tokenBody.tokenType).toBe('Bearer');
    expect(tokenBody.accessToken.length).toBeGreaterThanOrEqual(32);

    // Replaying authCode2 fails
    const replayRes = await app.request('/api/v1/auth/pkce/exchange', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ authCode: authCode2, codeVerifier: verifier }),
    });
    expect(replayRes.status).toBe(401);

    // Bearer token works across protected endpoints
    const meRes = await app.request('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${tokenBody.accessToken}` },
    });
    expect(meRes.status).toBe(200);

    // Logout using Bearer token revokes the token immediately
    const logoutRes = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${tokenBody.accessToken}` },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await app.request('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${tokenBody.accessToken}` },
    });
    expect(afterLogout.status).toBe(401);
  });

  it('tracks optimistic versions on offline sync push and resolves stale version conflicts via server_wins or client_wins', async () => {
    const { app, loginAs } = await buildPhase6Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    const push1 = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mutations: [
          {
            entityType: 'rpm',
            entityId: 'rpm-8a-01',
            baseVersion: 0,
            title: 'RPM 01 - Versi Kantor Sekolah',
            contentSummary: 'Tujuan belajar teks deskriptif bagian 1.',
          },
        ],
      }),
    });
    expect(push1.status).toBe(200);
    const p1Json = (await push1.json()) as { applied: Array<{ version: number }>; conflicts: unknown[] };
    expect(p1Json.conflicts).toHaveLength(0);
    expect(p1Json.applied[0].version).toBe(1);

    // Second device sends stale baseVersion=0 -> returns conflict without overwriting server v1
    const stalePush = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mutations: [
          {
            entityType: 'rpm',
            entityId: 'rpm-8a-01',
            baseVersion: 0,
            resolution: 'fail_on_conflict',
            title: 'RPM 01 - Versi HP Offline',
            contentSummary: 'Edit offline saat sinyal hilang.',
          },
        ],
      }),
    });
    expect(stalePush.status).toBe(200);
    const staleJson = (await stalePush.json()) as {
      applied: unknown[];
      conflicts: Array<{ serverVersion: number; serverSnapshot: { title: string } }>;
    };
    expect(staleJson.applied).toHaveLength(0);
    expect(staleJson.conflicts).toHaveLength(1);
    expect(staleJson.conflicts[0].serverVersion).toBe(1);
    expect(staleJson.conflicts[0].serverSnapshot.title).toBe('RPM 01 - Versi Kantor Sekolah');

    // Resolve with server_wins leaves version=1
    const keepServer = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mutations: [
          {
            entityType: 'rpm',
            entityId: 'rpm-8a-01',
            baseVersion: 0,
            resolution: 'server_wins',
            title: 'RPM 01 - Versi HP Offline',
          },
        ],
      }),
    });
    expect(((await keepServer.json()) as { resolved: Array<{ version: number }> }).resolved[0].version).toBe(1);

    // Resolve with client_wins applies change and increments version to 2
    const clientWins = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mutations: [
          {
            entityType: 'rpm',
            entityId: 'rpm-8a-01',
            baseVersion: 0,
            resolution: 'client_wins',
            title: 'RPM 01 - Versi HP Offline Terpilih',
            contentSummary: 'Dipilih oleh Ibu Uus.',
          },
        ],
      }),
    });
    const cwJson = (await clientWins.json()) as { applied: Array<{ version: number; title: string }> };
    expect(cwJson.applied[0].version).toBe(2);
    expect(cwJson.applied[0].title).toBe('RPM 01 - Versi HP Offline Terpilih');
  });

  it('enforces Owner-only access on /api/v1/sync/* routes (student role rejected 403)', async () => {
    const { app, loginAs } = await buildPhase6Harness();
    const studentCookie = await loginAs('20260601', 'StudentPass!2026');

    const statusRes = await app.request('/api/v1/sync/status', {
      headers: { Cookie: studentCookie },
    });
    expect(statusRes.status).toBe(403);

    const pushRes = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mutations: [{ entityType: 'material', entityId: 'm1', baseVersion: 0, title: 'Intruder' }],
      }),
    });
    expect(pushRes.status).toBe(403);
  });
});
