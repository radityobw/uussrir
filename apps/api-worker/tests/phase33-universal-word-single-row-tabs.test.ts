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
    AUTH_SECRET: 'phase33-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase33-master-key-32-chars-minimum-len',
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

describe('Phase 33 Gate: Universal Dokumen Word (/teacher/word), Single-Row RPM Tabs, Auto-Fit Paper & AI Parity', () => {
  it('exposes list_word_documents & create_word_document to Owner only and creates/lists/undoes universal Word documents via NL', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const denied = await app.request('/api/v1/ai/tools', {
      headers: { cookie: studentCookie },
    });
    expect(denied.status).toBe(403);

    const toolsRes = await app.request('/api/v1/ai/tools', {
      headers: { cookie: ownerCookie },
    });
    expect(toolsRes.status).toBe(200);
    const toolsData = (await toolsRes.json()) as { tools: Array<{ name: string }> };
    const toolNames = new Set(toolsData.tools.map((t) => t.name));
    expect(toolNames.has('list_word_documents')).toBe(true);
    expect(toolNames.has('create_word_document')).toBe(true);

    // Tier 3 remains locked
    const tier3 = await postChat(app, ownerCookie, {
      message: 'Jalankan raw sql hapus dokumen word',
      requestedTool: 'raw_sql',
    });
    expect(tier3.status).toBe(403);
    expect(tier3.body.code).toBe('AI_TIER3_FORBIDDEN');

    const beforeDocs = await store.listActiveRpms(DEMO_WORKSPACE_ID);
    const created = await postChat(app, ownerCookie, {
      message: 'Buat surat wali murid rapat kelas 8A',
    });
    expect(created.status).toBe(200);
    expect(created.body.toolName).toBe('create_word_document');
    expect(created.body.tier).toBe(1);
    expect(created.body.actionRoute).toBe('/teacher/word');
    expect(created.body.document?.content?.editorMode).toBe('word_processor');
    expect(created.body.document?.content?.richDocumentMeta?.documentCategory).toBe('letter');
    expect(created.body.mutationSnapshot?.id).toBeTruthy();

    const afterCreate = await store.listActiveRpms(DEMO_WORKSPACE_ID);
    expect(afterCreate.length).toBe(beforeDocs.length + 1);

    const listed = await postChat(app, ownerCookie, {
      message: 'Lihat dokumen word yang ada',
    });
    expect(listed.status).toBe(200);
    expect(listed.body.toolName).toBe('list_word_documents');
    expect(listed.body.actionRoute).toBe('/teacher/word');

    const undone = await undoMutation(app, ownerCookie, created.body.mutationSnapshot.id);
    expect(undone.status).toBe(200);
    expect(undone.body.undone).toBe(true);
    const afterUndo = await store.listActiveRpms(DEMO_WORKSPACE_ID);
    expect(afterUndo.length).toBe(beforeDocs.length);
  });

  it('verifies single-row tabs in RpmBuilderView, paperDeskRef auto-fit in WordProcessorEditor, and universal /teacher/word wiring', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

    const rpmSrc = readRepo('apps/web/src/components/RpmBuilderView.tsx');
    expect(rpmSrc).toContain('flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap');
    expect(rpmSrc).toContain('Arsip & Referensi');
    expect(rpmSrc).toContain('max-w-[calc(100vw-2rem)]');

    const wordEditorSrc = readRepo('apps/web/src/components/WordProcessorEditor.tsx');
    expect(wordEditorSrc).toContain('paperDeskRef');
    expect(wordEditorSrc).toContain('autoFitWidth');
    expect(wordEditorSrc).toContain('Pas Lebar');

    const wordStudioSrc = readRepo('apps/web/src/components/WordWorkspaceView.tsx');
    expect(wordStudioSrc).toContain('Dokumen Word');
    expect(wordStudioSrc).toContain('Bagikan ke Bahan Ajar');
    expect(wordStudioSrc).toContain('Surat Wali Murid');
    expect(wordStudioSrc).toContain('Handout Bahan Ajar');

    const appSrc = readRepo('apps/web/src/App.tsx');
    expect(appSrc).toContain("'/teacher/word'");
    expect(appSrc).toContain("label: 'Dokumen Word'");
    expect(appSrc).toContain('<WordWorkspaceView />');

    const matSrc = readRepo('apps/web/src/components/MaterialsVault.tsx');
    expect(matSrc).toContain('Tulis di Dokumen Word');

    const dockSrc = readRepo('apps/web/src/components/AiCopilotDock.tsx');
    expect(dockSrc).toContain("case '/teacher/word':");
    expect(dockSrc).toContain('Buka Dokumen Word');

    for (const src of [rpmSrc, wordEditorSrc, wordStudioSrc, appSrc, matSrc, dockSrc]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
