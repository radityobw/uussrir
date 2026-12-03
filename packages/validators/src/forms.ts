import { z } from 'zod';
import { sanitizeSpreadsheetCell } from './formula.js';

export const FormFieldTypeSchema = z.enum([
  'short_text',
  'long_text',
  'email',
  'phone',
  'number',
  'date',
  'dropdown',
  'radio',
  'checkbox',
  'rating',
  'linear_scale',
  'section',
]);

export type FormFieldType = z.infer<typeof FormFieldTypeSchema>;

export const FieldConditionOperatorSchema = z.enum([
  'equals',
  'not_equals',
  'contains',
  'is_filled',
  'gt',
  'lt',
]);

export const FieldConditionSchema = z.object({
  sourceFieldId: z.string().trim().min(1).max(80),
  operator: FieldConditionOperatorSchema,
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

export type FieldCondition = z.infer<typeof FieldConditionSchema>;

export const FormFieldSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional(),
  type: FormFieldTypeSchema,
  required: z.boolean().default(false),
  placeholder: z.string().max(200).optional(),
  options: z.array(z.string().trim().min(1).max(120)).max(500).optional(),
  points: z.number().min(0).max(1000).optional(),
  answerKey: z.union([z.string().trim().max(500), z.array(z.string().trim().max(200)).max(50)]).optional(),
  visibleWhen: FieldConditionSchema.nullable().optional(),
});

export type FormField = z.infer<typeof FormFieldSchema>;

export const FormPurposeSchema = z.enum([
  'general',
  'survey',
  'feedback',
  'attendance',
  'event',
  'registration',
  'quiz',
]);

export type FormPurpose = z.infer<typeof FormPurposeSchema>;

export const FormSchemaDefinition = z.object({
  description: z.string().trim().max(1000).optional(),
  confirmationMessage: z.string().trim().max(500).optional(),
  fields: z.array(FormFieldSchema).min(1).max(150),
  requireParentalConsent: z.boolean().default(false),
  targetClassId: z.string().uuid().nullable().optional(),
  isQuiz: z.boolean().optional(),
  totalPointsTarget: z.number().positive().max(1000).optional(),
  showScoreAfterSubmit: z.boolean().optional(),
});

export type FormSchemaDef = z.infer<typeof FormSchemaDefinition>;

export const CreateFormSchema = z.object({
  title: z.string().trim().min(2).max(200),
  purpose: FormPurposeSchema.default('general'),
  folderId: z.string().uuid().nullable().optional().default(null),
  status: z.enum(['draft', 'published', 'closed']).default('draft'),
  maxSubmissions: z.number().int().positive().max(50_000).nullable().optional().default(null),
  schema: FormSchemaDefinition,
});

export const UpdateFormSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  purpose: FormPurposeSchema.optional(),
  folderId: z.string().uuid().nullable().optional(),
  status: z.enum(['draft', 'published', 'closed']).optional(),
  maxSubmissions: z.number().int().positive().max(50_000).nullable().optional(),
  schema: FormSchemaDefinition.optional(),
});

export const PublicFormConsentInputSchema = z.object({
  guardianName: z.string().trim().min(2).max(120),
  guardianRelation: z.string().trim().min(2).max(60),
  agreed: z.boolean(),
});

export const PublicFormSubmitSchema = z.object({
  captchaToken: z.string().optional().default(''),
  accessCode: z.string().trim().optional(),
  answers: z.record(z.string(), z.unknown()),
  consent: PublicFormConsentInputSchema.optional(),
});

/**
 * Validates that conditional rules (`visibleWhen`) reference valid field IDs
 * and form a strict Directed Acyclic Graph (no self-loops or cycles).
 */
