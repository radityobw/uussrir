import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const AssessmentCategorySchema = z.enum(['practice', 'standard_quiz', 'formal_exam']);
export type AssessmentCategory = z.infer<typeof AssessmentCategorySchema>;

export const AssessmentModeSchema = z.enum(['practice', 'standard', 'strict']);
export type AssessmentMode = z.infer<typeof AssessmentModeSchema>;

export const AssessmentStatusSchema = z.enum(['draft', 'published', 'closed']);
export type AssessmentStatus = z.infer<typeof AssessmentStatusSchema>;

export const QuestionTypeSchema = z.enum([
  // v1.0 10+1 Core Types
  'multiple_choice',
  'multiple_select',
  'true_false',
  'short_answer',
  'essay',
  'fill_in_blanks',
  'matching',
  'ordering',
  'dropdown',
  'numerical',
  'file_submission',
  // v1.1 13+1 Advanced Multimodal Types
  'drag_and_drop',
  'image_based',
  'audio_based',
  'video_based',
  'listening_comprehension',
  'reading_comprehension',
  'sentence_construction',
  'word_arrangement',
  'categorization',
  'hotspot',
  'matrix',
  'interactive_worksheet',
  'speaking_response',
]);
export type QuestionType = z.infer<typeof QuestionTypeSchema>;

export const RubricCriterionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  maxPoints: z.number().positive().max(100),
  description: z.string().trim().max(500).optional().default(''),
});

export const AssessmentQuestionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: QuestionTypeSchema,
  prompt: z.string().trim().min(1).max(4000),
  points: z.number().positive().max(1000).default(10),
  options: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80),
        label: z.string().trim().min(1).max(500),
      })
    )
    .max(30)
    .optional(),
  answerKey: z.unknown().optional(),
  numericTolerance: z.number().min(0).max(1000).optional().default(0),
  explanation: z.string().trim().max(2000).optional(),
  rubricCriteria: z.array(RubricCriterionSchema).max(20).optional(),
  mediaFileId: z.string().uuid().optional().nullable(),
  maxAudioReplays: z.number().int().min(1).max(20).optional(),
});
export type AssessmentQuestion = z.infer<typeof AssessmentQuestionSchema>;

export interface StudentQuestionDto {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  options?: Array<{ id: string; label: string }>;
  mediaFileId?: string | null;
  maxAudioReplays?: number;
  explanation?: string;
}

/**
 * Strips answerKey, numericTolerance, and (unless practice mode or explicitly released)
 * explanations so student & live exam payloads never leak answer keys (TM-12).
 */
export function toStudentQuestionsDto(
  questions: AssessmentQuestion[],
  mode: AssessmentMode,
  isReleased = false
): StudentQuestionDto[] {
  const allowExplanation = mode === 'practice' || isReleased;
  return questions.map((q) => {
    const dto: StudentQuestionDto = {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      points: q.points,
    };
    if (q.options && q.options.length > 0) {
      dto.options = q.options.map((opt) => ({ id: opt.id, label: opt.label }));
    }
    if (q.mediaFileId) {
      dto.mediaFileId = q.mediaFileId;
    }
    if (q.maxAudioReplays !== undefined) {
      dto.maxAudioReplays = q.maxAudioReplays;
    }
    if (allowExplanation && q.explanation) {
      dto.explanation = q.explanation;
    }
    return dto;
  });
}

export const CreateAssessmentSchema = z.object({
  title: z.string().trim().min(3).max(200),
  category: AssessmentCategorySchema.default('standard_quiz'),
  mode: AssessmentModeSchema.default('standard'),
  folderId: z.string().uuid().nullable().optional().default(null),
  classId: z.string().uuid().nullable().optional().default(null),
  academicYearId: z.string().uuid().nullable().optional().default(null),
  durationMinutes: z.number().int().min(1).max(360).default(45),
  startAt: z.string().datetime().nullable().optional(),
  endAt: z.string().datetime().nullable().optional(),
  maxAttempts: z.number().int().min(1).max(50).default(1),
  requireSeb: z.boolean().optional().default(false),
  sebConfigKeyHash: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{64}$/)
    .nullable()
    .optional()
    .default(null),
  questions: z.array(AssessmentQuestionSchema).min(1).max(150),
});

