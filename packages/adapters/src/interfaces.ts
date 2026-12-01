export interface CacheAdapter {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  del(keys: string | string[]): Promise<void>;
  rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number }>;
  acquireLock(key: string, ttlMs: number): Promise<string | null>;
  releaseLock(key: string, token: string): Promise<void>;
  hincrby(key: string, field: string, increment: number, ttlSeconds?: number): Promise<number>;
  hgetall(key: string): Promise<Record<string, string>>;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, onMessage: (message: string) => void): Promise<() => Promise<void>>;
}

export interface JobEnvelope {
  jobId: string;
  type: string;
  payload: unknown;
  delaySeconds?: number;
}

export interface JobQueueAdapter {
  enqueue(job: JobEnvelope): Promise<void>;
  verifyIncomingWebhook(headers: Headers, rawBody: string): Promise<boolean>;
}

export interface S3StorageAdapter {
  createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSec: number;
  }): Promise<string>;
  createPresignedGetUrl(params: {
    key: string;
    filename: string;
    disposition: 'inline' | 'attachment';
    expiresInSec: number;
  }): Promise<string>;
  headObject(key: string): Promise<{ sizeBytes: number; contentType?: string } | null>;
  getObjectRange(key: string, startByte: number, endByte: number): Promise<Uint8Array | null>;
  deleteObject(key: string): Promise<void>;
  putObject?(params: {
    key: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ ok: boolean; statusCode: number; errorCode?: string; detail?: string }>;
  checkStorageHealth?(): Promise<{ ok: boolean; statusCode: number; errorCode?: string; detail: string }>;
}

export interface EmbeddingAdapter {
  readonly dimensions: number;
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}

export interface CaptchaAdapter {
  verifyToken(
    token: string,
    remoteIp?: string,
    expectedAction?: string
  ): Promise<{ valid: boolean; reason?: string }>;
}

export interface EdgeCacheAdapter {
  purgeUrls(urls: string[]): Promise<void>;
}

export interface EmailAdapter {
  send(msg: {
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
  }): Promise<{ messageId: string }>;
}

export interface CopilotStreamEvent {
  type: 'delta' | 'citation' | 'tool_pending' | 'done';
  payload: unknown;
}

export interface AIGateway {
  generateStructured<T>(params: {
    executionClass: 'CLASS_A_UNTRUSTED';
    modelAlias: string;
    systemPrompt: string;
    untrustedXmlPayload: string;
    schemaName: string;
  }): Promise<{ data: T; usage: { inputTokens: number; outputTokens: number; costUsd: number } }>;

  streamCopilot(params: {
    executionClass: 'CLASS_B_COPILOT';
    workspaceId: string;
    messages: Array<{ role: string; content: string }>;
    allowedTools: string[];
    maxToolCalls: number;
  }): AsyncIterable<CopilotStreamEvent>;
}

export interface OCRAdapter {
  extractHandwriting(params: {
    maskedBytes: Uint8Array;
    mimeType: string;
    hintText?: string;
  }): Promise<{
    text: string;
    confidenceScore: number;
    lowConfidenceSpans: string[];
  }>;
}

export interface STTAdapter {
  transcribeAudio(params: {
    audioBytes: Uint8Array;
    mimeType: string;
    language: 'en' | 'id' | 'bilingual';
    hintText?: string;
  }): Promise<{
    transcript: string;
    confidenceScore: number;
    segments: Array<{ startSec: number; endSec: number; text: string }>;
  }>;
}
