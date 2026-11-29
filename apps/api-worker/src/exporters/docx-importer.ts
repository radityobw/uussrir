import { inflateRawSync } from 'node:zlib';
import { sanitizeRichDocumentHtml } from '@uussrir/validators';

const MAX_DOCX_RAW_BYTES = 4 * 1024 * 1024;
const MAX_XML_UNCOMPRESSED_BYTES = 5 * 1024 * 1024;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)));
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function findCentralDirectoryEntry(
  buf: Buffer,
  targetName: string
): { compressionMethod: number; compressedSize: number; uncompressedSize: number; localHeaderOffset: number } | null {
  // Scan backwards for End of Central Directory (PK\x05\x06)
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
      while (cursor + 46 <= cdOffset + cdSize) {
        if (buf.readUInt32LE(cursor) !== 0x02014b50) break;
        const compressionMethod = buf.readUInt16LE(cursor + 10);
        const compressedSize = buf.readUInt32LE(cursor + 20);
        const uncompressedSize = buf.readUInt32LE(cursor + 24);
        const nameLen = buf.readUInt16LE(cursor + 28);
        const extraLen = buf.readUInt16LE(cursor + 30);
        const commentLen = buf.readUInt16LE(cursor + 32);
        const localHeaderOffset = buf.readUInt32LE(cursor + 42);
        const entryName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
        if (entryName === targetName) {
          return { compressionMethod, compressedSize, uncompressedSize, localHeaderOffset };
        }
        cursor += 46 + nameLen + extraLen + commentLen;
      }
    }
  }

  // Fallback linear local header scan if sizes were written directly in LFH
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compressionMethod = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const uncompressedSize = buf.readUInt32LE(offset + 22);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const entryName = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    if (entryName === targetName && compressedSize > 0) {
      return { compressionMethod, compressedSize, uncompressedSize, localHeaderOffset: offset };
    }
    if (compressedSize === 0) break;
    offset += 30 + nameLen + extraLen + compressedSize;
  }

  return null;
}

function extractEntryBytes(buf: Buffer, entryName: string): Buffer {
  const entry = findCentralDirectoryEntry(buf, entryName);
  if (!entry) {
    throw new Error('Dokumen .docx tidak memiliki berkas word/document.xml.');
  }

  const lfh = entry.localHeaderOffset;
  if (lfh + 30 > buf.length || buf.readUInt32LE(lfh) !== 0x04034b50) {
    throw new Error('Header ZIP di dalam dokumen .docx tidak valid.');
  }
  const nameLen = buf.readUInt16LE(lfh + 26);
  const extraLen = buf.readUInt16LE(lfh + 28);
  const dataStart = lfh + 30 + nameLen + extraLen;
  const compSize = entry.compressedSize || buf.readUInt32LE(lfh + 18);
  if (compSize <= 0 || dataStart + compSize > buf.length) {
    throw new Error('Ukuran data word/document.xml di dalam .docx tidak valid.');
  }

  if (entry.uncompressedSize > MAX_XML_UNCOMPRESSED_BYTES) {
    throw new Error('Isi dokumen .docx melebihi batas aman 5 MB.');
  }
  if (compSize > 0 && entry.uncompressedSize / compSize > 100) {
    throw new Error('Rasio kompresi .docx tidak wajar dan ditolak demi keamanan.');
  }

  const slice = buf.subarray(dataStart, dataStart + compSize);
  if (entry.compressionMethod === 0) {
    return slice;
  }
  if (entry.compressionMethod === 8) {
    const out = inflateRawSync(slice, { maxOutputLength: MAX_XML_UNCOMPRESSED_BYTES });
    if (compSize > 0 && out.length / compSize > 100) {
      throw new Error('Rasio dekompresi .docx melebihi batas aman.');
    }
    return out;
  }
  throw new Error('Metode kompresi .docx belum didukung.');
}

function convertRunsXmlToHtml(pInnerXml: string): string {
  const runMatches = pInnerXml.match(/<w:r\b[\s\S]*?<\/w:r>/g);
  if (!runMatches || runMatches.length === 0) {
    // Handle simple paragraph text if wrapped outside <w:r>
    const bare = decodeXmlEntities(pInnerXml.replace(/<[^>]+>/g, ''));
    return escapeHtmlText(bare);
  }

  const out: string[] = [];
  for (const runXml of runMatches) {
    if (/<w:br\b[^>]*w:type="page"/i.test(runXml)) {
      out.push('<hr data-page-break="1" style="border-top: 2px dashed #C79A3A; margin: 14px 0; page-break-after: always;" />');
      continue;
    }
    const rPrMatch = runXml.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/);
    const rPr = rPrMatch ? rPrMatch[0] : '';
    const isBold = /<w:b(?:\s+w:val="(?:true|1)")?\s*\/?>/i.test(rPr) && !/<w:b\s+w:val="(?:false|0)"/i.test(rPr);
    const isItalic = /<w:i(?:\s+w:val="(?:true|1)")?\s*\/?>/i.test(rPr) && !/<w:i\s+w:val="(?:false|0)"/i.test(rPr);
    const isUnderline = /<w:u\b/i.test(rPr) && !/<w:u\s+w:val="none"/i.test(rPr);
    const isStrike = /<w:strike\b/i.test(rPr) && !/<w:strike\s+w:val="(?:false|0)"/i.test(rPr);

    const textTokens: string[] = [];
    const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\b[^>]*\/>/g;
    let m: RegExpExecArray | null;
    while ((m = tRegex.exec(runXml)) !== null) {
      if (m[1] !== undefined) {
        textTokens.push(escapeHtmlText(decodeXmlEntities(m[1])));
      } else if (m[0].startsWith('<w:tab')) {
        textTokens.push('&nbsp;&nbsp;&nbsp;&nbsp;');
      } else {
        textTokens.push('<br />');
      }
    }

    let chunk = textTokens.join('');
    if (!chunk) continue;
    if (isBold) chunk = `<strong>${chunk}</strong>`;
    if (isItalic) chunk = `<em>${chunk}</em>`;
    if (isUnderline) chunk = `<u>${chunk}</u>`;
    if (isStrike) chunk = `<s>${chunk}</s>`;
    out.push(chunk);
  }
  return out.join('');
}