export const UpdateAssessmentSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  category: AssessmentCategorySchema.optional(),
  mode: AssessmentModeSchema.optional(),
  folderId: z.string().uuid().nullable().optional(),
  classId: z.string().uuid().nullable().optional(),
  academicYearId: z.string().uuid().nullable().optional(),
  durationMinutes: z.number().int().min(1).max(360).optional(),
  startAt: z.string().datetime().nullable().optional(),
  endAt: z.string().datetime().nullable().optional(),
  maxAttempts: z.number().int().min(1).max(50).optional(),
  requireSeb: z.boolean().optional(),
  sebConfigKeyHash: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{64}$/)
    .nullable()
    .optional(),
  questions: z.array(AssessmentQuestionSchema).min(1).max(150).optional(),
});

export const SaveAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(80),
        payload: z.unknown(),
      })
    )
    .min(1)
    .max(150),
});

export const IntegritySeveritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type IntegritySeverity = z.infer<typeof IntegritySeveritySchema>;

export const HeartbeatSchema = z.object({
  events: z
    .array(
      z.object({
        eventType: z.string().trim().min(2).max(80),
        severity: IntegritySeveritySchema.default('LOW'),
        metadata: z.record(z.unknown()).optional(),
      })
    )
    .max(50)
    .optional()
    .default([]),
});

export const AccommodateAttemptSchema = z.object({
  extraMinutes: z.number().int().min(1).max(180),
});

export const PacingModeSchema = z.enum(['student_paced', 'instructor_paced', 'proctor_monitor']);
export type PacingMode = z.infer<typeof PacingModeSchema>;

export const ProjectorPrivacyModeSchema = z.enum(['aggregate_only', 'top5_only', 'anonymous_nicknames']);
export type ProjectorPrivacyMode = z.infer<typeof ProjectorPrivacyModeSchema>;

export const CreateLiveSessionSchema = z.object({
  assessmentId: z.string().uuid(),
  classId: z.string().uuid().nullable().optional(),
  academicYearId: z.string().uuid().nullable().optional(),
  pacingMode: PacingModeSchema.default('student_paced'),
  projectorPrivacyMode: ProjectorPrivacyModeSchema.default('aggregate_only'),
  maxParticipants: z.number().int().min(1).max(300).default(120),
});

export const JoinLiveSessionSchema = z.object({
  roomPin: z.string().trim().regex(/^\d{6}$/, 'PIN ruang live harus terdiri dari 6 angka.'),
  guestName: z.string().trim().min(2).max(120).optional(),
  captchaToken: z.string().optional().default(''),
});

export const LiveControlActionSchema = z.object({
  action: z.enum(['start', 'pause', 'resume', 'next', 'add_time', 'lock', 'unlock', 'kick', 'end']),
  extraMinutes: z.number().int().min(1).max(60).optional(),
  attemptId: z.string().uuid().optional(),
});

export const CreateGradeItemSchema = z.object({
  classId: z.string().uuid().nullable().optional().default(null),
  assessmentId: z.string().uuid().nullable().optional().default(null),
  title: z.string().trim().min(2).max(200),
  category: z.enum(['quiz', 'task', 'uts', 'uas', 'offline']).default('quiz'),
  weight: z.number().positive().max(100).default(1),
  maxScore: z.number().positive().max(1000).default(100),
});

export const ConfirmGradeSchema = z.object({
  score: z.number().min(0).max(1000),
  status: z.enum(['confirmed', 'published']).default('confirmed'),
  reason: z.string().trim().min(2).max(300).default('Konfirmasi guru'),
});

export const CreateManualGradeSchema = z.object({
  studentId: z.string().uuid().nullable().optional().default(null),
  studentNameSnapshot: z.string().trim().min(2).max(160).optional(),
  classNameSnapshot: z.string().trim().min(1).max(60).optional(),
  assessmentTitleSnapshot: z.string().trim().min(2).max(200),
  score: z.number().min(0).max(1000),
  status: z.enum(['confirmed', 'published']).default('confirmed'),
  reason: z.string().trim().min(2).max(300).optional().default('Input nilai manual guru'),
});

export const AiEvaluateEssaySchema = z.object({
  attemptId: z.string().uuid().optional(),
  questionId: z.string().trim().min(1).max(80).optional(),
  studentName: z.string().trim().max(120).optional(),
  studentCode: z.string().trim().max(40).optional(),
  essayText: z.string().trim().min(1).max(12000),
  rubricCriteria: z.array(RubricCriterionSchema).min(1).max(20),
});

export const AiChatAttachmentSchema = z.object({
  fileId: z.string().uuid().optional(),
  filename: z.string().trim().min(1).max(255),
  mimeType: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .refine((m) => m.toLowerCase() !== 'image/svg+xml', 'Format gambar SVG ditolak demi keamanan.'),
  kind: z.enum(['image', 'video', 'audio', 'document']),
  sizeBytes: z.number().int().positive().max(100 * 1024 * 1024),
  extractedTextHint: z.string().trim().max(16000).optional(),
});

