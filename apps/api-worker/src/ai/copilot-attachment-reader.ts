import { inflateRawSync, inflateSync } from 'node:zlib';
import type { AdapterRegistry, ByokMediaPart } from '@uussrir/adapters/worker';
import {
  parseAllXlsxSheets,
  parseCsvTable,
  parseSpreadsheetXmlTable,
  pseudonymizeStudentText,
  sanitizeCopilotMarkdown,
} from '@uussrir/validators';
import { extractHtmlFromDocxBytes } from '../exporters/docx-importer.js';
import type { WorkspaceStore } from '../store/types.js';

export const MAX_ATTACHMENT_READ_BYTES = 10 * 1024 * 1024;
export const MAX_MEDIA_PART_BYTES = 4 * 1024 * 1024;
export const MAX_TOTAL_MEDIA_BYTES = 6 * 1024 * 1024;
export const MAX_CHARS_PER_FILE = 12_000;
export const MAX_TOTAL_ATTACHMENT_CHARS = 24_000;
const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 4 * 1024 * 1024;
const MAX_ZIP_BOMB_RATIO = 100;

export interface ParsedClassRosterSection {
  classCode: string;
  academicYear: string | null;
  students: Array<{ serial: number; fullName: string }>;
}

export interface ParsedRubricSection {
  title: string;
  kind: 'pg' | 'pg_kompleks' | 'true_false' | 'other';
  startNum: number;
  endNum: number;
  rawScorePerItem: number;
  options: string[];
}

export interface ParsedAssessmentBlueprint {
  questionCount: number;
  answerKeys: Record<number, string | string[]>;
  sections: ParsedRubricSection[];
  rawMaxScore: number | null;
}

export interface CopilotAttachmentInput {
  fileId?: string;
  filename: string;
  mimeType: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  sizeBytes: number;
  extractedTextHint?: string;
}

export interface ExtractedAttachmentItem {
  filename: string;
  mimeType: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  extractedText: string;
  mediaAttached: boolean;
  readStatus: 'text_extracted' | 'media_attached' | 'text_and_media' | 'metadata_only';
}

export interface ExtractedAttachmentsBundle {
  items: ExtractedAttachmentItem[];
  combinedTextContext: string;
  mediaParts: ByokMediaPart[];
  fileIds: string[];
  readableCount: number;
  parsedRosters: ParsedClassRosterSection[];
  assessmentBlueprint: ParsedAssessmentBlueprint | null;
}

function stripForbiddenChars(raw: string): string {
  return raw
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u200B\uFEFF]/g, '');
}

function sanitizeExtractedAttachmentText(raw: string, maxChars = MAX_CHARS_PER_FILE): string {
  if (!raw) return '';
  const cleaned = stripForbiddenChars(raw)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return '';
  const redacted = pseudonymizeStudentText(cleaned, {});
  const safe = sanitizeCopilotMarkdown(redacted).trim();
  return safe.length > maxChars ? `${safe.slice(0, maxChars)}\n...[isi lampiran dipotong agar ringkas]` : safe;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

function htmlToReadableText(html: string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|blockquote)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

interface ZipEntryMeta {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function listZipEntries(buf: Buffer): ZipEntryMeta[] {
  const entries: ZipEntryMeta[] = [];
  const minOffset = Math.max(0, buf.length - 65558);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const cdSize = buf.readUInt32LE(eocdOffset + 12);
    const cdOffset = buf.readUInt32LE(eocdOffset + 16);
    if (cdOffset + cdSize <= buf.length) {
      let cursor = cdOffset;
      while (cursor + 46 <= cdOffset + cdSize && entries.length < 400) {
        if (buf.readUInt32LE(cursor) !== 0x02014b50) break;
        const compressionMethod = buf.readUInt16LE(cursor + 10);
        const compressedSize = buf.readUInt32LE(cursor + 20);
        const uncompressedSize = buf.readUInt32LE(cursor + 24);
        const nameLen = buf.readUInt16LE(cursor + 28);
        const extraLen = buf.readUInt16LE(cursor + 30);
        const commentLen = buf.readUInt16LE(cursor + 32);
        const localHeaderOffset = buf.readUInt32LE(cursor + 42);
        const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
        entries.push({ name, compressionMethod, compressedSize, uncompressedSize, localHeaderOffset });
        cursor += 46 + nameLen + extraLen + commentLen;
      }
      return entries;
    }
  }

  let offset = 0;
  while (offset + 30 <= buf.length && entries.length < 400) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compressionMethod = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const uncompressedSize = buf.readUInt32LE(offset + 22);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    entries.push({ name, compressionMethod, compressedSize, uncompressedSize, localHeaderOffset: offset });
    if (compressedSize === 0) break;
    offset += 30 + nameLen + extraLen + compressedSize;
  }

  return entries;
}

function readZipEntryUtf8(buf: Buffer, entry: ZipEntryMeta): string | null {
  try {
    const lfh = entry.localHeaderOffset;
    if (lfh + 30 > buf.length || buf.readUInt32LE(lfh) !== 0x04034b50) return null;
    const nameLen = buf.readUInt16LE(lfh + 26);
    const extraLen = buf.readUInt16LE(lfh + 28);
    const dataStart = lfh + 30 + nameLen + extraLen;
    const compSize = entry.compressedSize || buf.readUInt32LE(lfh + 18);
    if (compSize < 0 || dataStart + compSize > buf.length) return null;
    if (entry.uncompressedSize > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES) return null;
    if (compSize > 0 && entry.uncompressedSize / compSize > MAX_ZIP_BOMB_RATIO) return null;

    const slice = buf.subarray(dataStart, dataStart + compSize);
    if (entry.compressionMethod === 0) {
      return slice.toString('utf8');
    }
    if (entry.compressionMethod === 8) {
      const out = inflateRawSync(slice, { maxOutputLength: MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES });
      if (compSize > 0 && out.length / compSize > MAX_ZIP_BOMB_RATIO) return null;
      return out.toString('utf8');
    }
    return null;
  } catch (err) {
    void err;
    return null;
  }
}

