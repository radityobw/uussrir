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
import { createSeededDemoStore, DEMO_WORKSPACE_ID } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildPhase13Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase13-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase13-master-key-32-chars-minimum-len',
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

  return { app, store, loginAs };
}

describe('Phase 13 Gate: Class-Targeted Forms Approval, Mixed-Type Quiz Auto-Grading & Multi-Entity Trash Filters', () => {
  it('supports code-gated registration forms targeting a specific class and auto-enrolls approved applicants with parental consent', async () => {
    const { app, store, loginAs } = await buildPhase13Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const classes = await store.listActiveClasses(DEMO_WORKSPACE_ID);
    const class8B = classes.find((c) => c.name === '8B')!;

    const createFormRes = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Pendaftaran Siswa Baru Kelas 8B',
        purpose: 'registration',
        status: 'published',
        schema: {
          requireParentalConsent: true,
          targetClassId: class8B.id,
          fields: [
            { id: 'studentCode', label: 'NIS / NISN', type: 'short_text', required: true },
            { id: 'fullName', label: 'Nama Lengkap Siswa', type: 'short_text', required: true },
            { id: 'hasDevice', label: 'Memiliki Perangkat?', type: 'dropdown', required: true, options: ['Ya', 'Tidak'] },
            {
              id: 'deviceNote',
              label: 'Catatan Perangkat Bersama',
              type: 'short_text',
              required: true,
              visibleWhen: { sourceFieldId: 'hasDevice', operator: 'equals', value: 'Tidak' },
            },
          ],
        },
      }),
    });
    expect(createFormRes.status).toBe(201);
    const { form } = (await createFormRes.json()) as { form: { id: string } };

    const shareRes = await app.request(`/api/v1/forms/${form.id}/share-links`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessCode: 'DAFTAR8B' }),
    });
    expect(shareRes.status).toBe(201);
    const { token } = (await shareRes.json()) as { token: string };

    // Access without code fails with 403 ACCESS_CODE_REQUIRED
    const gated = await app.request(`/api/v1/public/forms/${token}`);
    expect(gated.status).toBe(403);

    // Access with valid code returns form schema
    const openForm = await app.request(`/api/v1/public/forms/${token}?code=DAFTAR8B`);
    expect(openForm.status).toBe(200);

    // Public submission with conditional field triggered & parental consent
    const submitRes = await app.request(`/api/v1/public/forms/${token}/submit`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        captchaToken: 'test-token',
        accessCode: 'DAFTAR8B',
        answers: {
          studentCode: '20260877',
          fullName: 'Nadia Kartika',
          hasDevice: 'Tidak',
          deviceNote: 'Memakai laptop keluarga',
        },
        consent: {
          guardianName: 'Sri Kartika',
          guardianRelation: 'Ibu Kandung',
          agreed: true,
        },
      }),
    });
    expect(submitRes.status).toBe(201);
    const { submissionId } = (await submitRes.json()) as { submissionId: string };

    // Teacher approves submission -> student created, consented, and enrolled into 8B automatically
    const approveRes = await app.request(`/api/v1/forms/${form.id}/submissions/${submissionId}/approve`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(approveRes.status).toBe(200);

    const studentsRes = await app.request('/api/v1/students', { headers: { Cookie: ownerCookie } });
    const studentsBody = (await studentsRes.json()) as {
      items: Array<{
        studentCode: string;
        fullName: string;
        hasActivationConsent: boolean;
        enrollments: Array<{ className?: string }>;
      }>;
    };
    const nadia = studentsBody.items.find((s) => s.studentCode === '20260877');
    expect(nadia).toBeDefined();
    expect(nadia!.fullName).toBe('Nadia Kartika');
    expect(nadia!.hasActivationConsent).toBe(true);
    expect(nadia!.enrollments.some((e) => e.className === '8B')).toBe(true);
  });

  it('auto-grades multi-question mixed-type live quizzes and supports form & assessment filters in Smart Trash', async () => {
    const { app, loginAs } = await buildPhase13Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const createAssRes = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Kuis Campuran Grammar Kelas 8',
        category: 'standard_quiz',
        mode: 'standard',
        durationMinutes: 20,
        questions: [
          {
            id: 'q1',
            type: 'multiple_choice',
            prompt: 'She ___ English every day.',
            points: 40,
            options: [
              { id: 'a', label: 'study' },
              { id: 'b', label: 'studies' },
            ],
            answerKey: 'b',
          },
          {
            id: 'q2',
            type: 'true_false',
            prompt: 'Masjid Agung Banten is located in Serang.',
            points: 30,
            options: [
              { id: 'true', label: 'Benar' },
              { id: 'false', label: 'Salah' },
            ],
            answerKey: true,
          },
          {
            id: 'q3',
            type: 'short_answer',
            prompt: 'Write the past tense of "go".',
            points: 30,
            answerKey: 'went',
          },
        ],
      }),
    });
    expect(createAssRes.status).toBe(201);
    const { assessment } = (await createAssRes.json()) as { assessment: { id: string } };

    const pubRes = await app.request(`/api/v1/assessments/${assessment.id}/publish`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(pubRes.status).toBe(200);

    const liveRes = await app.request('/api/v1/live-sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assessmentId: assessment.id,
        pacingMode: 'student_paced',
        projectorPrivacyMode: 'aggregate_only',
      }),
    });
    expect(liveRes.status).toBe(201);
    const { liveSession } = (await liveRes.json()) as { liveSession: { id: string; roomPin: string } };

    await app.request(`/api/v1/live-sessions/${liveSession.id}/control`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    });

    const joinRes = await app.request('/api/v1/live-sessions/join', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomPin: liveSession.roomPin, guestName: 'Tamu Uji 8A' }),
    });
    expect(joinRes.status).toBe(201);
    const joined = (await joinRes.json()) as { attempt: { id: string }; participantToken: string };

    const saveRes = await app.request(`/api/v1/attempts/${joined.attempt.id}/answers`, {
      method: 'PATCH',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        'x-participant-token': joined.participantToken,
      },
      body: JSON.stringify({
        answers: [
          { questionId: 'q1', payload: 'b' },
          { questionId: 'q2', payload: 'true' },
          { questionId: 'q3', payload: 'WENT' },
        ],
      }),
    });
    expect(saveRes.status).toBe(200);

    const submitRes = await app.request(`/api/v1/attempts/${joined.attempt.id}/submit`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        'x-participant-token': joined.participantToken,
      },
      body: JSON.stringify({}),
    });
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as { summary: { autoScore: number; maxTotalScore: number } };
    expect(submitBody.summary.autoScore).toBe(100);
    expect(submitBody.summary.maxTotalScore).toBe(100);

    // Soft delete a form & the newly created assessment, then filter Trash by entityType
    const formCreate = await app.request('/api/v1/forms', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Formulir Hapus Sementara',
        purpose: 'survey',
        status: 'draft',
        schema: { requireParentalConsent: false, fields: [{ id: 'q1', label: 'Masukan', type: 'short_text', required: false }] },
      }),
    });
    const { form: tempForm } = (await formCreate.json()) as { form: { id: string } };
    expect(
      (await app.request(`/api/v1/forms/${tempForm.id}`, { method: 'DELETE', headers: { Origin: ORIGIN, Cookie: ownerCookie } })).status
    ).toBe(200);
    expect(
      (await app.request(`/api/v1/assessments/${assessment.id}`, { method: 'DELETE', headers: { Origin: ORIGIN, Cookie: ownerCookie } })).status
    ).toBe(200);

    const formTrash = (await (await app.request('/api/v1/trash?entityType=form', { headers: { Cookie: ownerCookie } })).json()) as {
      items: Array<{ id: string; entityId: string; entityType: string }>;
    };
    expect(formTrash.items.some((t) => t.entityId === tempForm.id && t.entityType === 'form')).toBe(true);

    const assTrash = (await (await app.request('/api/v1/trash?entityType=assessment', { headers: { Cookie: ownerCookie } })).json()) as {
      items: Array<{ id: string; entityId: string; entityType: string }>;
    };
    const trashedAssRecord = assTrash.items.find((t) => t.entityId === assessment.id && t.entityType === 'assessment');
    expect(trashedAssRecord).toBeDefined();

    // Restore both items cleanly
    const formRec = formTrash.items.find((t) => t.entityId === tempForm.id)!;
    expect(
      (
        await app.request(`/api/v1/trash/${formRec.id}/restore`, {
          method: 'POST',
          headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ conflictResolution: 'fail' }),
        })
      ).status
    ).toBe(200);
    expect(
      (
        await app.request(`/api/v1/trash/${trashedAssRecord!.id}/restore`, {
          method: 'POST',
          headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ conflictResolution: 'fail' }),
        })
      ).status
    ).toBe(200);
  });
});
