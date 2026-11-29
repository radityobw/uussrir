import { sanitizeRichDocumentHtml, type LkmWorksheet, type RpmContent, type RpmSectionBlock, type RpmStandardType } from '@uussrir/validators';

export interface RpmExportDocument {
  id: string;
  title: string;
  subject: string;
  gradeLevel: string;
  semester: string;
  standardType: RpmStandardType;
  currentVersionNumber: number;
  updatedAt: Date;
  content: RpmContent;
}

export interface RpmExportOptions {
  includeLetterhead: boolean;
  docPart?: 'rpm' | 'lkm' | 'combined';
  source?: 'auto' | 'structured' | 'word';
}

interface RichInlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

type RichBlock =
  | { kind: 'pagebreak' }
  | { kind: 'hr' }
  | { kind: 'heading'; level: number; align: 'left' | 'center' | 'right' | 'justify'; runs: RichInlineRun[]; plain: string }
  | { kind: 'paragraph'; align: 'left' | 'center' | 'right' | 'justify'; runs: RichInlineRun[]; plain: string }
  | { kind: 'listitem'; prefix: string; align: 'left' | 'center' | 'right' | 'justify'; runs: RichInlineRun[]; plain: string }
  | { kind: 'table'; rows: Array<Array<{ text: string; isHeader: boolean }>> };

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)));
}

function stripTagsPlain(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseInlineRuns(innerHtml: string): RichInlineRun[] {
  const runs: RichInlineRun[] = [];
  const tokenRegex = /(<\/?(?:strong|b|em|i|u|br)\b[^>]*>)|([^<]+)/gi;
  let bold = false;
  let italic = false;
  let underline = false;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(innerHtml)) !== null) {
    if (m[1]) {
      const tag = m[1].toLowerCase();
      if (tag.startsWith('<br')) {
        runs.push({ text: '\n', bold, italic, underline });
      } else if (tag === '<strong>' || tag === '<b>' || tag.startsWith('<strong ') || tag.startsWith('<b ')) {
        bold = true;
      } else if (tag === '</strong>' || tag === '</b>') {
        bold = false;
      } else if (tag === '<em>' || tag === '<i>' || tag.startsWith('<em ') || tag.startsWith('<i ')) {
        italic = true;
      } else if (tag === '</em>' || tag === '</i>') {
        italic = false;
      } else if (tag === '<u>' || tag.startsWith('<u ')) {
        underline = true;
      } else if (tag === '</u>') {
        underline = false;
      }
    } else if (m[2]) {
      const text = decodeHtmlEntities(m[2]).replace(/\s+/g, ' ');
      if (text) {
        runs.push({ text, bold, italic, underline });
      }
    }
  }
  return runs;
}

function detectAlignment(openTagAttrs: string): 'left' | 'center' | 'right' | 'justify' {
  const m = openTagAttrs.match(/text-align\s*:\s*(left|center|right|justify)|align\s*=\s*["']?(left|center|right|justify)/i);
  const val = (m?.[1] ?? m?.[2] ?? 'left').toLowerCase();
  if (val === 'center' || val === 'right' || val === 'justify') return val;
  return 'left';
}

function parseRichHtmlBlocks(rawHtml: string): RichBlock[] {
  const sanitized = sanitizeRichDocumentHtml(rawHtml);
  const blocks: RichBlock[] = [];
  const tokenRegex =
    /<table\b[^>]*>([\s\S]*?)<\/table>|<ul\b[^>]*>([\s\S]*?)<\/ul>|<ol\b[^>]*>([\s\S]*?)<\/ol>|<(h[1-6])\b([^>]*)>([\s\S]*?)<\/\4>|<blockquote\b([^>]*)>([\s\S]*?)<\/blockquote>|<hr\b([^>]*)\/?>|<(p|div)\b([^>]*)>([\s\S]*?)<\/\10>/gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(sanitized)) !== null) {
    if (m[1] !== undefined) {
      const rows: Array<Array<{ text: string; isHeader: boolean }>> = [];
      const rowMatches = m[1].match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
      for (const rXml of rowMatches) {
        const rowCells: Array<{ text: string; isHeader: boolean }> = [];
        const cellRegex = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
        let cm: RegExpExecArray | null;
        while ((cm = cellRegex.exec(rXml)) !== null) {
          rowCells.push({
            text: stripTagsPlain(cm[2]).replace(/\n+/g, ' '),
            isHeader: cm[1].toLowerCase() === 'th',
          });
        }
        if (rowCells.length > 0) rows.push(rowCells);
      }
      if (rows.length > 0) blocks.push({ kind: 'table', rows });
    } else if (m[2] !== undefined || m[3] !== undefined) {
      const ordered = m[3] !== undefined;
      const listInner = (m[2] ?? m[3]) || '';
      const items = listInner.match(/<li\b[^>]*>([\s\S]*?)<\/li>/gi) ?? [];
      items.forEach((itemXml, idx) => {
        const inner = itemXml.replace(/^<li\b[^>]*>|<\/li>$/gi, '');
        const runs = parseInlineRuns(inner);
        const plain = stripTagsPlain(inner);
        if (plain) {
          blocks.push({
            kind: 'listitem',
            prefix: ordered ? `${idx + 1}. ` : '- ',
            align: 'left',
            runs,
            plain,
          });
        }
      });
    } else if (m[4] !== undefined) {
      const level = Number(m[4].slice(1)) || 1;
      const align = detectAlignment(m[5] || '');
      const runs = parseInlineRuns(m[6] || '');
      const plain = stripTagsPlain(m[6] || '');
      if (plain) blocks.push({ kind: 'heading', level, align, runs, plain });
    } else if (m[8] !== undefined) {
      const align = detectAlignment(m[7] || '');
      const runs = parseInlineRuns(m[8] || '');
      const plain = stripTagsPlain(m[8] || '');
      if (plain) blocks.push({ kind: 'paragraph', align, runs, plain });
    } else if (m[9] !== undefined) {
      const attrs = m[9];
      if (/data-page-break|page-break-after|break-after/i.test(attrs)) {
        blocks.push({ kind: 'pagebreak' });
      } else {
        blocks.push({ kind: 'hr' });
      }
    } else if (m[10] !== undefined) {
      const attrs = m[11] || '';
      const inner = m[12] || '';
      if (/data-page-break|page-break-after|break-after/i.test(attrs)) {
        blocks.push({ kind: 'pagebreak' });
      }
      const align = detectAlignment(attrs);
      const runs = parseInlineRuns(inner);
      const plain = stripTagsPlain(inner);
      if (plain) blocks.push({ kind: 'paragraph', align, runs, plain });
    }
  }
  return blocks;
}

function resolveRichPageSpec(meta?: RpmContent['richDocumentMeta']) {
  const paperSize = meta?.paperSize ?? 'A4';
  const orientation = meta?.orientation ?? 'portrait';
  const marginPreset = meta?.marginPreset ?? 'normal';

  const base =
    paperSize === 'F4'
      ? { css: '215mm 330mm', twipsW: 12189, twipsH: 18709, ptW: 609.45, ptH: 935.43 }
      : paperSize === 'Letter'
        ? { css: 'Letter', twipsW: 12240, twipsH: 15840, ptW: 612, ptH: 792 }
        : { css: 'A4', twipsW: 11906, twipsH: 16838, ptW: 595.28, ptH: 841.89 };

  const margin =
    marginPreset === 'narrow'
      ? { mm: 13, twips: 737, pt: 37 }
      : marginPreset === 'moderate'
        ? { mm: 19, twips: 1077, pt: 54 }
        : marginPreset === 'wide'
          ? { mm: 32, twips: 1814, pt: 90 }
          : { mm: 25, twips: 1418, pt: 68 };

  return {
    paperSize,
    orientation,
    marginPreset,
    cssSize: orientation === 'landscape' ? `${base.css} landscape` : base.css,
    twipsW: orientation === 'landscape' ? base.twipsH : base.twipsW,
    twipsH: orientation === 'landscape' ? base.twipsW : base.twipsH,
    ptW: orientation === 'landscape' ? base.ptH : base.ptW,
    ptH: orientation === 'landscape' ? base.ptW : base.ptH,
    marginMm: margin.mm,
    marginTwips: margin.twips,
    marginPt: margin.pt,
  };
}

