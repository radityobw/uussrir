import { callByokCopilotText, type AdapterRegistry, type ByokMediaPart } from '@uussrir/adapters/worker';
import {
  distributeQuestionPoints,
  FormFieldSchema,
  sanitizeCopilotMarkdown,
  sanitizeRichDocumentHtml,
  validateFormDag,
  type AppEnv,
  type AssessmentQuestion,
  type FormField,
  type RpmContent,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { resolveActiveByokProviders } from './byok-provider.js';

export interface LastHealthyAiEntry {
  providerId: string;
  provider: string;
  model: string;
}

export const LAST_HEALTHY_AI_TTL_SEC = 24 * 60 * 60;

export function lastHealthyAiKey(workspaceId: string): string {
  return `ai:last_healthy:${workspaceId}`;
}

function stripUnicodeDashes(text: string): string {
  return text.replace(/[\u2013\u2014]/g, '-');
}

export function extractJsonFromLlmText<T>(rawText: string): T | null {
  const cleaned = stripUnicodeDashes(rawText)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  if (!cleaned) return null;

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstObj = cleaned.indexOf('{');
    const lastObj = cleaned.lastIndexOf('}');
    if (firstObj >= 0 && lastObj > firstObj) {
      try {
        return JSON.parse(cleaned.slice(firstObj, lastObj + 1)) as T;
      } catch {
        // Fall through to array extraction
      }
    }
    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');
    if (firstArr >= 0 && lastArr > firstArr) {
      try {
        return JSON.parse(cleaned.slice(firstArr, lastArr + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function appendAttachmentContextToPrompt(userPrompt: string, attachmentContext?: string): string {
  const clean = attachmentContext?.trim();
  if (!clean) return userPrompt;
  return `${userPrompt}\n\nIsi/materi dari file lampiran guru (jadikan acuan utama, jangan mengarang di luar konteks):\n${clean}`;
}

export async function generateCopilotAuthoringText(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  systemPrompt: string;
  userPrompt: string;
  mediaParts?: ByokMediaPart[];
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ text: string; provider: string; model: string } | null> {
  const rawProviders = await resolveActiveByokProviders(
    params.store,
    params.adapters,
    params.workspaceId,
    params.env.ENCRYPTION_MASTER_KEY
  );
  if (rawProviders.length === 0) return null;

  const lastHealthy = await params.adapters.cache.get<LastHealthyAiEntry>(
    lastHealthyAiKey(params.workspaceId)
  );
  const orderedProviders =
    lastHealthy && rawProviders.some((p) => p.id === lastHealthy.providerId)
      ? [
          ...rawProviders.filter((p) => p.id === lastHealthy.providerId),
          ...rawProviders.filter((p) => p.id !== lastHealthy.providerId),
        ]
      : rawProviders;
  const mediaParts = params.mediaParts && params.mediaParts.length > 0 ? params.mediaParts : undefined;

  for (const candidate of orderedProviders) {
    try {
      const result = await callByokCopilotText({
        provider: candidate.provider,
        apiKey: candidate.apiKey,
        preferredModel:
          candidate.provider === 'gemini' && lastHealthy?.providerId === candidate.id
            ? lastHealthy.model
            : undefined,
        systemPrompt: stripUnicodeDashes(params.systemPrompt),
        userMessage: stripUnicodeDashes(params.userPrompt),
        ...(mediaParts ? { mediaParts } : {}),
        maxTokens: params.maxTokens ?? 1800,
        timeoutMs: mediaParts ? Math.max(params.timeoutMs ?? 15000, 15000) : (params.timeoutMs ?? 11000),
        maxRetries: 2,
      });
      await params.adapters.cache.set(
        lastHealthyAiKey(params.workspaceId),
        {
          providerId: candidate.id,
          provider: candidate.provider,
          model: result.model,
        } satisfies LastHealthyAiEntry,
        LAST_HEALTHY_AI_TTL_SEC
      );
      return {
        text: stripUnicodeDashes(result.text),
        provider: candidate.provider,
        model: result.model,
      };
    } catch (err) {
      void err;
    }
  }

  return null;
}

interface RawGeneratedQuestion {
  type?: unknown;
  prompt?: unknown;
  options?: unknown;
  answerKey?: unknown;
  explanation?: unknown;
}

export async function generateAssessmentQuestionsWithAi(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  title: string;
  gradeLevel: '7' | '8' | '9';
  category: 'practice' | 'standard_quiz' | 'formal_exam';
  questionCount: number;
  startIndex?: number;
  totalPointsTarget?: number;
  userMessage: string;
  attachmentContext?: string;
  mediaParts?: ByokMediaPart[];
}): Promise<{ questions: AssessmentQuestion[]; provider: string; model: string } | null> {
  const count = Math.min(30, Math.max(1, Math.floor(params.questionCount || 5)));
  const startIndex = Math.max(1, Math.floor(params.startIndex ?? 1));
  const targetPoints = Math.min(1000, Math.max(10, params.totalPointsTarget ?? 100));

  const systemPrompt =
    'Anda adalah penyusun soal Bahasa Inggris profesional SMP Negeri 4 Kota Serang (Fase D Kurikulum Merdeka). ' +
    'Balas HANYA dengan JSON valid tanpa markdown tambahan dalam bentuk {"questions":[...]}. ' +
    'Setiap soal harus relevan dengan topik, tingkat kelas, berbahasa Inggris yang akurat untuk siswa SMP Indonesia, dan bebas em-dash/en-dash Unicode.';

  const userPrompt =
    `Susun tepat ${count} soal untuk paket "${params.title}" (Kelas ${params.gradeLevel}, kategori ${params.category}).\n` +
    `Permintaan guru: ${params.userMessage}\n\n` +
    'Format JSON wajib:\n' +
    '{\n' +
    '  "questions": [\n' +
    '    {\n' +
    '      "type": "multiple_choice",\n' +
    '      "prompt": "pertanyaan singkat jelas",\n' +
    '      "options": [\n' +
    '        {"id":"A","label":"opsi A"},\n' +
    '        {"id":"B","label":"opsi B"},\n' +
    '        {"id":"C","label":"opsi C"},\n' +
    '        {"id":"D","label":"opsi D"}\n' +
    '      ],\n' +
    '      "answerKey": "A",\n' +
    '      "explanation": "penjelasan singkat"\n' +
    '    }\n' +
    '  ]\n' +
    '}';

  const generated = await generateCopilotAuthoringText({
    store: params.store,
    adapters: params.adapters,
    env: params.env,
    workspaceId: params.workspaceId,
    systemPrompt,
    userPrompt: appendAttachmentContextToPrompt(userPrompt, params.attachmentContext),
    mediaParts: params.mediaParts,
    maxTokens: Math.min(3200, Math.max(1200, count * 220)),
  });
  if (!generated) return null;

  const parsed = extractJsonFromLlmText<{ questions?: RawGeneratedQuestion[] } | RawGeneratedQuestion[]>(
    generated.text
  );
  const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : null;
  if (!rawList || rawList.length === 0) return null;

  const trimmedList = rawList.slice(0, count);
  const weights = distributeQuestionPoints(trimmedList.length, targetPoints);
  const letters = ['A', 'B', 'C', 'D'];
  const normalized: AssessmentQuestion[] = [];

  trimmedList.forEach((item, idx) => {
    const promptText = stripUnicodeDashes(String(item?.prompt ?? '').trim()).slice(0, 3900);
    if (!promptText) return;
    const rawType = String(item?.type ?? 'multiple_choice').trim();
    const type: AssessmentQuestion['type'] =
      rawType === 'true_false' || rawType === 'short_answer' || rawType === 'essay'
        ? rawType
        : 'multiple_choice';

    let options: Array<{ id: string; label: string }> | undefined;
    let answerKey: unknown = typeof item?.answerKey === 'string'
      ? stripUnicodeDashes(item.answerKey.trim())
      : item?.answerKey;

    if (type === 'multiple_choice') {
      const srcOpts = Array.isArray(item?.options) ? item.options : [];
      options = letters.map((letter, optIdx) => {
        const entry = srcOpts[optIdx];
        const rawLabel =
          typeof entry === 'string'
            ? entry
            : entry && typeof entry === 'object' && 'label' in entry
              ? String((entry as { label?: unknown }).label ?? '')
              : '';
        const cleanLabel = stripUnicodeDashes(rawLabel.trim()).slice(0, 480) || `Option ${letter}`;
        return { id: letter, label: cleanLabel };
      });
      const keyStr = String(answerKey ?? 'A').trim().toUpperCase();
      answerKey = letters.includes(keyStr) ? keyStr : 'A';
    } else if (type === 'true_false') {
      options = [
        { id: 'True', label: 'Benar (True)' },
        { id: 'False', label: 'Salah (False)' },
      ];
      const keyStr = String(answerKey ?? 'True').trim().toLowerCase();
      answerKey = keyStr === 'false' || keyStr === 'salah' ? 'False' : 'True';
    } else if (type === 'short_answer') {
      answerKey = typeof answerKey === 'string' && answerKey.trim() ? answerKey.trim() : promptText.slice(0, 40);
    }

    const explanation =
      typeof item?.explanation === 'string' && item.explanation.trim()
        ? stripUnicodeDashes(item.explanation.trim()).slice(0, 1800)
        : undefined;

    normalized.push({
      id: `q${startIndex + normalized.length}`,
      type,
      prompt: promptText,
      points: weights[normalized.length] ?? weights[idx] ?? 10,
      ...(options ? { options } : {}),
      ...(answerKey !== undefined ? { answerKey } : {}),
      numericTolerance: 0,
      ...(explanation ? { explanation } : {}),
    });
  });

  if (normalized.length === 0) return null;
  // Re-balance weights cleanly if any empty items were filtered out
  const finalWeights = distributeQuestionPoints(normalized.length, targetPoints);
  normalized.forEach((q, idx) => {
    q.points = finalWeights[idx] ?? q.points;
  });

  return {
    questions: normalized,
    provider: generated.provider,
    model: generated.model,
  };
}

export async function generateWordDocumentHtmlWithAi(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  title: string;
  documentCategory: 'rpm' | 'lkm' | 'handout' | 'letter' | 'exam_sheet' | 'general';
  userMessage: string;
  existingHtml?: string;
  attachmentContext?: string;
  mediaParts?: ByokMediaPart[];
}): Promise<{ html: string; provider: string; model: string } | null> {
  const systemPrompt =
    'Anda adalah penyusun naskah sekolah resmi SMP Negeri 4 Kota Serang untuk Guru Bahasa Inggris Ibu Uus Sri Rahayuningsih, S.Pd. ' +
    'Balas HANYA dengan HTML bersih siap cetak menggunakan tag standar (<h1>, <h2>, <h3>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>, <em>, <br />). ' +
    'Jangan sertakan tag <script>, <style>, <html>, <body>, markdown fence ```, maupun karakter em-dash/en-dash Unicode.';

  const userPrompt = params.existingHtml
    ? `Perbarui atau lengkapi naskah Dokumen Word "${params.title}" (kategori: ${params.documentCategory}) sesuai arahan guru.\n` +
      `Arahan revisi: ${params.userMessage}\n\nNaskah HTML saat ini:\n${params.existingHtml.slice(0, 6000)}`
    : `Tulis naskah Dokumen Word lengkap dan siap cetak untuk "${params.title}" (kategori: ${params.documentCategory}).\n` +
      `Permintaan guru: ${params.userMessage}\n` +
      'Sertakan struktur lengkap sesuai kategori (untuk surat resmi/wali murid sertakan nomor, tujuan, pembuka, isi, penutup; untuk handout sertakan ringkasan materi, kosakata penting, contoh kalimat, latihan; untuk soal cetak sertakan identitas siswa, petunjuk, dan daftar soal rapi).';

  const generated = await generateCopilotAuthoringText({
    store: params.store,
    adapters: params.adapters,
    env: params.env,
    workspaceId: params.workspaceId,
    systemPrompt,
    userPrompt: appendAttachmentContextToPrompt(userPrompt, params.attachmentContext),
    mediaParts: params.mediaParts,
    maxTokens: 2400,
  });
  if (!generated) return null;

  const unwrapped = stripUnicodeDashes(generated.text)
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  const safeHtml = stripUnicodeDashes(sanitizeRichDocumentHtml(unwrapped)).trim();
  if (!safeHtml || safeHtml.replace(/<[^>]+>/g, '').trim().length < 20) {
    return null;
  }

  return {
    html: safeHtml,
    provider: generated.provider,
    model: generated.model,
  };
}

interface RawGeneratedRpm {
  studentCharacteristics?: unknown;
  cpText?: unknown;
  tpList?: unknown;
  learningMaterials?: unknown;
  pedagogicalPractice?: unknown;
  openingActivities?: unknown;
  coreActivities?: unknown;
  closingActivities?: unknown;
  assessmentPlan?: unknown;
  reflection?: unknown;
  worksheetInstructions?: unknown;
  worksheetSummary?: unknown;
  worksheetPrompts?: unknown;
  reflectionPrompts?: unknown;
}

export async function generateRpmContentWithAi(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  topic: string;
  className: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  userMessage: string;
  starter: RpmContent;
  attachmentContext?: string;
  mediaParts?: ByokMediaPart[];
}): Promise<{ content: RpmContent; provider: string; model: string } | null> {
  const systemPrompt =
    'Anda adalah perancang Rencana Pembelajaran Mendalam (RPM) Bahasa Inggris Fase D SMP Negeri 4 Kota Serang. ' +
    'Balas HANYA dengan JSON valid sesuai struktur tanpa markdown fence dan tanpa em-dash/en-dash Unicode.';

  const userPrompt =
    `Lengkapi isi RPM & LKM topik "${params.topic}" untuk Kelas ${params.gradeLevel} (${params.className}), Semester ${params.semester}.\n` +
    `Permintaan guru: ${params.userMessage}\n\n` +
    'Format JSON wajib:\n' +
    '{\n' +
    '  "studentCharacteristics": "...",\n' +
    '  "cpText": "...",\n' +
    '  "tpList": ["...", "..."],\n' +
    '  "learningMaterials": "...",\n' +
    '  "pedagogicalPractice": "...",\n' +
    '  "openingActivities": ["..."],\n' +
    '  "coreActivities": ["...", "..."],\n' +
    '  "closingActivities": ["..."],\n' +
    '  "assessmentPlan": "...",\n' +
    '  "reflection": "...",\n' +
    '  "worksheetSummary": "...",\n' +
    '  "worksheetInstructions": "...",\n' +
    '  "worksheetPrompts": ["1. ...", "2. ...", "3. ..."],\n' +
    '  "reflectionPrompts": ["..."]\n' +
    '}';

  const generated = await generateCopilotAuthoringText({
    store: params.store,
    adapters: params.adapters,
    env: params.env,
    workspaceId: params.workspaceId,
    systemPrompt,
    userPrompt: appendAttachmentContextToPrompt(userPrompt, params.attachmentContext),
    mediaParts: params.mediaParts,
    maxTokens: 2200,
  });
  if (!generated) return null;

  const parsed = extractJsonFromLlmText<RawGeneratedRpm>(generated.text);
  if (!parsed || typeof parsed !== 'object') return null;

  const cleanStr = (val: unknown): string | null => {
    if (typeof val !== 'string') return null;
    const s = stripUnicodeDashes(sanitizeCopilotMarkdown(val)).trim();
    return s.length >= 4 ? s : null;
  };
  const cleanArr = (val: unknown): string[] | null => {
    if (!Array.isArray(val)) return null;
    const items = val
      .map((v) => cleanStr(v))
      .filter((v): v is string => Boolean(v))
      .slice(0, 12);
    return items.length > 0 ? items : null;
  };

  const nextContent: RpmContent = {
    ...params.starter,
    studentCharacteristics: cleanStr(parsed.studentCharacteristics) ?? params.starter.studentCharacteristics,
    cpText: cleanStr(parsed.cpText) ?? params.starter.cpText,
    tpList: cleanArr(parsed.tpList) ?? params.starter.tpList,
    learningMaterials: cleanStr(parsed.learningMaterials) ?? params.starter.learningMaterials,
    pedagogicalPractice: cleanStr(parsed.pedagogicalPractice) ?? params.starter.pedagogicalPractice,
    learningExperience: {
      opening: {
        durationMinutes: params.starter.learningExperience.opening.durationMinutes,
        activities: cleanArr(parsed.openingActivities) ?? params.starter.learningExperience.opening.activities,
      },
      core: {
        durationMinutes: params.starter.learningExperience.core.durationMinutes,
        activities: cleanArr(parsed.coreActivities) ?? params.starter.learningExperience.core.activities,
      },
      closing: {
        durationMinutes: params.starter.learningExperience.closing.durationMinutes,
        activities: cleanArr(parsed.closingActivities) ?? params.starter.learningExperience.closing.activities,
      },
    },
    assessmentPlan: cleanStr(parsed.assessmentPlan) ?? params.starter.assessmentPlan,
    reflection: cleanStr(parsed.reflection) ?? params.starter.reflection,
    worksheet: params.starter.worksheet
      ? {
          ...params.starter.worksheet,
          materialSummary: cleanStr(parsed.worksheetSummary) ?? params.starter.worksheet.materialSummary,
          instructions: cleanStr(parsed.worksheetInstructions) ?? params.starter.worksheet.instructions,
          activities:
            params.starter.worksheet.activities.length > 0
              ? [
                  {
                    ...params.starter.worksheet.activities[0],
                    prompts: cleanArr(parsed.worksheetPrompts) ?? params.starter.worksheet.activities[0].prompts,
                  },
                  ...params.starter.worksheet.activities.slice(1),
                ]
              : params.starter.worksheet.activities,
          reflectionPrompts: cleanArr(parsed.reflectionPrompts) ?? params.starter.worksheet.reflectionPrompts,
        }
      : params.starter.worksheet,
  };

  return {
    content: nextContent,
    provider: generated.provider,
    model: generated.model,
  };
}

export async function generateMaterialContentWithAi(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  title: string;
  subject: string;
  userMessage: string;
  attachmentContext?: string;
  mediaParts?: ByokMediaPart[];
}): Promise<{ description: string; contentText: string; provider: string; model: string } | null> {
  const systemPrompt =
    'Anda adalah penyusun bahan ajar Bahasa Inggris SMP Negeri 4 Kota Serang untuk Ibu Uus Sri Rahayuningsih, S.Pd. ' +
    'Balas dengan JSON {"description":"ringkasan singkat","contentText":"naskah bahan ajar terstruktur berisi tujuan, penjelasan inti, daftar kosakata penting, contoh kalimat Bahasa Inggris + artinya, dan latihan singkat"} tanpa em-dash/en-dash Unicode.';

  const userPrompt =
    `Susun bahan ajar "${params.title}" (mata pelajaran: ${params.subject}).\n` +
    `Permintaan guru: ${params.userMessage}`;

  const generated = await generateCopilotAuthoringText({
    store: params.store,
    adapters: params.adapters,
    env: params.env,
    workspaceId: params.workspaceId,
    systemPrompt,
    userPrompt: appendAttachmentContextToPrompt(userPrompt, params.attachmentContext),
    mediaParts: params.mediaParts,
    maxTokens: 2000,
  });
  if (!generated) return null;

  const parsed = extractJsonFromLlmText<{ description?: unknown; contentText?: unknown }>(generated.text);
  if (parsed && typeof parsed.contentText === 'string' && parsed.contentText.trim().length >= 20) {
    return {
      description:
        stripUnicodeDashes(sanitizeCopilotMarkdown(String(parsed.description ?? ''))).trim() ||
        `Bahan ajar ${params.title} disusun bersama Asisten Mengajar.`,
      contentText: stripUnicodeDashes(sanitizeCopilotMarkdown(parsed.contentText)).trim(),
      provider: generated.provider,
      model: generated.model,
    };
  }

  const rawClean = stripUnicodeDashes(sanitizeCopilotMarkdown(generated.text)).trim();
  if (rawClean.length < 20) return null;
  return {
    description: `Bahan ajar ${params.title} disusun bersama Asisten Mengajar.`,
    contentText: rawClean,
    provider: generated.provider,
    model: generated.model,
  };
}

export async function generateCustomFormFieldsWithAi(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  title: string;
  purpose: string;
  userMessage: string;
  quizWithQuestions: boolean;
  questionCount?: number;
  choiceCount?: number;
  totalPointsTarget?: number;
  attachmentContext?: string;
  mediaParts?: ByokMediaPart[];
}): Promise<{ description?: string; fields: FormField[]; provider: string; model: string } | null> {
  if (params.quizWithQuestions) {
    const count = Math.min(25, Math.max(1, Math.floor(params.questionCount ?? 5)));
    const choiceLetters = params.choiceCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const totalPointsTarget = Math.min(1000, Math.max(10, params.totalPointsTarget ?? 100));

    const systemPrompt =
      'Anda adalah penyusun formulir kuis Bahasa Inggris SMP Negeri 4 Kota Serang. ' +
      'Balas HANYA dengan JSON valid {"description":"...","questions":[{"prompt":"...","options":["..."],"answerKey":"A"}]} tanpa markdown fence dan tanpa em-dash/en-dash Unicode. Jangan sertakan atau meminta data pribadi siswa.';
    const userPrompt =
      `Susun tepat ${count} pertanyaan pilihan ganda (${choiceLetters.length} opsi: ${choiceLetters.join(', ')}) untuk formulir "${params.title}".\n` +
      `Topik/arahan guru: ${params.userMessage}`;

    const generated = await generateCopilotAuthoringText({
      store: params.store,
      adapters: params.adapters,
      env: params.env,
      workspaceId: params.workspaceId,
      systemPrompt,
      userPrompt: appendAttachmentContextToPrompt(userPrompt, params.attachmentContext),
      mediaParts: params.mediaParts,
      maxTokens: Math.min(3000, Math.max(1200, count * 200)),
    });
    if (!generated) return null;

    const parsed = extractJsonFromLlmText<{
      description?: unknown;
      questions?: Array<{ prompt?: unknown; options?: unknown; answerKey?: unknown }>;
    }>(generated.text);
    const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions.slice(0, count) : [];
    if (rawQuestions.length === 0) return null;

    const weights = distributeQuestionPoints(rawQuestions.length, totalPointsTarget);
    const fields: FormField[] = [];
    rawQuestions.forEach((q, idx) => {
      const promptLabel = stripUnicodeDashes(String(q?.prompt ?? '').trim()).slice(0, 195);
      if (!promptLabel) return;
      const srcOpts = Array.isArray(q?.options) ? q.options : [];
      const opts = choiceLetters.map((letter, optIdx) => {
        const rawOpt = stripUnicodeDashes(String(srcOpts[optIdx] ?? '').trim());
        if (!rawOpt) return `${letter}. Option ${optIdx + 1}`;
        return /^[A-Ea-e][.)]\s*/.test(rawOpt) ? rawOpt.slice(0, 115) : `${letter}. ${rawOpt.slice(0, 110)}`;
      });
      const rawKey = String(q?.answerKey ?? 'A').trim().toUpperCase().charAt(0);
      const keyIdx = Math.max(0, choiceLetters.indexOf(rawKey));
      const matchedAnswer = opts[keyIdx] ?? opts[0];
      fields.push({
        id: `q_${fields.length + 1}`,
        label: promptLabel,
        type: 'radio',
        required: true,
        options: opts,
        points: weights[fields.length] ?? weights[idx] ?? 10,
        answerKey: matchedAnswer,
      });
    });

    if (fields.length === 0) return null;
    const finalWeights = distributeQuestionPoints(fields.length, totalPointsTarget);
    fields.forEach((f, idx) => {
      f.points = finalWeights[idx] ?? f.points;
    });

    const desc =
      typeof parsed?.description === 'string' && parsed.description.trim()
        ? stripUnicodeDashes(sanitizeCopilotMarkdown(parsed.description)).trim().slice(0, 950)
        : undefined;

    return {
      description: desc,
      fields,
      provider: generated.provider,
      model: generated.model,
    };
  }

  const systemPrompt =
    'Anda adalah perancang formulir online sekolah SMP Negeri 4 Kota Serang. ' +
    'Balas HANYA dengan JSON valid {"description":"...","fields":[...]} berisi 3 sampai 10 field menggunakan tipe valid: short_text, long_text, email, phone, number, date, dropdown, radio, checkbox, rating, linear_scale, section. ' +
    'Untuk tipe dropdown, radio, atau checkbox wajib isi array options (minimal 2 opsi). Dilarang memakai em-dash/en-dash Unicode.';
  const userPrompt =
    `Susun struktur field formulir "${params.title}" (tujuan: ${params.purpose}).\n` +
    `Permintaan guru: ${params.userMessage}`;

  const generated = await generateCopilotAuthoringText({
    store: params.store,
    adapters: params.adapters,
    env: params.env,
    workspaceId: params.workspaceId,
    systemPrompt,
    userPrompt: appendAttachmentContextToPrompt(userPrompt, params.attachmentContext),
    mediaParts: params.mediaParts,
    maxTokens: 1600,
  });
  if (!generated) return null;

  const parsed = extractJsonFromLlmText<{ description?: unknown; fields?: unknown[] }>(generated.text);
  if (!parsed || !Array.isArray(parsed.fields) || parsed.fields.length === 0) return null;

  const validatedFields: FormField[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < Math.min(15, parsed.fields.length); i++) {
    const raw = parsed.fields[i] as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') continue;
    const rawId = String(raw.id ?? `fld_${i + 1}`)
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .slice(0, 60) || `fld_${i + 1}`;
    const safeId = usedIds.has(rawId) ? `${rawId}_${i + 1}` : rawId;
    usedIds.add(safeId);

    const safeType = String(raw.type ?? 'short_text');
    const needsOptions = safeType === 'dropdown' || safeType === 'radio' || safeType === 'checkbox';
    const rawOpts = Array.isArray(raw.options)
      ? raw.options.map((o) => stripUnicodeDashes(String(o ?? '').trim()).slice(0, 115)).filter(Boolean)
      : undefined;

    const candidate = {
      id: safeId,
      label: stripUnicodeDashes(String(raw.label ?? '').trim()).slice(0, 190) || `Pertanyaan ${i + 1}`,
      ...(typeof raw.description === 'string' && raw.description.trim()
        ? { description: stripUnicodeDashes(raw.description.trim()).slice(0, 480) }
        : {}),
      type: safeType,
      required: safeType === 'section' ? false : Boolean(raw.required ?? true),
      ...(needsOptions
        ? { options: rawOpts && rawOpts.length >= 2 ? rawOpts : ['Ya', 'Tidak'] }
        : {}),
    };

    const parsedField = FormFieldSchema.safeParse(candidate);
    if (parsedField.success) {
      validatedFields.push(parsedField.data);
    }
  }

  if (validatedFields.length === 0 || !validateFormDag(validatedFields).valid) {
    return null;
  }

  const desc =
    typeof parsed.description === 'string' && parsed.description.trim()
      ? stripUnicodeDashes(sanitizeCopilotMarkdown(parsed.description)).trim().slice(0, 950)
      : undefined;

  return {
    description: desc,
    fields: validatedFields,
    provider: generated.provider,
    model: generated.model,
  };
}
