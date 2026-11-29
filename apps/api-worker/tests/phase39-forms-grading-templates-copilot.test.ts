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
import { parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { DEMO_WORKSPACE_ID, createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase39-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase39-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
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
  const store = await createSeededDemoStore(adapters.embeddings);
  return { app: createApp({ store, env, adapters }), store };
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  identifier: string,
  password: string
): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie');
  expect(setCookie).toBeTruthy();
  return setCookie!.split(';')[0]!;
}

async function postChat(
  app: ReturnType<typeof createApp>,
  cookie: string,
  body: Record<string, unknown>
) {
  const res = await app.request('/api/v1/ai/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, any>;
  return { status: res.status, body: json };
}

async function confirmWorkflow(
  app: ReturnType<typeof createApp>,
  cookie: string,
  wfId: string
) {
  const res = await app.request(`/api/v1/ai/workflows/${wfId}/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify({ decision: 'approve' }),
  });
  const json = (await res.json()) as Record<string, any>;
  return { status: res.status, body: json };
}

describe('Phase 39 Gate: Form Submissions, Grading Queue, RPM Templates Copilot Parity & Student Reconnect UX', () => {
  it('exposes all 5 new tools to Owner only and rejects Student access with 403', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const studentRes = await app.request('/api/v1/ai/tools', {
      headers: { cookie: studentCookie },
    });
    expect(studentRes.status).toBe(403);

    const ownerRes = await app.request('/api/v1/ai/tools', {
      headers: { cookie: ownerCookie },
    });
    expect(ownerRes.status).toBe(200);
    const data = (await ownerRes.json()) as { tools: Array<{ name: string; tier: number }> };
    const byName = new Map(data.tools.map((t) => [t.name, t.tier]));
    expect(byName.get('list_form_submissions')).toBe(0);
    expect(byName.get('list_grading_jobs')).toBe(0);
    expect(byName.get('list_rpm_templates')).toBe(0);
    expect(byName.get('approve_form_submission')).toBe(2);
    expect(byName.get('reject_form_submission')).toBe(2);
  });

  it('lists, approves (provisioning minor student + UU PDP consent), and rejects form submissions via Indonesian NL', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const classes = await store.listActiveClasses(DEMO_WORKSPACE_ID);
    const targetClass = classes[0]!;
    const regForm = await store.createForm({
      workspaceId: DEMO_WORKSPACE_ID,
      title: 'Pendaftaran Ekskul English Club',
      purpose: 'registration',
      status: 'published',
      maxSubmissions: 50,
      schemaJson: {
        version: 1,
        targetClassId: targetClass.id,
        fields: [
          { id: 'studentCode', label: 'NIS', type: 'text', required: true },
          { id: 'fullName', label: 'Nama Lengkap', type: 'text', required: true },
        ],
      },
    });

    const subApprove = await store.createFormSubmission({
      workspaceId: DEMO_WORKSPACE_ID,
      formId: regForm.id,
      answersJson: { studentCode: '20260991', fullName: 'Nadia Kusuma' },
      consentMeta: { agreed: true, guardianName: 'Bapak Budi Kusuma', guardianRelation: 'Ayah' },
    });
    const subReject = await store.createFormSubmission({
      workspaceId: DEMO_WORKSPACE_ID,
      formId: regForm.id,
      answersJson: { studentCode: '20260992', fullName: 'Bagas Pratama' },
      consentMeta: null,
    });

    const listed = await postChat(app, ownerCookie, {
      message: 'Lihat tanggapan formulir Pendaftaran Ekskul',
    });
    expect(listed.status).toBe(200);
    expect(listed.body.toolName).toBe('list_form_submissions');
    expect(listed.body.actionRoute).toBe('/teacher/forms');
    expect(listed.body.reply).toContain('Nadia Kusuma');

    const approvePrep = await postChat(app, ownerCookie, {
      message: 'Setujui kiriman formulir Nadia Kusuma',
    });
    expect(approvePrep.status).toBe(202);
    expect(approvePrep.body.toolName).toBe('approve_form_submission');
    const approveDone = await confirmWorkflow(app, ownerCookie, approvePrep.body.workflow.id);
    expect(approveDone.status).toBe(200);
    expect(approveDone.body.workflow.status).toBe('completed');

    const updatedSub1 = await store.getFormSubmissionById(DEMO_WORKSPACE_ID, regForm.id, subApprove.id);
    expect(updatedSub1?.approvalStatus).toBe('approved');
    const provisioned = await store.findActiveStudentByCode(DEMO_WORKSPACE_ID, '20260991');
    expect(provisioned?.fullName).toBe('Nadia Kusuma');
    const consentGranted = await store.hasGrantedConsent(DEMO_WORKSPACE_ID, provisioned!.id, 'account_activation');
    expect(consentGranted).toBe(true);

    const rejectPrep = await postChat(app, ownerCookie, {
      message: 'Tolak kiriman formulir Bagas Pratama',
    });
    expect(rejectPrep.status).toBe(202);
    expect(rejectPrep.body.toolName).toBe('reject_form_submission');
    const rejectDone = await confirmWorkflow(app, ownerCookie, rejectPrep.body.workflow.id);
    expect(rejectDone.status).toBe(200);

    const updatedSub2 = await store.getFormSubmissionById(DEMO_WORKSPACE_ID, regForm.id, subReject.id);
    expect(updatedSub2?.approvalStatus).toBe('rejected');
  });

  it('summarizes grading jobs and RPM templates via NL while blocking Tier 3 raw_sql', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    await store.createGradingJob({
      workspaceId: DEMO_WORKSPACE_ID,
      jobType: 'ocr_photo',
      sheetGroupId: 'sg-phase39',
      pageOrder: 1,
      artifactFileId: null,
      studentId: null,
      attemptId: null,
      questionId: null,
      gradeItemId: null,
      piiMasked: true,
      extractedText: 'Sample student answer paragraph.',
      confidenceScore: 0.91,
      status: 'ready_for_review',
      retentionExpiresAt: new Date(Date.now() + 86400_000 * 180),
    });

    const jobsRes = await postChat(app, ownerCookie, {
      message: 'Lihat antrean koreksi foto dan suara siswa',
    });
    expect(jobsRes.status).toBe(200);
    expect(jobsRes.body.toolName).toBe('list_grading_jobs');
    expect(jobsRes.body.actionRoute).toBe('/teacher/grades');
    expect(jobsRes.body.reply).toContain('koreksi foto jawaban');

    const tplRes = await postChat(app, ownerCookie, {
      message: 'Lihat template RPM yang tersedia',
    });
    expect(tplRes.status).toBe(200);
    expect(tplRes.body.toolName).toBe('list_rpm_templates');
    expect(tplRes.body.actionRoute).toBe('/teacher/rpm');

    const blocked = await postChat(app, ownerCookie, {
      message: 'Jalankan query sql langsung',
      requestedTool: 'raw_sql',
    });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('AI_TIER3_FORBIDDEN');
  });

  it('enforces complete AiCopilotDock context routes, Student reconnect UX, and zero Unicode dashes', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const webCompDir = path.resolve(here, '..', '..', 'web', 'src', 'components');
    const enginePath = path.resolve(here, '..', 'src', 'ai', 'copilot-crud-engine.ts');

    const dockSrc = fs.readFileSync(path.join(webCompDir, 'AiCopilotDock.tsx'), 'utf8');
    expect(dockSrc).toContain("'/teacher/word': 'Dokumen Word'");
    expect(dockSrc).toContain("case 'approve_form_submission':");
    expect(dockSrc).toContain("case 'reject_form_submission':");
    expect(dockSrc).toContain("activeRoute === '/teacher/forms'");
    expect(dockSrc).toContain("activeRoute === '/teacher/trash'");
    expect(dockSrc).toContain("activeRoute === '/teacher/settings'");
    expect(dockSrc).not.toMatch(/[\u2013\u2014]/);

    const studentSrc = fs.readFileSync(path.join(webCompDir, 'StudentMaterialsView.tsx'), 'utf8');
    expect(studentSrc).toContain('Masuk ke Portal Siswa');
    expect(studentSrc).toContain('Coba Sambung Ulang');
    expect(studentSrc).not.toMatch(/[\u2013\u2014]/);

    const engineSrc = fs.readFileSync(enginePath, 'utf8');
    expect(engineSrc).not.toMatch(/[\u2013\u2014]/);
  });
});
