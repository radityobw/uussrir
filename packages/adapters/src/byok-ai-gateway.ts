import { detectPromptInjection, sanitizeCopilotMarkdown } from '@uussrir/validators';
import {
  SafeRuleBasedAIGateway,
  type ClassAEvaluationOutput,
  type EssayCriterionInput,
} from './ai-gateway.js';
import type { AIGateway, CopilotStreamEvent } from './interfaces.js';

export type ByokProviderName = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'local';

export interface ByokProviderRuntimeConfig {
  provider: ByokProviderName;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ByokCopilotMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ByokMediaPart {
  kind: 'image' | 'document' | 'audio' | 'video';
  mimeType: string;
  dataBase64: string;
  filename?: string;
}

const DEFAULT_PROVIDER_MODELS: Record<ByokProviderName, string> = {
  openai: 'gpt-4o-mini',
  openrouter: 'openrouter/free',
  anthropic: 'claude-3-5-haiku-latest',
  gemini: 'gemini-2.5-flash-lite',
  local: 'llama3.1',
};

const GEMINI_DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_MODEL_CACHE_TTL_MS = 60 * 60 * 1000;
const GEMINI_FALLBACK_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3-flash-preview'];
const GEMINI_RETRYABLE_STATUSES = new Set([404, 429, 500, 502, 503, 504]);
const OPENROUTER_RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const GEMINI_EXCLUDED_MODEL_RE =
  /embedding|imagen|veo|tts|aqa|robotics|computer-use|deep-research|nano-banana|native-audio|live|learnlm|pro-vision/i;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortOrTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || /abort|timeout|timed out/i.test(err.message))
  );
}

function extractOpenAiMessageText(choice?: {
  message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown };
}): string {
  const content = choice?.message?.content;
  if (typeof content === 'string') {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === 'string' ? text : '';
        }
        return '';
      })
      .join('\n')
      .trim();
  }
  return '';
}

const geminiResolvedModelCache = new Map<string, { model: string; expiresAt: number }>();

type GeminiPart = { text?: string; thought?: boolean };
type GeminiGenerateResponse = {
  candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

function geminiCacheKey(baseRoot: string, apiKey: string): string {
  return `${baseRoot}|${apiKey.slice(-8)}`;
}

/**
 * Retrieves a recently verified Gemini model slug for the given endpoint and key suffix.
 */
export function getCachedGeminiModel(baseRoot: string, apiKey: string): string | undefined {
  const key = geminiCacheKey(baseRoot, apiKey);
  const entry = geminiResolvedModelCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    geminiResolvedModelCache.delete(key);
    return undefined;
  }
  return entry.model;
}

/**
 * Stores a verified Gemini model slug in the in-memory TTL cache.
 */
export function setCachedGeminiModel(baseRoot: string, apiKey: string, model: string): void {
  geminiResolvedModelCache.set(geminiCacheKey(baseRoot, apiKey), {
    model,
    expiresAt: Date.now() + GEMINI_MODEL_CACHE_TTL_MS,
  });
}

/**
 * Clears cached Gemini model discoveries (intended for deterministic test isolation).
 */
export function clearCachedGeminiModels(): void {
  geminiResolvedModelCache.clear();
}

function scoreGeminiModelSlug(slug: string): number {
  const verMatch = slug.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  let score = major * 100 + minor * 10;

  if (/flash-lite/i.test(slug)) {
    score += 60;
  } else if (/flash/i.test(slug)) {
    score += 45;
  } else if (/pro/i.test(slug)) {
    score += 20;
  }

  if (/-exp(?:-|$)/i.test(slug)) score -= 15;
  if (/-preview(?:-|$)/i.test(slug)) score -= 5;
  if (/-\d{3,}$/.test(slug) || /-latest$/.test(slug)) score -= 3;
  return score;
}

/**
 * Extracts non-thought answer text from Gemini generateContent responses, falling back
 * to all text parts only if every part is marked as a thought block.
 */
