import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { signSessionToken, verifySessionToken } from '@uussrir/validators';
import { afterEach, describe, expect, it } from 'vitest';
import { createWorkerFetchHandler, resetWorkerCacheForTests, type WorkerEnv } from '../src/worker.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

const WORKER_ENV: WorkerEnv = {
  NODE_ENV: 'production',
  STORE_DRIVER: 'memory',
  STORAGE_DRIVER: 'memory',
  CACHE_DRIVER: 'memory',
  QUEUE_DRIVER: 'memory',
  EMAIL_DRIVER: 'memory',
  CAPTCHA_DRIVER: 'disabled',
  EDGE_CACHE_DRIVER: 'noop',
  EMBEDDING_DRIVER: 'local',
  APP_BASE_URL: 'https://app.uussrir.my.id',
  PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
  ASSET_PUBLIC_BASE_URL: 'https://app.uussrir.my.id/api/v1/local-storage',
  PASSWORD_SCRYPT_N: '1024',
  AUTH_SECRET: createHash('sha256').update('phase59-test-auth-secret').digest('hex'),
  ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase59-test-master-key').digest('hex'),
};

function extractSessionCookie(setCookieHeader: string | null): string {
  expect(setCookieHeader).toBeTruthy();
  const match = String(setCookieHeader).match(/uussrir_session=([^;]+)/);
  expect(match?.[1]).toBeTruthy();
  return match![1];
}

