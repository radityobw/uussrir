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
    AUTH_SECRET: 'phase35-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase35-master-key-32-chars-minimum-len',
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

describe('Phase 35 Gate: Dokumen Word Explorer, Workspace Polish & Copilot Folder/Publish Parity', () => {
  it('exposes move_document_folder & publish_word_document_material to Owner only and blocks Student access', async () => {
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
    expect(byName.get('move_document_folder')).toBe(1);
    expect(byName.get('publish_word_document_material')).toBe(2);
  });

  it('creates a Dokumen Word folder & letter, moves the letter into the folder via NL, and restores null folderId on 1-Click Undo', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const folderRes = await postChat(app, ownerCookie, {
      message: 'Buat folder dokumen word Arsip Surat Resmi',
    });
    expect(folderRes.status).toBe(200);
    expect(folderRes.body.toolName).toBe('create_folder');
    expect(folderRes.body.folder?.scope).toBe('rpms');
    const folderId = folderRes.body.folder?.id as string;
    expect(folderId).toBeTruthy();

    const docRes = await postChat(app, ownerCookie, {
      message: 'Buat surat wali murid Undangan Pertemuan 8A',
    });
    expect(docRes.status).toBe(200);
    expect(docRes.body.toolName).toBe('create_word_document');
    const docId = docRes.body.document?.id as string;
    expect(docId).toBeTruthy();

    const moveRes = await postChat(app, ownerCookie, {
      message: 'Pindahkan surat Undangan Pertemuan 8A ke folder Arsip Surat Resmi',
    });
    expect(moveRes.status).toBe(200);
    expect(moveRes.body.toolName).toBe('move_document_folder');
    expect(moveRes.body.tier).toBe(1);
    expect(moveRes.body.actionRoute).toBe('/teacher/word');
    expect(moveRes.body.folderId).toBe(folderId);
    expect(moveRes.body.mutationSnapshot?.id).toBeTruthy();

    const movedDoc = await store.getActiveRpmById(DEMO_WORKSPACE_ID, docId);
    expect(movedDoc?.folderId).toBe(folderId);

    const undoRes = await app.request(`/api/v1/ai/mutations/${moveRes.body.mutationSnapshot.id}/undo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({}),
    });
    expect(undoRes.status).toBe(200);
    const undoJson = (await undoRes.json()) as { undone: boolean };
    expect(undoJson.undone).toBe(true);

    const restoredDoc = await store.getActiveRpmById(DEMO_WORKSPACE_ID, docId);
    expect(restoredDoc?.folderId ?? null).toBeNull();
  });

  it('publishes a Dokumen Word handout to Bahan Ajar with Tier 2 confirmation, enforces RBAC per class, routes delete surat to delete_rpm, and keeps Tier 3 blocked', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const student8ACookie = await loginAs(app, '20260801', 'Siswa8A!2026');
    const student8BCookie = await loginAs(app, '20260802', 'Siswa8A!2026');

    const createdHandout = await postChat(app, ownerCookie, {
      message: 'Buat handout Bahasa Inggris Greeting Cards Kelas 8',
    });
    expect(createdHandout.status).toBe(200);
    expect(createdHandout.body.toolName).toBe('create_word_document');

    const prep = await postChat(app, ownerCookie, {
      message: 'Bagikan handout Greeting Cards ke kelas 8A',
    });
    expect(prep.status).toBe(202);
    expect(prep.body.workflow?.toolName).toBe('publish_word_document_material');
    const wfId = prep.body.workflow?.id as string;
    expect(wfId).toBeTruthy();

    const confirmRes = await app.request(`/api/v1/ai/workflows/${wfId}/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(confirmRes.status).toBe(200);
    const confirmJson = (await confirmRes.json()) as {
      workflow: { status: string; resultJson?: { material?: { id: string } } };
    };
    expect(confirmJson.workflow.status).toBe('completed');
    const publishedId = confirmJson.workflow.resultJson?.material?.id as string;
    expect(publishedId).toBeTruthy();

    const mat8ARes = await app.request('/api/v1/materials', {
      headers: { cookie: student8ACookie },
    });
    expect(mat8ARes.status).toBe(200);
    const mat8AJson = (await mat8ARes.json()) as { items: Array<{ id: string; title: string }> };
    expect(mat8AJson.items.some((m) => m.id === publishedId)).toBe(true);

    const mat8BRes = await app.request('/api/v1/materials', {
      headers: { cookie: student8BCookie },
    });
    expect(mat8BRes.status).toBe(200);
    const mat8BJson = (await mat8BRes.json()) as { items: Array<{ id: string }> };
    expect(mat8BJson.items.some((m) => m.id === publishedId)).toBe(false);

    // Delete surat routes to delete_rpm (never delete_class)
    await postChat(app, ownerCookie, {
      message: 'Buat surat wali murid Undangan Pertemuan 8A',
    });
    const delPrep = await postChat(app, ownerCookie, {
      message: 'Hapus surat Undangan Pertemuan 8A',
    });
    expect(delPrep.status).toBe(202);
    expect(delPrep.body.workflow?.toolName).toBe('delete_rpm');

    // Tier 3 remains strictly forbidden
    const forbidden = await postChat(app, ownerCookie, {
      message: 'Eksekusi raw sql sekarang',
      requestedTool: 'raw_sql',
    });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('AI_TIER3_FORBIDDEN');
  });

  it('verifies Explorer UI in WordWorkspaceView, zero non-AI Sparkles, single-row tabs, and shared OfflineReconnectBanner', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const componentsDir = path.resolve(here, '..', '..', 'web', 'src', 'components');
    const readComp = (name: string) => fs.readFileSync(path.join(componentsDir, name), 'utf8');

    const wordView = readComp('WordWorkspaceView.tsx');
    expect(wordView).toContain('ExplorerFolderSidebar');
    expect(wordView).toContain('ExplorerBreadcrumbBar');
    expect(wordView).toContain('ExplorerMoveModal');
    expect(wordView).toContain('EXPLORER_DRAG_MIME');
    expect(wordView).toContain("listFoldersApi('rpms')");
    expect(wordView).toContain('Folder &amp; Daftar');

    const calPanel = readComp('AcademicCalendarPanel.tsx');
    const wsPanel = readComp('WorksheetBuilderPanel.tsx');
    expect(calPanel).not.toContain('Sparkles');
    expect(wsPanel).not.toContain('Sparkles');

    for (const file of [
      'AccountSettingsView.tsx',
      'AssessmentLiveView.tsx',
      'GradebookView.tsx',
      'StudentsClassesView.tsx',
    ]) {
      const src = readComp(file);
      expect(src).toContain('flex-nowrap');
      expect(src).toContain('whitespace-nowrap');
    }

    const bannerSrc = readComp('OfflineReconnectBanner.tsx');
    expect(bannerSrc).toContain('Masuk ke Akun Guru');
    expect(bannerSrc).toContain('Coba Sambung Ulang');

    for (const file of [
      'TeacherDashboardView.tsx',
      'MaterialsVault.tsx',
      'FormsBuilderView.tsx',
      'AssessmentLiveView.tsx',
      'StudentsClassesView.tsx',
      'GradebookView.tsx',
      'AccountSettingsView.tsx',
      'SmartTrashView.tsx',
    ]) {
      expect(readComp(file)).toContain('OfflineReconnectBanner');
    }
  });
});