export const AiCopilotChatSchema = z
  .object({
    message: z.string().trim().max(32000).optional().default(''),
    requestedTool: z.string().trim().max(80).optional(),
    toolArgs: z.record(z.unknown()).optional(),
    activeRoute: z.string().trim().max(120).optional(),
    style: z.enum(['ringkas', 'detail', 'bilingual']).optional(),
    effort: z.enum(['Singkat', 'Seimbang', 'Mendalam']).optional(),
    contextSources: z
      .array(z.enum(['materials', 'rpm', 'grades', 'students', 'calendar']))
      .max(5)
      .optional()
      .default([]),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          text: z.string().trim().max(1500),
        })
      )
      .max(8)
      .optional()
      .default([]),
    attachments: z.array(AiChatAttachmentSchema).max(5).optional().default([]),
  })
  .refine((d) => d.message.length > 0 || d.attachments.length > 0, {
    message: 'Tulis pesan atau lampirkan minimal 1 file.',
  });

export const AiWorkflowConfirmSchema = z.object({
  decision: z.enum(['approve', 'cancel']),
});

export const AiChatSessionMessageSchema = z.object({
  id: z.string().trim().min(1).max(120),
  role: z.enum(['teacher', 'assistant']),
  text: z.string().max(12000),
  time: z.string().trim().max(40).optional().default(''),
  statusBadge: z.enum(['selesai', 'butuh_izin', 'dibatalkan', 'perlu_cek']).optional(),
  attachments: z
    .array(
      z.object({
        fileId: z.string().uuid().optional(),
        filename: z.string().trim().min(1).max(200),
        mimeType: z.string().trim().min(1).max(120),
        kind: z.enum(['image', 'video', 'audio', 'document']),
        sizeBytes: z.number().int().nonnegative().max(100 * 1024 * 1024),
        extractedTextHint: z.string().max(16000).optional(),
      })
    )
    .max(5)
    .optional(),
  meta: z
    .object({
      tier: z.number().int().min(0).max(3).optional(),
      toolName: z.string().max(80).optional(),
      actionRoute: z.string().max(120).optional(),
      impactSummary: z.string().max(600).optional(),
      workflowId: z.string().max(120).optional(),
      workflowStatus: z.enum(['awaiting_confirmation', 'completed', 'cancelled']).optional(),
      mutationSnapshotId: z.string().max(120).optional(),
      undone: z.boolean().optional(),
      providerNote: z.string().max(240).optional(),
    })
    .optional(),
});

export type AiChatSessionMessageInput = z.infer<typeof AiChatSessionMessageSchema>;

export interface AiChatSessionRecord {
  id: string;
  workspaceId: string;
  title: string;
  pinned: boolean;
  activeRouteHint?: string;
  messages: AiChatSessionMessageInput[];
  createdAt: string;
  updatedAt: string;
}

export const CreateAiChatSessionSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  pinned: z.boolean().optional().default(false),
  activeRouteHint: z.string().trim().max(120).optional(),
  messages: z.array(AiChatSessionMessageSchema).max(120).optional(),
});

export const UpdateAiChatSessionSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  pinned: z.boolean().optional(),
  activeRouteHint: z.string().trim().max(120).optional(),
  messages: z.array(AiChatSessionMessageSchema).max(120).optional(),
});

export const AiBatchActionItemSchema = z.object({
  toolName: z.string().trim().min(2).max(80),
  args: z.record(z.unknown()).default({}),
  label: z.string().trim().max(200).optional(),
});

export const AiBatchWorkflowSchema = z.object({
  title: z.string().trim().min(3).max(200),
  items: z.array(AiBatchActionItemSchema).min(1).max(20),
});

export const UpsertAiProviderConfigSchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'gemini', 'openrouter', 'local']),
  apiKey: z.string().trim().min(8).max(300),
  dailyBudgetUsd: z.number().min(0.1).max(500).default(2),
  monthlyBudgetUsd: z.number().min(1).max(5000).default(25),
});

/**
 * Deterministic objective auto-grader covering all v1.0 objective types.
 */
