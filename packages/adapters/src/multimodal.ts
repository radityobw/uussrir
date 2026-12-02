import { sanitizeCopilotMarkdown } from '@uussrir/validators';
import {
  discoverGeminiGenerateModels,
  extractGeminiCandidateText,
  getCachedGeminiModel,
  setCachedGeminiModel,
  type ByokProviderName,
  type ByokProviderRuntimeConfig,
} from './byok-ai-gateway.js';
import type { OCRAdapter, STTAdapter } from './interfaces.js';

const DEFAULT_OCR_MODELS: Record<ByokProviderName, string> = {
  openai: 'gpt-4o-mini',
  openrouter: 'openrouter/free',
  anthropic: 'claude-3-5-haiku-latest',
  gemini: 'gemini-2.5-flash-lite',
  local: 'llama3.1',
};

const GEMINI_MULTIMODAL_FALLBACKS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3-flash-preview'];

async function postGeminiMultimodalWithDiscovery(params: {
  apiKey: string;
  explicitModel?: string;
  baseUrl?: string;
  body: Record<string, unknown>;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<string | null> {
  const baseRoot = (
    params.baseUrl?.trim() || 'https://generativelanguage.googleapis.com/v1beta/models'
  ).replace(/\/+$/, '');
  const initialModel =
    params.explicitModel?.trim() ||
    getCachedGeminiModel(baseRoot, params.apiKey) ||
    DEFAULT_OCR_MODELS.gemini;

  const postCandidate = async (candidateModel: string) => {
    const endpoint = `${baseRoot}/${encodeURIComponent(candidateModel)}:generateContent`;
    return params.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify(params.body),
      signal: AbortSignal.timeout(params.timeoutMs),
    });
  };

  let initialRes: Response | null = null;
  let initialTimedOut = false;
  try {
    initialRes = await postCandidate(initialModel);
  } catch (err) {
    void err;
    initialTimedOut = true;
  }

  if (initialRes && initialRes.ok) {
    const data = (await initialRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const text = extractGeminiCandidateText(data);
    if (text) {
      if (!params.explicitModel?.trim()) {
        setCachedGeminiModel(baseRoot, params.apiKey, initialModel);
      }
      return text;
    }
    initialTimedOut = true;
  }

  if (
    !initialTimedOut &&
    initialRes !== null &&
    !new Set([404, 429, 500, 502, 503, 504]).has(initialRes.status) &&
    !(initialRes.status === 400 && !params.explicitModel?.trim())
  ) {
    return null;
  }

  const discovered = await discoverGeminiGenerateModels({
    apiKey: params.apiKey,
    baseUrl: baseRoot,
    fetchImpl: params.fetchImpl,
    timeoutMs: Math.min(params.timeoutMs, 8000),
  });
  const candidates = Array.from(new Set([...discovered, ...GEMINI_MULTIMODAL_FALLBACKS]))
    .filter((m) => m !== initialModel)
    .slice(0, 3);

  for (const candidate of candidates) {
    let res: Response;
    try {
      res = await postCandidate(candidate);
    } catch (err) {
      void err;
      continue;
    }
    if (!res.ok) continue;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const text = extractGeminiCandidateText(data);
    if (!text) continue;
    setCachedGeminiModel(baseRoot, params.apiKey, candidate);
    return text;
  }

  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function cleanMultimodalText(raw: string): string {
  const withoutUnicodeDash = raw.replace(/[\u2013\u2014]/g, '-');
  return sanitizeCopilotMarkdown(withoutUnicodeDash).trim();
}

function clampConfidence(value: unknown, fallbackValue: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallbackValue;
  return Math.min(1, Math.max(0, Number(num.toFixed(2))));
}

function parseJsonObject(rawText: string): Record<string, unknown> | null {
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

/**
 * Deterministic offline OCR adapter for local dev & Phase Gate testing.
 * Receives ONLY post-mask bytes and sanitized hint text.
 */
export class LocalDeterministicOCRAdapter implements OCRAdapter {
  async extractHandwriting(params: {
    maskedBytes: Uint8Array;
    mimeType: string;
    hintText?: string;
  }): Promise<{ text: string; confidenceScore: number; lowConfidenceSpans: string[] }> {
    const raw = (params.hintText ?? '').trim();
    if (!raw) {
      return {
        text: `[OCR Extracted ${params.maskedBytes.length} bytes (${params.mimeType})]`,
        confidenceScore: 0.72,
        lowConfidenceSpans: ['unclear handwriting margin'],
      };
    }
    const uncertainMatches = raw.match(/\[unclear:[^\]]+\]|\?\?\?/gi) ?? [];
    const confidenceScore = uncertainMatches.length > 0 ? 0.64 : 0.89;
    return {
      text: raw,
      confidenceScore,
      lowConfidenceSpans: uncertainMatches,
    };
  }
}

/**
 * Deterministic offline Speech-to-Text adapter for Speaking Response / audio uploads.
 */
export class LocalDeterministicSTTAdapter implements STTAdapter {
  async transcribeAudio(params: {
    audioBytes: Uint8Array;
    mimeType: string;
    language: 'en' | 'id' | 'bilingual';
    hintText?: string;
  }): Promise<{
    transcript: string;
    confidenceScore: number;
    segments: Array<{ startSec: number; endSec: number; text: string }>;
  }> {
    const transcript =
      (params.hintText ?? '').trim() ||
      `[STT ${params.language} audio ${params.audioBytes.length} bytes]`;
    const words = transcript.split(/\s+/).filter(Boolean);
    const confidenceScore = words.length >= 6 ? 0.86 : 0.68;
    return {
      transcript,
      confidenceScore,
      segments: [
        {
          startSec: 0,
          endSec: Math.max(2, Math.round(words.length * 0.45)),
          text: transcript,
        },
      ],
    };
  }
}

/**
 * Vision-based OCR adapter over BYOK HTTP APIs (Gemini, OpenAI-compatible, Anthropic)
 * with strict PII header suppression instructions and deterministic local fallback.
 */
export class ByokHttpOCRAdapter implements OCRAdapter {
  private readonly fallback = new LocalDeterministicOCRAdapter();

  constructor(private readonly config: ByokProviderRuntimeConfig) {}

  async extractHandwriting(params: {
    maskedBytes: Uint8Array;
    mimeType: string;
    hintText?: string;
  }): Promise<{ text: string; confidenceScore: number; lowConfidenceSpans: string[] }> {
    if (!params.mimeType.toLowerCase().startsWith('image/') || params.maskedBytes.length === 0) {
      return this.fallback.extractHandwriting(params);
    }

    const fetchImpl = this.config.fetchImpl ?? ((input, init) => fetch(input, init));
    const timeoutMs = this.config.timeoutMs ?? 20_000;
    const model = this.config.model?.trim() || DEFAULT_OCR_MODELS[this.config.provider];
    const base64 = bytesToBase64(params.maskedBytes);

    const systemPrompt =
      'You are a careful handwriting OCR transcriber for an English class. ' +
      'Transcribe ONLY handwritten student answers. NEVER transcribe student identity headers ' +
      '(Nama, Name, NIS, NISN, Kelas, Class, or phone numbers). ' +
      'Mark unclear handwriting as [unclear: ...]. Use ASCII hyphen - only, never Unicode dashes. ' +
      'Return strictly valid JSON: {"text":"...","confidenceScore":0.9,"lowConfidenceSpans":[]}.';
    const userPrompt = params.hintText?.trim()
      ? `Transcribe the handwritten answers in this image. Sanitized context hint: ${params.hintText.trim()}`
      : 'Transcribe the handwritten answers in this image.';

    try {
      let rawResponseText = '';

      if (this.config.provider === 'gemini') {
        const text = await postGeminiMultimodalWithDiscovery({
          apiKey: this.config.apiKey,
          explicitModel: this.config.model,
          baseUrl: this.config.baseUrl,
          body: {
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  { text: userPrompt },
                  { inlineData: { mimeType: params.mimeType, data: base64 } },
                ],
              },
            ],
            generationConfig: {
              maxOutputTokens: 1200,
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          },
          fetchImpl,
          timeoutMs,
        });
        if (!text) {
          return this.fallback.extractHandwriting(params);
        }
        rawResponseText = text;
      } else if (this.config.provider === 'anthropic') {
        const url = (this.config.baseUrl?.trim() || 'https://api.anthropic.com/v1/messages').replace(/\/+$/, '');
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': this.config.apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 1200,
            system: systemPrompt,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'image',
                    source: {
                      type: 'base64',
                      media_type: params.mimeType,
                      data: base64,
                    },
                  },
                  { type: 'text', text: userPrompt },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          return this.fallback.extractHandwriting(params);
        }
        const data = (await res.json()) as {
          content?: Array<{ type?: string; text?: string }>;
        };
        rawResponseText = data.content?.map((c) => c.text ?? '').join('\n') ?? '';
      } else {
        const defaultEndpoint =
          this.config.provider === 'openrouter'
            ? 'https://openrouter.ai/api/v1/chat/completions'
            : this.config.provider === 'local'
              ? 'http://127.0.0.1:11434/v1/chat/completions'
              : 'https://api.openai.com/v1/chat/completions';
        const url = (this.config.baseUrl?.trim() || defaultEndpoint).replace(/\/+$/, '');
        const headers: Record<string, string> = {
          'content-type': 'application/json',
          authorization: `Bearer ${this.config.apiKey}`,
        };
        if (this.config.provider === 'openrouter') {
          headers['http-referer'] = 'https://app.uussrir.my.id';
          headers['x-title'] = 'Uus Teaching Workspace';
        }
        const res = await fetchImpl(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            max_tokens: 1200,
            temperature: 0.1,
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: [
                  { type: 'text', text: userPrompt },
                  { type: 'image_url', image_url: { url: `data:${params.mimeType};base64,${base64}` } },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          return this.fallback.extractHandwriting(params);
        }
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        rawResponseText = data.choices?.[0]?.message?.content ?? '';
      }

      const parsed = parseJsonObject(rawResponseText);
      if (!parsed || typeof parsed.text !== 'string') {
        return this.fallback.extractHandwriting(params);
      }

      const cleanedText = cleanMultimodalText(parsed.text);
      if (!cleanedText) {
        return this.fallback.extractHandwriting(params);
      }

      const inlineUnclear = cleanedText.match(/\[unclear:[^\]]+\]/gi) ?? [];
      const modelSpans = Array.isArray(parsed.lowConfidenceSpans)
        ? parsed.lowConfidenceSpans
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => cleanMultimodalText(item))
        : [];
      const lowConfidenceSpans = Array.from(new Set([...inlineUnclear, ...modelSpans]));

      return {
        text: cleanedText,
        confidenceScore: clampConfidence(parsed.confidenceScore, lowConfidenceSpans.length > 0 ? 0.72 : 0.9),
        lowConfidenceSpans,
      };
    } catch (err) {
      void err;
      return this.fallback.extractHandwriting(params);
    }
  }
}