function extractPptxText(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  const entries = listZipEntries(buf)
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => {
      const na = Number(a.name.match(/slide(\d+)/i)?.[1] ?? '0');
      const nb = Number(b.name.match(/slide(\d+)/i)?.[1] ?? '0');
      return na - nb;
    })
    .slice(0, 60);

  const slidesOut: string[] = [];
  for (const entry of entries) {
    const xml = readZipEntryUtf8(buf, entry);
    if (!xml) continue;
    const slideNum = entry.name.match(/slide(\d+)/i)?.[1] ?? '';
    const paragraphs = xml.match(/<a:p\b[\s\S]*?<\/a:p>/gi) ?? [];
    const lines: string[] = [];
    for (const pXml of paragraphs) {
      const tMatches = pXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi) ?? [];
      const line = tMatches
        .map((m) => decodeXmlEntities(m.replace(/^<a:t\b[^>]*>/i, '').replace(/<\/a:t>$/i, '')))
        .join('')
        .trim();
      if (line) lines.push(line);
    }
    if (lines.length === 0) {
      const bareMatches = xml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi) ?? [];
      const fallback = bareMatches
        .map((m) => decodeXmlEntities(m.replace(/^<a:t\b[^>]*>/i, '').replace(/<\/a:t>$/i, '')))
        .join(' ')
        .trim();
      if (fallback) lines.push(fallback);
    }
    if (lines.length > 0) {
      slidesOut.push(`[Slide ${slideNum}]\n${lines.join('\n')}`);
    }
  }
  return slidesOut.join('\n\n');
}

function parseClassHeadingFromText(raw: string): string | null {
  const upper = raw.toUpperCase().replace(/\s+/g, ' ').trim();
  if (!upper) return null;
  if (/(?:WALI\s+KELAS|KEPALA|KETUA|MENGETAHUI|LAKI-LAKI|PEREMPUAN|PINDAHAN|REKAP)/.test(upper)) {
    return null;
  }
  const m = upper.match(/(?:^|\bKELAS\s+)(VIII|VII|IX|[789])\s*[-.]?\s*([A-Z])(?:\b|$)/);
  if (!m) return null;
  const grade = m[1] === 'VII' ? '7' : m[1] === 'VIII' ? '8' : m[1] === 'IX' ? '9' : m[1];
  return `${grade}${m[2]}`;
}

function parseAcademicYearFromText(raw: string): string | null {
  const m = raw.match(/(20\d{2})\s*[-/\s]?\s*(20\d{2})/);
  if (!m) return null;
  const y1 = Number(m[1]);
  const y2 = Number(m[2]);
  if (y2 !== y1 + 1) return null;
  return `${m[1]}-${m[2]}`;
}

function isRosterStopRow(joinedUpper: string): boolean {
  return /\b(?:LAKI-LAKI|PEREMPUAN|MENGETAHUI|KEPALA\s+SMP|KETUA\s+MURID|WALI\s+KELAS|NIP\.?|PINDAHAN|REKAP\s+ABSEN|JUMLAH\s+(?:SISWA|LAKI|PEREMPUAN|TOTAL))\b/.test(
    joinedUpper
  );
}

/**
 * Extracts structured student rosters grouped by class and academic year from
 * multi-sheet XLSX tables or CSV attendance sheets (local processing only).
 */
