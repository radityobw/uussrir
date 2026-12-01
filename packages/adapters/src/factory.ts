import type { AppEnv } from '@uussrir/validators';
import { IoRedisCacheAdapter, MemoryCacheAdapter } from './cache.js';
import {
  AltchaCaptchaAdapter,
  createAltchaChallenge,
  DisabledCaptchaAdapter,
  solveAltchaChallengeForTests,
  TurnstileCaptchaAdapter,
  type AltchaChallengePayload,
} from './captcha.js';
import { CloudflareEdgeCacheAdapter, NoopEdgeCacheAdapter } from './edge-cache.js';
import { BrevoEmailAdapter, MemoryEmailAdapter, ResendEmailAdapter, SmtpEmailAdapter } from './email.js';
import { LocalHashEmbeddingAdapter, OpenAICompatibleEmbeddingAdapter } from './embeddings.js';
import { SafeRuleBasedAIGateway } from './ai-gateway.js';
import {
  ByokHttpOCRAdapter,
  ByokHttpSTTAdapter,
  LocalDeterministicOCRAdapter,
  LocalDeterministicSTTAdapter,
} from './multimodal.js';
import type {
  AIGateway,
  CacheAdapter,
  CaptchaAdapter,
  EdgeCacheAdapter,
  EmailAdapter,
  EmbeddingAdapter,
  JobQueueAdapter,
  OCRAdapter,
  S3StorageAdapter,
  STTAdapter,
} from './interfaces.js';
import { MemoryJobQueueAdapter, QStashJobQueueAdapter } from './queue.js';
import { signIsolatedFileDownloadUrl, verifyIsolatedFileDownloadSignature } from './sigv4-storage.js';
import { AwsS3StorageAdapter, MemoryS3StorageAdapter } from './storage.js';

export type { AltchaChallengePayload };
export {
  ByokHttpOCRAdapter,
  ByokHttpSTTAdapter,
  createAltchaChallenge,
  signIsolatedFileDownloadUrl,
  solveAltchaChallengeForTests,
  verifyIsolatedFileDownloadSignature,
};

export interface AdapterRegistry {
  cache: CacheAdapter;
  queue: JobQueueAdapter;
  storage: S3StorageAdapter;
  captcha: CaptchaAdapter;
  edgeCache: EdgeCacheAdapter;
  email: EmailAdapter;
  embeddings?: EmbeddingAdapter;
  aiGateway?: AIGateway;
  ocr?: OCRAdapter;
  stt?: STTAdapter;
}

export function createAdapters(env: AppEnv): AdapterRegistry {
  const cache: CacheAdapter =
    env.CACHE_DRIVER === 'ioredis' ? new IoRedisCacheAdapter(env.REDIS_URL) : new MemoryCacheAdapter();

  const queue: JobQueueAdapter =
    env.QUEUE_DRIVER === 'qstash'
      ? new QStashJobQueueAdapter({
          qstashUrl: env.QSTASH_URL || 'https://qstash.upstash.io',
          token: env.QSTASH_TOKEN,
          callbackUrl: `${env.APP_BASE_URL}/internal/jobs/execute`,
          currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
          nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
        })
      : new MemoryJobQueueAdapter(env.AUTH_SECRET);

  const storage: S3StorageAdapter =
    env.STORAGE_DRIVER === 's3'
      ? new AwsS3StorageAdapter({
          endpoint: env.S3_ENDPOINT,
          region: env.S3_REGION,
          bucket: env.S3_BUCKET,
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          forcePathStyle: env.S3_FORCE_PATH_STYLE,
        })
      : new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL, env.AUTH_SECRET);

  const expectedHostnames = (env.CAPTCHA_EXPECTED_HOSTNAMES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const captcha: CaptchaAdapter =
    env.CAPTCHA_DRIVER === 'turnstile'
      ? new TurnstileCaptchaAdapter(
          env.CAPTCHA_SECRET_KEY,
          expectedHostnames.length > 0 ? { expectedHostnames } : undefined
        )
      : env.CAPTCHA_DRIVER === 'altcha'
        ? new AltchaCaptchaAdapter(env.AUTH_SECRET)
        : new DisabledCaptchaAdapter();

  const edgeCache: EdgeCacheAdapter =
    env.EDGE_CACHE_DRIVER === 'cloudflare'
      ? new CloudflareEdgeCacheAdapter(env.CF_ZONE_ID, env.CF_API_TOKEN)
      : new NoopEdgeCacheAdapter();

  const email: EmailAdapter =
    env.EMAIL_DRIVER === 'resend'
      ? new ResendEmailAdapter(env.EMAIL_API_KEY, env.EMAIL_FROM)
      : env.EMAIL_DRIVER === 'brevo'
        ? new BrevoEmailAdapter(env.EMAIL_API_KEY, env.EMAIL_FROM)
        : env.EMAIL_DRIVER === 'smtp'
          ? new SmtpEmailAdapter(env.SMTP_URL, env.EMAIL_FROM)
          : new MemoryEmailAdapter();

  const embeddings: EmbeddingAdapter =
    env.EMBEDDING_DRIVER === 'openai_compat' && env.EMBEDDING_API_URL
      ? new OpenAICompatibleEmbeddingAdapter({
          apiUrl: env.EMBEDDING_API_URL,
          apiKey: env.EMBEDDING_API_KEY,
          model: env.EMBEDDING_MODEL || 'text-embedding-3-small',
          dimensions: env.EMBEDDING_DIMS,
        })
      : new LocalHashEmbeddingAdapter(env.EMBEDDING_DIMS);

  const aiGateway: AIGateway = new SafeRuleBasedAIGateway();
  const ocr: OCRAdapter = new LocalDeterministicOCRAdapter();
  const stt: STTAdapter = new LocalDeterministicSTTAdapter();

  return { cache, queue, storage, captcha, edgeCache, email, embeddings, aiGateway, ocr, stt };
}
