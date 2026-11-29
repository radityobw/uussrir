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
import { decryptSecret, hashPassword, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { reencryptSecretPayload } from '../src/cli/reencrypt-keys.js';
import { createInMemoryWorkspaceStore } from '../src/store/memory-store.js';

const WS_ID = '00000000-0000-4000-8000-000000000010';
const ORIGIN = 'https://app.uussrir.my.id';
const MASTER_KEY = 'test-master-key-32-chars-minimum-len';

async function buildReleaseHarness() {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: MASTER_KEY,
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
    AI_DAILY_DEFAULT_BUDGET_USD: '5.0',
  });

  const ownerHash = await hashPassword('OwnerPass!2026');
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
  ]);

  const app = createApp({ env, adapters, store });

  async function loginOwner(): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'uussrir', password: 'OwnerPass!2026' }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0];
  }

  return { app, adapters, store, loginOwner };
}

describe('Release Readiness Gate: Instructor-Paced Live Charts, AI Batch Workflows, & BYOK Key Rotation', () => {
  it('computes instructor-paced optionDistribution, questionHeatmap, and privacy-capped top5_only projector DTO', async () => {
    const { app, loginOwner } = await buildReleaseHarness();
    const ownerCookie = await loginOwner();

    const createAss = await app.request('/api/v1/assessments', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Gamified Vocabulary Quiz 8A',
        category: 'standard_quiz',
        mode: 'standard',
        durationMinutes: 15,
        questions: [
          {
            id: 'q1',
            type: 'multiple_choice',
            prompt: 'Meaning of "heritage"?',
            points: 50,
            options: [
              { id: 'a', label: 'Warisan budaya' },
              { id: 'b', label: 'Bangunan baru' },
            ],
            answerKey: 'a',
            explanation: 'SECRET_KEY_INFO',
          },
          {
            id: 'q2',
            type: 'true_false',
            prompt: 'Serang is the capital of Banten.',
            points: 50,
            answerKey: 'true',
          },
        ],
      }),
    });
    expect(createAss.status).toBe(201);
    const { assessment } = (await createAss.json()) as { assessment: { id: string } };

    // 1. Live session with top5_only
    const top5LiveRes = await app.request('/api/v1/live-sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assessmentId: assessment.id,
        pacingMode: 'instructor_paced',
        projectorPrivacyMode: 'top5_only',
      }),
    });
    expect(top5LiveRes.status).toBe(201);
    const { liveSession } = (await top5LiveRes.json()) as { liveSession: { id: string; roomPin: string } };

    await app.request(`/api/v1/live-sessions/${liveSession.id}/control`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    });

    // 6 students join and answer
    const guestNames = ['Siti Aminah', 'Budi Santoso', 'Citra Dewi', 'Dewi Lestari', 'Eka Putra', 'Fajar Nugroho'];
    for (let i = 0; i < guestNames.length; i++) {
      const joinRes = await app.request('/api/v1/live-sessions/join', {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          'X-Forwarded-For': `10.88.1.${i + 10}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ roomPin: liveSession.roomPin, guestName: guestNames[i] }),
      });
      expect(joinRes.status).toBe(201);
      const joined = (await joinRes.json()) as { attempt: { id: string }; participantToken: string };
      await app.request(`/api/v1/attempts/${joined.attempt.id}/answers`, {
        method: 'PATCH',
        headers: {
          Origin: ORIGIN,
          'X-Participant-Token': joined.participantToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          answers: [
            { questionId: 'q1', payload: i < 4 ? 'a' : 'b' },
            { questionId: 'q2', payload: i < 3 ? 'true' : 'false' },
          ],
        }),
      });
    }

    // Advance instructor_paced question index to q2 (index 1)
    const nextRes = await app.request(`/api/v1/live-sessions/${liveSession.id}/control`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'next' }),
    });
    expect(nextRes.status).toBe(200);

    const projRes = await app.request(`/api/v1/live-sessions/${liveSession.id}/stream?view=projector&snapshot=1`, {
      headers: { Cookie: ownerCookie },
    });
    expect(projRes.status).toBe(200);
    const projRaw = await projRes.text();
    expect(projRaw).not.toContain('SECRET_KEY_INFO');
    expect(projRaw).not.toContain('answerKey');
    expect(projRaw).not.toContain('Budi Santoso');

    const proj = JSON.parse(projRaw) as {
      currentQuestionIndex: number;
      currentQuestion: { id: string };
      optionDistribution: Array<{ optionId: string; count: number; pct: number }>;
      questionHeatmap: Array<{ questionId: string; accuracyPct: number | null }>;
      topLeaderboard: Array<{ rank: number; displayLabel: string; score: number }>;
    };
    expect(proj.currentQuestionIndex).toBe(1);
    expect(proj.currentQuestion.id).toBe('q2');
    expect(proj.optionDistribution.find((d) => d.optionId === 'true')?.count).toBe(3);
    expect(proj.optionDistribution.find((d) => d.optionId === 'true')?.pct).toBe(50);
    expect(proj.questionHeatmap.find((h) => h.questionId === 'q1')?.accuracyPct).toBe(67);
    expect(proj.topLeaderboard).toHaveLength(5);
    expect(proj.topLeaderboard[0].displayLabel).toMatch(/\S+\s+\S\.$/);

    // 2. aggregate_only omits topLeaderboard completely
    const aggLiveRes = await app.request('/api/v1/live-sessions', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assessmentId: assessment.id,
        pacingMode: 'student_paced',
        projectorPrivacyMode: 'aggregate_only',
      }),
    });
    const { liveSession: aggSession } = (await aggLiveRes.json()) as { liveSession: { id: string } };
    const aggProj = (await (
      await app.request(`/api/v1/live-sessions/${aggSession.id}/stream?view=projector&snapshot=1`, {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as { topLeaderboard?: unknown };
    expect(aggProj.topLeaderboard).toBeUndefined();
  });

  it('executes Tier 2 cross-module AI batch workflows with preview, partial failure reporting, Undo, and Tier 3 block', async () => {
    const { app, loginOwner } = await buildReleaseHarness();
    const ownerCookie = await loginOwner();

    const matRes = await app.request('/api/v1/materials', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Judul Awal Materi',
        subject: 'Bahasa Inggris',
        description: 'Materi batch test',
        contentText: 'Sample descriptive text lesson content.',
        visibility: 'private',
      }),
    });
    expect(matRes.status).toBe(201);
    const { material } = (await matRes.json()) as { material: { id: string } };

    // Batch containing forbidden Tier 3 tool must return 403
    const tier3Batch = await app.request('/api/v1/ai/workflows/batch', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Batch terlarang',
        items: [{ toolName: 'raw_sql', args: {} }],
      }),
    });
    expect(tier3Batch.status).toBe(403);

    // Valid batch with 1 valid item + 1 missing material -> awaiting_confirmation then partial failure report
    const batchRes = await app.request('/api/v1/ai/workflows/batch', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Rapikan Judul dan Visibilitas Batch',
        items: [
          {
            toolName: 'update_material_title',
            args: { materialId: material.id, newTitle: 'Judul Baru Batch' },
            label: 'Ubah judul materi valid',
          },
          {
            toolName: 'update_material_visibility',
            args: { materialId: '00000000-0000-4000-8000-000000009999', visibility: 'public' },
            label: 'Target hilang',
          },
        ],
      }),
    });
    expect(batchRes.status).toBe(202);
    const batchBody = (await batchRes.json()) as {
      status: string;
      workflow: { id: string };
      preview: Array<{ index: number; toolName: string }>;
    };
    expect(batchBody.status).toBe('awaiting_confirmation');
    expect(batchBody.preview).toHaveLength(2);

    const confirmRes = await app.request(`/api/v1/ai/workflows/${batchBody.workflow.id}/confirm`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as {
      workflow: {
        resultJson: {
          total: number;
          succeeded: number;
          failed: number;
          partialFailure: boolean;
          results: Array<{ status: string; mutationSnapshotId?: string }>;
        };
      };
    };
    expect(confirmBody.workflow.resultJson.total).toBe(2);
    expect(confirmBody.workflow.resultJson.succeeded).toBe(1);
    expect(confirmBody.workflow.resultJson.failed).toBe(1);
    expect(confirmBody.workflow.resultJson.partialFailure).toBe(true);

    // Undo the applied update_material_title item
    const snapId = confirmBody.workflow.resultJson.results[0].mutationSnapshotId;
    expect(snapId).toBeTruthy();
    const undoRes = await app.request(`/api/v1/ai/mutations/${snapId}/undo`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(undoRes.status).toBe(200);

    const listMats = (await (await app.request('/api/v1/materials', { headers: { Cookie: ownerCookie } })).json()) as {
      items: Array<{ id: string; title: string }>;
    };
    expect(listMats.items.find((m) => m.id === material.id)?.title).toBe('Judul Awal Materi');
  });

  it('encrypts BYOK AI provider keys at rest, masks GET responses, and rotates ciphertext cleanly across master keys', async () => {
    const { app, adapters, loginOwner } = await buildReleaseHarness();
    const ownerCookie = await loginOwner();
    const SECRET_API_KEY = 'sk-live-secret-uussrir-9876543210';

    const postRes = await app.request('/api/v1/ai/providers', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'gemini',
        apiKey: SECRET_API_KEY,
        dailyBudgetUsd: 3.5,
        monthlyBudgetUsd: 30,
      }),
    });
    expect(postRes.status).toBe(201);
    const postRaw = await postRes.text();
    expect(postRaw).not.toContain(SECRET_API_KEY);
    expect(postRaw).toContain('****3210');

    const getRes = await app.request('/api/v1/ai/providers', {
      headers: { Cookie: ownerCookie },
    });
    expect(getRes.status).toBe(200);
    const getRaw = await getRes.text();
    expect(getRaw).not.toContain(SECRET_API_KEY);
    expect(getRaw).not.toContain('apiKeyCiphertext');

    const stored = await adapters.cache.get<
      Array<{ id: string; apiKeyCiphertext: string; apiKeyIv: string }>
    >(`ai:providers:${WS_ID}`);
    expect(stored).toHaveLength(1);
    expect(stored![0].apiKeyCiphertext).not.toContain(SECRET_API_KEY);

    const NEW_MASTER_KEY = 'rotated-master-key-32-chars-min-length';
    const rotated = reencryptSecretPayload(
      { ciphertext: stored![0].apiKeyCiphertext, iv: stored![0].apiKeyIv },
      MASTER_KEY,
      NEW_MASTER_KEY
    );
    expect(rotated.ciphertext).not.toBe(stored![0].apiKeyCiphertext);
    expect(decryptSecret(rotated, NEW_MASTER_KEY)).toBe(SECRET_API_KEY);

    const delRes = await app.request(`/api/v1/ai/providers/${stored![0].id}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(delRes.status).toBe(200);
  });
});
