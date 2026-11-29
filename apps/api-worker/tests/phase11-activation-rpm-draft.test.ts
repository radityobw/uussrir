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
import { parseEnv, validateStandardizedRpmContent } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore, DEMO_WORKSPACE_ID } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase11Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase11-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase11-master-key-32-chars-minimum-len',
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

  async function loginAs(identifier: string, password: string): Promise<Response> {
    return app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
  }

  return { app, store, loginAs };
}

describe('Phase 11 Gate: Student Account Activation Flow & AI RPM Draft with Active Material Citations', () => {
  it('generates standardized RPM draft citing active materials, excludes soft-deleted materials, logs audit event, and blocks students', async () => {
    const { app, store, loginAs } = await buildPhase11Harness();
    const ownerRes = await loginAs('uussrir', 'GuruUus!2026');
    const ownerCookie = (ownerRes.headers.get('set-cookie') ?? '').split(';')[0];
    const stuRes = await loginAs('20260801', 'Siswa8A!2026');
    const stuCookie = (stuRes.headers.get('set-cookie') ?? '').split(';')[0];

    // Student blocked (403)
    const denied = await app.request('/api/v1/rpms/ai-draft', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: stuCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: 'Masjid Agung Banten', gradeLevel: '8', semester: '1' }),
    });
    expect(denied.status).toBe(403);

    // Create an extra material, index it, and move it to Trash so it must never be cited
    const trashedMatRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'SECRET_TRASHED_MATERIAL_BANTEN',
        subject: 'Bahasa Inggris',
        description: 'Trashed item',
        contentText: 'Masjid Agung Banten secret deleted corpus that must never appear in AI RPM citations.',
        visibility: 'private',
      }),
    });
    const trashedMat = (await trashedMatRes.json()) as { material: { id: string } };
    await store.replaceMaterialChunks(DEMO_WORKSPACE_ID, trashedMat.material.id, [
      { chunkIndex: 0, pageNumber: 1, content: 'SECRET_TRASHED_MATERIAL_BANTEN', embeddingJson: new Array(128).fill(0.1) },
    ]);
    await app.request(`/api/v1/materials/${trashedMat.material.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });

    const draftRes = await app.request('/api/v1/rpms/ai-draft', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: 'Descriptive Text Masjid Agung Banten',
        gradeLevel: '8',
        semester: '1',
        className: '8A',
        durationMinutes: 80,
      }),
    });
    expect(draftRes.status).toBe(200);
    const draftRaw = await draftRes.text();
    expect(draftRaw).not.toContain('SECRET_TRASHED_MATERIAL_BANTEN');

    const draftData = JSON.parse(draftRaw) as {
      title: string;
      draftContent: Record<string, unknown>;
      citations: Array<{ materialId: string; title: string }>;
    };
    expect(draftData.citations.length).toBeGreaterThan(0);
    expect(draftData.citations.some((c) => c.title.includes('Masjid Agung Banten'))).toBe(true);

    const stdIssues = validateStandardizedRpmContent(
      draftData.draftContent as Parameters<typeof validateStandardizedRpmContent>[0]
    );
    expect(stdIssues).toHaveLength(0);

    const logsRes = await app.request('/api/v1/audit-logs', { headers: { Cookie: ownerCookie } });
    expect(logsRes.status).toBe(200);
    const logs = (await logsRes.json()) as { items: Array<{ action: string }> };
    expect(logs.items.some((l) => l.action === 'RPM_AI_DRAFT_GENERATED')).toBe(true);
  });

  it('completes full UU PDP student activation flow after parental consent, allows NIS login, and blocks token replay', async () => {
    const { app, store, loginAs } = await buildPhase11Harness();
    const ownerRes = await loginAs('uussrir', 'GuruUus!2026');
    const ownerCookie = (ownerRes.headers.get('set-cookie') ?? '').split(';')[0];

    const students = await store.listActiveStudents(DEMO_WORKSPACE_ID);
    const dimas = students.find((s) => s.studentCode === '20260803')!;

    // Grant parental consent first
    const consentRes = await app.request(`/api/v1/students/${dimas.id}/consents`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consentType: 'account_activation',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Rina Marlina',
        guardianRelation: 'Ibu Kandung',
      }),
    });
    expect(consentRes.status).toBe(201);

    // Issue single-use 72h activation token
    const issueRes = await app.request(`/api/v1/students/${dimas.id}/issue-activation`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(issueRes.status).toBe(200);
    const { activationToken } = (await issueRes.json()) as { activationToken: string };

    // Activate account as student
    const actRes = await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'DimasAktif!2027' }),
    });
    expect(actRes.status).toBe(200);
    const actBody = (await actRes.json()) as { activated: boolean; username: string };
    expect(actBody.activated).toBe(true);
    expect(actBody.username).toBe('20260803');

    // Login using NIS + newly created password succeeds
    const loginRes = await loginAs('20260803', 'DimasAktif!2027');
    expect(loginRes.status).toBe(200);

    // Replaying same single-use activation token fails with 404
    const replayRes = await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'AnotherPass!2027' }),
    });
    expect(replayRes.status).toBe(404);
  });
});
