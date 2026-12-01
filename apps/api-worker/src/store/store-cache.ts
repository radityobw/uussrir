import { randomBytes } from 'node:crypto';
import type { CacheAdapter } from '@uussrir/adapters/worker';
import type { WorkspaceStore } from './types.js';

interface CacheEntry<T = unknown> {
  valueJson: T;
  expiresAtMs: number | null;
}

function cacheKey(key: string): string {
  return `__cache__:${key}`;
}

function isExpired(entry: CacheEntry<unknown>, nowMs: number): boolean {
  return entry.expiresAtMs !== null && nowMs > entry.expiresAtMs;
}

export function createStoreBackedCacheAdapter(store: WorkspaceStore, fallback: CacheAdapter): CacheAdapter {
  let cachedWorkspaceId: string | null = null;

  async function resolveWorkspaceId(): Promise<string | null> {
    if (cachedWorkspaceId) return cachedWorkspaceId;
    const ids = await store.listWorkspaceIds();
    const first = ids[0];
    if (!first) return null;
    cachedWorkspaceId = first;
    return cachedWorkspaceId;
  }

  return {
    async get<T>(key: string): Promise<T | null> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.get<T>(key);
        const entry = await store.getSystemSetting<CacheEntry<T>>(wsId, cacheKey(key));
        if (!entry || typeof entry !== 'object') return null;
        if (isExpired(entry, Date.now())) {
          await store.upsertSystemSetting(wsId, cacheKey(key), { valueJson: null, expiresAtMs: 0 });
          return null;
        }
        return entry.valueJson ?? null;
      } catch (err) {
        void err;
        return fallback.get<T>(key);
      }
    },

    async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.set(key, value, ttlSeconds);
        const expiresAtMs = Date.now() + ttlSeconds * 1000;
        await store.upsertSystemSetting(wsId, cacheKey(key), {
          valueJson: value,
          expiresAtMs,
        });
      } catch (err) {
        void err;
        await fallback.set(key, value, ttlSeconds);
      }
    },

    async del(keys: string | string[]): Promise<void> {
      const list = Array.isArray(keys) ? keys : [keys];
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.del(keys);
        for (const k of list) {
          await store.upsertSystemSetting(wsId, cacheKey(k), { valueJson: null, expiresAtMs: 0 });
        }
      } catch (err) {
        void err;
        await fallback.del(keys);
      }
    },

    async rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number }> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.rateLimit(key, limit, windowSeconds);
        const now = Date.now();
        const entry = await store.getSystemSetting<CacheEntry<number>>(wsId, cacheKey(key));
        let count = 0;
        let expiresAtMs = now + windowSeconds * 1000;
        if (entry && !isExpired(entry, now) && typeof entry.valueJson === 'number') {
          count = entry.valueJson;
          if (entry.expiresAtMs !== null) {
            expiresAtMs = entry.expiresAtMs;
          }
        }
        count += 1;
        await store.upsertSystemSetting(wsId, cacheKey(key), {
          valueJson: count,
          expiresAtMs,
        });
        return {
          allowed: count <= limit,
          remaining: Math.max(0, limit - count),
        };
      } catch (err) {
        void err;
        return fallback.rateLimit(key, limit, windowSeconds);
      }
    },

    async acquireLock(key: string, ttlMs: number): Promise<string | null> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.acquireLock(key, ttlMs);
        const now = Date.now();
        const existing = await store.getSystemSetting<CacheEntry<string>>(wsId, cacheKey(key));
        if (existing && !isExpired(existing, now) && typeof existing.valueJson === 'string' && existing.valueJson.length > 0) {
          return null;
        }
        const token = randomBytes(12).toString('hex');
        await store.upsertSystemSetting(wsId, cacheKey(key), {
          valueJson: token,
          expiresAtMs: now + ttlMs,
        });
        return token;
      } catch (err) {
        void err;
        return fallback.acquireLock(key, ttlMs);
      }
    },

    async releaseLock(key: string, token: string): Promise<void> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.releaseLock(key, token);
        const existing = await store.getSystemSetting<CacheEntry<string>>(wsId, cacheKey(key));
        if (existing && existing.valueJson === token) {
          await store.upsertSystemSetting(wsId, cacheKey(key), { valueJson: null, expiresAtMs: 0 });
        }
      } catch (err) {
        void err;
        await fallback.releaseLock(key, token);
      }
    },

    async hincrby(key: string, field: string, increment: number, ttlSeconds?: number): Promise<number> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.hincrby(key, field, increment, ttlSeconds);
        const now = Date.now();
        const existing = await store.getSystemSetting<CacheEntry<Record<string, number>>>(wsId, cacheKey(key));
        let fields: Record<string, number> = {};
        let expiresAtMs: number | null = ttlSeconds && ttlSeconds > 0 ? now + ttlSeconds * 1000 : null;
        if (
          existing &&
          !isExpired(existing, now) &&
          existing.valueJson &&
          typeof existing.valueJson === 'object' &&
          !Array.isArray(existing.valueJson)
        ) {
          fields = { ...existing.valueJson };
          if (!ttlSeconds || ttlSeconds <= 0) {
            expiresAtMs = existing.expiresAtMs;
          }
        }
        const next = (Number(fields[field]) || 0) + increment;
        fields[field] = next;
        await store.upsertSystemSetting(wsId, cacheKey(key), {
          valueJson: fields,
          expiresAtMs,
        });
        return next;
      } catch (err) {
        void err;
        return fallback.hincrby(key, field, increment, ttlSeconds);
      }
    },

    async hgetall(key: string): Promise<Record<string, string>> {
      try {
        const wsId = await resolveWorkspaceId();
        if (!wsId) return fallback.hgetall(key);
        const now = Date.now();
        const existing = await store.getSystemSetting<CacheEntry<Record<string, unknown>>>(wsId, cacheKey(key));
        if (
          !existing ||
          isExpired(existing, now) ||
          !existing.valueJson ||
          typeof existing.valueJson !== 'object' ||
          Array.isArray(existing.valueJson)
        ) {
          return {};
        }
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(existing.valueJson)) {
          out[k] = String(v);
        }
        return out;
      } catch (err) {
        void err;
        return fallback.hgetall(key);
      }
    },

    publish(channel: string, message: string): Promise<void> {
      return fallback.publish(channel, message);
    },

    subscribe(channel: string, onMessage: (message: string) => void): Promise<() => Promise<void>> {
      return fallback.subscribe(channel, onMessage);
    },
  };
}