export function extractClassRostersFromTables(
  tables: Array<{ label?: string; rows: string[][] }>
): ParsedClassRosterSection[] {
  const sections: ParsedClassRosterSection[] = [];

  for (const table of tables) {
    const labelClass = table.label ? parseClassHeadingFromText(table.label) : null;
    const labelYear = table.label ? parseAcademicYearFromText(table.label) : null;

    let currentClass: string | null = labelClass;
    let currentYear: string | null = labelYear;
    let inTable = false;
    let nameColIdx = -1;
    let noColIdx = -1;
    let activeStudents: Array<{ serial: number; fullName: string }> = [];
    let seenNames = new Set<string>();

    const flushActiveSection = () => {
      if (currentClass && activeStudents.length > 0) {
        sections.push({
          classCode: currentClass,
          academicYear: currentYear,
          students: activeStudents,
        });
      }
      activeStudents = [];
      seenNames = new Set<string>();
      inTable = false;
      nameColIdx = -1;
      noColIdx = -1;
    };

    for (const row of table.rows) {
      const cells = row.map((c) => stripForbiddenChars(String(c ?? '')).replace(/\s+/g, ' ').trim());
      const nonEmpty = cells.filter(Boolean);
      if (nonEmpty.length === 0) continue;

      const firstCell = cells[0] ?? '';
      const leadJoined = cells.slice(0, 12).filter(Boolean).join(' ');
      const leadUpper = leadJoined.toUpperCase();

      if (isRosterStopRow(leadUpper)) {
        if (inTable && activeStudents.length > 0) {
          flushActiveSection();
        } else {
          inTable = false;
          nameColIdx = -1;
          noColIdx = -1;
        }
        continue;
      }

      const detectedClass =
        parseClassHeadingFromText(firstCell) ??
        (nonEmpty.length <= 4 ? parseClassHeadingFromText(leadUpper) : null);
      if (detectedClass && !/^\d+$/.test(firstCell)) {
        if (currentClass && activeStudents.length > 0) {
          flushActiveSection();
          currentYear = labelYear ?? null;
        }
        currentClass = detectedClass;
        const inlineYear = parseAcademicYearFromText(leadUpper);
        if (inlineYear) {
          currentYear = inlineYear;
        } else if (labelYear && !currentYear) {
          currentYear = labelYear;
        }
        inTable = false;
        nameColIdx = -1;
        noColIdx = -1;
        continue;
      }

      const detectedYear = parseAcademicYearFromText(leadUpper);
      if (
        detectedYear &&
        (/(?:TAHUN|PELAJARAN|AJARAN|SEMESTER|BULAN)/.test(leadUpper) || nonEmpty.length <= 3)
      ) {
        currentYear = detectedYear;
        continue;
      }

      const upperCells = cells.map((c) => c.toUpperCase());
      const foundNameIdx = upperCells.findIndex(
        (c) =>
          c === 'NAMA SISWA' ||
          c === 'NAMA PESERTA DIDIK' ||
          c === 'NAMA LENGKAP' ||
          c === 'NAMA PESERTA' ||
          c === 'NAMA MURID' ||
          c === 'NAMA'
      );
      if (foundNameIdx >= 0 && currentClass) {
        if (activeStudents.length > 0) {
          flushActiveSection();
        }
        nameColIdx = foundNameIdx;
        const foundNoIdx = upperCells.findIndex(
          (c, idx) => idx < nameColIdx && (c === 'NO' || c === 'NO.' || c === 'NO URUT' || c === 'ABSEN')
        );
        noColIdx = foundNoIdx >= 0 ? foundNoIdx : 0;
        inTable = true;
        continue;
      }

      if (!inTable && currentClass && /^\d{1,2}$/.test(firstCell)) {
        let guessedNameCol = -1;
        const maxScan = Math.min(4, cells.length - 1);
        for (let idx = 1; idx <= maxScan; idx += 1) {
          const val = (cells[idx] ?? '').trim().toUpperCase();
          if (
            val.length >= 4 &&
            /^[A-Z][A-Z\s'.-]{3,}$/.test(val) &&
            !/^(?:KUNCI|BENAR|SALAH|PILIHAN|SKOR|NILAI|PEDOMAN|JAWABAN|NOMOR|KELAS)\b/.test(val)
          ) {
            guessedNameCol = idx;
            break;
          }
        }
        if (guessedNameCol >= 0) {
          noColIdx = 0;
          nameColIdx = guessedNameCol;
          inTable = true;
        }
      }

      if (!inTable || !currentClass || nameColIdx < 0) continue;

      const rawName = (cells[nameColIdx] ?? '').trim();
      if (!rawName || rawName.length < 2) continue;
      const upperName = rawName.toUpperCase();
      if (
        upperName === 'NAMA' ||
        upperName === 'NAMA SISWA' ||
        upperName === 'L' ||
        upperName === 'P' ||
        /^\d+$/.test(upperName) ||
        !/[A-Z]{2,}/.test(upperName)
      ) {
        continue;
      }

      const rawNo = (noColIdx >= 0 ? cells[noColIdx] : cells[0])?.trim() ?? '';
      const parsedNo = /^\d{1,2}$/.test(rawNo) ? Number(rawNo) : activeStudents.length + 1;
      if (parsedNo <= 0 || parsedNo > 99) continue;
      if (seenNames.has(upperName)) continue;

      seenNames.add(upperName);
      activeStudents.push({
        serial: parsedNo,
        fullName: upperName,
      });
    }

    flushActiveSection();
  }

  return sections;
}

/**
 * Formats extracted student rosters into `8E01 NAMA LENGKAP` dropdown entries for target classes.
 */
export function resolveRosterDropdownFromSections(
  sections: ParsedClassRosterSection[],
  targetClasses: string[],
  preferredYear?: string | null
): {
  options: string[];
  populatedClasses: string[];
  missingClasses: string[];
  studentCount: number;
} {
  const normYear = preferredYear ? parseAcademicYearFromText(preferredYear) : null;
  const pickBestSection = (classCode: string): ParsedClassRosterSection | null => {
    const candidates = sections.filter(
      (s) => s.classCode.toUpperCase() === classCode.toUpperCase() && s.students.length > 0
    );
    if (candidates.length === 0) return null;
    if (normYear) {
      const yearMatched = candidates.filter((s) => s.academicYear === normYear);
      if (yearMatched.length > 0) return yearMatched[yearMatched.length - 1]!;
    }
    return candidates[candidates.length - 1]!;
  };

  const orderedTargets =
    targetClasses.length > 0
      ? targetClasses.map((c) => c.replace(/^kelas\s+/i, '').trim().toUpperCase()).filter(Boolean)
      : Array.from(new Set(sections.map((s) => s.classCode.toUpperCase())));

  const options: string[] = [];
  const populatedClasses: string[] = [];
  const missingClasses: string[] = [];
  let studentCount = 0;

  for (const code of orderedTargets) {
    const matched = pickBestSection(code);
    if (!matched) {
      missingClasses.push(code);
      continue;
    }
    populatedClasses.push(code);
    const sorted = [...matched.students].sort((a, b) => a.serial - b.serial);
    for (const st of sorted) {
      options.push(`${code}${String(st.serial).padStart(2, '0')} ${st.fullName}`);
      studentCount += 1;
    }
  }

  return {
    options: options.slice(0, 500),
    populatedClasses,
    missingClasses,
    studentCount,
  };
}

function parseLocalizedNumber(raw: string): number {
  const cleaned = raw.replace(',', '.').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : 1;
}

/**
 * Extracts answer keys and weighted scoring sections (Pilihan Ganda, PG Kompleks,
 * Benar-Salah, etc.) from Kunci Jawaban and Pedoman Penilaian text or DOCX/PDF documents.
 */
export function extractAssessmentBlueprintFromText(rawText: string): ParsedAssessmentBlueprint | null {
  const normalized = stripForbiddenChars(rawText ?? '').trim();
  if (!normalized) return null;

  const hasKeyOrRubricCue =
    /(?:KUNCI\s+JAWABAN|PEDOMAN\s+PENILAIAN|PILIHAN\s+GANDA|BENAR\s*[-\s/]+\s*SALAH)/i.test(normalized);
  if (!hasKeyOrRubricCue && /\b(?:DAFTAR\s+HADIR|LAKI-LAKI|PEREMPUAN|NISN)\b/i.test(normalized)) {
    return null;
  }

  const sanitizedForKeys = normalized
    .replace(/\b(?:KELAS|KLS)\s*(?:VII|VIII|IX|[789])\s*[A-Za-z]?\b/gi, ' ')
    .replace(/\b(?:NIP|NIS|NISN)\.?\s*[:=]?\s*\d+/gi, ' ');

  const upperDoc = sanitizedForKeys.toUpperCase();
  const kunciIdx = upperDoc.search(/\bKUNCI\s+JAWABAN\b/);
  let standalonePedomanIdx = -1;
  for (const pm of upperDoc.matchAll(/\bPEDOMAN\s+PENILAIAN\b/g)) {
    if (typeof pm.index !== 'number') continue;
    const prefix15 = upperDoc.slice(Math.max(0, pm.index - 15), pm.index);
    if (!/(?:DAN|&|\/)\s*$/.test(prefix15) && pm.index > (kunciIdx >= 0 ? kunciIdx + 30 : -1)) {
      standalonePedomanIdx = pm.index;
      break;
    }
  }
  const searchAfter = kunciIdx >= 0 ? kunciIdx + 20 : 0;
  const relRubric = upperDoc.slice(searchAfter).search(/\bPILIHAN\s+GANDA\s*[:(]/);
  const fallbackRubricIdx = standalonePedomanIdx < 0 && relRubric >= 0 ? searchAfter + relRubric : -1;

  const keySliceEnd =
    standalonePedomanIdx > kunciIdx
      ? standalonePedomanIdx
      : fallbackRubricIdx > kunciIdx
        ? fallbackRubricIdx
        : sanitizedForKeys.length;
  const keySlice = sanitizedForKeys.slice(kunciIdx >= 0 ? kunciIdx : 0, keySliceEnd);

  const answerKeys: Record<number, string | string[]> = {};

  const multiPairRx =
    /(?:^|[\s|,;])(\d{1,3})\s*(?:[.):=\-|\t]|\s+)\s*([A-Ea-e](?:\s*[,/&+]\s*[A-Ea-e])+)(?=$|[\s|,;.)\]])/g;
  for (const m of keySlice.matchAll(multiPairRx)) {
    const num = Number(m[1]);
    if (!Number.isInteger(num) || num < 1 || num > 300) continue;
    const parts = Array.from(
      new Set(
        m[2]
          .split(/[,/&+\s]+/)
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-E]$/.test(s))
      )
    );
    if (parts.length > 1) {
      answerKeys[num] = parts;
    } else if (parts.length === 1) {
      answerKeys[num] = parts[0]!;
    }
  }

  const singlePairRx = /(?:^|[\s|,;])(\d{1,3})\s*(?:[.):=\-|\t]|\s+)\s*([A-Ea-e])(?=$|[\s|,;.)\]])/g;
  for (const m of keySlice.matchAll(singlePairRx)) {
    const num = Number(m[1]);
    if (!Number.isInteger(num) || num < 1 || num > 300) continue;
    if (answerKeys[num] !== undefined) continue;
    answerKeys[num] = m[2]!.toUpperCase();
  }

  const normUpper = normalized.toUpperCase();
  const normKunciIdx = normUpper.search(/\bKUNCI\s+JAWABAN\b/);
  let normPedomanIdx = -1;
  for (const pm of normUpper.matchAll(/\bPEDOMAN\s+PENILAIAN\b/g)) {
    if (typeof pm.index !== 'number') continue;
    const prefix15 = normUpper.slice(Math.max(0, pm.index - 15), pm.index);
    if (!/(?:DAN|&|\/)\s*$/.test(prefix15) && pm.index > (normKunciIdx >= 0 ? normKunciIdx + 30 : -1)) {
      normPedomanIdx = pm.index;
      break;
    }
  }
  const pedomanSlice = normPedomanIdx >= 0 ? normalized.slice(normPedomanIdx) : normalized;
  const sections: ParsedRubricSection[] = [];
  const headingRx =
    /\b(PILIHAN\s+GANDA\s+KOMPLEKS|PILIHAN\s+GANDA|BENAR\s*(?:-|\/|ATAU|\s+)\s*SALAH|TRUE\s*(?:-|\/|\s+)\s*FALSE|MENJODOHKAN|ISIAN\s+SINGKAT|URAIAN|ESSAY)\b/gi;
  const headingHits: Array<{ rawHeading: string; index: number }> = [];
  for (const hm of pedomanSlice.matchAll(headingRx)) {
    if (typeof hm.index === 'number') {
      headingHits.push({ rawHeading: hm[1]!, index: hm.index });
    }
  }

  for (let i = 0; i < headingHits.length; i += 1) {
    const hit = headingHits[i]!;
    const prevSlice = pedomanSlice.slice(Math.max(0, hit.index - 24), hit.index).toUpperCase();
    if (/(?:SKOR\s+MAX|NILAI\s+AKHIR|\+)\s*$/.test(prevSlice)) continue;

    const nextIdx = i + 1 < headingHits.length ? headingHits[i + 1]!.index : pedomanSlice.length;
    const stopFooter = pedomanSlice.slice(hit.index, nextIdx).search(/\b(?:NILAI\s+AKHIR|CATATAN\s+PENTING)\b/i);
    const blockEnd = stopFooter > 0 ? hit.index + stopFooter : nextIdx;
    const block = pedomanSlice.slice(hit.index, Math.min(blockEnd, hit.index + 500));

    const rangeMatch = block.match(
      /(?:NO(?:MOR)?\.?\s*(?:SOAL)?\s*)?(\d{1,3})\s*(?:s\.?\s*d\.?|sampai(?:\s+dengan)?|hingga|\-|to)\s*(\d{1,3})/i
    );
    if (!rangeMatch) continue;
    const startNum = Number(rangeMatch[1]);
    const endNum = Number(rangeMatch[2]);
    if (!Number.isInteger(startNum) || !Number.isInteger(endNum) || startNum < 1 || endNum < startNum || endNum > 300) {
      continue;
    }

    const itemCount = endNum - startNum + 1;
    let rawScorePerItem = 1;
    const blockWithoutMax = block.replace(/SKOR\s+MAX[\s\S]*$/i, '');
    const perItemScoreMatch = blockWithoutMax.match(
      /(?:DIBERI\s+|MASING\s*-?\s*MASING\s+)?(?:SKOR|BOBOT|POIN)\s*(?:[:=]|ADALAH|SEBESAR)?\s*(\d+(?:[.,]\d+)?)/i
    );
    const multMatch = block.match(/(\d{1,3})\s*[xX×*]\s*(\d+(?:[.,]\d+)?)/);

    if (perItemScoreMatch) {
      rawScorePerItem = parseLocalizedNumber(perItemScoreMatch[1]!);
    } else if (multMatch && Number(multMatch[1]) === itemCount) {
      rawScorePerItem = parseLocalizedNumber(multMatch[2]!);
    }

    const hUpper = hit.rawHeading.toUpperCase();
    const kind: ParsedRubricSection['kind'] = hUpper.includes('KOMPLEKS')
      ? 'pg_kompleks'
      : hUpper.includes('PILIHAN')
        ? 'pg'
        : hUpper.includes('BENAR') || hUpper.includes('TRUE')
          ? 'true_false'
          : 'other';

    const title =
      kind === 'pg_kompleks'
        ? 'Pilihan Ganda Kompleks'
        : kind === 'pg'
          ? 'Pilihan Ganda'
          : kind === 'true_false'
            ? 'Benar - Salah'
            : hit.rawHeading.replace(/\s+/g, ' ').trim();

    let options: string[] = ['A', 'B', 'C', 'D'];
    if (kind === 'true_false') {
      const sectionKeys: string[] = [];
      for (let qNum = startNum; qNum <= endNum; qNum += 1) {
        const k = answerKeys[qNum];
        if (typeof k === 'string') sectionKeys.push(k.toUpperCase());
      }
      if (sectionKeys.length > 0 && sectionKeys.every((k) => k === 'A' || k === 'B')) {
        options = ['A', 'B'];
      } else if (sectionKeys.length > 0 && sectionKeys.every((k) => k === 'B' || k === 'S')) {
        options = ['B', 'S'];
      } else {
        options = ['Benar', 'Salah'];
      }
    } else {
      const hasEKey = Array.from({ length: itemCount }, (_, idx) => answerKeys[startNum + idx]).some((k) =>
        Array.isArray(k) ? k.includes('E') : k === 'E'
      );
      if (hasEKey) options = ['A', 'B', 'C', 'D', 'E'];
    }

    sections.push({
      title,
      kind,
      startNum,
      endNum,
      rawScorePerItem,
      options,
    });
  }

  const maxKeyNum = Object.keys(answerKeys).reduce((max, k) => Math.max(max, Number(k) || 0), 0);
  const maxSectionEnd = sections.reduce((max, s) => Math.max(max, s.endNum), 0);
  const questionCount = Math.max(maxKeyNum, maxSectionEnd);

  if (questionCount <= 0 || (Object.keys(answerKeys).length === 0 && sections.length === 0)) {
    return null;
  }

  const rawMaxScore =
    sections.length > 0
      ? sections.reduce((sum, s) => sum + (s.endNum - s.startNum + 1) * s.rawScorePerItem, 0)
      : null;

  return {
    questionCount,
    answerKeys,
    sections,
    rawMaxScore,
  };
}