export function validateFormDag(fields: FormField[]): { valid: boolean; cycle?: string[]; reason?: string } {
  const fieldIds = new Set<string>();
  for (const f of fields) {
    if (fieldIds.has(f.id)) {
      return { valid: false, reason: `ID field duplikat: ${f.id}` };
    }
    fieldIds.add(f.id);
  }

  const adj = new Map<string, string[]>();
  for (const f of fields) {
    if (!f.visibleWhen) continue;
    const src = f.visibleWhen.sourceFieldId;
    if (!fieldIds.has(src)) {
      return {
        valid: false,
        reason: `Kondisi pada field '${f.id}' merujuk field '${src}' yang tidak ada.`,
      };
    }
    if (src === f.id) {
      return {
        valid: false,
        cycle: [f.id, src],
        reason: `Siklus kondisi langsung terdeteksi pada field '${f.id}'.`,
      };
    }
    const deps = adj.get(f.id) ?? [];
    deps.push(src);
    adj.set(f.id, deps);
  }

  // 0 = unvisited, 1 = visiting, 2 = visited
  const state = new Map<string, number>();
  const stack: string[] = [];

  function dfs(node: string): string[] | null {
    state.set(node, 1);
    stack.push(node);
    for (const dep of adj.get(node) ?? []) {
      const s = state.get(dep) ?? 0;
      if (s === 1) {
        const idx = stack.indexOf(dep);
        return [...stack.slice(idx), dep];
      }
      if (s === 0) {
        const found = dfs(dep);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(node, 2);
    return null;
  }

  for (const f of fields) {
    if ((state.get(f.id) ?? 0) === 0) {
      const cycle = dfs(f.id);
      if (cycle) {
        return {
          valid: false,
          cycle,
          reason: `Siklus kondisi melingkar terdeteksi: ${cycle.join(' -> ')}.`,
        };
      }
    }
  }

  return { valid: true };
}

export function evaluateFieldCondition(
  cond: FieldCondition | null | undefined,
  answers: Record<string, unknown>
): boolean {
  if (!cond) return true;
  const raw = answers[cond.sourceFieldId];
  const isEmpty =
    raw === undefined ||
    raw === null ||
    (typeof raw === 'string' && raw.trim() === '') ||
    (Array.isArray(raw) && raw.length === 0);

  switch (cond.operator) {
    case 'is_filled':
      return !isEmpty;
    case 'equals':
      return String(raw ?? '') === String(cond.value ?? '');
    case 'not_equals':
      return String(raw ?? '') !== String(cond.value ?? '');
    case 'contains':
      return String(raw ?? '').toLowerCase().includes(String(cond.value ?? '').toLowerCase());
    case 'gt':
      return !isEmpty && Number(raw) > Number(cond.value ?? 0);
    case 'lt':
      return !isEmpty && Number(raw) < Number(cond.value ?? 0);
    default:
      return true;
  }
}

function isFieldEffectivelyVisible(
  fieldId: string,
  fieldMap: Map<string, FormField>,
  answers: Record<string, unknown>,
  visCache: Map<string, boolean>,
  trail = new Set<string>()
): boolean {
  if (visCache.has(fieldId)) return visCache.get(fieldId) ?? false;
  if (trail.has(fieldId)) return false;
  const field = fieldMap.get(fieldId);
  if (!field) return false;
  if (!field.visibleWhen) {
    visCache.set(fieldId, true);
    return true;
  }
  trail.add(fieldId);
  const parentVisible = isFieldEffectivelyVisible(field.visibleWhen.sourceFieldId, fieldMap, answers, visCache, trail);
  const visible = parentVisible && evaluateFieldCondition(field.visibleWhen, answers);
  visCache.set(fieldId, visible);
  return visible;
}

export function validateSubmissionAgainstForm(
  schema: FormSchemaDef,
  rawAnswers: Record<string, unknown>
):
  | { valid: true; sanitizedAnswers: Record<string, unknown>; visibleFieldIds: string[] }
  | { valid: false; errors: Array<{ field: string; message: string }> } {
  const fieldMap = new Map(schema.fields.map((f) => [f.id, f]));
  const visCache = new Map<string, boolean>();
  const errors: Array<{ field: string; message: string }> = [];
  const sanitizedAnswers: Record<string, unknown> = {};
  const visibleFieldIds: string[] = [];

  for (const field of schema.fields) {
    if (field.type === 'section') {
      continue;
    }
    const visible = isFieldEffectivelyVisible(field.id, fieldMap, rawAnswers, visCache);
    if (!visible) {
      // Hidden fields automatically bypass `required` and their values are stripped (ADR-005 / PRD 6.2)
      continue;
    }
    visibleFieldIds.push(field.id);

    const val = rawAnswers[field.id];
    const empty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '') ||
      (Array.isArray(val) && val.length === 0);

    if (field.required && empty) {
      errors.push({ field: field.id, message: `Field "${field.label}" wajib diisi.` });
      continue;
    }
    if (empty) continue;

    if (field.type === 'email') {
      const ok = z.string().email().safeParse(String(val).trim()).success;
      if (!ok) {
        errors.push({ field: field.id, message: `Format email pada "${field.label}" tidak valid.` });
        continue;
      }
      sanitizedAnswers[field.id] = String(val).trim();
      continue;
    }

    if (field.type === 'number' || field.type === 'rating' || field.type === 'linear_scale') {
      const num = Number(val);
      if (Number.isNaN(num)) {
        errors.push({ field: field.id, message: `Nilai pada "${field.label}" harus berupa angka.` });
        continue;
      }
      sanitizedAnswers[field.id] = num;
      continue;
    }

    if (field.type === 'checkbox' && field.options && field.options.length > 0) {
      const selected = Array.isArray(val) ? val.map((item) => String(item)) : [String(val)];
      const invalidOption = selected.find((item) => !field.options?.includes(item));
      if (invalidOption) {
        errors.push({ field: field.id, message: `Pilihan "${invalidOption}" pada "${field.label}" tidak tersedia.` });
        continue;
      }
      if (field.required && selected.length === 0) {
        errors.push({ field: field.id, message: `Pilih minimal satu jawaban pada "${field.label}".` });
        continue;
      }
      sanitizedAnswers[field.id] = selected;
      continue;
    }

    if ((field.type === 'dropdown' || field.type === 'radio') && field.options && field.options.length > 0) {
      const strVal = String(val);
      if (!field.options.includes(strVal)) {
        errors.push({ field: field.id, message: `Pilihan pada "${field.label}" tidak tersedia.` });
        continue;
      }
      sanitizedAnswers[field.id] = strVal;
      continue;
    }

    sanitizedAnswers[field.id] = typeof val === 'string' ? val.trim() : val;
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return { valid: true, sanitizedAnswers, visibleFieldIds };
}

function escapeCsvField(cellText: string): string {
  const safe = sanitizeSpreadsheetCell(cellText);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRowsToSafeCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map((h) => escapeCsvField(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvField(cell === null || cell === undefined ? '' : String(cell))).join(','));
  }
  return lines.join('\r\n');
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates an Excel-compatible SpreadsheetML 2003 XML document (.xls/.xlsx compatible import)
 * with every cell strictly sanitized against DDE/Formula Injection and typed as ss:Type="String".
 */
export function exportRowsToSafeExcelXml(
  sheetName: string,
  headers: string[],
  rows: Array<Array<unknown>>
): string {
  const safeSheet = escapeXml(sheetName.slice(0, 31) || 'Export');
  const buildRow = (cells: unknown[]) =>
    `<Row>${cells
      .map((cell) => `<Cell><Data ss:Type="String">${escapeXml(sanitizeSpreadsheetCell(cell))}</Data></Cell>`)
      .join('')}</Row>`;

  const headerXml = buildRow(headers);
  const bodyXml = rows.map((r) => buildRow(r)).join('');

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n' +
    `  <Worksheet ss:Name="${safeSheet}"><Table>${headerXml}${bodyXml}</Table></Worksheet>\n` +
    '</Workbook>'
  );
}

/**
 * Distributes `totalPoints` across `questionCount` items using integer-cent rounding
 * so the total sum always equals `totalPoints` exactly (e.g., 40 -> 40x2.5 = 100).
 */
export function distributeQuestionPoints(questionCount: number, totalPoints = 100): number[] {
  const count = Math.floor(questionCount);
  if (!Number.isFinite(count) || count <= 0) return [];
  const totalCents = Math.round(Math.max(1, totalPoints) * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;
  const weights: number[] = [];
  for (let i = 0; i < count; i++) {
    const cents = i < remainder ? baseCents + 1 : baseCents;
    weights.push(Math.round(cents) / 100);
  }
  return weights;
}

/**
 * Distributes `totalPoints` proportionally across `rawWeights` using integer-cent
 * largest-remainder rounding so the total sum always equals `totalPoints` exactly
 * (e.g., 15x1 + 10x2 + 5x1 -> 15x2.5 + 10x5 + 5x2.5 = 100).
 */
export function distributeWeightedQuestionPoints(rawWeights: number[], totalPoints = 100): number[] {
  if (!Array.isArray(rawWeights) || rawWeights.length === 0) return [];
  const sanitized = rawWeights.map((w) => (typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 1));
  const rawSum = sanitized.reduce((s, w) => s + w, 0);
  if (rawSum <= 0) return distributeQuestionPoints(sanitized.length, totalPoints);

  const totalCents = Math.round(Math.max(1, totalPoints) * 100);
  const exactCents = sanitized.map((w) => (w / rawSum) * totalCents);
  const flooredCents = exactCents.map((c) => Math.floor(c));
  const remainderCents = totalCents - flooredCents.reduce((s, c) => s + c, 0);

  if (remainderCents > 0) {
    const order = exactCents
      .map((val, idx) => ({ idx, frac: val - flooredCents[idx]! }))
      .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < remainderCents; i++) {
      const targetIdx = order[i % order.length]!.idx;
      flooredCents[targetIdx] = (flooredCents[targetIdx] ?? 0) + 1;
    }
  }

  return flooredCents.map((cents) => Math.round(cents) / 100);
}

/**
 * Parses teacher answer keys from numbered pairs (e.g., `1.A 2.C 3) B`,
 * Markdown/Word tables `| 1 | D | 11 | A |`), or sequential letters (`A, C, B, D`).
 */
export function parseAnswerKeyText(raw: string, allowedOptions?: string[]): Record<number, string> {
  const result: Record<number, string> = {};
  const trimmed = raw.trim();
  if (!trimmed) return result;

  const allowedMap = new Map<string, string>();
  if (allowedOptions && allowedOptions.length > 0) {
    for (const opt of allowedOptions) {
      const clean = opt.trim();
      if (clean) allowedMap.set(clean.toUpperCase(), clean);
    }
  }

  const normalizeChoice = (letter: string): string | null => {
    const upper = letter.trim().toUpperCase();
    if (!upper) return null;
    if (allowedMap.size > 0) {
      return allowedMap.get(upper) ?? null;
    }
    return upper;
  };

  const numberedRx = /(?:^|[\s|,;])(\d{1,3})\s*(?:[.):=\-|\t]|\s+)\s*([A-Ea-e])(?=$|[\s|,;.)\]])/g;
  for (const match of trimmed.matchAll(numberedRx)) {
    const num = Number(match[1]);
    if (!Number.isInteger(num) || num < 1 || num > 300) continue;
    const choice = normalizeChoice(match[2]);
    if (choice) result[num] = choice;
  }

  if (Object.keys(result).length > 0) {
    return result;
  }

  const tokens = trimmed.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => /^[A-Ea-e]$/.test(t))) {
    tokens.forEach((tok, idx) => {
      const choice = normalizeChoice(tok);
      if (choice) result[idx + 1] = choice;
    });
    return result;
  }

  const compact = trimmed.replace(/\s+/g, '');
  if (/^[A-Ea-e]{2,}$/.test(compact)) {
    for (let i = 0; i < compact.length; i++) {
      const choice = normalizeChoice(compact[i]);
      if (choice) result[i + 1] = choice;
    }
  }

  return result;
}

