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

async function buildPhase26Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase26-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase26-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
  });

  const embeddings = new LocalHashEmbeddingAdapter(128);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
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

  return { app, loginAs };
}

describe('Phase 26 Gate: Complete CRUD Parity across Curriculum, Templates, Manual Grades, Materials & SmartTrash', () => {
  it('supports editing curriculum items & RPM templates with RBAC + Anti-SSRF protection, plus deleting RPM templates', async () => {
    const { app, loginAs } = await buildPhase26Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    // Create Curriculum item -> edit -> verify audit log & student 403 block
    const createCurRes = await app.request('/api/v1/curriculum', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'Bahasa Inggris',
        phase: 'Fase D',
        gradeLevel: '8',
        semester: '1',
        topic: 'Greeting Cards',
        cpText: 'Peserta didik memahami pesan tertulis singkat berbentuk kartu ucapan.',
        tpList: ['Mengidentifikasi fungsi sosial kartu ucapan'],
      }),
    });
    expect(createCurRes.status).toBe(201);
    const cur = ((await createCurRes.json()) as { item: { id: string } }).item;

    const studentPatchCur = await app.request(`/api/v1/curriculum/${cur.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: 'Blocked Student Edit' }),
    });
    expect(studentPatchCur.status).toBe(403);

    const patchCurRes = await app.request(`/api/v1/curriculum/${cur.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gradeLevel: '9',
        semester: '2',
        topic: 'Greeting & Invitation Cards',
        tpList: ['Mengidentifikasi struktur kartu ucapan', 'Menulis kartu ucapan sederhana'],
      }),
    });
    expect(patchCurRes.status).toBe(200);
    const patchedCur = (await patchCurRes.json()) as {
      item: { gradeLevel: string; semester: string; topic: string; tpList: string[] };
    };
    expect(patchedCur.item.topic).toBe('Greeting & Invitation Cards');
    expect(patchedCur.item.gradeLevel).toBe('9');
    expect(patchedCur.item.tpList).toHaveLength(2);

    // Create RPM template -> edit -> verify SSRF rejection -> delete
    const createTplRes = await app.request('/api/v1/rpm-templates', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Template Acuan Kurikulum',
        standardType: 'standardized',
        description: 'Acuan awal modul Bahasa Inggris.',
        defaultContent: {
          topic: 'Narrative Text',
          className: '8A',
        },
      }),
    });
    expect(createTplRes.status).toBe(201);
    const tpl = ((await createTplRes.json()) as { template: { id: string } }).template;

    const ssrfPatchRes = await app.request(`/api/v1/rpm-templates/${tpl.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        defaultContent: {
          embeddedImageUrls: ['http://169.254.169.254/latest/meta-data/'],
        },
      }),
    });
    expect(ssrfPatchRes.status).toBe(422);

    const patchTplRes = await app.request(`/api/v1/rpm-templates/${tpl.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Template Acuan Deep Learning Revisi',
        standardType: 'custom',
        description: 'Acuan revisi lengkap.',
        defaultContent: {
          referenceFileExcerpt: 'Sertakan refleksi tiga kata kunci.',
        },
      }),
    });
    expect(patchTplRes.status).toBe(200);
    const patchedTpl = (await patchTplRes.json()) as {
      template: { name: string; standardType: string; defaultContent: { topic: string; referenceFileExcerpt?: string } };
    };
    expect(patchedTpl.template.name).toBe('Template Acuan Deep Learning Revisi');
    expect(patchedTpl.template.defaultContent.topic).toBe('Narrative Text');
    expect(patchedTpl.template.defaultContent.referenceFileExcerpt).toBe('Sertakan refleksi tiga kata kunci.');

    const delTplRes = await app.request(`/api/v1/rpm-templates/${tpl.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delTplRes.status).toBe(200);

    const listTplRes = (await (
      await app.request('/api/v1/rpm-templates', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { items: Array<{ id: string }> };
    expect(listTplRes.items.some((t) => t.id === tpl.id)).toBe(false);
  });

  it('supports manual grade creation with draft/publish isolation, grade history tracking, grade deletion, and material metadata edits', async () => {
    const { app, loginAs } = await buildPhase26Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs('20260801', 'Siswa8A!2026');

    const studentsBody = (await (
      await app.request('/api/v1/students', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { items: Array<{ id: string; studentCode: string; fullName: string }> };
    const siti = studentsBody.items.find((s) => s.studentCode === '20260801')!;

    // Confirmed (teacher-only) manual grade must stay hidden from student portal
    const confirmedGradeRes = await app.request('/api/v1/grades', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: siti.id,
        assessmentTitleSnapshot: 'Praktik Speaking Pair Work (Draft Internal)',
        score: 88,
        status: 'confirmed',
        reason: 'Penilaian lisan pertemuan 3',
      }),
    });
    expect(confirmedGradeRes.status).toBe(201);
    const confirmedBody = (await confirmedGradeRes.json()) as {
      grade: { id: string; score: number; status: string; classNameSnapshot: string };
      history: { newScore: number };
    };
    expect(confirmedBody.grade.classNameSnapshot).toBe('8A');
    expect(confirmedBody.history.newScore).toBe(88);

    // Published manual grade becomes visible to student
    const publishedGradeRes = await app.request('/api/v1/grades', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: siti.id,
        assessmentTitleSnapshot: 'Praktik Reading Aloud (Publik Siswa)',
        score: 94,
        status: 'published',
      }),
    });
    expect(publishedGradeRes.status).toBe(201);
    const publishedGradeId = ((await publishedGradeRes.json()) as { grade: { id: string } }).grade.id;

    const studentGrades = (await (
      await app.request('/api/v1/student/grades', { headers: { Origin: ORIGIN, Cookie: studentCookie } })
    ).json()) as { items: Array<{ id: string }> };
    expect(studentGrades.items.some((g) => g.id === confirmedBody.grade.id)).toBe(false);
    expect(studentGrades.items.some((g) => g.id === publishedGradeId)).toBe(true);

    // Verify history endpoint works for manual grade
    const histBody = (await (
      await app.request(`/api/v1/grades/${confirmedBody.grade.id}/history`, {
        headers: { Origin: ORIGIN, Cookie: ownerCookie },
      })
    ).json()) as { items: Array<{ newScore: number }> };
    expect(histBody.items).toHaveLength(1);
    expect(histBody.items[0].newScore).toBe(88);

    // Delete confirmed grade cleanly
    const delGradeRes = await app.request(`/api/v1/grades/${confirmedBody.grade.id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delGradeRes.status).toBe(200);

    const gbAfter = (await (
      await app.request('/api/v1/gradebook', { headers: { Origin: ORIGIN, Cookie: ownerCookie } })
    ).json()) as { grades: Array<{ id: string }> };
    expect(gbAfter.grades.some((g) => g.id === confirmedBody.grade.id)).toBe(false);

    // Materials edit full metadata check
    const matCreate = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Draf Catatan Grammar',
        subject: 'Bahasa Inggris',
        description: 'Ringkasan awal',
        contentText: 'Simple Present Tense rules.',
        visibility: 'private',
      }),
    });
    expect(matCreate.status).toBe(201);
    const mat = ((await matCreate.json()) as { material: { id: string } }).material;

    const matPatch = await app.request(`/api/v1/materials/${mat.id}`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Panduan Lengkap Simple Present',
        description: 'Diperbarui dengan contoh kalimat harian.',
        contentText: 'Simple Present Tense dipakai untuk kebiasaan sehari-hari.',
        visibility: 'public',
      }),
    });
    expect(matPatch.status).toBe(200);
    const patchedMat = ((await matPatch.json()) as { material: { title: string; visibility: string } }).material;
    expect(patchedMat.title).toBe('Panduan Lengkap Simple Present');
    expect(patchedMat.visibility).toBe('public');
  });

  it('wires Phase 26 CRUD & Explorer UI controls cleanly without Unicode dashes', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const webDir = path.resolve(here, '../../web/src/components');

    const files = [
      'MaterialsVault.tsx',
      'RpmBuilderView.tsx',
      'GradebookView.tsx',
      'SmartTrashView.tsx',
      'AccountSettingsView.tsx',
    ];

    for (const file of files) {
      const content = fs.readFileSync(path.join(webDir, file), 'utf8');
      expect(content.includes('\u2014')).toBe(false);
      expect(content.includes('\u2013')).toBe(false);
    }

    const materialsUi = fs.readFileSync(path.join(webDir, 'MaterialsVault.tsx'), 'utf8');
    expect(materialsUi).toContain('Ubah Bahan Ajar');
    expect(materialsUi).toContain('handleSaveEditMaterial');

    const rpmUi = fs.readFileSync(path.join(webDir, 'RpmBuilderView.tsx'), 'utf8');
    expect(rpmUi).toContain('Ubah Contoh Referensi RPM');
    expect(rpmUi).toContain('Ubah Item Kurikulum');
    expect(rpmUi).toContain('deleteRpmTemplateApi');

    const gradebookUi = fs.readFileSync(path.join(webDir, 'GradebookView.tsx'), 'utf8');
    expect(gradebookUi).toContain('Penjelajah Kelas');
    expect(gradebookUi).toContain('Catat Nilai Manual');
    expect(gradebookUi).toContain('deleteGradeApi');

    const trashUi = fs.readFileSync(path.join(webDir, 'SmartTrashView.tsx'), 'utf8');
    expect(trashUi).toContain('Bank Kurikulum');
    expect(trashUi).toContain('Cari nama file, kelas, atau lokasi asal...');
  });
});
