import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  type AdapterRegistry,
  type CaptchaAdapter,
} from '@uussrir/adapters';
import { hashPassword, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const ORIGIN = 'https://app.uussrir.my.id';

async function buildPhase2Harness(captchaOverride?: CaptchaAdapter) {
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
  const emailAdapter = new MemoryEmailAdapter();

  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: captchaOverride ?? new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: emailAdapter,
    embeddings: new LocalHashEmbeddingAdapter(128),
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

  return { app, adapters, emailAdapter, store, loginAs };
}

describe('Phase 2 Gate: Students, Multi-Year Enrollments, UU PDP Consent, Forms DAG & Safe Export', () => {
  it('enforces UU PDP Pasal 25 parental consent before minor activation, supports NIS login without email, and detects revocation', async () => {
    const { app, emailAdapter, loginAs } = await buildPhase2Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    // Create minor student with optional email
    const stRes = await app.request('/api/v1/students', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: '20260701',
        fullName: 'Dewi Anggraini',
        email: 'wali-dewi@example.test',
        isMinor: true,
      }),
    });
    expect(stRes.status).toBe(201);
    const studentId = ((await stRes.json()) as { student: { id: string } }).student.id;

    // 1. Issuing activation MUST be blocked (403 PARENTAL_CONSENT_REQUIRED) before consent
    const blockedRes = await app.request(`/api/v1/students/${studentId}/issue-activation`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(blockedRes.status).toBe(403);
    expect((await blockedRes.json()).code).toBe('PARENTAL_CONSENT_REQUIRED');

    // 2. Grant consent -> issue activation token -> send email -> revoke consent -> verify activation blocked -> re-grant -> activate
    const consent1Res = await app.request(`/api/v1/students/${studentId}/consents`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consentType: 'account_activation',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Hendra Wijaya',
        guardianRelation: 'Ayah Kandung',
      }),
    });
    expect(consent1Res.status).toBe(201);
    const consent1Id = ((await consent1Res.json()) as { consent: { id: string } }).consent.id;

    const issueRes = await app.request(`/api/v1/students/${studentId}/issue-activation`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(issueRes.status).toBe(200);
    const { activationToken } = (await issueRes.json()) as { activationToken: string };
    expect(emailAdapter.sent.some((m) => m.to === 'wali-dewi@example.test')).toBe(true);

    // Revoking consent mid-flight must block the token
    const revokeRes = await app.request(`/api/v1/consents/${consent1Id}/revoke`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(revokeRes.status).toBe(200);

    const revokedActivate = await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'StudentNew!2026' }),
    });
    expect(revokedActivate.status).toBe(403);
    expect((await revokedActivate.json()).code).toBe('PARENTAL_CONSENT_REQUIRED');

    // Re-grant consent -> activate account -> login via NIS 20260701 without email
    await app.request(`/api/v1/students/${studentId}/consents`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        consentType: 'account_activation',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Hendra Wijaya',
        guardianRelation: 'Ayah Kandung',
      }),
    });

    const okActivate = await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'StudentNew!2026', email: null }),
    });
    expect(okActivate.status).toBe(200);
    expect((await okActivate.json()).username).toBe('20260701');

    const studentCookie = await loginAs('20260701', 'StudentNew!2026');
    const meRes = await app.request('/api/v1/auth/me', { headers: { Cookie: studentCookie } });
    expect(meRes.status).toBe(200);
    expect((await meRes.json()).user.username).toBe('20260701');
  });

  it('preserves multi-year enrollment history on promotion and prevents Student/Class/Announcement IDOR', async () => {
    const { app, loginAs } = await buildPhase2Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    const ay1Res = await app.request('/api/v1/academic-years', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '2025/2026', semester: '2', isActive: false }),
    });
    const ay1Id = ((await ay1Res.json()) as { academicYear: { id: string } }).academicYear.id;

    const ay2Res = await app.request('/api/v1/academic-years', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '2026/2027', semester: '1', isActive: true }),
    });
    const ay2Id = ((await ay2Res.json()) as { academicYear: { id: string } }).academicYear.id;

    const c7aRes = await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay1Id, name: '7A', gradeLevel: '7' }),
    });
    const c7aId = ((await c7aRes.json()) as { cls: { id: string } }).cls.id;

    const c8aRes = await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay2Id, name: '8A', gradeLevel: '8' }),
    });
    const c8aId = ((await c8aRes.json()) as { cls: { id: string } }).cls.id;

    const c8bRes = await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ academicYearId: ay2Id, name: '8B', gradeLevel: '8' }),
    });
    const c8bId = ((await c8bRes.json()) as { cls: { id: string } }).cls.id;

    // Create 2 students: St1 (8A after promotion from 7A) and St2 (8B)
    const st1Res = await app.request('/api/v1/students', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: '20260801',
        fullName: 'Budi Santoso',
        isMinor: false,
        classId: c7aId,
        academicYearId: ay1Id,
      }),
    });
    const st1Id = ((await st1Res.json()) as { student: { id: string } }).student.id;

    await app.request(`/api/v1/students/${st1Id}/promote`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetClassId: c8aId, targetAcademicYearId: ay2Id }),
    });

    const st2Res = await app.request('/api/v1/students', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: '20260802',
        fullName: 'Citra Kirana',
        isMinor: false,
        classId: c8bId,
        academicYearId: ay2Id,
      }),
    });
    const st2Id = ((await st2Res.json()) as { student: { id: string } }).student.id;

    // Issue activation for St1 (adult/non-minor skips consent requirement here) and log in
    const actRes = await app.request(`/api/v1/students/${st1Id}/issue-activation`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    const { activationToken } = (await actRes.json()) as { activationToken: string };
    await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'BudiPass!2026' }),
    });
    const st1Cookie = await loginAs('20260801', 'BudiPass!2026');

    // Create announcements for 8A and 8B
    await app.request('/api/v1/announcements', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: c8aId, title: '8A Reading Task', body: 'Read page 12.' }),
    });
    await app.request('/api/v1/announcements', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: c8bId, title: '8B Secret Quiz', body: 'Quiz tomorrow.' }),
    });

    // St1 sees historical 7A (promoted) + current 8A (active) and ONLY 8A announcements
    const overviewRes = await app.request('/api/v1/student/overview', {
      headers: { Cookie: st1Cookie },
    });
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      enrollments: Array<{ className: string; status: string }>;
      announcements: Array<{ title: string }>;
    };
    expect(overview.enrollments.some((e) => e.className === '7A' && e.status === 'promoted')).toBe(true);
    expect(overview.enrollments.some((e) => e.className === '8A' && e.status === 'active')).toBe(true);
    expect(overview.announcements.map((a) => a.title)).toContain('8A Reading Task');
    expect(overview.announcements.map((a) => a.title)).not.toContain('8B Secret Quiz');

    // Anti-IDOR checks: St1 CANNOT read St2 profile, 8B roster, or 8B announcements
    expect((await app.request(`/api/v1/students/${st2Id}`, { headers: { Cookie: st1Cookie } })).status).toBe(403);
    expect((await app.request(`/api/v1/classes/${c8bId}/roster`, { headers: { Cookie: st1Cookie } })).status).toBe(403);
    expect(
      (await app.request(`/api/v1/announcements?classId=${c8bId}`, { headers: { Cookie: st1Cookie } })).status
    ).toBe(403);
  });

  it('rejects conditional DAG cycles, handles hidden required fields, enforces Captcha & quota, provisions student, and sanitizes CSV/XLS exports', async () => {
    const captcha: CaptchaAdapter = {
      async verifyToken(token) {
        return token === 'valid-captcha-token'
          ? { valid: true }
          : { valid: false, reason: 'Bot token rejected' };
      },
    };
    const { app, store, loginAs } = await buildPhase2Harness(captcha);
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    // 1. Reject cyclic conditional logic DAG (422 FORM_CONDITIONAL_CYCLE)
    const cycleRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Cyclic Form',
        purpose: 'survey',
        status: 'published',
        schema: {
          requireParentalConsent: false,
          fields: [
            {
              id: 'q1',
              label: 'Question 1',
              type: 'short_text',
              required: false,
              visibleWhen: { sourceFieldId: 'q2', operator: 'is_filled' },
            },
            {
              id: 'q2',
              label: 'Question 2',
              type: 'short_text',
              required: false,
              visibleWhen: { sourceFieldId: 'q1', operator: 'is_filled' },
            },
          ],
        },
      }),
    });
    expect(cycleRes.status).toBe(422);
    expect((await cycleRes.json()).code).toBe('FORM_CONDITIONAL_CYCLE');

    // 2. Create valid Registration form with conditional branch + maxSubmissions = 1 + Parental Consent
    const formRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'PPDB English Club',
        purpose: 'registration',
        status: 'published',
        maxSubmissions: 1,
        schema: {
          requireParentalConsent: true,
          fields: [
            { id: 'studentCode', label: 'NIS', type: 'short_text', required: true },
            { id: 'fullName', label: 'Nama', type: 'short_text', required: true },
            { id: 'hasLaptop', label: 'Punya Laptop?', type: 'dropdown', required: true, options: ['Ya', 'Tidak'] },
            {
              id: 'laptopModel',
              label: 'Merk Laptop',
              type: 'short_text',
              required: true,
              visibleWhen: { sourceFieldId: 'hasLaptop', operator: 'equals', value: 'Ya' },
            },
          ],
        },
      }),
    });
    expect(formRes.status).toBe(201);
    const formId = ((await formRes.json()) as { form: { id: string } }).form.id;

    // Create access-code protected share link
    const linkRes = await app.request(`/api/v1/forms/${formId}/share-links`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessCode: 'JOIN-EC-2026' }),
    });
    expect(linkRes.status).toBe(201);
    const { token } = (await linkRes.json()) as { token: string };

    // Rate-limit brute-force on invalid access code (5 failures allowed, 6th returns 429)
    for (let i = 0; i < 5; i++) {
      const badCode = await app.request(`/api/v1/public/forms/${token}`, {
        headers: { 'x-access-code': 'WRONG' },
      });
      expect(badCode.status).toBe(403);
    }
    const throttled = await app.request(`/api/v1/public/forms/${token}`, {
      headers: { 'x-access-code': 'JOIN-EC-2026' },
    });
    expect(throttled.status).toBe(429);

    // Captcha rejection check on submit
    const badCaptcha = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        captchaToken: 'bot-token',
        accessCode: 'JOIN-EC-2026',
        answers: { studentCode: '20260901', fullName: '=CMD|"/C calc"!A0', hasLaptop: 'Tidak' },
        consent: { guardianName: 'Suharto', guardianRelation: 'Ayah', agreed: true },
      }),
    });
    expect(badCaptcha.status).toBe(403);
    expect((await badCaptcha.json()).code).toBe('CAPTCHA_FAILED');

    // Valid submit: hasLaptop="Tidak" omits required laptopModel cleanly + formula payload preserved safely until export
    const okSubmit = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        captchaToken: 'valid-captcha-token',
        accessCode: 'JOIN-EC-2026',
        answers: {
          studentCode: '20260901',
          fullName: '=CMD|"/C calc"!A0',
          hasLaptop: 'Tidak',
          laptopModel: 'ShouldBeStrippedBecauseHidden',
        },
        consent: { guardianName: 'Ibu Sari', guardianRelation: 'Ibu', agreed: true },
      }),
    });
    expect(okSubmit.status).toBe(201);
    const { submissionId } = (await okSubmit.json()) as { submissionId: string };

    // Quota limit (maxSubmissions = 1) blocks second submission
    const quotaHit = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        captchaToken: 'valid-captcha-token',
        accessCode: 'JOIN-EC-2026',
        answers: { studentCode: '20260902', fullName: 'Second Student', hasLaptop: 'Tidak' },
        consent: { guardianName: 'Bapak Adi', guardianRelation: 'Ayah', agreed: true },
      }),
    });
    expect(quotaHit.status).toBe(409);
    expect((await quotaHit.json()).code).toBe('FORM_QUOTA_EXCEEDED');

    // Approve registration -> auto-provisions student + granted parental consent
    const approveRes = await app.request(`/api/v1/forms/${formId}/submissions/${submissionId}/approve`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(approveRes.status).toBe(200);
    const { provisionedStudentId } = (await approveRes.json()) as { provisionedStudentId: string };
    expect(await store.hasGrantedConsent(WS_ID, provisionedStudentId, 'account_activation')).toBe(true);

    // Exports (CSV + Excel XML) neutralize dangerous formula prefixes AND strip hidden laptopModel value
    const csvRes = await app.request(`/api/v1/forms/${formId}/export?format=csv`, {
      headers: { Cookie: ownerCookie },
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain("'=CMD|\"\"/C calc\"\"!A0");
    expect(csvText).not.toContain('ShouldBeStrippedBecauseHidden');

    const xlsRes = await app.request(`/api/v1/forms/${formId}/export?format=xlsx`, {
      headers: { Cookie: ownerCookie },
    });
    expect(xlsRes.status).toBe(200);
    const xlsText = await xlsRes.text();
    expect(xlsText).toContain('<Data ss:Type="String">&apos;=CMD|&quot;/C calc&quot;!A0</Data>');
  });
});
