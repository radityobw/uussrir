import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  type AdapterRegistry,
} from '@uussrir/adapters';
import { hashPassword, parseEnv, verifyMagicBytes } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const ORIGIN = 'https://app.uussrir.my.id';

async function buildPhase3Harness() {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: 'test-master-key-32-chars-minimum-len',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
  });

  const ownerHash = await hashPassword('OwnerPass!2026');
  const studentHash = await hashPassword('StudentPass!2026');

  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
  };

  const store = createInMemoryWorkspaceStore([
    {
      id: '00000000-0000-4000-8000-000000000001',
      workspaceId: WS_ID,
      role: 'owner',
      username: 'uussrir',
      email: 'uus@uussrir.my.id',
      displayName: 'Uus Sri Rahayuningsih, S.Pd.',
      passwordHash: ownerHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      workspaceId: WS_ID,
      role: 'student',
      username: '20260801',
      email: null,
      displayName: 'Budi Santoso',
      passwordHash: studentHash,
      mfaEnabled: false,
      mfaSecretEnc: null,
      mfaSecretIv: null,
      enrolledClassIds: [],
    },
  ]);

  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return res.headers.get('set-cookie')?.split(';')[0] ?? '';
  }

  return { app, store, loginAs };
}

function validStandardRpmContent(overrides?: Record<string, unknown>) {
  return {
    schoolName: 'SMP Negeri 4 Kota Serang',
    teacherName: 'Uus Sri Rahayuningsih, S.Pd.',
    academicYear: '2026/2027',
    phase: 'Fase D',
    semester: '1',
    className: '8A',
    durationMinutes: 80,
    meetingCount: 1,
    topic: 'Descriptive Text: Historical Places in Banten',
    studentCharacteristics: 'Siswa kelas 8 SMP Negeri 4 Kota Serang dengan tingkat kosakata dasar beragam.',
    cpText: 'Peserta didik memahami dan menyusun teks deskriptif pendek tentang tempat bersejarah.',
    tpList: [
      'Mengidentifikasi struktur identification dan description pada teks deskriptif.',
      'Menulis paragraf deskriptif pendek menggunakan simple present tense.',
    ],
    learningMaterials: 'Teks model Masjid Agung Banten dan kosakata kata sifat.',
    graduateProfileDimensions: ['Penalaran Kritis', 'Kolaborasi'],
    pedagogicalPractice: 'Genre-Based Approach dan diskusi berpasangan.',
    learningExperience: {
      opening: { durationMinutes: 10, activities: ['Apersepsi gambar dan penyampaian tujuan pembelajaran.'] },
      core: { durationMinutes: 60, activities: ['Membaca teks model dan menulis draf paragraf deskriptif berpasangan.'] },
      closing: { durationMinutes: 10, activities: ['Refleksi kosakata baru dan kesimpulan bersama.'] },
    },
    assessmentPlan: 'Rubrik penilaian formatif paragraf deskriptif (isi, kosakata, tata bahasa).',
    reflection: 'Siapkan kartu kosakata tambahan untuk siswa yang membutuhkan.',
    resources: ['Buku Bahasa Inggris Kelas VIII'],
    embeddedImageUrls: ['/assets/uussrir-logo-blender.svg'],
    includeLetterhead: true,
    ...(overrides ?? {}),
  };
}