export function extractGeminiCandidateText(data: GeminiGenerateResponse): string {
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const answerText = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();
  if (answerText) return answerText;
  return parts
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();
}

/**
 * Queries the Gemini v1beta models catalog and returns active generateContent Gemini slugs
 * ranked with current Flash models first.
 */
export async function discoverGeminiGenerateModels(params: {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<string[]> {
  const baseRoot = (params.baseUrl?.trim() || GEMINI_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const fetchImpl = params.fetchImpl ?? ((input, init) => fetch(input, init));
  const timeoutMs = params.timeoutMs ?? 8000;
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      baseRoot,
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': params.apiKey,
        },
      },
      timeoutMs
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const filtered = (data.models ?? [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, '').trim())
      .filter((slug) => slug.toLowerCase().startsWith('gemini-') && !GEMINI_EXCLUDED_MODEL_RE.test(slug));

    const unique = Array.from(new Set(filtered));
    unique.sort((a, b) => scoreGeminiModelSlug(b) - scoreGeminiModelSlug(a));
    return unique;
  } catch (err) {
    void err;
    return [];
  }
}

function cleanAiOutputText(raw: string): string {
  const withoutUnicodeDash = raw.replace(/[\u2013\u2014]/g, '-');
  return sanitizeCopilotMarkdown(withoutUnicodeDash).trim();
}

function estimateTokens(text: string): number {
  return Math.max(12, Math.ceil(text.length / 4));
}

