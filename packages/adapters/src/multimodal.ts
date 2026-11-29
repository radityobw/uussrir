import type { OCRAdapter, STTAdapter } from './interfaces.js';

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
