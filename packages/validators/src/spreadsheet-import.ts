import { inflateRawSync } from 'node:zlib';

const MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;
const MAX_ZIP_ENTRIES = 300;
const MAX_INFLATED_TOTAL_BYTES = 20 * 1024 * 1024;

export interface ParsedSpreadsheetResult {
  format: 'csv' | 'xls_xml' | 'xlsx';
  headers: string[];
  rows: string[][];
}

export interface BulkColumnMapping {
  studentCode: number | null;
  fullName: number | null;
  className: number | null;
  academicYearLabel: number | null;
  email: number | null;
  guardianName: number | null;
  guardianRelation: number | null;
  guardianContact: number | null;
  consentStatus: number | null;
  initialPassword: number | null;
}

export function cleanImportedCell(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith("'") && trimmed.length > 1) {
    const after = trimmed.slice(1);
    if (/^\+\d/.test(after) || /^\d+$/.test(after)) {
      return after.trim();
    }
  }
  return trimmed;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function countUnquotedChar(line: string, target: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === target) {
      count++;
    }
  }
  return count;
}

export function parseCsvTable(text: string): string[][] {
  const normalized = text.replace(/^\uFEFF/, '');
  const firstBreak = normalized.search(/\r?\n/);
  const firstLine = firstBreak === -1 ? normalized : normalized.slice(0, firstBreak);
  const commaCount = countUnquotedChar(firstLine, ',');
  const semiCount = countUnquotedChar(firstLine, ';');
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cleanImportedCell(field));
      field = '';
    } else if (ch === '\r') {
      if (normalized[i + 1] === '\n') i++;
      row.push(cleanImportedCell(field));
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(cleanImportedCell(field));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(cleanImportedCell(field));
    rows.push(row);
  }

  return rows;
}

