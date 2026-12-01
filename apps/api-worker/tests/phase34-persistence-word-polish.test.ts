import fs from 'node:fs';
import os from 'node:os';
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
import { createPersistentDemoStore } from '../src/store/local-demo-persist.js';
import { DEMO_WORKSPACE_ID } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

function buildEnvAndAdapters() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase34-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase34-master-key-32-chars-minimum-len',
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
  return { env, adapters };
}

describe('Phase 34 Gate: Persistent Demo Store, Word Title Affordance, Print Fallback & Dashboard Shortcut', () => {
  it('persists sessions, renamed RPMs, new Word documents, and Date objects cleanly across simulated server restarts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uussrir-demo-persist-'));
    const stateFile = path.join(tmpDir, 'state.json');

    try {
      const { env, adapters } = buildEnvAndAdapters();
      const boot1 = await createPersistentDemoStore(adapters.embeddings, stateFile);
      const app1 = createApp({ store: boot1.store, env, adapters });

      const loginRes = await app1.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
      });
      expect(loginRes.status).toBe(200);
      const cookie = loginRes.headers.get('set-cookie')!.split(';')[0]!;

      const list1 = await app1.request('/api/v1/rpms', { headers: { cookie } });
      expect(list1.status).toBe(200);
      const list1Body = (await list1.json()) as { items: Array<{ id: string; title: string }> };
      expect(list1Body.items.length).toBeGreaterThan(0);
      const targetRpm = list1Body.items[0]!;

      const patchRes = await app1.request(`/api/v1/rpms/${targetRpm.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
        body: JSON.stringify({
          title: 'RPM Bab Greeting Card (SMPN 4 Serang)',
          changeSummary: 'Ubah judul oleh guru',
        }),
      });
      expect(patchRes.status).toBe(200);

      const chatRes = await app1.request('/api/v1/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
        body: JSON.stringify({ message: 'Buat surat wali murid rapat evaluasi semester' }),
      });
      expect(chatRes.status).toBe(200);

      boot1.flushNow();
      expect(fs.existsSync(stateFile)).toBe(true);

      // Restart simulation: brand-new store & app reading the persisted file
      const boot2 = await createPersistentDemoStore(adapters.embeddings, stateFile);
      const app2 = createApp({ store: boot2.store, env, adapters });

      const meRes = await app2.request('/api/v1/auth/me', { headers: { cookie } });
      expect(meRes.status).toBe(200);

      const list2 = await app2.request('/api/v1/rpms', { headers: { cookie } });
      expect(list2.status).toBe(200);
      const list2Body = (await list2.json()) as { items: Array<{ id: string; title: string }> };
      expect(list2Body.items.some((r) => r.id === targetRpm.id && r.title === 'RPM Bab Greeting Card (SMPN 4 Serang)')).toBe(
        true
      );
      expect(list2Body.items.some((r) => r.title.toLowerCase().includes('surat wali murid'))).toBe(true);

      const persistedRpms = await boot2.store.listActiveRpms(DEMO_WORKSPACE_ID);
      expect(persistedRpms[0]?.updatedAt instanceof Date).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('polishes WordProcessorEditor title edit cue & deduplication, offline reconnect banner, Dashboard shortcut, and gitignore', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const readRepo = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

    const wordEditorSrc = readRepo('apps/web/src/components/WordProcessorEditor.tsx');
    expect(wordEditorSrc).toContain('Klik untuk mengubah judul dokumen');
    expect(wordEditorSrc).toContain('handlePrintLocal');
    expect(wordEditorSrc).toContain('Unduh HTML');
    expect(wordEditorSrc.match(/<span>Panel Navigasi<\/span>/g)?.length ?? 0).toBe(1);

    const rpmSrc = readRepo('apps/web/src/components/RpmBuilderView.tsx');
    expect(rpmSrc).toContain('<OfflineReconnectBanner');

    const wordStudioSrc = readRepo('apps/web/src/components/WordWorkspaceView.tsx');
    expect(wordStudioSrc).toContain('<OfflineReconnectBanner');

    const bannerSrc = readRepo('apps/web/src/components/OfflineReconnectBanner.tsx');
    expect(bannerSrc).toContain('Masuk ke Akun Guru');
    expect(bannerSrc).toContain('Coba Sambung Ulang');

    const dashSrc = readRepo('apps/web/src/components/TeacherDashboardView.tsx');
    expect(dashSrc).toContain("'/teacher/word'");
    expect(dashSrc).toContain('Dokumen Word');

    const gitignoreSrc = readRepo('.gitignore');
    expect(gitignoreSrc).toContain('.local-demo-state.json');

    for (const src of [wordEditorSrc, rpmSrc, wordStudioSrc, dashSrc]) {
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
