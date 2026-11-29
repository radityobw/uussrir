import { z } from 'zod';

export const RpmStandardTypeSchema = z.enum(['standardized', 'custom']);
export type RpmStandardType = z.infer<typeof RpmStandardTypeSchema>;

export const GenerateRpmDraftSchema = z.object({
  topic: z.string().trim().min(3, 'Topik minimal 3 karakter.').max(200),
  gradeLevel: z.enum(['7', '8', '9']).default('8'),
  semester: z.enum(['1', '2']).default('1'),
  className: z.string().trim().min(1).max(40).default('8A'),
  durationMinutes: z.number().int().min(20).max(240).default(80),
  templateId: z.string().uuid().optional(),
});

export const RpmGradeLevelSchema = z.enum(['7', '8', '9']);
export const RpmSemesterSchema = z.enum(['1', '2']);

export const RpmPhaseStageSchema = z.object({
  durationMinutes: z.number().int().min(0).max(360).default(0),
  activities: z.array(z.string().trim().min(1).max(600)).max(30).default([]),
});

export const RpmCustomSectionSchema = z.object({
  heading: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(8000),
});

export const RpmLayoutPresetSchema = z.enum(['deep_learning_full', 'compact_lesson_plan', 'custom_modular']);
export type RpmLayoutPreset = z.infer<typeof RpmLayoutPresetSchema>;

export const RpmSectionKeySchema = z.enum([
  'identity',
  'student_profile',
  'cp_tp',
  'materials',
  'pedagogy',
  'scenario',
  'worksheet',
  'assessment',
  'reflection',
  'custom',
]);
export type RpmSectionKey = z.infer<typeof RpmSectionKeySchema>;

export const RpmSectionBlockSchema = z.object({
  id: z.string().trim().min(1).max(80),
  key: RpmSectionKeySchema,
  title: z.string().trim().min(1).max(160),
  enabled: z.boolean().default(true),
  customBody: z.string().trim().max(8000).optional(),
});
export type RpmSectionBlock = z.infer<typeof RpmSectionBlockSchema>;

export const RpmMeetingScenarioSchema = z.object({
  meetingNumber: z.number().int().min(1).max(40),
  date: z.string().trim().max(40).optional(),
  focusTitle: z.string().trim().max(200).optional().default(''),
  opening: z.array(z.string().trim().min(1).max(600)).max(20).optional().default([]),
  core: z.array(z.string().trim().min(1).max(600)).max(20).optional().default([]),
  closing: z.array(z.string().trim().min(1).max(600)).max(20).optional().default([]),
});
export type RpmMeetingScenario = z.infer<typeof RpmMeetingScenarioSchema>;

export const LkmActivitySchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(200),
  activityType: z
    .enum(['reading', 'vocabulary', 'grammar', 'writing', 'speaking', 'discussion', 'exercise'])
    .default('exercise'),
  instruction: z.string().trim().max(1500).optional().default(''),
  prompts: z.array(z.string().trim().min(1).max(800)).max(30).optional().default([]),
});
export type LkmActivity = z.infer<typeof LkmActivitySchema>;

export const LkmWorksheetSchema = z.object({
  title: z.string().trim().max(200).optional().default('Lembar Kerja Murid (LKM)'),
  subtitle: z.string().trim().max(240).optional().default(''),
  studentIdentityFields: z
    .array(z.string().trim().min(1).max(80))
    .max(8)
    .optional()
    .default(['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal']),
  learningObjectives: z.array(z.string().trim().min(1).max(500)).max(15).optional().default([]),
  materialSummary: z.string().trim().max(6000).optional().default(''),
  instructions: z.string().trim().max(2000).optional().default(''),
  activities: z.array(LkmActivitySchema).max(20).optional().default([]),
  reflectionPrompts: z.array(z.string().trim().min(1).max(500)).max(12).optional().default([]),
  assessmentRubricNote: z.string().trim().max(2000).optional().default(''),
});
export type LkmWorksheet = z.infer<typeof LkmWorksheetSchema>;

