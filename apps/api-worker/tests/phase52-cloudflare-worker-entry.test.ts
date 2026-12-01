import fs from 'node:fs';
import path from 'node:path';
import { createHash, scryptSync } from 'node:crypto';
import { createWorkerAdapters } from '@uussrir/adapters/worker';
import { hashPassword, parseEnv, verifyPassword } from '@uussrir/validators';
import { afterEach, describe, expect, it } from 'vitest';
import apiWorker, { resetWorkerCacheForTests, type WorkerEnv } from '../src/worker.js';
import portfolioWorker from '../../portfolio/src/worker.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

const TEST_WORKER_ENV: WorkerEnv = {
  NODE_ENV: 'production',
  STORE_DRIVER: 'memory',
  STORAGE_DRIVER: 'memory',
  CACHE_DRIVER: 'memory',
  QUEUE_DRIVER: 'memory',
  EMAIL_DRIVER: 'memory',
  CAPTCHA_DRIVER: 'disabled',
  EDGE_CACHE_DRIVER: 'noop',
  EMBEDDING_DRIVER: 'local',
  APP_BASE_URL: 'auto',
  PUBLIC_PORTFOLIO_URL: 'auto',
  ASSET_PUBLIC_BASE_URL: 'auto',
  PASSWORD_SCRYPT_N: '1024',
  AUTH_SECRET: createHash('sha256').update('phase52-test-auth-secret').digest('hex'),
  ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase52-test-master-key').digest('hex'),
};

