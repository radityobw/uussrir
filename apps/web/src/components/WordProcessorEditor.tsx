import { useEffect, useMemo, useRef, useState } from 'react';
import { showToast, openPromptDialog } from '../lib/workspace-feedback';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Columns,
  Download,
  Eraser,
  FilePlus2,
  FileText,
  FileUp,
  ImagePlus,
  Indent,
  Italic,
  Layout,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Outdent,
  Palette,
  Pencil,
  Printer,
  Redo2,
  Ruler,
  Save,
  Search,
  SplitSquareVertical,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Trash2,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  completeUploadApi,
  getRpmAssetUrlApi,
  getRpmExportUrl,
  importDocxToWordHtmlApi,
  initUploadApi,
  uploadFileToPresignedUrl,
  type RpmContentDto,
} from '../lib/api';
import { stripUnsafeClientHtml } from '../lib/word-html-sanitize';
import { buildAutoWorksheetFromRpm } from './WorksheetBuilderPanel';

type RibbonTab = 'home' | 'insert' | 'layout' | 'view';
type PaperSize = 'A4' | 'F4' | 'Letter';
type Orientation = 'portrait' | 'landscape';
type MarginPreset = 'normal' | 'narrow' | 'moderate' | 'wide';

type RichMeta = NonNullable<RpmContentDto['richDocumentMeta']>;

const TEXT_COLOR_SWATCHES = [
  { hex: '#1E293B', label: 'Hitam Tinta' },
  { hex: '#0D3B66', label: 'Biru Navy' },
  { hex: '#7A5A12', label: 'Cokelat Emas' },
  { hex: '#A61D2F', label: 'Merah Marun' },
  { hex: '#2B593F', label: 'Hijau Daun' },
  { hex: '#4B586B', label: 'Abu Gelap' },
] as const;

const HIGHLIGHT_SWATCHES = [
  { hex: 'transparent', label: 'Tanpa Sorotan' },
  { hex: '#FEF6E2', label: 'Krem Lembut' },
  { hex: '#FDE68A', label: 'Kuning Stabilo' },
  { hex: '#EAF4EE', label: 'Hijau Lembut' },
  { hex: '#EBF3FA', label: 'Biru Muda' },
  { hex: '#FDECEE', label: 'Merah Muda' },
] as const;

const FONT_FAMILIES = [
  'Times New Roman',
  'Calibri',
  'Arial',
  'Georgia',
  'Lora',
  'Inter',
  'Courier New',
] as const;

const FONT_SIZES_PT = ['9', '10', '11', '12', '14', '16', '18', '20', '24', '28', '36'] as const;

const MATH_SYMBOLS = ['°', '±', '×', '÷', '≤', '≥', '≠', '✓', '☐', '→', '•', '§'] as const;

