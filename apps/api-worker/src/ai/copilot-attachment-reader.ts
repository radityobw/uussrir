import { inflateRawSync, inflateSync } from 'node:zlib';
import type { AdapterRegistry, ByokMediaPart } from '@uussrir/adapters/worker';
import {
  parseCsvTable,
  parseSpreadsheetXmlTable,
  parseStudentSpreadsheetBuffer,
  pseudonymizeStudentText,
  sanitizeCopilotMarkdown,
} from '@uussrir/validators';
import { extractHtmlFromDocxBytes } from '../exporters/docx-importer.js';
import type { WorkspaceStore } from '../store/types.js';

export const MAX_ATTACHMENT_READ_BYTES = 6 * 1024 * 1024;
export const MAX_MEDIA_PART_BYTES = 4 * 1024 * 1024;
export const MAX_TOTAL_MEDIA_BYTES = 6 * 1024 * 1024;
export const MAX_CHARS_PER_FILE = 12_000;
export const MAX_TOTAL_ATTACHMENT_CHARS = 24_000;
const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 4 * 1024 * 1024;
const MAX_ZIP_BOMB_RATIO = 100;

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

function extractSpreadsheetFallbackText(bytes: Uint8Array, filename: string): string {
  try {
    const parsed = parseStudentSpreadsheetBuffer(bytes, filename);
    const lines = [parsed.headers.join(' | '), ...parsed.rows.map((r) => r.join(' | '))];
    return lines.filter((l) => l.replace(/\|/g, '').trim().length > 0).join('\n');
  } catch (err) {
    void err;
  }

  // Fallback for single-row spreadsheets or non-standard workbook XML
  const buf = Buffer.from(bytes);
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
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
      .slice(0, 6);
    const parts: string[] = [];
    for (const sh of sheets) {
      const xml = readZipEntryUtf8(buf, sh);
      if (!xml) continue;
      const rows = xml.match(/<row\b[\s\S]*?<\/row>/gi) ?? [];
      for (const rowXml of rows.slice(0, 200)) {
        const cellMatches = rowXml.match(/<c\b[\s\S]*?<\/c>/gi) ?? [];
        const vals: string[] = [];
        for (const cXml of cellMatches) {
          const isShared = /\bt\s*=\s*["']s["']/i.test(cXml);
          const vMatch = cXml.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
          if (vMatch) {
            const rawV = decodeXmlEntities(vMatch[1] ?? '').trim();
            if (isShared) {
              const idx = Number.parseInt(rawV, 10);
              if (Number.isFinite(idx) && sharedStrings[idx]) vals.push(sharedStrings[idx]);
            } else if (rawV) {
              vals.push(rawV);
            }
          } else {
            const tMatch = cXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/i);
            if (tMatch?.[1]) vals.push(decodeXmlEntities(tMatch[1]));
          }
        }
        if (vals.length > 0) parts.push(vals.join(' | '));
      }
    }
    return parts.join('\n');
  }

  const rawText = new TextDecoder('utf-8').decode(bytes);
  if (/<Workbook\b/i.test(rawText)) {
    const tbl = parseSpreadsheetXmlTable(rawText);
    return tbl.map((r) => r.filter(Boolean).join(' | ')).filter(Boolean).join('\n');
  }
  const csv = parseCsvTable(rawText);
  return csv.map((r) => r.filter(Boolean).join(' | ')).filter(Boolean).join('\n');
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
  let remainingTextBudget = MAX_TOTAL_ATTACHMENT_CHARS;
  let totalMediaBytes = 0;
  let readableCount = 0;

  for (const att of params.attachments) {
    const cleanMime = (att.mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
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

    const rawBytesExtracted =
      storedBytes && storedBytes.byteLength > 0
        ? extractTextFromAttachmentBytes({
            bytes: storedBytes,
            filename: att.filename,
            mimeType: cleanMime,
          })
        : '';

    const mergedRawText = [rawBytesExtracted, storedExtractedText, att.extractedTextHint ?? '']
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n\n');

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
  };
}
