import { createHmac, timingSafeEqual } from 'node:crypto';
import type { JobEnvelope, JobQueueAdapter } from './interfaces.js';

export class QStashJobQueueAdapter implements JobQueueAdapter {
  constructor(
    private readonly config: {
      qstashUrl: string;
      token: string;
      callbackUrl: string;
      currentSigningKey: string;
      nextSigningKey?: string;
    }
  ) {}

  async enqueue(job: JobEnvelope): Promise<void> {
    const endpoint = `${this.config.qstashUrl.replace(/\/$/, '')}/v2/publish/${encodeURIComponent(this.config.callbackUrl)}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.config.token}`,
      'Content-Type': 'application/json',
      'Upstash-Retries': '5',
    };
    if (job.delaySeconds && job.delaySeconds > 0) {
      headers['Upstash-Delay'] = `${job.delaySeconds}s`;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers,
      body: JSON.stringify(job),
    });
    if (!res.ok) {
      throw new Error(`QStash publish failed (${res.status})`);
    }
  }

  async verifyIncomingWebhook(headers: Headers, rawBody: string): Promise<boolean> {
    const sig = headers.get('upstash-signature') ?? headers.get('x-job-signature');
    if (!sig) return false;
    const keys = [this.config.currentSigningKey, this.config.nextSigningKey].filter(
      (k): k is string => Boolean(k && k.length > 0)
    );
    for (const key of keys) {
      const expected = createHmac('sha256', key).update(rawBody).digest('hex');
      if (sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
        return true;
      }
    }
    return false;
  }
}

export class MemoryJobQueueAdapter implements JobQueueAdapter {
  public readonly enqueued: JobEnvelope[] = [];

  constructor(private readonly localSigningSecret: string) {}

  async enqueue(job: JobEnvelope): Promise<void> {
    this.enqueued.push(job);
  }

  async verifyIncomingWebhook(headers: Headers, rawBody: string): Promise<boolean> {
    const sig = headers.get('x-job-signature');
    if (!sig) return false;
    const expected = createHmac('sha256', this.localSigningSecret).update(rawBody).digest('hex');
    if (sig.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  }

  signForLocalTest(rawBody: string): string {
    return createHmac('sha256', this.localSigningSecret).update(rawBody).digest('hex');
  }
}