export const DEFAULT_RPM_SECTION_BLOCKS: RpmSectionBlock[] = [
  { id: 'blk-identity', key: 'identity', title: 'Identitas Modul Pembelajaran', enabled: true },
  { id: 'blk-profile', key: 'student_profile', title: 'Karakteristik Peserta Didik', enabled: true },
  { id: 'blk-cptp', key: 'cp_tp', title: 'Capaian Pembelajaran (CP) & Tujuan Pembelajaran (TP)', enabled: true },
  { id: 'blk-materials', key: 'materials', title: 'Materi Pembelajaran & Kosakata Inti', enabled: true },
  { id: 'blk-pedagogy', key: 'pedagogy', title: 'Kerangka Praktik Pedagogis & Media', enabled: true },
  { id: 'blk-scenario', key: 'scenario', title: 'Skenario & Pengalaman Belajar', enabled: true },
  { id: 'blk-assessment', key: 'assessment', title: 'Asesmen & Rubrik Penilaian', enabled: true },
  { id: 'blk-reflection', key: 'reflection', title: 'Refleksi Pendidik & Sumber Belajar', enabled: true },
  { id: 'blk-worksheet', key: 'worksheet', title: 'Lampiran Lembar Kerja Murid (LKM)', enabled: false },
];

export const COMPACT_RPM_SECTION_BLOCKS: RpmSectionBlock[] = [
  { id: 'blk-identity', key: 'identity', title: 'Identitas Pertemuan', enabled: true },
  { id: 'blk-cptp', key: 'cp_tp', title: 'Tujuan Pembelajaran', enabled: true },
  { id: 'blk-materials', key: 'materials', title: 'Materi Pembelajaran Inti', enabled: true },
  { id: 'blk-scenario', key: 'scenario', title: 'Skenario Pembelajaran (Pembuka, Inti, Penutup)', enabled: true },
  { id: 'blk-worksheet', key: 'worksheet', title: 'Lembar Kerja Murid (LKM)', enabled: true },
  { id: 'blk-reflection', key: 'reflection', title: 'Refleksi & Tindak Lanjut', enabled: true },
];

export const RpmRichDocumentMetaSchema = z.object({
  paperSize: z.enum(['A4', 'F4', 'Letter']).optional().default('A4'),
  orientation: z.enum(['portrait', 'landscape']).optional().default('portrait'),
  marginPreset: z.enum(['normal', 'narrow', 'moderate', 'wide']).optional().default('normal'),
  headerText: z.string().trim().max(200).optional().default(''),
  footerText: z.string().trim().max(200).optional().default(''),
  showPageNumbers: z.boolean().optional().default(true),
  documentCategory: z
    .enum(['rpm', 'lkm', 'handout', 'letter', 'exam_sheet', 'general'])
    .optional()
    .default('rpm'),
});
export type RpmRichDocumentMeta = z.infer<typeof RpmRichDocumentMetaSchema>;

