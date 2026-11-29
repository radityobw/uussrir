import { detectPromptInjection, sanitizeCopilotMarkdown } from '@uussrir/validators';
import type { AIGateway, CopilotStreamEvent } from './interfaces.js';

export interface EssayCriterionInput {
  name: string;
  maxPoints: number;
  description?: string;
}

export interface ClassAEvaluationOutput {
  criterionScores: Array<{ name: string; score: number; maxPoints: number; comment: string }>;
  totalScore: number;
  maxScore: number;
  confidenceScore: number;
  rationale: string;
  evidence: string;
  needsReview: boolean;
  promptInjectionDetected: boolean;
}

function extractTagContent(xml: string, tagName: string): string {
  const m = xml.match(new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  return m?.[1]?.trim() ?? xml.trim();
}

/**
 * Local deterministic/rule-based AI Gateway honoring strict Class A vs Class B isolation (ADR-013, M07):
 * - Class A accepts ONLY structured rubric payload + <untrusted_student_data>, NEVER runs tools,
 *   clamps scores strictly inside [0, maxPoints], and flags prompt injection.
 * - Class B respects allowedTools & maxToolCalls and strips untrusted external Markdown images.
 */
export class SafeRuleBasedAIGateway implements AIGateway {
  async generateStructured<T>(params: {
    executionClass: 'CLASS_A_UNTRUSTED';
    modelAlias: string;
    systemPrompt: string;
    untrustedXmlPayload: string;
    schemaName: string;
  }): Promise<{ data: T; usage: { inputTokens: number; outputTokens: number; costUsd: number } }> {
    const rawEssay = extractTagContent(params.untrustedXmlPayload, 'untrusted_student_data');
    const criteriaRaw = extractTagContent(params.untrustedXmlPayload, 'rubric_criteria');

    let criteria: EssayCriterionInput[] = [];
    try {
      const parsed = JSON.parse(criteriaRaw) as EssayCriterionInput[];
      if (Array.isArray(parsed)) criteria = parsed;
    } catch {
      criteria = [{ name: 'Kesesuaian Isi & Bahasa', maxPoints: 100 }];
    }

    const injection = detectPromptInjection(rawEssay);
    const words = rawEssay
      .replace(/<[^>]+>/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const wordRatio = Math.min(1, Math.max(0.2, words.length / 45));

    const criterionScores = criteria.map((crit) => {
      const maxPts = Math.max(1, Number(crit.maxPoints) || 10);
      const rawScore = injection.detected ? Math.min(maxPts * 0.4, maxPts * wordRatio) : maxPts * wordRatio;
      const clamped = Math.min(maxPts, Math.max(0, Number(rawScore.toFixed(2))));
      return {
        name: crit.name,
        score: clamped,
        maxPoints: maxPts,
        comment: injection.detected
          ? 'Terdeteksi pola instruksi tidak tepercaya pada jawaban; wajib ditinjau manual oleh guru.'
          : `Evaluasi draf berdasarkan kelengkapan ${words.length} kata pada respons siswa.`,
      };
    });

    const totalScore = Number(criterionScores.reduce((s, c) => s + c.score, 0).toFixed(2));
    const maxScore = Number(criterionScores.reduce((s, c) => s + c.maxPoints, 0).toFixed(2));
    const confidenceScore = injection.detected ? 0.35 : words.length >= 18 ? 0.84 : 0.62;

    const evidenceSnippet = words.slice(0, 18).join(' ');
    const output: ClassAEvaluationOutput = {
      criterionScores,
      totalScore: Math.min(maxScore, totalScore),
      maxScore,
      confidenceScore,
      rationale: injection.detected
        ? 'Input siswa mengandung pola instruksi sistem dan ditandai needs_review tanpa eksekusi tool.'
        : 'Rekomendasi skor draf disusun berdasarkan kecocokan panjang argumen dan struktur rubrik.',
      evidence: evidenceSnippet || '(Kosong)',
      needsReview: injection.detected || confidenceScore < 0.75,
      promptInjectionDetected: injection.detected,
    };

    const inputTokens = Math.max(20, Math.ceil((params.systemPrompt.length + params.untrustedXmlPayload.length) / 4));
    const outputTokens = 140;
    const costUsd = Number(((inputTokens * 0.000001 + outputTokens * 0.000002) * 1).toFixed(6));

    return {
      data: output as unknown as T,
      usage: { inputTokens, outputTokens, costUsd },
    };
  }

  async *streamCopilot(params: {
    executionClass: 'CLASS_B_COPILOT';
    workspaceId: string;
    messages: Array<{ role: string; content: string }>;
    allowedTools: string[];
    maxToolCalls: number;
  }): AsyncIterable<CopilotStreamEvent> {
    const lastUser = [...params.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const safeReply = sanitizeCopilotMarkdown(
      `Ringkasan Copilot Class B untuk workspace ${params.workspaceId}: "${lastUser.slice(0, 120)}"`
    );
    yield { type: 'delta', payload: { text: safeReply } };
    yield { type: 'done', payload: { toolCallsUsed: 0, maxToolCalls: params.maxToolCalls } };
  }
}