describe('Phase 59 Gate: Cross-Isolate Signed Session Tokens & Universal SplitText Headers', () => {
  afterEach(() => {
    resetWorkerCacheForTests();
  });

  it('signs and verifies uss1 HMAC-SHA256 session tokens and rejects tampering, wrong secret, or expiry', () => {
    const secret = String(WORKER_ENV.AUTH_SECRET);
    const now = Date.now();
    const token = signSessionToken(
      {
        uid: 'user-1',
        wid: 'ws-1',
        uname: 'uussrir',
        role: 'owner',
        mfa: false,
        iat: now,
        exp: now + 60_000,
      },
      secret
    );

    expect(token.startsWith('uss1.')).toBe(true);
    const verified = verifySessionToken(token, secret, now + 1000);
    expect(verified?.uid).toBe('user-1');
    expect(verified?.uname).toBe('uussrir');
    expect(verified?.role).toBe('owner');

    const parts = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ uid: 'hacker', wid: 'ws-1', uname: 'hacker', role: 'owner', mfa: false, iat: now, exp: now + 60_000, jti: 'x' }),
      'utf8'
    ).toString('base64url');
    expect(verifySessionToken(`uss1.${tamperedPayload}.${parts[2]}`, secret)).toBeNull();
    expect(verifySessionToken(token, 'wrong-secret-000000000000000000000000000')).toBeNull();
    expect(verifySessionToken(token, secret, now + 120_000)).toBeNull();
  });

  it('survives Cloudflare Worker cold/different isolate switches for both owner and student logins', async () => {
    const workerA = createWorkerFetchHandler();
    const ownerLogin = await workerA.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://app.uussrir.my.id',
        },
        body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
      }),
      WORKER_ENV
    );
    expect(ownerLogin.status).toBe(200);
    const ownerToken = extractSessionCookie(ownerLogin.headers.get('set-cookie'));
    expect(ownerToken.startsWith('uss1.')).toBe(true);

    // Simulate a brand-new cold Cloudflare Worker isolate with empty InMemoryStore
    resetWorkerCacheForTests();
    const workerB = createWorkerFetchHandler();

    const [meRes, summaryRes, calRes] = await Promise.all([
      workerB.fetch(
        new Request('https://app.uussrir.my.id/api/v1/auth/me', {
          headers: { Cookie: `uussrir_session=${ownerToken}` },
        }),
        WORKER_ENV
      ),
      workerB.fetch(
        new Request('https://app.uussrir.my.id/api/v1/dashboard/summary', {
          headers: { Cookie: `uussrir_session=${ownerToken}` },
        }),
        WORKER_ENV
      ),
      workerB.fetch(
        new Request('https://app.uussrir.my.id/api/v1/academic-calendars', {
          headers: { Cookie: `uussrir_session=${ownerToken}` },
        }),
        WORKER_ENV
      ),
    ]);
    expect(meRes.status).toBe(200);
    expect(summaryRes.status).toBe(200);
    expect(calRes.status).toBe(200);

    // Student login across cold isolate boundary
    const studentLogin = await workerB.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://app.uussrir.my.id',
        },
        body: JSON.stringify({ identifier: '20260801', password: 'Siswa8A!2026' }),
      }),
      WORKER_ENV
    );
    expect(studentLogin.status).toBe(200);
    const studentToken = extractSessionCookie(studentLogin.headers.get('set-cookie'));
    expect(studentToken.startsWith('uss1.')).toBe(true);

    resetWorkerCacheForTests();
    const workerC = createWorkerFetchHandler();
    const studentOverview = await workerC.fetch(
      new Request('https://app.uussrir.my.id/api/v1/student/overview', {
        headers: { Cookie: `uussrir_session=${studentToken}` },
      }),
      WORKER_ENV
    );
    expect(studentOverview.status).toBe(200);
  });

  it('enforces logout and logout-other-sessions revocation even for signed memory tokens', async () => {
    const worker = createWorkerFetchHandler();
    const loginA = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://app.uussrir.my.id' },
        body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
      }),
      WORKER_ENV
    );
    const tokenA = extractSessionCookie(loginA.headers.get('set-cookie'));

    const loginB = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://app.uussrir.my.id' },
        body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
      }),
      WORKER_ENV
    );
    const tokenB = extractSessionCookie(loginB.headers.get('set-cookie'));

    const revokeOthers = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/logout-other-sessions', {
        method: 'POST',
        headers: { Origin: 'https://app.uussrir.my.id', Cookie: `uussrir_session=${tokenA}` },
      }),
      WORKER_ENV
    );
    expect(revokeOthers.status).toBe(200);

    const checkA = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/me', {
        headers: { Cookie: `uussrir_session=${tokenA}` },
      }),
      WORKER_ENV
    );
    expect(checkA.status).toBe(200);

    const checkB = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/me', {
        headers: { Cookie: `uussrir_session=${tokenB}` },
      }),
      WORKER_ENV
    );
    expect(checkB.status).toBe(401);

    const logoutA = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/logout', {
        method: 'POST',
        headers: { Origin: 'https://app.uussrir.my.id', Cookie: `uussrir_session=${tokenA}` },
      }),
      WORKER_ENV
    );
    expect(logoutA.status).toBe(200);

    const checkAfterLogout = await worker.fetch(
      new Request('https://app.uussrir.my.id/api/v1/auth/me', {
        headers: { Cookie: `uussrir_session=${tokenA}` },
      }),
      WORKER_ENV
    );
    expect(checkAfterLogout.status).toBe(401);
  });

  it('applies FadeContent across portfolio and web headers, hardens frontend login credentials, and preserves ADR-015 + zero-slop', () => {
    const readRepo = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

    const portMotion = readRepo('apps/portfolio/src/components/ReactBitsMotion.tsx');
    const portApp = readRepo('apps/portfolio/src/App.tsx');
    const portCss = readRepo('apps/portfolio/src/index.css');
    expect(portMotion).toContain('export function SplitText');
    expect(portMotion).toContain('export function FadeContent');
    expect(portCss).toContain('.split-mask');
    expect(portCss).toContain('.split-unit.is-visible');
    expect(portCss).toContain('.fade-content.is-visible');
    expect(portApp.match(/<FadeContent\b/g)?.length ?? 0).toBeGreaterThanOrEqual(8);

    const webMotion = readRepo('apps/web/src/components/MotionMicro.tsx');
    const webApp = readRepo('apps/web/src/App.tsx');
    const webCss = readRepo('apps/web/src/index.css');
    expect(webMotion).toContain('export function SplitText');
    expect(webMotion).toContain('export function FadeContent');
    expect(webMotion).not.toContain('lenis');
    expect(webMotion).not.toContain('three');
    expect(webCss).toContain('.split-mask');
    expect(webCss).toContain('.fade-content.is-visible');
    expect(webApp).toContain("credentials: 'include'");
    expect(webApp).toContain('loginSucceededRef');
    expect(webApp).toContain('<TabTransition activeKey={route}>');
    expect(webApp).not.toContain('<FadeContent');

    const headerViews = [
      'apps/web/src/components/TeacherDashboardView.tsx',
      'apps/web/src/components/MaterialsVault.tsx',
      'apps/web/src/components/RpmBuilderView.tsx',
      'apps/web/src/components/WordWorkspaceView.tsx',
      'apps/web/src/components/AssessmentLiveView.tsx',
      'apps/web/src/components/StudentsClassesView.tsx',
      'apps/web/src/components/FormsBuilderView.tsx',
      'apps/web/src/components/GradebookView.tsx',
      'apps/web/src/components/SmartTrashView.tsx',
      'apps/web/src/components/AccountSettingsView.tsx',
      'apps/web/src/components/StudentMaterialsView.tsx',
      'apps/web/src/components/StudentActivateView.tsx',
      'apps/web/src/components/PublicFormRunner.tsx',
    ];
    for (const rel of headerViews) {
      const src = readRepo(rel);
      expect(src).not.toContain('<FadeContent');
      expect(src).not.toContain('<SplitText');
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }

    const examSrc = readRepo('apps/web/src/components/ExamRunnerView.tsx');
    expect(examSrc).not.toContain('SplitText');
    expect(examSrc).not.toContain('FadeContent');
  });
});