export function parseSpreadsheetXmlTable(xml: string): string[][] {
  const tableMatch = xml.match(/<(?:[a-z0-9_]+:)?Table\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?Table>/i);
  const scope = tableMatch ? tableMatch[1] : xml;
  const rows: string[][] = [];
  const rowRegex = /<(?:[a-z0-9_]+:)?Row\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?Row>/gi;
  const cellRegex = /<(?:[a-z0-9_]+:)?Cell\b([^>]*)>([\s\S]*?)<\/(?:[a-z0-9_]+:)?Cell>/gi;

  let rMatch: RegExpExecArray | null;
  while ((rMatch = rowRegex.exec(scope)) !== null) {
    const rowBody = rMatch[1];
    const rowCells: string[] = [];
    let colIdx = 0;
    let cMatch: RegExpExecArray | null;
    cellRegex.lastIndex = 0;

    while ((cMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cMatch[1] ?? '';
      const cellInner = cMatch[2] ?? '';
      const idxMatch = attrs.match(/(?:ss:)?Index\s*=\s*["'](\d+)["']/i);
      if (idxMatch) {
        const oneBased = Number.parseInt(idxMatch[1], 10);
        if (Number.isFinite(oneBased) && oneBased >= 1) {
          colIdx = oneBased - 1;
        }
      }
      while (rowCells.length < colIdx) rowCells.push('');

      const dataMatch = cellInner.match(/<(?:[a-z0-9_]+:)?Data\b[^>]*>([\s\S]*?)<\/(?:[a-z0-9_]+:)?Data>/i);
      const rawText = dataMatch ? dataMatch[1] : cellInner.replace(/<[^>]+>/g, '');
      rowCells[colIdx] = cleanImportedCell(decodeXmlEntities(rawText));
      colIdx++;
    }

    rows.push(rowCells);
  }

  return rows;
}

function readUint16LE(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function extractZipTextEntries(bytes: Uint8Array): Map<string, string> {
  const entries = new Map<string, string>();
  if (bytes.length < 22) {
    throw new Error('File Excel (.xlsx) tidak valid atau terlalu pendek.');
  }

  const minEocd = Math.max(0, bytes.length - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minEocd; i--) {
    if (readUint32LE(bytes, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Struktur ZIP pada file Excel (.xlsx) rusak atau tidak terbaca.');
  }

  const totalEntries = readUint16LE(bytes, eocdOffset + 10);
  const cdOffset = readUint32LE(bytes, eocdOffset + 16);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error('File Excel melebihi batas aman jumlah komponen internal.');
  }

  let cursor = cdOffset;
  let inflatedTotal = 0;
  const decoder = new TextDecoder('utf-8');

  for (let entryIdx = 0; entryIdx < totalEntries; entryIdx++) {
    if (cursor + 46 > bytes.length || readUint32LE(bytes, cursor) !== 0x02014b50) {
      break;
    }
    const method = readUint16LE(bytes, cursor + 10);
    const compSize = readUint32LE(bytes, cursor + 20);
    const uncompSize = readUint32LE(bytes, cursor + 24);
    const nameLen = readUint16LE(bytes, cursor + 28);
    const extraLen = readUint16LE(bytes, cursor + 30);
    const commentLen = readUint16LE(bytes, cursor + 32);
    const localHeaderOffset = readUint32LE(bytes, cursor + 42);

    const nameStart = cursor + 46;
    const entryName = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    cursor = nameStart + nameLen + extraLen + commentLen;

    const lower = entryName.toLowerCase();
    const isTargetXml =
      lower === 'xl/workbook.xml' ||
      lower === 'xl/sharedstrings.xml' ||
      (lower.startsWith('xl/worksheets/sheet') && lower.endsWith('.xml'));
    if (!isTargetXml) continue;

    if (localHeaderOffset + 30 > bytes.length || readUint32LE(bytes, localHeaderOffset) !== 0x04034b50) {
      throw new Error('Header file Excel (.xlsx) tidak valid.');
    }
    if (uncompSize > MAX_INFLATED_TOTAL_BYTES || inflatedTotal + uncompSize > MAX_INFLATED_TOTAL_BYTES) {
      throw new Error('Ukuran isi file Excel setelah diekstrak melebihi batas aman.');
    }

    const lhNameLen = readUint16LE(bytes, localHeaderOffset + 26);
    const lhExtraLen = readUint16LE(bytes, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) {
      throw new Error('Ukuran data terkompresi file Excel (.xlsx) tidak sesuai.');
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    let outBuf: Uint8Array;
    if (method === 0) {
      outBuf = compressedSlice;
    } else if (method === 8) {
      outBuf = inflateRawSync(compressedSlice, { maxOutputLength: MAX_INFLATED_TOTAL_BYTES });
    } else {
      throw new Error('Metode kompresi file Excel (.xlsx) tidak didukung. Simpan ulang sebagai XLSX standar atau CSV.');
    }

    inflatedTotal += outBuf.byteLength;
    if (inflatedTotal > MAX_INFLATED_TOTAL_BYTES) {
      throw new Error('Total ukuran XML file Excel melebihi batas aman.');
    }
    entries.set(entryName, decoder.decode(outBuf));
  }

  return entries;
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const items: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
  const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1] ?? '';
    let combined = '';
    tRegex.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1] ?? '');
    }
    items.push(cleanImportedCell(combined));
  }
  return items;
}

function parseWorksheetXmlRows(sheetXml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi;

  let rMatch: RegExpExecArray | null;
  while ((rMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowBody = rMatch[1] ?? '';
    const rowCells: string[] = [];
    let colCursor = 0;
    cellRegex.lastIndex = 0;
    let cMatch: RegExpExecArray | null;

    while ((cMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cMatch[1] ?? '';
      const inner = cMatch[2] ?? '';
      const refMatch = attrs.match(/\br\s*=\s*["']([A-Za-z]+)\d+["']/i);
      const colIdx = refMatch ? columnLettersToIndex(refMatch[1]) : colCursor;
      while (rowCells.length < colIdx) rowCells.push('');

      const typeMatch = attrs.match(/\bt\s*=\s*["']([^"']+)["']/i);
      const cellType = (typeMatch?.[1] ?? '').toLowerCase();

      let cellValue = '';
      if (cellType === 'inlinestr') {
        const tMatches = inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/gi) ?? [];
        cellValue = tMatches
          .map((seg) => decodeXmlEntities(seg.replace(/^<t\b[^>]*>/i, '').replace(/<\/t>$/i, '')))
          .join('');
      } else {
        const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1] ?? '') : '';
        if (cellType === 's') {
          const idx = Number.parseInt(rawV, 10);
          cellValue = Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
        } else {
          cellValue = rawV;
        }
      }

      rowCells[colIdx] = cleanImportedCell(cellValue);
      colCursor = colIdx + 1;
    }

    if (rowCells.some((c) => c !== '')) {
      rows.push(rowCells);
    }
  }

  return rows;
}

function parseWorkbookSheetNames(workbookXml: string | undefined): string[] {
  if (!workbookXml) return [];
  const names: string[] = [];
  const sheetRx = /<sheet\b([^>]+)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = sheetRx.exec(workbookXml)) !== null) {
    const nameMatch = m[1].match(/\bname\s*=\s*["']([^"']+)["']/i);
    if (nameMatch?.[1]) {
      names.push(decodeXmlEntities(nameMatch[1]).trim());
    }
  }
  return names;
}