function mergeAssessmentBlueprints(
  current: ParsedAssessmentBlueprint | null,
  incoming: ParsedAssessmentBlueprint | null
): ParsedAssessmentBlueprint | null {
  if (!current) return incoming;
  if (!incoming) return current;
  const mergedKeys: Record<number, string | string[]> = { ...current.answerKeys, ...incoming.answerKeys };
  const sections = incoming.sections.length > 0 ? incoming.sections : current.sections;
  const maxKey = Object.keys(mergedKeys).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
  const maxSec = sections.reduce((m, s) => Math.max(m, s.endNum), 0);
  const rawMaxScore =
    sections.length > 0
      ? sections.reduce((sum, s) => sum + (s.endNum - s.startNum + 1) * s.rawScorePerItem, 0)
      : incoming.rawMaxScore ?? current.rawMaxScore;
  return {
    questionCount: Math.max(maxKey, maxSec, current.questionCount, incoming.questionCount),
    answerKeys: mergedKeys,
    sections,
    rawMaxScore,
  };
}

function extractSpreadsheetTables(
  bytes: Uint8Array,
  filename: string
): Array<{ label: string; rows: string[][] }> {
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (isZip) {
    try {
      const sheets = parseAllXlsxSheets(bytes);
      if (sheets.length > 0) {
        return sheets.map((s) => ({ label: s.sheetName, rows: s.rows }));
      }
    } catch (err) {
      void err;
    }

    const buf = Buffer.from(bytes);
    const entries = listZipEntries(buf);
    const sharedEntry = entries.find((e) => e.name === 'xl/sharedStrings.xml');
    const sharedStrings: string[] = [];
    if (sharedEntry) {
      const sharedXml = readZipEntryUtf8(buf, sharedEntry) ?? '';
      const siMatches = sharedXml.match(/<si\b[\s\S]*?<\/si>/gi) ?? [];
      for (const si of siMatches) {
        const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/gi) ?? [];
        sharedStrings.push(
          tMatches
            .map((t) => decodeXmlEntities(t.replace(/^<t\b[^>]*>/i, '').replace(/<\/t>$/i, '')))
            .join('')
        );
      }
    }
    const sheets = entries
      .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .slice(0, 30);
    const out: Array<{ label: string; rows: string[][] }> = [];
    sheets.forEach((sh, idx) => {
      const xml = readZipEntryUtf8(buf, sh);
      if (!xml) return;
      const rowsXml = xml.match(/<row\b[\s\S]*?<\/row>/gi) ?? [];
      const rows: string[][] = [];
      for (const rowXml of rowsXml.slice(0, 300)) {
        const cellMatches = rowXml.match(/<c\b[\s\S]*?<\/c>/gi) ?? [];
        const vals: string[] = [];
        for (const cXml of cellMatches) {
          const isShared = /\bt\s*=\s*["']s["']/i.test(cXml);
          const vMatch = cXml.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
          if (vMatch) {
            const rawV = decodeXmlEntities(vMatch[1] ?? '').trim();
            if (isShared) {
              const sIdx = Number.parseInt(rawV, 10);
              vals.push(Number.isFinite(sIdx) && sharedStrings[sIdx] ? sharedStrings[sIdx] : '');
            } else {
              vals.push(rawV);
            }
          } else {
            const tMatch = cXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/i);
            vals.push(tMatch?.[1] ? decodeXmlEntities(tMatch[1]) : '');
          }
        }
        if (vals.some((v) => v.trim() !== '')) rows.push(vals);
      }
      out.push({ label: `Sheet ${idx + 1}`, rows });
    });
    return out;
  }

  const rawText = new TextDecoder('utf-8').decode(bytes);
  if (/<Workbook\b/i.test(rawText)) {
    return [{ label: filename, rows: parseSpreadsheetXmlTable(rawText) }];
  }
  return [{ label: filename, rows: parseCsvTable(rawText) }];
}

