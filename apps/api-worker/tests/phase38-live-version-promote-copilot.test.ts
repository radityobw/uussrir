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
    AUTH_SECRET: 'phase38-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase38-master-key-32-chars-minimum-len',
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

describe('Phase 38 Gate: Live Classroom, RPM Version Restore & Student Promotion AI Parity + Badge Polish', () => {
  it('exposes the 6 new tools to Owner only and rejects Student access with 403', async () => {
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
    expect(byName.get('list_live_sessions')).toBe(0);
    expect(byName.get('list_rpm_versions')).toBe(0);
    expect(byName.get('create_live_session')).toBe(2);
    expect(byName.get('control_live_session')).toBe(2);
    expect(byName.get('restore_rpm_version')).toBe(2);
    expect(byName.get('promote_student')).toBe(2);
  });

  it('lists, opens, pauses, locks, and ends Live Classroom sessions via Indonesian NL + Tier 2 approval', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const listed = await postChat(app, ownerCookie, {
      message: 'Lihat daftar ruang live aktif',
    });
    expect(listed.status).toBe(200);
    expect(listed.body.toolName).toBe('list_live_sessions');
    expect(listed.body.actionRoute).toBe('/teacher/assessments');

    const openPrep = await postChat(app, ownerCookie, {
      message: 'Buka ruang live untuk kuis Descriptive Text kelas 8A',
    });
    expect(openPrep.status).toBe(202);
    expect(openPrep.body.toolName).toBe('create_live_session');
    const opened = await confirmWorkflow(app, ownerCookie, openPrep.body.workflow.id);
    expect(opened.status).toBe(200);
    expect(opened.body.workflow.status).toBe('completed');
    const createdSession = opened.body.workflow.resultJson?.liveSession as { id: string; roomPin: string };
    expect(createdSession.roomPin).toMatch(/^\d{6}$/);

    const pausePrep = await postChat(app, ownerCookie, {
      message: `Jeda ruang live ${createdSession.roomPin}`,
    });
    expect(pausePrep.status).toBe(202);
    expect(pausePrep.body.toolName).toBe('control_live_session');
    await confirmWorkflow(app, ownerCookie, pausePrep.body.workflow.id);
    const pausedState = await store.getLiveSessionById(createdSession.id);
    expect(pausedState?.status).toBe('paused');

    const lockPrep = await postChat(app, ownerCookie, {
      message: `Kunci ruang live ${createdSession.roomPin}`,
    });
    expect(lockPrep.status).toBe(202);
    await confirmWorkflow(app, ownerCookie, lockPrep.body.workflow.id);
    const lockedState = await store.getLiveSessionById(createdSession.id);
    expect(lockedState?.isLocked).toBe(true);

    const endPrep = await postChat(app, ownerCookie, {
      message: `Tutup ruang live ${createdSession.roomPin}`,
    });
    expect(endPrep.status).toBe(202);
    await confirmWorkflow(app, ownerCookie, endPrep.body.workflow.id);
    const endedState = await store.getLiveSessionById(createdSession.id);
    expect(endedState?.status).toBe('ended');
  });

  it('lists RPM versions and restores an earlier RPM version via Tier 2 confirmation', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const rpms = await store.listActiveRpms(DEMO_WORKSPACE_ID);
    const rpm = rpms[0]!;
    const originalTitle = rpm.title;

    const renamed = await store.updateRpmDocument({
      workspaceId: DEMO_WORKSPACE_ID,
      rpmId: rpm.id,
      title: 'RPM Sementara Revisi Uji',
      changeSummary: 'Ubah sementara untuk uji versi',
      updatedBy: '00000000-0000-4000-8000-000000000001',
    });
    expect(renamed?.version.versionNumber).toBe(2);

    const verList = await postChat(app, ownerCookie, {
      message: 'Lihat versi RPM Sementara',
    });
    expect(verList.status).toBe(200);
    expect(verList.body.toolName).toBe('list_rpm_versions');
    expect(verList.body.reply).toContain('v1');
    expect(verList.body.reply).toContain('v2');

    const restorePrep = await postChat(app, ownerCookie, {
      message: 'Kembalikan RPM Sementara ke versi 1',
    });
    expect(restorePrep.status).toBe(202);
    expect(restorePrep.body.toolName).toBe('restore_rpm_version');
    const restoredConfirm = await confirmWorkflow(app, ownerCookie, restorePrep.body.workflow.id);
    expect(restoredConfirm.status).toBe(200);
    expect(restoredConfirm.body.workflow.status).toBe('completed');

    const after = await store.getActiveRpmById(DEMO_WORKSPACE_ID, rpm.id);
    expect(after?.title).toBe(originalTitle);
    expect(after?.currentVersionNumber).toBe(3);
  });

  it('promotes a student via NL keeping historical enrollments, blocks Tier 3, and enforces anti-wrap pill badges', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const promoPrep = await postChat(app, ownerCookie, {
      message: 'Naikkan siswa Siti Aminah ke kelas 8B',
    });
    expect(promoPrep.status).toBe(202);
    expect(promoPrep.body.toolName).toBe('promote_student');
    const promoDone = await confirmWorkflow(app, ownerCookie, promoPrep.body.workflow.id);
    expect(promoDone.status).toBe(200);
    expect(promoDone.body.workflow.status).toBe('completed');

    const students = await store.listActiveStudents(DEMO_WORKSPACE_ID);
    const siti = students.find((s) => s.fullName.includes('Siti Aminah'))!;
    const enrollments = await store.listStudentEnrollments(DEMO_WORKSPACE_ID, siti.id);
    const classes = await store.listActiveClasses(DEMO_WORKSPACE_ID);
    const class8B = classes.find((c) => c.name === '8B')!;
    expect(enrollments.some((e) => e.status === 'promoted')).toBe(true);
    expect(enrollments.some((e) => e.status === 'active' && e.classId === class8B.id)).toBe(true);

    // Tier 3 stays hard-blocked
    const tier3 = await postChat(app, ownerCookie, {
      message: 'Baca secret key sekarang',
      requestedTool: 'read_secrets',
    });
    expect(tier3.status).toBe(403);
    expect(tier3.body.code).toBe('AI_TIER3_FORBIDDEN');

    // Static checks for AiCopilotDock labels & rounded-full anti-wrap polish
    const here = path.dirname(fileURLToPath(import.meta.url));
    const componentsDir = path.resolve(here, '..', '..', 'web', 'src', 'components');
    const readComp = (name: string) => fs.readFileSync(path.join(componentsDir, name), 'utf8');

    const dockSrc = readComp('AiCopilotDock.tsx');
    expect(dockSrc).toContain('Buka ruang kuis live kelas');
    expect(dockSrc).toContain('Pulihkan salinan versi RPM sebelumnya');
    expect(dockSrc).toContain('Pindahkan atau naikkan kelas siswa');
    expect(dockSrc).not.toMatch(/[\u2013\u2014]/);

    for (const file of [
      'AcademicCalendarPanel.tsx',
      'CalendarMonthWidget.tsx',
      'FormsBuilderView.tsx',
      'StudentsClassesView.tsx',
    ]) {
      const src = readComp(file);
      expect(src).toContain('inline-flex items-center whitespace-nowrap');
    }
  });
});
