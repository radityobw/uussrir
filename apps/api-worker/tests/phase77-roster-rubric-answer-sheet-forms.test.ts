import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  LocalHashEmbeddingAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  SafeRuleBasedAIGateway,
  type AdapterRegistry,
} from '@uussrir/adapters';
import {
  distributeWeightedQuestionPoints,
  gradeFormSubmission,
  parseAnswerKeyText,
  parseEnv,
  toPublicFormSchema,
  type FormSchemaDef,
} from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

async function buildTestApp() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/uussrir-files',
    PORT: '8080',
    AUTH_SECRET: createHash('sha256').update('phase77-auth-secret').digest('hex'),
    ENCRYPTION_MASTER_KEY: createHash('sha256').update('phase77-master-key').digest('hex'),
    DATABASE_URL: 'memory://local',
    AI_DAILY_DEFAULT_BUDGET_USD: '5',
  });
  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage,
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings: new LocalHashEmbeddingAdapter(128),
    aiGateway: new SafeRuleBasedAIGateway(),
  };
  const store = await createSeededDemoStore(adapters.embeddings);
  return { app: createApp({ store, env, adapters }), store, storage };
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  identifier: string,
  password: string
): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie');
  expect(setCookie).toBeTruthy();
  return setCookie!.split(';')[0]!;
}

