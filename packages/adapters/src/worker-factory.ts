import type { AppEnv } from '@uussrir/validators';
import { SafeRuleBasedAIGateway } from './ai-gateway.js';
import {
  ByokHttpAIGateway,
  callByokCopilotText,
  clearCachedGeminiModels,
  discoverGeminiGenerateModels,
  testByokProviderConnection,
} from './byok-ai-gateway.js';
import {
  AltchaCaptchaAdapter,
  createAltchaChallenge,
  DisabledCaptchaAdapter,
  solveAltchaChallengeForTests,
  TurnstileCaptchaAdapter,
  type AltchaChallengePayload,
} from './captcha.js';
import { CloudflareEdgeCacheAdapter, NoopEdgeCacheAdapter } from './edge-cache.js';
import { LocalHashEmbeddingAdapter, OpenAICompatibleEmbeddingAdapter } from './embeddings.js';
import type { AdapterRegistry } from './factory.js';
import { BrevoEmailAdapter, MemoryEmailAdapter, ResendEmailAdapter } from './http-email.js';
import { MemoryCacheAdapter } from './memory-cache.js';
import { MemoryS3StorageAdapter } from './memory-storage.js';
import {
  ByokHttpOCRAdapter,
  ByokHttpSTTAdapter,
  LocalDeterministicOCRAdapter,
  LocalDeterministicSTTAdapter,
} from './multimodal.js';
import { MemoryJobQueueAdapter, QStashJobQueueAdapter } from './queue.js';
import {
  SigV4S3StorageAdapter,
  signIsolatedFileDownloadUrl,
  verifyIsolatedFileDownloadSignature,
} from './sigv4-storage.js';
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

export type { AltchaChallengePayload };
export type {
  ByokCopilotMessage,
  ByokMediaPart,
  ByokProviderName,
  ByokProviderRuntimeConfig,
} from './byok-ai-gateway.js';
export type { SigV4S3StorageConfig } from './sigv4-storage.js';
export type {
  AIGateway,
  AdapterRegistry,
  CacheAdapter,
  CaptchaAdapter,
  ClassAEvaluationOutput,
  CopilotStreamEvent,
  EdgeCacheAdapter,
  EmailAdapter,
  EmbeddingAdapter,
  EssayCriterionInput,
  JobEnvelope,
  JobQueueAdapter,
  OCRAdapter,
  S3StorageAdapter,
  STTAdapter,
} from './factory-types.js';

export {
  AltchaCaptchaAdapter,
  ByokHttpAIGateway,
  BrevoEmailAdapter,
  ByokHttpOCRAdapter,
  ByokHttpSTTAdapter,
  callByokCopilotText,
  clearCachedGeminiModels,
  CloudflareEdgeCacheAdapter,
  createAltchaChallenge,
  DisabledCaptchaAdapter,
  discoverGeminiGenerateModels,
  LocalDeterministicOCRAdapter,
  LocalDeterministicSTTAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  OpenAICompatibleEmbeddingAdapter,
  QStashJobQueueAdapter,
  ResendEmailAdapter,
  SafeRuleBasedAIGateway,
  SigV4S3StorageAdapter,
  signIsolatedFileDownloadUrl,
  solveAltchaChallengeForTests,
  testByokProviderConnection,
  TurnstileCaptchaAdapter,
  verifyIsolatedFileDownloadSignature,
};

/**
 * Worker-safe adapter factory that avoids Node-only socket libraries (ioredis, nodemailer)
 * and heavy AWS S3 client bundles in Web-standard Worker runtimes.
 */
export function createWorkerAdapters(env: AppEnv): AdapterRegistry {
  if (env.CACHE_DRIVER === 'ioredis') {
    throw new Error('Worker runtime requires CACHE_DRIVER=memory instead of ioredis.');
  }
  if (env.EMAIL_DRIVER === 'smtp') {
    throw new Error('Worker runtime requires EMAIL_DRIVER=resend, brevo, or memory instead of smtp.');
  }

  const cache: CacheAdapter = new MemoryCacheAdapter();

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
      ? new SigV4S3StorageAdapter({
          endpoint: env.S3_ENDPOINT,
          region: env.S3_REGION,
          bucket: env.S3_BUCKET,
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          forcePathStyle: env.S3_FORCE_PATH_STYLE,
          publicDownloadBaseUrl: env.ASSET_PUBLIC_BASE_URL,
          downloadSigningSecret: env.FILES_SIGNING_SECRET,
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
