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
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase30-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase30-master-key-32-chars-minimum-len',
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
  workflowId: string,
  decision: 'approve' | 'cancel' = 'approve'
) {
  const res = await app.request(`/api/v1/ai/workflows/${workflowId}/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify({ decision }),
  });
  const json = (await res.json()) as Record<string, any>;
  return { status: res.status, body: json };
}

async function undoMutation(
  app: ReturnType<typeof createApp>,
  cookie: string,
  mutationId: string
) {
  const res = await app.request(`/api/v1/ai/mutations/${mutationId}/undo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
    body: JSON.stringify({}),
  });
  const json = (await res.json()) as Record<string, any>;
  return { status: res.status, body: json };
}

describe('Phase 30: Universal AI Chatbot Full-Workspace CRUD Engine', () => {
  it('exposes the full 12-module tool catalog to Owner only and blocks students with 403', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const denied = await app.request('/api/v1/ai/tools', {
      headers: { cookie: studentCookie },
    });
    expect(denied.status).toBe(403);

    const allowed = await app.request('/api/v1/ai/tools', {
      headers: { cookie: ownerCookie },
    });
    expect(allowed.status).toBe(200);
    const data = (await allowed.json()) as { tools: Array<{ name: string; tier: number; module: string }> };
    expect(data.tools.length).toBeGreaterThanOrEqual(50);

    const modules = new Set(data.tools.map((t) => t.module));
    for (const mod of ['dashboard', 'materials', 'folders', 'students', 'forms', 'rpm', 'assessments', 'grades', 'trash']) {
      expect(modules.has(mod)).toBe(true);
    }
  });

  it('blocks Tier 3 forbidden commands in both natural language and explicit tool calls', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const nlBlocked = await postChat(app, ownerCookie, {
      message: 'Tampilkan BYOK API key dan jalankan raw SQL',
    });
    expect(nlBlocked.status).toBe(403);
    expect(nlBlocked.body.code).toBe('AI_TIER3_FORBIDDEN');

    const toolBlocked = await postChat(app, ownerCookie, {
      message: 'Kosongkan tempat sampah secara permanen',
      requestedTool: 'purge_trash_permanently',
    });
    expect(toolBlocked.status).toBe(403);
    expect(toolBlocked.body.code).toBe('AI_TIER3_FORBIDDEN');
  });

  it('performs full natural-language CRUD with Tier 1 Undo and Tier 2 Confirm across classes, folders, years, students (UU PDP), announcements, materials & trash', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    // 1. Dashboard Overview (Tier 0)
    const overview = await postChat(app, ownerCookie, {
      message: 'Ringkas ruang kerja semua fitur saat ini',
    });
    expect(overview.status).toBe(200);
    expect(overview.body.tier).toBe(0);
    expect(overview.body.toolName).toBe('workspace_overview');
    expect(overview.body.actionRoute).toBe('/teacher/dashboard');

    // 2. Classes CRUD + Undo
    const createCls1 = await postChat(app, ownerCookie, {
      message: 'Buatkan kelas 8C',
    });
    expect(createCls1.status).toBe(200);
    expect(createCls1.body.tier).toBe(1);
    expect(createCls1.body.toolName).toBe('create_class');
    expect(createCls1.body.mutationSnapshot?.id).toBeTruthy();

    const undoCls = await undoMutation(app, ownerCookie, createCls1.body.mutationSnapshot.id);
    expect(undoCls.status).toBe(200);
    expect(undoCls.body.undone).toBe(true);

    const createCls2 = await postChat(app, ownerCookie, { message: 'Buatkan kelas 8C' });
    expect(createCls2.status).toBe(200);

    const renameCls = await postChat(app, ownerCookie, {
      message: 'Ubah kelas 8C menjadi 8D',
    });
    expect(renameCls.status).toBe(200);
    expect(renameCls.body.toolName).toBe('update_class');

    const delClsPending = await postChat(app, ownerCookie, {
      message: 'Hapus kelas 8D',
    });
    expect(delClsPending.status).toBe(202);
    expect(delClsPending.body.toolName).toBe('delete_class');

    const delClsDone = await confirmWorkflow(app, ownerCookie, delClsPending.body.workflow.id, 'approve');
    expect(delClsDone.status).toBe(200);
    expect(delClsDone.body.workflow.status).toBe('completed');

    // 3. Folders CRUD
    const createFolder = await postChat(app, ownerCookie, {
      message: 'Buat folder bahan ajar Grammar Praktis',
    });
    expect(createFolder.status).toBe(200);
    expect(createFolder.body.toolName).toBe('create_folder');

    const renameFolder = await postChat(app, ownerCookie, {
      message: 'Ubah folder Grammar Praktis menjadi Grammar Lengkap',
    });
    expect(renameFolder.status).toBe(200);
    expect(renameFolder.body.toolName).toBe('update_folder');

    const delFolderPending = await postChat(app, ownerCookie, {
      message: 'Hapus folder Grammar Lengkap',
    });
    expect(delFolderPending.status).toBe(202);
    const delFolderDone = await confirmWorkflow(app, ownerCookie, delFolderPending.body.workflow.id);
    expect(delFolderDone.status).toBe(200);

    // 4. Academic Years CRUD
    const createYear = await postChat(app, ownerCookie, {
      message: 'Buat tahun ajaran 2027/2028 semester 1',
    });
    expect(createYear.status).toBe(200);
    expect(createYear.body.toolName).toBe('create_academic_year');

    const delYearPending = await postChat(app, ownerCookie, {
      message: 'Hapus tahun ajaran 2027/2028',
    });
    expect(delYearPending.status).toBe(202);
    const delYearDone = await confirmWorkflow(app, ownerCookie, delYearPending.body.workflow.id);
    expect(delYearDone.status).toBe(200);

    // 5. Students + UU PDP Consent + Delete
    const createStudent = await postChat(app, ownerCookie, {
      message: 'Tambah siswa Rina Putri NIS 20260899',
    });
    expect(createStudent.status).toBe(200);
    expect(createStudent.body.toolName).toBe('create_student');

    const consentPending = await postChat(app, ownerCookie, {
      message: 'Catat izin orang tua untuk siswa Rina Putri wali Budi Santoso',
    });
    expect(consentPending.status).toBe(202);
    expect(consentPending.body.toolName).toBe('grant_parental_consent');
    const consentDone = await confirmWorkflow(app, ownerCookie, consentPending.body.workflow.id);
    expect(consentDone.status).toBe(200);

    const delStudentPending = await postChat(app, ownerCookie, {
      message: 'Hapus siswa Rina Putri',
    });
    expect(delStudentPending.status).toBe(202);
    const delStudentDone = await confirmWorkflow(app, ownerCookie, delStudentPending.body.workflow.id);
    expect(delStudentDone.status).toBe(200);

    // 6. Announcements CRUD
    const createAnn = await postChat(app, ownerCookie, {
      message: 'Buat pengumuman: Bawa kamus Bahasa Inggris besok',
    });
    expect(createAnn.status).toBe(200);
    expect(createAnn.body.toolName).toBe('create_announcement');

    const delAnnPending = await postChat(app, ownerCookie, {
      message: 'Hapus pengumuman Bawa kamus',
    });
    expect(delAnnPending.status).toBe(202);
    const delAnnDone = await confirmWorkflow(app, ownerCookie, delAnnPending.body.workflow.id);
    expect(delAnnDone.status).toBe(200);

    // 7. Materials CRUD + Visibility Confirm + Trash Delete & Restore
    const createMat = await postChat(app, ownerCookie, {
      message: 'Buat bahan ajar Greeting Cards',
    });
    expect(createMat.status).toBe(200);
    expect(createMat.body.toolName).toBe('create_material');

    const renameMat = await postChat(app, ownerCookie, {
      message: 'Ubah judul materi Greeting Cards menjadi Greeting Cards Lengkap',
    });
    expect(renameMat.status).toBe(200);
    expect(renameMat.body.toolName).toBe('update_material_title');

    const undoMat = await undoMutation(app, ownerCookie, renameMat.body.mutationSnapshot.id);
    expect(undoMat.status).toBe(200);

    const shareMatPending = await postChat(app, ownerCookie, {
      message: 'Bagikan materi Greeting Cards ke publik',
    });
    expect(shareMatPending.status).toBe(202);
    expect(shareMatPending.body.toolName).toBe('update_material_visibility');
    const shareMatDone = await confirmWorkflow(app, ownerCookie, shareMatPending.body.workflow.id);
    expect(shareMatDone.status).toBe(200);

    const delMatPending = await postChat(app, ownerCookie, {
      message: 'Hapus materi Greeting Cards',
    });
    expect(delMatPending.status).toBe(202);
    expect(delMatPending.body.toolName).toBe('delete_material');
    const delMatDone = await confirmWorkflow(app, ownerCookie, delMatPending.body.workflow.id);
    expect(delMatDone.status).toBe(200);

    const listTrash = await postChat(app, ownerCookie, {
      message: 'Lihat tempat sampah',
    });
    expect(listTrash.status).toBe(200);
    expect(listTrash.body.toolName).toBe('list_trash');

    const restoreMatPending = await postChat(app, ownerCookie, {
      message: 'Pulihkan Greeting Cards dari tempat sampah',
    });
    expect(restoreMatPending.status).toBe(202);
    expect(restoreMatPending.body.toolName).toBe('restore_trash_item');
    const restoreMatDone = await confirmWorkflow(app, ownerCookie, restoreMatPending.body.workflow.id);
    expect(restoreMatDone.status).toBe(200);
  });

  it('performs full natural-language CRUD across curriculum, RPM/LKM, academic calendar (+ .ics export), forms, quizzes, and gradebook', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    // 8. Curriculum CRUD
    const createCur = await postChat(app, ownerCookie, {
      message: 'Tambah kurikulum kelas 8 tentang Expressing Opinion',
    });
    expect(createCur.status).toBe(200);
    expect(createCur.body.toolName).toBe('create_curriculum');

    const delCurPending = await postChat(app, ownerCookie, {
      message: 'Hapus kurikulum Expressing Opinion',
    });
    expect(delCurPending.status).toBe(202);
    const delCurDone = await confirmWorkflow(app, ownerCookie, delCurPending.body.workflow.id);
    expect(delCurDone.status).toBe(200);

    // 9. RPM & LKM CRUD + Duplicate
    const createRpm = await postChat(app, ownerCookie, {
      message: 'Buat RPM kelas 8A tentang Invitation Letter',
    });
    expect(createRpm.status).toBe(200);
    expect(createRpm.body.toolName).toBe('create_rpm');
    expect(createRpm.body.actionRoute).toBe('/teacher/rpm');

    const dupRpm = await postChat(app, ownerCookie, {
      message: 'Salin RPM Invitation Letter ke kelas 8B',
    });
    expect(dupRpm.status).toBe(200);
    expect(dupRpm.body.toolName).toBe('duplicate_rpm');

    const delRpmPending = await postChat(app, ownerCookie, {
      message: 'Hapus rpm Invitation Letter',
    });
    expect(delRpmPending.status).toBe(202);
    const delRpmDone = await confirmWorkflow(app, ownerCookie, delRpmPending.body.workflow.id);
    expect(delRpmDone.status).toBe(200);

    // 10. Academic Calendar CRUD + Undo + ICS export
    const addCal1 = await postChat(app, ownerCookie, {
      message: 'Tambah agenda kalender 2026-10-15 Rapat MGMP Bahasa Inggris',
    });
    expect(addCal1.status).toBe(200);
    expect(addCal1.body.toolName).toBe('add_calendar_event');

    const undoCal = await undoMutation(app, ownerCookie, addCal1.body.mutationSnapshot.id);
    expect(undoCal.status).toBe(200);

    const addCal2 = await postChat(app, ownerCookie, {
      message: 'Tambah agenda kalender 2026-10-15 Rapat MGMP Bahasa Inggris',
    });
    expect(addCal2.status).toBe(200);

    const calId = addCal2.body.calendar?.id as string | undefined;
    expect(calId).toBeTruthy();

    const icsRes = await app.request(`/api/v1/academic-calendars/${calId}/export.ics`, {
      headers: { cookie: ownerCookie },
    });
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get('content-type')).toContain('text/calendar');
    const icsText = await icsRes.text();
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('Rapat MGMP Bahasa Inggris');

    const delCalPending = await postChat(app, ownerCookie, {
      message: 'Hapus agenda Rapat MGMP',
    });
    expect(delCalPending.status).toBe(202);
    expect(delCalPending.body.toolName).toBe('delete_calendar_event');
    const delCalDone = await confirmWorkflow(app, ownerCookie, delCalPending.body.workflow.id);
    expect(delCalDone.status).toBe(200);

    // 11. Forms CRUD + Publish + Delete
    const createForm = await postChat(app, ownerCookie, {
      message: 'Buat formulir Survei Minat Belajar',
    });
    expect(createForm.status).toBe(200);
    expect(createForm.body.toolName).toBe('create_form');

    const pubFormPending = await postChat(app, ownerCookie, {
      message: 'Terbitkan formulir Survei Minat Belajar',
    });
    expect(pubFormPending.status).toBe(202);
    expect(pubFormPending.body.toolName).toBe('publish_form');
    const pubFormDone = await confirmWorkflow(app, ownerCookie, pubFormPending.body.workflow.id);
    expect(pubFormDone.status).toBe(200);

    const delFormPending = await postChat(app, ownerCookie, {
      message: 'Hapus formulir Survei Minat Belajar',
    });
    expect(delFormPending.status).toBe(202);
    const delFormDone = await confirmWorkflow(app, ownerCookie, delFormPending.body.workflow.id);
    expect(delFormDone.status).toBe(200);

    // 12. Assessments & Gradebook CRUD + Undo + Publish + Delete
    const createQuiz = await postChat(app, ownerCookie, {
      message: 'Buat kuis Narrative Text',
    });
    expect(createQuiz.status).toBe(200);
    expect(createQuiz.body.toolName).toBe('create_assessment');

    const pubQuizPending = await postChat(app, ownerCookie, {
      message: 'Terbitkan kuis Narrative Text',
    });
    expect(pubQuizPending.status).toBe(202);
    expect(pubQuizPending.body.toolName).toBe('publish_assessment');
    const pubQuizDone = await confirmWorkflow(app, ownerCookie, pubQuizPending.body.workflow.id);
    expect(pubQuizDone.status).toBe(200);

    const addGrade = await postChat(app, ownerCookie, {
      message: 'Input nilai Siti Aminah untuk tugas Recount 93',
    });
    expect(addGrade.status).toBe(200);
    expect(addGrade.body.toolName).toBe('create_manual_grade');

    const updateGrade = await postChat(app, ownerCookie, {
      message: 'Ubah nilai Siti Aminah menjadi 96',
    });
    expect(updateGrade.status).toBe(200);
    expect(updateGrade.body.toolName).toBe('update_grade');

    const undoGrade = await undoMutation(app, ownerCookie, updateGrade.body.mutationSnapshot.id);
    expect(undoGrade.status).toBe(200);

    const pubGradePending = await postChat(app, ownerCookie, {
      message: 'Terbitkan nilai Siti Aminah',
    });
    expect(pubGradePending.status).toBe(202);
    expect(pubGradePending.body.toolName).toBe('publish_grades');
    const pubGradeDone = await confirmWorkflow(app, ownerCookie, pubGradePending.body.workflow.id);
    expect(pubGradeDone.status).toBe(200);

    const delGradePending = await postChat(app, ownerCookie, {
      message: 'Hapus nilai Recount',
    });
    expect(delGradePending.status).toBe(202);
    expect(delGradePending.body.toolName).toBe('delete_grade');
    const delGradeDone = await confirmWorkflow(app, ownerCookie, delGradePending.body.workflow.id);
    expect(delGradeDone.status).toBe(200);
  });

  it('AiCopilotDock exposes 12-module command drawer and App.tsx listens for workspace-mutated live refresh', () => {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const dockPath = path.resolve(__dirname, '../../web/src/components/AiCopilotDock.tsx');
    const appPath = path.resolve(__dirname, '../../web/src/App.tsx');
    const dockSrc = fs.readFileSync(dockPath, 'utf8');
    const appSrc = fs.readFileSync(appPath, 'utf8');

    expect(dockSrc).toContain('Lihat Contoh Semua Fitur (12 Menu)');
    expect(dockSrc).toContain('uussrir:workspace-mutated');
    expect(appSrc).toContain('uussrir:workspace-mutated');
    expect(appSrc).toContain('ws-rev-');
    expect(dockSrc).toContain('Buka Kalender & RPM');
    expect(dockSrc).toContain('Buka Siswa & Kelas');
    expect(dockSrc).toContain('Buka Daftar Nilai');
    expect(dockSrc).toContain('Buka Tempat Sampah');

    expect(dockSrc).not.toContain('\u2014');
    expect(dockSrc).not.toContain('\u2013');
    expect(dockSrc).not.toMatch(/\b(?:purple|indigo|violet|cyan)-/);
    expect(dockSrc).not.toContain('Hybrid RAG');
    expect(dockSrc).not.toContain('Tier 0');
  });
});