export function parseAllXlsxSheets(bytes: Uint8Array): Array<{ sheetName: string; rows: string[][] }> {
  const entries = extractZipTextEntries(bytes);
  const workbookKey = [...entries.keys()].find((k) => k.toLowerCase() === 'xl/workbook.xml');
  const sheetNames = parseWorkbookSheetNames(workbookKey ? entries.get(workbookKey) : undefined);

  const sharedKey = [...entries.keys()].find((k) => k.toLowerCase() === 'xl/sharedstrings.xml');
  const sharedStrings = parseSharedStrings(sharedKey ? entries.get(sharedKey) : undefined);

  const sheetKeys = [...entries.keys()]
    .filter((k) => k.toLowerCase().startsWith('xl/worksheets/sheet') && k.toLowerCase().endsWith('.xml'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .slice(0, 30);

  return sheetKeys.map((key, idx) => ({
    sheetName: sheetNames[idx] || `Sheet ${idx + 1}`,
    rows: parseWorksheetXmlRows(entries.get(key) ?? '', sharedStrings),
  }));
}

export function parseXlsxBuffer(bytes: Uint8Array): string[][] {
  const entries = extractZipTextEntries(bytes);
  const sharedKey = [...entries.keys()].find((k) => k.toLowerCase() === 'xl/sharedstrings.xml');
  const sharedStrings = parseSharedStrings(sharedKey ? entries.get(sharedKey) : undefined);

  const sheetKeys = [...entries.keys()]
    .filter((k) => k.toLowerCase().startsWith('xl/worksheets/sheet') && k.toLowerCase().endsWith('.xml'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const firstSheetKey =
    sheetKeys.find((k) => k.toLowerCase() === 'xl/worksheets/sheet1.xml') ?? sheetKeys[0];
  const sheetXml = firstSheetKey ? entries.get(firstSheetKey) : undefined;
  if (!sheetXml) {
    throw new Error('Worksheet pertama tidak ditemukan di dalam file Excel (.xlsx).');
  }

  return parseWorksheetXmlRows(sheetXml, sharedStrings);
}

export function parseStudentSpreadsheetBuffer(bytes: Uint8Array, filename: string): ParsedSpreadsheetResult {
  if (bytes.byteLength === 0) {
    throw new Error('Berkas spreadsheet kosong.');
  }
  if (bytes.byteLength > MAX_SPREADSHEET_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimal 5 MB.');
  }

  let format: 'csv' | 'xls_xml' | 'xlsx';
  let table: string[][];

  const hasZipMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;

  if (hasZipMagic) {
    format = 'xlsx';
    table = parseXlsxBuffer(bytes);
  } else {
    if (bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      throw new Error(
        `Format Excel biner lama pada "${filename}" tidak didukung. Simpan sebagai Excel (.xlsx), XML Excel, atau CSV.`
      );
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    const trimmedStart = text.replace(/^\uFEFF/, '').trimStart();
    if (/^<\?xml|<Workbook\b/i.test(trimmedStart) && /<Workbook\b/i.test(text)) {
      format = 'xls_xml';
      table = parseSpreadsheetXmlTable(text);
    } else {
      format = 'csv';
      table = parseCsvTable(text);
    }
  }

  const nonEmptyRows = table.filter((row) => row.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length < 2) {
    throw new Error('Berkas harus berisi baris judul kolom dan minimal 1 baris data siswa.');
  }

  const headers = nonEmptyRows[0].map((h, idx) => h.trim() || `Kolom ${idx + 1}`);
  const dataRows = nonEmptyRows.slice(1, 1 + MAX_IMPORT_ROWS).map((row) =>
    headers.map((_h, colIdx) => cleanImportedCell(row[colIdx] ?? ''))
  );

  return { format, headers, rows: dataRows };
}

function normalizeHeader(text: string): string {
  return text
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findColumnByRules(
  normalizedHeaders: string[],
  exactCandidates: string[],
  partialCandidates: string[]
): number | null {
  for (const exact of exactCandidates) {
    const idx = normalizedHeaders.findIndex((h) => h === exact);
    if (idx !== -1) return idx;
  }
  for (const part of partialCandidates) {
    const idx = normalizedHeaders.findIndex((h) => h.includes(part));
    if (idx !== -1) return idx;
  }
  return null;
}

export function detectBulkStudentColumnMapping(headers: string[]): BulkColumnMapping {
  const norm = headers.map(normalizeHeader);
  return {
    studentCode: findColumnByRules(
      norm,
      ['nis', 'nisn', 'nis nisn', 'student code', 'studentcode', 'kode siswa'],
      ['nis', 'student code', 'studentcode']
    ),
    fullName: findColumnByRules(
      norm,
      ['nama lengkap siswa', 'nama lengkap', 'nama siswa', 'full name', 'fullname', 'nama'],
      ['nama lengkap', 'nama siswa', 'full name', 'fullname']
    ),
    className: findColumnByRules(
      norm,
      ['kelas tujuan', 'kelas', 'target class', 'class', 'class name', 'rombel'],
      ['kelas', 'rombel', 'class']
    ),
    academicYearLabel: findColumnByRules(
      norm,
      ['tahun ajaran', 'academic year', 'tahun'],
      ['tahun ajaran', 'academic year']
    ),
    email: findColumnByRules(
      norm,
      ['email', 'email siswa', 'alamat email', 'surel'],
      ['email', 'surel']
    ),
    guardianName: findColumnByRules(
      norm,
      ['nama orang tua wali', 'nama orang tua', 'nama wali', 'guardian name'],
      ['nama orang tua', 'nama wali', 'guardian name']
    ),
    guardianRelation: findColumnByRules(
      norm,
      ['hubungan wali', 'hubungan', 'relasi wali', 'guardian relation'],
      ['hubungan wali', 'relasi wali', 'guardian relation']
    ),
    guardianContact: findColumnByRules(
      norm,
      ['nomor whatsapp wali', 'no whatsapp wali', 'kontak wali', 'telepon wali', 'hp wali', 'guardian contact', 'nomor hp'],
      ['whatsapp', 'kontak wali', 'telepon', 'guardian contact']
    ),
    consentStatus: findColumnByRules(
      norm,
      ['persetujuan wali', 'izin wali', 'status izin', 'guardian consent', 'consent'],
      ['persetujuan', 'izin wali', 'consent']
    ),
    initialPassword: findColumnByRules(
      norm,
      ['sandi awal', 'kata sandi', 'password', 'password awal'],
      ['sandi', 'password']
    ),
  };
}

export function parseConsentSignal(
  rawConsent: string,
  rawGuardianName?: string
): { granted: boolean; guardianName: string | null } {
  const cleanConsent = rawConsent.trim();
  const lower = cleanConsent.toLowerCase();
  const cleanGuardian = (rawGuardianName ?? '').trim();

  const parenMatch = cleanConsent.match(/granted\s*\(([^)]+)\)/i);
  const extractedGuardian = parenMatch?.[1]?.trim() ?? '';
  const resolvedGuardian =
    cleanGuardian || (extractedGuardian && extractedGuardian !== '-' ? extractedGuardian : '');

  const granted =
    lower === 'ya' ||
    lower === 'yes' ||
    lower === 'true' ||
    lower === '1' ||
    lower === 'setuju' ||
    lower === 'sudah' ||
    lower === 'disetujui' ||
    lower.startsWith('granted');

  return {
    granted,
    guardianName: resolvedGuardian || null,
  };
}
