import { z } from 'zod';

export const OcrCropBoxSchema = z.object({
  topPct: z.number().min(0).max(50).default(0),
  heightPct: z.number().min(5).max(40).default(18),
});

export const CreateOcrGradingJobSchema = z.object({
  sheetGroupId: z.string().uuid().optional(),
  pageOrder: z.number().int().min(1).max(30).default(1),
  artifactFileId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  gradeItemId: z.string().uuid().optional(),
  privacyMaskEnabled: z.boolean().default(true),
  cropBox: OcrCropBoxSchema.default({ topPct: 0, heightPct: 18 }),
  rawExtractedHint: z.string().max(20000).optional(),
  headerPiiValues: z
    .object({
      studentName: z.string().max(120).optional(),
      studentCode: z.string().max(40).optional(),
    })
    .optional(),
});

export const CreateSttGradingJobSchema = z.object({
  artifactFileId: z.string().uuid(),
  studentId: z.string().uuid().optional(),
  attemptId: z.string().uuid().optional(),
  questionId: z.string().trim().min(1).max(80).optional(),
  gradeItemId: z.string().uuid().optional(),
  language: z.enum(['en', 'id', 'bilingual']).default('en'),
  spokenTranscriptHint: z.string().max(20000).optional(),
});

export const UpdateTranscriptSchema = z.object({
  extractedText: z.string().trim().min(1).max(20000),
});

export const FinalizeGradingJobSchema = z.object({
  score: z.number().min(0).max(1000),
  studentNameSnapshot: z.string().trim().min(2).max(120),
  classNameSnapshot: z.string().trim().min(1).max(60).default('Kelas Aktif'),
  assessmentTitleSnapshot: z.string().trim().min(2).max(200),
  reason: z.string().trim().min(2).max(300).default('Finalisasi penilaian multimodal'),
});

export function computeMultimodalRetentionExpiry(finalizedAt = new Date(), retentionDays = 180): Date {
  return new Date(finalizedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000);
}

/**
 * Redacts/crops header identity region before sending sheet images or text hints
 * to external OCR providers (UU PDP Pasal 56 & PRD 9.3).
 */
export function applyOcrPiiHeaderMask(params: {
  rawBytes: Uint8Array;
  rawText?: string;
  cropBox: { topPct: number; heightPct: number };
  privacyMaskEnabled: boolean;
  headerPiiValues?: { studentName?: string; studentCode?: string };
}): {
  maskedBytes: Uint8Array;
  sanitizedText: string;
  piiMasked: boolean;
  maskedByteRange: [number, number];
} {
  const bytesCopy = new Uint8Array(params.rawBytes);
  const rawText = params.rawText ?? '';

  if (!params.privacyMaskEnabled) {
    return {
      maskedBytes: bytesCopy,
      sanitizedText: rawText,
      piiMasked: false,
      maskedByteRange: [0, 0],
    };
  }

  // Keep magic signature header intact (first 16 bytes) and zero out cropped header data slice
  const headerPreserve = Math.min(16, bytesCopy.length);
  const span = Math.max(0, bytesCopy.length - headerPreserve);
  const start = headerPreserve + Math.floor((params.cropBox.topPct / 100) * span);
  const end = Math.min(
    bytesCopy.length,
    start + Math.floor((params.cropBox.heightPct / 100) * span)
  );
  for (let i = start; i < end; i++) {
    bytesCopy[i] = 0x00;
  }

  // Mask student name / NIS lines in pre-extracted hint text
  let sanitized = rawText
    .replace(/^\s*(?:nama|name|nis|nisn|kelas|class)\s*[:=].*$/gim, '[HEADER_PII_MASKED]')
    .replace(/(?:08|\+62)\d{7,12}/g, '[PHONE_REDACTED]');

  const replaceToken = (val?: string) => {
    const clean = val?.trim();
    if (!clean || clean.length < 3) return;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    sanitized = sanitized.replace(new RegExp(escaped, 'gi'), '[HEADER_PII_MASKED]');
  };
  replaceToken(params.headerPiiValues?.studentName);
  replaceToken(params.headerPiiValues?.studentCode);

  return {
    maskedBytes: bytesCopy,
    sanitizedText: sanitized.trim(),
    piiMasked: true,
    maskedByteRange: [start, end],
  };
}