describe('Phase 3 Gate: Curriculum Repository, Standardized/Custom RPM, Anti-SSRF, Versions & Branded PDF/DOCX', () => {
  it('enforces Owner-only RBAC isolation across curriculum, RPM CRUD, and export endpoints', async () => {
    const { app, loginAs } = await buildPhase3Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');
    const studentCookie = await loginAs('20260801', 'StudentPass!2026');

    const unauth = await app.request('/api/v1/rpms');
    expect(unauth.status).toBe(401);

    // Owner creates an RPM
    const createdRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Kelas 8 Descriptive Text',
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'standardized',
        content: validStandardRpmContent(),
      }),
    });
    expect(createdRes.status).toBe(201);
    const createdJson = (await createdRes.json()) as { rpm: { id: string } };

    // Student blocked from every M04 endpoint with 403 FORBIDDEN
    const studentEndpoints: Array<[string, RequestInit]> = [
      ['/api/v1/curriculum', { headers: { Cookie: studentCookie } }],
      ['/api/v1/rpms', { headers: { Cookie: studentCookie } }],
      [
        '/api/v1/rpms',
        {
          method: 'POST',
          headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Unauthorized Student RPM',
            gradeLevel: '8',
            standardType: 'custom',
            content: validStandardRpmContent(),
          }),
        },
      ],
      [`/api/v1/rpms/${createdJson.rpm.id}/export?format=pdf`, { headers: { Cookie: studentCookie } }],
    ];

    for (const [path, init] of studentEndpoints) {
      const denied = await app.request(path, init);
      expect(denied.status).toBe(403);
    }
  });

  it('blocks SSRF targets in embedded image URLs and inline HTML fields (TM-10)', async () => {
    const { app, loginAs } = await buildPhase3Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    const blockedPayloads = [
      validStandardRpmContent({ embeddedImageUrls: ['http://169.254.169.254/latest/meta-data/'] }),
      validStandardRpmContent({ embeddedImageUrls: ['http://127.0.0.1:8080/healthz'] }),
      validStandardRpmContent({ embeddedImageUrls: ['file:///etc/passwd'] }),
      validStandardRpmContent({ embeddedImageUrls: ['https://evil.example.org/pixel.png'] }),
      validStandardRpmContent({ learningMaterials: 'Baca teks berikut <img src="http://169.254.169.254/secret">' }),
    ];

    for (const content of blockedPayloads) {
      const res = await app.request('/api/v1/rpms', {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'SSRF Probe RPM',
          gradeLevel: '8',
          standardType: 'standardized',
          content,
        }),
      });
      expect(res.status).toBe(422);
      const err = (await res.json()) as { code: string };
      expect(err.code).toBe('SSRF_URL_BLOCKED');
    }

    // Trusted asset origin and workspace relative /assets path succeed
    const okRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Valid Trusted Asset',
        gradeLevel: '8',
        standardType: 'standardized',
        content: validStandardRpmContent({
          embeddedImageUrls: ['/assets/uussrir-logo-blender.svg', 'https://files.uussrir.my.id/ws-1/diagram.png'],
        }),
      }),
    });
    expect(okRes.status).toBe(201);
  });

  it('supports curriculum CP/TP, standardized validation, immutable version restore, duplication & Smart Trash', async () => {
    const { app, loginAs } = await buildPhase3Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    // Curriculum item creation
    const curRes = await app.request('/api/v1/curriculum', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'Bahasa Inggris',
        phase: 'Fase D',
        gradeLevel: '8',
        semester: '1',
        topic: 'Recount Text',
        cpText: 'Peserta didik memahami dan menulis teks recount pengalaman pribadi.',
        tpList: ['Mengidentifikasi orientasi, rangkaian peristiwa, dan reorientasi.'],
      }),
    });
    expect(curRes.status).toBe(201);

    // Incomplete standardized RPM fails validation
    const badStd = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Incomplete Standardized RPM',
        gradeLevel: '8',
        standardType: 'standardized',
        content: { cpText: '', tpList: [] },
      }),
    });
    expect(badStd.status).toBe(422);

    // Custom RPM with flexible customSections succeeds
    const customRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Proyek P5 Bahasa Inggris',
        gradeLevel: '9',
        standardType: 'custom',
        content: {
          customSections: [{ heading: 'Tujuan Proyek', body: 'Presentasi video kampanye hemat energi.' }],
        },
      }),
    });
    expect(customRes.status).toBe(201);

    // Standardized create (v1) -> update (v2) -> restore v1 (creates v3)
    const createRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Descriptive Text v1',
        gradeLevel: '8',
        semester: '1',
        standardType: 'standardized',
        content: validStandardRpmContent({ topic: 'Topik Versi 1' }),
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { rpm: { id: string; currentVersionNumber: number } };
    expect(created.rpm.currentVersionNumber).toBe(1);

    const patchRes = await app.request(`/api/v1/rpms/${created.rpm.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Descriptive Text v2',
        content: { topic: 'Topik Versi 2' },
        changeSummary: 'Revisi topik v2',
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { rpm: { currentVersionNumber: number; content: { topic: string } } };
    expect(patched.rpm.currentVersionNumber).toBe(2);
    expect(patched.rpm.content.topic).toBe('Topik Versi 2');

    const restoreVerRes = await app.request(`/api/v1/rpms/${created.rpm.id}/versions/1/restore`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(restoreVerRes.status).toBe(200);
    const restored = (await restoreVerRes.json()) as { rpm: { currentVersionNumber: number; title: string; content: { topic: string } } };
    expect(restored.rpm.currentVersionNumber).toBe(3);
    expect(restored.rpm.title).toBe('RPM Descriptive Text v1');
    expect(restored.rpm.content.topic).toBe('Topik Versi 1');

    const versionsList = (await (
      await app.request(`/api/v1/rpms/${created.rpm.id}/versions`, { headers: { Cookie: ownerCookie } })
    ).json()) as { items: Array<{ versionNumber: number }> };
    expect(versionsList.items.map((v) => v.versionNumber)).toEqual([3, 2, 1]);

    // Cross-class duplication
    const dupRes = await app.request(`/api/v1/rpms/${created.rpm.id}/duplicate`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ className: '8B', gradeLevel: '8' }),
    });
    expect(dupRes.status).toBe(201);
    const dupJson = (await dupRes.json()) as { rpm: { id: string; currentVersionNumber: number; content: { className: string } } };
    expect(dupJson.rpm.id).not.toBe(created.rpm.id);
    expect(dupJson.rpm.currentVersionNumber).toBe(1);
    expect(dupJson.rpm.content.className).toBe('8B');

    // Soft-delete -> Smart Trash -> Restore
    const delRes = await app.request(`/api/v1/rpms/${created.rpm.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { trashRecord: { id: string } };

    const activeAfterDel = (await (await app.request('/api/v1/rpms', { headers: { Cookie: ownerCookie } })).json()) as {
      items: Array<{ id: string }>;
    };
    expect(activeAfterDel.items.some((r) => r.id === created.rpm.id)).toBe(false);

    const trashRestoreRes = await app.request(`/api/v1/trash/${delJson.trashRecord.id}/restore`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conflictResolution: 'fail' }),
    });
    expect(trashRestoreRes.status).toBe(200);

    const activeAfterRestore = (await (await app.request('/api/v1/rpms', { headers: { Cookie: ownerCookie } })).json()) as {
      items: Array<{ id: string }>;
    };
    expect(activeAfterRestore.items.some((r) => r.id === created.rpm.id)).toBe(true);
  });

  it('exports genuine branded PDF (%PDF-1.4), OOXML DOCX (PK\\x03\\x04), and CSP-guarded HTML with letterhead toggle', async () => {
    const { app, loginAs } = await buildPhase3Harness();
    const ownerCookie = await loginAs('uussrir', 'OwnerPass!2026');

    const createRes = await app.request('/api/v1/rpms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'RPM Branded Export Verification',
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'standardized',
        content: validStandardRpmContent(),
      }),
    });
    expect(createRes.status).toBe(201);
    const { rpm } = (await createRes.json()) as { rpm: { id: string } };

    // Branded PDF WITH letterhead
    const pdfRes = await app.request(`/api/v1/rpms/${rpm.id}/export?format=pdf&letterhead=1`, {
      headers: { Cookie: ownerCookie },
    });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    expect(verifyMagicBytes('application/pdf', pdfBytes).valid).toBe(true);
    const pdfText = Buffer.from(pdfBytes).toString('latin1');
    expect(pdfText).toContain('SMP NEGERI 4 KOTA SERANG');
    expect(pdfText).toContain('Uus Sri Rahayuningsih');

    // Branded PDF WITHOUT letterhead
    const pdfNoKopRes = await app.request(`/api/v1/rpms/${rpm.id}/export?format=pdf&letterhead=0`, {
      headers: { Cookie: ownerCookie },
    });
    expect(pdfNoKopRes.status).toBe(200);
    const pdfNoKopBytes = new Uint8Array(await pdfNoKopRes.arrayBuffer());
    expect(verifyMagicBytes('application/pdf', pdfNoKopBytes).valid).toBe(true);
    const pdfNoKopText = Buffer.from(pdfNoKopBytes).toString('latin1');
    expect(pdfNoKopText).not.toContain('PEMERINTAH KOTA SERANG');

    // Branded OOXML DOCX archive
    const docxRes = await app.request(`/api/v1/rpms/${rpm.id}/export?format=docx&letterhead=1`, {
      headers: { Cookie: ownerCookie },
    });
    expect(docxRes.status).toBe(200);
    expect(docxRes.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    const docxBytes = new Uint8Array(await docxRes.arrayBuffer());
    expect(
      verifyMagicBytes('application/vnd.openxmlformats-officedocument.wordprocessingml.document', docxBytes).valid
    ).toBe(true);
    const docxRaw = Buffer.from(docxBytes).toString('utf8');
    expect(docxRaw).toContain('[Content_Types].xml');
    expect(docxRaw).toContain('word/document.xml');
    expect(docxRaw).toContain('SMP NEGERI 4 KOTA SERANG');

    // Print-ready sanitized HTML with strict CSP
    const htmlRes = await app.request(`/api/v1/rpms/${rpm.id}/export?format=html&letterhead=1`, {
      headers: { Cookie: ownerCookie },
    });
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('content-type')).toContain('text/html');
    expect(htmlRes.headers.get('content-security-policy')).toContain("default-src 'none'");
    const htmlBody = await htmlRes.text();
    expect(htmlBody).toContain('SMP NEGERI 4 KOTA SERANG');
    expect(htmlBody).toContain('RPM Branded Export Verification');
  });
});
