import { createWorkerAdapters } from '@uussrir/adapters/worker';
import { parseEnv } from '@uussrir/validators';
import { createApp } from './app.js';
import { createSeededDemoStore } from './store/seed-demo.js';
import { createStoreBackedCacheAdapter } from './store/store-cache.js';
import type { WorkspaceStore } from './store/types.js';
import { runScheduledMaintenanceSweep } from './workers/maintenance.js';

export interface StaticAssetsFetcher {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkerExecutionContext {
  waitUntil?(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface WorkerScheduledController {
  cron: string;
  scheduledTime: number;
}

export interface HyperdriveBindingLike {
  connectionString: string;
}

export interface WorkerEnv {
  ASSETS?: StaticAssetsFetcher;
  HYPERDRIVE?: HyperdriveBindingLike;
  [key: string]: unknown;
}

function normalizeUrlVar(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'auto') {
    return fallback;
  }
  return trimmed.replace(/\/$/, '');
}

export function extractStringEnv(rawEnv: WorkerEnv, requestOrigin: string): Record<string, string | undefined> {
  const stringEnv: Record<string, string | undefined> = {};
  for (const [key, val] of Object.entries(rawEnv)) {
    if (typeof val === 'string') {
      stringEnv[key] = val;
    }
  }

  const appBaseUrl = normalizeUrlVar(rawEnv.APP_BASE_URL, requestOrigin);
  const publicPortfolioUrl = normalizeUrlVar(rawEnv.PUBLIC_PORTFOLIO_URL, appBaseUrl);
  const assetPublicBaseUrl = normalizeUrlVar(rawEnv.ASSET_PUBLIC_BASE_URL, `${appBaseUrl}/api/v1/local-storage`);

  stringEnv.NODE_ENV = typeof rawEnv.NODE_ENV === 'string' && rawEnv.NODE_ENV ? rawEnv.NODE_ENV : 'production';
  stringEnv.STORE_DRIVER =
    typeof rawEnv.STORE_DRIVER === 'string' && rawEnv.STORE_DRIVER ? rawEnv.STORE_DRIVER : 'memory';
  stringEnv.APP_BASE_URL = appBaseUrl;
  stringEnv.PUBLIC_PORTFOLIO_URL = publicPortfolioUrl;
  stringEnv.ASSET_PUBLIC_BASE_URL = assetPublicBaseUrl;
  const hyperdriveUrl =
    typeof rawEnv.HYPERDRIVE?.connectionString === 'string' && rawEnv.HYPERDRIVE.connectionString.trim()
      ? rawEnv.HYPERDRIVE.connectionString.trim()
      : '';
  const explicitDbUrl =
    typeof rawEnv.DATABASE_URL === 'string' && rawEnv.DATABASE_URL.trim()
      ? rawEnv.DATABASE_URL.trim()
      : '';
  stringEnv.DATABASE_URL = hyperdriveUrl || explicitDbUrl || 'memory://cloudflare-worker';

  const scryptRaw =
    typeof rawEnv.PASSWORD_SCRYPT_N === 'string' && rawEnv.PASSWORD_SCRYPT_N.trim()
      ? rawEnv.PASSWORD_SCRYPT_N.trim()
      : stringEnv.STORE_DRIVER === 'memory'
        ? '1024'
        : undefined;
  if (scryptRaw) {
    stringEnv.PASSWORD_SCRYPT_N = scryptRaw;
    if (typeof process !== 'undefined' && process.env) {
      process.env.PASSWORD_SCRYPT_N = scryptRaw;
    }
  }

  return stringEnv;
}

let cachedMemoryRuntime: Promise<{
  app: ReturnType<typeof createApp>;
  adapters: ReturnType<typeof createWorkerAdapters>;
  store: WorkspaceStore;
  signature: string;
}> | null = null;
let cachedSignature = '';

export function resetWorkerCacheForTests(): void {
  cachedMemoryRuntime = null;
  cachedSignature = '';
}

async function getMemoryRuntime(rawEnv: WorkerEnv, requestOrigin: string) {
  const stringEnv = extractStringEnv(rawEnv, requestOrigin);
  const env = parseEnv(stringEnv);
  const signature = `${env.APP_BASE_URL}|${env.PUBLIC_PORTFOLIO_URL}|${env.ASSET_PUBLIC_BASE_URL}|${env.STORE_DRIVER}|${env.CACHE_DRIVER}|${env.CAPTCHA_DRIVER}|${env.AUTH_SECRET}`;

  if (!cachedMemoryRuntime || cachedSignature !== signature) {
    cachedSignature = signature;
    cachedMemoryRuntime = (async () => {
      const adapters = createWorkerAdapters(env);
      const parsedCost = Number(stringEnv.PASSWORD_SCRYPT_N);
      const scryptCost = Number.isInteger(parsedCost) && parsedCost >= 1024 ? parsedCost : 1024;
      const store = await createSeededDemoStore(adapters.embeddings, {
        ownerPassword: stringEnv.DEMO_OWNER_PASSWORD,
        studentPassword: stringEnv.DEMO_STUDENT_PASSWORD,
        scryptCost,
      });
      return {
        signature,
        adapters,
        store,
        app: createApp({ env, adapters, store }),
      };
    })();
  }

  return cachedMemoryRuntime;
}

function isWorkerApiPath(pathname: string): boolean {
  return pathname === '/healthz' || pathname.startsWith('/api/') || pathname.startsWith('/internal/');
}

export function createWorkerFetchHandler() {
  return {
    async fetch(request: Request, rawEnv: WorkerEnv = {}, ctx?: WorkerExecutionContext): Promise<Response> {
      const url = new URL(request.url);
      if (!isWorkerApiPath(url.pathname) && rawEnv.ASSETS?.fetch) {
        const assetRes = await rawEnv.ASSETS.fetch(request);
        const contentType = (assetRes.headers.get('content-type') || '').toLowerCase();
        if (url.pathname.startsWith('/assets/') && contentType.includes('text/html')) {
          return new Response('Not Found', {
            status: 404,
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          });
        }
        if (!url.pathname.startsWith('/assets/') && contentType.includes('text/html')) {
          const headers = new Headers(assetRes.headers);
          headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
          headers.set('X-Content-Type-Options', 'nosniff');
          return new Response(assetRes.body, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers,
          });
        }
        if (url.pathname.startsWith('/assets/') && assetRes.status === 200) {
          const headers = new Headers(assetRes.headers);
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          headers.set('X-Content-Type-Options', 'nosniff');
          return new Response(assetRes.body, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers,
          });
        }
        return assetRes;
      }

      const stringEnv = extractStringEnv(rawEnv, url.origin);
      const env = parseEnv(stringEnv);

      if (env.STORE_DRIVER === 'postgres') {
        if (!env.DATABASE_URL || env.DATABASE_URL.startsWith('memory://')) {
          return new Response(
            JSON.stringify({
              type: 'about:blank',
              title: 'Konfigurasi Basis Data Belum Lengkap',
              status: 503,
              detail: 'STORE_DRIVER=postgres aktif tetapi DATABASE_URL atau binding HYPERDRIVE belum terpasang.',
              code: 'DATABASE_NOT_CONFIGURED',
            }),
            {
              status: 503,
              headers: {
                'Content-Type': 'application/problem+json; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
              },
            }
          );
        }
        const adapters = createWorkerAdapters(env);
        const { createPostgresWorkspaceStore } = await import('./store/postgres-store.js');
        const store = createPostgresWorkspaceStore(env.DATABASE_URL, { workerMode: true });
        if (env.CACHE_DRIVER === 'postgres') {
          adapters.cache = createStoreBackedCacheAdapter(store, adapters.cache);
        }
        try {
          const app = createApp({ env, adapters, store });
          return await app.fetch(request);
        } finally {
          const closePromise = store.close?.();
          if (closePromise) {
            if (ctx?.waitUntil) {
              ctx.waitUntil(closePromise);
            } else {
              await closePromise;
            }
          }
        }
      }

      const runtime = await getMemoryRuntime(rawEnv, url.origin);
      return runtime.app.fetch(request);
    },

