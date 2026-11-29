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
import { extractCalendarEventsFromText, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase27Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase27-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase27-master-key-32-chars-minimum-len',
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

  return { app, storage, store, loginAs };
}

describe('Phase 27 Gate: 1-Year 2x/Week Academic Calendar, Modular RPM, Multi-Meeting & Linked LKM', () => {
  it('supports seeded SMPN 4 Kota Serang calendar, PDF/PNG/DOCX attachment, text event extraction, and holiday sync', async () => {
    const { app, storage, loginAs } = await buildPhase27Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    // 1. Seeded 1-year calendar exists for Ibu Uus (2 meetings/week)
    const listRes = await app.request('/api/v1/academic-calendars', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      items: Array<{
        id: string;
        meetingsPerWeek: number;
        stats: { semester1Meetings: number; semester2Meetings: number; totalMeetings: number };
      }>;
    };
    expect(listBody.items.length).toBeGreaterThanOrEqual(1);
    expect(listBody.items[0].meetingsPerWeek).toBe(2);
    expect(listBody.items[0].stats.semester1Meetings).toBeGreaterThan(20);
    expect(listBody.items[0].stats.semester2Meetings).toBeGreaterThan(20);

    // 2. Upload PNG calendar reference file (PDF/DOCX/PNG/JPEG supported, SVG rejected)
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const initPng = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'kaldik-smpn4-serang-2026.png',
        mimeType: 'image/png',
        sizeBytes: pngBytes.byteLength,
        category: 'image',
      }),
    });
    expect(initPng.status).toBe(200);
    const pngMeta = (await initPng.json()) as { fileId: string; objectKey: string };
    storage.putObjectBytes(pngMeta.objectKey, pngBytes, 'image/png');
    const completePng = await app.request('/api/v1/uploads/complete', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: pngMeta.fileId, objectKey: pngMeta.objectKey }),
    });
    expect(completePng.status).toBe(200);

    // SVG upload must be rejected (422)
    const svgReject = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'kaldik.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 120,
        category: 'image',
      }),
    });
    expect(svgReject.status).toBe(422);

    // 3. Extract calendar dates from Indonesian & ISO notes cleanly
    const parsedNotes = extractCalendarEventsFromText(
      '14-18 September 2026 Penilaian Tengah Semester Ganjil\n2026-10-08 Rapat Kerja Guru Kota Serang'
    );
    expect(parsedNotes.length).toBe(2);
    expect(parsedNotes[0].date).toBe('2026-09-14');
    expect(parsedNotes[0].endDate).toBe('2026-09-18');
    expect(parsedNotes[1].date).toBe('2026-10-08');

    // 4. Create new 1-year Bahasa Inggris Kelas 7 calendar (Selasa & Jumat)
    const createRes = await app.request('/api/v1/academic-calendars', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Kalender Bahasa Inggris Kelas 7 (2026/2027)',
        schoolName: 'SMP Negeri 4 Kota Serang',
        subject: 'Bahasa Inggris',
        gradeLevel: '7',
        meetingDays: ['tue', 'fri'],
        semester1Start: '2026-07-13',
        semester1End: '2026-12-18',
        semester2Start: '2027-01-04',
        semester2End: '2027-06-18',
        referenceFileId: pngMeta.fileId,
        referenceExcerpt: '2026-10-09 Pelatihan Literasi Guru\n14-18 September 2026 STS Ganjil',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = ((await createRes.json()) as {
      calendar: {
        id: string;
        referenceFileId: string | null;
        scheduleEntries: Array<{ id: string; semester: '1' | '2'; date: string; topic: string; rpmId: string | null }>;
      };
    }).calendar;
    expect(created.referenceFileId).toBe(pngMeta.fileId);
    // Blocked custom date 2026-10-09 (Friday) must not appear in meeting slots
    expect(created.scheduleEntries.some((s) => s.date === '2026-10-09')).toBe(false);

    // Signed URL endpoint returns embedded calendar attachment metadata
    const fileUrlRes = await app.request(`/api/v1/academic-calendars/${created.id}/file-url`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(fileUrlRes.status).toBe(200);
    const fileUrlBody = (await fileUrlRes.json()) as { url: string; filename: string; mimeType: string };
    expect(fileUrlBody.filename).toBe('kaldik-smpn4-serang-2026.png');
    expect(fileUrlBody.mimeType).toBe('image/png');

    // Edit slot topic then regenerateSchedule -> edited topic stays preserved
    const modifiedSlots = created.scheduleEntries.map((slot, idx) =>
      idx === 0 ? { ...slot, topic: 'Unit 1: About Me (Perkenalan Diri)' } : slot
    );
    const patchRes = await app.request(`/api/v1/academic-calendars/${created.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scheduleEntries: modifiedSlots,
        regenerateSchedule: true,
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = ((await patchRes.json()) as {
      calendar: { scheduleEntries: Array<{ topic: string }> };
    }).calendar;
    expect(patched.scheduleEntries[0].topic).toBe('Unit 1: About Me (Perkenalan Diri)');

    // Student cannot create or delete owner calendar
    const studentDelete = await app.request(`/api/v1/academic-calendars/${created.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(studentDelete.status).toBe(403);

    // National holiday sync endpoint returns structured Indonesian holidays (public API or built-in fallback)
    const syncRes = await app.request('/api/v1/academic-calendars/sync-holidays', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ years: [2026] }),
    });
    expect(syncRes.status).toBe(200);
    const syncBody = (await syncRes.json()) as { source: string; events: Array<{ date: string; title: string }> };
    expect(['public_api', 'builtin_skb']).toContain(syncBody.source);
    expect(syncBody.events.length).toBeGreaterThanOrEqual(5);

    const deleteRes = await app.request(`/api/v1/academic-calendars/${created.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(deleteRes.status).toBe(200);
  });

  it('supports modular non-hardcoded RPM sections, multi-meeting scenarios, LKM PDF/DOCX/HTML export & publishing to students', async () => {
    const { app, loginAs } = await buildPhase27Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    const rpmRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Recount Text (2 Pertemuan Modular)',
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        changeSummary: 'Format modular + LKM',
        content: {
          className: '8A',
          durationMinutes: 160,
          meetingCount: 2,
          meetingRangeLabel: 'Pertemuan 5-6',
          scheduledDates: ['2026-08-03', '2026-08-06'],
          topic: 'Recount Text: Independence Day Experience',
          cpText: 'Peserta didik memahami dan menulis teks recount pengalaman pribadi.',
          tpList: ['Mengidentifikasi verb-2 dalam teks recount', 'Menulis 1 paragraf recount sederhana'],
          learningMaterials: 'Orientation, Events, Re-orientation, serta Regular/Irregular Past Verbs.',
          graduateProfileDimensions: ['Penalaran Kritis', 'Komunikasi'],
          layoutPreset: 'custom_modular',
          sectionBlocks: [
            { id: 'b-mat', key: 'materials', title: 'Materi Inti Bahasa Inggris', enabled: true },
            { id: 'b-tp', key: 'cp_tp', title: 'Target Tujuan Pertemuan', enabled: true },
            { id: 'b-sc', key: 'scenario', title: 'Alur Skenario Kelas', enabled: true },
            { id: 'b-cus', key: 'custom', title: 'Catatan Diferensiasi', enabled: true, customBody: 'Beri daftar irregular verb untuk kelompok dasar.' },
            { id: 'b-ped', key: 'pedagogy', title: 'Disembunyikan', enabled: false },
          ],
          meetingScenarios: [
            {
              meetingNumber: 1,
              date: '2026-08-03',
              focusTitle: 'Bedah Teks Model & Verb-2',
              opening: ['Tanya jawab kegiatan 17 Agustus di sekolah'],
              core: ['Siswa menandai verb-2 pada cerita pengalaman lomba'],
              closing: ['Kuis cepat 5 irregular verb'],
            },
            {
              meetingNumber: 2,
              date: '2026-08-06',
              focusTitle: 'Menulis Draf Recount di LKM',
              opening: ['Review kosakata lampau pertemuan sebelumnya'],
              core: ['Siswa menyusun draf paragraf recount pada LKM'],
              closing: ['Membacakan karya pilihan'],
            },
          ],
          learningExperience: {
            opening: { durationMinutes: 20, activities: ['Apersepsi gambar lomba 17 Agustus'] },
            core: { durationMinutes: 120, activities: ['Analisis verb-2 dan penulisan draf recount'] },
            closing: { durationMinutes: 20, activities: ['Refleksi belajar bersama'] },
          },
          assessmentPlan: 'Penilaian LKM menulis recount.',
          worksheet: {
            title: 'LKM 05 - Recount Text Holiday & Independence Day',
            subtitle: 'Bahasa Inggris | Kelas 8A | Pertemuan 5-6',
            studentIdentityFields: ['Nama Lengkap', 'Kelas', 'Absen'],
            learningObjectives: ['Menemukan 6 kata kerja lampau (verb-2)'],
            materialSummary: 'Teks recount menceritakan kejadian masa lalu memakai verb-2.',
            instructions: 'Kerjakan Bagian A dan Bagian B dengan rapi.',
            activities: [
              {
                id: 'act-1',
                title: 'Latihan 1: Lingkari Kata Kerja Lampau',
                activityType: 'grammar',
                instruction: 'Pilih bentuk lampau yang benar dalam kurung.',
                prompts: ['1. Last week we (join / joined) the tug of war competition.'],
              },
            ],
            reflectionPrompts: ['Kata kerja lampau mana yang baru kamu pelajari hari ini?'],
            assessmentRubricNote: 'Skor maksimal 100 dari ketepatan verb-2 dan paragraf.',
          },
          includeLetterhead: true,
        },
      }),
    });
    expect(rpmRes.status).toBe(201);
    const createdRpm = ((await rpmRes.json()) as { rpm: { id: string } }).rpm;

    // 1. HTML export reflects custom block titles & hides disabled blocks
    const htmlModular = await app.request(`/api/v1/rpms/${createdRpm.id}/export?format=html&letterhead=1&docPart=rpm`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(htmlModular.status).toBe(200);
    const htmlText = await htmlModular.text();
    expect(htmlText).toContain('Materi Inti Bahasa Inggris');
    expect(htmlText).toContain('Catatan Diferensiasi');
    expect(htmlText).toContain('Bedah Teks Model &amp; Verb-2');
    expect(htmlText).not.toContain('Disembunyikan');

    // 2. Standalone LKM HTML export renders student worksheet
    const htmlLkm = await app.request(`/api/v1/rpms/${createdRpm.id}/export?format=html&letterhead=1&docPart=lkm`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(htmlLkm.status).toBe(200);
    const lkmHtml = await htmlLkm.text();
    expect(lkmHtml).toContain('LKM 05 - Recount Text Holiday &amp; Independence Day');
    expect(lkmHtml).toContain('Latihan 1: Lingkari Kata Kerja Lampau');

    // 3. Combined RPM + LKM PDF & DOCX exports produce valid binary files
    const pdfCombined = await app.request(`/api/v1/rpms/${createdRpm.id}/export?format=pdf&letterhead=1&docPart=combined`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(pdfCombined.status).toBe(200);
    const pdfBytes = new Uint8Array(await pdfCombined.arrayBuffer());
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-');

    const docxCombined = await app.request(`/api/v1/rpms/${createdRpm.id}/export?format=docx&letterhead=1&docPart=combined`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(docxCombined.status).toBe(200);
    const docxBytes = new Uint8Array(await docxCombined.arrayBuffer());
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);

    // 4. Publishing LKM directly to Materials makes it accessible to students in enrolled classes
    const classesRes = await app.request('/api/v1/classes', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(classesRes.status).toBe(200);
    const classesBody = (await classesRes.json()) as { items: Array<{ id: string; name: string }> };
    const class8A = classesBody.items.find((c) => c.name === '8A');
    expect(class8A).toBeDefined();

    const pubRes = await app.request(`/api/v1/rpms/${createdRpm.id}/publish-lkm-material`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: 'class', classIds: [class8A!.id] }),
    });
    expect(pubRes.status).toBe(201);

    const studentMatsRes = await app.request('/api/v1/materials', {
      headers: { Origin: ORIGIN, Cookie: studentCookie },
    });
    expect(studentMatsRes.status).toBe(200);
    const studentMats = (await studentMatsRes.json()) as { items: Array<{ title: string }> };
    expect(studentMats.items.some((m) => m.title.includes('LKM 05'))).toBe(true);
  });

  it('wires AcademicCalendarPanel, WorksheetBuilderPanel & modular RPM controls cleanly with zero Unicode dashes', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const files = [
      'apps/web/src/components/RpmBuilderView.tsx',
      'apps/web/src/components/AcademicCalendarPanel.tsx',
      'apps/web/src/components/WorksheetBuilderPanel.tsx',
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      expect(src).not.toContain('\u2014');
      expect(src).not.toContain('\u2013');
    }

    const rpmBuilderSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/components/RpmBuilderView.tsx'), 'utf8');
    expect(rpmBuilderSrc).toContain('Kalender Akademik (1 Tahun)');
    expect(rpmBuilderSrc).toContain('LKM (Lembar Kerja)');
    expect(rpmBuilderSrc).toContain('Format &amp; Susunan Bagian RPM (Modular)');
    expect(rpmBuilderSrc).toContain('1 Pertemuan (Ideal)');
    expect(rpmBuilderSrc).toContain('<AcademicCalendarPanel');
    expect(rpmBuilderSrc).toContain('<WorksheetBuilderPanel');
  });
});
