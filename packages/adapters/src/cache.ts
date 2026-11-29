import { randomBytes } from 'node:crypto';
import { Redis } from 'ioredis';
import type { CacheAdapter } from './interfaces.js';
export { MemoryCacheAdapter } from './memory-cache.js';

export class IoRedisCacheAdapter implements CacheAdapter {
  private readonly client: Redis;

  constructor(redisUrl: string) {
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: true,
    });
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async del(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    if (list.length > 0) await this.client.del(...list);
  }

  async rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number }> {
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, windowSeconds);
    }
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
    };
  }

  async acquireLock(key: string, ttlMs: number): Promise<string | null> {
    const token = randomBytes(12).toString('hex');
    const result = await this.client.set(key, token, 'PX', ttlMs, 'NX');
    return result === 'OK' ? token : null;
  }

  async releaseLock(key: string, token: string): Promise<void> {
    const script = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
    await this.client.eval(script, 1, key, token);
  }

  async hincrby(key: string, field: string, increment: number, ttlSeconds?: number): Promise<number> {
    const next = await this.client.hincrby(key, field, increment);
    if (ttlSeconds && ttlSeconds > 0) {
      await this.client.expire(key, ttlSeconds);
    }
    return next;
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  async publish(channel: string, message: string): Promise<void> {
    await this.client.publish(channel, message);
  }

  async subscribe(channel: string, onMessage: (message: string) => void): Promise<() => Promise<void>> {
    const sub = this.client.duplicate();
    await sub.subscribe(channel);
    const handler = (ch: string, msg: string) => {
      if (ch === channel) onMessage(msg);
    };
    sub.on('message', handler);
    return async () => {
      sub.off('message', handler);
      await sub.unsubscribe(channel);
      sub.disconnect();
    };
  }
}
