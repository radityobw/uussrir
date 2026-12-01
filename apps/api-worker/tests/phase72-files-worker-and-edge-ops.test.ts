import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BrevoEmailAdapter,
  createWorkerAdapters,
  NoopEdgeCacheAdapter,
  signIsolatedFileDownloadUrl,
  SigV4S3StorageAdapter,
} from '@uussrir/adapters/worker';
import { parseEnv } from '@uussrir/validators';
import { describe, expect, it } from 'vitest';
import filesWorker, { type FilesWorkerEnv } from '../../files-worker/src/worker.js';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

function makeEnv() {
  return parseEnv({
    NODE_ENV: 'production',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    FILES_SIGNING_SECRET: createHash('sha256').update('phase72-files-signing-secret').digest('hex'),
    AUTH_SECRET: createHash('sha256').update('phase72-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase72-master-key').digest('hex'),
    STORE_DRIVER: 'memory',
    STORAGE_DRIVER: 'memory',
  });
}

async function loginAs(app: ReturnType<typeof createApp>, identifier: string, password: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://app.uussrir.my.id' },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}

describe('Phase 72: Isolated Files Worker (files.uussrir.my.id) & Operational Edge Endpoints', () => {
  it('signs isolated domain GET URLs via SigV4S3StorageAdapter and serves R2 objects with sandbox CSP headers', async () => {
    const signingSecret = createHash('sha256').update('phase72-signing-key').digest('hex');
    const storage = new SigV4S3StorageAdapter({
      endpoint: 'https://cef8ce04957df37f9ed06e8d87eeb51e.r2.cloudflarestorage.com',
      region: 'auto',
      bucket: 'uussrir-files',
      accessKeyId: '0123456789abcdef0123456789abcdef',
      secretAccessKey: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      forcePathStyle: true,
      publicDownloadBaseUrl: 'https://files.uussrir.my.id',
      downloadSigningSecret: signingSecret,
    });

    const signedUrl = await storage.createPresignedGetUrl({
      key: 'ws-1/modul-descriptive.pdf',
      filename: 'modul-descriptive.pdf',
      disposition: 'attachment',
      expiresInSec: 300,
    });
    expect(signedUrl.startsWith('https://files.uussrir.my.id/dl/ws-1/modul-descriptive.pdf?')).toBe(true);

    const payloadBytes = new TextEncoder().encode('%PDF-1.7 isolated asset test');
    const filesEnv: FilesWorkerEnv = {
      FILES_SIGNING_SECRET: signingSecret,
      FILES_BUCKET: {
        async get(key) {
          if (key !== 'ws-1/modul-descriptive.pdf') return null;
          return {
            size: payloadBytes.byteLength,
            httpMetadata: { contentType: 'application/pdf' },
            body: new ReadableStream({
              start(controller) {
                controller.enqueue(payloadBytes);
                controller.close();
              },
            }),
          };
        },
      },
    };

    const healthRes = await filesWorker.fetch(new Request('https://files.uussrir.my.id/healthz'), filesEnv);
    expect(healthRes.status).toBe(200);

    const unsignedRes = await filesWorker.fetch(
      new Request('https://files.uussrir.my.id/dl/ws-1/modul-descriptive.pdf'),
      filesEnv
    );
    expect(unsignedRes.status).toBe(403);

    const validRes = await filesWorker.fetch(new Request(signedUrl), filesEnv);
    expect(validRes.status).toBe(200);
    expect(validRes.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(validRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(validRes.headers.get('content-disposition')).toBe('attachment; filename="modul-descriptive.pdf"');

    const expiredUrl = signIsolatedFileDownloadUrl({
      baseUrl: 'https://files.uussrir.my.id',
      key: 'ws-1/modul-descriptive.pdf',
      filename: 'modul-descriptive.pdf',
      disposition: 'attachment',
      expiresInSec: 60,
      secret: signingSecret,
    }).replace(/exp=\d+/, 'exp=1000000000');
    const expiredRes = await filesWorker.fetch(new Request(expiredUrl), filesEnv);
    expect(expiredRes.status).toBe(403);

    const filesCfg = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'apps', 'files-worker', 'wrangler.jsonc'), 'utf8')
    ) as { name: string; routes: Array<{ pattern: string; custom_domain?: boolean }> };
    expect(filesCfg.name).toBe('files');
    expect(filesCfg.routes).toEqual([{ pattern: 'files.uussrir.my.id', custom_domain: true }]);
  });

  it('exposes manual edge-cache purge & email test endpoints with Owner RBAC and AI Copilot parity', async () => {
    const env = makeEnv();
    const edgeCacheSpy = new NoopEdgeCacheAdapter();
    const adapters = createWorkerAdapters(env);
    adapters.edgeCache = edgeCacheSpy;
    const store = await createSeededDemoStore(adapters.embeddings, { scryptCost: 1024 });
    const app = createApp({ env, adapters, store });

    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');
    const studentCookie = await loginAs(app, '20260801', 'Siswa8A!2026');

    expect(
      (
        await app.request('/api/v1/system/edge-cache/purge', {
          method: 'POST',
          headers: { Origin: env.APP_BASE_URL, Cookie: studentCookie },
        })
      ).status
    ).toBe(403);

    const purgeRes = await app.request('/api/v1/system/edge-cache/purge', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(purgeRes.status).toBe(200);
    expect(edgeCacheSpy.purgedUrls).toContain('https://uussrir.my.id/');
    expect(edgeCacheSpy.purgedUrls).toContain('https://app.uussrir.my.id/api/v1/public/materials');

    const emailRes = await app.request('/api/v1/system/email/test', {
      method: 'POST',
      headers: { Origin: env.APP_BASE_URL, Cookie: ownerCookie },
    });
    expect(emailRes.status).toBe(200);
    const emailJson = (await emailRes.json()) as { ok: boolean; recipient: string; messageId: string };
    expect(emailJson.ok).toBe(true);
    expect(emailJson.messageId).toBeTruthy();

    const customEmailRes = await app.request('/api/v1/system/email/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ recipientEmail: 'ibu.uus.test@gmail.com' }),
    });
    expect(customEmailRes.status).toBe(200);
    const customEmailJson = (await customEmailRes.json()) as { ok: boolean; recipient: string };
    expect(customEmailJson.ok).toBe(true);
    expect(customEmailJson.recipient).toBe('ibu.uus.test@gmail.com');

    const badEmailRes = await app.request('/api/v1/system/email/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ recipientEmail: 'bukan-email' }),
    });
    expect(badEmailRes.status).toBe(400);

    // AI Copilot Tier 2 purge_public_cache & Tier 0 test_email_delivery
    const aiPurgeAsk = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Segarkan cache halaman publik' }),
    });
    expect(aiPurgeAsk.status).toBe(202);
    const aiPurgeBody = (await aiPurgeAsk.json()) as { toolName: string; workflow: { id: string } };
    expect(aiPurgeBody.toolName).toBe('purge_public_cache');

    const confirmPurge = await app.request(`/api/v1/ai/workflows/${aiPurgeBody.workflow.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(confirmPurge.status).toBe(200);

    const aiEmailRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_BASE_URL, Cookie: ownerCookie },
      body: JSON.stringify({ message: 'Uji kirim email ke ibu.uus.test@gmail.com' }),
    });
    expect(aiEmailRes.status).toBe(200);
    const aiEmailJson = (await aiEmailRes.json()) as {
      toolName: string;
      reply: string;
    };
    expect(aiEmailJson.toolName).toBe('test_email_delivery');
    expect(aiEmailJson.reply).toContain('ibu.uus.test@gmail.com');
  });

  it('routes EMAIL_DRIVER=brevo to BrevoEmailAdapter with Brevo HTTP v3 payload and safe error handling', async () => {
    const brevoEnv = parseEnv({
      NODE_ENV: 'production',
      APP_BASE_URL: 'https://app.uussrir.my.id',
      PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
      ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
      FILES_SIGNING_SECRET: createHash('sha256').update('phase72-files-signing-secret').digest('hex'),
      AUTH_SECRET: createHash('sha256').update('phase72-auth-secret').digest('hex'),
      ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase72-master-key').digest('hex'),
      STORE_DRIVER: 'memory',
      STORAGE_DRIVER: 'memory',
      EMAIL_DRIVER: 'brevo',
      EMAIL_API_KEY: 'xkeysib-secret-test-key-never-leak',
      EMAIL_FROM: 'Uus Teaching Workspace <no-reply@uussrir.my.id>',
    });

    const adapters = createWorkerAdapters(brevoEnv);
    expect(adapters.email).toBeInstanceOf(BrevoEmailAdapter);

    const captured: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      captured.push({
        url: String(input),
        headers,
        body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      });
      if (captured.length === 1) {
        return new Response(JSON.stringify({ messageId: '<brevo-msg-001@uussrir.my.id>' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
    }) as typeof fetch;

    try {
      const sent = await adapters.email.send({
        to: 'Guru Uus <uus@uussrir.my.id>',
        subject: 'Uji Brevo Workspace',
        html: '<p>Halo</p>',
        text: 'Halo',
        replyTo: 'admin@uussrir.my.id',
      });
      expect(sent.messageId).toBe('<brevo-msg-001@uussrir.my.id>');
      expect(captured[0].url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(captured[0].headers['api-key']).toBe('xkeysib-secret-test-key-never-leak');
      expect(captured[0].body.sender).toEqual({
        name: 'Uus Teaching Workspace',
        email: 'no-reply@uussrir.my.id',
      });
      expect(captured[0].body.to).toEqual([{ name: 'Guru Uus', email: 'uus@uussrir.my.id' }]);
      expect(captured[0].body.replyTo).toEqual({ email: 'admin@uussrir.my.id' });
      expect(captured[0].body.htmlContent).toBe('<p>Halo</p>');
      expect(captured[0].body.textContent).toBe('Halo');

      await expect(
        adapters.email.send({
          to: 'siswa@uussrir.my.id',
          subject: 'Gagal Auth',
          html: '<p>Test</p>',
          text: 'Test',
        })
      ).rejects.toThrow('Brevo API error (401)');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