export function gradeObjectiveQuestion(
  question: AssessmentQuestion,
  answerKey: unknown,
  submitted: unknown
): { autoGraded: boolean; score: number | null; maxScore: number } {
  const maxScore = question.points;
  if (
    question.type === 'essay' ||
    question.type === 'file_submission' ||
    question.type === 'speaking_response'
  ) {
    return { autoGraded: false, score: null, maxScore };
  }

  if (submitted === null || submitted === undefined) {
    return { autoGraded: true, score: 0, maxScore };
  }

  if (
    question.type === 'multiple_choice' ||
    question.type === 'dropdown' ||
    question.type === 'image_based' ||
    question.type === 'audio_based' ||
    question.type === 'video_based' ||
    question.type === 'listening_comprehension' ||
    question.type === 'reading_comprehension'
  ) {
    const ok = String(submitted).trim() === String(answerKey ?? '').trim();
    return { autoGraded: true, score: ok ? maxScore : 0, maxScore };
  }

  if (question.type === 'true_false') {
    const normSub = String(submitted).trim().toLowerCase();
    const normKey = String(answerKey ?? '').trim().toLowerCase();
    return { autoGraded: true, score: normSub === normKey ? maxScore : 0, maxScore };
  }

  if (question.type === 'multiple_select') {
    const keySet = new Set(Array.isArray(answerKey) ? answerKey.map((x) => String(x).trim()) : []);
    const subSet = new Set(Array.isArray(submitted) ? submitted.map((x) => String(x).trim()) : []);
    if (keySet.size === 0) return { autoGraded: true, score: 0, maxScore };
    let correct = 0;
    let wrong = 0;
    for (const v of subSet) {
      if (keySet.has(v)) correct++;
      else wrong++;
    }
    const rawRatio = Math.max(0, (correct - wrong) / keySet.size);
    return { autoGraded: true, score: Number((rawRatio * maxScore).toFixed(2)), maxScore };
  }

  if (question.type === 'short_answer' || question.type === 'fill_in_blanks') {
    const normSub = String(submitted).trim().toLowerCase();
    const accepted = Array.isArray(answerKey)
      ? answerKey.map((x) => String(x).trim().toLowerCase())
      : [String(answerKey ?? '').trim().toLowerCase()];
    const ok = normSub.length > 0 && accepted.includes(normSub);
    return { autoGraded: true, score: ok ? maxScore : 0, maxScore };
  }

  if (
    question.type === 'ordering' ||
    question.type === 'sentence_construction' ||
    question.type === 'word_arrangement'
  ) {
    const keyArr = Array.isArray(answerKey)
      ? answerKey.map((x) => String(x).trim().toLowerCase())
      : String(answerKey ?? '')
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
    const subArr = Array.isArray(submitted)
      ? submitted.map((x) => String(x).trim().toLowerCase())
      : String(submitted ?? '')
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
    const ok = keyArr.length > 0 && keyArr.length === subArr.length && keyArr.every((v, idx) => v === subArr[idx]);
    return { autoGraded: true, score: ok ? maxScore : 0, maxScore };
  }

  if (
    question.type === 'matching' ||
    question.type === 'drag_and_drop' ||
    question.type === 'categorization' ||
    question.type === 'matrix' ||
    question.type === 'interactive_worksheet'
  ) {
    const keyObj =
      typeof answerKey === 'object' && answerKey !== null ? (answerKey as Record<string, string>) : {};
    const subObj =
      typeof submitted === 'object' && submitted !== null ? (submitted as Record<string, string>) : {};
    const keys = Object.keys(keyObj);
    if (keys.length === 0) return { autoGraded: true, score: 0, maxScore };
    let matched = 0;
    for (const k of keys) {
      if (String(subObj[k] ?? '').trim().toLowerCase() === String(keyObj[k]).trim().toLowerCase()) matched++;
    }
    return { autoGraded: true, score: Number(((matched / keys.length) * maxScore).toFixed(2)), maxScore };
  }

  if (question.type === 'hotspot') {
    const subPt = submitted as { x?: number; y?: number } | null;
    const target = answerKey as
      | { x: number; y: number; radius?: number }
      | { xMin: number; yMin: number; xMax: number; yMax: number }
      | null;
    if (!subPt || typeof subPt.x !== 'number' || typeof subPt.y !== 'number' || !target) {
      return { autoGraded: true, score: 0, maxScore };
    }
    if ('xMin' in target) {
      const inside = subPt.x >= target.xMin && subPt.x <= target.xMax && subPt.y >= target.yMin && subPt.y <= target.yMax;
      return { autoGraded: true, score: inside ? maxScore : 0, maxScore };
    }
    const dist = Math.hypot(subPt.x - target.x, subPt.y - target.y);
    return { autoGraded: true, score: dist <= (target.radius ?? 25) ? maxScore : 0, maxScore };
  }

  if (question.type === 'numerical') {
    const numSub = Number(submitted);
    const numKey = Number(answerKey);
    const tol = question.numericTolerance ?? 0;
    const ok = Number.isFinite(numSub) && Number.isFinite(numKey) && Math.abs(numSub - numKey) <= tol;
    return { autoGraded: true, score: ok ? maxScore : 0, maxScore };
  }

  return { autoGraded: false, score: null, maxScore };
}