function shouldUseWordSource(doc: RpmExportDocument, opts: RpmExportOptions): boolean {
  const docPart = opts.docPart ?? 'rpm';
  if (docPart === 'lkm') return false;
  if (!doc.content.richDocumentHtml || !doc.content.richDocumentHtml.trim()) return false;
  if (opts.source === 'word') return true;
  if (opts.source === 'structured') return false;
  return doc.content.editorMode === 'word_processor';
}

function getEffectiveWorksheet(doc: RpmExportDocument): LkmWorksheet {
  const w = doc.content.worksheet;
  if (w && ((w.activities ?? []).length > 0 || w.materialSummary || w.instructions)) {
    return w;
  }
  return {
    title: `Lembar Kerja Murid (LKM) - ${doc.content.topic || doc.title}`,
    subtitle: `${doc.subject} | Kelas ${doc.gradeLevel} (${doc.content.className || ''}) | Semester ${doc.semester}`,
    studentIdentityFields: ['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal'],
    learningObjectives: doc.content.tpList ?? [],
    materialSummary: doc.content.learningMaterials || doc.content.cpText || '',
    instructions: 'Kerjakan setiap langkah aktivitas di bawah ini dengan cermat secara mandiri atau berkelompok.',
    activities: [
      {
        id: 'auto-act-1',
        title: 'Aktivitas Pemahaman & Latihan',
        activityType: 'exercise',
        instruction: 'Jawablah pertanyaan berikut sesuai teks atau materi pembelajaran.',
        prompts: (doc.content.learningExperience?.core.activities ?? []).slice(0, 3),
      },
    ],
    reflectionPrompts: [
      'Kosakata atau konsep baru apa yang paling kamu kuasai hari ini?',
      'Bagian mana yang masih ingin kamu tanyakan kepada guru?',
    ],
    assessmentRubricNote: doc.content.assessmentPlan || '',
  };
}

function resolveModularBlocks(doc: RpmExportDocument, docPart: 'rpm' | 'lkm' | 'combined'): RpmSectionBlock[] {
  if (docPart === 'lkm') {
    const ws = getEffectiveWorksheet(doc);
    return [{ id: 'lkm-only', key: 'worksheet', title: ws.title || 'Lembar Kerja Murid (LKM)', enabled: true }];
  }

  const configured = doc.content.sectionBlocks ?? [];
  if (configured.length > 0) {
    const enabled = configured.filter((b) => b.enabled !== false);
    const hasCustom = enabled.some((b) => b.key === 'custom');
    const extras: RpmSectionBlock[] = hasCustom
      ? []
      : (doc.content.customSections ?? []).map((sec, idx) => ({
          id: `custom-extra-${idx}`,
          key: 'custom' as const,
          title: sec.heading,
          enabled: true,
          customBody: sec.body,
        }));
    const list = [...enabled, ...extras];
    if (docPart === 'combined' && !list.some((b) => b.key === 'worksheet')) {
      list.push({ id: 'blk-lkm-combined', key: 'worksheet', title: 'Lembar Kerja Murid (LKM)', enabled: true });
    }
    return list;
  }

  // Classic fallback order preserving full backwards compatibility
  const classic: RpmSectionBlock[] = [
    { id: 'c-id', key: 'identity', title: 'Identitas Modul Pembelajaran', enabled: true },
  ];
  if (doc.content.studentCharacteristics) {
    classic.push({ id: 'c-prof', key: 'student_profile', title: 'Karakteristik Peserta Didik', enabled: true });
  }
  classic.push({ id: 'c-cptp', key: 'cp_tp', title: 'Capaian Pembelajaran (CP) & Tujuan Pembelajaran (TP)', enabled: true });
  classic.push({ id: 'c-ped', key: 'pedagogy', title: 'Kerangka & Materi Pembelajaran', enabled: true });
  classic.push({ id: 'c-scen', key: 'scenario', title: 'Pengalaman & Skenario Belajar (Pembuka, Inti, Penutup)', enabled: true });
  classic.push({ id: 'c-ass', key: 'assessment', title: 'Asesmen, Refleksi & Sumber Belajar', enabled: true });
  for (let i = 0; i < (doc.content.customSections ?? []).length; i++) {
    const sec = doc.content.customSections[i];
    classic.push({ id: `c-cust-${i}`, key: 'custom', title: sec.heading, enabled: true, customBody: sec.body });
  }
  if (docPart === 'combined') {
    classic.push({ id: 'c-lkm', key: 'worksheet', title: 'Lembar Kerja Murid (LKM)', enabled: true });
  }
  return classic;
}

