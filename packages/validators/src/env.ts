import { z } from 'zod';

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_BASE_URL: z.string().url().default('http://localhost:5174'),
  PUBLIC_PORTFOLIO_URL: z.string().url().default('http://localhost:4321'),
  ASSET_PUBLIC_BASE_URL: z.string().url().default('http://localhost:9000/uussrir-files'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  AUTH_SECRET: z.string().min(32),
  ENCRYPTION_MASTER_KEY: z.string().min(32),

  DATABASE_URL: z.string().min(1).default('memory://local'),
  STORE_DRIVER: z.enum(['postgres', 'memory']).default('postgres'),

  CACHE_DRIVER: z.enum(['ioredis', 'postgres', 'memory']).default('memory'),
  REDIS_URL: z.string().optional().default('redis://localhost:6379'),

  QUEUE_DRIVER: z.enum(['qstash', 'bullmq', 'pg-boss', 'memory']).default('memory'),
  QSTASH_URL: z.string().optional().default(''),
  QSTASH_TOKEN: z.string().optional().default(''),
  QSTASH_CURRENT_SIGNING_KEY: z.string().optional().default(''),
  QSTASH_NEXT_SIGNING_KEY: z.string().optional().default(''),

  STORAGE_DRIVER: z.enum(['s3', 'memory']).default('memory'),
  S3_ENDPOINT: z.string().optional().default('http://localhost:9000'),
  S3_REGION: z.string().optional().default('us-east-1'),
  S3_BUCKET: z.string().optional().default('uussrir-files'),
  S3_ACCESS_KEY_ID: z.string().optional().default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().optional().default('minioadmin'),
  S3_FORCE_PATH_STYLE: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .default(true),
  FILES_SIGNING_SECRET: z.string().optional().default(''),

  CAPTCHA_DRIVER: z.enum(['turnstile', 'altcha', 'disabled']).default('disabled'),
  CAPTCHA_SECRET_KEY: z.string().optional().default(''),
  CAPTCHA_SITE_KEY: z.string().optional().default(''),
  CAPTCHA_EXPECTED_HOSTNAMES: z.string().optional().default(''),

  EDGE_CACHE_DRIVER: z.enum(['cloudflare', 'noop']).default('noop'),
  CF_ZONE_ID: z.string().optional().default(''),
  CF_API_TOKEN: z.string().optional().default(''),

  EMAIL_DRIVER: z.enum(['resend', 'brevo', 'smtp', 'memory']).default('memory'),
  SMTP_URL: z.string().optional().default('smtp://localhost:1025'),
  EMAIL_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('Uus Teaching Workspace <noreply@uussrir.my.id>'),

  AI_DAILY_DEFAULT_BUDGET_USD: z.coerce.number().positive().default(2.0),

  EMBEDDING_DRIVER: z.enum(['openai_compat', 'local']).default('local'),
  EMBEDDING_API_URL: z.string().optional().default(''),
  EMBEDDING_API_KEY: z.string().optional().default(''),
  EMBEDDING_MODEL: z.string().optional().default('text-embedding-3-small'),
  EMBEDDING_DIMS: z.coerce.number().int().min(32).max(3072).default(128),
});

function isPlaceholderSecret(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    lower.includes('dev-local') ||
    lower.includes('change-me') ||
    lower.includes('replace-with') ||
    lower.includes('changeme')
  );
}

const ValidatedEnvSchema = EnvSchema.superRefine((data, ctx) => {
  if (data.NODE_ENV !== 'production') return;
  let hostname = '';
  try {
    hostname = new URL(data.APP_BASE_URL).hostname.toLowerCase();
  } catch {
    hostname = '';
  }
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
    return;
  }
  if (isPlaceholderSecret(data.AUTH_SECRET)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['AUTH_SECRET'],
      message: 'AUTH_SECRET produksi tidak boleh memakai nilai bawaan/placeholder.',
    });
  }
  if (isPlaceholderSecret(data.ENCRYPTION_MASTER_KEY)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ENCRYPTION_MASTER_KEY'],
      message: 'ENCRYPTION_MASTER_KEY produksi tidak boleh memakai nilai bawaan/placeholder.',
    });
  }
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  return ValidatedEnvSchema.parse(raw);
}
