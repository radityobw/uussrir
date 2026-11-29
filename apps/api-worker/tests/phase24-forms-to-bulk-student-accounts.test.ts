import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { parseConsentSignal, parseEnv } from '@uussrir/validators';
import { createApp } from '../src/app.js';
import { createSeededDemoStore } from '../src/store/seed-demo.js';

const ORIGIN = 'http://127.0.0.1:5174';

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildMinimalXlsx(rows: string[][]): Uint8Array {
  const uniqueStrings: string[] = [];
  const strIndex = new Map<string, number>();
  const getIdx = (s: string) => {
    const existing = strIndex.get(s);
    if (existing !== undefined) return existing;
    const next = uniqueStrings.length;
    uniqueStrings.push(s);
    strIndex.set(s, next);
    return next;
  };

  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const sheetRowsXml = rows
    .map((row, rIdx) => {
      const cells = row
        .map((val, cIdx) => {
          const colLetter = String.fromCharCode(65 + cIdx);
          const ref = `${colLetter}${rIdx + 1}`;
          if (cIdx === 0 && rIdx > 0) {
            return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
          }
          const sId = getIdx(val);
          return `<c r="${ref}" t="s"><v>${sId}</v></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cells}</row>`;
    })
    .join('');

  const sharedStringsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${uniqueStrings.length}" uniqueCount="${uniqueStrings.length}">` +
    uniqueStrings.map((s) => `<si><t>${escapeXml(s)}</t></si>`).join('') +
    `</sst>`;

  const sheet1Xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRowsXml}</sheetData></worksheet>`;

  const files: Array<{ name: string; content: string }> = [
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
        '</Types>',
    },
    { name: 'xl/sharedStrings.xml', content: sharedStringsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
  ];

  const encoder = new TextEncoder();
  const localChunks: Buffer[] = [];
  const cdChunks: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(encoder.encode(f.name));
    const rawBuf = Buffer.from(encoder.encode(f.content));
    const compBuf = deflateRawSync(rawBuf);
    const sum = crc32(rawBuf);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(sum, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localChunks.push(lh, nameBuf, compBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    cdChunks.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
  }

  const cdTotal = Buffer.concat(cdChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdTotal.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return new Uint8Array(Buffer.concat([...localChunks, cdTotal, eocd]));
}

async function buildPhase24Harness() {
  const env = parseEnv({
    NODE_ENV: 'development',
    STORE_DRIVER: 'memory',
    APP_BASE_URL: ORIGIN,
    PUBLIC_PORTFOLIO_URL: 'http://127.0.0.1:4321',
    ASSET_PUBLIC_BASE_URL: 'http://127.0.0.1:5174/api/v1/local-storage',
    PORT: '8080',
    AUTH_SECRET: 'phase24-auth-secret-32-characters-minimum',
    ENCRYPTION_MASTER_KEY: 'phase24-master-key-32-chars-minimum-len',
    DATABASE_URL: 'memory://local',
  });

  const storage = new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL, env.AUTH_SECRET);
  const embeddings = new LocalHashEmbeddingAdapter(128);
  const adapters: AdapterRegistry = {
    cache: new MemoryCacheAdapter(),
    queue: new MemoryJobQueueAdapter(env.AUTH_SECRET),
    storage,
    captcha: new DisabledCaptchaAdapter(),
    edgeCache: new NoopEdgeCacheAdapter(),
    email: new MemoryEmailAdapter(),
    embeddings,
    aiGateway: new SafeRuleBasedAIGateway(),
  };

  const store = await createSeededDemoStore(embeddings);
  const app = createApp({ env, adapters, store });

  async function loginAs(identifier: string, password: string): Promise<string> {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0];
  }

  return { app, store, loginAs };
}

describe('Phase 24 Gate: Forms Export (CSV / Excel) -> Bulk Student Account Creation & UU PDP Enforcement', () => {
  it('exports seeded registration form to Excel XML & CSV, auto-maps columns via bulk-parse, bulk-creates active student accounts, and verifies student login', async () => {
    const { app, loginAs } = await buildPhase24Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    const formsRes = await app.request('/api/v1/forms', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(formsRes.status).toBe(200);
    const regForm = ((await formsRes.json()) as { items: Array<{ id: string; title: string; submissionCount: number }> }).items.find(
      (f) => f.title.includes('Formulir Pendaftaran Siswa Kelas 8A')
    );
    expect(regForm).toBeDefined();
    expect(regForm?.submissionCount).toBe(2);

    // Export as CSV and verify columns
    const csvRes = await app.request(`/api/v1/forms/${regForm!.id}/export?format=csv`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Nadia Kusuma');
    expect(csvText).toContain('Kelas Tujuan');

    // Export as Excel XML (.xls) and feed straight into /api/v1/students/bulk-parse
    const xlsRes = await app.request(`/api/v1/forms/${regForm!.id}/export?format=xlsx`, {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(xlsRes.status).toBe(200);
    const xlsBytes = Buffer.from(await xlsRes.arrayBuffer());

    const parseRes = await app.request('/api/v1/students/bulk-parse', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'pendaftaran-8a.xls',
        contentBase64: xlsBytes.toString('base64'),
      }),
    });
    expect(parseRes.status).toBe(200);
    const parsed = (await parseRes.json()) as {
      format: string;
      totalRows: number;
      headers: string[];
      suggestedMapping: Record<string, number | null>;
      rows: string[][];
    };
    expect(parsed.format).toBe('xls_xml');
    expect(parsed.totalRows).toBe(2);
    expect(parsed.suggestedMapping.studentCode).not.toBeNull();
    expect(parsed.suggestedMapping.fullName).not.toBeNull();
    expect(parsed.suggestedMapping.className).not.toBeNull();
    expect(parsed.suggestedMapping.guardianName).not.toBeNull();
    expect(parsed.suggestedMapping.consentStatus).not.toBeNull();

    const m = parsed.suggestedMapping;
    const importRows = parsed.rows.map((cells, idx) => {
      const consent = parseConsentSignal(
        m.consentStatus !== null ? cells[m.consentStatus] : '',
        m.guardianName !== null ? cells[m.guardianName] : ''
      );
      return {
        rowNumber: idx + 1,
        studentCode: cells[m.studentCode!] ?? '',
        fullName: cells[m.fullName!] ?? '',
        className: m.className !== null ? cells[m.className] : null,
        guardianName: consent.guardianName,
        guardianRelation: m.guardianRelation !== null ? cells[m.guardianRelation] : null,
        guardianContact: m.guardianContact !== null ? cells[m.guardianContact] : null,
        consentGranted: consent.granted,
        isMinor: true,
      };
    });

    const importRes = await app.request('/api/v1/students/bulk-import', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activationMode: 'direct_activate',
        skipExistingCodes: true,
        rows: importRows,
      }),
    });
    expect(importRes.status).toBe(201);
    const importBody = (await importRes.json()) as {
      summary: { createdActive: number; skippedDuplicates: number };
      results: Array<{
        studentCode: string;
        className: string | null;
        status: string;
        temporaryPassword: string | null;
      }>;
    };
    expect(importBody.summary.createdActive).toBe(2);

    const nadiaResult = importBody.results.find((r) => r.studentCode === '20260804');
    expect(nadiaResult?.status).toBe('created_active');
    expect(nadiaResult?.className).toBe('8A');
    expect(nadiaResult?.temporaryPassword).toBeTruthy();

    // Newly created student logs in immediately with generated password
    const nadiaCookie = await loginAs('20260804', nadiaResult!.temporaryPassword!);
    const overviewRes = await app.request('/api/v1/student/overview', {
      headers: { Origin: ORIGIN, Cookie: nadiaCookie },
    });
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as { enrollments: Array<{ className: string }> };
    expect(overview.enrollments.some((e) => e.className === '8A')).toBe(true);

    // Re-importing the exact same file skips both duplicate student codes cleanly
    const reimportRes = await app.request('/api/v1/students/bulk-import', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activationMode: 'direct_activate',
        skipExistingCodes: true,
        rows: importRows,
      }),
    });
    expect(reimportRes.status).toBe(201);
    const reimportBody = (await reimportRes.json()) as {
      summary: { createdActive: number; skippedDuplicates: number };
    };
    expect(reimportBody.summary.createdActive).toBe(0);
    expect(reimportBody.summary.skippedDuplicates).toBe(2);
  });

  it('parses real OOXML .xlsx workbooks and semicolon CSVs while enforcing UU PDP Pasal 25 parental consent gate on bulk activation', async () => {
    const { app, loginAs } = await buildPhase24Harness();
    const ownerCookie = await loginAs('uussrir', 'GuruUus!2026');

    // Download bulk templates in both CSV and Excel formats
    const tplCsvRes = await app.request('/api/v1/students/bulk-template?format=csv', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(tplCsvRes.status).toBe(200);
    expect(await tplCsvRes.text()).toContain('Aulia Putri');

    const tplXlsRes = await app.request('/api/v1/students/bulk-template?format=xlsx', {
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    });
    expect(tplXlsRes.status).toBe(200);
    expect(await tplXlsRes.text()).toContain('<Workbook');

    // Semicolon-delimited Indonesian Excel CSV parses cleanly
    const semiCsv = [
      'NIS;Nama Lengkap Siswa;Kelas;Nama Orang Tua / Wali;Persetujuan Wali',
      '20260815;Tari Melati;8B;Agus Salim;Ya',
    ].join('\r\n');
    const semiRes = await app.request('/api/v1/students/bulk-parse', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'data-excel-id.csv',
        contentBase64: Buffer.from(semiCsv, 'utf8').toString('base64'),
      }),
    });
    expect(semiRes.status).toBe(200);
    const semiBody = (await semiRes.json()) as { format: string; rows: string[][] };
    expect(semiBody.format).toBe('csv');
    expect(semiBody.rows[0]).toEqual(['20260815', 'Tari Melati', '8B', 'Agus Salim', 'Ya']);

    // Real OOXML .xlsx workbook with 1 consented student + 1 unconsented minor
    const xlsxBytes = buildMinimalXlsx([
      ['NIS', 'Nama Lengkap Siswa', 'Kelas', 'Nama Orang Tua / Wali', 'Persetujuan Wali'],
      ['20260820', 'Klara Wijaya', '8A', 'Bambang Wijaya', 'Ya'],
      ['20260821', 'Dika Pratama', '8B', '', 'Belum'],
    ]);
    const xlsxParseRes = await app.request('/api/v1/students/bulk-parse', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'pendaftar-resmi.xlsx',
        contentBase64: Buffer.from(xlsxBytes).toString('base64'),
      }),
    });
    expect(xlsxParseRes.status).toBe(200);
    const xlsxParsed = (await xlsxParseRes.json()) as {
      format: string;
      rows: string[][];
    };
    expect(xlsxParsed.format).toBe('xlsx');
    expect(xlsxParsed.rows).toHaveLength(2);

    const bulkLinkRes = await app.request('/api/v1/students/bulk-import', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ownerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activationMode: 'activation_link',
        skipExistingCodes: true,
        rows: [
          {
            rowNumber: 1,
            studentCode: '20260820',
            fullName: 'Klara Wijaya',
            className: '8A',
            guardianName: 'Bambang Wijaya',
            consentGranted: true,
            isMinor: true,
          },
          {
            rowNumber: 2,
            studentCode: '20260821',
            fullName: 'Dika Pratama',
            className: '8B',
            guardianName: null,
            consentGranted: false,
            isMinor: true,
          },
        ],
      }),
    });
    expect(bulkLinkRes.status).toBe(201);
    const linkBody = (await bulkLinkRes.json()) as {
      summary: { createdReadyActivation: number; createdPendingConsent: number };
      results: Array<{
        studentCode: string;
        status: string;
        activationUrl: string | null;
        temporaryPassword: string | null;
      }>;
    };
    expect(linkBody.summary.createdReadyActivation).toBe(1);
    expect(linkBody.summary.createdPendingConsent).toBe(1);

    const klara = linkBody.results.find((r) => r.studentCode === '20260820');
    const dika = linkBody.results.find((r) => r.studentCode === '20260821');
    expect(klara?.status).toBe('created_ready_activation');
    expect(klara?.activationUrl).toContain('/student/activate/');
    expect(dika?.status).toBe('created_pending_consent');
    expect(dika?.activationUrl).toBeNull();
    expect(dika?.temporaryPassword).toBeNull();
  });

  it('wires Bulk Student Import wizard and Forms-to-Bulk shortcut cleanly in web UI', () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const webSrc = path.resolve(testDir, '..', '..', 'web', 'src');

    const studentsView = fs.readFileSync(path.join(webSrc, 'components', 'StudentsClassesView.tsx'), 'utf8');
    const formsView = fs.readFileSync(path.join(webSrc, 'components', 'FormsBuilderView.tsx'), 'utf8');
    const appTsx = fs.readFileSync(path.join(webSrc, 'App.tsx'), 'utf8');

    expect(studentsView).toContain('Impor Massal (CSV / Excel)');
    expect(studentsView).toContain('parseStudentSpreadsheetApi');
    expect(studentsView).toContain('bulkImportStudentsApi');
    expect(studentsView).toContain('Unduh Rekap Akun (CSV)');

    expect(formsView).toContain('onOpenBulkImport');
    expect(formsView).toContain('Lanjut ke Impor Akun Massal');
    expect(appTsx).toContain('openBulkImportNext');
  });
});