function toPdfAscii(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfString(input: string): string {
  return toPdfAscii(input).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = toPdfAscii(text);
  if (!clean) return ['-'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
    while (current.length > maxChars) {
      lines.push(current.slice(0, maxChars));
      current = current.slice(maxChars);
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a genuine multi-page PDF 1.4 document with A4 dimensions (595.28 x 841.89 pt)
 * using zero external dependencies. Passes verifyMagicBytes('application/pdf').
 */
export function renderRpmPdf(doc: RpmExportDocument, opts: RpmExportOptions): Uint8Array {
  const wordMode = shouldUseWordSource(doc, opts);
  const pageSpec = wordMode ? resolveRichPageSpec(doc.content.richDocumentMeta) : null;
  const pageWidth = pageSpec ? pageSpec.ptW : 595.28;
  const pageHeight = pageSpec ? pageSpec.ptH : 841.89;
  const marginX = pageSpec ? pageSpec.marginPt : 48;
  const topY = pageHeight - 48;
  const bottomY = 66;

  const pages: string[][] = [[]];
  let pageIndex = 0;
  let y = topY;

  const pushCmd = (cmd: string) => {
    pages[pageIndex].push(cmd);
  };

  const nextPage = () => {
    pages.push([]);
    pageIndex++;
    y = topY;
  };

  const ensureSpace = (neededPt: number) => {
    if (y - neededPt < bottomY) {
      nextPage();
    }
  };

  const drawText = (x: number, posY: number, font: 'F1' | 'F2' | 'F3', size: number, rgb: string, text: string) => {
    pushCmd(`BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(2)} ${posY.toFixed(2)} Tm (${escapePdfString(text)}) Tj ET`);
  };

  const approxMaxChars = Math.max(48, Math.floor((pageWidth - marginX * 2) / 5.7));
  const drawParagraph = (text: string, optsLine?: { indent?: number; bold?: boolean; maxChars?: number; size?: number }) => {
    const indent = optsLine?.indent ?? 0;
    const font: 'F1' | 'F2' | 'F3' = optsLine?.bold ? 'F2' : 'F1';
    const size = optsLine?.size ?? 10;
    const maxChars = optsLine?.maxChars ?? approxMaxChars;
    const lines = wrapText(text, maxChars);
    for (const line of lines) {
      ensureSpace(15);
      drawText(marginX + indent, y, font, size, '0.118 0.161 0.231', line);
      y -= 14;
    }
  };

  const drawSectionHeading = (heading: string) => {
    ensureSpace(28);
    y -= 6;
    pushCmd(`0.965 0.910 0.824 rg ${marginX} ${(y - 4).toFixed(2)} ${(pageWidth - marginX * 2).toFixed(2)} 18 re f`);
    drawText(marginX + 8, y + 1, 'F2', 11, '0.051 0.231 0.400', heading);
    y -= 20;
  };

  // Optional Official Letterhead
  if (opts.includeLetterhead) {
    // Navy brand crest box
    pushCmd(`0.051 0.231 0.400 rg ${marginX} ${(y - 34).toFixed(2)} 42 42 re f`);
    pushCmd(`0.780 0.604 0.227 RG 1.4 w ${marginX + 3} ${(y - 31).toFixed(2)} 36 36 re S`);
    drawText(marginX + 10, y - 16, 'F3', 13, '0.980 0.973 0.961', 'USR');

    drawText(marginX + 54, y - 2, 'F2', 9.5, '0.294 0.345 0.420', 'PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN');
    drawText(marginX + 54, y - 17, 'F3', 14.5, '0.051 0.231 0.400', (doc.content.schoolName || 'SMP Negeri 4 Kota Serang').toUpperCase());
    drawText(
      marginX + 54,
      y - 31,
      'F1',
      9.5,
      '0.294 0.345 0.420',
      `Guru Pengampu: ${doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.'}`
    );

    y -= 44;
    // Double rule: Navy #0D3B66 + Gold #C79A3A
    pushCmd(`0.051 0.231 0.400 RG 2.2 w ${marginX} ${y.toFixed(2)} m ${(pageWidth - marginX).toFixed(2)} ${y.toFixed(2)} l S`);
    pushCmd(`0.780 0.604 0.227 RG 1.0 w ${marginX} ${(y - 3.5).toFixed(2)} m ${(pageWidth - marginX).toFixed(2)} ${(y - 3.5).toFixed(2)} l S`);
    y -= 22;
  }

  const docPart = opts.docPart ?? 'rpm';
  const blocks = resolveModularBlocks(doc, docPart);
  const ws = getEffectiveWorksheet(doc);

  const drawPdfWorksheet = () => {
    if (ws.subtitle) drawParagraph(ws.subtitle, { indent: 6, bold: true });
    for (const field of ws.studentIdentityFields ?? []) {
      drawParagraph(`${field}: ______________________________________________`, { indent: 6 });
    }
    if ((ws.learningObjectives ?? []).length > 0) {
      drawParagraph('Tujuan Pembelajaran:', { indent: 6, bold: true });
      ws.learningObjectives!.forEach((obj, i) => drawParagraph(`${i + 1}. ${obj}`, { indent: 12, maxChars: approxMaxChars - 6 }));
    }
    if (ws.materialSummary) {
      drawParagraph(`Ringkasan Materi: ${ws.materialSummary}`, { indent: 6 });
    }
    if (ws.instructions) {
      drawParagraph(`Petunjuk Kerja: ${ws.instructions}`, { indent: 6 });
    }
    for (const act of ws.activities ?? []) {
      drawParagraph(`${act.title}`, { indent: 6, bold: true });
      if (act.instruction) drawParagraph(act.instruction, { indent: 10 });
      for (const pr of act.prompts ?? []) drawParagraph(`- ${pr}`, { indent: 14, maxChars: approxMaxChars - 8 });
    }
    if ((ws.reflectionPrompts ?? []).length > 0) {
      drawParagraph('Refleksi Murid:', { indent: 6, bold: true });
      ws.reflectionPrompts!.forEach((rp, i) => drawParagraph(`${i + 1}. ${rp}`, { indent: 12 }));
    }
    if (ws.assessmentRubricNote) {
      drawParagraph(`Catatan Penilaian: ${ws.assessmentRubricNote}`, { indent: 6 });
    }
  };

  if (wordMode) {
    drawText(marginX, y, 'F3', 14, '0.051 0.231 0.400', doc.title);
    y -= 20;
    const richBlocks = parseRichHtmlBlocks(doc.content.richDocumentHtml || '');
    for (const rb of richBlocks) {
      if (rb.kind === 'pagebreak') {
        nextPage();
      } else if (rb.kind === 'hr') {
        ensureSpace(12);
        pushCmd(`0.886 0.851 0.784 RG 0.8 w ${marginX} ${y.toFixed(2)} m ${(pageWidth - marginX).toFixed(2)} ${y.toFixed(2)} l S`);
        y -= 12;
      } else if (rb.kind === 'heading') {
        drawSectionHeading(rb.plain);
      } else if (rb.kind === 'listitem') {
        drawParagraph(`${rb.prefix}${rb.plain}`, { indent: 10 });
      } else if (rb.kind === 'table') {
        for (const row of rb.rows) {
          const lineText = row.map((c) => c.text).join('  |  ');
          drawParagraph(lineText, { indent: 6, bold: row.some((c) => c.isHeader) });
        }
        y -= 4;
      } else {
        drawParagraph(rb.plain, { bold: rb.runs.length > 0 && rb.runs.every((r) => r.bold) });
      }
    }
    if (docPart === 'combined') {
      nextPage();
      drawSectionHeading(ws.title || 'Lembar Kerja Murid (LKM)');
      drawPdfWorksheet();
    }
  } else {
    // Document Title
    const mainHeader =
      docPart === 'lkm'
        ? 'LEMBAR KERJA MURID (LKM)'
        : docPart === 'combined'
          ? 'PERANGKAT PEMBELAJARAN (RPM + LKM)'
          : 'RENCANA PEMBELAJARAN MENDALAM (RPM)';
    drawText(marginX, y, 'F3', 14, '0.051 0.231 0.400', mainHeader);
    y -= 17;
    const subTitle = docPart === 'lkm' ? ws.title || doc.title : doc.title;
    for (const titleLine of wrapText(subTitle, 74)) {
      ensureSpace(16);
      drawText(marginX, y, 'F2', 11.5, '0.118 0.161 0.231', titleLine);
      y -= 15;
    }
    y -= 4;

    const letterAt = (idx: number) => String.fromCharCode(65 + (idx % 26));

    blocks.forEach((blk, blkIdx) => {
      const heading = `${letterAt(blkIdx)}. ${blk.title}`;
      drawSectionHeading(heading);

    if (blk.key === 'identity') {
      const metaRows: Array<[string, string]> = [
        ['Satuan Pendidikan', doc.content.schoolName || 'SMP Negeri 4 Kota Serang'],
        ['Penyusun', doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.'],
        ['Mata Pelajaran', doc.subject],
        ['Fase / Kelas / Semester', `${doc.content.phase || 'Fase D'} / Kelas ${doc.gradeLevel} (${doc.content.className || ''}) / Semester ${doc.semester}`],
        ['Tahun Ajaran', doc.content.academicYear || '2026/2027'],
        [
          'Alokasi Waktu',
          `${doc.content.durationMinutes ?? 80} menit (${doc.content.meetingCount ?? 1} pertemuan${doc.content.meetingRangeLabel ? ` - ${doc.content.meetingRangeLabel}` : ''})`,
        ],
        ['Jenis Dokumen & Versi', `${doc.standardType === 'standardized' ? 'RPM Standar Kurikulum' : 'RPM Modular / Kustom'} (Versi v${doc.currentVersionNumber})`],
      ];
      if ((doc.content.scheduledDates ?? []).length > 0) {
        metaRows.push(['Tanggal Terjadwal', (doc.content.scheduledDates ?? []).join(', ')]);
      }
      for (const [k, v] of metaRows) {
        ensureSpace(16);
        drawText(marginX + 6, y, 'F2', 9.5, '0.051 0.231 0.400', `${k}:`);
        drawText(marginX + 160, y, 'F1', 9.5, '0.118 0.161 0.231', v);
        y -= 14;
      }
    } else if (blk.key === 'student_profile') {
      drawParagraph(doc.content.studentCharacteristics || 'Karakteristik peserta didik sesuai kelas terkait.');
    } else if (blk.key === 'cp_tp') {
      drawText(marginX + 6, y, 'F2', 9.5, '0.051 0.231 0.400', 'Capaian Pembelajaran:');
      y -= 14;
      drawParagraph(doc.content.cpText || '-', { indent: 6 });
      y -= 4;
      drawText(marginX + 6, y, 'F2', 9.5, '0.051 0.231 0.400', 'Tujuan Pembelajaran:');
      y -= 14;
      if (doc.content.tpList && doc.content.tpList.length > 0) {
        doc.content.tpList.forEach((tp, idx) => {
          drawParagraph(`${idx + 1}. ${tp}`, { indent: 10, maxChars: 82 });
        });
      } else {
        drawParagraph('-', { indent: 10 });
      }
    } else if (blk.key === 'materials') {
      drawParagraph(`Materi Pokok: ${doc.content.learningMaterials || '-'}`, { indent: 6 });
      if ((doc.content.resources ?? []).length > 0) {
        drawParagraph(`Sumber & Media: ${(doc.content.resources ?? []).join('; ')}`, { indent: 6 });
      }
    } else if (blk.key === 'pedagogy') {
      if ((doc.content.graduateProfileDimensions ?? []).length > 0) {
        drawParagraph(`Dimensi Profil Lulusan: ${(doc.content.graduateProfileDimensions ?? []).join(', ')}`, { indent: 6 });
      }
      if (!(blocks.some((b) => b.key === 'materials'))) {
        drawParagraph(`Materi Pelajaran: ${doc.content.learningMaterials || '-'}`, { indent: 6 });
      }
      drawParagraph(`Praktik Pedagogis: ${doc.content.pedagogicalPractice || '-'}`, { indent: 6 });
      if (doc.content.learningPartnership) {
        drawParagraph(`Kemitraan Pembelajaran: ${doc.content.learningPartnership}`, { indent: 6 });
      }
      if (doc.content.learningEnvironment) {
        drawParagraph(`Lingkungan Pembelajaran: ${doc.content.learningEnvironment}`, { indent: 6 });
      }
      if (doc.content.digitalTechnology) {
        drawParagraph(`Teknologi Digital: ${doc.content.digitalTechnology}`, { indent: 6 });
      }
    } else if (blk.key === 'scenario') {
      const stages: Array<[string, { durationMinutes: number; activities: string[] }]> = [
        ['1. Kegiatan Pembuka', doc.content.learningExperience?.opening ?? { durationMinutes: 10, activities: [] }],
        ['2. Kegiatan Inti', doc.content.learningExperience?.core ?? { durationMinutes: 60, activities: [] }],
        ['3. Kegiatan Penutup', doc.content.learningExperience?.closing ?? { durationMinutes: 10, activities: [] }],
      ];
      for (const [label, stage] of stages) {
        ensureSpace(18);
        drawText(marginX + 6, y, 'F2', 10, '0.051 0.231 0.400', `${label} (${stage.durationMinutes} menit)`);
        y -= 14;
        if (stage.activities.length === 0) {
          drawParagraph('- Belum ada aktivitas tercatat.', { indent: 14 });
        } else {
          stage.activities.forEach((act, idx) => {
            drawParagraph(`${idx + 1}. ${act}`, { indent: 14, maxChars: 80 });
          });
        }
        y -= 3;
      }
      for (const ms of doc.content.meetingScenarios ?? []) {
        ensureSpace(22);
        drawParagraph(`Rincian Pertemuan ${ms.meetingNumber}${ms.date ? ` (${ms.date})` : ''}: ${ms.focusTitle || doc.content.topic}`, {
          indent: 6,
          bold: true,
        });
        for (const a of ms.opening ?? []) drawParagraph(`Pembuka: ${a}`, { indent: 14, maxChars: 80 });
        for (const a of ms.core ?? []) drawParagraph(`Inti: ${a}`, { indent: 14, maxChars: 80 });
        for (const a of ms.closing ?? []) drawParagraph(`Penutup: ${a}`, { indent: 14, maxChars: 80 });
      }
    } else if (blk.key === 'assessment') {
      drawParagraph(`Rencana Asesmen: ${doc.content.assessmentPlan || '-'}`, { indent: 6 });
      if (!(blocks.some((b) => b.key === 'reflection'))) {
        if (doc.content.reflection) drawParagraph(`Refleksi Pendidik: ${doc.content.reflection}`, { indent: 6 });
        if ((doc.content.resources ?? []).length > 0) {
          drawParagraph(`Sumber Belajar: ${(doc.content.resources ?? []).join('; ')}`, { indent: 6 });
        }
      }
    } else if (blk.key === 'reflection') {
      drawParagraph(doc.content.reflection || 'Refleksi pembelajaran dan tindak lanjut murid.', { indent: 6 });
      if ((doc.content.resources ?? []).length > 0) {
        drawParagraph(`Sumber Belajar: ${(doc.content.resources ?? []).join('; ')}`, { indent: 6 });
      }
    } else if (blk.key === 'worksheet') {
      drawPdfWorksheet();
    } else if (blk.key === 'custom') {
      drawParagraph(blk.customBody || '-', { indent: 6, maxChars: approxMaxChars - 4 });
    }
    });
  }

  // Draw footers across every page
  const totalPages = pages.length;
  const customFooter = doc.content.richDocumentMeta?.footerText?.trim();
  const showPages = doc.content.richDocumentMeta?.showPageNumbers ?? true;
  for (let p = 0; p < totalPages; p++) {
    pages[p].push(`0.886 0.851 0.784 RG 0.8 w ${marginX} 44.00 m ${(pageWidth - marginX).toFixed(2)} 44.00 l S`);
    const footerLeft =
      (wordMode && customFooter) ||
      `${doc.content.schoolName || 'SMP Negeri 4 Kota Serang'} | ${doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.'}`;
    const footerRight = showPages ? `Halaman ${p + 1} dari ${totalPages}` : '';
    pages[p].push(`BT /F1 8.5 Tf 0.431 0.478 0.541 rg 1 0 0 1 ${marginX.toFixed(2)} 31.00 Tm (${escapePdfString(footerLeft)}) Tj ET`);
    if (footerRight) {
      pages[p].push(
        `BT /F1 8.5 Tf 0.431 0.478 0.541 rg 1 0 0 1 ${(pageWidth - marginX - 75).toFixed(2)} 31.00 Tm (${escapePdfString(footerRight)}) Tj ET`
      );
    }
  }

  // Assemble PDF object table
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, 5: Times-Bold
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(''); // placeholder for Pages object
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>');

  for (let p = 0; p < pages.length; p++) {
    const streamBody = pages[p].join('\n');
    const streamLen = Buffer.byteLength(streamBody, 'utf8');
    const contentObjNum = objects.length + 1;
    objects.push(`<< /Length ${streamLen} >>\nstream\n${streamBody}\nendstream`);

    const pageObjNum = objects.length + 1;
    pageObjNums.push(pageObjNum);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
  }

  objects[1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'ascii')];
  let byteOffset = chunks[0].length;
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteOffset);
    const objStr = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    const buf = Buffer.from(objStr, 'utf8');
    chunks.push(buf);
    byteOffset += buf.length;
  }

  const xrefStart = byteOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join('') + trailer, 'ascii'));

  return Buffer.concat(chunks);
}