    async scheduled(
      controller: WorkerScheduledController,
      rawEnv: WorkerEnv = {},
      ctx?: WorkerExecutionContext
    ): Promise<void> {
      const stringEnv = extractStringEnv(rawEnv, 'https://app.uussrir.my.id');
      const env = parseEnv(stringEnv);

      if (env.STORE_DRIVER === 'postgres' && env.DATABASE_URL && !env.DATABASE_URL.startsWith('memory://')) {
        const adapters = createWorkerAdapters(env);
        const { createPostgresWorkspaceStore } = await import('./store/postgres-store.js');
        const store = createPostgresWorkspaceStore(env.DATABASE_URL, { workerMode: true });
        if (env.CACHE_DRIVER === 'postgres') {
          adapters.cache = createStoreBackedCacheAdapter(store, adapters.cache);
        }
        try {
          await runScheduledMaintenanceSweep({
            store,
            adapters,
            cron: controller.cron,
            triggerSource: 'cron',
            actorId: null,
          });
        } finally {
          const closePromise = store.close?.();
          if (closePromise) {
            if (ctx?.waitUntil) {
              ctx.waitUntil(closePromise);
            } else {
              await closePromise;
            }
          }
        }
        return;
      }

      const runtime = await getMemoryRuntime(rawEnv, env.APP_BASE_URL);
      await runScheduledMaintenanceSweep({
        store: runtime.store,
        adapters: runtime.adapters,
        cron: controller.cron,
        triggerSource: 'cron',
        actorId: null,
      });
    },
  };
}

export default createWorkerFetchHandler();
