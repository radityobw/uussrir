import fs from 'node:fs';
import path from 'node:path';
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
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const ORIGIN = 'http://127.0.0.1:5174';

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') ?? '';
  const match = setCookie.match(/uussrir_session=[^;]+/);
  return match ? match[0] : '';
}

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: 'phase47-test-auth-secret-32-chars-min',
    ENCRYPTION_MASTER_KEY: 'phase47-test-master-key-32-chars-min',
    DATABASE_URL: 'memory://local',
  });

  const embeddings = new LocalHashEmbeddingAdapter(128);
  const queue = new MemoryJobQueueAdapter(env.AUTH_SECRET);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue,
    storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL, env.AUTH_SECRET),
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings,
    aiGateway: new SafeRuleBasedAIGateway(),
  };

  const store = await createSeededDemoStore(embeddings);
  const app = createApp({ env, adapters, store });
  return { app, queue };
}

describe('Phase 47: API Auth & Boundary Security Hardening + Zero Unguarded UI API Awaits', () => {
  it('enforces owner role on MFA verify, rate limits MFA/password attempts, and rejects malformed storage keys & job JSON', async () => {
    const { app, queue } = await buildTestApp();

    // 1. Student cannot call /api/v1/auth/mfa/verify (403 FORBIDDEN)
    const studentLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ identifier: '20260801', password: 'Siswa8A!2026' }),
    });
    expect(studentLogin.status).toBe(200);
    const studentCookie = extractSessionCookie(studentLogin);

    const studentMfaVerify = await app.request('/api/v1/auth/mfa/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: studentCookie },
      body: JSON.stringify({ code: '123456' }),
    });
    expect(studentMfaVerify.status).toBe(403);
    const studentMfaBody = (await studentMfaVerify.json()) as { code: string };
    expect(studentMfaBody.code).toBe('FORBIDDEN');

    // 2. Owner MFA verify rate limit (5 attempts ok/400, 6th returns 429 TOO_MANY_MFA_ATTEMPTS)
    const ownerLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
    });
    expect(ownerLogin.status).toBe(200);
    const ownerCookie = extractSessionCookie(ownerLogin);

    const mfaSetup = await app.request('/api/v1/auth/mfa/setup', {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: ownerCookie },
    });
    expect(mfaSetup.status).toBe(200);

    for (let i = 0; i < 5; i++) {
      const attempt = await app.request('/api/v1/auth/mfa/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
        body: JSON.stringify({ code: '000000' }),
      });
      expect(attempt.status).toBe(400);
    }
    const mfaLimited = await app.request('/api/v1/auth/mfa/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ code: '000000' }),
    });
    expect(mfaLimited.status).toBe(429);
    const mfaLimitedBody = (await mfaLimited.json()) as { code: string };
    expect(mfaLimitedBody.code).toBe('TOO_MANY_MFA_ATTEMPTS');

    // 3. Change password rate limit (5 attempts 401, 6th returns 429 TOO_MANY_PASSWORD_ATTEMPTS)
    for (let i = 0; i < 5; i++) {
      const attempt = await app.request('/api/v1/auth/change-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
        body: JSON.stringify({ currentPassword: 'WrongPassword!123', newPassword: 'NewPassword!2026' }),
      });
      expect(attempt.status).toBe(401);
    }
    const pwdLimited = await app.request('/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ currentPassword: 'WrongPassword!123', newPassword: 'NewPassword!2026' }),
    });
    expect(pwdLimited.status).toBe(429);
    const pwdLimitedBody = (await pwdLimited.json()) as { code: string };
    expect(pwdLimitedBody.code).toBe('TOO_MANY_PASSWORD_ATTEMPTS');

    // 4. Malformed URL percent encoding in local-storage route returns 400 RFC 7807
    const badKeyRes = await app.request('/api/v1/local-storage/%E0%A4%A', { method: 'GET' });
    expect(badKeyRes.status).toBe(400);
    expect(badKeyRes.headers.get('content-type')).toContain('application/problem+json');
    const badKeyBody = (await badKeyRes.json()) as { code: string };
    expect(badKeyBody.code).toBe('INVALID_OBJECT_KEY');

    // 5. Malformed JSON in /internal/jobs/execute returns 400 RFC 7807 even with valid HMAC signature
    const badRawBody = '{not-valid-json';
    const sig = queue.signForLocalTest(badRawBody);
    const badJobRes = await app.request('/internal/jobs/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-job-signature': sig },
      body: badRawBody,
    });
    expect(badJobRes.status).toBe(400);
    expect(badJobRes.headers.get('content-type')).toContain('application/problem+json');
    const badJobBody = (await badJobRes.json()) as { code: string };
    expect(badJobBody.code).toBe('INVALID_JOB_PAYLOAD');
  });

  it('has zero unguarded await *Api(...) calls across apps/web/src/App.tsx and components', () => {
    const webSrcRoot = path.join(ROOT_DIR, 'apps', 'web', 'src');
    const compDir = path.join(webSrcRoot, 'components');
    const files = [
      path.join(webSrcRoot, 'App.tsx'),
      ...fs
        .readdirSync(compDir)
        .filter((name) => name.endsWith('.tsx'))
        .map((name) => path.join(compDir, name)),
    ];

    const unguardedHits: string[] = [];
    for (const filePath of files) {
      const src = fs.readFileSync(filePath, 'utf8');
      const lines = src.split('\n');
      let depth = 0;
      const tryStack: number[] = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/\btry\s*\{/.test(line)) {
          tryStack.push(depth);
        }
        for (const ch of line) {
          if (ch === '{') {
            depth++;
          } else if (ch === '}') {
            depth--;
            if (tryStack.length > 0 && depth === tryStack[tryStack.length - 1]) {
              tryStack.pop();
            }
          }
        }
        if (/\bawait\s+[a-zA-Z0-9_]+Api\s*\(/.test(line) && tryStack.length === 0 && !/\.catch\(/.test(line)) {
          unguardedHits.push(`${path.basename(filePath)}:${i + 1} ${line.trim()}`);
        }
      }
    }

    expect(unguardedHits).toEqual([]);
  });
});