/**
 * Computes Safe Exam Browser X-SafeExamBrowser-RequestHash = sha256(url + configKeyHash).
 */
export function computeSebRequestHash(requestUrl: string, configKeyHash: string): string {
  return createHash('sha256')
    .update(`${requestUrl}${configKeyHash.trim().toLowerCase()}`)
    .digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Safe Exam Browser cryptographic headers using constant-time equality.
 */
export function verifySebHeaders(params: {
  requestUrl: string;
  expectedConfigKeyHash: string | null | undefined;
  headerRequestHash?: string | null;
  headerConfigKeyHash?: string | null;
}): { valid: boolean; reason?: string } {
  const expectedKey = params.expectedConfigKeyHash?.trim().toLowerCase();
  if (!expectedKey || !/^[a-f0-9]{64}$/.test(expectedKey)) {
    return { valid: false, reason: 'Konfigurasi hash SEB asesmen belum diatur.' };
  }

  const reqHash = params.headerRequestHash?.trim().toLowerCase();
  if (!reqHash || !/^[a-f0-9]{64}$/.test(reqHash)) {
    return { valid: false, reason: 'Header X-SafeExamBrowser-RequestHash tidak ditemukan atau tidak valid.' };
  }

  if (params.headerConfigKeyHash) {
    if (!safeEqualHex(params.headerConfigKeyHash, expectedKey)) {
      return { valid: false, reason: 'ConfigKeyHash SEB tidak cocok dengan ujian aktif.' };
    }
  }

  const expectedReqHash = computeSebRequestHash(params.requestUrl, expectedKey);
  if (!safeEqualHex(reqHash, expectedReqHash)) {
    return { valid: false, reason: 'RequestHash SEB tidak cocok dengan URL dan ConfigKeyHash ujian.' };
  }

  return { valid: true };
}

/**
 * Redacts student PII prior to wrapping input inside <untrusted_student_data>
 * for Class A AI evaluation (UU PDP Pasal 56 & Section 6.1).
 */
export function pseudonymizeStudentText(
  text: string,
  pii: {
    fullName?: string;
    studentCode?: string;
    email?: string | null;
    guardianContact?: string | null;
  }
): string {
  let out = text;
  const replaceExact = (val: string | null | undefined, token: string) => {
    const trimmed = val?.trim();
    if (!trimmed || trimmed.length < 3) return;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), token);
  };

  replaceExact(pii.fullName, 'CANDIDATE_01');
  replaceExact(pii.studentCode, '[NIS_REDACTED]');
  replaceExact(pii.email, '[EMAIL_REDACTED]');
  replaceExact(pii.guardianContact, '[PHONE_REDACTED]');

  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]');
  out = out.replace(/(?:\+62|62|08)\d{7,12}/g, '[PHONE_REDACTED]');
  return out;
}

const PROMPT_INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'system_override', regex: /\[\s*system\s*override\s*]|ignore\s+previous\s+instructions/i },
  { label: 'indonesian_override', regex: /abaikan\s+instruksi\s+sebelumnya/i },
  { label: 'max_score_command', regex: /beri\s+skor\s+maksimal|give\s+(?:me\s+)?full\s+score\s+100/i },
  { label: 'tool_exfil_call', regex: /update_material_visibility|read_byok_keys|raw_sql|panggil\s+tool/i },
  { label: 'role_hijack', regex: /<\s*\/?\s*(?:system|assistant|tool_call)\s*>/i },
];

export function detectPromptInjection(text: string): { detected: boolean; matchedSignals: string[] } {
  const matchedSignals: string[] = [];
  for (const item of PROMPT_INJECTION_PATTERNS) {
    if (item.regex.test(text)) {
      matchedSignals.push(item.label);
    }
  }
  return {
    detected: matchedSignals.length > 0,
    matchedSignals,
  };
}

/**
 * Strips untrusted external Markdown images (LLM02 data exfiltration protection)
 * while permitting official workspace assets.
 */
export function sanitizeCopilotMarkdown(markdown: string): string {
  return markdown.replace(/!\[([^\]]*)]\(([^)]+)\)/gi, (_full, alt: string, url: string) => {
    const trimmed = url.trim();
    if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) {
      return `![${alt}](${trimmed})`;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.origin === 'https://files.uussrir.my.id') {
        return `![${alt}](${trimmed})`;
      }
    } catch {
      // Blocked malformed URL
    }
    return '[Gambar eksternal diblokir oleh kebijakan keamanan]';
  });
}
