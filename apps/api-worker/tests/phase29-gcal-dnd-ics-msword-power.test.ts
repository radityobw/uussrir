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

async function buildPhase29Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase29-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase29-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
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
  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0];
  }

  return { app, loginAs };
}

describe('Phase 29 Gate: Google Calendar Drag-Drop/Search/ICS Export & MS Word Outline/Shortcuts/Templates', () => {
  it('exports RFC 5545 iCalendar (.ics) with teaching slots and holidays, enforces RBAC and 404', async () => {
    const { app, loginAs } = await buildPhase29Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    const listRes = await app.request('/api/v1/academic-calendars', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(listRes.status).toBe(200);
    const calId = ((await listRes.json()) as { items: Array<{ id: string }> }).items[0].id;

    // 1. Valid Owner .ics export
    const icsRes = await app.request(`/api/v1/academic-calendars/${calId}/export.ics`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get('content-type')).toContain('text/calendar');
    expect(icsRes.headers.get('content-disposition')).toContain('.ics');

    const icsText = await icsRes.text();
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('END:VCALENDAR');
    expect(icsText).toContain('BEGIN:VEVENT');
    expect(icsText).toContain('DTSTART;VALUE=DATE:');
    expect(icsText).toContain('Bahasa Inggris P1');

    // 2. Student denied 403, missing calendar 404
    const studentDeny = await app.request(`/api/v1/academic-calendars/${calId}/export.ics`, {
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(studentDeny.status).toBe(403);

    const notFound = await app.request('/api/v1/academic-calendars/00000000-0000-4000-8000-000000999999/export.ics', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(notFound.status).toBe(404);
  });

  it('wires Google Calendar drag-drop, search, .ics export & MS Word outline, shortcuts, templates & LKM bridge with zero slop', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const files = [
      'apps/web/src/components/CalendarMonthWidget.tsx',
      'apps/web/src/components/WordProcessorEditor.tsx',
      'apps/web/src/components/WorksheetBuilderPanel.tsx',
      'apps/web/src/components/RpmBuilderView.tsx',
      'apps/web/src/App.tsx',
    ];
    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const rel of files) {
      const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      expect(src).not.toContain('\u2014');
      expect(src).not.toContain('\u2013');
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }

    const calSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/CalendarMonthWidget.tsx'), 'utf8');
    expect(calSrc).toContain('handleDropOnDate');
    expect(calSrc).toContain('searchQuery');
    expect(calSrc).toContain('Ekspor (.ics)');

    const wordSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/WordProcessorEditor.tsx'), 'utf8');
    expect(wordSrc).toContain('Panel Navigasi');
    expect(wordSrc).toContain('handleEditorKeyDown');
    expect(wordSrc).toContain('hasUnsavedChanges');
    expect(wordSrc).toContain('Surat Wali Murid');
    expect(wordSrc).toContain('Soal Ulangan');
    expect(wordSrc).toContain('Warna Sel:');
    expect(wordSrc).toContain('Garis / Tanpa Garis');

    const wsSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/WorksheetBuilderPanel.tsx'), 'utf8');
    expect(wsSrc).toContain('Edit LKM di Mode MS Word');

    const appSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/App.tsx'), 'utf8');
    expect(appSrc).toContain('Kalender Akademik (Google Calendar)');
    expect(appSrc).toContain('Pengolah Kata (Mode MS Word)');
  });
});