// === CRC32 & Minimal Genuine OOXML ZIP Builder for DOCX ===

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');
    const crc = crc32(dataBuf);

    // Local File Header (30 bytes + filename)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0, 6); // flags
    lfh.writeUInt16LE(0, 8); // method 0 (STORE)
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0, 12); // mod date
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra length

    localParts.push(lfh, nameBuf, dataBuf);

    // Central Directory Header (46 bytes + filename)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(0, 10); // STORE
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(dataBuf.length, 20);
    cdh.writeUInt32LE(dataBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wPara(text: string, opts?: { bold?: boolean; color?: string; sizeHalfPt?: number; spacingAfter?: number; borderBottom?: boolean }): string {
  const boldXml = opts?.bold ? '<w:b/>' : '';
  const colorXml = opts?.color ? `<w:color w:val="${opts.color}"/>` : '<w:color w:val="1E293B"/>';
  const szXml = `<w:sz w:val="${opts?.sizeHalfPt ?? 21}"/>`;
  const spacingXml = `<w:spacing w:after="${opts?.spacingAfter ?? 90}"/>`;
  const pBdr = opts?.borderBottom
    ? '<w:pBdr><w:bottom w:val="double" w:sz="12" w:space="4" w:color="0D3B66"/></w:pBdr>'
    : '';
  return `<w:p><w:pPr>${spacingXml}${pBdr}</w:pPr><w:r><w:rPr>${boldXml}${colorXml}${szXml}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function wSection(title: string): string {
  return `<w:p><w:pPr><w:spacing w:before="180" w:after="80"/><w:shd w:val="clear" w:color="auto" w:fill="F6E8D2"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="0D3B66"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve"> ${escapeXml(title)}</w:t></w:r></w:p>`;
}

function wTable(headers: string[], rows: string[][]): string {
  const thCells = headers
    .map(
      (h) =>
        `<w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="0D3B66"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(h)}</w:t></w:r></w:p></w:tc>`
    )
    .join('');
  const headerRow = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${thCells}</w:tr>`;
  const bodyRows = rows
    .map((cols) => {
      const cells = cols
        .map(
          (val) =>
            `<w:tc><w:p><w:r><w:rPr><w:color w:val="1E293B"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(val)}</w:t></w:r></w:p></w:tc>`
        )
        .join('');
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="E2D9C8"/><w:left w:val="single" w:sz="6" w:space="0" w:color="E2D9C8"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="E2D9C8"/><w:right w:val="single" w:sz="6" w:space="0" w:color="E2D9C8"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2D9C8"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2D9C8"/></w:tblBorders></w:tblPr>${headerRow}${bodyRows}</w:tbl>`;
}

