import fs from 'node:fs';
import path from 'node:path';
import {
  CloudflareEdgeCacheAdapter,
  OpenAICompatibleEmbeddingAdapter,
  QStashJobQueueAdapter,
  ResendEmailAdapter,
  TurnstileCaptchaAdapter,
} from '@uussrir/adapters';
import { parseEnv } from '@uussrir/validators';
import { describe, expect, it, vi } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

describe('Phase 50: Production Readiness Hardening (Adapter Timeouts, Secret Guard & DB Shutdown)', () => {
  it('blocks placeholder AUTH_SECRET and ENCRYPTION_MASTER_KEY in non-local production while allowing localhost and real keys', () => {
    const baseProdEnv = {
      NODE_ENV: 'production',
      APP_BASE_URL: 'https://app.uussrir.my.id',
      PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
      ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
      DATABASE_URL: 'postgresql://postgres:secret@db.internal:5432/uussrir',
    };

    expect(() =>
      parseEnv({
        ...baseProdEnv,
        AUTH_SECRET: 'dev-local-auth-secret-32-chars-minimum',
        ENCRYPTION_MASTER_KEY: 'r9kL2#mP7vQ4xZ8!nW3yB6cT1jF5hD0q',
      })
    ).toThrow(/placeholder/i);

    expect(() =>
      parseEnv({
        ...baseProdEnv,
        AUTH_SECRET: 'k8M3@qW9zP2vL5#xR7nC1bF4yH6jD8sA',
        ENCRYPTION_MASTER_KEY: 'replace-with-random-production-master-key',
      })
    ).toThrow(/placeholder/i);

    const localDockerEnv = parseEnv({
      ...baseProdEnv,
      APP_BASE_URL: 'http://localhost',
      AUTH_SECRET: 'dev-local-auth-secret-32-chars-minimum',
      ENCRYPTION_MASTER_KEY: 'dev-local-master-key-32-chars-minimum',
    });
    expect(localDockerEnv.NODE_ENV).toBe('production');

    const realProdEnv = parseEnv({
      ...baseProdEnv,
      AUTH_SECRET: 'k8M3@qW9zP2vL5#xR7nC1bF4yH6jD8sA',
      ENCRYPTION_MASTER_KEY: 'r9kL2#mP7vQ4xZ8!nW3yB6cT1jF5hD0q',
    });
    expect(realProdEnv.APP_BASE_URL).toBe('https://app.uussrir.my.id');
  });

  it('passes explicit AbortSignal timeouts on all outbound network adapters', async () => {
    const seenSignals: Array<unknown> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      seenSignals.push(init?.signal);
      const u = String(url);
      if (u.includes('resend.com')) {
        return new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 });
      }
      if (u.includes('/embeddings')) {
        return new Response(JSON.stringify({ data: [{ index: 0, embedding: [0.1, 0.2] }] }), { status: 200 });
      }
      if (u.includes('siteverify')) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    try {
      vi.stubGlobal('fetch', fetchMock);

      const resend = new ResendEmailAdapter('re_key', 'Uus <noreply@uussrir.my.id>');
      await resend.send({ to: 'siswa@example.com', subject: 'Tes', html: '<p>Hi</p>', text: 'Hi' });

      const emb = new OpenAICompatibleEmbeddingAdapter({
        apiUrl: 'https://api.example.com/v1',
        apiKey: 'sk-test',
        model: 'text-embedding-3-small',
        dimensions: 2,
      });
      await emb.embedBatch(['Descriptive Text']);

      const edgeCache = new CloudflareEdgeCacheAdapter('zone123', 'cf-tok');
      await edgeCache.purgeUrls(['https://app.uussrir.my.id/api/v1/public/materials']);

      const qstash = new QStashJobQueueAdapter({
        qstashUrl: 'https://qstash.example.com',
        token: 'qtok',
        callbackUrl: 'https://app.uussrir.my.id/internal/jobs/execute',
        currentSigningKey: 'cur',
      });
      await qstash.enqueue({ jobId: 'job-1', type: 'rag_index', payload: {} });

      const turnstile = new TurnstileCaptchaAdapter('ts-secret');
      await turnstile.verifyToken('cf-turnstile-token', '203.0.113.5');

      expect(seenSignals).toHaveLength(5);
      for (const sig of seenSignals) {
        expect(sig).toBeInstanceOf(AbortSignal);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('wires PostgreSQL pool teardown into postgres-store close() and bounded API server shutdown', () => {
    const pgStorePath = path.join(ROOT_DIR, 'apps', 'api-worker', 'src', 'store', 'postgres-store.ts');
    const pgStoreSrc = fs.readFileSync(pgStorePath, 'utf8');
    expect(pgStoreSrc).toContain('const { db, sqlClient } = createDbClient(databaseUrl);');
    expect(pgStoreSrc).toContain('async close()');
    expect(pgStoreSrc).toContain('sqlClient.end(');

    const indexPath = path.join(ROOT_DIR, 'apps', 'api-worker', 'src', 'index.ts');
    const indexSrc = fs.readFileSync(indexPath, 'utf8');
    expect(indexSrc).toContain('store.close?.()');
    expect(indexSrc).toContain('shuttingDown');
    expect(indexSrc).toContain('forceTimer');
  });
});