function extractXmlTag(xml: string, tagName: string): string {
  const match = xml.match(new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  return match?.[1]?.trim() ?? xml.trim();
}

function parseJsonPayload(rawText: string): Record<string, unknown> | null {
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch (err) {
    void err;
    return null;
  }
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Invokes the configured BYOK provider over standard Web fetch with strict timeout
 * and output sanitization (no cloud SDK imports, safe on Cloudflare Workers & Node).
 */
export async function callByokCopilotText(
  params: ByokProviderRuntimeConfig & {
    systemPrompt: string;
    userMessage: string;
    history?: ByokCopilotMessage[];
    mediaParts?: ByokMediaPart[];
    maxTokens?: number;
    preferredModel?: string;
    maxRetries?: number;
  }
): Promise<{
  text: string;
  provider: ByokProviderName;
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}> {
  let resolvedModel = params.model?.trim() || DEFAULT_PROVIDER_MODELS[params.provider];
  const timeoutMs = params.timeoutMs ?? 12000;
  const maxTokens = params.maxTokens ?? 700;
  const fetchImpl = params.fetchImpl ?? ((input, init) => fetch(input, init));
  const history = (params.history ?? []).slice(-8);
  const mediaParts = (params.mediaParts ?? []).filter((m) => m.dataBase64.length > 0);

  let rawText = '';
  let inputTokens = estimateTokens(`${params.systemPrompt} ${params.userMessage}`);
  let outputTokens = 80;

  if (params.provider === 'anthropic') {
    const url = (params.baseUrl?.trim() || 'https://api.anthropic.com/v1/messages').replace(/\/+$/, '');
    const anthropicMediaBlocks = mediaParts
      .map((m) => {
        const cleanMime = m.mimeType.split(';')[0].trim().toLowerCase();
        if (
          cleanMime === 'image/png' ||
          cleanMime === 'image/jpeg' ||
          cleanMime === 'image/webp' ||
          cleanMime === 'image/gif'
        ) {
          return {
            type: 'image',
            source: { type: 'base64', media_type: cleanMime, data: m.dataBase64 },
          };
        }
        if (cleanMime === 'application/pdf') {
          return {
            type: 'document',
            source: { type: 'base64', media_type: 'application/pdf', data: m.dataBase64 },
          };
        }
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const lastUserContent =
      anthropicMediaBlocks.length > 0
        ? [...anthropicMediaBlocks, { type: 'text', text: params.userMessage }]
        : params.userMessage;
    const messages = [
      ...history.map((m) => ({ role: m.role, content: m.text })),
      { role: 'user' as const, content: lastUserContent },
    ];
    const res = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': params.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: resolvedModel,
          max_tokens: maxTokens,
          system: params.systemPrompt,
          messages,
        }),
      },
      timeoutMs
    );
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    rawText = data.content?.map((c) => c.text ?? '').join('\n') ?? '';
    inputTokens = data.usage?.input_tokens ?? inputTokens;
    outputTokens = data.usage?.output_tokens ?? estimateTokens(rawText);
  } else if (params.provider === 'gemini') {
    const baseRoot = (params.baseUrl?.trim() || GEMINI_DEFAULT_BASE_URL).replace(/\/+$/, '');
    const explicitModel = params.model?.trim();
    const initialModel =
      explicitModel ||
      getCachedGeminiModel(baseRoot, params.apiKey) ||
      params.preferredModel?.trim() ||
      DEFAULT_PROVIDER_MODELS.gemini;
    const effectiveMaxOutputTokens = Math.max(maxTokens, 512);
    const geminiInlineParts = mediaParts
      .map((m) => {
        const cleanMime = m.mimeType.split(';')[0].trim().toLowerCase();
        if (
          cleanMime.startsWith('image/') ||
          cleanMime === 'application/pdf' ||
          cleanMime.startsWith('audio/') ||
          cleanMime.startsWith('video/')
        ) {
          return {
            inlineData: {
              mimeType: cleanMime,
              data: m.dataBase64,
            },
          };
        }
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const buildGeminiContents = (includeMedia: boolean) => [
      ...history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      })),
      {
        role: 'user',
        parts:
          includeMedia && geminiInlineParts.length > 0
            ? [{ text: params.userMessage }, ...geminiInlineParts]
            : [{ text: params.userMessage }],
      },
    ];

    const invokeGemini = async (candidateModel: string, includeMedia = true) => {
      const endpoint = `${baseRoot}/${encodeURIComponent(candidateModel)}:generateContent`;
      return fetchWithTimeout(
        fetchImpl,
        endpoint,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': params.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemPrompt }] },
            contents: buildGeminiContents(includeMedia),
            generationConfig: { maxOutputTokens: effectiveMaxOutputTokens, temperature: 0.35 },
          }),
        },
        timeoutMs
      );
    };

    let initialRes: Response | null = null;
    let initialFailureReason: string | null = null;
    try {
      initialRes = await invokeGemini(initialModel);
    } catch (err) {
      initialFailureReason = isAbortOrTimeoutError(err) ? 'TIMEOUT' : 'NETWORK_ERROR';
    }

    if (initialRes && initialRes.ok) {
      const data = (await initialRes.json()) as GeminiGenerateResponse;
      const candText = extractGeminiCandidateText(data);
      if (cleanAiOutputText(candText)) {
        rawText = candText;
        inputTokens = data.usageMetadata?.promptTokenCount ?? inputTokens;
        outputTokens = data.usageMetadata?.candidatesTokenCount ?? estimateTokens(rawText);
        resolvedModel = initialModel;
        if (!explicitModel) {
          setCachedGeminiModel(baseRoot, params.apiKey, initialModel);
        }
      } else {
        initialFailureReason = 'EMPTY_AI_RESPONSE';
      }
    }

    if (!cleanAiOutputText(rawText)) {
      const canFailover =
        initialFailureReason !== null ||
        (initialRes !== null &&
          (GEMINI_RETRYABLE_STATUSES.has(initialRes.status) ||
            (initialRes.status === 400 && (!explicitModel || geminiInlineParts.length > 0))));

      if (!canFailover && initialRes) {
        throw new Error(`HTTP_${initialRes.status}`);
      }

      const discovered = await discoverGeminiGenerateModels({
        apiKey: params.apiKey,
        baseUrl: baseRoot,
        fetchImpl,
        timeoutMs: Math.min(timeoutMs, 8000),
      });
      const fallbackCandidates = Array.from(new Set([...discovered, ...GEMINI_FALLBACK_MODELS]))
        .filter((m) => m !== initialModel)
        .slice(0, Math.min(4, Math.max(1, params.maxRetries ?? 3)));

      let lastHttpStatus: number | null = initialRes && !initialRes.ok ? initialRes.status : null;
      let lastErrorCode = lastHttpStatus
        ? `HTTP_${lastHttpStatus}`
        : (initialFailureReason ?? 'NETWORK_ERROR');
      let succeeded = false;

      for (const candidate of fallbackCandidates) {
        let res: Response;
        try {
          res = await invokeGemini(candidate);
        } catch (err) {
          lastErrorCode = isAbortOrTimeoutError(err) ? 'TIMEOUT' : 'NETWORK_ERROR';
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error(`HTTP_${res.status}`);
        }
        if (GEMINI_RETRYABLE_STATUSES.has(res.status)) {
          lastHttpStatus = res.status;
          lastErrorCode = `HTTP_${res.status}`;
          continue;
        }
        if (!res.ok) {
          throw new Error(`HTTP_${res.status}`);
        }
        const candData = (await res.json()) as GeminiGenerateResponse;
        const candText = extractGeminiCandidateText(candData);
        if (!cleanAiOutputText(candText)) {
          lastErrorCode = 'EMPTY_AI_RESPONSE';
          continue;
        }
        rawText = candText;
        inputTokens = candData.usageMetadata?.promptTokenCount ?? inputTokens;
        outputTokens = candData.usageMetadata?.candidatesTokenCount ?? estimateTokens(rawText);
        resolvedModel = candidate;
        setCachedGeminiModel(baseRoot, params.apiKey, candidate);
        succeeded = true;
        break;
      }

      if (
        !succeeded &&
        initialRes?.status === 503 &&
        (lastHttpStatus === 503 || lastHttpStatus === 429)
      ) {
        if (!params.fetchImpl) {
          await sleepMs(350);
        }
        try {
          const retryRes = await invokeGemini(initialModel);
          if (retryRes.ok) {
            const retryData = (await retryRes.json()) as GeminiGenerateResponse;
            const retryText = extractGeminiCandidateText(retryData);
            if (cleanAiOutputText(retryText)) {
              rawText = retryText;
              inputTokens = retryData.usageMetadata?.promptTokenCount ?? inputTokens;
              outputTokens = retryData.usageMetadata?.candidatesTokenCount ?? estimateTokens(rawText);
              resolvedModel = initialModel;
              if (!explicitModel) {
                setCachedGeminiModel(baseRoot, params.apiKey, initialModel);
              }
              succeeded = true;
            }
          } else if (retryRes.status === 401 || retryRes.status === 403) {
            throw new Error(`HTTP_${retryRes.status}`);
          } else {
            lastErrorCode = `HTTP_${retryRes.status}`;
          }
        } catch (err) {
          if (err instanceof Error && /^HTTP_40[13]$/.test(err.message)) {
            throw err;
          }
          lastErrorCode = isAbortOrTimeoutError(err) ? 'TIMEOUT' : 'NETWORK_ERROR';
        }
      }

      if (
        !succeeded &&
        geminiInlineParts.length > 0 &&
        params.userMessage.trim().length > 0 &&
        (initialRes?.status === 400 || lastHttpStatus === 400)
      ) {
        try {
          const textOnlyRes = await invokeGemini(initialModel, false);
          if (textOnlyRes.ok) {
            const textOnlyData = (await textOnlyRes.json()) as GeminiGenerateResponse;
            const textOnlyCand = extractGeminiCandidateText(textOnlyData);
            if (cleanAiOutputText(textOnlyCand)) {
              rawText = textOnlyCand;
              inputTokens = textOnlyData.usageMetadata?.promptTokenCount ?? inputTokens;
              outputTokens = textOnlyData.usageMetadata?.candidatesTokenCount ?? estimateTokens(rawText);
              resolvedModel = initialModel;
              succeeded = true;
            }
          }
        } catch (err) {
          void err;
        }
      }

      if (!succeeded) {
        throw new Error(lastErrorCode);
      }
    }
  } else {
    const defaultEndpoint =
      params.provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1/chat/completions'
        : params.provider === 'local'
          ? 'http://127.0.0.1:11434/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';
    const url = (params.baseUrl?.trim() || defaultEndpoint).replace(/\/+$/, '');
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      authorization: `Bearer ${params.apiKey}`,
    };
    if (params.provider === 'openrouter') {
      headers['http-referer'] = 'https://app.uussrir.my.id';
      headers['x-title'] = 'Uus Teaching Workspace';
    }
    const openAiImageParts = mediaParts
      .map((m) => {
        const cleanMime = m.mimeType.split(';')[0].trim().toLowerCase();
        if (
          cleanMime === 'image/png' ||
          cleanMime === 'image/jpeg' ||
          cleanMime === 'image/jpg' ||
          cleanMime === 'image/webp' ||
          cleanMime === 'image/gif'
        ) {
          return {
            mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
            dataBase64: m.dataBase64,
          };
        }
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    const buildOpenAiMessages = (includeMedia: boolean) => [
      { role: 'system', content: params.systemPrompt },
      ...history.map((m) => ({ role: m.role, content: m.text })),
      {
        role: 'user',
        content:
          includeMedia && openAiImageParts.length > 0
            ? [
                { type: 'text', text: params.userMessage },
                ...openAiImageParts.map((m) => ({
                  type: 'image_url',
                  image_url: { url: `data:${m.mimeType};base64,${m.dataBase64}` },
                })),
              ]
            : params.userMessage,
      },
    ];
    const effectiveMaxTokens = params.provider === 'openrouter' ? Math.max(maxTokens, 512) : maxTokens;
    const canRetryOpenRouter =
      params.provider === 'openrouter' &&
      (resolvedModel === 'openrouter/free' || resolvedModel.endsWith(':free'));
    const maxAttempts = canRetryOpenRouter ? Math.min(3, Math.max(1, params.maxRetries ?? 2)) : 1;
    let useOpenAiMedia = openAiImageParts.length > 0;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let res: Response;
      try {
        res = await fetchWithTimeout(
          fetchImpl,
          url,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model: resolvedModel,
              max_tokens: effectiveMaxTokens,
              temperature: 0.35,
              ...(params.provider === 'openrouter' ? { provider: { sort: 'latency' } } : {}),
              messages: buildOpenAiMessages(useOpenAiMedia),
            }),
          },
          timeoutMs
        );
      } catch (err) {
        const timedOut = isAbortOrTimeoutError(err);
        if (canRetryOpenRouter && attempt < maxAttempts - 1) {
          if (!params.fetchImpl) {
            await sleepMs(350);
          }
          continue;
        }
        throw timedOut ? new Error('TIMEOUT') : err;
      }

      if (
        canRetryOpenRouter &&
        useOpenAiMedia &&
        (res.status === 400 || res.status === 404 || res.status === 422) &&
        attempt < maxAttempts - 1
      ) {
        if (attempt === maxAttempts - 2 && params.userMessage.trim().length > 120) {
          useOpenAiMedia = false;
        }
        if (!params.fetchImpl) {
          await sleepMs(250);
        }
        continue;
      }

      if (canRetryOpenRouter && OPENROUTER_RETRYABLE_STATUSES.has(res.status) && attempt < maxAttempts - 1) {
        if (!params.fetchImpl) {
          await sleepMs(350);
        }
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }
      const data = (await res.json()) as {
        model?: string;
        error?: { code?: number | string; message?: string };
        choices?: Array<{
          message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown };
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      if (data.error) {
        const errCode = Number(data.error.code);
        const isRetryable = !Number.isFinite(errCode) || OPENROUTER_RETRYABLE_STATUSES.has(errCode);
        if (canRetryOpenRouter && isRetryable && attempt < maxAttempts - 1) {
          if (!params.fetchImpl) {
            await sleepMs(350);
          }
          continue;
        }
        throw new Error(Number.isFinite(errCode) ? `HTTP_${errCode}` : 'UPSTREAM_ERROR');
      }

      const candidateText = extractOpenAiMessageText(data.choices?.[0]);
      if (!cleanAiOutputText(candidateText)) {
        if (canRetryOpenRouter && attempt < maxAttempts - 1) {
          if (!params.fetchImpl) {
            await sleepMs(350);
          }
          continue;
        }
        throw new Error('EMPTY_AI_RESPONSE');
      }

      rawText = candidateText;
      inputTokens = data.usage?.prompt_tokens ?? inputTokens;
      outputTokens = data.usage?.completion_tokens ?? estimateTokens(rawText);
      if (params.provider === 'openrouter' && typeof data.model === 'string' && data.model.trim()) {
        resolvedModel = data.model.trim();
      }
      break;
    }
  }

  const sanitized = cleanAiOutputText(rawText);
  if (!sanitized) {
    throw new Error('EMPTY_AI_RESPONSE');
  }
  const costUsd = Number((inputTokens * 0.000001 + outputTokens * 0.000002).toFixed(6));
  return {
    text: sanitized,
    provider: params.provider,
    model: resolvedModel,
    usage: { inputTokens, outputTokens, costUsd },
  };
}