function buildMinimalZip(entries: Array<{ name: string; content: string | Buffer }>): Uint8Array {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.name, 'utf8');
    const rawBuf = typeof item.content === 'string' ? Buffer.from(item.content, 'utf8') : item.content;
    const compBuf = deflateRawSync(rawBuf);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(8, 8);
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    const localRecord = Buffer.concat([lfh, nameBuf, compBuf]);
    localParts.push(localRecord);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(0, 16);
    cdh.writeUInt32LE(compBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt32LE(offset, 42);
    cdParts.push(Buffer.concat([cdh, nameBuf]));

    offset += localRecord.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...localParts, cdBuf, eocd]));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildMultiSheetXlsx(sheets: Array<{ name: string; rows: string[][] }>): Uint8Array {
  const sharedStrings: string[] = [];
  const sharedIndex = new Map<string, number>();

  const getSharedIdx = (text: string): number => {
    const existing = sharedIndex.get(text);
    if (existing !== undefined) return existing;
    const idx = sharedStrings.length;
    sharedStrings.push(text);
    sharedIndex.set(text, idx);
    return idx;
  };

  const colLetter = (idx: number): string => {
    let n = idx + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };

  const worksheetEntries = sheets.map((sheet, sheetIdx) => {
    const rowsXml = sheet.rows
      .map((row, rIdx) => {
        const rowNum = rIdx + 1;
        const cellsXml = row
          .map((cell, cIdx) => {
            const trimmed = cell.trim();
            const ref = `${colLetter(cIdx)}${rowNum}`;
            if (!trimmed) return `<c r="${ref}" s="4"/>`;
            if (/^\d+$/.test(trimmed) && trimmed.length <= 6) {
              return `<c r="${ref}"><v>${trimmed}</v></c>`;
            }
            const sIdx = getSharedIdx(cell);
            return `<c r="${ref}" s="5" t="s"><v>${sIdx}</v></c>`;
          })
          .join('');
        return `<row r="${rowNum}">${cellsXml}</row>`;
      })
      .join('');

    return {
      name: `xl/worksheets/sheet${sheetIdx + 1}.xml`,
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`,
    };
  });

  const workbookSheetsXml = sheets
    .map(
      (sheet, idx) =>
        `<sheet name="${escapeXml(sheet.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  const workbookRelsXml = sheets
    .map(
      (_sheet, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('');

  const sharedStringsXml = sharedStrings
    .map((s) => `<si><t>${escapeXml(s)}</t></si>`)
    .join('');

  return buildMinimalZip([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheetsXml}</sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRelsXml}</Relationships>`,
    },
    {
      name: 'xl/sharedStrings.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">${sharedStringsXml}</sst>`,
    },
    ...worksheetEntries,
  ]);
}

function buildDocxWithTables(
  beforeParagraphs: string[],
  tables: string[][][],
  afterParagraphs: string[] = []
): Uint8Array {
  const toParagraphXml = (lines: string[]) =>
    lines.map((line) => `<w:p><w:r><w:t>${escapeXml(line)}</w:t></w:r></w:p>`).join('');
  const beforeXml = toParagraphXml(beforeParagraphs);
  const afterXml = toParagraphXml(afterParagraphs);
  const tXml = tables
    .map((rows) => {
      const trXml = rows
        .map((row) => {
          const tcXml = row
            .map((cell) => `<w:tc><w:p><w:r><w:t>${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`)
            .join('');
          return `<w:tr>${tcXml}</w:tr>`;
        })
        .join('');
      return `<w:tbl>${trXml}</w:tbl>`;
    })
    .join('');

  return buildMinimalZip([
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${beforeXml}${tXml}${afterXml}</w:body></w:document>`,
    },
  ]);
}

async function uploadBinaryForChat(params: {
  app: ReturnType<typeof createApp>;
  storage: MemoryS3StorageAdapter;
  cookie: string;
  filename: string;
  mimeType: string;
  category: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx' | 'image' | 'txt' | 'audio' | 'video';
  bytes: Uint8Array;
}): Promise<string> {
  const initRes = await params.app.request('/api/v1/uploads/init', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: params.cookie },
    body: JSON.stringify({
      filename: params.filename,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.byteLength,
      category: params.category,
    }),
  });
  expect(initRes.status).toBe(200);
  const initJson = (await initRes.json()) as { fileId: string; objectKey: string };

  const putRes = await params.storage.putObject({
    key: initJson.objectKey,
    bytes: params.bytes,
    contentType: params.mimeType,
  });
  expect(putRes.ok).toBe(true);

  const compRes = await params.app.request('/api/v1/uploads/complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: params.cookie },
    body: JSON.stringify({
      fileId: initJson.fileId,
      objectKey: initJson.objectKey,
      sampleBase64: Buffer.from(params.bytes.subarray(0, 4096)).toString('base64'),
    }),
  });
  expect(compRes.status).toBe(200);
  return initJson.fileId;
}

describe('Phase 77 Gate: Multi-Sheet Student Rosters, Weighted Rubric Blueprints, & Forms UI Polish', () => {
  it('computes proportional weighted question points summing to 100 and parses pipe-table answer keys', () => {
    const rawWeights = [
      ...Array.from({ length: 15 }, () => 1),
      ...Array.from({ length: 10 }, () => 2),
      ...Array.from({ length: 5 }, () => 1),
    ];
    const weighted = distributeWeightedQuestionPoints(rawWeights, 100);
    expect(weighted).toHaveLength(30);
    expect(weighted.slice(0, 15).every((w) => w === 2.5)).toBe(true);
    expect(weighted.slice(15, 25).every((w) => w === 5)).toBe(true);
    expect(weighted.slice(25, 30).every((w) => w === 2.5)).toBe(true);
    expect(Math.round(weighted.reduce((a, b) => a + b, 0) * 100)).toBe(10000);

    const uneven = distributeWeightedQuestionPoints([1, 1, 1, 2, 2, 1, 1], 100);
    expect(uneven).toHaveLength(7);
    expect(Math.round(uneven.reduce((a, b) => a + b, 0) * 100)).toBe(10000);

    const parsedPipe = parseAnswerKeyText(
      '| NO | KUNCI | NO | KUNCI | NO | KUNCI |\n| 1 | D | 11 | A | 21 | C |\n| 2 | B | 12 | C | 22 | D |',
      ['A', 'B', 'C', 'D']
    );
    expect(parsedPipe).toEqual({
      1: 'D',
      2: 'B',
      11: 'A',
      12: 'C',
      21: 'C',
      22: 'D',
    });
  });

  it('builds a weighted 30-item answer-sheet form with 8E-8H rosters from uploaded XLSX and DOCX files', async () => {
    const { app, storage } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const rosterXlsx = buildMultiSheetXlsx([
      {
        name: '8A_2425',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['TAHUN PELAJARAN 2024/2025'],
          ['KELAS VIII-A'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '24001', 'ALFA ARSIP LAMA', 'L'],
          ['2', '24002', 'BETA ARSIP LAMA', 'P'],
        ],
      },
      {
        name: '8E_2425',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['TAHUN PELAJARAN 2024/2025'],
          ['KELAS VIII-E'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '24101', 'ZETA ARSIP LAMA', 'L'],
          ['2', '24102', 'YOGA ARSIP LAMA', 'P'],
        ],
      },
      {
        name: '8A_2627',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['TAHUN PELAJARAN 2026/2027'],
          ['KELAS VIII-A'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '26001', 'ARKA LAIN KELAS', 'L'],
        ],
      },
      {
        name: '8E_2627',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['', 'TAHUN PELAJARAN 2026/2027'],
          ['KELAS VIII-E'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '26101', 'ANDI FIKTIF', 'L'],
          ['2', '26102', 'BIMA SIMULASI', 'L'],
          ['3', '26103', 'CITRA CONTOH', 'P'],
          ['4', '26104', 'DINA PERAGA', 'P'],
          ['5', '26105', 'EKA LATIHAN', 'L'],
          ['', '', 'Jumlah Laki-laki', '3'],
          ['', '', 'PINDAHAN', 'FIKTIF PINDAH'],
        ],
      },
      {
        name: '8F_2627',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['TAHUN PELAJARAN 2026/2027'],
          ['KELAS VIII-F'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '26201', 'FAJAR FIKTIF', 'L'],
          ['2', '26202', 'GITA SIMULASI', 'P'],
          ['3', '26203', 'HADI CONTOH', 'L'],
          ['4', '26204', 'INDAH PERAGA', 'P'],
        ],
      },
      {
        name: '8G_2627',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['TAHUN PELAJARAN 2026/2027'],
          ['KELAS VIII-G'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '26301', 'JOKO FIKTIF', 'L'],
          ['2', '26302', 'KARTIKA SIMULASI', 'P'],
          ['3', '26303', 'LUKMAN CONTOH', 'L'],
          ['4', '26304', 'MAYA PERAGA', 'P'],
        ],
      },
      {
        name: '8H_2627',
        rows: [
          ['DAFTAR HADIR PESERTA DIDIK'],
          ['TAHUN PELAJARAN 2026/2027'],
          ['KELAS VIII-H'],
          ['NO', 'NIS', 'NAMA PESERTA DIDIK', 'L/P'],
          ['1', '26401', 'NANDA FIKTIF', 'L'],
          ['2', '26402', 'OKTA SIMULASI', 'P'],
          ['3', '26403', 'PUTRA CONTOH', 'L'],
          ['4', '26404', 'RATNA PERAGA', 'P'],
        ],
      },
    ]);

    const keyEntries: Record<number, string> = {
      1: 'D', 2: 'B', 3: 'C', 4: 'A', 5: 'D',
      6: 'B', 7: 'A', 8: 'C', 9: 'D', 10: 'B',
      11: 'A', 12: 'C', 13: 'D', 14: 'B', 15: 'A',
      16: 'B', 17: 'C', 18: 'A', 19: 'D', 20: 'B',
      21: 'C', 22: 'D', 23: 'A', 24: 'B', 25: 'C',
      26: 'B', 27: 'A', 28: 'B', 29: 'A', 30: 'B',
    };

    const keyTableRows: string[][] = [['NO', 'KUNCI', 'NO', 'KUNCI', 'NO', 'KUNCI']];
    for (let r = 1; r <= 10; r += 1) {
      keyTableRows.push([
        String(r),
        keyEntries[r]!,
        String(r + 10),
        keyEntries[r + 10]!,
        String(r + 20),
        keyEntries[r + 20]!,
      ]);
    }

    const answerDocx = buildDocxWithTables(
      [
        'KUNCI JAWABAN DAN PEDOMAN PENILAIAN',
        'MATA PELAJARAN : BAHASA INGGRIS',
        'KELAS : VIII (DELAPAN)',
        'TAHUN 2026',
      ],
      [keyTableRows],
      [
        'PEDOMAN PENILAIAN',
        'PILIHAN GANDA : (No Soal 1 s.d. 15) SETIAP JAWABAN YANG BENAR DIBERI SKOR 1',
        'PILIHAN GANDA KOMPLEKS : (No Soal 16 s.d. 25) SETIAP JAWABAN YANG BENAR DIBERI SKOR 2',
        'BENAR - SALAH : (No Soal 26 s.d. 30) SETIAP JAWABAN YANG BENAR DIBERI SKOR 1',
        'SKOR MAX PILIHAN GANDA + SKOR MAX PG KOMPLEKS + SKOR MAX BENAR SALAH = 40',
      ]
    );

    const xlsxFileId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'Absensi_Kelas_8_20262027_FIX.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      category: 'xlsx',
      bytes: rosterXlsx,
    });
    const docxFileId = await uploadBinaryForChat({
      app,
      storage,
      cookie: ownerCookie,
      filename: 'KUNCI_JAWABAN_PSAS_BHS_INGGRIS_KLS_VIII_2026.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'docx',
      bytes: answerDocx,
    });

    const chatRes = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({
        message:
          'bisakah kamu buatkan forms asesmen sumatif akhir semester bahasa inggris kelas 8 EFGH 2026 2027 yang berisikan tanpa soal dan hanya kunci jawabannya saja\ndengan opsi awal memilih nama yang isinya 8E01 NAMA PANJANG dan seterusnya\npastikan pembobotan nilai per soalnya benar',
        attachments: [
          {
            fileId: xlsxFileId,
            filename: 'Absensi_Kelas_8_20262027_FIX.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            kind: 'document',
            sizeBytes: rosterXlsx.byteLength,
          },
          {
            fileId: docxFileId,
            filename: 'KUNCI_JAWABAN_PSAS_BHS_INGGRIS_KLS_VIII_2026.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            kind: 'document',
            sizeBytes: answerDocx.byteLength,
          },
        ],
      }),
    });
    expect(chatRes.status).toBe(200);
    const chatJson = (await chatRes.json()) as Record<string, any>;
    expect(chatJson.toolName).toBe('create_form');
    expect(chatJson.providerUsed).toBeUndefined();
    expect(String(chatJson.reply)).toContain('17 siswa dari berkas lampiran untuk kelas 8E, 8F, 8G, 8H');
    expect(String(chatJson.reply)).toContain('30 dari 30 kunci jawaban sudah terisi');

    const createdForm = chatJson.form as { id: string; title: string; schemaJson: FormSchemaDef };
    const fields = createdForm.schemaJson.fields;
    const dropdown = fields.find((f) => f.id === 'f_nama_siswa');
    expect(dropdown).toBeDefined();
    expect(dropdown?.options).toHaveLength(17);
    expect(dropdown?.options?.[0]).toBe('8E01 ANDI FIKTIF');
    expect(dropdown?.options).toContain('8E05 EKA LATIHAN');
    expect(dropdown?.options).toContain('8F01 FAJAR FIKTIF');
    expect(dropdown?.options).toContain('8G04 MAYA PERAGA');
    expect(dropdown?.options).toContain('8H04 RATNA PERAGA');

    const joinedOptions = (dropdown?.options ?? []).join('\n');
    expect(joinedOptions).not.toContain('ZETA ARSIP LAMA');
    expect(joinedOptions).not.toContain('ARKA LAIN KELAS');
    expect(joinedOptions).not.toContain('PINDAHAN');
    expect(joinedOptions).not.toContain('NAMA PANJANG');

    const sectionTitles = fields.filter((f) => f.type === 'section').map((f) => f.label);
    expect(sectionTitles).toContain('Bagian 1: Pilihan Ganda');
    expect(sectionTitles).toContain('Bagian 2: Pilihan Ganda Kompleks');
    expect(sectionTitles).toContain('Bagian 3: Benar - Salah');

    const questionFields = fields.filter((f) => f.id.startsWith('q_'));
    expect(questionFields).toHaveLength(30);

    for (let i = 1; i <= 15; i += 1) {
      const f = questionFields[i - 1]!;
      expect(f.points).toBe(2.5);
      expect(f.options).toEqual(['A', 'B', 'C', 'D']);
      expect(f.answerKey).toBe(keyEntries[i]);
    }
    for (let i = 16; i <= 25; i += 1) {
      const f = questionFields[i - 1]!;
      expect(f.points).toBe(5);
      expect(f.options).toEqual(['A', 'B', 'C', 'D']);
      expect(f.answerKey).toBe(keyEntries[i]);
    }
    for (let i = 26; i <= 30; i += 1) {
      const f = questionFields[i - 1]!;
      expect(f.points).toBe(2.5);
      expect(f.options).toEqual(['A', 'B']);
      expect(f.answerKey).toBe(keyEntries[i]);
    }

    const totalCents = Math.round(questionFields.reduce((acc, q) => acc + (q.points ?? 0), 0) * 100);
    expect(totalCents).toBe(10000);

    const perfectAnswers: Record<string, unknown> = { f_nama_siswa: '8E01 ANDI FIKTIF' };
    for (let i = 1; i <= 30; i += 1) perfectAnswers[`q_${i}`] = keyEntries[i];
    const perfectScore = gradeFormSubmission(createdForm.schemaJson, perfectAnswers);
    expect(perfectScore.score100).toBe(100);
    expect(perfectScore.correctCount).toBe(30);

    const oneComplexWrongAnswers: Record<string, unknown> = {
      ...perfectAnswers,
      q_16: 'D',
    };
    const score95 = gradeFormSubmission(createdForm.schemaJson, oneComplexWrongAnswers);
    expect(score95.score100).toBe(95);
    expect(score95.correctCount).toBe(29);

    const publicSchema = toPublicFormSchema(createdForm.schemaJson);
    for (const q of publicSchema.fields) {
      expect((q as Record<string, unknown>).answerKey).toBeUndefined();
    }
  });

  it('builds a weighted form directly from pasted CSV roster, multi-answer PG Kompleks keys, and Pedoman text', async () => {
    const { app } = await buildTestApp();
    const ownerCookie = await loginAs(app, 'uussrir', 'GuruUus!2026');

    const pastedPrompt = [
      'Buatkan formulir lembar jawaban Sumatif Bahasa Inggris kelas 8E tanpa soal dengan pilihan nama dari daftar di bawah.',
      '',
      'DAFTAR HADIR',
      'KELAS VIII-E 2026-2027',
      '1,SINTA SIMULASI',
      '2,TARI CONTOH',
      '',
      'KUNCI JAWABAN:',
      '1. A  2. B  3. C  4. D  5. A',
      '6. B  7. C  8. D  9. A  10. B',
      '11. C 12. D 13. A 14. B 15. C',
      '16. A, C 17. B, D 18. A, D 19. B, C 20. A, B',
      '21. C, D 22. A, C 23. B, D 24. A, D 25. B, C',
      '26. B 27. A 28. B 29. A 30. B',
      '',
      'PEDOMAN PENILAIAN:',
      'PILIHAN GANDA: NO 1 s.d 15 skor 1',
      'PILIHAN GANDA KOMPLEKS: NO 16 s.d 25 skor 2',
      'BENAR - SALAH: NO 26 s.d 30 skor 1',
    ].join('\n');

    const res = await app.request('/api/v1/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: ownerCookie },
      body: JSON.stringify({ message: pastedPrompt }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.toolName).toBe('create_form');

    const schema = body.form.schemaJson as FormSchemaDef;
    const dropdown = schema.fields.find((f) => f.id === 'f_nama_siswa');
    expect(dropdown?.options).toEqual(['8E01 SINTA SIMULASI', '8E02 TARI CONTOH']);

    const q16 = schema.fields.find((f) => f.id === 'q_16');
    expect(q16?.type).toBe('checkbox');
    expect(q16?.points).toBe(5);
    expect(q16?.answerKey).toEqual(['A', 'C']);

    const q26 = schema.fields.find((f) => f.id === 'q_26');
    expect(q26?.type).toBe('radio');
    expect(q26?.options).toEqual(['A', 'B']);
    expect(q26?.points).toBe(2.5);
    expect(q26?.answerKey).toBe('B');

    const allQuestions = schema.fields.filter((f) => f.id.startsWith('q_'));
    expect(allQuestions).toHaveLength(30);
    expect(Math.round(allQuestions.reduce((acc, q) => acc + (q.points ?? 0), 0) * 100)).toBe(10000);
  });

  it('ships layman create_form action labels, top-right copy button, and clean question numbering in web UI', () => {
    const dockPath = path.resolve(__dirname, '../../web/src/components/AiCopilotDock.tsx');
    const dockSource = fs.readFileSync(dockPath, 'utf8');
    expect(dockSource).toContain("case 'create_form':");
    expect(dockSource).toContain("return 'Buat formulir & lembar jawaban';");
    expect(dockSource).toContain('aria-label="Salin teks jawaban dari atas"');

    const formsPath = path.resolve(__dirname, '../../web/src/components/FormsBuilderView.tsx');
    const formsSource = fs.readFileSync(formsPath, 'utf8');
    expect(formsSource).toContain('/^Nomor\\s+\\d+\\b/i.test(fld.label.trim())');
  });
});
