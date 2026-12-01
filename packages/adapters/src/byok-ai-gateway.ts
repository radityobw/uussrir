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

const DEFAULT_PROVIDER_MODELS: Record<ByokProviderName, string> = {
  openai: 'gpt-4o-mini',
  openrouter: 'openai/gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  gemini: 'gemini-2.0-flash',
  local: 'llama3.1',
};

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
    maxTokens?: number;
  }
): Promise<{
  text: string;
  provider: ByokProviderName;
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}> {
  const model = params.model?.trim() || DEFAULT_PROVIDER_MODELS[params.provider];
  const timeoutMs = params.timeoutMs ?? 12000;
  const maxTokens = params.maxTokens ?? 700;
  const fetchImpl = params.fetchImpl ?? ((input, init) => fetch(input, init));
  const history = (params.history ?? []).slice(-8);

  let rawText = '';
  let inputTokens = estimateTokens(`${params.systemPrompt} ${params.userMessage}`);
  let outputTokens = 80;

  if (params.provider === 'anthropic') {
    const url = (params.baseUrl?.trim() || 'https://api.anthropic.com/v1/messages').replace(/\/+$/, '');
    const messages = [
      ...history.map((m) => ({ role: m.role, content: m.text })),
      { role: 'user' as const, content: params.userMessage },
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
          model,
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
    const baseRoot = (
      params.baseUrl?.trim() || 'https://generativelanguage.googleapis.com/v1beta/models'
    ).replace(/\/+$/, '');
    const endpoint = `${baseRoot}/${encodeURIComponent(model)}:generateContent`;
    const contents = [
      ...history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      })),
      { role: 'user', parts: [{ text: params.userMessage }] },
    ];
    const res = await fetchWithTimeout(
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
          contents,
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.35 },
        }),
      },
      timeoutMs
    );
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n') ?? '';
    inputTokens = data.usageMetadata?.promptTokenCount ?? inputTokens;
    outputTokens = data.usageMetadata?.candidatesTokenCount ?? estimateTokens(rawText);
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
    const messages = [
      { role: 'system', content: params.systemPrompt },
      ...history.map((m) => ({ role: m.role, content: m.text })),
      { role: 'user', content: params.userMessage },
    ];
    const res = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: 0.35,
          messages,
        }),
      },
      timeoutMs
    );
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    rawText = data.choices?.[0]?.message?.content ?? '';
    inputTokens = data.usage?.prompt_tokens ?? inputTokens;
    outputTokens = data.usage?.completion_tokens ?? estimateTokens(rawText);
  }

  const sanitized = cleanAiOutputText(rawText);
  if (!sanitized) {
    throw new Error('EMPTY_AI_RESPONSE');
  }
  const costUsd = Number((inputTokens * 0.000001 + outputTokens * 0.000002).toFixed(6));
  return {
    text: sanitized,
    provider: params.provider,
    model,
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
  detail: string;
}> {
  const model = params.model?.trim() || DEFAULT_PROVIDER_MODELS[params.provider];
  try {
    await callByokCopilotText({
      ...params,
      model,
      timeoutMs: params.timeoutMs ?? 6000,
      maxTokens: 16,
      systemPrompt: 'Respond with one word: OK',
      userMessage: 'OK',
    });
    return {
      reachable: true,
      provider: params.provider,
      model,
      statusCode: 200,
      detail: `Koneksi ke ${params.provider} (${model}) aktif dan siap digunakan.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'UNKNOWN';
    const match = msg.match(/^HTTP_(\d+)$/);
    const statusCode = match ? Number(match[1]) : undefined;
    return {
      reachable: false,
      provider: params.provider,
      model,
      statusCode,
      detail:
        statusCode === 401 || statusCode === 403
          ? 'Kunci layanan AI ditolak oleh penyedia. Periksa kembali kunci yang dimasukkan.'
          : statusCode
            ? `Penyedia AI merespons dengan status ${statusCode}. Mode standar sekolah tetap aktif.`
            : 'Penyedia AI belum dapat dihubungi saat ini. Mode standar sekolah tetap aman digunakan.',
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
        model: this.config.model || params.modelAlias,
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