function wRichParagraph(
  runs: RichInlineRun[],
  opts?: { align?: 'left' | 'center' | 'right' | 'justify'; sizeHalfPt?: number; color?: string; boldAll?: boolean; spacingAfter?: number; shadingFill?: string }
): string {
  const jcVal = opts?.align === 'justify' ? 'both' : opts?.align ?? 'left';
  const jcXml = jcVal !== 'left' ? `<w:jc w:val="${jcVal}"/>` : '';
  const shdXml = opts?.shadingFill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadingFill}"/>` : '';
  const spacingXml = `<w:spacing w:after="${opts?.spacingAfter ?? 90}"/>`;
  const runsXml = runs
    .map((r) => {
      const b = r.bold || opts?.boldAll ? '<w:b/>' : '';
      const i = r.italic ? '<w:i/>' : '';
      const u = r.underline ? '<w:u w:val="single"/>' : '';
      const c = `<w:color w:val="${opts?.color ?? '1E293B'}"/>`;
      const sz = `<w:sz w:val="${opts?.sizeHalfPt ?? 21}"/>`;
      return `<w:r><w:rPr>${b}${i}${u}${c}${sz}</w:rPr><w:t xml:space="preserve">${escapeXml(r.text)}</w:t></w:r>`;
    })
    .join('');
  return `<w:p><w:pPr>${spacingXml}${jcXml}${shdXml}</w:pPr>${runsXml}</w:p>`;
}

/**
 * Generates a genuine OOXML .docx archive containing WordprocessingML XML.
 * Passes verifyMagicBytes('application/vnd.openxmlformats-officedocument.wordprocessingml.document').
 */