export const RpmContentSchema = z.object({
  schoolName: z.string().trim().min(2).max(160).optional().default('SMP Negeri 4 Kota Serang'),
  teacherName: z.string().trim().min(2).max(160).optional().default('Uus Sri Rahayuningsih, S.Pd.'),
  academicYear: z.string().trim().min(4).max(32).optional().default('2026/2027'),
  phase: z.string().trim().min(2).max(40).optional().default('Fase D'),
  semester: RpmSemesterSchema.optional().default('1'),
  className: z.string().trim().max(60).optional().default('8A'),
  durationMinutes: z.number().int().min(10).max(600).optional().default(80),
  meetingCount: z.number().int().min(1).max(20).optional().default(1),
  topic: z.string().trim().max(240).optional().default(''),
  studentCharacteristics: z.string().trim().max(3000).optional().default(''),
  cpText: z.string().trim().max(4000).optional().default(''),
  tpList: z.array(z.string().trim().min(1).max(500)).max(25).optional().default([]),
  learningMaterials: z.string().trim().max(5000).optional().default(''),
  graduateProfileDimensions: z.array(z.string().trim().min(1).max(120)).max(12).optional().default([]),
  pedagogicalPractice: z.string().trim().max(3000).optional().default(''),
  learningPartnership: z.string().trim().max(2000).optional().default(''),
  learningEnvironment: z.string().trim().max(2000).optional().default(''),
  digitalTechnology: z.string().trim().max(2000).optional().default(''),
  learningExperience: z
    .object({
      opening: RpmPhaseStageSchema.default({ durationMinutes: 10, activities: [] }),
      core: RpmPhaseStageSchema.default({ durationMinutes: 60, activities: [] }),
      closing: RpmPhaseStageSchema.default({ durationMinutes: 10, activities: [] }),
    })
    .optional()
    .default({
      opening: { durationMinutes: 10, activities: [] },
      core: { durationMinutes: 60, activities: [] },
      closing: { durationMinutes: 10, activities: [] },
    }),
  assessmentPlan: z.string().trim().max(4000).optional().default(''),
  reflection: z.string().trim().max(3000).optional().default(''),
  resources: z.array(z.string().trim().min(1).max(300)).max(30).optional().default([]),
  linkedMaterialIds: z.array(z.string().uuid()).max(30).optional().default([]),
  embeddedImageUrls: z.array(z.string().trim().min(1).max(1000)).max(15).optional().default([]),
  referenceFileId: z.string().uuid().nullable().optional(),
  referenceFileName: z.string().trim().max(260).nullable().optional(),
  referenceFileMime: z.string().trim().max(120).nullable().optional(),
  referenceFileExcerpt: z.string().trim().max(12000).optional(),
  customSections: z.array(RpmCustomSectionSchema).max(20).optional().default([]),
  includeLetterhead: z.boolean().optional().default(true),
  layoutPreset: RpmLayoutPresetSchema.optional(),
  sectionBlocks: z.array(RpmSectionBlockSchema).max(20).optional(),
  meetingRangeLabel: z.string().trim().max(120).optional(),
  scheduledDates: z.array(z.string().trim().max(32)).max(20).optional(),
  meetingScenarios: z.array(RpmMeetingScenarioSchema).max(20).optional(),
  worksheet: LkmWorksheetSchema.optional(),
  editorMode: z.enum(['structured', 'word_processor']).optional(),
  richDocumentHtml: z.string().max(250_000).optional(),
  richDocumentMeta: RpmRichDocumentMetaSchema.optional(),
});

export type RpmContent = z.infer<typeof RpmContentSchema>;

export const CreateCurriculumItemSchema = z.object({
  subject: z.string().trim().min(2).max(80).default('Bahasa Inggris'),
  phase: z.string().trim().min(2).max(40).default('Fase D'),
  gradeLevel: RpmGradeLevelSchema,
  semester: RpmSemesterSchema.default('1'),
  topic: z.string().trim().min(2).max(200),
  cpText: z.string().trim().min(5).max(4000),
  tpList: z.array(z.string().trim().min(2).max(500)).min(1).max(25),
  linkedMaterialIds: z.array(z.string().uuid()).max(30).optional().default([]),
});

export const UpdateCurriculumItemSchema = z.object({
  subject: z.string().trim().min(2).max(80).optional(),
  phase: z.string().trim().min(2).max(40).optional(),
  gradeLevel: RpmGradeLevelSchema.optional(),
  semester: RpmSemesterSchema.optional(),
  topic: z.string().trim().min(2).max(200).optional(),
  cpText: z.string().trim().min(5).max(4000).optional(),
  tpList: z.array(z.string().trim().min(2).max(500)).min(1).max(25).optional(),
  linkedMaterialIds: z.array(z.string().uuid()).max(30).optional(),
});

export const CreateRpmTemplateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  standardType: RpmStandardTypeSchema.default('standardized'),
  description: z.string().trim().max(1000).optional().default(''),
  defaultContent: RpmContentSchema,
});

export const UpdateRpmTemplateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  standardType: RpmStandardTypeSchema.optional(),
  description: z.string().trim().max(1000).optional(),
  defaultContent: RpmContentSchema.partial().optional(),
});

