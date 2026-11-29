import { randomBytes } from 'node:crypto';
import type { CacheAdapter } from './interfaces.js';

export class MemoryCacheAdapter implements CacheAdapter {
  private readonly store = new Map<string, { value: string; expiresAt: number }>();
  private readonly hashes = new Map<string, { fields: Map<string, number>; expiresAt: number | null }>();
  private readonly listeners = new Map<string, Set<(message: string) => void>>();

  private pruneExpired(now: number): void {
    if (this.store.size > 500) {
      for (const [k, item] of this.store.entries()) {
        if (now > item.expiresAt) {
          this.store.delete(k);
        }
      }
    }
    if (this.hashes.size > 500) {
      for (const [k, entry] of this.hashes.entries()) {
        if (entry.expiresAt !== null && now > entry.expiresAt) {
          this.hashes.delete(k);
        }
      }
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const item = this.store.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      this.store.delete(key);
      return null;
    }
    try {
      return JSON.parse(item.value) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const now = Date.now();
    this.pruneExpired(now);
    this.store.set(key, {
      value: JSON.stringify(value),
      expiresAt: now + ttlSeconds * 1000,
    });
  }

  async del(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      this.store.delete(k);
      this.hashes.delete(k);
    }
  }

  async rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number }> {
    const now = Date.now();
    this.pruneExpired(now);
    const entry = this.store.get(key);
    let count = 0;
    let expiresAt = now + windowSeconds * 1000;
    if (entry && now <= entry.expiresAt) {
      count = Number(entry.value) || 0;
      expiresAt = entry.expiresAt;
    }
    count += 1;
    this.store.set(key, { value: String(count), expiresAt });
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
    };
  }

  async acquireLock(key: string, ttlMs: number): Promise<string | null> {
    const now = Date.now();
    const existing = this.store.get(key);
    if (existing && now <= existing.expiresAt) return null;
    const token = randomBytes(12).toString('hex');
    this.store.set(key, { value: token, expiresAt: now + ttlMs });
    return token;
  }

  async releaseLock(key: string, token: string): Promise<void> {
    const existing = this.store.get(key);
    if (existing && existing.value === token) {
      this.store.delete(key);
    }
  }

  async hincrby(key: string, field: string, increment: number, ttlSeconds?: number): Promise<number> {
    const now = Date.now();
    this.pruneExpired(now);
    let entry = this.hashes.get(key);
    if (!entry || (entry.expiresAt !== null && now > entry.expiresAt)) {
      entry = {
        fields: new Map<string, number>(),
        expiresAt: ttlSeconds && ttlSeconds > 0 ? now + ttlSeconds * 1000 : null,
      };
      this.hashes.set(key, entry);
    } else if (ttlSeconds && ttlSeconds > 0) {
      entry.expiresAt = now + ttlSeconds * 1000;
    }
    const next = (entry.fields.get(field) ?? 0) + increment;
    entry.fields.set(field, next);
    return next;
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    const entry = this.hashes.get(key);
    if (!entry) return {};
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.hashes.delete(key);
      return {};
    }
    const out: Record<string, string> = {};
    entry.fields.forEach((v, k) => {
      out[k] = String(v);
    });
    return out;
  }

  async publish(channel: string, message: string): Promise<void> {
    this.listeners.get(channel)?.forEach((fn) => fn(message));
  }

  async subscribe(channel: string, onMessage: (message: string) => void): Promise<() => Promise<void>> {
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
    }
    set.add(onMessage);
    return async () => {
      set.delete(onMessage);
    };
  }
}
