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
import { extractHtmlFromDocxBytes } from '../src/exporters/docx-importer.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase28Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase28-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase28-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
  });

  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL);
  const embeddings = new LocalHashEmbeddingAdapter(128);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage,
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings,
    aiGateway: new SafeRuleBasedAIGateway(),
  };

  const store = await createSeededDemoStore(embeddings);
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

  return { app, storage, loginAs };
}

describe('Phase 28 Gate: Google Calendar Interactive Widget & Microsoft Word-Style RPM/LKM Processor', () => {
  it('saves Word Processor RPM with F4 landscape layout, strips XSS tags/handlers, and exports clean HTML/PDF/DOCX + round-trip DOCX import', async () => {
    const { app, storage, loginAs } = await buildPhase28Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    const richHtmlInput = `
      <h1 style="text-align: center;">RENCANA PEMBELAJARAN HARIAN BAHASA INGGRIS</h1>
      <p onclick="alert(1)"><strong>Materi Pokok:</strong> <em>Greeting Cards &amp; Wishes</em></p>
      <script>window.__xss = true;</script>
      <ul>
        <li>Membaca contoh kartu ucapan berbahasa Inggris</li>
        <li>Menulis kartu ucapan kreatif berkelompok</li>
      </ul>
      <table>
        <tbody>
          <tr><th>Tahap</th><th>Kegiatan</th></tr>
          <tr><td>Pembuka</td><td>Salam dan tanya jawab kartu ucapan</td></tr>
          <tr><td>Inti</td><td>Proyek membuat kartu ucapan kelas 8A</td></tr>
        </tbody>
      </table>
      <hr data-page-break="1" />
      <h2>Lampiran Penilaian</h2>
      <p>Rubrik ketepatan kosakata dan ejaan.</p>
    `;

    const createRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Word Processor Greeting Cards (F4 Lanskap)',
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        changeSummary: 'Susun lewat Pengolah Kata Mode Word',
        content: {
          className: '8A',
          durationMinutes: 80,
          meetingCount: 1,
          topic: 'Greeting Cards',
          editorMode: 'word_processor',
          richDocumentHtml: richHtmlInput,
          richDocumentMeta: {
            paperSize: 'F4',
            orientation: 'landscape',
            marginPreset: 'narrow',
            headerText: 'SMP Negeri 4 Kota Serang - Perangkat Bahasa Inggris',
            footerText: 'Semester Ganjil 2026/2027',
            showPageNumbers: true,
          },
          includeLetterhead: true,
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as {
      rpm: { id: string; content: { richDocumentHtml?: string; editorMode?: string } };
    }).rpm;
    expect(created.content.editorMode).toBe('word_processor');
    expect(created.content.richDocumentHtml).not.toContain('<script');
    expect(created.content.richDocumentHtml).not.toContain('onclick');
    expect(created.content.richDocumentHtml).toContain('Greeting Cards');

    // 1. HTML export uses F4 landscape CSS and stripped HTML
    const htmlExport = await app.request(`/api/v1/rpms/${created.id}/export?format=html&letterhead=1&source=word`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(htmlExport.status).toBe(200);
    const htmlText = await htmlExport.text();
    expect(htmlText).toContain('size: 215mm 330mm landscape');
    expect(htmlText).toContain('margin: 13mm');
    expect(htmlText).toContain('RENCANA PEMBELAJARAN HARIAN BAHASA INGGRIS');
    expect(htmlText).not.toContain('<script');

    // 2. PDF export produces multi-page PDF (%PDF-) due to explicit page break
    const pdfExport = await app.request(`/api/v1/rpms/${created.id}/export?format=pdf&letterhead=1&docPart=combined&source=word`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(pdfExport.status).toBe(200);
    const pdfBytes = new Uint8Array(await pdfExport.arrayBuffer());
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-');
    expect(new TextDecoder().decode(pdfBytes)).toContain('Halaman 1 dari');

    // 3. DOCX export produces valid ZIP archive + round-trip import-docx restores headings & tables cleanly
    const docxExport = await app.request(`/api/v1/rpms/${created.id}/export?format=docx&letterhead=1&source=word`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(docxExport.status).toBe(200);
    const docxBytes = new Uint8Array(await docxExport.arrayBuffer());
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);

    const extracted = extractHtmlFromDocxBytes(docxBytes);
    expect(extracted.html).toContain('RENCANA PEMBELAJARAN HARIAN BAHASA INGGRIS');
    expect(extracted.html).toContain('<table');
    expect(extracted.wordCount).toBeGreaterThan(10);

    const importRes = await app.request('/api/v1/rpms/import-docx', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'modul-guru.docx',
        contentBase64: Buffer.from(docxBytes).toString('base64'),
      }),
    });
    expect(importRes.status).toBe(200);
    const importBody = (await importRes.json()) as { html: string; titleSuggestion: string; wordCount: number };
    expect(importBody.titleSuggestion).toBe('modul-guru');
    expect(importBody.html).toContain('Proyek membuat kartu ucapan kelas 8A');

    // Non-DOCX archive returns 422; student cannot import
    const badDocxRes = await app.request('/api/v1/rpms/import-docx', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'fake.docx', contentBase64: Buffer.from('not-a-zip').toString('base64') }),
    });
    expect(badDocxRes.status).toBe(422);

    const studentImport = await app.request('/api/v1/rpms/import-docx', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'x.docx', contentBase64: Buffer.from(docxBytes).toString('base64') }),
    });
    expect(studentImport.status).toBe(403);

    // 4. Verified PNG asset resolution endpoint for Word Processor image insertion
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const initPng = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'diagram-grammar.png',
        mimeType: 'image/png',
        sizeBytes: pngBytes.byteLength,
        category: 'image',
      }),
    });
    expect(initPng.status).toBe(200);
    const pngMeta = (await initPng.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(pngMeta.objectKey, pngBytes, 'image/png');
    await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: pngMeta.fileId, objectKey: pngMeta.objectKey }),
    });

    const assetUrlRes = await app.request(`/api/v1/rpms/assets/${pngMeta.fileId}/url`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(assetUrlRes.status).toBe(200);
    const assetJson = (await assetUrlRes.json()) as { url: string; filename: string; mimeType: string };
    expect(assetJson.filename).toBe('diagram-grammar.png');
    expect(assetJson.mimeType).toBe('image/png');

    const studentAssetDeny = await app.request(`/api/v1/rpms/assets/${pngMeta.fileId}/url`, {
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(studentAssetDeny.status).toBe(403);
  });

  it('blocks internal SSRF image targets embedded inside rich Word Processor HTML (TM-10)', async () => {
    const { app, loginAs } = await buildPhase28Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const ssrfRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'SSRF Blocked Word Doc',
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        content: {
          editorMode: 'word_processor',
          richDocumentHtml: '<p>Test</p><img src="http://169.254.169.254/latest/meta-data" alt="bad" />',
        },
      }),
    });
    expect(ssrfRes.status).toBe(422);
    expect(((await ssrfRes.json()) as { code: string }).code).toBe('SSRF_URL_BLOCKED');
  });

  it('wires Google Calendar views, Dashboard mini calendar & 4-tab MS Word ribbon cleanly without Unicode dashes or slop colors', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const files = [
      'apps/web/src/components/CalendarMonthWidget.tsx',
      'apps/web/src/components/WordProcessorEditor.tsx',
      'apps/web/src/components/AcademicCalendarPanel.tsx',
      'apps/web/src/components/TeacherDashboardView.tsx',
      'apps/web/src/components/RpmBuilderView.tsx',
    ];
    const forbiddenColorRegex = /\b(?:bg|text|from|to|via)-(?:purple|indigo|violet|cyan)-\d{2,3}\b/;
    for (const rel of files) {
      const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      expect(src).not.toContain('\u2014');
      expect(src).not.toContain('\u2013');
      expect(forbiddenColorRegex.test(src)).toBe(false);
    }

    const calSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/CalendarMonthWidget.tsx'), 'utf8');
    expect(calSrc).toContain('Hari Ini');
    expect(calSrc).toContain('Kalender Saya');
    expect(calSrc).toContain('Bulan');
    expect(calSrc).toContain('Minggu');
    expect(calSrc).toContain('Agenda');
    expect(calSrc).toContain('Tahun');

    const dashSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/TeacherDashboardView.tsx'), 'utf8');
    expect(dashSrc).toContain('<CalendarMonthWidget');
    expect(dashSrc).toContain('uussrir_rpm_tab');

    const wordSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/WordProcessorEditor.tsx'), 'utf8');
    expect(wordSrc).toContain('Beranda');
    expect(wordSrc).toContain('Sisipkan');
    expect(wordSrc).toContain('Tata Letak');
    expect(wordSrc).toContain('Tampilan & Ekspor');
    expect(wordSrc).toContain('Alat Tabel');
    expect(wordSrc).toContain('Impor File Word (.docx)');

    const rpmSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/RpmBuilderView.tsx'), 'utf8');
    expect(rpmSrc).toContain('Buka di Dokumen Word');
    expect(rpmSrc).toContain('uussrir_word_handoff');

    const wordWorkspaceSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/WordWorkspaceView.tsx'), 'utf8');
    expect(wordWorkspaceSrc).toContain('<WordProcessorEditor');
  });
});