describe('Phase 52: Cloudflare Workers Option A Entrypoints & Static Assets Config', () => {
  afterEach(() => {
    resetWorkerCacheForTests();
  });

  it('supports self-describing scrypt cost hashes and legacy 3-part scrypt hashes', async () => {
    const modernHash = await hashPassword('GuruUus!2026', { cost: 1024 });
    expect(modernHash.startsWith('scrypt$1024$')).toBe(true);
    expect(modernHash.split('$').length).toBe(4);
    expect(await verifyPassword('GuruUus!2026', modernHash)).toBe(true);
    expect(await verifyPassword('WrongPass!2026', modernHash)).toBe(false);

    const legacySalt = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
    const legacyDerived = scryptSync('LegacyPass!2026', legacySalt, 64, { N: 1024, r: 8, p: 1 });
    const legacyHash = `scrypt$${legacySalt.toString('hex')}$${legacyDerived.toString('hex')}`;
    expect(await verifyPassword('LegacyPass!2026', legacyHash)).toBe(true);
    expect(await verifyPassword('WrongLegacy', legacyHash)).toBe(false);
  });

  it('provides Worker-safe @uussrir/adapters/worker without Node-only ioredis or nodemailer imports', () => {
    const parsedEnv = parseEnv({
      NODE_ENV: 'production',
      APP_BASE_URL: 'https://uussrir-app.demo.workers.dev',
      PUBLIC_PORTFOLIO_URL: 'https://uussrir-portfolio.demo.workers.dev',
      ASSET_PUBLIC_BASE_URL: 'https://uussrir-app.demo.workers.dev/api/v1/local-storage',
      AUTH_SECRET: String(TEST_WORKER_ENV.AUTH_SECRET),
      ENCRYPTION_MASTER_KEY: String(TEST_WORKER_ENV.ENCRYPTION_MASTER_KEY),
      STORE_DRIVER: 'memory',
    });

    const adapters = createWorkerAdapters(parsedEnv);
    expect(adapters.cache).toBeDefined();
    expect(adapters.queue).toBeDefined();
    expect(adapters.storage).toBeDefined();
    expect(adapters.email).toBeDefined();
    expect(adapters.embeddings).toBeDefined();

    const workerAdapterFiles = [
      'worker-factory.ts',
      'memory-cache.ts',
      'memory-storage.ts',
      'http-email.ts',
    ];
    for (const file of workerAdapterFiles) {
      const content = fs.readFileSync(path.join(ROOT_DIR, 'packages', 'adapters', 'src', file), 'utf8');
      expect(content).not.toMatch(/from\s+['"]ioredis['"]/);
      expect(content).not.toMatch(/from\s+['"]nodemailer['"]/);
    }
  });

  it('serves API routes, authenticated sessions across warm isolate calls, and delegates SPA paths to ASSETS', async () => {
    let delegatedPath = '';
    const envWithAssets: WorkerEnv = {
      ...TEST_WORKER_ENV,
      ASSETS: {
        async fetch(input) {
          const reqUrl = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
          delegatedPath = reqUrl.pathname;
          return new Response('<html><body>Portal SPA</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        },
      },
    };

    const healthRes = await apiWorker.fetch(new Request('https://uussrir-app.demo.workers.dev/healthz'), envWithAssets);
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as { status: string; service: string };
    expect(healthBody.status).toBe('ok');
    expect(healthBody.service).toBe('uussrir-api-worker');

    const publicRes = await apiWorker.fetch(
      new Request('https://uussrir-app.demo.workers.dev/api/v1/public/materials'),
      envWithAssets
    );
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers.get('access-control-allow-origin')).toBe('*');
    const publicJson = (await publicRes.json()) as { items: unknown[] };
    expect(publicJson.items.length).toBeGreaterThan(0);

    const loginRes = await apiWorker.fetch(
      new Request('https://uussrir-app.demo.workers.dev/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://uussrir-app.demo.workers.dev',
        },
        body: JSON.stringify({ identifier: 'uussrir', password: 'GuruUus!2026' }),
      }),
      envWithAssets
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');

    const cookiePair = setCookie.split(';')[0];
    const meRes = await apiWorker.fetch(
      new Request('https://uussrir-app.demo.workers.dev/api/v1/auth/me', {
        headers: { Cookie: cookiePair },
      }),
      envWithAssets
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { user: { role: string; username: string } };
    expect(meBody.user.role).toBe('owner');
    expect(meBody.user.username).toBe('uussrir');

    const spaRes = await apiWorker.fetch(
      new Request('https://uussrir-app.demo.workers.dev/teacher/dashboard'),
      envWithAssets
    );
    expect(spaRes.status).toBe(200);
    expect(delegatedPath).toBe('/teacher/dashboard');
  });

  it('redirects portfolio /join, /login, and /s/* routes to APP_BASE_URL and serves static assets otherwise', async () => {
    const delegated: string[] = [];
    const env = {
      APP_BASE_URL: 'https://uussrir-app.demo.workers.dev',
      ASSETS: {
        async fetch(input: Request | string | URL) {
          const reqUrl = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
          delegated.push(reqUrl.pathname);
          return new Response('<html>Portfolio</html>', { status: 200 });
        },
      },
    };

    const joinRes = await portfolioWorker.fetch(
      new Request('https://uussrir-portfolio.demo.workers.dev/join?pin=849217'),
      env
    );
    expect(joinRes.status).toBe(302);
    expect(joinRes.headers.get('location')).toBe('https://uussrir-app.demo.workers.dev/join?pin=849217');

    const loginRes = await portfolioWorker.fetch(
      new Request('https://uussrir-portfolio.demo.workers.dev/login'),
      env
    );
    expect(loginRes.status).toBe(302);
    expect(loginRes.headers.get('location')).toBe('https://uussrir-app.demo.workers.dev/login');

    const shortRes = await portfolioWorker.fetch(
      new Request('https://uussrir-portfolio.demo.workers.dev/s/tok123?view=1'),
      env
    );
    expect(shortRes.status).toBe(302);
    expect(shortRes.headers.get('location')).toBe('https://uussrir-app.demo.workers.dev/s/tok123?view=1');

    const privacyRes = await portfolioWorker.fetch(
      new Request('https://uussrir-portfolio.demo.workers.dev/privacy'),
      env
    );
    expect(privacyRes.status).toBe(200);
    const homeRes = await portfolioWorker.fetch(new Request('https://uussrir.my.id/'), env);
    expect(homeRes.status).toBe(200);
    expect(delegated).toEqual(['/privacy', '/']);

    const wwwRedirectRes = await portfolioWorker.fetch(
      new Request('https://www.uussrir.my.id/privacy?lang=en'),
      env
    );
    expect(wwwRedirectRes.status).toBe(301);
    expect(wwwRedirectRes.headers.get('location')).toBe('https://uussrir.my.id/privacy?lang=en');
  });

  it('defines compliant Cloudflare Workers configs, staging env, gitignore rules, and PowerShell 5.1 deploy script', () => {
    const appCfgRaw = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'api-worker', 'wrangler.jsonc'), 'utf8');
    const appCfg = JSON.parse(appCfgRaw) as {
      name: string;
      compatibility_flags?: string[];
      observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
      routes?: Array<{ pattern: string; custom_domain?: boolean }>;
      assets?: { not_found_handling?: string; run_worker_first?: string[] };
      vars?: Record<string, string>;
      env?: {
        staging?: {
          name: string;
          workers_dev?: boolean;
          observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
          routes?: Array<{ pattern: string; custom_domain?: boolean }>;
          assets?: { not_found_handling?: string; run_worker_first?: string[] };
          vars?: Record<string, string>;
        };
      };
    };
    expect(appCfg.name).toBe('app');
    expect(appCfg.compatibility_flags).toContain('nodejs_compat');
    expect(appCfg.observability?.enabled).toBe(true);
    expect(appCfg.observability?.traces?.enabled).toBe(true);
    expect(appCfg.routes).toEqual([{ pattern: 'app.uussrir.my.id', custom_domain: true }]);
    expect(appCfg.assets?.not_found_handling).toBe('single-page-application');
    expect(appCfg.assets?.run_worker_first).toEqual(['/api/*', '/healthz', '/internal/*', '/assets/*']);
    expect(appCfg.vars?.AUTH_SECRET).toBeUndefined();
    expect(appCfg.vars?.ENCRYPTION_MASTER_KEY).toBeUndefined();
    expect(appCfg.env?.staging?.name).toBe('stg-app');
    expect(appCfg.env?.staging?.workers_dev).toBe(false);
    expect(appCfg.env?.staging?.routes).toEqual([{ pattern: 'stg-app.uussrir.my.id', custom_domain: true }]);
    expect(appCfg.env?.staging?.observability?.enabled).toBe(true);
    expect(appCfg.env?.staging?.observability?.traces?.enabled).toBe(true);
    expect(appCfg.env?.staging?.assets?.not_found_handling).toBe('single-page-application');
    expect(appCfg.env?.staging?.vars?.STORE_DRIVER).toBe('memory');

    const portCfgRaw = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'portfolio', 'wrangler.jsonc'), 'utf8');
    const portCfg = JSON.parse(portCfgRaw) as {
      name: string;
      observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
      routes?: Array<{ pattern: string; custom_domain?: boolean }>;
      assets?: { not_found_handling?: string; run_worker_first?: string[] };
      env?: {
        staging?: {
          name: string;
          workers_dev?: boolean;
          observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
          routes?: Array<{ pattern: string; custom_domain?: boolean }>;
          assets?: { not_found_handling?: string; run_worker_first?: string[] };
          vars?: Record<string, string>;
        };
      };
    };
    expect(portCfg.name).toBe('www');
    expect(portCfg.observability?.enabled).toBe(true);
    expect(portCfg.observability?.traces?.enabled).toBe(true);
    expect(portCfg.routes).toEqual([
      { pattern: 'uussrir.my.id', custom_domain: true },
      { pattern: 'www.uussrir.my.id', custom_domain: true },
    ]);
    expect(portCfg.assets?.not_found_handling).toBe('single-page-application');
    expect(portCfg.assets?.run_worker_first).toContain('/join');
    expect(portCfg.env?.staging?.name).toBe('stg');
    expect(portCfg.env?.staging?.workers_dev).toBe(false);
    expect(portCfg.env?.staging?.routes).toEqual([{ pattern: 'stg.uussrir.my.id', custom_domain: true }]);
    expect(portCfg.env?.staging?.observability?.enabled).toBe(true);
    expect(portCfg.env?.staging?.observability?.traces?.enabled).toBe(true);
    expect(portCfg.env?.staging?.assets?.not_found_handling).toBe('single-page-application');
    expect(portCfg.env?.staging?.vars?.APP_BASE_URL).toContain('stg-app');

    const gitignore = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8');
    expect(gitignore).toContain('.wrangler/');
    expect(gitignore).toContain('.cf-assets/');
    expect(gitignore).toContain('.env.cf.secrets');

    const deployScript = fs.readFileSync(path.join(ROOT_DIR, 'infra', 'scripts', 'deploy-cloudflare.ps1'), 'utf8');
    expect(deployScript).not.toContain('&&');
    expect(deployScript).not.toMatch(/[\u2013\u2014]/);
    expect(deployScript).toContain('[ValidateSet("prod", "staging")]');
    expect(deployScript).toContain('https://app.uussrir.my.id');
    expect(deployScript).toContain('https://stg-app.uussrir.my.id');
    expect(deployScript).toContain('wrangler @WranglerArgs');
  });

  it('triggers CI and Cloudflare Workers auto-deploy workflows on main (prod) and dev (staging)', () => {
    const ciYml = fs.readFileSync(path.join(ROOT_DIR, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ciYml).toContain('branches: [main, dev]');
    expect(ciYml).not.toContain('version: 9');
    expect(ciYml).not.toContain('aquasecurity/trivy-action@0.28.0');
    expect(ciYml).toContain('aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25');

    const deployYml = fs.readFileSync(
      path.join(ROOT_DIR, '.github', 'workflows', 'deploy-cloudflare.yml'),
      'utf8'
    );
    expect(deployYml).not.toMatch(/[\u2013\u2014]/);
    expect(deployYml).not.toContain('version: 9');
    expect(deployYml).toContain('branches: [main, dev]');
    expect(deployYml).toContain('needs: verify');
    expect(deployYml).toContain('--env staging');
    expect(deployYml).toContain('https://app.uussrir.my.id');
    expect(deployYml).toContain('https://stg-app.uussrir.my.id');
    expect(deployYml).toContain("--exclude='_redirects'");
    expect(deployYml).toContain('CLOUDFLARE_API_TOKEN');
    expect(deployYml).toContain('CLOUDFLARE_ACCOUNT_ID');
    expect(deployYml).toContain('AUTH_SECRET');
    expect(deployYml).toContain('ENCRYPTION_MASTER_KEY');
  });
});