/**
 * Speech-to-Text adapter over BYOK HTTP APIs (OpenAI Whisper / local Whisper-compatible / Gemini)
 * with graceful deterministic local fallback.
 */
export class ByokHttpSTTAdapter implements STTAdapter {
  private readonly fallback = new LocalDeterministicSTTAdapter();

  constructor(private readonly config: ByokProviderRuntimeConfig) {}

  async transcribeAudio(params: {
    audioBytes: Uint8Array;
    mimeType: string;
    language: 'en' | 'id' | 'bilingual';
    hintText?: string;
  }): Promise<{
    transcript: string;
    confidenceScore: number;
    segments: Array<{ startSec: number; endSec: number; text: string }>;
  }> {
    if (
      params.audioBytes.length === 0 ||
      this.config.provider === 'anthropic' ||
      this.config.provider === 'openrouter'
    ) {
      return this.fallback.transcribeAudio(params);
    }

    const fetchImpl = this.config.fetchImpl ?? ((input, init) => fetch(input, init));
    const timeoutMs = this.config.timeoutMs ?? 20_000;
    const bytesCopy = new Uint8Array(params.audioBytes);

    try {
      if (this.config.provider === 'openai' || this.config.provider === 'local') {
        const baseRoot = (this.config.baseUrl?.trim() || 'https://api.openai.com/v1')
          .replace(/\/chat\/completions\/?$/, '')
          .replace(/\/+$/, '');
        const endpoint = `${baseRoot}/audio/transcriptions`;
        const ext = params.mimeType.includes('webm')
          ? 'webm'
          : params.mimeType.includes('wav')
            ? 'wav'
            : params.mimeType.includes('ogg')
              ? 'ogg'
              : params.mimeType.includes('mp4') || params.mimeType.includes('m4a')
                ? 'm4a'
                : 'mp3';
        const formData = new FormData();
        formData.append('file', new Blob([bytesCopy], { type: params.mimeType }), `audio.${ext}`);
        formData.append('model', 'whisper-1');
        formData.append('response_format', 'verbose_json');
        if (params.language !== 'bilingual') {
          formData.append('language', params.language);
        }

        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.config.apiKey}`,
          },
          body: formData,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          return this.fallback.transcribeAudio(params);
        }

        const data = (await res.json()) as {
          text?: string;
          segments?: Array<{ start?: number; end?: number; text?: string }>;
        };
        const transcript = cleanMultimodalText(typeof data.text === 'string' ? data.text : '');
        if (!transcript) {
          return this.fallback.transcribeAudio(params);
        }

        const rawSegments = Array.isArray(data.segments) ? data.segments : [];
        const mappedSegments = rawSegments
          .map((seg) => ({
            startSec:
              typeof seg.start === 'number' && Number.isFinite(seg.start)
                ? Math.max(0, Number(seg.start.toFixed(2)))
                : 0,
            endSec:
              typeof seg.end === 'number' && Number.isFinite(seg.end)
                ? Math.max(0, Number(seg.end.toFixed(2)))
                : 0,
            text: cleanMultimodalText(typeof seg.text === 'string' ? seg.text : ''),
          }))
          .filter((seg) => seg.text.length > 0);

        const words = transcript.split(/\s+/).filter(Boolean);
        return {
          transcript,
          confidenceScore: words.length >= 6 ? 0.9 : 0.78,
          segments:
            mappedSegments.length > 0
              ? mappedSegments
              : [{ startSec: 0, endSec: Math.max(2, Math.round(words.length * 0.45)), text: transcript }],
        };
      }

      if (this.config.provider === 'gemini') {
        const base64Audio = bytesToBase64(bytesCopy);
        const prompt =
          `Transcribe this student audio recording accurately (language mode: ${params.language}). ` +
          'Use ASCII hyphen - only, never Unicode dashes. ' +
          'Return strictly valid JSON: {"transcript":"...","confidenceScore":0.9,"segments":[{"startSec":0,"endSec":4,"text":"..."}]}.';

        const rawResponseText = await postGeminiMultimodalWithDiscovery({
          apiKey: this.config.apiKey,
          explicitModel: this.config.model,
          baseUrl: this.config.baseUrl,
          body: {
            contents: [
              {
                role: 'user',
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: params.mimeType, data: base64Audio } },
                ],
              },
            ],
            generationConfig: {
              maxOutputTokens: 1200,
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          },
          fetchImpl,
          timeoutMs,
        });
        if (!rawResponseText) {
          return this.fallback.transcribeAudio(params);
        }
        const parsed = parseJsonObject(rawResponseText);
        if (!parsed || typeof parsed.transcript !== 'string') {
          return this.fallback.transcribeAudio(params);
        }
        const transcript = cleanMultimodalText(parsed.transcript);
        if (!transcript) {
          return this.fallback.transcribeAudio(params);
        }

        const rawSegments = Array.isArray(parsed.segments) ? parsed.segments : [];
        const mappedSegments = rawSegments
          .map((seg) => {
            const item = seg && typeof seg === 'object' ? (seg as Record<string, unknown>) : {};
            const startSec = Number(item.startSec);
            const endSec = Number(item.endSec);
            const text = cleanMultimodalText(typeof item.text === 'string' ? item.text : '');
            return {
              startSec: Number.isFinite(startSec) ? Math.max(0, Number(startSec.toFixed(2))) : 0,
              endSec: Number.isFinite(endSec) ? Math.max(0, Number(endSec.toFixed(2))) : 0,
              text,
            };
          })
          .filter((seg) => seg.text.length > 0);

        const words = transcript.split(/\s+/).filter(Boolean);
        return {
          transcript,
          confidenceScore: clampConfidence(parsed.confidenceScore, 0.9),
          segments:
            mappedSegments.length > 0
              ? mappedSegments
              : [{ startSec: 0, endSec: Math.max(2, Math.round(words.length * 0.45)), text: transcript }],
        };
      }

      return this.fallback.transcribeAudio(params);
    } catch (err) {
      void err;
      return this.fallback.transcribeAudio(params);
    }
  }
}
