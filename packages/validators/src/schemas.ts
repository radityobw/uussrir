import { z } from 'zod';

export const LoginSchema = z.object({
  identifier: z.string().trim().min(2).max(120),
  password: z.string().min(6).max(200),
  totpCode: z.string().trim().optional(),
});

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(6).max(200),
    newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(200),
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'Kata sandi baru harus berbeda dari kata sandi saat ini.',
    path: ['newPassword'],
  });

export const ResetStudentPasswordSchema = z.object({
  newPassword: z.string().min(6, 'Kata sandi minimal 6 karakter.').max(200).optional(),
});

export const UPLOAD_LIMITS_BYTES = {
  pdf: 25 * 1024 * 1024,
  docx: 25 * 1024 * 1024,
  xlsx: 15 * 1024 * 1024,
  csv: 15 * 1024 * 1024,
  pptx: 50 * 1024 * 1024,
  image: 10 * 1024 * 1024,
  txt: 5 * 1024 * 1024,
  zip: 50 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
  video: 200 * 1024 * 1024,
  public_form: 5 * 1024 * 1024,
} as const;

export type UploadCategory = keyof typeof UPLOAD_LIMITS_BYTES;

const FORBIDDEN_MIMES = new Set(['image/svg+xml', 'text/html', 'application/javascript', 'text/javascript']);

export const UploadInitSchema = z
  .object({
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(120),
    sizeBytes: z.number().int().positive(),
    category: z.enum([
      'pdf',
      'docx',
      'xlsx',
      'csv',
      'pptx',
      'image',
      'txt',
      'zip',
      'audio',
      'video',
      'public_form',
    ]),
  })
  .superRefine((val, ctx) => {
    if (FORBIDDEN_MIMES.has(val.mimeType.toLowerCase()) || val.filename.toLowerCase().endsWith('.svg')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mimeType'],
        message: 'Format SVG/HTML/JS tidak diizinkan demi keamanan Stored XSS',
      });
    }
    const maxBytes = UPLOAD_LIMITS_BYTES[val.category];
    if (val.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sizeBytes'],
        message: `Ukuran file melebihi batas kategori ${val.category} (${maxBytes} byte)`,
      });
    }
  });

export const ConsentGrantSchema = z.object({
  studentId: z.string().uuid(),
  consentType: z.enum(['account_activation', 'voice_assessment', 'cross_border_ai']),
  policyVersion: z.string().min(1).max(32),
  guardianName: z.string().trim().min(2).max(120),
  guardianRelation: z.string().trim().min(2).max(60),
});

/**
 * Active student attempt DTO schema structurally omits answer_key and explanation (TM-12 / ADR-008).
 */
export const StudentAttemptQuestionDtoSchema = z.object({
  id: z.string(),
  prompt: z.string(),
  type: z.string(),
  points: z.number(),
  options: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
});

export const StudentAttemptDtoSchema = z.object({
  attemptId: z.string().uuid(),
  status: z.enum(['in_progress', 'submitted', 'auto_submitted', 'graded']),
  effectiveDeadline: z.string().datetime(),
  questions: z.array(StudentAttemptQuestionDtoSchema),
});

export function computeEffectiveDeadline(params: {
  startedAt: Date;
  durationMinutes: number;
  accommodationMinutes?: number;
  assessmentEndAt?: Date | null;
  graceSeconds?: number;
}): { effectiveDeadline: Date; hardCutoffWithGrace: Date } {
  const totalMinutes = params.durationMinutes + (params.accommodationMinutes ?? 0);
  const byDurationMs = params.startedAt.getTime() + totalMinutes * 60_000;
  const cappedMs = params.assessmentEndAt ? Math.min(byDurationMs, params.assessmentEndAt.getTime()) : byDurationMs;
  const effectiveDeadline = new Date(cappedMs);
  const hardCutoffWithGrace = new Date(cappedMs + (params.graceSeconds ?? 30) * 1000);
  return { effectiveDeadline, hardCutoffWithGrace };
}
