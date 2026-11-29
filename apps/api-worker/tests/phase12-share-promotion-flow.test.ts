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
import { createSeededDemoStore, DEMO_WORKSPACE_ID } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase12Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase12-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase12-master-key-32-chars-minimum-len',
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

  return { app, store, loginAs };
}

describe('Phase 12 Gate: Class-Scoped Materials, Public Share Links, Student Promotion & Consent Revocation', () => {
  it('enforces class-scoped material access and access-code gated public share links until soft delete', async () => {
    const { app, store, loginAs } = await buildPhase12Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const sitiCookie = await loginAs('20260801', 'Siswa8A!2026'); // Kelas 8A
    const budiCookie = await loginAs('20260802', 'Siswa8A!2026'); // Kelas 8B

    const classes = await store.listActiveClasses(DEMO_WORKSPACE_ID);
    const class8A = classes.find((c) => c.name === '8A')!;

    // Owner creates class-scoped material specifically for 8A
    const createRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Latihan Dialog Expressing Opinion 8A',
        subject: 'Bahasa Inggris',
        description: 'Khusus siswa Kelas 8A',
        visibility: 'class',
        classIds: [class8A.id],
        contentText: 'In my opinion, visiting Old Banten is a meaningful learning experience.',
      }),
    });
    expect(createRes.status).toBe(201);
    const { material } = (await createRes.json()) as { material: { id: string } };

    // Siti (8A) can read it; Budi (8B) cannot
    const sitiList = (await (await app.request('/api/v1/materials', { headers: { Cookie: sitiCookie } })).json()) as {
      items: Array<{ id: string }>;
    };
    expect(sitiList.items.some((m) => m.id === material.id)).toBe(true);

    const budiList = (await (await app.request('/api/v1/materials', { headers: { Cookie: budiCookie } })).json()) as {
      items: Array<{ id: string }>;
    };
    expect(budiList.items.some((m) => m.id === material.id)).toBe(false);

    const budiDirect = await app.request(`/api/v1/materials/${material.id}`, { headers: { Cookie: budiCookie } });
    expect(budiDirect.status).toBe(403);

    // Owner creates a code-gated public share link
    const linkRes = await app.request(`/api/v1/materials/${material.id}/share-links`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessCode: 'KELAS8A' }),
    });
    expect(linkRes.status).toBe(201);
    const { token, requiresAccessCode } = (await linkRes.json()) as { token: string; requiresAccessCode: boolean };
    expect(requiresAccessCode).toBe(true);

    // Missing access code -> 403 ACCESS_CODE_REQUIRED
    const gatedRes = await app.request(`/api/v1/public/share/${token}`);
    expect(gatedRes.status).toBe(403);
    expect(((await gatedRes.json()) as { code: string }).code).toBe('ACCESS_CODE_REQUIRED');

    // Valid code -> 200 with full contentText
    const unlockedRes = await app.request(`/api/v1/public/share/${token}`, {
      headers: { 'x-access-code': 'KELAS8A' },
    });
    expect(unlockedRes.status).toBe(200);
    const unlockedBody = (await unlockedRes.json()) as { material: { title: string; contentText: string } };
    expect(unlockedBody.material.title).toBe('Latihan Dialog Expressing Opinion 8A');
    expect(unlockedBody.material.contentText).toContain('meaningful learning experience');

    // Soft-deleting material immediately disables the share link
    const delRes = await app.request(`/api/v1/materials/${material.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delRes.status).toBe(200);

    const afterDeleteRes = await app.request(`/api/v1/public/share/${token}`, {
      headers: { 'x-access-code': 'KELAS8A' },
    });
    expect(afterDeleteRes.status).toBe(404);
  });

  it('preserves multi-year enrollment history on promotion and blocks activation after parental consent revocation', async () => {
    const { app, store, loginAs } = await buildPhase12Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const students = await store.listActiveStudents(DEMO_WORKSPACE_ID);
    const siti = students.find((s) => s.studentCode === '20260801')!;
    const dimas = students.find((s) => s.studentCode === '20260803')!;

    // Create next academic year & Class 9A
    const ayRes = await app.request('/api/v1/academic-years', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '2027/2028', semester: '1', isActive: true }),
    });
    expect(ayRes.status).toBe(201);
    const { academicYear } = (await ayRes.json()) as { academicYear: { id: string } };

    const clsRes = await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: academicYear.id, name: '9A', gradeLevel: '9' }),
    });
    expect(clsRes.status).toBe(201);
    const { cls } = (await clsRes.json()) as { cls: { id: string } };

    // Promote Siti to 9A and confirm both historical 8A and active 9A remain on her record
    const promoteRes = await app.request(`/api/v1/students/${siti.id}/promote`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetClassId: cls.id, targetAcademicYearId: academicYear.id }),
    });
    expect(promoteRes.status).toBe(201);

    const rosterRes = await app.request('/api/v1/students', { headers: { Cookie: ownerCookie } });
    expect(rosterRes.status).toBe(200);
    const roster = (await rosterRes.json()) as {
      items: Array<{ id: string; enrollments: Array<{ className?: string; status: string }> }>;
    };
    const updatedSiti = roster.items.find((item) => item.id === siti.id)!;
    expect(updatedSiti.enrollments.some((e) => e.className === '8A' && e.status === 'promoted')).toBe(true);
    expect(updatedSiti.enrollments.some((e) => e.className === '9A' && e.status === 'active')).toBe(true);

    // Grant account_activation + voice_assessment for Dimas, then revoke account_activation
    const actConsentRes = await app.request(`/api/v1/students/${dimas.id}/consents`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consentType: 'account_activation',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Rina Marlina',
        guardianRelation: 'Ibu Kandung',
      }),
    });
    expect(actConsentRes.status).toBe(201);
    const { consent: actConsent } = (await actConsentRes.json()) as { consent: { id: string } };

    const voiceConsentRes = await app.request(`/api/v1/students/${dimas.id}/consents`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consentType: 'voice_assessment',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Rina Marlina',
        guardianRelation: 'Ibu Kandung',
      }),
    });
    expect(voiceConsentRes.status).toBe(201);

    const listConsentsRes = await app.request(`/api/v1/students/${dimas.id}/consents`, {
      headers: { Cookie: ownerCookie },
    });
    expect(listConsentsRes.status).toBe(200);
    expect(((await listConsentsRes.json()) as { items: Array<{ consentType: string }> }).items.length).toBeGreaterThanOrEqual(2);

    const revokeRes = await app.request(`/api/v1/consents/${actConsent.id}/revoke`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(revokeRes.status).toBe(200);

    // Issuance of activation link must now be blocked (403 PARENTAL_CONSENT_REQUIRED)
    const blockedActivation = await app.request(`/api/v1/students/${dimas.id}/issue-activation`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(blockedActivation.status).toBe(403);
    expect(((await blockedActivation.json()) as { code: string }).code).toBe('PARENTAL_CONSENT_REQUIRED');
  });
});
