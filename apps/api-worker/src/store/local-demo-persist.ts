import fs from 'node:fs';
import path from 'node:path';
import type { EmbeddingAdapter } from '@uussrir/adapters';
import { createInMemoryWorkspaceStore, type PersistableMemoryStore } from './memory-store.js';
import { createSeededDemoStore } from './seed-demo.js';

const MUTATING_METHOD_PREFIXES = [
  'create',
  'update',
  'delete',
  'softDelete',
  'restore',
  'purge',
  'revoke',
  'mark',
  'record',
  'append',
  'save',
  'publish',
  'submit',
  'confirm',
  'resolve',
  'set',
  'replace',
  'upsert',
  'grant',
  'move',
  'duplicate',
  'finalize',
  'consume',
  'increment',
  'activate',
  'enroll',
  'promote',
];

function serializeSnapshotWithDates(data: unknown): string {
  const seenWalk = (val: unknown): unknown => {
    if (val instanceof Date) {
      return { __isoDate: val.toISOString() };
    }
    if (Array.isArray(val)) {
      return val.map(seenWalk);
    }
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined) {
          out[k] = seenWalk(v);
        }
      }
      return out;
    }
    return val;
  };
  return JSON.stringify(seenWalk(data), null, 2);
}

function parseSnapshotWithDates(rawJson: string): Record<string, unknown> {
  return JSON.parse(rawJson, (_key, value: unknown) => {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === 1 &&
      typeof (value as { __isoDate?: unknown }).__isoDate === 'string'
    ) {
      return new Date((value as { __isoDate: string }).__isoDate);
    }
    return value;
  }) as Record<string, unknown>;
}

function isMutatingMethod(prop: string): boolean {
  return MUTATING_METHOD_PREFIXES.some((prefix) => prop.startsWith(prefix));
}

export async function createPersistentDemoStore(
  embeddings: EmbeddingAdapter | undefined,
  stateFilePath: string
): Promise<{
  store: PersistableMemoryStore;
  flushNow: () => void;
}> {
  const resolvedPath = path.resolve(stateFilePath);
  const baseStore = createInMemoryWorkspaceStore();
  let hydrated = false;

  if (fs.existsSync(resolvedPath)) {
    try {
      const rawText = fs.readFileSync(resolvedPath, 'utf8');
      const parsed = parseSnapshotWithDates(rawText);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.users)) {
        baseStore.hydrateSnapshot(parsed);
        hydrated = true;
      }
    } catch (err) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          msg: 'Failed to parse local demo snapshot; reseeding fresh demo store.',
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }

  let activeStore: PersistableMemoryStore = baseStore;
  if (!hydrated) {
    activeStore = (await createSeededDemoStore(embeddings)) as PersistableMemoryStore;
  }

  let flushTimer: NodeJS.Timeout | null = null;

  const flushNow = () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    const dir = path.dirname(resolvedPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
    const payload = serializeSnapshotWithDates(activeStore.exportSnapshot());
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, resolvedPath);
  };

  const scheduleFlush = () => {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      flushTimer = null;
      try {
        flushNow();
      } catch (err) {
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'Failed to persist local demo state file',
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    }, 600);
    if (typeof flushTimer.unref === 'function') {
      flushTimer.unref();
    }
  };

  if (!hydrated) {
    flushNow();
  }

  const proxiedStore = new Proxy(activeStore, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop === 'string' && typeof value === 'function' && isMutatingMethod(prop)) {
        return (...args: unknown[]) => {
          const result = (value as (...a: unknown[]) => unknown).apply(target, args);
          if (result && typeof (result as Promise<unknown>).then === 'function') {
            return (result as Promise<unknown>).then((resolved) => {
              scheduleFlush();
              return resolved;
            });
          }
          scheduleFlush();
          return result;
        };
      }
      return value;
    },
  });

  return { store: proxiedStore, flushNow };
}