function convertParagraphXmlToHtml(pXml: string): { html: string; isListItem: boolean } {
  const pPrMatch = pXml.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[0] : '';
  const styleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
  const styleVal = (styleMatch?.[1] ?? '').toLowerCase();
  const alignMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/i);
  const alignVal = alignMatch?.[1]?.toLowerCase();
  const textAlign =
    alignVal === 'center'
      ? 'center'
      : alignVal === 'right'
        ? 'right'
        : alignVal === 'both' || alignVal === 'justify'
          ? 'justify'
          : '';
  const isListItem = /<w:numPr\b/i.test(pPr) || styleVal.includes('list');

  const body = convertRunsXmlToHtml(pXml);
  if (!body.trim()) {
    return { html: '<p><br /></p>', isListItem: false };
  }
  if (body.includes('data-page-break="1"') && body.replace(/<hr[^>]*>/g, '').trim() === '') {
    return { html: body, isListItem: false };
  }

  const styleAttr = textAlign ? ` style="text-align: ${textAlign};"` : '';
  if (isListItem) {
    return { html: `<li${styleAttr}>${body}</li>`, isListItem: true };
  }
  if (styleVal.includes('heading1') || styleVal === 'title' || styleVal === '1') {
    return { html: `<h1${styleAttr}>${body}</h1>`, isListItem: false };
  }
  if (styleVal.includes('heading2') || styleVal === 'subtitle' || styleVal === '2') {
    return { html: `<h2${styleAttr}>${body}</h2>`, isListItem: false };
  }
  if (styleVal.includes('heading3') || styleVal === '3') {
    return { html: `<h3${styleAttr}>${body}</h3>`, isListItem: false };
  }
  return { html: `<p${styleAttr}>${body}</p>`, isListItem: false };
}

function convertTableXmlToHtml(tblXml: string): string {
  const rowMatches = tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
  if (rowMatches.length === 0) return '';

  const rowsHtml = rowMatches.map((rowXml, rowIdx) => {
    const cellMatches = rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
    const tag = rowIdx === 0 ? 'th' : 'td';
    const cellsHtml = cellMatches
      .map((cellXml) => {
        const paras = cellXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
        const inner = paras
          .map((p) => convertRunsXmlToHtml(p))
          .filter(Boolean)
          .join('<br />');
        const cellStyle =
          rowIdx === 0
            ? 'background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0; text-align: left;'
            : 'padding: 6px 8px; border: 1px solid #E2D9C8; vertical-align: top;';
        return `<${tag} style="${cellStyle}">${inner || '&nbsp;'}</${tag}>`;
      })
      .join('');
    return `<tr>${cellsHtml}</tr>`;
  });

  return `<table style="width: 100%; border-collapse: collapse; margin: 10px 0;"><tbody>${rowsHtml.join('')}</tbody></table>`;
}

/**
 * Extracts clean, sanitized rich HTML from binary Microsoft Word (.docx) bytes.
 */
export function extractHtmlFromDocxBytes(bytes: Uint8Array): {
  html: string;
  plainTextPreview: string;
  wordCount: number;
} {
  if (bytes.byteLength < 30 || bytes.byteLength > MAX_DOCX_RAW_BYTES) {
    throw new Error('Ukuran file .docx harus antara 30 byte hingga 4 MB.');
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new Error('File yang dipilih bukan format Word (.docx) yang valid.');
  }

  const buf = Buffer.from(bytes);
  const docXml = extractEntryBytes(buf, 'word/document.xml').toString('utf8');
  const bodyMatch = docXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  // Tokenize top-level tables and paragraphs inside w:body
  const tokenRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
  const blocks: string[] = [];
  let inList = false;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(bodyXml)) !== null) {
    const chunk = m[0];
    if (chunk.startsWith('<w:tbl')) {
      if (inList) {
        blocks.push('</ul>');
        inList = false;
      }
      const tblHtml = convertTableXmlToHtml(chunk);
      if (tblHtml) blocks.push(tblHtml);
    } else {
      const { html, isListItem } = convertParagraphXmlToHtml(chunk);
      if (isListItem) {
        if (!inList) {
          blocks.push('<ul>');
          inList = true;
        }
        blocks.push(html);
      } else {
        if (inList) {
          blocks.push('</ul>');
          inList = false;
        }
        blocks.push(html);
      }
    }
  }
  if (inList) blocks.push('</ul>');

  const combined = blocks.join('\n') || '<p></p>';
  const sanitized = sanitizeRichDocumentHtml(combined);
  const plainTextPreview = decodeXmlEntities(sanitized.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const wordCount = plainTextPreview ? plainTextPreview.split(/\s+/).length : 0;

  return {
    html: sanitized,
    plainTextPreview: plainTextPreview.slice(0, 400),
    wordCount,
  };
}