function extractSpreadsheetFallbackText(bytes: Uint8Array, filename: string): string {
  const tables = extractSpreadsheetTables(bytes, filename);
  const chunks: string[] = [];
  for (const tbl of tables) {
    const lines = tbl.rows
      .map((r) => r.map((c) => c.trim()).filter(Boolean).join(' | '))
      .filter(Boolean);
    if (lines.length === 0) continue;
    chunks.push(tables.length > 1 ? `[Sheet: ${tbl.label}]\n${lines.join('\n')}` : lines.join('\n'));
  }
  return chunks.join('\n\n');
}

function decodeHexToString(hexClean: string, cmap: Map<string, string>): string {
  const hex = hexClean.replace(/\s+/g, '');
  if (!hex) return '';
  if (cmap.has(hex.toUpperCase())) {
    return cmap.get(hex.toUpperCase()) ?? '';
  }
  const evenHex = hex.length % 2 === 1 ? `${hex}0` : hex;
  const rawBytes = Buffer.from(evenHex, 'hex');
  if (rawBytes.length >= 2 && rawBytes[0] === 0xfe && rawBytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < rawBytes.length; i += 2) {
      out += String.fromCharCode((rawBytes[i] << 8) | rawBytes[i + 1]);
    }
    return out;
  }
  if (cmap.size > 0 && evenHex.length >= 4 && evenHex.length % 4 === 0) {
    let mapped = '';
    let allMapped = true;
    for (let i = 0; i < evenHex.length; i += 4) {
      const key4 = evenHex.slice(i, i + 4).toUpperCase();
      const ch = cmap.get(key4);
      if (ch !== undefined) {
        mapped += ch;
      } else {
        allMapped = false;
        break;
      }
    }
    if (allMapped && mapped) return mapped;
  }
  if (cmap.size > 0 && evenHex.length >= 2 && evenHex.length % 2 === 0) {
    let mapped = '';
    let anyMapped = false;
    for (let i = 0; i < evenHex.length; i += 2) {
      const key2 = evenHex.slice(i, i + 2).toUpperCase();
      const ch = cmap.get(key2);
      if (ch !== undefined) {
        mapped += ch;
        anyMapped = true;
      } else {
        mapped += String.fromCharCode(Number.parseInt(key2, 16));
      }
    }
    if (anyMapped) return mapped;
  }
  return rawBytes.toString('latin1');
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i += 1;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\r') {
      if (raw[i + 1] === '\n') i += 1;
    } else if (next === '\n') {
      // PDF line continuation
    } else if (next >= '0' && next <= '7') {
      let oct = next;
      for (let k = 0; k < 2 && i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7'; k++) {
        i += 1;
        oct += raw[i];
      }
      out += String.fromCharCode(Number.parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  if (out.length >= 2 && out.charCodeAt(0) === 0xfe && out.charCodeAt(1) === 0xff) {
    let utf16 = '';
    for (let i = 2; i + 1 < out.length; i += 2) {
      utf16 += String.fromCharCode((out.charCodeAt(i) << 8) | out.charCodeAt(i + 1));
    }
    return utf16;
  }
  return out;
}

function parseToUnicodeCmap(streamText: string, cmap: Map<string, string>): void {
  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfCharRegex.exec(streamText)) !== null) {
    const pairRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRegex.exec(m[1])) !== null) {
      const src = p[1].toUpperCase();
      const dstBytes = Buffer.from(p[2], 'hex');
      let unicodeStr = '';
      if (dstBytes.length >= 2 && dstBytes.length % 2 === 0) {
        for (let i = 0; i < dstBytes.length; i += 2) {
          unicodeStr += String.fromCodePoint((dstBytes[i] << 8) | dstBytes[i + 1]);
        }
      } else {
        unicodeStr = dstBytes.toString('utf8');
      }
      if (unicodeStr) cmap.set(src, unicodeStr);
    }
  }

  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRegex.exec(streamText)) !== null) {
    const rangeRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let r: RegExpExecArray | null;
    while ((r = rangeRegex.exec(m[1])) !== null) {
      const start = Number.parseInt(r[1], 16);
      const end = Number.parseInt(r[2], 16);
      let dst = Number.parseInt(r[3], 16);
      const width = r[1].length;
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start && end - start <= 512) {
        for (let code = start; code <= end; code += 1, dst += 1) {
          cmap.set(code.toString(16).toUpperCase().padStart(width, '0'), String.fromCodePoint(dst));
        }
      }
    }
  }
}

