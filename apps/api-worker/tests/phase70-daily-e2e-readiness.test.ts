import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createWorkerAdapters } from '@uussrir/adapters/worker';
import { hashPassword, parseEnv } from '@uussrir/validators';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function makeEnv() {
  return parseEnv({
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://app.uussrir.my.id/api/v1/local-storage',
    AUTH_SECRET: createHash('sha256').update('phase70-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase70-master-key').digest('hex'),
    STORE_DRIVER: 'memory',
    STORAGE_DRIVER: 'memory',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
}

describe('Phase 70: Daily Educator End-to-End Flow & Launch Readiness Checklist', () => {
  it('completes fresh-workspace educator journey from academic setup through live grade, backup, and 100% readiness with AI parity', async () => {
    const env = makeEnv();
    const adapters = createWorkerAdapters(env);
    const ownerId = randomUUID();
    const workspaceId = randomUUID();
    const ownerPasswordHash = await hashPassword('GuruUus!2026', { cost: 1024 });
    const store = createInMemoryWorkspaceStore([
      {
        id: ownerId,
        workspaceId,
        role: 'owner',
        username: 'uussrir',
        email: 'uus@uussrir.my.id',
        displayName: 'Uus Sri Rahayuningsih, S.Pd.',
        passwordHash: ownerPasswordHash,
        mfaEnabled: false,
        mfaSecretEnc: null,
        mfaSecretIv: null,
      },
    ]);

    const app = createApp({ env, adapters, store });

    const loginRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
    });
    expect(loginRes.status).toBe(200);
    const ownerCookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];

    // 1. Setup Academic Year + Class + Minor Student + UU PDP Consent
    const ayRes = await app.request('/api/v1/academic-years', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ label: '2026/2027', semester: '1', isActive: true }),
    });
    expect(ayRes.status).toBe(201);
    const { academicYear } = (await ayRes.json()) as { academicYear: { id: string } };

    const clsRes = await app.request('/api/v1/classes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ academicYearId: academicYear.id, name: '8A', gradeLevel: '8' }),
    });
    expect(clsRes.status).toBe(201);
    const { cls } = (await clsRes.json()) as { cls: { id: string } };

    const stuRes = await app.request('/api/v1/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        studentCode: '20260855',
        fullName: 'Nadia Kusuma',
        classId: cls.id,
        academicYearId: academicYear.id,
        guardianName: 'Ibu Ratna Kusuma',
        isMinor: true,
      }),
    });
    expect(stuRes.status).toBe(201);
    const { student } = (await stuRes.json()) as { student: { id: string } };

    const consentRes = await app.request(`/api/v1/students/${student.id}/consents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        consentType: 'account_activation',
        policyVersion: 'v1.0-uupdp',
        guardianName: 'Ibu Ratna Kusuma',
        guardianRelation: 'Ibu',
      }),
    });
    expect(consentRes.status).toBe(201);

    const tokRes = await app.request(`/api/v1/students/${student.id}/issue-activation`, {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(tokRes.status).toBe(200);
    const { activationToken } = (await tokRes.json()) as { activationToken: string };

    const actRes = await app.request(`/api/v1/student/activate/${activationToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({
        password: 'SiswaNadia!2026',
      }),
    });
    expect(actRes.status).toBe(200);
    const { username: studentUsername } = (await actRes.json()) as { username: string };

    const stuLoginRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL },
      body: JSON.stringify({ identifier: studentUsername, password: 'SiswaNadia!2026' }),
    });
    expect(stuLoginRes.status).toBe(200);
    const studentCookie = (stuLoginRes.headers.get('set-cookie') ?? '').split(';')[0];

    // Student cannot read owner launch readiness
    const studentReadinessRes = await app.request('/api/v1/system/readiness', {
      headers: { Cookie: studentCookie },
    });
    expect(studentReadinessRes.status).toBe(403);

    // 2. Publish 1 Public Material & Verify Zero NIP/DOB on /api/v1/public/materials
    const matRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        title: 'Descriptive Text: Historical Banten',
        subject: 'Bahasa Inggris',
        description: 'Ringkasan teks deskriptif untuk kelas VIII.',
        contentText: 'Masjid Agung Banten adalah salah satu ikon sejarah di Serang.',
        visibility: 'public',
      }),
    });
    expect(matRes.status).toBe(201);

    const pubListRes = await app.request('/api/v1/public/materials');
    expect(pubListRes.status).toBe(200);
    const pubListText = await pubListRes.text();
    expect(pubListText).toContain('Descriptive Text: Historical Banten');
    expect(pubListText).not.toMatch(/1975|NIP/i);

    // 3. Create RPM, Publish Assessment, Record Grade, Connect AI Key, and Run Backup
    const rpmRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        title: 'RPM Kelas 8 Descriptive Text',
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        content: { topic: 'Descriptive Text' },
      }),
    });
    expect(rpmRes.status).toBe(201);

    const assRes = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        title: 'Kuis Harian Descriptive Text',
        classId: cls.id,
        mode: 'standard',
        category: 'standard_quiz',
        durationMinutes: 30,
        questions: [
          {
            id: 'q1',
            type: 'multiple_choice',
            prompt: 'Where is Old Banten located?',
            points: 10,
            options: [
              { id: 'a', label: 'Serang' },
              { id: 'b', label: 'Bandung' },
            ],
            answerKey: 'a',
          },
        ],
      }),
    });
    expect(assRes.status).toBe(201);
    const { assessment } = (await assRes.json()) as { assessment: { id: string } };

    const pubAssRes = await app.request(`/api/v1/assessments/${assessment.id}/publish`, {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(pubAssRes.status).toBe(200);

    const gradeRes = await app.request('/api/v1/grades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({
        studentId: student.id,
        studentNameSnapshot: 'Nadia Kusuma',
        classNameSnapshot: '8A',
        assessmentTitleSnapshot: 'Kuis Harian Descriptive Text',
        score: 92,
        status: 'published',
        reason: 'Nilai kuis harian',
      }),
    });
    expect(gradeRes.status).toBe(201);

    const aiProvRes = await app.request('/api/v1/ai/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ provider: 'gemini', apiKey: 'AIzaTestLaunchReadyKey' }),
    });
    expect(aiProvRes.status).toBe(201);

    const backupRes = await app.request('/api/v1/system/backups/snapshot', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(backupRes.status).toBe(201);

    // Check readiness summary (8/9 complete before MFA; 9/9 after MFA enabled on owner)
    await store.updateUserMfa(ownerId, { secretEnc: 'enc', secretIv: 'iv', enabled: true });

    const readyRes = await app.request('/api/v1/system/readiness', {
      headers: { Cookie: ownerCookie },
    });
    expect(readyRes.status).toBe(200);
    const readyJson = (await readyRes.json()) as {
      completedCount: number;
      totalCount: number;
      readinessPct: number;
      items: Array<{ id: string; done: boolean }>;
    };
    expect(readyJson.completedCount).toBe(9);
    expect(readyJson.totalCount).toBe(9);
    expect(readyJson.readinessPct).toBe(100);

    // AI Copilot natural-language readiness check
    const aiReadyRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Cek daftar kesiapan mengajar harian' }),
    });
    expect(aiReadyRes.status).toBe(200);
    const aiReadyJson = (await aiReadyRes.json()) as { toolName: string; reply: string };
    expect(aiReadyJson.toolName).toBe('get_workspace_launch_readiness');
    expect(aiReadyJson.reply).toContain('Daftar Kesiapan Mengajar Harian');

    const settingsSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'AccountSettingsView.tsx'),
      'utf8'
    );
    expect(settingsSrc).toContain('Daftar Kesiapan Mengajar Harian');
    expect(settingsSrc).toContain('Cadangkan Data Sekarang');
    expect(settingsSrc).toContain('Jalankan Pembersihan');
  });
});