export function renderRpmDocx(doc: RpmExportDocument, opts: RpmExportOptions): Uint8Array {
  const parts: string[] = [];
  const wordMode = shouldUseWordSource(doc, opts);
  const pageSpec = wordMode ? resolveRichPageSpec(doc.content.richDocumentMeta) : null;

  if (opts.includeLetterhead) {
    parts.push(wPara('PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN', { bold: true, color: '4B586B', sizeHalfPt: 18, spacingAfter: 30 }));
    parts.push(wPara((doc.content.schoolName || 'SMP Negeri 4 Kota Serang').toUpperCase(), { bold: true, color: '0D3B66', sizeHalfPt: 30, spacingAfter: 40 }));
    parts.push(
      wPara(`Penyusun Resmi: ${doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.'}`, {
        color: 'C79A3A',
        bold: true,
        sizeHalfPt: 20,
        spacingAfter: 120,
        borderBottom: true,
      })
    );
  }

  const docPart = opts.docPart ?? 'rpm';
  const blocks = resolveModularBlocks(doc, docPart);
  const ws = getEffectiveWorksheet(doc);

  const pushDocxWorksheet = () => {
    if (ws.subtitle) parts.push(wPara(ws.subtitle, { bold: true, color: '4B586B' }));
    parts.push(
      wTable(
        ['Identitas Murid', 'Isian'],
        (ws.studentIdentityFields ?? ['Nama Lengkap', 'Kelas']).map((f) => [f, '________________________________________'])
      )
    );
    if ((ws.learningObjectives ?? []).length > 0) {
      parts.push(wPara('Tujuan Pembelajaran:', { bold: true, color: '0D3B66' }));
      ws.learningObjectives!.forEach((obj, idx) => parts.push(wPara(`${idx + 1}. ${obj}`, { spacingAfter: 40 })));
    }
    if (ws.materialSummary) parts.push(wPara(`Ringkasan Materi: ${ws.materialSummary}`));
    if (ws.instructions) parts.push(wPara(`Petunjuk Pengerjaan: ${ws.instructions}`));
    for (const act of ws.activities ?? []) {
      parts.push(wPara(act.title, { bold: true, color: '0D3B66', spacingAfter: 40 }));
      if (act.instruction) parts.push(wPara(act.instruction, { spacingAfter: 40 }));
      for (const pr of act.prompts ?? []) parts.push(wPara(`- ${pr}`, { spacingAfter: 45 }));
    }
    if ((ws.reflectionPrompts ?? []).length > 0) {
      parts.push(wPara('Refleksi Murid:', { bold: true, color: '0D3B66' }));
      ws.reflectionPrompts!.forEach((rp, idx) => parts.push(wPara(`${idx + 1}. ${rp}`, { spacingAfter: 40 })));
    }
    if (ws.assessmentRubricNote) parts.push(wPara(`Catatan Penilaian: ${ws.assessmentRubricNote}`));
  };

  if (wordMode) {
    if (doc.content.richDocumentMeta?.headerText?.trim()) {
      parts.push(wPara(doc.content.richDocumentMeta.headerText.trim(), { color: '6E7A8A', sizeHalfPt: 18, spacingAfter: 80 }));
    }
    const richBlocks = parseRichHtmlBlocks(doc.content.richDocumentHtml || '');
    for (const rb of richBlocks) {
      if (rb.kind === 'pagebreak') {
        parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      } else if (rb.kind === 'hr') {
        parts.push(wPara('', { spacingAfter: 100, borderBottom: true }));
      } else if (rb.kind === 'heading') {
        const sizeHalfPt = rb.level === 1 ? 28 : rb.level === 2 ? 24 : 22;
        parts.push(
          wRichParagraph(rb.runs, {
            align: rb.align,
            boldAll: true,
            color: '0D3B66',
            sizeHalfPt,
            shadingFill: rb.level <= 2 ? 'F6E8D2' : undefined,
            spacingAfter: 100,
          })
        );
      } else if (rb.kind === 'listitem') {
        parts.push(
          wRichParagraph([{ text: rb.prefix, bold: true, italic: false, underline: false }, ...rb.runs], {
            align: rb.align,
            spacingAfter: 60,
          })
        );
      } else if (rb.kind === 'table') {
        const hdr = rb.rows[0]?.map((c) => c.text) ?? [];
        const body = rb.rows.slice(1).map((r) => r.map((c) => c.text));
        if (hdr.length > 0) parts.push(wTable(hdr, body));
      } else {
        parts.push(wRichParagraph(rb.runs, { align: rb.align, spacingAfter: 90 }));
      }
    }
    if (docPart === 'combined') {
      parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      parts.push(wSection(ws.title || 'Lembar Kerja Murid (LKM)'));
      pushDocxWorksheet();
    }
  } else {
    const docBanner =
      docPart === 'lkm'
        ? 'LEMBAR KERJA MURID (LKM)'
        : docPart === 'combined'
          ? 'PERANGKAT PEMBELAJARAN (RPM + LKM)'
          : 'RENCANA PEMBELAJARAN MENDALAM (RPM)';

    parts.push(wPara(docBanner, { bold: true, color: '0D3B66', sizeHalfPt: 28, spacingAfter: 60 }));
    parts.push(wPara(docPart === 'lkm' ? ws.title || doc.title : doc.title, { bold: true, color: '1E293B', sizeHalfPt: 24, spacingAfter: 140 }));

    const letterAt = (idx: number) => String.fromCharCode(65 + (idx % 26));
    blocks.forEach((blk, blkIdx) => {
      parts.push(wSection(`${letterAt(blkIdx)}. ${blk.title}`));

    if (blk.key === 'identity') {
      const idRows: string[][] = [
        ['Satuan Pendidikan', doc.content.schoolName || 'SMP Negeri 4 Kota Serang'],
        ['Penyusun', doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.'],
        ['Mata Pelajaran', doc.subject],
        ['Fase / Kelas / Semester', `${doc.content.phase || 'Fase D'} / Kelas ${doc.gradeLevel} (${doc.content.className || ''}) / Semester ${doc.semester}`],
        ['Tahun Ajaran', doc.content.academicYear || '2026/2027'],
        [
          'Alokasi Waktu',
          `${doc.content.durationMinutes ?? 80} menit (${doc.content.meetingCount ?? 1} pertemuan${doc.content.meetingRangeLabel ? ` - ${doc.content.meetingRangeLabel}` : ''})`,
        ],
        ['Versi & Jenis RPM', `v${doc.currentVersionNumber} (${doc.standardType === 'standardized' ? 'RPM Standar' : 'RPM Modular / Kustom'})`],
      ];
      if ((doc.content.scheduledDates ?? []).length > 0) {
        idRows.push(['Tanggal Terjadwal', (doc.content.scheduledDates ?? []).join(', ')]);
      }
      parts.push(wTable(['Komponen', 'Keterangan'], idRows));
    } else if (blk.key === 'student_profile') {
      parts.push(wPara(doc.content.studentCharacteristics || '-'));
    } else if (blk.key === 'cp_tp') {
      parts.push(wPara(`Capaian Pembelajaran: ${doc.content.cpText || '-'}`, { bold: false }));
      (doc.content.tpList ?? []).forEach((tp, idx) => {
        parts.push(wPara(`${idx + 1}. ${tp}`, { spacingAfter: 50 }));
      });
    } else if (blk.key === 'materials') {
      parts.push(wPara(`Materi Pokok: ${doc.content.learningMaterials || '-'}`));
      if ((doc.content.resources ?? []).length > 0) {
        parts.push(wPara(`Sumber Belajar: ${(doc.content.resources ?? []).join('; ')}`));
      }
    } else if (blk.key === 'pedagogy') {
      if ((doc.content.graduateProfileDimensions ?? []).length > 0) {
        parts.push(wPara(`Dimensi Profil Lulusan: ${(doc.content.graduateProfileDimensions ?? []).join(', ')}`));
      }
      if (!blocks.some((b) => b.key === 'materials')) {
        parts.push(wPara(`Materi Pelajaran: ${doc.content.learningMaterials || '-'}`));
      }
      parts.push(wPara(`Praktik Pedagogis: ${doc.content.pedagogicalPractice || '-'}`));
      if (doc.content.learningPartnership) parts.push(wPara(`Kemitraan: ${doc.content.learningPartnership}`));
      if (doc.content.learningEnvironment) parts.push(wPara(`Lingkungan Belajar: ${doc.content.learningEnvironment}`));
      if (doc.content.digitalTechnology) parts.push(wPara(`Teknologi Digital: ${doc.content.digitalTechnology}`));
    } else if (blk.key === 'scenario') {
      const exp = doc.content.learningExperience;
      parts.push(
        wTable(
          ['Tahap', 'Durasi', 'Rincian Aktivitas'],
          [
            ['1. Pembuka', `${exp?.opening.durationMinutes ?? 10} menit`, (exp?.opening.activities ?? []).join(' | ') || '-'],
            ['2. Inti', `${exp?.core.durationMinutes ?? 60} menit`, (exp?.core.activities ?? []).join(' | ') || '-'],
            ['3. Penutup', `${exp?.closing.durationMinutes ?? 10} menit`, (exp?.closing.activities ?? []).join(' | ') || '-'],
          ]
        )
      );
      if ((doc.content.meetingScenarios ?? []).length > 0) {
        parts.push(
          wTable(
            ['Pertemuan & Tanggal', 'Fokus Materi', 'Pembuka / Inti / Penutup'],
            (doc.content.meetingScenarios ?? []).map((ms) => [
              `Pertemuan ${ms.meetingNumber}${ms.date ? ` (${ms.date})` : ''}`,
              ms.focusTitle || doc.content.topic,
              `Pembuka: ${(ms.opening ?? []).join('; ') || '-'} | Inti: ${(ms.core ?? []).join('; ') || '-'} | Penutup: ${(ms.closing ?? []).join('; ') || '-'}`,
            ])
          )
        );
      }
    } else if (blk.key === 'assessment') {
      parts.push(wPara(`Asesmen Pembelajaran: ${doc.content.assessmentPlan || '-'}`));
      if (!blocks.some((b) => b.key === 'reflection')) {
        if (doc.content.reflection) parts.push(wPara(`Refleksi Pendidik: ${doc.content.reflection}`));
        if ((doc.content.resources ?? []).length > 0) {
          parts.push(wPara(`Sumber Belajar: ${(doc.content.resources ?? []).join('; ')}`));
        }
      }
    } else if (blk.key === 'reflection') {
      parts.push(wPara(doc.content.reflection || 'Refleksi dan tindak lanjut pembelajaran.'));
      if ((doc.content.resources ?? []).length > 0) {
        parts.push(wPara(`Sumber Belajar: ${(doc.content.resources ?? []).join('; ')}`));
      }
    } else if (blk.key === 'worksheet') {
      pushDocxWorksheet();
    } else if (blk.key === 'custom') {
      parts.push(wPara(blk.customBody || '-'));
    }
    });
  }

  if (wordMode && doc.content.richDocumentMeta?.footerText?.trim()) {
    parts.push(wPara(doc.content.richDocumentMeta.footerText.trim(), { color: '6E7A8A', sizeHalfPt: 18, spacingAfter: 40 }));
  }

  const pgSzXml = pageSpec
    ? `<w:pgSz w:w="${pageSpec.twipsW}" w:h="${pageSpec.twipsH}"${pageSpec.orientation === 'landscape' ? ' w:orient="landscape"' : ''}/>`
    : '<w:pgSz w:w="11906" w:h="16838"/>';
  const pgMarVal = pageSpec ? pageSpec.marginTwips : 1134;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('\n    ')}
    <w:sectPr>
      ${pgSzXml}
      <w:pgMar w:top="${pgMarVal}" w:right="${pgMarVal}" w:bottom="${pgMarVal}" w:left="${pgMarVal}"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="21"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', content: docRelsXml },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/document.xml', content: documentXml },
  ]);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPrintWorksheetHtml(doc: RpmExportDocument): string {
  const ws = getEffectiveWorksheet(doc);
  const idRows = (ws.studentIdentityFields ?? ['Nama Lengkap', 'Kelas'])
    .map((f) => `<tr><td>${escapeHtml(f)}</td><td></td></tr>`)
    .join('');
  const objs = (ws.learningObjectives ?? []).map((o) => `<li>${escapeHtml(o)}</li>`).join('');
  const acts = (ws.activities ?? [])
    .map(
      (act) =>
        `<div class="subcard"><strong>${escapeHtml(act.title)}</strong>${act.instruction ? `<p>${escapeHtml(act.instruction)}</p>` : ''}<ul>${(act.prompts ?? []).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></div>`
    )
    .join('');
  const refs = (ws.reflectionPrompts ?? []).map((r) => `<li>${escapeHtml(r)}</li>`).join('');
  return `<h2>${escapeHtml(ws.title || 'Lembar Kerja Murid (LKM)')}</h2>${ws.subtitle ? `<p><strong>${escapeHtml(ws.subtitle)}</strong></p>` : ''}<table><tr><th>Identitas Murid</th><th>Isian</th></tr>${idRows}</table>${objs ? `<p><strong>Tujuan:</strong></p><ol>${objs}</ol>` : ''}${ws.materialSummary ? `<p><strong>Ringkasan Materi:</strong> ${escapeHtml(ws.materialSummary)}</p>` : ''}${ws.instructions ? `<p><strong>Petunjuk Kerja:</strong> ${escapeHtml(ws.instructions)}</p>` : ''}${acts}${refs ? `<p><strong>Refleksi Murid:</strong></p><ol>${refs}</ol>` : ''}${ws.assessmentRubricNote ? `<p><strong>Catatan Penilaian:</strong> ${escapeHtml(ws.assessmentRubricNote)}</p>` : ''}`;
}

