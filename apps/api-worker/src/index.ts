import { pathToFileURL } from 'node:url';
import { serve } from '@hono/node-server';
import { createAdapters } from '@uussrir/adapters';
import { parseEnv } from '@uussrir/validators';
import { createApp } from './app.js';
import { createPersistentDemoStore } from './store/local-demo-persist.js';
import { createPostgresWorkspaceStore } from './store/postgres-store.js';
import { createSeededDemoStore } from './store/seed-demo.js';

export async function bootstrapApiServer() {
  const env = parseEnv(process.env);
  const adapters = createAdapters(env);
  const demoStateFile = process.env.DEMO_STATE_FILE?.trim();
  let flushDemoState: (() => void) | null = null;
  let store;
  if (env.STORE_DRIVER === 'memory') {
    if (demoStateFile) {
      const persistent = await createPersistentDemoStore(adapters.embeddings, demoStateFile);
      store = persistent.store;
      flushDemoState = persistent.flushNow;
    } else {
      store = await createSeededDemoStore(adapters.embeddings);
    }
  } else {
    store = createPostgresWorkspaceStore(env.DATABASE_URL);
  }

  const app = createApp({ env, adapters, store });

  const server = serve({
    fetch: app.fetch,
    port: env.PORT,
  });

  console.log(
    JSON.stringify({
      level: 'info',
      msg: `api-worker listening on :${env.PORT}`,
      storeDriver: env.STORE_DRIVER,
    })
  );

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(JSON.stringify({ level: 'info', msg: 'api-worker shutting down gracefully', signal }));
    if (flushDemoState) {
      try {
        flushDemoState();
      } catch (err) {
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'failed to flush demo state during shutdown',
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    }
    const forceTimer = setTimeout(() => process.exit(0), 5000);
    forceTimer.unref();
    server.close(async () => {
      try {
        await store.close?.();
      } catch (err) {
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'failed to close database pool cleanly',
            error: err instanceof Error ? err.message : String(err),
          })
        );
      } finally {
        clearTimeout(forceTimer);
        process.exit(0);
      }
    });
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  return server;
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  bootstrapApiServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