export function validateStandardizedRpmContent(
  standardType: RpmStandardType,
  content: RpmContent
): Array<{ path: (string | number)[]; message: string }> {
  if (standardType !== 'standardized') return [];
  const issues: Array<{ path: (string | number)[]; message: string }> = [];
  if (content.cpText.trim().length < 5) {
    issues.push({
      path: ['content', 'cpText'],
      message: 'RPM Standar wajib menyertakan Capaian Pembelajaran (CP) minimal 5 karakter.',
    });
  }
  if (content.tpList.length < 1) {
    issues.push({
      path: ['content', 'tpList'],
      message: 'RPM Standar wajib menyertakan minimal 1 Tujuan Pembelajaran (TP).',
    });
  }
  if (content.learningExperience.opening.activities.length < 1) {
    issues.push({
      path: ['content', 'learningExperience', 'opening', 'activities'],
      message: 'RPM Standar wajib menyertakan minimal 1 aktivitas Pembuka.',
    });
  }
  if (content.learningExperience.core.activities.length < 1) {
    issues.push({
      path: ['content', 'learningExperience', 'core', 'activities'],
      message: 'RPM Standar wajib menyertakan minimal 1 aktivitas Inti.',
    });
  }
  if (content.learningExperience.closing.activities.length < 1) {
    issues.push({
      path: ['content', 'learningExperience', 'closing', 'activities'],
      message: 'RPM Standar wajib menyertakan minimal 1 aktivitas Penutup.',
    });
  }
  if (content.assessmentPlan.trim().length < 5) {
    issues.push({
      path: ['content', 'assessmentPlan'],
      message: 'RPM Standar wajib menyertakan Rencana Asesmen minimal 5 karakter.',
    });
  }
  return issues;
}

export const CreateRpmSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    subject: z.string().trim().min(2).max(80).default('Bahasa Inggris'),
    gradeLevel: RpmGradeLevelSchema,
    semester: RpmSemesterSchema.default('1'),
    standardType: RpmStandardTypeSchema.default('standardized'),
    folderId: z.string().uuid().nullable().optional().default(null),
    content: RpmContentSchema,
    changeSummary: z.string().trim().max(300).optional().default('Versi awal'),
  })
  .superRefine((val, ctx) => {
    for (const issue of validateStandardizedRpmContent(val.standardType, val.content)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: issue.path,
        message: issue.message,
      });
    }
  });

export const UpdateRpmSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  subject: z.string().trim().min(2).max(80).optional(),
  gradeLevel: RpmGradeLevelSchema.optional(),
  semester: RpmSemesterSchema.optional(),
  standardType: RpmStandardTypeSchema.optional(),
  folderId: z.string().uuid().nullable().optional(),
  content: RpmContentSchema.partial().optional(),
  changeSummary: z.string().trim().max(300).optional().default('Pembaruan RPM'),
});

export const DuplicateRpmSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  gradeLevel: RpmGradeLevelSchema.optional(),
  semester: RpmSemesterSchema.optional(),
  className: z.string().trim().min(1).max(60).optional(),
});

function parseIpv4Octets(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

/**
 * Checks whether a hostname targets loopback, RFC1918 private space, link-local,
 * cloud metadata, or local internal DNS names (TM-10 Anti-SSRF).
 */
export function isPrivateOrBlockedHost(rawHostname: string): boolean {
  const normalized = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!normalized) return true;

  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized === 'metadata' ||
    normalized === 'metadata.google.internal' ||
    normalized === '0.0.0.0' ||
    normalized === '::' ||
    normalized === '::1'
  ) {
    return true;
  }

  // Integer or hexadecimal IP representations (e.g. 2130706433 or 0x7f000001)
  if (/^\d+$/.test(normalized) || /^0x[0-9a-f]+$/i.test(normalized)) {
    return true;
  }

  // IPv6 private/link-local/mapped ranges
  if (normalized.includes(':')) {
    if (
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('::ffff:')
    ) {
      return true;
    }
    return true;
  }

  const ipv4 = parseIpv4Octets(normalized);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  return false;
}

/**
 * Enforces an explicit HTTPS allowlist plus relative `/assets/` paths so PDF/DOCX/HTML
 * rendering cannot trigger Server-Side Request Forgery (TM-10).
 */