/**
 * Strips `answerKey` from every field before serving a form schema on public endpoints (TM-12).
 */
export function toPublicFormSchema(schema: FormSchemaDef): FormSchemaDef {
  return {
    ...schema,
    fields: schema.fields.map((field) => {
      const { answerKey: _omitted, ...safeField } = field;
      void _omitted;
      return {
        ...safeField,
        options: safeField.options ? [...safeField.options] : undefined,
        visibleWhen: safeField.visibleWhen ? { ...safeField.visibleWhen } : safeField.visibleWhen,
      };
    }),
  };
}

export interface FormGradingItemResult {
  fieldId: string;
  correct: boolean;
  pointsEarned: number;
  maxPoints: number;
}

export interface FormGradingSummary {
  isGraded: boolean;
  earnedPoints: number;
  maxPoints: number;
  score100: number;
  correctCount: number;
  gradedCount: number;
  missingKeyCount: number;
  itemResults: FormGradingItemResult[];
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function gradeFormSubmission(
  schema: FormSchemaDef,
  answers: Record<string, unknown>
): FormGradingSummary {
  let earnedCents = 0;
  let maxCents = 0;
  let correctCount = 0;
  let gradedCount = 0;
  let missingKeyCount = 0;
  const itemResults: FormGradingItemResult[] = [];

  for (const field of schema.fields) {
    if (field.type === 'section') continue;
    if (typeof field.points !== 'number' || !Number.isFinite(field.points) || field.points <= 0) continue;

    const rawKey = field.answerKey;
    const hasKey = Array.isArray(rawKey)
      ? rawKey.some((k) => String(k).trim() !== '')
      : rawKey !== undefined && rawKey !== null && String(rawKey).trim() !== '';

    if (!hasKey) {
      missingKeyCount += 1;
      continue;
    }

    const itemCents = Math.round(field.points * 100);
    gradedCount += 1;
    maxCents += itemCents;

    const rawAns = answers[field.id];
    let isCorrect = false;

    if (field.type === 'checkbox') {
      const expectedList = (Array.isArray(rawKey) ? rawKey : String(rawKey).split(/[,;]+/))
        .map((v) => String(v).trim().toLowerCase())
        .filter(Boolean)
        .sort();
      const actualList = (Array.isArray(rawAns) ? rawAns : rawAns !== undefined && rawAns !== null ? [rawAns] : [])
        .map((v) => String(v).trim().toLowerCase())
        .filter(Boolean)
        .sort();
      isCorrect =
        expectedList.length > 0 &&
        expectedList.length === actualList.length &&
        expectedList.every((val, idx) => val === actualList[idx]);
    } else {
      const expectedStr = (Array.isArray(rawKey) ? String(rawKey[0] ?? '') : String(rawKey ?? '')).trim();
      const actualStr = rawAns === undefined || rawAns === null ? '' : String(rawAns).trim();
      if (field.type === 'number' && expectedStr !== '' && actualStr !== '') {
        const expNum = Number(expectedStr);
        const actNum = Number(actualStr);
        isCorrect = Number.isFinite(expNum) && Number.isFinite(actNum)
          ? expNum === actNum
          : expectedStr.toLowerCase() === actualStr.toLowerCase();
      } else {
        isCorrect = expectedStr !== '' && expectedStr.toLowerCase() === actualStr.toLowerCase();
      }
    }

    if (isCorrect) {
      correctCount += 1;
      earnedCents += itemCents;
    }

    itemResults.push({
      fieldId: field.id,
      correct: isCorrect,
      pointsEarned: isCorrect ? roundTwoDecimals(itemCents / 100) : 0,
      maxPoints: roundTwoDecimals(itemCents / 100),
    });
  }

  const earnedPoints = roundTwoDecimals(earnedCents / 100);
  const maxPoints = roundTwoDecimals(maxCents / 100);
  const score100 = maxCents > 0 ? roundTwoDecimals((earnedCents / maxCents) * 100) : 0;

  return {
    isGraded: gradedCount > 0,
    earnedPoints,
    maxPoints,
    score100,
    correctCount,
    gradedCount,
    missingKeyCount,
    itemResults,
  };
}
