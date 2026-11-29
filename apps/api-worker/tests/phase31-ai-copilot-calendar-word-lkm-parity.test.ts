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
    AUTH_SECRET: 'phase31-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase31-master-key-32-chars-minimum-len',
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

describe('Phase 31: AI Copilot Calendar 1 Tahun, Mode Pengolah Kata, and LKM Publish Parity', () => {
  it('exposes the 5 new calendar/word/LKM tools to Owner only and blocks students with 403', async () => {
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
    const data = (await allowed.json()) as { tools: Array<{ name: string; tier: number }> };
    const names = new Set(data.tools.map((t) => t.name));

    for (const expectedTool of [
      'create_academic_calendar',
      'reschedule_calendar_slot',
      'update_rpm_word_document',
      'publish_lkm_material',
      'delete_academic_calendar',
    ]) {
      expect(names.has(expectedTool)).toBe(true);
    }
  });

  it('creates a 1-year academic calendar via Indonesian NL command and deletes it cleanly on 1-Click Undo', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const beforeCount = (await store.listAcademicCalendars(DEMO_WORKSPACE_ID)).length;

    const created = await postChat(app, ownerCookie, {
      message: 'Buat kalender akademik Bahasa Inggris Kelas 7 Senin Kamis 1 tahun',
    });
    expect(created.status).toBe(200);
    expect(created.body.toolName).toBe('create_academic_calendar');
    expect(created.body.tier).toBe(1);
    expect(created.body.mutationSnapshot?.id).toBeTruthy();

    const afterCreate = await store.listAcademicCalendars(DEMO_WORKSPACE_ID);
    expect(afterCreate.length).toBe(beforeCount + 1);
    const createdCal = afterCreate.find((c) => c.id === created.body.calendar?.id);
    expect(createdCal).toBeTruthy();
    expect(createdCal!.gradeLevel).toBe('7');
    expect(createdCal!.meetingDays).toEqual(['mon', 'thu']);
    expect(createdCal!.scheduleEntries.length).toBeGreaterThan(20);

    const undone = await undoMutation(app, ownerCookie, created.body.mutationSnapshot.id);
    expect(undone.status).toBe(200);
    expect(undone.body.undone).toBe(true);
    const afterUndo = await store.listAcademicCalendars(DEMO_WORKSPACE_ID);
    expect(afterUndo.length).toBe(beforeCount);
    expect(afterUndo.some((c) => c.id === createdCal!.id)).toBe(false);
  });

  it('reschedules an academic calendar meeting slot via NL command and restores original date on Undo', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const cals = await store.listAcademicCalendars(DEMO_WORKSPACE_ID);
    expect(cals.length).toBeGreaterThan(0);
    const targetSlot = cals[0]!.scheduleEntries[0]!;
    const origDate = targetSlot.date;
    const movedDate = '2026-08-29';

    const resched = await postChat(app, ownerCookie, {
      message: `Geser pertemuan kalender dari ${origDate} ke ${movedDate}`,
    });
    expect(resched.status).toBe(200);
    expect(resched.body.toolName).toBe('reschedule_calendar_slot');
    expect(resched.body.tier).toBe(1);
    expect(resched.body.mutationSnapshot?.id).toBeTruthy();

    const updatedCals = await store.listAcademicCalendars(DEMO_WORKSPACE_ID);
    const updatedSlot = updatedCals[0]!.scheduleEntries.find((s) => s.id === targetSlot.id);
    expect(updatedSlot?.date).toBe(movedDate);

    const undone = await undoMutation(app, ownerCookie, resched.body.mutationSnapshot.id);
    expect(undone.status).toBe(200);
    expect(undone.body.undone).toBe(true);
    const restoredCals = await store.listAcademicCalendars(DEMO_WORKSPACE_ID);
    const restoredSlot = restoredCals[0]!.scheduleEntries.find((s) => s.id === targetSlot.id);
    expect(restoredSlot?.date).toBe(origDate);
  });

  it('switches RPM into sanitized Word Processor mode (F4 landscape) and restores previous state on Undo', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const beforeRpms = await store.listActiveRpms(DEMO_WORKSPACE_ID);
    expect(beforeRpms.length).toBeGreaterThan(0);
    const targetRpm = beforeRpms[0]!;
    const origEditorMode = targetRpm.content.editorMode;
    const origHtml = targetRpm.content.richDocumentHtml;

    const savedWord = await postChat(app, ownerCookie, {
      message: `Aktifkan mode pengolah kata RPM ${targetRpm.title} kertas F4 lanskap isi naskah: <h2>Rencana Inti</h2><p>Greeting dan perkenalan.</p><script>alert(1)</script>`,
    });
    expect(savedWord.status).toBe(200);
    expect(savedWord.body.toolName).toBe('update_rpm_word_document');
    expect(savedWord.body.tier).toBe(1);
    expect(savedWord.body.mutationSnapshot?.id).toBeTruthy();

    const afterRpms = await store.listActiveRpms(DEMO_WORKSPACE_ID);
    const updatedRpm = afterRpms.find((r) => r.id === targetRpm.id)!;
    expect(updatedRpm.content.editorMode).toBe('word_processor');
    expect(updatedRpm.content.richDocumentMeta?.paperSize).toBe('F4');
    expect(updatedRpm.content.richDocumentMeta?.orientation).toBe('landscape');
    expect(updatedRpm.content.richDocumentHtml).toContain('<h2>Rencana Inti</h2>');
    expect(updatedRpm.content.richDocumentHtml).not.toContain('<script>');

    const undone = await undoMutation(app, ownerCookie, savedWord.body.mutationSnapshot.id);
    expect(undone.status).toBe(200);
    expect(undone.body.undone).toBe(true);
    const restoredRpm = (await store.listActiveRpms(DEMO_WORKSPACE_ID)).find((r) => r.id === targetRpm.id)!;
    expect(restoredRpm.content.editorMode).toBe(origEditorMode);
    expect(restoredRpm.content.richDocumentHtml).toBe(origHtml);
  });

  it('requires Tier 2 confirmation to publish LKM to class 8A materials and to delete an academic calendar, while keeping Tier 3 blocked', async () => {
    const { app, store } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    const tier3 = await postChat(app, ownerCookie, {
      message: 'Jalankan raw sql hapus kalender',
      requestedTool: 'raw_sql',
    });
    expect(tier3.status).toBe(403);
    expect(tier3.body.code).toBe('AI_TIER3_FORBIDDEN');

    const pubReq = await postChat(app, ownerCookie, {
      message: 'Terbitkan LKM ke kelas 8A',
    });
    expect(pubReq.status).toBe(202);
    expect(pubReq.body.toolName).toBe('publish_lkm_material');
    expect(pubReq.body.tier).toBe(2);
    expect(pubReq.body.status).toBe('awaiting_confirmation');
    expect(pubReq.body.workflow?.id).toBeTruthy();

    const pubConfirm = await confirmWorkflow(app, ownerCookie, pubReq.body.workflow.id, 'approve');
    expect(pubConfirm.status).toBe(200);
    expect(pubConfirm.body.workflow?.status).toBe('completed');
    const publishedId = pubConfirm.body.workflow?.resultJson?.material?.id as string;
    expect(publishedId).toBeTruthy();

    const matRes = await app.request('/api/v1/materials', {
      headers: { cookie: studentCookie },
    });
    expect(matRes.status).toBe(200);
    const matBody = (await matRes.json()) as { items: Array<{ id: string; title: string }> };
    expect(matBody.items.some((m) => m.id === publishedId)).toBe(true);

    const tempCal = await postChat(app, ownerCookie, {
      message: 'Buat kalender akademik Bahasa Inggris Kelas 9 Sementara 1 tahun',
    });
    expect(tempCal.status).toBe(200);
    const tempCalId = tempCal.body.calendar?.id as string;
    expect(tempCalId).toBeTruthy();

    const delReq = await postChat(app, ownerCookie, {
      message: 'Hapus kalender akademik Sementara',
    });
    expect(delReq.status).toBe(202);
    expect(delReq.body.toolName).toBe('delete_academic_calendar');
    expect(delReq.body.tier).toBe(2);
    expect(delReq.body.status).toBe('awaiting_confirmation');

    const delConfirm = await confirmWorkflow(app, ownerCookie, delReq.body.workflow.id, 'approve');
    expect(delConfirm.status).toBe(200);
    expect(delConfirm.body.workflow?.status).toBe('completed');

    const remainingCals = await store.listAcademicCalendars(DEMO_WORKSPACE_ID);
    expect(remainingCals.some((c) => c.id === tempCalId)).toBe(false);
  });

  it('maintains layman Indonesian labels in AiCopilotDock with zero Unicode dashes', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const dockSrc = fs.readFileSync(path.resolve(here, '../../web/src/components/AiCopilotDock.tsx'), 'utf8');
    const engineSrc = fs.readFileSync(path.resolve(here, '../src/ai/copilot-crud-engine.ts'), 'utf8');

    expect(dockSrc).toContain('Buat kalender 1 tahun');
    expect(dockSrc).toContain('Atur mode Pengolah Kata F4');
    expect(dockSrc).toContain('Terbitkan LKM ke siswa');
    expect(dockSrc).toContain('publish_lkm_material');
    expect(dockSrc).toContain('delete_academic_calendar');
    expect(dockSrc).not.toMatch(/[\u2013\u2014]/);
    expect(engineSrc).not.toMatch(/[\u2013\u2014]/);
  });
});