function readBalancedPdfLiteral(source: string, startParenIdx: number): { value: string; nextIndex: number } {
  let depth = 0;
  let content = '';
  let i = startParenIdx;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\') {
      const next = source[i + 1];
      if (next !== undefined) {
        content += ch + next;
        i += 2;
        continue;
      }
    }
    if (ch === '(') {
      if (depth > 0) content += ch;
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return { value: decodePdfLiteralString(content), nextIndex: i + 1 };
      }
      content += ch;
    } else {
      content += ch;
    }
    i += 1;
  }
  return { value: decodePdfLiteralString(content), nextIndex: i };
}

function extractTextFromPdfContentStream(content: string, cmap: Map<string, string>): string {
  const chunks: string[] = [];
  const btEtBlocks = content.match(/\bBT\b[\s\S]*?\bET\b/g);
  const segments = btEtBlocks && btEtBlocks.length > 0 ? btEtBlocks : [content];

  for (const seg of segments) {
    let i = 0;
    const lineParts: string[] = [];
    while (i < seg.length) {
      const ch = seg[i];
      if (ch === '(') {
        const lit = readBalancedPdfLiteral(seg, i);
        i = lit.nextIndex;
        const after = seg.slice(i, i + 16);
        if (/^\s*(?:Tj|'|")/.test(after) && lit.value) {
          lineParts.push(lit.value);
        }
        continue;
      }
      if (ch === '<' && seg[i + 1] !== '<') {
        const closeIdx = seg.indexOf('>', i + 1);
        if (closeIdx > i) {
          const hexRaw = seg.slice(i + 1, closeIdx);
          i = closeIdx + 1;
          const after = seg.slice(i, i + 16);
          if (/^\s*(?:Tj|'|")/.test(after)) {
            const decoded = decodeHexToString(hexRaw, cmap);
            if (decoded) lineParts.push(decoded);
          }
          continue;
        }
      }
      if (ch === '[') {
        const closeArr = seg.indexOf(']', i + 1);
        if (closeArr > i && closeArr - i < 16000) {
          const after = seg.slice(closeArr + 1, closeArr + 12);
          if (/^\s*TJ\b/.test(after)) {
            const inner = seg.slice(i + 1, closeArr);
            let k = 0;
            let arrText = '';
            while (k < inner.length) {
              if (inner[k] === '(') {
                const lit = readBalancedPdfLiteral(inner, k);
                arrText += lit.value;
                k = lit.nextIndex;
              } else if (inner[k] === '<' && inner[k + 1] !== '<') {
                const endHex = inner.indexOf('>', k + 1);
                if (endHex > k) {
                  arrText += decodeHexToString(inner.slice(k + 1, endHex), cmap);
                  k = endHex + 1;
                } else {
                  k += 1;
                }
              } else if (inner[k] === '-' || (inner[k] >= '0' && inner[k] <= '9')) {
                const numMatch = inner.slice(k).match(/^-?\d+(?:\.\d+)?/);
                if (numMatch) {
                  const kern = Number(numMatch[0]);
                  if (kern <= -140 && !arrText.endsWith(' ')) {
                    arrText += ' ';
                  }
                  k += numMatch[0].length;
                } else {
                  k += 1;
                }
              } else {
                k += 1;
              }
            }
            if (arrText) lineParts.push(arrText);
            i = closeArr + 1;
            continue;
          }
        }
      }
      if (ch === 'T' && (seg[i + 1] === 'd' || seg[i + 1] === 'D' || seg[i + 1] === '*')) {
        if (lineParts.length > 0 && lineParts[lineParts.length - 1] !== '\n') {
          lineParts.push('\n');
        }
      }
      i += 1;
    }
    const merged = lineParts.join(' ').replace(/[ \t]*\n[ \t]*/g, '\n').trim();
    if (merged) chunks.push(merged);
  }
  return chunks.join('\n');
}

export function extractTextFromPdfBytes(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  const latin = buf.toString('latin1');
  const decodedStreams: string[] = [];
  const cmap = new Map<string, string>();

  const streamRegex = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  let scannedStreams = 0;

  while ((m = streamRegex.exec(latin)) !== null && scannedStreams < 200) {
    scannedStreams += 1;
    const dataStart = m.index + m[0].length;
    const endIdx = latin.indexOf('endstream', dataStart);
    if (endIdx < 0) break;

    let sliceEnd = endIdx;
    if (sliceEnd > dataStart && bytes[sliceEnd - 1] === 0x0a) sliceEnd -= 1;
    if (sliceEnd > dataStart && bytes[sliceEnd - 1] === 0x0d) sliceEnd -= 1;

    const dictWindow = latin.slice(Math.max(0, m.index - 600), m.index);
    const isFlate = /\/FlateDecode\b|\/Fl\b/.test(dictWindow);
    const rawSlice = buf.subarray(dataStart, sliceEnd);
    let streamText = '';

    if (isFlate) {
      try {
        streamText = inflateSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES }).toString('latin1');
      } catch (err) {
        void err;
        try {
          streamText = inflateRawSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES }).toString('latin1');
        } catch (innerErr) {
          void innerErr;
          streamText = '';
        }
      }
    } else {
      streamText = rawSlice.toString('latin1');
    }

    if (streamText) {
      if (streamText.includes('beginbfchar') || streamText.includes('beginbfrange')) {
        parseToUnicodeCmap(streamText, cmap);
      }
      if (/\bBT\b|\bTj\b|\bTJ\b/.test(streamText)) {
        decodedStreams.push(streamText);
      }
    }
    streamRegex.lastIndex = endIdx + 9;
  }

  // Fallback for uncompressed PDFs that put BT ... ET outside explicit stream blocks
  if (decodedStreams.length === 0 && /\bBT\b[\s\S]*?\bET\b/.test(latin)) {
    decodedStreams.push(latin);
  }

  const outTexts = decodedStreams
    .map((s) => extractTextFromPdfContentStream(s, cmap))
    .map((s) => s.trim())
    .filter(Boolean);

  return outTexts.join('\n\n');
}

