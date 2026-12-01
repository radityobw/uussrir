import fs from 'node:fs';
import path from 'node:path';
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
import apiWorker, { type WorkerEnv } from '../src/worker.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
const ORIGIN = 'http://127.0.0.1:5174';

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase63-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase63-master-key-32-chars-minimum-len',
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

describe('Phase 63 Gate: Refresh Resilience, Chatroom CRUD, Tools Sidebar & Tab Transitions', () => {
  it('prevents stale HTML fallback on /assets/* and enforces no-store HTML + recovery guards', async () => {
    const mockEnv: WorkerEnv = {
      ASSETS: {
        fetch: async (req: Request) => {
          const pathname = new URL(req.url).pathname;
          return new Response(`<!doctype html><html><body>${pathname}</body></html>`, {
            status: 200,
            headers: {
              'content-type': 'text/html; charset=utf-8',
              'cache-control': 'public, max-age=31536000, immutable',
            },
          });
        },
      },
    };

    const staleAssetRes = await apiWorker.fetch(
      new Request('https://app.uussrir.my.id/assets/stale-hash.js'),
      mockEnv
    );
    expect(staleAssetRes.status).toBe(404);
    expect(staleAssetRes.headers.get('cache-control')).toContain('no-store');
    expect(staleAssetRes.headers.get('x-content-type-options')).toBe('nosniff');

    const htmlRouteRes = await apiWorker.fetch(
      new Request('https://app.uussrir.my.id/teacher/dashboard'),
      mockEnv
    );
    expect(htmlRouteRes.status).toBe(200);
    expect(htmlRouteRes.headers.get('cache-control')).toBe('no-cache, no-store, must-revalidate');

    const headersSrc = readRepo('apps/web/public/_headers');
    const swSrc = readRepo('apps/web/public/sw.js');
    const mainSrc = readRepo('apps/web/src/main.tsx');
    const appSrc = readRepo('apps/web/src/App.tsx');

    expect(headersSrc).toContain('Cache-Control: no-cache, no-store, must-revalidate');
    expect(swSrc).toContain("cache: 'no-store'");
    expect(swSrc).toContain("url.pathname.startsWith('/assets/')");
    expect(swSrc).toContain('isPoisonedAsset');
    expect(mainSrc).toContain('vite:preloadError');
    expect(mainSrc).toContain('AppErrorBoundary');
    expect(mainSrc).toContain("typeof caches !== 'undefined'");
    expect(appSrc).toContain('lazyWithRetry');
    expect(appSrc).toContain('SESSION_CHECK_TIMEOUT');
    expect(appSrc).toContain('uussrir_ai_chatrooms_v1');
  });

  it('moves Dokumen Word into Tools sidebar category and applies TabTransition across views and tabs', () => {
    const appSrc = readRepo('apps/web/src/App.tsx');
    const cssSrc = readRepo('apps/web/src/index.css');
    const motionSrc = readRepo('apps/web/src/components/MotionMicro.tsx');
    const rpmSrc = readRepo('apps/web/src/components/RpmBuilderView.tsx');
    const gradeSrc = readRepo('apps/web/src/components/GradebookView.tsx');
    const assessSrc = readRepo('apps/web/src/components/AssessmentLiveView.tsx');
    const settingsSrc = readRepo('apps/web/src/components/AccountSettingsView.tsx');
    const studentsSrc = readRepo('apps/web/src/components/StudentsClassesView.tsx');

    expect(appSrc).toContain("const NAV_GROUPS: Array<NavItem['group']> = ['Utama', 'Mengajar', 'Kelas & Nilai', 'Tools', 'Lainnya']");
    expect(appSrc).toContain("label: 'Dokumen Word', group: 'Tools', route: '/teacher/word'");
    expect(appSrc).toContain('<TabTransition activeKey={route}>');

    expect(cssSrc).toContain('.tab-transition-stage');
    expect(cssSrc).toContain('.tab-pane-enter');
    expect(cssSrc).toContain('.tab-pane-exiting');
    expect(motionSrc).toContain('export function TabTransition');

    for (const viewSrc of [rpmSrc, gradeSrc, assessSrc, settingsSrc, studentsSrc]) {
      expect(viewSrc).toContain('<TabTransition');
    }
  });

  it('eliminates redundant chatbot toolbar row and exposes Chatroom CRUD UI without jargon', () => {
    const aiDock = readRepo('apps/web/src/components/AiCopilotDock.tsx');
    const aiMicro = readRepo('apps/web/src/components/AiCopilotMicro.tsx');

    // No duplicate 5-button toolbar row above PromptBar footer
    expect(aiDock).not.toContain('grid-cols-5');

    // Unified attachment inputs & footer VoicePill slots preserved
    for (const token of [
      'id="ai-copilot-prompt"',
      'id="ai-attach-image"',
      'id="ai-attach-video"',
      'id="ai-attach-audio"',
      'id="ai-attach-doc"',
      'voiceSlot={',
      'recordingSlot={',
      '<TabTransition activeKey={activeRoom.id}>',
      'handleCreateNewRoom',
      'handleSaveRenameRoom',
      'handleTogglePinRoom',
      'handleDeleteRoom',
      'uussrir_ai_chatrooms_v1',
      'Sesi Obrolan',
    ]) {
      expect(aiDock).toContain(token);
    }

    expect(aiMicro).toContain('voiceSlot?: ReactNode');
    expect(aiMicro).toContain('recordingSlot?: ReactNode');

    for (const src of [aiDock, aiMicro]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
    expect(aiDock).not.toContain('Tier 0');
    expect(aiDock).not.toContain('Hybrid RAG');
    expect(aiDock).not.toContain('Command Palette');
  });

  it('supports Owner-only Chatroom REST CRUD and full AI Copilot CRUD parity with Undo & Tier 2/3 safety', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    // Student RBAC boundary
    const studentGet = await app.request('/api/v1/ai/sessions', { headers: { cookie: studentCookie } });
    expect(studentGet.status).toBe(403);
    const studentPost = await app.request('/api/v1/ai/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: studentCookie },
      body: JSON.stringify({ title: 'Sesi Siswa' }),
    });
    expect(studentPost.status).toBe(403);

    // Owner REST CRUD lifecycle
    const createRes1 = await app.request('/api/v1/ai/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ title: 'Catatan Kuis Kelas 8', activeRouteHint: '/teacher/assessments' }),
    });
    expect(createRes1.status).toBe(201);
    const created1 = ((await createRes1.json()) as { session: { id: string; title: string; pinned: boolean } }).session;
    expect(created1.id.startsWith('chat-')).toBe(true);
    expect(created1.title).toBe('Catatan Kuis Kelas 8');

    const createRes2 = await app.request('/api/v1/ai/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ title: 'Sesi RPM Harian' }),
    });
    expect(createRes2.status).toBe(201);
    const created2 = ((await createRes2.json()) as { session: { id: string } }).session;

    const patchRes = await app.request(`/api/v1/ai/sessions/${created1.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ title: 'Catatan Kuis Diubah', pinned: true }),
    });
    expect(patchRes.status).toBe(200);
    const patched = ((await patchRes.json()) as { session: { title: string; pinned: boolean } }).session;
    expect(patched.title).toBe('Catatan Kuis Diubah');
    expect(patched.pinned).toBe(true);

    const listRes = await app.request('/api/v1/ai/sessions', { headers: { cookie: ownerCookie } });
    expect(listRes.status).toBe(200);
    const listed = ((await listRes.json()) as { sessions: Array<{ id: string; title: string; pinned: boolean }> }).sessions;
    expect(listed.length).toBeGreaterThanOrEqual(2);
    expect(listed[0].id).toBe(created1.id);

    const delRes = await app.request(`/api/v1/ai/sessions/${created2.id}`, {
      method: 'DELETE',
      headers: { origin: ORIGIN, cookie: ownerCookie },
    });
    expect(delRes.status).toBe(200);

    const delMissing = await app.request('/api/v1/ai/sessions/chat-missing-id', {
      method: 'DELETE',
      headers: { origin: ORIGIN, cookie: ownerCookie },
    });
    expect(delMissing.status).toBe(404);

    // AI Tools Catalog exposes chatroom tools
    const toolsRes = await app.request('/api/v1/ai/tools', { headers: { cookie: ownerCookie } });
    expect(toolsRes.status).toBe(200);
    const tools = ((await toolsRes.json()) as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(tools).toEqual(
      expect.arrayContaining(['list_ai_sessions', 'create_ai_session', 'rename_ai_session', 'delete_ai_session'])
    );

    // Copilot Tier 1 Create + 1-Click Undo
    const aiCreate = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ message: 'Buat sesi obrolan baru Persiapan PTS Kelas 8' }),
    });
    expect(aiCreate.status).toBe(200);
    const aiCreateJson = (await aiCreate.json()) as {
      tier: number;
      toolName: string;
      mutationSnapshot?: { id: string; targetId: string };
    };
    expect(aiCreateJson.tier).toBe(1);
    expect(aiCreateJson.toolName).toBe('create_ai_session');
    expect(aiCreateJson.mutationSnapshot?.id).toBeTruthy();

    // Copilot Tier 0 List
    const aiList = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ message: 'Lihat daftar sesi obrolan' }),
    });
    expect(aiList.status).toBe(200);
    const aiListJson = (await aiList.json()) as { tier: number; toolName: string; reply: string };
    expect(aiListJson.tier).toBe(0);
    expect(aiListJson.toolName).toBe('list_ai_sessions');
    expect(aiListJson.reply).toContain('Persiapan PTS Kelas 8');

    // Copilot Tier 1 Rename + Undo
    const aiRename = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ message: 'Ubah nama sesi obrolan Persiapan PTS menjadi Evaluasi Kelas 8A' }),
    });
    expect(aiRename.status).toBe(200);
    const aiRenameJson = (await aiRename.json()) as {
      tier: number;
      toolName: string;
      mutationSnapshot?: { id: string };
    };
    expect(aiRenameJson.tier).toBe(1);
    expect(aiRenameJson.toolName).toBe('rename_ai_session');
    expect(aiRenameJson.mutationSnapshot?.id).toBeTruthy();

    const undoRename = await app.request(`/api/v1/ai/mutations/${aiRenameJson.mutationSnapshot!.id}/undo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({}),
    });
    expect(undoRename.status).toBe(200);

    // Undo AI Create removes created room
    const undoCreate = await app.request(`/api/v1/ai/mutations/${aiCreateJson.mutationSnapshot!.id}/undo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({}),
    });
    expect(undoCreate.status).toBe(200);

    // Tier 2 Delete + Confirm
    const aiDel = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ message: 'Hapus sesi obrolan Catatan Kuis Diubah' }),
    });
    expect(aiDel.status).toBe(202);
    const aiDelJson = (await aiDel.json()) as {
      status: string;
      toolName: string;
      workflow: { id: string };
    };
    expect(aiDelJson.status).toBe('awaiting_confirmation');
    expect(aiDelJson.toolName).toBe('delete_ai_session');

    const confirmRes = await app.request(`/api/v1/ai/workflows/${aiDelJson.workflow.id}/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(confirmRes.status).toBe(200);
    const confirmJson = (await confirmRes.json()) as { workflow: { status: string } };
    expect(confirmJson.workflow.status).toBe('completed');

    // Tier 3 Forbidden stays hard-blocked
    const tier3 = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ message: 'Tampilkan api key dan rahasia workspace' }),
    });
    expect(tier3.status).toBe(403);
  });
});