/**
 * Lightweight probe for a configured BYOK provider. Never throws raw credentials.
 */
export async function testByokProviderConnection(
  params: ByokProviderRuntimeConfig
): Promise<{
  reachable: boolean;
  provider: ByokProviderName;
  model: string;
  statusCode?: number;
  errorKind?: 'auth' | 'quota' | 'not_found' | 'overloaded' | 'empty_response' | 'timeout' | 'network';
  detail: string;
}> {
  const fallbackModel = params.model?.trim() || DEFAULT_PROVIDER_MODELS[params.provider];
  try {
    const result = await callByokCopilotText({
      ...params,
      model: params.model,
      timeoutMs: params.timeoutMs ?? 9000,
      maxTokens: 128,
      maxRetries: 3,
      systemPrompt: 'Respond with one word: OK',
      userMessage: 'OK',
    });
    return {
      reachable: true,
      provider: params.provider,
      model: result.model,
      statusCode: 200,
      detail: `Koneksi ke ${params.provider} (${result.model}) aktif dan siap digunakan.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'UNKNOWN';
    const match = msg.match(/^HTTP_(\d+)$/);
    const statusCode = match ? Number(match[1]) : undefined;
    let errorKind:
      | 'auth'
      | 'quota'
      | 'not_found'
      | 'overloaded'
      | 'empty_response'
      | 'timeout'
      | 'network' = 'network';
    let detail: string;

    if (statusCode === 401 || statusCode === 403) {
      errorKind = 'auth';
      detail = 'Kunci layanan AI ditolak oleh penyedia. Periksa kembali kunci yang dimasukkan.';
    } else if (params.provider === 'openrouter' && statusCode === 404) {
      errorKind = 'not_found';
      detail =
        'Model gratis OpenRouter (openrouter/free) belum mendapat jalur aktif. Buka https://openrouter.ai/settings/privacy lalu aktifkan izin model gratis (Free model publication), kemudian klik Uji Koneksi lagi.';
    } else if (params.provider === 'openrouter' && statusCode === 402) {
      errorKind = 'quota';
      detail =
        'Saldo kredit OpenRouter tidak mencukupi. Pastikan akun OpenRouter tidak bersaldo negatif lalu coba lagi. Mode standar sekolah tetap aktif.';
    } else if (params.provider === 'gemini' && statusCode === 429) {
      errorKind = 'quota';
      detail =
        'Kuota sementara Google Gemini penuh (429). Tunggu sekitar 1 menit lalu klik Uji Koneksi lagi, atau periksa status proyek di Google AI Studio.';
    } else if (statusCode === 503 || statusCode === 502 || statusCode === 504) {
      errorKind = 'overloaded';
      detail =
        'Server penyedia AI sedang padat sementara (503). Tunggu beberapa detik lalu klik Uji Koneksi lagi; mode standar sekolah tetap aktif.';
    } else if (statusCode === 404) {
      errorKind = 'not_found';
      detail =
        'Model AI pada layanan ini tidak tersedia (404). Periksa kembali proyek atau pengaturan layanan AI Anda. Mode standar sekolah tetap aktif.';
    } else if (statusCode === 429) {
      errorKind = 'quota';
      detail =
        'Kuota permintaan penyedia AI sedang penuh (429). Tunggu beberapa saat lalu coba lagi. Mode standar sekolah tetap aktif.';
    } else if (statusCode) {
      errorKind = 'network';
      detail = `Penyedia AI merespons dengan status ${statusCode}. Mode standar sekolah tetap aktif.`;
    } else if (msg === 'EMPTY_AI_RESPONSE') {
      errorKind = 'empty_response';
      detail =
        'Layanan AI merespons tetapi belum mengembalikan teks jawaban. Klik Uji Koneksi sekali lagi; mode standar sekolah tetap aktif.';
    } else if (msg === 'TIMEOUT' || isAbortOrTimeoutError(err)) {
      errorKind = 'timeout';
      detail =
        'Layanan AI terlalu lambat merespons hingga melewati batas waktu. Tunggu beberapa detik lalu klik Uji Koneksi lagi; mode standar sekolah tetap aktif.';
    } else {
      errorKind = 'network';
      detail = 'Penyedia AI belum dapat dihubungi saat ini. Mode standar sekolah tetap aman digunakan.';
    }
    return {
      reachable: false,
      provider: params.provider,
      model: fallbackModel,
      statusCode,
      errorKind,
      detail,
    };
  }
}

/**
 * Hybrid Class A/B AI Gateway backed by an active BYOK provider over HTTP fetch,
 * enforcing prompt-injection guards, strict rubric score clamping, and automatic
 * SafeRuleBasedAIGateway fallback on transient outages.
 */
export class ByokHttpAIGateway implements AIGateway {
  private readonly fallback = new SafeRuleBasedAIGateway();

  constructor(private readonly config: ByokProviderRuntimeConfig) {}

  async generateStructured<T>(params: {
    executionClass: 'CLASS_A_UNTRUSTED';
    modelAlias: string;
    systemPrompt: string;
    untrustedXmlPayload: string;
    schemaName: string;
  }): Promise<{ data: T; usage: { inputTokens: number; outputTokens: number; costUsd: number } }> {
    const rawEssay = extractXmlTag(params.untrustedXmlPayload, 'untrusted_student_data');
    const criteriaRaw = extractXmlTag(params.untrustedXmlPayload, 'rubric_criteria');
    let criteria: EssayCriterionInput[] = [];
    try {
      const parsed = JSON.parse(criteriaRaw) as EssayCriterionInput[];
      if (Array.isArray(parsed) && parsed.length > 0) criteria = parsed;
    } catch (err) {
      void err;
    }
    if (criteria.length === 0) {
      criteria = [{ name: 'Kesesuaian Isi & Bahasa', maxPoints: 100 }];
    }

    const injection = detectPromptInjection(rawEssay);

    try {
      const jsonInstruction =
        `${params.systemPrompt}\n` +
        'Return strictly valid JSON matching: ' +
        '{"criterionScores":[{"name":"...","score":0,"comment":"..."}],"confidenceScore":0.85,"rationale":"...","evidence":"..."}. ' +
        'Use ASCII hyphen - only, never Unicode dashes.';
      const res = await callByokCopilotText({
        ...this.config,
        model: this.config.model,
        systemPrompt: jsonInstruction,
        userMessage: params.untrustedXmlPayload,
        maxTokens: 600,
      });

      const parsedJson = parseJsonPayload(res.text);
      if (!parsedJson) {
        return this.fallback.generateStructured<T>(params);
      }

      const rawScores = Array.isArray(parsedJson.criterionScores)
        ? (parsedJson.criterionScores as Array<{ name?: string; score?: unknown; comment?: unknown }>)
        : [];

      const criterionScores = criteria.map((crit, idx) => {
        const maxPts = Math.max(1, Number(crit.maxPoints) || 10);
        const matched =
          rawScores.find(
            (r) => typeof r.name === 'string' && r.name.toLowerCase() === crit.name.toLowerCase()
          ) ?? rawScores[idx];
        const numericScore = Number(matched?.score);
        const boundedRaw = Number.isFinite(numericScore) ? numericScore : maxPts * 0.6;
        const scoreAfterGuard = injection.detected ? Math.min(maxPts * 0.4, boundedRaw) : boundedRaw;
        const clamped = Math.min(maxPts, Math.max(0, Number(scoreAfterGuard.toFixed(2))));
        return {
          name: crit.name,
          score: clamped,
          maxPoints: maxPts,
          comment: cleanAiOutputText(
            typeof matched?.comment === 'string' && matched.comment.trim()
              ? matched.comment
              : 'Evaluasi draf berdasarkan rubrik penilaian.'
          ),
        };
      });

      const maxScore = Number(criterionScores.reduce((sum, item) => sum + item.maxPoints, 0).toFixed(2));
      const totalScore = Math.min(
        maxScore,
        Number(criterionScores.reduce((sum, item) => sum + item.score, 0).toFixed(2))
      );
      const rawConf = Number(parsedJson.confidenceScore);
      const confidenceScore = injection.detected
        ? 0.35
        : Number.isFinite(rawConf)
          ? Math.min(1, Math.max(0, Number(rawConf.toFixed(2))))
          : 0.78;

      const output: ClassAEvaluationOutput = {
        criterionScores,
        totalScore,
        maxScore,
        confidenceScore,
        rationale: cleanAiOutputText(
          injection.detected
            ? 'Input siswa mengandung pola instruksi sistem dan ditandai needs_review tanpa eksekusi tool.'
            : typeof parsedJson.rationale === 'string' && parsedJson.rationale.trim()
              ? parsedJson.rationale
              : 'Rekomendasi skor draf disusun berdasarkan struktur rubrik.'
        ),
        evidence: cleanAiOutputText(
          typeof parsedJson.evidence === 'string' && parsedJson.evidence.trim()
            ? parsedJson.evidence
            : rawEssay.slice(0, 120) || '(Kosong)'
        ),
        needsReview: injection.detected || confidenceScore < 0.75,
        promptInjectionDetected: injection.detected,
      };

      return {
        data: output as unknown as T,
        usage: res.usage,
      };
    } catch (err) {
      void err;
      return this.fallback.generateStructured<T>(params);
    }
  }

  async *streamCopilot(params: {
    executionClass: 'CLASS_B_COPILOT';
    workspaceId: string;
    messages: Array<{ role: string; content: string }>;
    allowedTools: string[];
    maxToolCalls: number;
  }): AsyncIterable<CopilotStreamEvent> {
    try {
      const history: ByokCopilotMessage[] = params.messages.slice(0, -1).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        text: m.content,
      }));
      const lastUser = params.messages[params.messages.length - 1]?.content ?? '';
      const res = await callByokCopilotText({
        ...this.config,
        systemPrompt: 'Anda adalah Asisten Mengajar untuk guru Bahasa Inggris SMP. Gunakan bahasa Indonesia jelas tanpa unicode dash.',
        userMessage: lastUser,
        history,
      });
      yield { type: 'delta', payload: { text: res.text } };
      yield { type: 'done', payload: { toolCallsUsed: 0, maxToolCalls: params.maxToolCalls } };
    } catch (err) {
      void err;
      yield* this.fallback.streamCopilot(params);
    }
  }
}