function extractTextFromAttachmentBytes(params: {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
}): string {
  const { bytes, filename, mimeType } = params;
  if (bytes.byteLength === 0) return '';

  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const mime = mimeType.split(';')[0].trim().toLowerCase();

  try {
    if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      ext === 'docx'
    ) {
      const docx = extractHtmlFromDocxBytes(bytes);
      return htmlToReadableText(docx.html) || docx.plainTextPreview;
    }

    if (
      mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
      ext === 'pptx'
    ) {
      return extractPptxText(bytes);
    }

    if (
      mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mime === 'text/csv' ||
      mime === 'application/csv' ||
      ext === 'xlsx' ||
      ext === 'csv'
    ) {
      return extractSpreadsheetFallbackText(bytes, filename);
    }

    if (mime === 'application/pdf' || ext === 'pdf') {
      return extractTextFromPdfBytes(bytes);
    }

    if (
      mime === 'text/plain' ||
      mime === 'text/markdown' ||
      mime === 'application/json' ||
      ext === 'txt' ||
      ext === 'md' ||
      ext === 'json' ||
      ext === 'log'
    ) {
      for (let i = 0; i < Math.min(bytes.byteLength, 4096); i++) {
        if (bytes[i] === 0x00) return '';
      }
      return new TextDecoder('utf-8').decode(bytes);
    }
  } catch (err) {
    void err;
    return '';
  }

  return '';
}

function canAttachBinaryMediaPart(mimeType: string, kind: CopilotAttachmentInput['kind']): boolean {
  const mime = mimeType.split(';')[0].trim().toLowerCase();
  if (kind === 'image') {
    return (
      mime === 'image/png' ||
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      mime === 'image/webp' ||
      mime === 'image/gif'
    );
  }
  if (mime === 'application/pdf') return true;
  if (kind === 'audio' && mime.startsWith('audio/')) return true;
  if (kind === 'video' && mime.startsWith('video/')) return true;
  return false;
}

