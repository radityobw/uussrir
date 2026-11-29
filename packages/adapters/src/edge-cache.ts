import type { EdgeCacheAdapter } from './interfaces.js';

export class CloudflareEdgeCacheAdapter implements EdgeCacheAdapter {
  constructor(private readonly zoneId: string, private readonly apiToken: string) {}

  async purgeUrls(urls: string[]): Promise<void> {
    if (urls.length === 0) return;
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${this.zoneId}/purge_cache`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: urls }),
    });
    if (!res.ok) {
      throw new Error(`Cloudflare cache purge failed (${res.status})`);
    }
  }
}

export class NoopEdgeCacheAdapter implements EdgeCacheAdapter {
  readonly purgedUrls: string[] = [];

  async purgeUrls(urls: string[]): Promise<void> {
    this.purgedUrls.push(...urls);
  }
}