export function validateSafeAssetUrl(
  rawUrl: string,
  trustedAssetBaseUrl?: string
): { safe: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { safe: false, reason: 'URL aset tidak boleh kosong.' };
  }
  if (/[\u0000-\u001f]/.test(trimmed)) {
    return { safe: false, reason: 'URL mengandung karakter kontrol tidak sah.' };
  }

  // Allow workspace static local SVG/asset or signed local-storage paths without traversal
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/api/v1/local-storage/')) {
    if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.startsWith('//')) {
      return { safe: false, reason: 'Path relatif mengandung traversal terlarang.' };
    }
    return { safe: true };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { safe: false, reason: `Format URL tidak valid atau relatif non-/assets/: ${trimmed}` };
  }

  if (parsed.protocol !== 'https:') {
    return { safe: false, reason: `Skema ${parsed.protocol} ditolak; hanya HTTPS yang diizinkan.` };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, reason: 'Kredensial tertanam di URL ditolak.' };
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { safe: false, reason: `Host internal/privat/metadata "${parsed.hostname}" diblokir.` };
  }

  const allowedOrigins = new Set<string>(['https://files.uussrir.my.id']);
  if (trustedAssetBaseUrl) {
    try {
      const trusted = new URL(trustedAssetBaseUrl);
      if (trusted.protocol === 'https:' && !isPrivateOrBlockedHost(trusted.hostname)) {
        allowedOrigins.add(trusted.origin);
      }
    } catch {
      // Ignore malformed optional config base URL
    }
  }

  if (!allowedOrigins.has(parsed.origin)) {
    return {
      safe: false,
      reason: `Origin ${parsed.origin} berada di luar daftar domain aset resmi yang diizinkan.`,
    };
  }

  return { safe: true };
}

function extractCandidateUrlsFromText(text: string): string[] {
  const found: string[] = [];
  const patterns = [
    /<img\b[^>]*\bsrc\s*=\s*["']?([^"'\s>]+)/gi,
    /<iframe\b[^>]*\bsrc\s*=\s*["']?([^"'\s>]+)/gi,
    /<link\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)/gi,
    /url\(\s*["']?([^"')]+?)["']?\s*\)/gi,
    /!\[[^\]]*]\(([^)]+)\)/gi,
    /\b(?:file|gopher|javascript):[^\s"'<>)]+/gi,
    /\bhttps?:\/\/(?:localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|169\.254\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|0\.0\.0\.0)[^\s"'<>)]*/gi,
  ];

  for (const regex of patterns) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const candidate = (match[1] ?? match[0] ?? '').trim();
      if (candidate) found.push(candidate);
    }
  }

  return found;
}

/**
 * Scans all RPM structured fields and embedded image arrays for SSRF targets.
 */
export function scanRpmContentForSsrf(
  content: RpmContent,
  trustedAssetBaseUrl?: string
): { safe: boolean; blockedUrls: Array<{ url: string; reason: string }> } {
  const blockedUrls: Array<{ url: string; reason: string }> = [];
  const seen = new Set<string>();

  const checkUrl = (url: string) => {
    const res = validateSafeAssetUrl(url, trustedAssetBaseUrl);
    if (!res.safe && !seen.has(url)) {
      seen.add(url);
      blockedUrls.push({ url, reason: res.reason ?? 'URL tidak diizinkan.' });
    }
  };

  for (const imgUrl of content.embeddedImageUrls ?? []) {
    checkUrl(imgUrl);
  }

  const textCorpus: string[] = [
    content.topic ?? '',
    content.studentCharacteristics ?? '',
    content.cpText ?? '',
    ...(content.tpList ?? []),
    content.learningMaterials ?? '',
    content.pedagogicalPractice ?? '',
    content.learningPartnership ?? '',
    content.learningEnvironment ?? '',
    content.digitalTechnology ?? '',
    ...(content.learningExperience?.opening.activities ?? []),
    ...(content.learningExperience?.core.activities ?? []),
    ...(content.learningExperience?.closing.activities ?? []),
    content.assessmentPlan ?? '',
    content.reflection ?? '',
    ...(content.resources ?? []),
    ...(content.customSections ?? []).flatMap((sec) => [sec.heading, sec.body]),
    content.richDocumentHtml ?? '',
  ];

  for (const fieldText of textCorpus) {
    if (!fieldText) continue;
    for (const candidate of extractCandidateUrlsFromText(fieldText)) {
      checkUrl(candidate);
    }
  }

  return {
    safe: blockedUrls.length === 0,
    blockedUrls,
  };
}

const SAFE_WORD_TAGS = new Set<string>([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'div', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'sub', 'sup', 'span', 'blockquote',
  'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'img', 'a',
]);

