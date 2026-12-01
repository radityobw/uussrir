import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import portfolioWorker from '../../portfolio/src/worker.js';
import apiWorker, { resetWorkerCacheForTests, type WorkerEnv } from '../src/worker.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');

describe('Phase 73: Edge Security Headers, Immutable Asset Caching & Built-In Security Audit', () => {
  afterEach(() => {
    resetWorkerCacheForTests();
  });

  it('sets HSTS, nosniff, and optimal Cache-Control headers on both portfolio and app workers', async () => {
    const portEnv = {
      APP_BASE_URL: 'https://app.uussrir.my.id',
      ASSETS: {
        async fetch(input: RequestInfo | URL) {
          const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
          if (url.pathname.startsWith('/assets/')) {
            return new Response('console.log(1);', {
              status: 200,
              headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
            });
          }
          return new Response('<html><body>Portfolio</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        },
      },
    };

    const htmlRes = await portfolioWorker.fetch(new Request('https://uussrir.my.id/'), portEnv);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(htmlRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(htmlRes.headers.get('cache-control')).toContain('stale-while-revalidate');

    const jsRes = await portfolioWorker.fetch(new Request('https://uussrir.my.id/assets/main.js'), portEnv);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('cache-control')).toContain('immutable');
    expect(jsRes.headers.get('x-content-type-options')).toBe('nosniff');

    const appEnv: WorkerEnv = {
      NODE_ENV: 'production',
      STORE_DRIVER: 'memory',
      AUTH_SECRET: createHash('sha256').update('phase73-auth').digest('hex'),
      ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase73-master').digest('hex'),
      ASSETS: {
        async fetch() {
          return new Response('/* css */', {
            status: 200,
            headers: { 'Content-Type': 'text/css; charset=utf-8' },
          });
        },
      },
    };
    const appCssRes = await apiWorker.fetch(new Request('https://app.uussrir.my.id/assets/index.css'), appEnv);
    expect(appCssRes.status).toBe(200);
    expect(appCssRes.headers.get('cache-control')).toContain('immutable');
    expect(appCssRes.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('verifies built-in security scan script and SEO/PWA metadata hygiene', () => {
    const scanSrc = fs.readFileSync(
      path.join(ROOT_DIR, '.agents', 'skills', 'uussrir-phase-gate-qa', 'scripts', 'run_security_scan.ps1'),
      'utf8'
    );
    expect(scanSrc).toContain("default-src 'none'; sandbox");
    expect(scanSrc).toContain('PRIVATE KEY');

    const portHtml = fs.readFileSync(path.join(ROOT_DIR, 'apps', 'portfolio', 'index.html'), 'utf8');
    expect(portHtml).toContain('<link rel="canonical" href="https://uussrir.my.id/" />');
    expect(portHtml).not.toMatch(/1975|NIP/i);
  });
});