function escapeHtmlSafe(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildWordHtmlFromStructuredRpm(params: {
  rpmTitle: string;
  subject: string;
  gradeLevel: string;
  semester: string;
  content: RpmContentDto;
  includeLkm?: boolean;
  lkmOnly?: boolean;
}): string {
  const { rpmTitle, subject, gradeLevel, semester, content, includeLkm = false, lkmOnly = false } = params;
  const ws =
    content.worksheet ??
    buildAutoWorksheetFromRpm({ rpmTitle, subject, gradeLevel, semester, content });

  const lkmSectionHtml = `
    <h1 style="text-align: center;">${escapeHtmlSafe(ws.title || `Lembar Kerja Murid (LKM) - ${content.topic || rpmTitle}`)}</h1>
    <p style="text-align: center;"><strong>${escapeHtmlSafe(ws.subtitle || `${subject} | Kelas ${gradeLevel} (${content.className}) | Semester ${semester}`)}</strong></p>
    <table style="width: 100%; border-collapse: collapse; margin: 10px 0;">
      <tbody>
        <tr><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Identitas Murid</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Isian</th></tr>
        ${(ws.studentIdentityFields ?? ['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal'])
          .map(
            (fld) =>
              `<tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${escapeHtmlSafe(fld)}</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">________________________________________</td></tr>`
          )
          .join('')}
      </tbody>
    </table>
    <h2>A. Tujuan &amp; Ringkasan Materi</h2>
    ${
      (ws.learningObjectives ?? []).length > 0
        ? `<ol>${(ws.learningObjectives ?? []).map((t) => `<li>${escapeHtmlSafe(t)}</li>`).join('')}</ol>`
        : ''
    }
    <p>${escapeHtmlSafe(ws.materialSummary || content.learningMaterials || '-')}</p>
    ${ws.instructions ? `<p><strong>Petunjuk Kerja:</strong> ${escapeHtmlSafe(ws.instructions)}</p>` : ''}
    <h2>B. Aktivitas &amp; Latihan Murid</h2>
    ${(ws.activities ?? [])
      .map(
        (act) =>
          `<p><strong>${escapeHtmlSafe(act.title)}</strong></p>${act.instruction ? `<p>${escapeHtmlSafe(act.instruction)}</p>` : ''}<ul>${(act.prompts ?? []).map((p) => `<li>${escapeHtmlSafe(p)}</li>`).join('')}</ul>`
      )
      .join('')}
    ${
      (ws.reflectionPrompts ?? []).length > 0
        ? `<h2>C. Refleksi Murid</h2><ol>${(ws.reflectionPrompts ?? []).map((r) => `<li>${escapeHtmlSafe(r)}</li>`).join('')}</ol>`
        : ''
    }
  `.trim();

  if (lkmOnly) return lkmSectionHtml;

  const tpListHtml =
    content.tpList.length > 0
      ? `<ol>${content.tpList.map((tp) => `<li>${escapeHtmlSafe(tp)}</li>`).join('')}</ol>`
      : '<p>-</p>';

  const scenarioHtml = `
    <table style="width: 100%; border-collapse: collapse; margin: 10px 0;">
      <tbody>
        <tr><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Tahap</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Durasi</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Aktivitas Pembelajaran</th></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;"><strong>1. Pembuka</strong></td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.learningExperience.opening.durationMinutes} mnt</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.learningExperience.opening.activities.map(escapeHtmlSafe).join('<br />') || '-'}</td></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;"><strong>2. Inti</strong></td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.learningExperience.core.durationMinutes} mnt</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.learningExperience.core.activities.map(escapeHtmlSafe).join('<br />') || '-'}</td></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;"><strong>3. Penutup</strong></td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.learningExperience.closing.durationMinutes} mnt</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.learningExperience.closing.activities.map(escapeHtmlSafe).join('<br />') || '-'}</td></tr>
      </tbody>
    </table>
  `;

  const multiHtml =
    (content.meetingScenarios ?? []).length > 0
      ? `<h3>Rincian Skenario per Pertemuan (${content.meetingCount} Pertemuan)</h3>${(content.meetingScenarios ?? [])
          .map(
            (ms) =>
              `<p><strong>Pertemuan ${ms.meetingNumber}${ms.date ? ` (${escapeHtmlSafe(ms.date)})` : ''}: ${escapeHtmlSafe(ms.focusTitle || content.topic)}</strong></p><ul>${(ms.core ?? []).map((x) => `<li>${escapeHtmlSafe(x)}</li>`).join('')}</ul>`
          )
          .join('')}`
      : '';

  const rpmHtml = `
    <h1 style="text-align: center;">${escapeHtmlSafe(rpmTitle || 'Rencana Pembelajaran Mendalam (RPM)')}</h1>
    <table style="width: 100%; border-collapse: collapse; margin: 10px 0;">
      <tbody>
        <tr><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Identitas</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Keterangan</th></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Satuan Pendidikan</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${escapeHtmlSafe(content.schoolName || 'SMP Negeri 4 Kota Serang')}</td></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Guru Mata Pelajaran</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${escapeHtmlSafe(content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.')}</td></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Mata Pelajaran / Kelas</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${escapeHtmlSafe(subject)} / Kelas ${escapeHtmlSafe(gradeLevel)} (${escapeHtmlSafe(content.className)}) / Semester ${escapeHtmlSafe(semester)}</td></tr>
        <tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Alokasi Waktu</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">${content.meetingCount ?? 1} Pertemuan (${content.durationMinutes} menit)</td></tr>
      </tbody>
    </table>
    <h2>A. Capaian &amp; Tujuan Pembelajaran</h2>
    <p>${escapeHtmlSafe(content.cpText || '-')}</p>
    ${tpListHtml}
    <h2>B. Materi Pembelajaran Inti</h2>
    <p>${escapeHtmlSafe(content.learningMaterials || '-')}</p>
    <h2>C. Skenario Pembelajaran</h2>
    ${scenarioHtml}
    ${multiHtml}
    <h2>D. Asesmen &amp; Refleksi</h2>
    <p>${escapeHtmlSafe(content.assessmentPlan || '-')}</p>
    <p><strong>Refleksi Pendidik:</strong> ${escapeHtmlSafe(content.reflection || '-')}</p>
    <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
      <tbody>
        <tr>
          <td style="padding: 8px; border: 1px solid #FFFFFF; width: 50%;"><p>Mengetahui,<br />Kepala SMP Negeri 4 Kota Serang</p><p><br /><br /></p><p>______________________________</p></td>
          <td style="padding: 8px; border: 1px solid #FFFFFF; width: 50%; text-align: right;"><p>Kota Serang, ________________ 2026<br />Guru Mata Pelajaran</p><p><br /><br /></p><p><strong>${escapeHtmlSafe(content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.')}</strong></p></td>
        </tr>
      </tbody>
    </table>
  `.trim();

  if (includeLkm) {
    return `${rpmHtml}\n<hr data-page-break="1" style="border-top: 2px dashed #C79A3A; margin: 18px 0; page-break-after: always;" />\n${lkmSectionHtml}`;
  }
  return rpmHtml;
}

function getPaperDimensionsPx(paperSize: PaperSize, orientation: Orientation): { widthPx: number; minHeightPx: number; cmWidth: number } {
  const base =
    paperSize === 'F4'
      ? { w: 812, h: 1247, cm: 21 }
      : paperSize === 'Letter'
        ? { w: 816, h: 1056, cm: 21 }
        : { w: 794, h: 1123, cm: 21 };
  if (orientation === 'landscape') {
    return { widthPx: base.h, minHeightPx: base.w, cmWidth: paperSize === 'F4' ? 33 : 29 };
  }
  return { widthPx: base.w, minHeightPx: base.h, cmWidth: base.cm };
}

function getMarginPx(preset: MarginPreset): number {
  if (preset === 'narrow') return 42;
  if (preset === 'moderate') return 58;
  if (preset === 'wide') return 88;
  return 72;
}

export function WordProcessorEditor({
  rpmId,
  rpmTitle,
  subject,
  gradeLevel,
  semester,
  content,
  offlineMode,
  onChangeTitle,
  onChangeRichDoc,
  onToggleLetterhead,
  onSaveWordDocument,
  onNotice,
  onError,
}: {
  rpmId: string | null;
  rpmTitle: string;
  subject: string;
  gradeLevel: string;
  semester: string;
  content: RpmContentDto;
  offlineMode: boolean;
  onChangeTitle: (next: string) => void;
  onChangeRichDoc: (html: string, meta: RichMeta) => void;
  onToggleLetterhead: (val: boolean) => void;
  onSaveWordDocument: (html: string, meta: RichMeta) => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const paperDeskRef = useRef<HTMLDivElement>(null);
  const lastHtmlRef = useRef<string>('');
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);

  const meta: RichMeta = {
    paperSize: content.richDocumentMeta?.paperSize ?? 'A4',
    orientation: content.richDocumentMeta?.orientation ?? 'portrait',
    marginPreset: content.richDocumentMeta?.marginPreset ?? 'normal',
    headerText: content.richDocumentMeta?.headerText ?? '',
    footerText: content.richDocumentMeta?.footerText ?? '',
    showPageNumbers: content.richDocumentMeta?.showPageNumbers ?? true,
  };

  const initialHtml = useMemo(() => {
    if (content.richDocumentHtml && content.richDocumentHtml.trim()) {
      return stripUnsafeClientHtml(content.richDocumentHtml);
    }
    return buildWordHtmlFromStructuredRpm({ rpmTitle, subject, gradeLevel, semester, content });
  }, [rpmId]);

  const [htmlState, setHtmlState] = useState<string>(initialHtml);
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>('home');
  const [fontFamily, setFontFamily] = useState('Times New Roman');
  const [fontSizePt, setFontSizePt] = useState('12');
  const [blockTag, setBlockTag] = useState('p');
  const [lineSpacing, setLineSpacing] = useState('1.5');
  const [zoomPct, setZoomPct] = useState(100);
  const [autoFitWidth, setAutoFitWidth] = useState(true);
  const [showRuler, setShowRuler] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [hoverTableDims, setHoverTableDims] = useState<{ rows: number; cols: number }>({ rows: 3, cols: 4 });
  const [showFindBar, setShowFindBar] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [activeCellInfo, setActiveCellInfo] = useState<boolean>(false);
  const [selectedImgEl, setSelectedImgEl] = useState<HTMLImageElement | null>(null);
  const [showOutline, setShowOutline] = useState(false);
  const [openColorMenu, setOpenColorMenu] = useState<null | 'text' | 'highlight'>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [savingDoc, setSavingDoc] = useState(false);
  const [importingDocx, setImportingDocx] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  // Sync external RPM switches cleanly into editor canvas
  useEffect(() => {
    const next =
      content.richDocumentHtml && content.richDocumentHtml.trim()
        ? stripUnsafeClientHtml(content.richDocumentHtml)
        : buildWordHtmlFromStructuredRpm({ rpmTitle, subject, gradeLevel, semester, content });
    if (next !== lastHtmlRef.current) {
      lastHtmlRef.current = next;
      setHtmlState(next);
      setHasUnsavedChanges(false);
      if (editorRef.current) {
        editorRef.current.innerHTML = next;
      }
    }
  }, [rpmId, content.richDocumentHtml]);

  // Initial mount populate
  useEffect(() => {
    const safeInitial = stripUnsafeClientHtml(htmlState);
    if (editorRef.current && editorRef.current.innerHTML !== safeInitial) {
      editorRef.current.innerHTML = safeInitial;
      lastHtmlRef.current = safeInitial;
    }
  }, []);

  const syncFromDom = (nextMeta?: RichMeta) => {
    const html = stripUnsafeClientHtml(editorRef.current?.innerHTML ?? htmlState);
    lastHtmlRef.current = html;
    setHtmlState(html);
    setHasUnsavedChanges(true);
    onChangeRichDoc(html, nextMeta ?? meta);
  };

  const updateMeta = (patch: Partial<RichMeta>) => {
    const merged: RichMeta = { ...meta, ...patch };
    setHasUnsavedChanges(true);
    onChangeRichDoc(htmlState, merged);
  };

  const handleSaveCurrent = async () => {
    if (savingDoc) return;
    setSavingDoc(true);
    try {
      await onSaveWordDocument(stripUnsafeClientHtml(editorRef.current?.innerHTML ?? htmlState), meta);
      setHasUnsavedChanges(false);
    } finally {
      setSavingDoc(false);
    }
  };

  const shadeActiveCell = (hex: string) => {
    const cell = findActiveTableCell();
    if (!cell) return;
    cell.style.backgroundColor = hex;
    syncFromDom();
  };

  const toggleTableBorders = () => {
    const cell = findActiveTableCell();
    const table = cell?.closest('table');
    if (!table) return;
    const isBorderless = table.getAttribute('data-borderless') === '1';
    table.setAttribute('data-borderless', isBorderless ? '0' : '1');
    const borderVal = isBorderless ? '1px solid #C4B7A0' : '1px solid transparent';
    table.querySelectorAll('td, th').forEach((el) => {
      (el as HTMLElement).style.border = borderVal;
    });
    syncFromDom();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void handleSaveCurrent();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setShowFindBar(true);
      return;
    }
    if (e.key === 'Tab') {
      const cell = findActiveTableCell();
      if (!cell) return;
      const table = cell.closest('table');
      if (!table) return;
      e.preventDefault();
      const cells = Array.from(table.querySelectorAll('th, td')) as HTMLTableCellElement[];
      const idx = cells.indexOf(cell);
      if (idx < 0) return;

      let targetCell: HTMLTableCellElement | null = null;
      if (e.shiftKey) {
        targetCell = idx > 0 ? cells[idx - 1] : null;
      } else if (idx + 1 < cells.length) {
        targetCell = cells[idx + 1];
      } else {
        const lastRow = table.rows[table.rows.length - 1];
        if (lastRow) {
          const newRow = table.insertRow(table.rows.length);
          const colCount = lastRow.cells.length;
          for (let c = 0; c < colCount; c++) {
            const td = newRow.insertCell();
            td.setAttribute('style', 'padding: 6px 8px; border: 1px solid #C4B7A0;');
            td.innerHTML = '&nbsp;';
            if (c === 0) targetCell = td;
          }
          syncFromDom();
        }
      }

      if (targetCell) {
        const range = document.createRange();
        range.selectNodeContents(targetCell);
        range.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  };

  const outlineHeadings = useMemo(() => {
    const items: Array<{ level: number; text: string }> = [];
    const regex = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(htmlState)) !== null) {
      const clean = m[2].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      if (clean) items.push({ level: Number(m[1].slice(1)), text: clean });
    }
    return items;
  }, [htmlState]);

  const scrollToHeadingIndex = (idx: number) => {
    const nodes = editorRef.current?.querySelectorAll('h1, h2, h3');
    const target = nodes?.[idx] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const focusEditor = () => {
    editorRef.current?.focus();
  };

  const runCmd = (cmd: string, value?: string) => {
    focusEditor();
    document.execCommand(cmd, false, value);
    syncFromDom();
  };

  const applyFontSize = (pt: string) => {
    setFontSizePt(pt);
    focusEditor();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const span = document.createElement('span');
      span.style.fontSize = `${pt}pt`;
      try {
        span.appendChild(sel.getRangeAt(0).extractContents());
        sel.getRangeAt(0).insertNode(span);
      } catch {
        document.execCommand('fontSize', false, '3');
      }
    } else {
      document.execCommand('fontSize', false, '3');
    }
    syncFromDom();
  };

  const applyTransformCase = (mode: 'upper' | 'lower' | 'title') => {
    focusEditor();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const raw = sel.toString();
    const transformed =
      mode === 'upper'
        ? raw.toUpperCase()
        : mode === 'lower'
          ? raw.toLowerCase()
          : raw.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    document.execCommand('insertText', false, transformed);
    syncFromDom();
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    focusEditor();
    document.execCommand('insertHTML', false, htmlSnippet);
    syncFromDom();
  };

  const insertTableGrid = (rows: number, cols: number) => {
    const headerCols = Array.from(
      { length: cols },
      (_v, cIdx) =>
        `<th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0; text-align: left;">Kolom ${cIdx + 1}</th>`
    ).join('');
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, () => {
      const cells = Array.from(
        { length: cols },
        () => '<td style="padding: 6px 8px; border: 1px solid #C4B7A0;">&nbsp;</td>'
      ).join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    insertHtmlAtCursor(
      `<table style="width: 100%; border-collapse: collapse; margin: 10px 0;"><tbody><tr>${headerCols}</tr>${bodyRows}</tbody></table><p><br /></p>`
    );
    setShowTablePicker(false);
  };

  const findActiveTableCell = (): HTMLTableCellElement | null => {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editorRef.current) {
      if (node.nodeName === 'TD' || node.nodeName === 'TH') {
        return node as HTMLTableCellElement;
      }
      node = node.parentNode;
    }
    return null;
  };

  const refreshSelectionContext = () => {
    setActiveCellInfo(Boolean(findActiveTableCell()));
  };

  const mutateActiveTable = (
    action: 'add_row_below' | 'add_row_above' | 'add_col_right' | 'del_row' | 'del_col' | 'del_table'
  ) => {
    const cell = findActiveTableCell();
    if (!cell) return;
    const row = cell.parentElement as HTMLTableRowElement | null;
    const table = row?.closest('table') ?? null;
    if (!row || !table) return;

    const colIdx = cell.cellIndex;
    const rowIdx = row.rowIndex;

    if (action === 'del_table') {
      table.remove();
      setActiveCellInfo(false);
      syncFromDom();
      return;
    }
    if (action === 'del_row') {
      if (table.rows.length <= 1) table.remove();
      else table.deleteRow(rowIdx);
      syncFromDom();
      return;
    }
    if (action === 'add_row_below' || action === 'add_row_above') {
      const newRow = table.insertRow(action === 'add_row_below' ? rowIdx + 1 : rowIdx);
      const count = row.cells.length;
      for (let i = 0; i < count; i++) {
        const td = newRow.insertCell();
        td.setAttribute('style', 'padding: 6px 8px; border: 1px solid #C4B7A0;');
        td.innerHTML = '&nbsp;';
      }
      syncFromDom();
      return;
    }
    if (action === 'add_col_right') {
      for (let r = 0; r < table.rows.length; r++) {
        const targetRow = table.rows[r];
        const refCell = targetRow.cells[colIdx];
        const newCell = document.createElement(r === 0 && refCell?.nodeName === 'TH' ? 'th' : 'td');
        newCell.setAttribute(
          'style',
          r === 0 && refCell?.nodeName === 'TH'
            ? 'background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0; text-align: left;'
            : 'padding: 6px 8px; border: 1px solid #C4B7A0;'
        );
        newCell.innerHTML = r === 0 ? 'Judul Baru' : '&nbsp;';
        if (colIdx + 1 < targetRow.cells.length) targetRow.insertBefore(newCell, targetRow.cells[colIdx + 1]);
        else targetRow.appendChild(newCell);
      }
      syncFromDom();
      return;
    }
    if (action === 'del_col') {
      for (let r = 0; r < table.rows.length; r++) {
        if (table.rows[r].cells.length <= 1) {
          table.remove();
          setActiveCellInfo(false);
          syncFromDom();
          return;
        }
        if (colIdx < table.rows[r].cells.length) table.rows[r].deleteCell(colIdx);
      }
      syncFromDom();
    }
  };

  const handleUploadSafeImage = async (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (file.type === 'image/svg+xml' || lower.endsWith('.svg')) {
      onError('File SVG ditolak. Gunakan gambar PNG atau JPEG.');
      return;
    }
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      onError('Pilih gambar berformat PNG atau JPEG.');
      return;
    }
    if (offlineMode) {
      onNotice('Pengunggahan gambar kustom aktif saat tersambung ke server. Sisipkan logo sekolah tersedia di mode offline.');
      return;
    }
    setUploadingImg(true);
    try {
      const init = await initUploadApi({
        filename: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        category: 'image',
      });
      await uploadFileToPresignedUrl(init.putUrl, file, file.type, init.fileId);
      const completed = await completeUploadApi({ fileId: init.fileId, objectKey: init.objectKey });
      const signed = await getRpmAssetUrlApi(completed.file.id);
      let imgUrl = signed.url;
      try {
        const parsedUrl = new URL(signed.url, window.location.origin);
        if (parsedUrl.pathname.startsWith('/api/v1/local-storage/')) {
          imgUrl = parsedUrl.pathname + parsedUrl.search;
        }
      } catch {
        // Keep full https://files.uussrir.my.id URL
      }
      insertHtmlAtCursor(
        `<p style="text-align: center;"><img src="${imgUrl}" alt="${escapeHtmlSafe(file.name)}" style="max-width: 75%; border: 1px solid #E2D9C8; padding: 2px;" /></p>`
      );
      onNotice(`Gambar "${file.name}" disisipkan ke dokumen.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyisipkan gambar.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleImportDocx = async (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.docx')) {
      onError('Pilih dokumen Microsoft Word modern berformat .docx.');
      return;
    }
    if (offlineMode) {
      onError('Impor isi file .docx memerlukan koneksi ke server lokal.');
      return;
    }
    setImportingDocx(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i++) {
        bin += String.fromCharCode(buf[i]);
      }
      const res = await importDocxToWordHtmlApi({
        filename: file.name,
        contentBase64: btoa(bin),
      });
      const safeHtml = stripUnsafeClientHtml(res.html);
      lastHtmlRef.current = safeHtml;
      setHtmlState(safeHtml);
      if (editorRef.current) editorRef.current.innerHTML = safeHtml;
      if (!rpmTitle.trim() || rpmTitle.startsWith('RPM Baru')) {
        onChangeTitle(res.titleSuggestion);
      }
      onChangeRichDoc(safeHtml, meta);
      onNotice(`File Word "${file.name}" (${res.wordCount} kata) berhasil dimuat ke pengolah kata.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal membaca file Word (.docx).');
    } finally {
      setImportingDocx(false);
    }
  };

  const handleReplaceAll = () => {
    if (!findText.trim() || !editorRef.current) return;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    editorRef.current.innerHTML = stripUnsafeClientHtml(
      editorRef.current.innerHTML.replace(regex, escapeHtmlSafe(replaceText))
    );
    syncFromDom();
    onNotice(`Penggantian teks "${findText}" selesai.`);
  };

  const loadTemplateSource = (mode: 'rpm' | 'lkm' | 'combined') => {
    const nextHtml = buildWordHtmlFromStructuredRpm({
      rpmTitle,
      subject,
      gradeLevel,
      semester,
      content,
      includeLkm: mode === 'combined',
      lkmOnly: mode === 'lkm',
    });
    lastHtmlRef.current = nextHtml;
    setHtmlState(nextHtml);
    if (editorRef.current) editorRef.current.innerHTML = nextHtml;
    onChangeRichDoc(nextHtml, meta);
    onNotice(
      mode === 'lkm'
        ? 'Isi LKM berhasil dimuat ke pengolah kata.'
        : mode === 'combined'
          ? 'Gabungan RPM + LKM berhasil dimuat ke pengolah kata.'
          : 'Isi formulir RPM berhasil dimuat ke pengolah kata.'
    );
  };

  const buildLocalPrintableHtml = (): string => {
    const cleanBody = stripUnsafeClientHtml(editorRef.current?.innerHTML ?? htmlState);
    const letterhead = content.includeLetterhead
      ? `<div style="border-bottom: 3px solid #0D3B66; padding-bottom: 8px; margin-bottom: 14px; text-align: center;"><p style="margin: 0; font-size: 11px;"><strong>PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN</strong></p><h2 style="margin: 2px 0; color: #0D3B66;">SMP NEGERI 4 KOTA SERANG</h2><p style="margin: 0; font-size: 11px;">Penyusun: ${escapeHtmlSafe(content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.')}</p></div>`
      : '';
    const pageRule = `@page { size: ${meta.paperSize === 'F4' ? '215mm 330mm' : meta.paperSize === 'Letter' ? 'letter' : 'A4'} ${meta.orientation ?? 'portrait'}; margin: 20mm; }`;
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtmlSafe(rpmTitle || 'Dokumen')}</title><style>${pageRule} body { font-family: 'Times New Roman', serif; color: #1A2433; line-height: 1.5; } table { width: 100%; border-collapse: collapse; margin: 10px 0; } th, td { border: 1px solid #C4B7A0; padding: 6px 8px; text-align: left; } th { background: #0D3B66; color: #FFFFFF; }</style></head><body>${letterhead}${cleanBody}</body></html>`;
  };

  const handlePrintLocal = () => {
    const htmlDoc = buildLocalPrintableHtml();
    const popup = window.open('', '_blank', 'noopener,noreferrer,width=900,height=720');
    if (!popup) {
      onError('Popup diblokir browser. Izinkan popup untuk mencetak dokumen.');
      return;
    }
    popup.document.open();
    popup.document.write(htmlDoc);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 180);
  };

  const handleDownloadLocalHtml = () => {
    const htmlDoc = buildLocalPrintableHtml();
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (rpmTitle || 'dokumen-word').toLowerCase().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '');
    a.href = url;
    a.download = `${safeName || 'dokumen-word'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotice('Dokumen HTML siap cetak berhasil diunduh.');
  };

  const plainStats = useMemo(() => {
    const tmp = htmlState
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const words = tmp ? tmp.split(/\s+/).length : 0;
    const chars = tmp.length;
    const pageBreaks = (htmlState.match(/data-page-break="1"/g) ?? []).length;
    const pages = Math.max(1, Math.max(pageBreaks + 1, Math.ceil(words / 420)));
    return { words, chars, pages };
  }, [htmlState]);

  const dims = getPaperDimensionsPx(meta.paperSize ?? 'A4', meta.orientation ?? 'portrait');
  const marginPx = getMarginPx(meta.marginPreset ?? 'normal');

  useEffect(() => {
    if (!autoFitWidth) return;
    const desk = paperDeskRef.current;
    if (!desk) return;
    const recalc = () => {
      const avail = desk.clientWidth;
      if (avail <= 0) return;
      const pct = Math.min(100, Math.max(55, Math.floor(((avail - 36) / dims.widthPx) * 100)));
      setZoomPct(pct);
    };
    recalc();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(recalc);
      ro.observe(desk);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', recalc);
    return () => window.removeEventListener('resize', recalc);
  }, [autoFitWidth, dims.widthPx, showOutline, fullscreen]);

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#ECE8E0] p-3'
          : 'space-y-3'
      }
    >
      {/* Top Quick Title & Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C4B7A0] bg-[#0D3B66] px-3 py-1.5 text-white">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-[#F6E8D2]" />
          <div className="relative flex min-w-0 flex-1 basis-[180px] items-center">
            <input
              id="word-doc-title"
              name="wordDocTitle"
              type="text"
              aria-label="Judul dokumen pengolah kata"
              title="Klik untuk mengubah judul dokumen"
              placeholder="Ketik judul dokumen..."
              value={rpmTitle}
              onChange={(e) => {
                setHasUnsavedChanges(true);
                onChangeTitle(e.target.value);
              }}
              className="w-full min-w-0 rounded-md border border-white/25 bg-white/10 py-1 pr-7 pl-2.5 text-xs font-semibold text-white hover:border-white/55 hover:bg-white/15 focus:bg-white focus:text-[#0D3B66] focus:outline-none"
            />
            <Pencil className="pointer-events-none absolute right-2 h-3 w-3 text-[#F6E8D2]/80" />
          </div>
          <span
            className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${
              hasUnsavedChanges ? 'bg-[#FEF6E2] text-[#7A5A12]' : 'bg-[#EAF4EE] text-[#2B593F]'
            }`}
          >
            {hasUnsavedChanges ? 'Belum disimpan' : 'Tersimpan'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={savingDoc}
            onClick={() => void handleSaveCurrent()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C79A3A] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-55"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingDoc ? 'Menyimpan...' : 'Simpan (Ctrl+S)'}</span>
          </button>

          {rpmId && !offlineMode ? (
            <>
              <a
                href={getRpmExportUrl(rpmId, 'docx', content.includeLetterhead, 'rpm', 'word')}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#0D3B66]"
              >
                <Download className="h-3 w-3" />
                <span>.docx</span>
              </a>
              <a
                href={getRpmExportUrl(rpmId, 'pdf', content.includeLetterhead, 'rpm', 'word')}
                className="inline-flex items-center gap-1 rounded-lg border border-white/35 bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <Download className="h-3 w-3" />
                <span>PDF</span>
              </a>
              <a
                href={getRpmExportUrl(rpmId, 'html', content.includeLetterhead, 'rpm', 'word')}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/35 bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <Printer className="h-3 w-3" />
                <span>Cetak</span>
              </a>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleDownloadLocalHtml}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
              >
                <Download className="h-3 w-3" />
                <span>Unduh HTML</span>
              </button>
              <button
                type="button"
                onClick={handlePrintLocal}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/35 bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <Printer className="h-3 w-3" />
                <span>Cetak</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4-Tab Microsoft Word Style Ribbon */}
      <div className="rounded-xl border border-[#C4B7A0] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] bg-[#FAF8F5] px-3 pt-1.5">
          <div className="flex flex-wrap gap-1 text-xs">
            {(
              [
                { id: 'home', label: 'Beranda' },
                { id: 'insert', label: 'Sisipkan' },
                { id: 'layout', label: 'Tata Letak' },
                { id: 'view', label: 'Tampilan & Ekspor' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setRibbonTab(t.id);
                  setOpenColorMenu(null);
                }}
                className={`cursor-pointer rounded-t-md border border-b-0 px-3 py-1 font-semibold ${
                  ribbonTab === t.id
                    ? 'border-[#C4B7A0] bg-white text-[#0D3B66]'
                    : 'border-transparent text-[#4B586B] hover:text-[#0D3B66]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="mb-1 flex items-center gap-1.5 text-[11px]">
            {activeCellInfo && (
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2 py-0.5 font-bold text-[#7A5A12]">
                Alat Tabel Aktif
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowFindBar((v) => !v)}
              title="Cari dan ganti teks di dokumen"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                showFindBar ? 'border-[#0D3B66] bg-[#0D3B66] text-white' : 'border-[#E2D9C8] bg-white text-[#0D3B66]'
              }`}
            >
              <Search className="h-3 w-3" />
              <span>Cari &amp; Ganti</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              title="Tampilkan atau sembunyikan Panel Navigasi (Daftar Isi)"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                showOutline ? 'border-[#0D3B66] bg-[#0D3B66] text-white' : 'border-[#E2D9C8] bg-white text-[#0D3B66]'
              }`}
            >
              <List className="h-3 w-3" />
              <span>Panel Navigasi</span>
            </button>
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              title={fullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E2D9C8] bg-white px-2 py-0.5 font-semibold text-[#0D3B66]"
            >
              {fullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              <span>{fullscreen ? 'Tutup Penuh' : 'Layar Penuh'}</span>
            </button>
          </div>
        </div>

        {/* Ribbon Content */}
        <div className="p-2 text-xs">
          {ribbonTab === 'home' && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => runCmd('undo')}
                  title="Batalkan (Undo)"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('redo')}
                  title="Ulangi (Redo)"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>

                <select
                  id="word-font-family"
                  name="fontFamily"
                  aria-label="Jenis Huruf"
                  value={fontFamily}
                  onChange={(e) => {
                    setFontFamily(e.target.value);
                    runCmd('fontName', e.target.value);
                  }}
                  className="max-w-[126px] truncate rounded-md border border-[#C4B7A0] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                <select
                  id="word-font-size"
                  name="fontSize"
                  aria-label="Ukuran Huruf"
                  value={fontSizePt}
                  onChange={(e) => applyFontSize(e.target.value)}
                  className="font-mono-code w-[62px] rounded-md border border-[#C4B7A0] bg-[#FAF8F5] px-1.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  {FONT_SIZES_PT.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} pt
                    </option>
                  ))}
                </select>

                <select
                  id="word-block-tag"
                  name="blockTag"
                  aria-label="Gaya Paragraf"
                  value={blockTag}
                  onChange={(e) => {
                    setBlockTag(e.target.value);
                    runCmd('formatBlock', e.target.value);
                  }}
                  className="max-w-[116px] truncate rounded-md border border-[#C4B7A0] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  <option value="p">Teks Normal</option>
                  <option value="h1">Judul Utama (H1)</option>
                  <option value="h2">Judul Bagian (H2)</option>
                  <option value="h3">Sub-bagian (H3)</option>
                  <option value="blockquote">Kutipan</option>
                </select>

                <div className="mx-0.5 h-4 w-px bg-[#E2D9C8]" />

                <button
                  type="button"
                  onClick={() => runCmd('bold')}
                  aria-label="Tebal"
                  title="Tebal (Ctrl+B)"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 font-bold text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('italic')}
                  aria-label="Miring"
                  title="Miring (Ctrl+I)"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('underline')}
                  aria-label="Garis Bawah"
                  title="Garis Bawah (Ctrl+U)"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Underline className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('strikeThrough')}
                  aria-label="Coret"
                  title="Coret"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Strikethrough className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('subscript')}
                  aria-label="Subskrip"
                  title="Subskrip"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Subscript className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('superscript')}
                  aria-label="Superskrip"
                  title="Superskrip"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Superscript className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1 border-t border-[#F2EDE4] pt-1.5">
                <button
                  type="button"
                  onClick={() => runCmd('justifyLeft')}
                  aria-label="Rata Kiri"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('justifyCenter')}
                  aria-label="Rata Tengah"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('justifyRight')}
                  aria-label="Rata Kanan"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('justifyFull')}
                  aria-label="Rata Kanan Kiri"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <AlignJustify className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => runCmd('insertUnorderedList')}
                  aria-label="Daftar Poin"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('insertOrderedList')}
                  aria-label="Daftar Nomor"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('indent')}
                  aria-label="Tambah Indentasi"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Indent className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('outdent')}
                  aria-label="Kurangi Indentasi"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Outdent className="h-3.5 w-3.5" />
                </button>

                <select
                  id="word-line-spacing"
                  name="lineSpacing"
                  aria-label="Spasi Baris"
                  value={lineSpacing}
                  onChange={(e) => setLineSpacing(e.target.value)}
                  className="rounded-md border border-[#C4B7A0] bg-[#FAF8F5] px-1.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  <option value="1.15">Spasi 1.15</option>
                  <option value="1.5">Spasi 1.5</option>
                  <option value="2">Spasi 2.0</option>
                </select>

                {/* Compact Popover Text & Highlight Color Menus */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenColorMenu((m) => (m === 'text' ? null : 'text'))}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E2D9C8] px-2 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                  >
                    <Palette className="h-3 w-3" />
                    <span>Warna Teks</span>
                  </button>
                  {openColorMenu === 'text' && (
                    <div className="absolute left-0 top-full z-20 mt-1 flex items-center gap-1.5 rounded-lg border border-[#C4B7A0] bg-white p-2 shadow-md">
                      {TEXT_COLOR_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => {
                            runCmd('foreColor', sw.hex);
                            setOpenColorMenu(null);
                          }}
                          title={sw.label}
                          aria-label={`Warna teks ${sw.label}`}
                          className="h-5 w-5 cursor-pointer rounded-full border border-[#C4B7A0]"
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenColorMenu((m) => (m === 'highlight' ? null : 'highlight'))}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E2D9C8] px-2 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                  >
                    <span>Sorot</span>
                  </button>
                  {openColorMenu === 'highlight' && (
                    <div className="absolute left-0 top-full z-20 mt-1 flex items-center gap-1.5 rounded-lg border border-[#C4B7A0] bg-white p-2 shadow-md">
                      {HIGHLIGHT_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => {
                            runCmd('hiliteColor', sw.hex);
                            setOpenColorMenu(null);
                          }}
                          title={sw.label}
                          aria-label={`Warna sorot ${sw.label}`}
                          className="h-5 w-5 cursor-pointer rounded border border-[#C4B7A0]"
                          style={{ backgroundColor: sw.hex === 'transparent' ? '#FFFFFF' : sw.hex }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => applyTransformCase('upper')}
                  className="cursor-pointer rounded-md border border-[#E2D9C8] px-1.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  AA
                </button>
                <button
                  type="button"
                  onClick={() => applyTransformCase('title')}
                  className="cursor-pointer rounded-md border border-[#E2D9C8] px-1.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  Aa
                </button>
                <button
                  type="button"
                  onClick={() => runCmd('removeFormat')}
                  title="Bersihkan Format"
                  className="cursor-pointer rounded-md border border-[#E2D9C8] p-1 text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {ribbonTab === 'insert' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowTablePicker((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    <span>Sisipkan Tabel</span>
                  </button>
                  {showTablePicker && (
                    <div className="absolute left-0 top-9 z-30 w-52 rounded-xl border border-[#C4B7A0] bg-white p-3 shadow-lg">
                      <div className="mb-1.5 text-[11px] font-bold text-[#0D3B66]">
                        Ukuran Tabel: {hoverTableDims.rows} Baris x {hoverTableDims.cols} Kolom
                      </div>
                      <div className="grid grid-cols-8 gap-1">
                        {Array.from({ length: 6 }, (_r, rIdx) =>
                          Array.from({ length: 8 }, (_c, cIdx) => {
                            const active = rIdx < hoverTableDims.rows && cIdx < hoverTableDims.cols;
                            return (
                              <button
                                key={`${rIdx}-${cIdx}`}
                                type="button"
                                onMouseEnter={() => setHoverTableDims({ rows: rIdx + 1, cols: cIdx + 1 })}
                                onClick={() => insertTableGrid(rIdx + 1, cIdx + 1)}
                                aria-label={`Tabel ${rIdx + 1} kali ${cIdx + 1}`}
                                className={`h-4 w-4 cursor-pointer rounded-xs border ${
                                  active
                                    ? 'border-[#0D3B66] bg-[#0D3B66]'
                                    : 'border-[#E2D9C8] bg-[#FAF8F5]'
                                }`}
                              />
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{uploadingImg ? 'Mengunggah...' : 'Gambar (PNG/JPEG)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<p style="text-align: center;"><img src="/assets/uussrir-logo-blender.svg" alt="Logo SMPN 4 Kota Serang" style="max-width: 25%;" /></p>'
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1.5 font-semibold text-[#0D3B66]"
                >
                  <span>+ Logo SMPN 4</span>
                </button>
                <input
                  id="word-insert-image"
                  name="insertImage"
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => void handleUploadSafeImage(e.target.files?.[0] ?? null)}
                />

                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<hr data-page-break="1" style="border-top: 2px dashed #C79A3A; margin: 16px 0; page-break-after: always;" /><p><br /></p>'
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C4B7A0] bg-[#FEF6E2] px-3 py-1.5 font-semibold text-[#7A5A12]"
                >
                  <SplitSquareVertical className="h-3.5 w-3.5" />
                  <span>Halaman Baru (Page Break)</span>
                </button>

                <button
                  type="button"
                  onClick={() => insertHtmlAtCursor('<hr style="border-top: 1px solid #C4B7A0; margin: 10px 0;" />')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] px-2.5 py-1.5 font-semibold text-[#0D3B66]"
                >
                  <Minus className="h-3.5 w-3.5" />
                  <span>Garis</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
                    const savedRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
                    const url = await openPromptDialog({
                      title: 'Sisipkan Tautan Aman',
                      message: 'Masukkan alamat web yang diawali https:// untuk disisipkan ke dokumen.',
                      inputLabel: 'Alamat Tautan (https://)',
                      inputHint: 'https://contoh.sch.id',
                      confirmLabel: 'Sisipkan Tautan',
                      cancelLabel: 'Batal',
                      allowEmpty: false,
                      inputType: 'url',
                    });
                    if (!url) return;
                    const cleanUrl = url.trim();
                    if (!cleanUrl.startsWith('https://')) {
                      onError('Tautan harus diawali https://');
                      showToast({ tone: 'warning', message: 'Tautan harus diawali https://' });
                      return;
                    }
                    if (savedRange && typeof window !== 'undefined') {
                      const nextSel = window.getSelection();
                      nextSel?.removeAllRanges();
                      nextSel?.addRange(savedRange);
                    }
                    runCmd('createLink', cleanUrl);
                    showToast({ tone: 'success', message: 'Tautan aman disisipkan ke dokumen.' });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] px-2.5 py-1.5 font-semibold text-[#0D3B66]"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Tautan</span>
                </button>
              </div>

              {/* Teacher Quick Blocks & Symbols */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#F2EDE4] pt-2">
                <span className="text-[11px] font-bold text-[#4B586B]">Blok Siap Pakai Guru:</span>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<div style="border-bottom: 3px solid #0D3B66; padding-bottom: 8px; margin-bottom: 14px; text-align: center;"><p style="margin: 0;"><strong>PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN</strong></p><h1 style="margin: 2px 0;">SMP NEGERI 4 KOTA SERANG</h1><p style="margin: 0;">Penyusun: Uus Sri Rahayuningsih, S.Pd.</p></div>'
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Kop Surat Sekolah
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      `<table style="width: 100%; border-collapse: collapse; margin: 10px 0;"><tbody><tr><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Aspek Penilaian</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Perlu Bimbingan (1)</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Cukup (2)</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Baik (3)</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Sangat Baik (4)</th></tr><tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Pemahaman Konsep &amp; Kosakata</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Masih dibantu penuh</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Menguasai sebagian</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Tepat dan jelas</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Sangat tepat dan mandiri</td></tr></tbody></table>`
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Rubrik 4 Skala
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<table style="width: 100%; border-collapse: collapse; margin-top: 16px;"><tbody><tr><td style="padding: 8px; border: 1px solid #FFFFFF; width: 50%;"><p>Mengetahui,<br />Kepala SMP Negeri 4 Kota Serang</p><p><br /><br /></p><p>______________________________</p></td><td style="padding: 8px; border: 1px solid #FFFFFF; width: 50%; text-align: right;"><p>Kota Serang, ________________ 2026<br />Guru Bahasa Inggris</p><p><br /><br /></p><p><strong>Uus Sri Rahayuningsih, S.Pd.</strong></p></td></tr></tbody></table>'
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Kolom Tanda Tangan
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<h2>Pemberitahuan kepada Orang Tua / Wali Murid</h2><p>Nomor: ____ /SMPN4-SRG/2026<br />Hal: Pemberitahuan Kegiatan Belajar Bahasa Inggris</p><p>Yth. Bapak/Ibu Orang Tua/Wali Murid Kelas 8<br />di Tempat</p><p>Dengan hormat, bersama ini kami sampaikan jadwal penilaian dan tugas proyek Bahasa Inggris siswa SMP Negeri 4 Kota Serang...</p>'
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Surat Wali Murid
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<h2>Soal Ulangan Harian Bahasa Inggris</h2><p>Nama: ______________________ | Kelas: ______ | Tanggal: ____________</p><h3>Bagian A: Pilihan Ganda</h3><ol><li>What is the communicative purpose of a descriptive text?<br />a. To entertain readers &nbsp; b. To describe a specific person/place &nbsp; c. To retell past events &nbsp; d. To explain how to make something</li></ol><h3>Bagian B: Esai Singkat</h3><ol><li>Write 4 descriptive sentences about SMP Negeri 4 Kota Serang using simple present tense!</li></ol>'
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Soal Ulangan (PG &amp; Esai)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<table style="width: 100%; border-collapse: collapse; margin: 10px 0;"><tbody><tr><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">No</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Nama Murid</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Kehadiran</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Nilai</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Catatan Guru</th></tr><tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">1</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">&nbsp;</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Hadir</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">&nbsp;</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">&nbsp;</td></tr></tbody></table>'
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Daftar Hadir &amp; Nilai
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertHtmlAtCursor(
                      '<blockquote><strong>Catatan Penting Guru:</strong> Tuliskan ringkasan atau instruksi khusus untuk kelas di kotak ini.</blockquote>'
                    )
                  }
                  className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                >
                  + Catatan Penting
                </button>

                <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-[#E2D9C8] px-1.5 py-0.5">
                  {MATH_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => runCmd('insertText', sym)}
                      className="cursor-pointer rounded px-1.5 py-0.5 font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              {activeCellInfo && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-1.5">
                  <span className="font-bold text-[#7A5A12]">Alat Tabel:</span>
                  <button
                    type="button"
                    onClick={() => mutateActiveTable('add_row_above')}
                    className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                  >
                    + Baris Atas
                  </button>
                  <button
                    type="button"
                    onClick={() => mutateActiveTable('add_row_below')}
                    className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                  >
                    + Baris Bawah
                  </button>
                  <button
                    type="button"
                    onClick={() => mutateActiveTable('add_col_right')}
                    className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                  >
                    <Columns className="mr-1 inline h-3 w-3" />+ Kolom Kanan
                  </button>
                  <button
                    type="button"
                    onClick={() => mutateActiveTable('del_row')}
                    className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#A61D2F]"
                  >
                    Hapus Baris
                  </button>
                  <button
                    type="button"
                    onClick={() => mutateActiveTable('del_col')}
                    className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#A61D2F]"
                  >
                    Hapus Kolom
                  </button>
                  <button
                    type="button"
                    onClick={toggleTableBorders}
                    className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                  >
                    Garis / Tanpa Garis
                  </button>
                  <div className="flex items-center gap-1 rounded bg-white px-2 py-0.5">
                    <span className="text-[10px] font-bold text-[#4B586B]">Warna Sel:</span>
                    {(['#FFFFFF', '#FAF8F5', '#FEF6E2', '#EBF3FA', '#EAF4EE'] as const).map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => shadeActiveCell(hex)}
                        aria-label={`Warna sel ${hex}`}
                        className="h-3.5 w-3.5 cursor-pointer rounded-xs border border-[#C4B7A0]"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => mutateActiveTable('del_table')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#FDECEE] px-2 py-0.5 text-[11px] font-semibold text-[#A61D2F]"
                  >
                    <Trash2 className="h-3 w-3" /> Hapus Tabel
                  </button>
                </div>
              )}

              {selectedImgEl && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#0D3B66]/25 bg-[#EBF3FA] px-3 py-1.5">
                  <span className="font-bold text-[#0D3B66]">Ukuran Gambar Dipilih:</span>
                  {(['25%', '50%', '75%', '100%'] as const).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        selectedImgEl.style.maxWidth = pct;
                        selectedImgEl.style.width = pct;
                        syncFromDom();
                      }}
                      className="cursor-pointer rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                    >
                      {pct}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelectedImgEl(null)}
                    className="ml-auto cursor-pointer text-[11px] font-semibold text-[#0D3B66] underline"
                  >
                    Selesai
                  </button>
                </div>
              )}
            </div>
          )}

          {ribbonTab === 'layout' && (
            <div className="grid gap-3 @xl:grid-cols-4">
              <div>
                <label htmlFor="word-paper-size" className="block text-[11px] font-bold text-[#0D3B66]">Ukuran Kertas</label>
                <select
                  id="word-paper-size"
                  name="paperSize"
                  value={meta.paperSize ?? 'A4'}
                  onChange={(e) => updateMeta({ paperSize: e.target.value as PaperSize })}
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66]"
                >
                  <option value="A4">A4 (210 x 297 mm)</option>
                  <option value="F4">F4 / Folio (215 x 330 mm)</option>
                  <option value="Letter">Letter (216 x 279 mm)</option>
                </select>
              </div>
              <div>
                <label htmlFor="word-orientation" className="block text-[11px] font-bold text-[#0D3B66]">Orientasi Halaman</label>
                <select
                  id="word-orientation"
                  name="orientation"
                  value={meta.orientation ?? 'portrait'}
                  onChange={(e) => updateMeta({ orientation: e.target.value as Orientation })}
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66]"
                >
                  <option value="portrait">Potret (Tegak)</option>
                  <option value="landscape">Lanskap (Mendatar)</option>
                </select>
              </div>
              <div>
                <label htmlFor="word-margin-preset" className="block text-[11px] font-bold text-[#0D3B66]">Batas Tepi (Margin)</label>
                <select
                  id="word-margin-preset"
                  name="marginPreset"
                  value={meta.marginPreset ?? 'normal'}
                  onChange={(e) => updateMeta({ marginPreset: e.target.value as MarginPreset })}
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66]"
                >
                  <option value="normal">Normal (2,5 cm)</option>
                  <option value="narrow">Sempit (1,3 cm)</option>
                  <option value="moderate">Sedang (1,9 cm)</option>
                  <option value="wide">Lebar (3,2 cm)</option>
                </select>
              </div>
              <div className="flex flex-col justify-end gap-1.5">
                <label htmlFor="word-include-letterhead" className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0D3B66]">
                  <input
                    id="word-include-letterhead"
                    name="includeLetterhead"
                    type="checkbox"
                    checked={content.includeLetterhead}
                    onChange={(e) => onToggleLetterhead(e.target.checked)}
                  />
                  <span>Kop Sekolah saat Unduh</span>
                </label>
                <label htmlFor="word-show-page-numbers" className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0D3B66]">
                  <input
                    id="word-show-page-numbers"
                    name="showPageNumbers"
                    type="checkbox"
                    checked={meta.showPageNumbers ?? true}
                    onChange={(e) => updateMeta({ showPageNumbers: e.target.checked })}
                  />
                  <span>Nomor Halaman di PDF</span>
                </label>
              </div>
              <div className="@xl:col-span-2">
                <label htmlFor="word-header-text" className="block text-[11px] font-bold text-[#0D3B66]">Catatan Kepala Halaman (Header)</label>
                <input
                  id="word-header-text"
                  name="headerText"
                  type="text"
                  value={meta.headerText ?? ''}
                  onChange={(e) => updateMeta({ headerText: e.target.value })}
                  placeholder="Mis. Perangkat Ajar Bahasa Inggris SMPN 4 Kota Serang"
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="@xl:col-span-2">
                <label htmlFor="word-footer-text" className="block text-[11px] font-bold text-[#0D3B66]">Catatan Kaki Halaman (Footer)</label>
                <input
                  id="word-footer-text"
                  name="footerText"
                  type="text"
                  value={meta.footerText ?? ''}
                  onChange={(e) => updateMeta({ footerText: e.target.value })}
                  placeholder="Mis. Tahun Pelajaran 2026/2027 - Uus Sri Rahayuningsih, S.Pd."
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          )}

          {ribbonTab === 'view' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => loadTemplateSource('rpm')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Muat dari Formulir RPM</span>
              </button>
              <button
                type="button"
                onClick={() => loadTemplateSource('lkm')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
              >
                <Layout className="h-3.5 w-3.5" />
                <span>Muat dari LKM</span>
              </button>
              <button
                type="button"
                onClick={() => loadTemplateSource('combined')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#0D3B66] bg-[#EBF3FA] px-3 py-1.5 font-semibold text-[#0D3B66]"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Muat Gabungan RPM + LKM</span>
              </button>

              <button
                type="button"
                disabled={importingDocx}
                onClick={() => docxInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C79A3A] bg-[#FEF6E2] px-3 py-1.5 font-bold text-[#7A5A12]"
              >
                <FileUp className="h-3.5 w-3.5" />
                <span>{importingDocx ? 'Membaca .docx...' : 'Impor File Word (.docx)'}</span>
              </button>
              <input
                id="word-import-docx"
                name="importDocx"
                ref={docxInputRef}
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => void handleImportDocx(e.target.files?.[0] ?? null)}
              />

              <button
                type="button"
                onClick={() => setShowRuler((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold ${
                  showRuler ? 'border-[#0D3B66] bg-[#0D3B66] text-white' : 'border-[#E2D9C8] text-[#0D3B66]'
                }`}
              >
                <Ruler className="h-3.5 w-3.5" />
                <span>Penggaris CM</span>
              </button>
            </div>
          )}

          {showFindBar && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2">
              <input
                id="word-find-text"
                name="findText"
                type="text"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder="Cari kata atau frasa..."
                className="min-w-0 flex-1 basis-[150px] rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1 text-xs"
              />
              <input
                id="word-replace-text"
                name="replaceText"
                type="text"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="Ganti menjadi..."
                className="min-w-0 flex-1 basis-[150px] rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleReplaceAll}
                className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1 text-xs font-semibold text-white"
              >
                Ganti Semua
              </button>
              <button
                type="button"
                onClick={() => setShowFindBar(false)}
                className="cursor-pointer text-xs font-semibold text-[#4B586B] underline"
              >
                Tutup
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Microsoft Word Paper Desk Canvas + Optional Navigation Outline */}
      <div className="grid min-w-0 flex-1 gap-3 @4xl:grid-cols-12">
        {showOutline && (
          <aside className="min-w-0 rounded-2xl border border-[#C4B7A0] bg-white p-3.5 text-xs @4xl:col-span-3">
            <div className="mb-2 border-b border-[#E2D9C8] pb-2 font-display text-xs font-bold text-[#0D3B66]">
              Panel Navigasi (Daftar Isi)
            </div>
            {outlineHeadings.length === 0 ? (
              <p className="text-[11px] text-[#6E7A8A]">
                Gunakan gaya H1, H2, atau H3 agar daftar isi dokumen muncul di sini.
              </p>
            ) : (
              <div className="max-h-[680px] space-y-1 overflow-y-auto pr-1">
                {outlineHeadings.map((hd, idx) => (
                  <button
                    key={`${hd.text}-${idx}`}
                    type="button"
                    onClick={() => scrollToHeadingIndex(idx)}
                    className="block w-full cursor-pointer truncate rounded-lg px-2 py-1 text-left text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                    style={{ paddingLeft: `${(hd.level - 1) * 10 + 8}px` }}
                    title={hd.text}
                  >
                    {hd.text}
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        <div
          ref={paperDeskRef}
          className={`min-w-0 flex-1 overflow-auto rounded-2xl border border-[#C4B7A0] bg-[#DFDDD6] p-4 sm:p-6 ${
            showOutline ? '@4xl:col-span-9' : '@4xl:col-span-12'
          }`}
        >
          <div
            className="mx-auto transition-transform"
            style={{
              width: `${Math.round((dims.widthPx * zoomPct) / 100)}px`,
            }}
          >
            <div
              className="origin-top-left bg-white shadow-lg"
              style={{
                width: `${dims.widthPx}px`,
                minHeight: `${dims.minHeightPx}px`,
                transform: zoomPct === 100 ? undefined : `scale(${zoomPct / 100})`,
                transformOrigin: 'top left',
              }}
            >
              {/* Optional Word CM Ruler */}
              {showRuler && (
                <div
                  className="font-mono-code flex items-center justify-between border-b border-[#E2D9C8] bg-[#FAF8F5] px-4 py-1 text-[9px] font-semibold text-[#6E7A8A]"
                  aria-hidden="true"
                >
                  {Array.from({ length: dims.cmWidth + 1 }, (_v, cm) => (
                    <span key={cm}>{cm}</span>
                  ))}
                </div>
              )}

              <div style={{ padding: `${marginPx}px` }}>
                {meta.headerText?.trim() && (
                  <div className="mb-3 border-b border-[#E2D9C8] pb-1 text-xs text-[#6E7A8A]">
                    {meta.headerText}
                  </div>
                )}

                <div
                  ref={editorRef}
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Kanvas Pengolah Kata"
                  contentEditable
                  suppressContentEditableWarning
                  onInput={() => syncFromDom()}
                  onKeyDown={handleEditorKeyDown}
                  onKeyUp={refreshSelectionContext}
                onMouseUp={(e) => {
                  refreshSelectionContext();
                  const target = e.target as HTMLElement | null;
                  if (target && target.tagName === 'IMG') {
                    setSelectedImgEl(target as HTMLImageElement);
                  } else if (selectedImgEl) {
                    setSelectedImgEl(null);
                  }
                }}
                onPaste={(e) => {
                  const htmlData = e.clipboardData.getData('text/html');
                  if (htmlData) {
                    e.preventDefault();
                    insertHtmlAtCursor(stripUnsafeClientHtml(htmlData));
                  }
                }}
                className="min-h-[760px] text-[#1E293B] focus:outline-none [&_blockquote]:my-2 [&_blockquote]:border-l-4 [&_blockquote]:border-[#C79A3A] [&_blockquote]:bg-[#FAF8F5] [&_blockquote]:px-3 [&_blockquote]:py-1 [&_h1]:my-2 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-[#0D3B66] [&_h2]:my-3 [&_h2]:rounded [&_h2]:bg-[#F6E8D2] [&_h2]:px-2 [&_h2]:py-1 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-[#0D3B66] [&_h3]:my-2 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-[#1E293B] [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-1.5 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[#C4B7A0] [&_td]:p-1.5 [&_th]:border [&_th]:border-[#C4B7A0] [&_th]:bg-[#0D3B66] [&_th]:p-1.5 [&_th]:text-white [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-6"
                style={{
                  fontFamily,
                  lineHeight: lineSpacing,
                  fontSize: `${fontSizePt}pt`,
                }}
              />

              {meta.footerText?.trim() && (
                <div className="mt-6 border-t border-[#E2D9C8] pt-1.5 text-xs text-[#6E7A8A]">
                  {meta.footerText}
                </div>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Bottom Microsoft Word Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-4 py-1.5 text-[11px] text-[#4B586B]">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Perkiraan <strong>{plainStats.pages}</strong> halaman ({meta.paperSize} {meta.orientation === 'landscape' ? 'Lanskap' : 'Potret'})
          </span>
          <span>|</span>
          <span>
            <strong>{plainStats.words}</strong> kata
          </span>
          <span>|</span>
          <span>
            <strong>{plainStats.chars}</strong> karakter
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoFitWidth(true)}
            title="Sesuaikan lebar halaman kertas secara otomatis"
            className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              autoFitWidth ? 'border-[#0D3B66] bg-[#0D3B66] text-white' : 'border-[#E2D9C8] bg-white text-[#0D3B66]'
            }`}
          >
            Pas Lebar
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoFitWidth(false);
              setZoomPct((z) => Math.max(55, z - 10));
            }}
            aria-label="Perkecil zoom"
            className="cursor-pointer rounded p-1 text-[#0D3B66] hover:bg-white"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-code font-bold text-[#0D3B66]">{zoomPct}%</span>
          <button
            type="button"
            onClick={() => {
              setAutoFitWidth(false);
              setZoomPct((z) => Math.min(150, z + 10));
            }}
            aria-label="Perbesar zoom"
            className="cursor-pointer rounded p-1 text-[#0D3B66] hover:bg-white"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