const SAFE_CSS_PROPS = new Set<string>([
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration',
  'color', 'background-color', 'background', 'text-align', 'line-height',
  'margin', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
  'padding', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right',
  'border', 'border-top', 'border-bottom', 'border-left', 'border-right', 'border-collapse',
  'width', 'max-width', 'vertical-align', 'page-break-after', 'break-after',
]);

function filterSafeInlineStyle(rawStyle: string): string {
  const safeParts: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const idx = decl.indexOf(':');
    if (idx <= 0) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!SAFE_CSS_PROPS.has(prop)) continue;
    const valLower = val.toLowerCase();
    if (
      valLower.includes('expression(') ||
      valLower.includes('javascript:') ||
      valLower.includes('vbscript:') ||
      valLower.includes('url(') ||
      val.length > 160
    ) {
      continue;
    }
    safeParts.push(`${prop}: ${val.replace(/["<>]/g, '')}`);
  }
  return safeParts.join('; ');
}

function isSafeImgSrc(rawUrl: string, trustedAssetBaseUrl?: string): boolean {
  const val = rawUrl.trim();
  if (!val) return false;
  if (val.startsWith('/assets/') || val.startsWith('/api/v1/local-storage/')) return true;
  return validateSafeAssetUrl(val, trustedAssetBaseUrl).safe;
}

function isSafeHref(rawHref: string): boolean {
  const val = rawHref.trim();
  if (!val) return false;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' && !isPrivateOrBlockedHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Sanitizes rich Word Processor HTML by removing active scripts, handlers, SVGs,
 * unsafe schemes, and non-allowlisted tags while keeping Word formatting, tables,
 * alignment, fonts, colors, page breaks, and allowlisted images/links.
 */
export function sanitizeRichDocumentHtml(rawHtml: string, trustedAssetBaseUrl?: string): string {
  if (!rawHtml) return '';
  let cleaned = rawHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|form|input|textarea|button|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|form|input|textarea|button|meta|link|base)\b[^>]*\/?>/gi, '');

  cleaned = cleaned.replace(/<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>/g, (_full, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!SAFE_WORD_TAGS.has(tag)) return '';
    if (slash === '/') return `</${tag}>`;

    const attrsOut: string[] = [];
    const attrRegex = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m: RegExpExecArray | null;
    while ((m = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = m[1].toLowerCase();
      const attrVal = m[2] ?? m[3] ?? m[4] ?? '';
      if (attrName.startsWith('on')) continue;

      if (attrName === 'style') {
        const filteredStyle = filterSafeInlineStyle(attrVal);
        if (filteredStyle) attrsOut.push(`style="${filteredStyle}"`);
      } else if (attrName === 'data-page-break' && (attrVal === '1' || attrVal === 'true')) {
        attrsOut.push('data-page-break="1"');
      } else if (attrName === 'align' && /^(left|center|right|justify)$/i.test(attrVal)) {
        attrsOut.push(`align="${attrVal.toLowerCase()}"`);
      } else if ((tag === 'td' || tag === 'th') && (attrName === 'colspan' || attrName === 'rowspan')) {
        const num = Number(attrVal);
        if (Number.isInteger(num) && num >= 1 && num <= 20) {
          attrsOut.push(`${attrName}="${num}"`);
        }
      } else if (tag === 'img' && attrName === 'src') {
        if (isSafeImgSrc(attrVal, trustedAssetBaseUrl)) {
          attrsOut.push(`src="${attrVal.replace(/"/g, '&quot;')}"`);
        }
      } else if (tag === 'img' && attrName === 'alt') {
        attrsOut.push(`alt="${attrVal.replace(/["<>]/g, '').slice(0, 200)}"`);
      } else if (tag === 'a' && attrName === 'href') {
        if (isSafeHref(attrVal)) {
          attrsOut.push(`href="${attrVal.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer"`);
        }
      }
    }

    if (tag === 'img' && !attrsOut.some((a) => a.startsWith('src='))) {
      return '';
    }
    if (tag === 'br' || tag === 'hr' || tag === 'img') {
      return `<${tag}${attrsOut.length > 0 ? ' ' + attrsOut.join(' ') : ''} />`;
    }
    return `<${tag}${attrsOut.length > 0 ? ' ' + attrsOut.join(' ') : ''}>`;
  });

  return cleaned.trim().slice(0, 250_000);
}