export function renderRpmPrintHtml(doc: RpmExportDocument, opts: RpmExportOptions): string {
  const docPart = opts.docPart ?? 'rpm';
  const wordMode = shouldUseWordSource(doc, opts);
  const pageSpec = wordMode ? resolveRichPageSpec(doc.content.richDocumentMeta) : null;
  const blocks = resolveModularBlocks(doc, docPart);
  const ws = getEffectiveWorksheet(doc);
  const letterAt = (idx: number) => String.fromCharCode(65 + (idx % 26));

  const letterheadHtml = opts.includeLetterhead
    ? `<header class="kop">
         <div class="kop-sub">PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN</div>
         <div class="kop-school">${escapeHtml((doc.content.schoolName || 'SMP Negeri 4 Kota Serang').toUpperCase())}</div>
         <div class="kop-teacher">Penyusun: ${escapeHtml(doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.')}</div>
         <div class="kop-rule"></div>
       </header>`
    : '';

  if (wordMode && pageSpec) {
    const cleanRichHtml = sanitizeRichDocumentHtml(doc.content.richDocumentHtml || '');
    const hdr = doc.content.richDocumentMeta?.headerText?.trim();
    const ftr = doc.content.richDocumentMeta?.footerText?.trim();
    const combinedExtra =
      docPart === 'combined'
        ? `<hr data-page-break="1" class="page-break" />${renderPrintWorksheetHtml(doc)}`
        : '';

    return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.title)} - Pengolah Kata</title>
  <style>
    @page { size: ${pageSpec.cssSize}; margin: ${pageSpec.marginMm}mm; }
    body { font-family: "Times New Roman", Georgia, Inter, Arial, sans-serif; color: #1E293B; margin: 0; padding: ${pageSpec.marginMm}mm; line-height: 1.5; background: #FFFFFF; }
    .kop { margin-bottom: 18px; }
    .kop-sub { font-size: 11px; letter-spacing: 0.06em; color: #4B586B; font-weight: 600; }
    .kop-school { font-family: Lora, Georgia, serif; font-size: 20px; color: #0D3B66; font-weight: 700; margin-top: 2px; }
    .kop-teacher { font-size: 12px; color: #7A5A12; font-weight: 600; margin-top: 2px; }
    .kop-rule { margin-top: 10px; border-top: 3px solid #0D3B66; border-bottom: 1.5px solid #C79A3A; height: 3px; }
    .doc-running-header { font-size: 11px; color: #6E7A8A; border-bottom: 1px solid #E2D9C8; padding-bottom: 4px; margin-bottom: 12px; }
    h1 { font-size: 20px; color: #0D3B66; margin: 10px 0 6px; }
    h2 { font-size: 15px; color: #0D3B66; margin: 14px 0 6px; }
    h3 { font-size: 13.5px; color: #1E293B; margin: 10px 0 4px; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 12px; }
    th, td { border: 1px solid #C4B7A0; padding: 6px 8px; vertical-align: top; }
    th { background: #0D3B66; color: #FFFFFF; }
    hr[data-page-break="1"], .page-break { border: 0; border-top: 1px dashed #C79A3A; page-break-after: always; break-after: page; margin: 16px 0; }
    blockquote { border-left: 3px solid #C79A3A; margin: 8px 0; padding: 4px 12px; color: #4B586B; background: #FAF8F5; }
    .subcard { border: 1px solid #E2D9C8; background: #FAF8F5; border-radius: 6px; padding: 8px 10px; margin-top: 8px; font-size: 12px; }
    footer { margin-top: 24px; border-top: 1px solid #E2D9C8; padding-top: 8px; font-size: 11px; color: #6E7A8A; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  ${hdr ? `<div class="doc-running-header">${escapeHtml(hdr)}</div>` : ''}
  ${letterheadHtml}
  <main>${cleanRichHtml}</main>
  ${combinedExtra}
  <footer>
    <span>${escapeHtml(ftr || doc.content.schoolName || 'SMP Negeri 4 Kota Serang')}</span>
    <span>${escapeHtml(doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.')}</span>
  </footer>
</body>
</html>`;
  }

  const sectionsHtml = blocks
    .map((blk, idx) => {
      const heading = `<h2>${letterAt(idx)}. ${escapeHtml(blk.title)}</h2>`;
      if (blk.key === 'identity') {
        const dateRow =
          (doc.content.scheduledDates ?? []).length > 0
            ? `<tr><td>Tanggal Terjadwal</td><td>${escapeHtml((doc.content.scheduledDates ?? []).join(', '))}</td></tr>`
            : '';
        return `${heading}<table>
          <tr><th>Komponen</th><th>Keterangan</th></tr>
          <tr><td>Mata Pelajaran</td><td>${escapeHtml(doc.subject)}</td></tr>
          <tr><td>Fase / Kelas / Semester</td><td>${escapeHtml(doc.content.phase || 'Fase D')} / Kelas ${escapeHtml(doc.gradeLevel)} (${escapeHtml(doc.content.className || '')}) / Semester ${escapeHtml(doc.semester)}</td></tr>
          <tr><td>Tahun Ajaran</td><td>${escapeHtml(doc.content.academicYear || '2026/2027')}</td></tr>
          <tr><td>Alokasi Waktu</td><td>${doc.content.durationMinutes ?? 80} menit (${doc.content.meetingCount ?? 1} pertemuan${doc.content.meetingRangeLabel ? ` - ${escapeHtml(doc.content.meetingRangeLabel)}` : ''})</td></tr>
          ${dateRow}
        </table>`;
      }
      if (blk.key === 'student_profile') {
        return `${heading}<p>${escapeHtml(doc.content.studentCharacteristics || '-')}</p>`;
      }
      if (blk.key === 'cp_tp') {
        const tpItems = (doc.content.tpList ?? []).map((tp) => `<li>${escapeHtml(tp)}</li>`).join('');
        return `${heading}<p>${escapeHtml(doc.content.cpText || '-')}</p><ol>${tpItems}</ol>`;
      }
      if (blk.key === 'materials') {
        const res = (doc.content.resources ?? []).length > 0 ? `<p><strong>Sumber Belajar:</strong> ${escapeHtml((doc.content.resources ?? []).join('; '))}</p>` : '';
        return `${heading}<p>${escapeHtml(doc.content.learningMaterials || '-')}</p>${res}`;
      }
      if (blk.key === 'pedagogy') {
        const dims = (doc.content.graduateProfileDimensions ?? []).length > 0
          ? `<p><strong>Dimensi Profil Lulusan:</strong> ${escapeHtml((doc.content.graduateProfileDimensions ?? []).join(', '))}</p>`
          : '';
        return `${heading}${dims}<p><strong>Praktik Pedagogis:</strong> ${escapeHtml(doc.content.pedagogicalPractice || '-')}</p>`;
      }
      if (blk.key === 'scenario') {
        const openItems = (doc.content.learningExperience?.opening.activities ?? []).map((a) => `<li>${escapeHtml(a)}</li>`).join('');
        const coreItems = (doc.content.learningExperience?.core.activities ?? []).map((a) => `<li>${escapeHtml(a)}</li>`).join('');
        const closeItems = (doc.content.learningExperience?.closing.activities ?? []).map((a) => `<li>${escapeHtml(a)}</li>`).join('');
        const multiHtml = (doc.content.meetingScenarios ?? [])
          .map(
            (ms) =>
              `<div class="subcard"><strong>Pertemuan ${ms.meetingNumber}${ms.date ? ` (${escapeHtml(ms.date)})` : ''}: ${escapeHtml(ms.focusTitle || doc.content.topic)}</strong><ul>${(ms.opening ?? []).map((x) => `<li>Pembuka: ${escapeHtml(x)}</li>`).join('')}${(ms.core ?? []).map((x) => `<li>Inti: ${escapeHtml(x)}</li>`).join('')}${(ms.closing ?? []).map((x) => `<li>Penutup: ${escapeHtml(x)}</li>`).join('')}</ul></div>`
          )
          .join('');
        return `${heading}<table>
          <tr><th>Tahap</th><th>Durasi</th><th>Aktivitas</th></tr>
          <tr><td>Pembuka</td><td>${doc.content.learningExperience?.opening.durationMinutes ?? 10} menit</td><td><ol>${openItems}</ol></td></tr>
          <tr><td>Inti</td><td>${doc.content.learningExperience?.core.durationMinutes ?? 60} menit</td><td><ol>${coreItems}</ol></td></tr>
          <tr><td>Penutup</td><td>${doc.content.learningExperience?.closing.durationMinutes ?? 10} menit</td><td><ol>${closeItems}</ol></td></tr>
        </table>${multiHtml}`;
      }
      if (blk.key === 'assessment') {
        const ref = !blocks.some((b) => b.key === 'reflection') && doc.content.reflection
          ? `<p><strong>Refleksi:</strong> ${escapeHtml(doc.content.reflection)}</p>`
          : '';
        return `${heading}<p>${escapeHtml(doc.content.assessmentPlan || '-')}</p>${ref}`;
      }
      if (blk.key === 'reflection') {
        return `${heading}<p>${escapeHtml(doc.content.reflection || '-')}</p>`;
      }
      if (blk.key === 'worksheet') {
        const idRows = (ws.studentIdentityFields ?? ['Nama Lengkap', 'Kelas'])
          .map((f) => `<tr><td>${escapeHtml(f)}</td><td></td></tr>`)
          .join('');
        const objs = (ws.learningObjectives ?? []).map((o) => `<li>${escapeHtml(o)}</li>`).join('');
        const acts = (ws.activities ?? [])
          .map(
            (act) =>
              `<div class="subcard"><strong>${escapeHtml(act.title)}</strong>${act.instruction ? `<p>${escapeHtml(act.instruction)}</p>` : ''}<ul>${(act.prompts ?? []).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></div>`
          )
          .join('');
        const refs = (ws.reflectionPrompts ?? []).map((r) => `<li>${escapeHtml(r)}</li>`).join('');
        return `${heading}${ws.subtitle ? `<p><strong>${escapeHtml(ws.subtitle)}</strong></p>` : ''}<table><tr><th>Identitas Murid</th><th>Isian</th></tr>${idRows}</table>${objs ? `<p><strong>Tujuan:</strong></p><ol>${objs}</ol>` : ''}${ws.materialSummary ? `<p><strong>Ringkasan Materi:</strong> ${escapeHtml(ws.materialSummary)}</p>` : ''}${ws.instructions ? `<p><strong>Petunjuk Kerja:</strong> ${escapeHtml(ws.instructions)}</p>` : ''}${acts}${refs ? `<p><strong>Refleksi Murid:</strong></p><ol>${refs}</ol>` : ''}${ws.assessmentRubricNote ? `<p><strong>Catatan Penilaian:</strong> ${escapeHtml(ws.assessmentRubricNote)}</p>` : ''}`;
      }
      return `${heading}<p>${escapeHtml(blk.customBody || '-')}</p>`;
    })
    .join('');

  const pageTitle = docPart === 'lkm' ? ws.title || doc.title : doc.title;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(pageTitle)} - Perangkat Pembelajaran</title>
  <style>
    @page { size: A4; margin: 18mm; }
    body { font-family: Inter, Arial, sans-serif; color: #1E293B; margin: 0; padding: 24px; line-height: 1.5; background: #FFFFFF; }
    .kop { margin-bottom: 18px; }
    .kop-sub { font-size: 11px; letter-spacing: 0.06em; color: #4B586B; font-weight: 600; }
    .kop-school { font-family: Lora, Georgia, serif; font-size: 20px; color: #0D3B66; font-weight: 700; margin-top: 2px; }
    .kop-teacher { font-size: 12px; color: #7A5A12; font-weight: 600; margin-top: 2px; }
    .kop-rule { margin-top: 10px; border-top: 3px solid #0D3B66; border-bottom: 1.5px solid #C79A3A; height: 3px; }
    h1 { font-family: Lora, Georgia, serif; color: #0D3B66; font-size: 18px; margin: 10px 0 4px; }
    h2 { font-family: Lora, Georgia, serif; color: #0D3B66; font-size: 13px; background: #F6E8D2; padding: 6px 10px; border-radius: 6px; margin-top: 18px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border: 1px solid #E2D9C8; padding: 7px 10px; text-align: left; vertical-align: top; }
    th { background: #0D3B66; color: #FFFFFF; }
    ul, ol { margin: 6px 0 0 18px; padding: 0; font-size: 12.5px; }
    p { font-size: 12.5px; margin: 6px 0; }
    .subcard { border: 1px solid #E2D9C8; background: #FAF8F5; border-radius: 6px; padding: 8px 10px; margin-top: 8px; font-size: 12px; }
    footer { margin-top: 24px; border-top: 1px solid #E2D9C8; padding-top: 8px; font-size: 11px; color: #6E7A8A; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  ${letterheadHtml}
  <h1>${escapeHtml(pageTitle)}</h1>
  <p><strong>Versi v${doc.currentVersionNumber}</strong> | ${docPart === 'lkm' ? 'Lembar Kerja Murid (LKM)' : doc.standardType === 'standardized' ? 'RPM Standar Kurikulum' : 'RPM Modular / Kustom'}</p>
  ${sectionsHtml}
  <footer>
    <span>${escapeHtml(doc.content.schoolName || 'SMP Negeri 4 Kota Serang')}</span>
    <span>${escapeHtml(doc.content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.')}</span>
  </footer>
</body>
</html>`;
}