/**
 * Reads uploaded attachments safely from object storage, extracts readable text
 * from documents/PDFs/spreadsheets/presentations, and prepares bounded binary
 * media parts for multimodal BYOK providers while redacting student PII hints.
 */
export async function extractCopilotAttachmentsContext(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  workspaceId: string;
  attachments: CopilotAttachmentInput[];
}): Promise<ExtractedAttachmentsBundle> {
  const items: ExtractedAttachmentItem[] = [];
  const mediaParts: ByokMediaPart[] = [];
  const fileIds: string[] = [];
  const parsedRosters: ParsedClassRosterSection[] = [];
  let assessmentBlueprint: ParsedAssessmentBlueprint | null = null;
  let remainingTextBudget = MAX_TOTAL_ATTACHMENT_CHARS;
  let totalMediaBytes = 0;
  let readableCount = 0;

  for (const att of params.attachments) {
    const cleanMime = (att.mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const ext = att.filename.split('.').pop()?.toLowerCase() ?? '';
    let storedBytes: Uint8Array | null = null;
    let storedExtractedText = '';

    if (att.fileId) {
      const fileRecord = await params.store.findFileById(params.workspaceId, att.fileId);
      if (fileRecord && fileRecord.workspaceId === params.workspaceId && fileRecord.scanStatus === 'ready') {
        fileIds.push(fileRecord.id);
        storedExtractedText = fileRecord.extractedText ?? '';
        const byteCap = Math.min(fileRecord.sizeBytes, MAX_ATTACHMENT_READ_BYTES);
        if (byteCap > 0) {
          storedBytes = await params.adapters.storage.getObjectRange(fileRecord.storageKey, 0, byteCap - 1);
        }
      }
    }

    const isSpreadsheet =
      cleanMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      cleanMime === 'text/csv' ||
      cleanMime === 'application/csv' ||
      ext === 'xlsx' ||
      ext === 'csv';

    let fileRosters: ParsedClassRosterSection[] = [];
    if (storedBytes && storedBytes.byteLength > 0 && isSpreadsheet) {
      try {
        const tables = extractSpreadsheetTables(storedBytes, att.filename);
        fileRosters = extractClassRostersFromTables(tables);
        parsedRosters.push(...fileRosters);
      } catch (err) {
        void err;
      }
    }

    const rawBytesExtracted =
      storedBytes && storedBytes.byteLength > 0
        ? extractTextFromAttachmentBytes({
            bytes: storedBytes,
            filename: att.filename,
            mimeType: cleanMime,
          })
        : '';

    const fullUnredactedDocText = [rawBytesExtracted, storedExtractedText, att.extractedTextHint ?? '']
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n\n');

    let foundBlueprintForFile: ParsedAssessmentBlueprint | null = null;
    if (fullUnredactedDocText) {
      if (!isSpreadsheet && /\b(?:DAFTAR\s+HADIR|KELAS\s+(?:VII|VIII|IX|[789]))/i.test(fullUnredactedDocText)) {
        try {
          const csvTables = [{ label: att.filename, rows: parseCsvTable(fullUnredactedDocText) }];
          const textRosters = extractClassRostersFromTables(csvTables);
          if (textRosters.length > 0) {
            fileRosters = [...fileRosters, ...textRosters];
            parsedRosters.push(...textRosters);
          }
        } catch (err) {
          void err;
        }
      }
      foundBlueprintForFile = extractAssessmentBlueprintFromText(fullUnredactedDocText);
      if (foundBlueprintForFile) {
        assessmentBlueprint = mergeAssessmentBlueprints(assessmentBlueprint, foundBlueprintForFile);
      }
    }

    const mergedRawText =
      fileRosters.length > 0 && !foundBlueprintForFile
        ? `Daftar hadir siswa berhasil dibaca secara lokal (${fileRosters.map((r) => `Kelas ${r.classCode}${r.academicYear ? ` ${r.academicYear}` : ''}: ${r.students.length} siswa`).join('; ')}).`
        : fullUnredactedDocText;

    const perFileLimit = Math.min(MAX_CHARS_PER_FILE, Math.max(400, remainingTextBudget));
    const safeExtractedText =
      remainingTextBudget > 0 ? sanitizeExtractedAttachmentText(mergedRawText, perFileLimit) : '';
    if (safeExtractedText) {
      remainingTextBudget = Math.max(0, remainingTextBudget - safeExtractedText.length);
    }

    let mediaAttached = false;
    if (
      storedBytes &&
      storedBytes.byteLength > 0 &&
      storedBytes.byteLength <= MAX_MEDIA_PART_BYTES &&
      totalMediaBytes + storedBytes.byteLength <= MAX_TOTAL_MEDIA_BYTES &&
      canAttachBinaryMediaPart(cleanMime, att.kind)
    ) {
      mediaParts.push({
        kind: att.kind,
        mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
        dataBase64: Buffer.from(storedBytes).toString('base64'),
        filename: att.filename,
      });
      totalMediaBytes += storedBytes.byteLength;
      mediaAttached = true;
    }

    if (safeExtractedText || mediaAttached) {
      readableCount += 1;
    }

    const readStatus: ExtractedAttachmentItem['readStatus'] =
      safeExtractedText && mediaAttached
        ? 'text_and_media'
        : safeExtractedText
          ? 'text_extracted'
          : mediaAttached
            ? 'media_attached'
            : 'metadata_only';

    items.push({
      filename: stripForbiddenChars(att.filename),
      mimeType: cleanMime,
      kind: att.kind,
      extractedText: safeExtractedText,
      mediaAttached,
      readStatus,
    });
  }

  const combinedTextContext = items
    .filter((it) => it.extractedText.length > 0)
    .map((it) => `[Isi Lampiran: ${it.filename} (${it.mimeType})]\n${it.extractedText}`)
    .join('\n\n---\n\n')
    .slice(0, MAX_TOTAL_ATTACHMENT_CHARS);

  return {
    items,
    combinedTextContext,
    mediaParts,
    fileIds,
    readableCount,
    parsedRosters,
    assessmentBlueprint,
  };
}
