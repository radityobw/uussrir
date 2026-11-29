import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  ChevronDown,
  ClipboardList,
  Copy,
  Download,
  Eye,
  FileText,
  Folder,
  FolderInput,
  GripVertical,
  History,
  LayoutTemplate,
  MoreVertical,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  EXPLORER_DRAG_MIME,
  ExplorerBreadcrumbBar,
  ExplorerFolderSidebar,
  ExplorerMoveModal,
  getDescendantFolderIds,
  getFolderPathLabel,
  type ExplorerDragPayload,
} from './FileExplorerKit';
import { AcademicCalendarPanel } from './AcademicCalendarPanel';
import { WorksheetBuilderPanel, buildAutoWorksheetFromRpm } from './WorksheetBuilderPanel';
import { WordProcessorEditor, buildWordHtmlFromStructuredRpm } from './WordProcessorEditor';
import { useEscapeKey } from '../lib/useEscapeKey';
import {
  completeUploadApi,
  createCurriculumApi,
  createFolderApi,
  createRpmApi,
  createRpmTemplateApi,
  deleteRpmTemplateApi,
  duplicateRpmApi,
  generateRpmDraftApi,
  getRpmExportUrl,
  getRpmTemplateFileUrlApi,
  initUploadApi,
  listAcademicCalendarsApi,
  listAcademicYearsApi,
  listClassesApi,
  listCurriculumApi,
  listFoldersApi,
  listRpmsApi,
  listRpmTemplatesApi,
  listRpmVersionsApi,
  restoreRpmVersionApi,
  softDeleteCurriculumApi,
  softDeleteFolderApi,
  softDeleteRpmApi,
  updateAcademicCalendarApi,
  updateCurriculumApi,
  updateFolderApi,
  updateRpmApi,
  updateRpmTemplateApi,
  type AcademicCalendarItemDto,
  type AcademicYearItem,
  type CalendarMeetingSlotDto,
  type ClassItem,
  type CurriculumItemDto,
  type FolderItem,
  type RpmContentDto,
  type RpmDocumentItem,
  type RpmTemplateItem,
  type RpmVersionItem,
} from '../lib/api';

const GRADUATE_DIMENSIONS = [
  'Keimanan dan Ketakwaan',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
] as const;

type RpmSectionBlockItem = NonNullable<RpmContentDto['sectionBlocks']>[number];

const DEFAULT_SECTION_BLOCKS: RpmSectionBlockItem[] = [
  { id: 'blk-identity', key: 'identity', title: 'Identitas Modul Pembelajaran', enabled: true },
  { id: 'blk-profile', key: 'student_profile', title: 'Karakteristik Peserta Didik', enabled: true },
  { id: 'blk-cptp', key: 'cp_tp', title: 'Capaian Pembelajaran (CP) & Tujuan Pembelajaran (TP)', enabled: true },
  { id: 'blk-materials', key: 'materials', title: 'Materi Pembelajaran & Kosakata Inti', enabled: true },
  { id: 'blk-pedagogy', key: 'pedagogy', title: 'Kerangka Praktik Pedagogis & Media', enabled: true },
  { id: 'blk-scenario', key: 'scenario', title: 'Skenario & Pengalaman Belajar', enabled: true },
  { id: 'blk-assessment', key: 'assessment', title: 'Asesmen & Rubrik Penilaian', enabled: true },
  { id: 'blk-reflection', key: 'reflection', title: 'Refleksi Pendidik & Sumber Belajar', enabled: true },
  { id: 'blk-worksheet', key: 'worksheet', title: 'Lampiran Lembar Kerja Murid (LKM)', enabled: false },
];

const COMPACT_SECTION_BLOCKS: RpmSectionBlockItem[] = [
  { id: 'blk-identity', key: 'identity', title: 'Identitas Pertemuan', enabled: true },
  { id: 'blk-cptp', key: 'cp_tp', title: 'Tujuan Pembelajaran', enabled: true },
  { id: 'blk-materials', key: 'materials', title: 'Materi Pembelajaran Inti', enabled: true },
  { id: 'blk-scenario', key: 'scenario', title: 'Skenario Pembelajaran (Pembuka, Inti, Penutup)', enabled: true },
  { id: 'blk-worksheet', key: 'worksheet', title: 'Lembar Kerja Murid (LKM)', enabled: true },
  { id: 'blk-reflection', key: 'reflection', title: 'Refleksi & Tindak Lanjut', enabled: true },
];

const PREVIEW_CURRICULUM: CurriculumItemDto[] = [
  {
    id: 'prev-cur-1',
    subject: 'Bahasa Inggris',
    phase: 'Fase D',
    gradeLevel: '8',
    semester: '1',
    topic: 'Descriptive Text: People, Places & Cultural Heritage',
    cpText:
      'Pada akhir Fase D, peserta didik menggunakan teks lisan, tulisan, dan visual dalam bahasa Inggris untuk berinteraksi dan berkomunikasi dalam konteks yang lebih beragam serta memahami struktur teks deskriptif.',
    tpList: [
      'Mengidentifikasi fungsi sosial, struktur teks, dan unsur kebahasaan teks deskriptif sederhana tentang tempat wisata dan tokoh.',
      'Menyusun paragraf deskriptif tertulis 6 sampai 8 kalimat menggunakan simple present tense serta kosakata sifat yang tepat.',
    ],
    linkedMaterialIds: [],
    updatedAt: '2026-11-28T09:00:00Z',
  },
];

const DEFAULT_RPM_CONTENT: RpmContentDto = {
  schoolName: 'SMP Negeri 4 Kota Serang',
  teacherName: 'Uus Sri Rahayuningsih, S.Pd.',
  academicYear: '2026/2027',
  phase: 'Fase D',
  semester: '1',
  className: '8A',
  durationMinutes: 80,
  meetingCount: 1,
  topic: 'Descriptive Text: Historical Places in Banten',
  studentCharacteristics:
    'Peserta didik kelas 8 memiliki variasi kemampuan kosakata dasar; mayoritas antusias saat membaca teks bergambar mengenai lingkungan sekitar Kota Serang.',
  cpText:
    'Pada akhir Fase D, peserta didik membaca, memirsa, dan memproduksi teks deskriptif lisan maupun tulisan dengan struktur yang runtut serta kosakata kontekstual.',
  tpList: [
    'Menemukan gagasan utama dan informasi rinci dari teks deskriptif tentang Masjid Agung Banten.',
    'Menulis teks deskriptif pendek tentang bangunan bersejarah lokal secara kolaboratif.',
  ],
  learningMaterials: 'Fungsi sosial teks deskriptif, identification & description, simple present tense, serta adjective order.',
  graduateProfileDimensions: ['Penalaran Kritis', 'Kolaborasi', 'Komunikasi'],
  pedagogicalPractice: 'Genre-Based Approach dan diskusi berpasangan berbasis teks lokal.',
  learningPartnership: 'Kolaborasi kelompok kecil di kelas dan umpan balik teman sebaya.',
  learningEnvironment: 'Ruang kelas 8A dengan papan tulis interaktif dan pojok baca bahasa Inggris.',
  digitalTechnology: 'Kamus digital terkurasi serta kartu kosakata kelas.',
  learningExperience: {
    opening: {
      durationMinutes: 10,
      activities: [
        'Salam pembuka berbahasa Inggris, apersepsi foto Masjid Agung Banten, dan penyampaian tujuan pembelajaran.',
      ],
    },
    core: {
      durationMinutes: 60,
      activities: [
        'Peserta didik membaca teks model dan menandai kata sifat serta penanda simple present tense.',
        'Dalam pasangan, peserta didik menyusun kerangka paragraf deskriptif (identification dan description).',
        'Setiap pasangan bertukar draf untuk saling memberi masukan kosakata dan ketepatan tata bahasa.',
      ],
    },
    closing: {
      durationMinutes: 10,
      activities: [
        'Refleksi singkat tiga kosakata baru yang dikuasai hari ini dan penguatan materi pertemuan berikutnya.',
      ],
    },
  },
  assessmentPlan: 'Penilaian formatif rubrik teks deskriptif (isi, kosakata, tata bahasa) serta observasi partisipasi diskusi.',
  reflection: 'Pastikan siswa dengan kosakata terbatas mendapat daftar kata sifat pendamping sebelum sesi menulis.',
  resources: ['Buku Bahasa Inggris SMP/MTs Kelas VIII Kemendikbudristek', 'Lembar Kerja Siswa Kelas 8A'],
  linkedMaterialIds: [],
  embeddedImageUrls: ['/assets/uussrir-logo-blender.svg'],
  customSections: [],
  includeLetterhead: true,
};

const PREVIEW_RPM_FOLDERS: FolderItem[] = [
  { id: 'prev-rf-1', name: 'Fase D Bahasa Inggris', parentId: null, scope: 'rpms', createdAt: '2026-11-28T00:00:00Z' },
  { id: 'prev-rf-2', name: 'Kelas 8 Semester 1', parentId: 'prev-rf-1', scope: 'rpms', createdAt: '2026-11-28T00:00:00Z' },
  { id: 'prev-rf-3', name: 'Kelas 8 Semester 2', parentId: 'prev-rf-1', scope: 'rpms', createdAt: '2026-11-28T00:00:00Z' },
];

const PREVIEW_RPMS: RpmDocumentItem[] = [
  {
    id: 'prev-rpm-1',
    folderId: 'prev-rf-2',
    title: 'RPM 01 - Descriptive Text (Historical Places)',
    subject: 'Bahasa Inggris',
    gradeLevel: '8',
    semester: '1',
    standardType: 'standardized',
    currentVersionNumber: 1,
    content: DEFAULT_RPM_CONTENT,
    updatedAt: '2026-11-28T09:30:00Z',
  },
];

const PREVIEW_TEMPLATES: RpmTemplateItem[] = [
  {
    id: 'prev-tpl-1',
    name: 'Contoh Resmi RPM Pembelajaran Mendalam Fase D (Kemendikdasmen 2025/2026)',
    standardType: 'standardized',
    description:
      'Acuan resmi Rencana Pembelajaran Mendalam SMP Bahasa Inggris Fase D lengkap dengan 8 Dimensi Profil Lulusan dan alur Memahami, Mengaplikasi, Merefleksi.',
    defaultContent: DEFAULT_RPM_CONTENT,
    updatedAt: '2026-11-28T09:00:00Z',
  },
];

const PREVIEW_CALENDARS: AcademicCalendarItemDto[] = [
  {
    id: 'prev-cal-1',
    academicYearId: 'prev-ay1',
    title: 'Kalender Bahasa Inggris Kelas 8 (2026/2027) - SMP Negeri 4 Kota Serang',
    schoolName: 'SMP Negeri 4 Kota Serang',
    subject: 'Bahasa Inggris',
    gradeLevel: '8',
    meetingsPerWeek: 2,
    meetingDays: ['mon', 'thu'],
    semester1Start: '2026-07-13',
    semester1End: '2026-12-18',
    semester2Start: '2027-01-04',
    semester2End: '2027-06-18',
    referenceFileId: null,
    referenceFileName: 'Kalender_Pendidikan_SMPN4_Kota_Serang_2026_2027.pdf',
    referenceFileMime: 'application/pdf',
    referenceExcerpt: '13 Juli 2026 MPLS, 14-18 Sep 2026 STS Ganjil, 30 Nov-11 Des 2026 SAS Ganjil, 18 Juni 2027 Rapor.',
    events: [
      {
        id: 'prev-ev-1',
        date: '2026-07-13',
        endDate: '2026-07-17',
        title: 'MPLS Tahun Ajaran 2026/2027',
        category: 'school_event',
        blocksTeaching: true,
        source: 'kaldik_serang',
      },
      {
        id: 'prev-ev-2',
        date: '2026-08-17',
        endDate: null,
        title: 'Hari Kemerdekaan Republik Indonesia ke-81',
        category: 'holiday',
        blocksTeaching: true,
        source: 'national_holiday',
      },
    ],
    scheduleEntries: [
      {
        id: 'prev-slot-1',
        semester: '1',
        meetingNumber: 1,
        weekNumber: 1,
        date: '2026-07-20',
        dayLabel: 'Senin',
        topic: 'Pertemuan 1: Descriptive Text - Historical Places in Banten',
        rpmId: 'prev-rpm-1',
        meetingSpan: 1,
        notes: '1 pertemuan (ideal), dilengkapi LKM membaca dan kosakata sifat.',
      },
      {
        id: 'prev-slot-2',
        semester: '1',
        meetingNumber: 2,
        weekNumber: 1,
        date: '2026-07-23',
        dayLabel: 'Kamis',
        topic: 'Pertemuan 2: Simple Present & Adjective Order Practice',
        rpmId: null,
        meetingSpan: 1,
        notes: '',
      },
      {
        id: 'prev-slot-3',
        semester: '2',
        meetingNumber: 1,
        weekNumber: 1,
        date: '2027-01-04',
        dayLabel: 'Senin',
        topic: 'Pertemuan 1 Semester 2: Narrative Text - Nusantara Folktales',
        rpmId: null,
        meetingSpan: 2,
        notes: 'Contoh topik 2 pertemuan berturut-turut.',
      },
    ],
    stats: {
      semester1Weeks: 18,
      semester2Weeks: 16,
      semester1Meetings: 2,
      semester2Meetings: 1,
      totalMeetings: 3,
      blockedDaysCount: 6,
    },
    updatedAt: '2026-11-28T09:00:00Z',
  },
];

export function RpmBuilderView() {
  const [tab, setTab] = useState<'editor' | 'word' | 'calendar' | 'lkm' | 'explorer' | 'templates' | 'curriculum' | 'versions'>('editor');
  const [rpms, setRpms] = useState<RpmDocumentItem[]>([]);
  const [calendars, setCalendars] = useState<AcademicCalendarItemDto[]>([]);
  const [activeCalendarSlot, setActiveCalendarSlot] = useState<{ calendarId: string; slotId: string } | null>(null);
  const [showModularConfig, setShowModularConfig] = useState(false);
  const [showMultiMeetingEditor, setShowMultiMeetingEditor] = useState(false);
  const [showMoreTabs, setShowMoreTabs] = useState(false);
  const [showRpmOptions, setShowRpmOptions] = useState(false);
  const [previewDocPart, setPreviewDocPart] = useState<'rpm' | 'lkm' | 'combined'>('rpm');
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [explorerSearch, setExplorerSearch] = useState('');
  const [explorerSort, setExplorerSort] = useState<'recent' | 'name'>('recent');
  const [dragPayload, setDragPayload] = useState<ExplorerDragPayload | null>(null);
  const [dropHoverFolderId, setDropHoverFolderId] = useState<string | null>(null);
  const [moveRpmTarget, setMoveRpmTarget] = useState<RpmDocumentItem | null>(null);
  const [rpmContextMenu, setRpmContextMenu] = useState<{ rpm: RpmDocumentItem; x: number; y: number } | null>(null);
  const [templates, setTemplates] = useState<RpmTemplateItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [showNewTplForm, setShowNewTplForm] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplRefFile, setTplRefFile] = useState<File | null>(null);
  const [tplRefExcerpt, setTplRefExcerpt] = useState('');
  const [tplDropActive, setTplDropActive] = useState(false);
  const [tplUploading, setTplUploading] = useState(false);
  const [localPdfUrls, setLocalPdfUrls] = useState<Record<string, { url: string; filename: string; mimeType: string }>>({});
  const [previewRefDoc, setPreviewRefDoc] = useState<{ title: string; url: string; filename: string; mimeType: string; excerpt?: string } | null>(null);
  const tplFileInputRef = useRef<HTMLInputElement>(null);

  useEscapeKey(Boolean(previewRefDoc), () => setPreviewRefDoc(null));
  const [curriculum, setCurriculum] = useState<CurriculumItemDto[]>([]);
  const [selectedRpmId, setSelectedRpmId] = useState<string | null>(null);
  const [versions, setVersions] = useState<RpmVersionItem[]>([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editor states
  const [title, setTitle] = useState('RPM Baru Bahasa Inggris');
  const [gradeLevel, setGradeLevel] = useState<'7' | '8' | '9'>('8');
  const [semester, setSemester] = useState<'1' | '2'>('1');
  const [standardType, setStandardType] = useState<'standardized' | 'custom'>('standardized');
  const [content, setContent] = useState<RpmContentDto>(DEFAULT_RPM_CONTENT);
  const [tpLines, setTpLines] = useState(DEFAULT_RPM_CONTENT.tpList.join('\n'));
  const [openingLines, setOpeningLines] = useState(DEFAULT_RPM_CONTENT.learningExperience.opening.activities.join('\n'));
  const [coreLines, setCoreLines] = useState(DEFAULT_RPM_CONTENT.learningExperience.core.activities.join('\n'));
  const [closingLines, setClosingLines] = useState(DEFAULT_RPM_CONTENT.learningExperience.closing.activities.join('\n'));
  const [changeSummary, setChangeSummary] = useState('Pembaruan rencana pembelajaran');
  const [duplicateClass, setDuplicateClass] = useState('8B');
  const [draftingAi, setDraftingAi] = useState(false);
  const [aiCitations, setAiCitations] = useState<Array<{ materialId: string; title: string; snippet: string }>>([]);

  const handleGenerateAiDraft = async () => {
    setErrorMsg(null);
    setNotice(null);
    const seedTopic = (content.topic || title || 'Descriptive Text Bahasa Inggris').trim();
    if (offlineMode) {
      setTitle(`RPM - ${seedTopic} (Kelas ${content.className})`);
      setAiCitations([
        {
          materialId: 'prev-mat-1',
          title: 'Descriptive Text: Masjid Agung Banten',
          snippet: 'Teks deskriptif bangunan bersejarah lokal beserta kosakata sifat.',
        },
      ]);
      setNotice('Draf RPM disusun otomatis dari bahan ajar contoh (Mode Contoh).');
      return;
    }
    setDraftingAi(true);
    try {
      const res = await generateRpmDraftApi({
        topic: seedTopic.length >= 3 ? seedTopic : 'Descriptive Text Bahasa Inggris',
        gradeLevel,
        semester,
        className: content.className || '8A',
        durationMinutes: content.durationMinutes || 80,
        templateId: selectedTemplateId || undefined,
      });
      setTitle(res.title);
      setContent(res.draftContent);
      setTpLines((res.draftContent.tpList ?? []).join('\n'));
      setOpeningLines((res.draftContent.learningExperience?.opening.activities ?? []).join('\n'));
      setCoreLines((res.draftContent.learningExperience?.core.activities ?? []).join('\n'));
      setClosingLines((res.draftContent.learningExperience?.closing.activities ?? []).join('\n'));
      setAiCitations(res.citations);
      const tplNote = res.usedTemplateName ? ` mengikuti format "${res.usedTemplateName}"` : '';
      setNotice(
        res.citations.length > 0
          ? `Draf RPM disusun otomatis${tplNote} dengan ${res.citations.length} rujukan bahan ajar aktif.`
          : `Draf RPM awal berhasil disusun${tplNote} sesuai kurikulum.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyusun draf RPM otomatis.');
    } finally {
      setDraftingAi(false);
    }
  };

  // Curriculum quick form & CRUD/Filter states
  const [curGrade, setCurGrade] = useState<'7' | '8' | '9'>('8');
  const [curSemester, setCurSemester] = useState<'1' | '2'>('1');
  const [curTopic, setCurTopic] = useState('');
  const [curCp, setCurCp] = useState('');
  const [curTpLines, setCurTpLines] = useState('');
  const [curSearch, setCurSearch] = useState('');
  const [curFilterGrade, setCurFilterGrade] = useState('');
  const [curFilterSemester, setCurFilterSemester] = useState('');
  const [editingCurriculumId, setEditingCurriculumId] = useState<string | null>(null);
  const [editCurGrade, setEditCurGrade] = useState<'7' | '8' | '9'>('8');
  const [editCurSemester, setEditCurSemester] = useState<'1' | '2'>('1');
  const [editCurTopic, setEditCurTopic] = useState('');
  const [editCurCp, setEditCurCp] = useState('');
  const [editCurTpLines, setEditCurTpLines] = useState('');

  // Template inline edit state
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editTplName, setEditTplName] = useState('');
  const [editTplStdType, setEditTplStdType] = useState<'standardized' | 'custom'>('standardized');
  const [editTplDesc, setEditTplDesc] = useState('');
  const [editTplExcerpt, setEditTplExcerpt] = useState('');

  const applyRpmToEditor = (rpm: RpmDocumentItem) => {
    setSelectedRpmId(rpm.id);
    setTitle(rpm.title);
    setGradeLevel(rpm.gradeLevel);
    setSemester(rpm.semester);
    setStandardType(rpm.standardType);
    setContent(rpm.content);
    setTpLines((rpm.content.tpList ?? []).join('\n'));
    setOpeningLines((rpm.content.learningExperience?.opening.activities ?? []).join('\n'));
    setCoreLines((rpm.content.learningExperience?.core.activities ?? []).join('\n'));
    setClosingLines((rpm.content.learningExperience?.closing.activities ?? []).join('\n'));
    setShowMultiMeetingEditor((rpm.content.meetingCount ?? 1) > 1);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [rpmList, curList, tplList, clsList, yrList, folderList, calList] = await Promise.all([
        listRpmsApi(),
        listCurriculumApi(),
        listRpmTemplatesApi().catch(() => []),
        listClassesApi().catch(() => []),
        listAcademicYearsApi().catch(() => []),
        listFoldersApi('rpms').catch(() => []),
        listAcademicCalendarsApi().catch(() => []),
      ]);
      setRpms(rpmList);
      setCurriculum(curList);
      setTemplates(tplList);
      setClasses(clsList);
      setAcademicYears(yrList);
      setFolders(folderList);
      setCalendars(calList);
      if (tplList[0] && !selectedTemplateId) {
        setSelectedTemplateId(tplList[0].id);
      }
      setOfflineMode(false);
      if (rpmList.length > 0 && !selectedRpmId) {
        applyRpmToEditor(rpmList[0]);
      }
    } catch {
      setRpms(PREVIEW_RPMS);
      setCurriculum(PREVIEW_CURRICULUM);
      setTemplates(PREVIEW_TEMPLATES);
      setFolders(PREVIEW_RPM_FOLDERS);
      setCalendars(PREVIEW_CALENDARS);
      setClasses([
        { id: 'prev-c8a', academicYearId: 'prev-ay1', name: '8A', gradeLevel: '8' },
        { id: 'prev-c8b', academicYearId: 'prev-ay1', name: '8B', gradeLevel: '8' },
      ]);
      setAcademicYears([{ id: 'prev-ay1', label: '2026/2027', semester: '1', isActive: true }]);
      setSelectedTemplateId(PREVIEW_TEMPLATES[0].id);
      setOfflineMode(true);
      applyRpmToEditor(PREVIEW_RPMS[0]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const requestedTab = window.sessionStorage.getItem('uussrir_rpm_tab');
    if (requestedTab === 'calendar' || requestedTab === 'word' || requestedTab === 'lkm') {
      window.sessionStorage.removeItem('uussrir_rpm_tab');
      setTab(requestedTab);
    }
    void loadAll();
  }, []);

  useEffect(() => {
    if (!selectedRpmId || offlineMode) {
      setVersions([]);
      return;
    }
    listRpmVersionsApi(selectedRpmId)
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [selectedRpmId, offlineMode]);

  const splitLines = (raw: string) =>
    raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const builtContent: RpmContentDto = {
    ...content,
    semester,
    tpList: splitLines(tpLines),
    learningExperience: {
      opening: {
        durationMinutes: content.learningExperience.opening.durationMinutes,
        activities: splitLines(openingLines),
      },
      core: {
        durationMinutes: content.learningExperience.core.durationMinutes,
        activities: splitLines(coreLines),
      },
      closing: {
        durationMinutes: content.learningExperience.closing.durationMinutes,
        activities: splitLines(closingLines),
      },
    },
  };

  const stageTotalMinutes =
    builtContent.learningExperience.opening.durationMinutes +
    builtContent.learningExperience.core.durationMinutes +
    builtContent.learningExperience.closing.durationMinutes;

  const toggleDimension = (dim: string) => {
    const exists = content.graduateProfileDimensions.includes(dim);
    setContent((prev) => ({
      ...prev,
      graduateProfileDimensions: exists
        ? prev.graduateProfileDimensions.filter((d) => d !== dim)
        : [...prev.graduateProfileDimensions, dim],
    }));
  };

  const handleCreateBlank = () => {
    setSelectedRpmId(null);
    setTitle('RPM Baru - Bahasa Inggris');
    setStandardType('standardized');
    setContent({ ...DEFAULT_RPM_CONTENT });
    setTpLines(DEFAULT_RPM_CONTENT.tpList.join('\n'));
    setOpeningLines(DEFAULT_RPM_CONTENT.learningExperience.opening.activities.join('\n'));
    setCoreLines(DEFAULT_RPM_CONTENT.learningExperience.core.activities.join('\n'));
    setClosingLines(DEFAULT_RPM_CONTENT.learningExperience.closing.activities.join('\n'));
    setNotice('Draf RPM baru siap diisi dan disimpan.');
  };

  const applyTemplateToEditor = (tpl: RpmTemplateItem) => {
    setSelectedRpmId(null);
    setSelectedTemplateId(tpl.id);
    setStandardType(tpl.standardType);
    setTitle(`RPM Baru - ${tpl.defaultContent.topic || tpl.name}`);
    setContent({ ...tpl.defaultContent });
    setTpLines((tpl.defaultContent.tpList ?? []).join('\n'));
    setOpeningLines((tpl.defaultContent.learningExperience?.opening.activities ?? []).join('\n'));
    setCoreLines((tpl.defaultContent.learningExperience?.core.activities ?? []).join('\n'));
    setClosingLines((tpl.defaultContent.learningExperience?.closing.activities ?? []).join('\n'));
    setTab('editor');
    setNotice(`Struktur acuan "${tpl.name}" dimuat ke penyusun RPM. Silakan ubah topik/kelas lalu simpan.`);
  };

  const handleSelectTplRefFile = async (file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setTplRefFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.svg') || file.type === 'image/svg+xml') {
      setErrorMsg('Format SVG tidak didukung demi keamanan. Unggah file PDF, Word (.docx), atau TXT.');
      return;
    }
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx') && !lower.endsWith('.txt') && !lower.endsWith('.md')) {
      setErrorMsg('Pilih file contoh RPM berformat PDF, Word (.docx), TXT, atau Markdown (.md).');
      return;
    }
    setTplRefFile(file);
    if (!tplName.trim()) {
      setTplName(file.name.replace(/\.[^.]+$/, ''));
    }
    if (lower.endsWith('.txt') || lower.endsWith('.md')) {
      const txt = await file.text().catch(() => '');
      if (txt.trim() && !tplRefExcerpt.trim()) {
        setTplRefExcerpt(txt.trim().slice(0, 6000));
      }
    }
  };

  const handleOpenTemplateRefFile = async (tpl: RpmTemplateItem, forceDownload = false) => {
    setErrorMsg(null);
    const localBlob = localPdfUrls[tpl.id];
    if (offlineMode || localBlob) {
      if (localBlob) {
        if (forceDownload) {
          const anchor = document.createElement('a');
          anchor.href = localBlob.url;
          anchor.download = localBlob.filename;
          anchor.click();
          return;
        }
        setPreviewRefDoc({
          title: tpl.name,
          url: localBlob.url,
          filename: localBlob.filename,
          mimeType: localBlob.mimeType,
          excerpt: tpl.defaultContent.referenceFileExcerpt,
        });
        return;
      }
      setNotice('Unggah file baru terlebih dahulu atau sambungkan ke server untuk membuka lampiran.');
      return;
    }

    try {
      const res = await getRpmTemplateFileUrlApi(tpl.id, forceDownload);
      if (forceDownload) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
        return;
      }
      setPreviewRefDoc({
        title: tpl.name,
        url: res.url,
        filename: res.filename,
        mimeType: res.mimeType,
        excerpt: tpl.defaultContent.referenceFileExcerpt,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka file referensi RPM.');
    }
  };

  const handleSaveAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (tplName || title || 'Contoh Referensi RPM Ibu Uus').trim();
    const cleanDesc = (tplDesc || `Format acuan RPM (${builtContent.pedagogicalPractice})`).trim();
    setErrorMsg(null);

    let refFileId: string | null = null;
    let refFileName: string | null = null;
    let refFileMime: string | null = null;
    let uploadedLocalPreview: { url: string; filename: string; mimeType: string } | null = null;

    setTplUploading(true);
    try {
      if (tplRefFile) {
        const lower = tplRefFile.name.toLowerCase();
        const inferredMime =
          tplRefFile.type ||
          (lower.endsWith('.docx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : lower.endsWith('.txt')
              ? 'text/plain'
              : lower.endsWith('.md')
                ? 'text/markdown'
                : 'application/pdf');
        const category = lower.endsWith('.docx') ? 'docx' : lower.endsWith('.txt') || lower.endsWith('.md') ? 'txt' : 'pdf';
        refFileName = tplRefFile.name;
        refFileMime = inferredMime;

        if (!offlineMode) {
          const init = await initUploadApi({
            filename: tplRefFile.name,
            mimeType: inferredMime,
            sizeBytes: Math.max(1, tplRefFile.size),
            category,
          });
          await fetch(init.putUrl, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': inferredMime },
            body: tplRefFile,
          }).catch(() => undefined);
          const headerSlice = new Uint8Array(await tplRefFile.slice(0, 4096).arrayBuffer());
          const sampleBase64 = btoa(String.fromCharCode(...headerSlice));
          await completeUploadApi({
            fileId: init.fileId,
            objectKey: init.objectKey,
            sampleBase64,
            extractedText: tplRefExcerpt.trim() || undefined,
          });
          refFileId = init.fileId;
        }
        uploadedLocalPreview = {
          url: URL.createObjectURL(tplRefFile),
          filename: tplRefFile.name,
          mimeType: inferredMime,
        };
      }

      const templateContent: RpmContentDto = {
        ...builtContent,
        referenceFileId: refFileId,
        referenceFileName: refFileName,
        referenceFileMime: refFileMime,
        referenceFileExcerpt: tplRefExcerpt.trim() || undefined,
      };

      if (offlineMode) {
        const created: RpmTemplateItem = {
          id: `prev-tpl-${Date.now()}`,
          name: cleanName,
          standardType,
          description: cleanDesc,
          defaultContent: templateContent,
          updatedAt: new Date().toISOString(),
        };
        if (uploadedLocalPreview) {
          setLocalPdfUrls((prev) => ({ ...prev, [created.id]: uploadedLocalPreview! }));
        }
        setTemplates((prev) => [created, ...prev]);
        setSelectedTemplateId(created.id);
        setTplName('');
        setTplDesc('');
        setTplRefFile(null);
        setTplRefExcerpt('');
        setShowNewTplForm(false);
        setNotice(`Contoh referensi "${created.name}" disimpan (Mode Contoh).`);
        return;
      }

      const created = await createRpmTemplateApi({
        name: cleanName,
        standardType,
        description: cleanDesc,
        defaultContent: templateContent,
      });
      if (uploadedLocalPreview) {
        setLocalPdfUrls((prev) => ({ ...prev, [created.id]: uploadedLocalPreview! }));
      }
      setTemplates((prev) => [created, ...prev]);
      setSelectedTemplateId(created.id);
      setTplName('');
      setTplDesc('');
      setTplRefFile(null);
      setTplRefExcerpt('');
      setShowNewTplForm(false);
      setNotice(`Contoh referensi "${created.name}" berhasil disimpan untuk digunakan saat menyusun RPM berikutnya.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan contoh referensi RPM.');
    } finally {
      setTplUploading(false);
    }
  };

  const effectiveBlocks: RpmSectionBlockItem[] =
    content.sectionBlocks && content.sectionBlocks.length > 0 ? content.sectionBlocks : DEFAULT_SECTION_BLOCKS;

  const applyLayoutPreset = (preset: 'deep_learning_full' | 'compact_lesson_plan' | 'custom_modular') => {
    const nextBlocks =
      preset === 'compact_lesson_plan'
        ? COMPACT_SECTION_BLOCKS.map((b) => ({ ...b }))
        : preset === 'deep_learning_full'
          ? DEFAULT_SECTION_BLOCKS.map((b) => ({ ...b }))
          : (content.sectionBlocks && content.sectionBlocks.length > 0 ? content.sectionBlocks : DEFAULT_SECTION_BLOCKS).map((b) => ({
              ...b,
            }));
    setContent((prev) => ({
      ...prev,
      layoutPreset: preset,
      sectionBlocks: nextBlocks,
    }));
    if (preset === 'custom_modular') {
      setShowModularConfig(true);
    }
  };

  const updateSectionBlock = (idx: number, patch: Partial<RpmSectionBlockItem>) => {
    const base = [...effectiveBlocks];
    if (!base[idx]) return;
    base[idx] = { ...base[idx], ...patch };
    setContent((prev) => ({ ...prev, layoutPreset: 'custom_modular', sectionBlocks: base }));
  };

  const moveSectionBlock = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= effectiveBlocks.length) return;
    const next = [...effectiveBlocks];
    const [picked] = next.splice(idx, 1);
    next.splice(targetIdx, 0, picked);
    setContent((prev) => ({ ...prev, layoutPreset: 'custom_modular', sectionBlocks: next }));
  };

  const addCustomSectionBlock = () => {
    const next: RpmSectionBlockItem[] = [
      ...effectiveBlocks,
      {
        id: `blk-custom-${Date.now()}`,
        key: 'custom',
        title: `Bagian Tambahan ${effectiveBlocks.filter((b) => b.key === 'custom').length + 1}`,
        enabled: true,
        customBody: 'Tuliskan rincian catatan atau rubrik tambahan sesuai kebutuhan Ibu Uus.',
      },
    ];
    setContent((prev) => ({ ...prev, layoutPreset: 'custom_modular', sectionBlocks: next }));
    setShowModularConfig(true);
  };

  const removeSectionBlock = (idx: number) => {
    const next = effectiveBlocks.filter((_, i) => i !== idx);
    setContent((prev) => ({ ...prev, layoutPreset: 'custom_modular', sectionBlocks: next }));
  };

  const syncMeetingCount = (rawCount: number) => {
    const count = Math.max(1, Math.min(12, Math.round(rawCount || 1)));
    setContent((prev) => {
      const existing = prev.meetingScenarios ?? [];
      const nextScenarios =
        count > 1
          ? Array.from({ length: count }, (_, idx) => {
              const found = existing[idx];
              if (found) return found;
              return {
                meetingNumber: idx + 1,
                date: prev.scheduledDates?.[idx] ?? '',
                focusTitle: `Pertemuan ${idx + 1}: ${prev.topic || 'Pembelajaran Inti'}`,
                opening: ['Apersepsi dan pengaitan materi pertemuan sebelumnya.'],
                core: ['Aktivitas inti membaca/diskusi/menulis sesuai target pertemuan.'],
                closing: ['Refleksi singkat dan umpan balik kelas.'],
              };
            })
          : [];
      return {
        ...prev,
        meetingCount: count,
        durationMinutes: count * 80,
        meetingScenarios: nextScenarios,
      };
    });
    setShowMultiMeetingEditor(count > 1);
  };

  const handleCreateOrOpenRpmForSlot = (slot: CalendarMeetingSlotDto, calendar: AcademicCalendarItemDto) => {
    setErrorMsg(null);
    const existing = slot.rpmId ? rpms.find((r) => r.id === slot.rpmId) : undefined;
    if (existing) {
      applyRpmToEditor(existing);
      setActiveCalendarSlot({ calendarId: calendar.id, slotId: slot.id });
      setTab('editor');
      setNotice(`Membuka RPM untuk Pertemuan ${slot.meetingNumber} (${slot.date}).`);
      return;
    }

    const span = Math.max(1, slot.meetingSpan || 1);
    const coveredSlots = calendar.scheduleEntries.filter(
      (e) =>
        e.semester === slot.semester &&
        e.meetingNumber >= slot.meetingNumber &&
        e.meetingNumber < slot.meetingNumber + span
    );
    const scheduledDates = coveredSlots.map((e) => e.date);
    const rangeLabel =
      span > 1 ? `Pertemuan ${slot.meetingNumber}-${slot.meetingNumber + span - 1}` : `Pertemuan ${slot.meetingNumber}`;
    const meetingScenarios =
      span > 1
        ? coveredSlots.map((entry, idx) => ({
            meetingNumber: idx + 1,
            date: entry.date,
            focusTitle: entry.topic || `Pertemuan ${entry.meetingNumber}`,
            opening: [`Apersepsi dan penyampaian target ${rangeLabel} (${entry.date}).`],
            core: ['Eksplorasi teks model, latihan terbimbing, dan pengerjaan Lembar Kerja Murid (LKM).'],
            closing: ['Refleksi tiga kosakata atau gagasan utama hari ini.'],
          }))
        : [];

    const draftBase: RpmContentDto = {
      ...DEFAULT_RPM_CONTENT,
      topic: slot.topic || `Topik Bahasa Inggris ${rangeLabel}`,
      semester: slot.semester,
      meetingCount: span,
      meetingRangeLabel: `${rangeLabel} (Semester ${slot.semester})`,
      scheduledDates: scheduledDates.length > 0 ? scheduledDates : [slot.date],
      meetingScenarios,
      durationMinutes: span * 80,
      layoutPreset: 'compact_lesson_plan',
      sectionBlocks: COMPACT_SECTION_BLOCKS.map((b) => ({ ...b })),
    };
    const nextWorksheet = buildAutoWorksheetFromRpm({
      rpmTitle: `RPM ${rangeLabel} - ${draftBase.topic}`,
      subject: calendar.subject || 'Bahasa Inggris',
      gradeLevel: calendar.gradeLevel,
      semester: slot.semester,
      content: draftBase,
    });

    setSelectedRpmId(null);
    setTitle(`RPM ${rangeLabel} - ${draftBase.topic}`);
    setGradeLevel(calendar.gradeLevel);
    setSemester(slot.semester);
    setStandardType('standardized');
    setContent({ ...draftBase, worksheet: nextWorksheet });
    setTpLines(draftBase.tpList.join('\n'));
    setOpeningLines(draftBase.learningExperience.opening.activities.join('\n'));
    setCoreLines(draftBase.learningExperience.core.activities.join('\n'));
    setClosingLines(draftBase.learningExperience.closing.activities.join('\n'));
    setActiveCalendarSlot({ calendarId: calendar.id, slotId: slot.id });
    setShowMultiMeetingEditor(span > 1);
    setTab('editor');
    setNotice(
      `Siap menyusun RPM & LKM untuk ${rangeLabel} (${slot.date}). Klik Simpan Dokumen RPM untuk menautkannya ke kalender.`
    );
  };

  const linkSavedRpmToActiveSlot = async (savedRpm: RpmDocumentItem) => {
    if (!activeCalendarSlot) return;
    const cal = calendars.find((c) => c.id === activeCalendarSlot.calendarId);
    if (!cal) {
      setActiveCalendarSlot(null);
      return;
    }
    const nextEntries = cal.scheduleEntries.map((entry) =>
      entry.id === activeCalendarSlot.slotId
        ? {
            ...entry,
            rpmId: savedRpm.id,
            topic: savedRpm.content.topic || entry.topic,
            meetingSpan: savedRpm.content.meetingCount || entry.meetingSpan,
          }
        : entry
    );
    if (offlineMode) {
      setCalendars((prev) => prev.map((c) => (c.id === cal.id ? { ...c, scheduleEntries: nextEntries } : c)));
      setActiveCalendarSlot(null);
      return;
    }
    try {
      const updated = await updateAcademicCalendarApi(cal.id, { scheduleEntries: nextEntries });
      setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      // Keep RPM saved even if optional calendar link fails
    } finally {
      setActiveCalendarSlot(null);
    }
  };

  const saveRpmInternal = async (overrideContent?: RpmContentDto): Promise<boolean> => {
    setErrorMsg(null);
    setNotice(null);
    const payloadContent = overrideContent ?? builtContent;

    if (offlineMode) {
      setNotice('Perubahan tersimpan di mode contoh. Hubungkan ke server untuk menyimpan salinan dan unduh file.');
      return true;
    }

    try {
      if (!selectedRpmId) {
        const res = await createRpmApi({
          folderId: selectedFolderId ?? null,
          title,
          subject: 'Bahasa Inggris',
          gradeLevel,
          semester,
          standardType,
          content: payloadContent,
          changeSummary: changeSummary || 'Versi awal',
        });
        setRpms((prev) => [res.rpm, ...prev]);
        applyRpmToEditor(res.rpm);
        setVersions([res.version]);
        await linkSavedRpmToActiveSlot(res.rpm);
        setNotice(`Rencana ajar "${res.rpm.title}" berhasil dibuat (Salinan 1).`);
      } else {
        const res = await updateRpmApi(selectedRpmId, {
          title,
          gradeLevel,
          semester,
          standardType,
          content: payloadContent,
          changeSummary: changeSummary || 'Pembaruan RPM',
        });
        setRpms((prev) => prev.map((r) => (r.id === res.rpm.id ? res.rpm : r)));
        applyRpmToEditor(res.rpm);
        if (res.version) {
          setVersions((prev) => [res.version!, ...prev]);
          setNotice(`Rencana ajar "${res.rpm.title}" tersimpan sebagai Salinan ${res.version.versionNumber}.`);
        } else {
          setNotice(`Lokasi atau rincian "${res.rpm.title}" diperbarui.`);
        }
        await linkSavedRpmToActiveSlot(res.rpm);
      }
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan RPM.');
      return false;
    }
  };

  const handleSaveRpm = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveRpmInternal();
  };

  const handleDuplicate = async () => {
    if (!selectedRpmId) return;
    setErrorMsg(null);
    if (offlineMode) {
      setNotice(`Contoh salinan untuk kelas ${duplicateClass} siap digunakan.`);
      return;
    }
    try {
      const res = await duplicateRpmApi(selectedRpmId, {
        className: duplicateClass.trim() || '8B',
        gradeLevel,
        semester,
      });
      setRpms((prev) => [res.rpm, ...prev]);
      applyRpmToEditor(res.rpm);
      setNotice(`Berhasil menyalin RPM untuk kelas ${res.rpm.content.className}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyalin RPM.');
    }
  };

  const handleSoftDelete = async () => {
    if (!selectedRpmId) return;
    setErrorMsg(null);
    if (offlineMode) {
      setNotice('Dokumen dipindahkan ke Tempat Sampah (mode contoh).');
      return;
    }
    try {
      await softDeleteRpmApi(selectedRpmId);
      const remaining = rpms.filter((r) => r.id !== selectedRpmId);
      setRpms(remaining);
      if (remaining[0]) applyRpmToEditor(remaining[0]);
      else handleCreateBlank();
      setNotice('Dokumen RPM dipindahkan ke Tempat Sampah (tersimpan 30 hari).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus RPM.');
    }
  };

  useEffect(() => {
    if (!rpmContextMenu) return;
    const onClose = () => setRpmContextMenu(null);
    window.addEventListener('click', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [rpmContextMenu]);

  const handleSoftDeleteRpmById = async (rpm: RpmDocumentItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      const remaining = rpms.filter((r) => r.id !== rpm.id);
      setRpms(remaining);
      if (selectedRpmId === rpm.id) {
        if (remaining[0]) applyRpmToEditor(remaining[0]);
        else handleCreateBlank();
      }
      setNotice(`"${rpm.title}" dipindahkan ke Tempat Sampah (mode contoh).`);
      return;
    }
    try {
      await softDeleteRpmApi(rpm.id);
      const remaining = rpms.filter((r) => r.id !== rpm.id);
      setRpms(remaining);
      if (selectedRpmId === rpm.id) {
        if (remaining[0]) applyRpmToEditor(remaining[0]);
        else handleCreateBlank();
      }
      setNotice(`"${rpm.title}" dipindahkan ke Tempat Sampah.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus RPM.');
    }
  };

  const handleCreateRpmFolder = async (name: string, parentId: string | null) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => [
        ...prev,
        { id: `prev-rf-${Date.now()}`, name, parentId, scope: 'rpms', createdAt: new Date().toISOString() },
      ]);
      setNotice(`Folder RPM "${name}" ditambahkan (mode contoh).`);
      return;
    }
    try {
      await createFolderApi(name, parentId, 'rpms');
      await loadAll();
      setNotice(`Folder RPM "${name}" berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat folder RPM.');
    }
  };

  const handleRenameRpmFolder = async (folderId: string, nextName: string) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: nextName } : f)));
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
      return;
    }
    try {
      await updateFolderApi(folderId, { name: nextName });
      await loadAll();
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah nama folder.');
    }
  };

  const handleMoveRpmFolder = async (folderId: string, targetParentId: string | null) => {
    setErrorMsg(null);
    if (folderId === targetParentId) return;
    if (targetParentId && getDescendantFolderIds(folderId, folders).has(targetParentId)) {
      setErrorMsg('Folder tidak dapat dipindahkan ke dalam dirinya sendiri atau sub-foldernya.');
      return;
    }
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, parentId: targetParentId } : f)));
      setNotice('Folder RPM berhasil dipindahkan (mode contoh).');
      return;
    }
    try {
      await updateFolderApi(folderId, { parentId: targetParentId });
      await loadAll();
      setNotice('Folder RPM berhasil dipindahkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan folder.');
    }
  };

  const handleMoveRpm = async (rpmId: string, targetFolderId: string | null) => {
    setErrorMsg(null);
    const destLabel = getFolderPathLabel(targetFolderId, folders, 'Semua Dokumen RPM');
    if (offlineMode) {
      setRpms((prev) => prev.map((r) => (r.id === rpmId ? { ...r, folderId: targetFolderId } : r)));
      setNotice(`Dokumen RPM dipindahkan ke "${destLabel}" (mode contoh).`);
      return;
    }
    try {
      const res = await updateRpmApi(rpmId, { folderId: targetFolderId });
      setRpms((prev) => prev.map((r) => (r.id === res.rpm.id ? res.rpm : r)));
      setNotice(`Dokumen RPM dipindahkan ke "${destLabel}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan dokumen RPM.');
    }
  };

  const handleDeleteRpmFolder = async (folder: FolderItem) => {
    if (!window.confirm(`Hapus folder "${folder.name}"? Dokumen RPM di dalamnya tetap aman di Folder Utama.`)) {
      return;
    }
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      setRpms((prev) => prev.map((r) => (r.folderId === folder.id ? { ...r, folderId: null } : r)));
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      setNotice(`Folder "${folder.name}" dihapus (mode contoh).`);
      return;
    }
    try {
      await softDeleteFolderApi(folder.id);
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      await loadAll();
      setNotice(`Folder "${folder.name}" dipindahkan ke Tempat Sampah.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus folder.');
    }
  };

  const countRpmsInFolder = (folderId: string) => {
    const scopeIds = getDescendantFolderIds(folderId, folders);
    return rpms.filter((r) => r.folderId && scopeIds.has(r.folderId)).length;
  };

  const visibleRpms = rpms
    .filter((r) => {
      if (selectedFolderId) {
        const scopeIds = getDescendantFolderIds(selectedFolderId, folders);
        if (!r.folderId || !scopeIds.has(r.folderId)) return false;
      }
      if (explorerSearch.trim()) {
        const q = explorerSearch.trim().toLowerCase();
        const hay = `${r.title} ${r.content.topic} Kelas ${r.content.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (explorerSort === 'name' ? a.title.localeCompare(b.title) : 0));

  const currentEditorRpm = rpms.find((r) => r.id === selectedRpmId) ?? null;

  const handleRestoreVersion = async (verNum: number) => {
    if (!selectedRpmId || offlineMode) return;
    try {
      const res = await restoreRpmVersionApi(selectedRpmId, verNum);
      setRpms((prev) => prev.map((r) => (r.id === res.rpm.id ? res.rpm : r)));
      applyRpmToEditor(res.rpm);
      const updatedVers = await listRpmVersionsApi(selectedRpmId);
      setVersions(updatedVers);
      setTab('editor');
      setNotice(`Isi Salinan ${verNum} dikembalikan menjadi Salinan ${res.version.versionNumber}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulihkan salinan RPM.');
    }
  };

  const handleAddCurriculum = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const tps = splitLines(curTpLines);
    if (tps.length === 0) {
      setErrorMsg('Tambahkan minimal 1 Tujuan Pembelajaran (satu per baris).');
      return;
    }
    if (offlineMode) {
      setCurriculum((prev) => [
        {
          id: `prev-${Date.now()}`,
          subject: 'Bahasa Inggris',
          phase: 'Fase D',
          gradeLevel: curGrade,
          semester: curSemester,
          topic: curTopic,
          cpText: curCp,
          tpList: tps,
          linkedMaterialIds: [],
          updatedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setCurTopic('');
      setCurCp('');
      setCurTpLines('');
      return;
    }
    try {
      const item = await createCurriculumApi({
        subject: 'Bahasa Inggris',
        phase: 'Fase D',
        gradeLevel: curGrade,
        semester: curSemester,
        topic: curTopic,
        cpText: curCp,
        tpList: tps,
      });
      setCurriculum((prev) => [item, ...prev]);
      setCurTopic('');
      setCurCp('');
      setCurTpLines('');
      setNotice('Topik baru ditambahkan ke Bank CP & Tujuan Belajar.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah topik kurikulum.');
    }
  };

  const applyCurriculumToEditor = (item: CurriculumItemDto) => {
    setGradeLevel(item.gradeLevel);
    setSemester(item.semester);
    setContent((prev) => ({ ...prev, topic: item.topic, cpText: item.cpText }));
    setTpLines(item.tpList.join('\n'));
    setTab('editor');
    setNotice(`CP & ${item.tpList.length} Tujuan Belajar "${item.topic}" dimuat ke penyusun RPM.`);
  };

  const handleSaveEditCurriculum = async (itemId: string) => {
    setErrorMsg(null);
    const tps = splitLines(editCurTpLines);
    if (!editCurTopic.trim() || !editCurCp.trim() || tps.length === 0) {
      setErrorMsg('Lengkapi topik, CP, dan minimal 1 Tujuan Pembelajaran.');
      return;
    }
    const patch = {
      gradeLevel: editCurGrade,
      semester: editCurSemester,
      topic: editCurTopic.trim(),
      cpText: editCurCp.trim(),
      tpList: tps,
    };
    if (offlineMode) {
      setCurriculum((prev) =>
        prev.map((c) => (c.id === itemId ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c))
      );
      setEditingCurriculumId(null);
      setNotice(`Item kurikulum "${patch.topic}" diperbarui (Mode Contoh).`);
      return;
    }
    try {
      const updated = await updateCurriculumApi(itemId, patch);
      setCurriculum((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingCurriculumId(null);
      setNotice(`Item kurikulum "${updated.topic}" berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui item kurikulum.');
    }
  };

  const handleSaveEditTemplate = async (templateId: string) => {
    setErrorMsg(null);
    if (!editTplName.trim()) {
      setErrorMsg('Nama contoh referensi RPM wajib diisi.');
      return;
    }
    const existing = templates.find((t) => t.id === templateId);
    if (!existing) return;
    const updatedExcerpt = editTplExcerpt.trim();
    if (offlineMode) {
      setTemplates((prev) =>
        prev.map((t) =>
          t.id === templateId
            ? {
                ...t,
                name: editTplName.trim(),
                standardType: editTplStdType,
                description: editTplDesc.trim(),
                defaultContent: { ...t.defaultContent, referenceFileExcerpt: updatedExcerpt || undefined },
                updatedAt: new Date().toISOString(),
              }
            : t
        )
      );
      setEditingTemplateId(null);
      setNotice(`Contoh referensi "${editTplName.trim()}" diperbarui (Mode Contoh).`);
      return;
    }
    try {
      const updated = await updateRpmTemplateApi(templateId, {
        name: editTplName.trim(),
        standardType: editTplStdType,
        description: editTplDesc.trim(),
        defaultContent: {
          referenceFileExcerpt: updatedExcerpt || undefined,
        },
      });
      setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setEditingTemplateId(null);
      setNotice(`Contoh referensi "${updated.name}" berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui contoh referensi RPM.');
    }
  };

  const handleDeleteTemplate = async (tpl: RpmTemplateItem) => {
    if (!window.confirm(`Hapus contoh referensi "${tpl.name}"?`)) return;
    setErrorMsg(null);
    if (offlineMode) {
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      if (selectedTemplateId === tpl.id) setSelectedTemplateId('');
      setNotice(`Contoh referensi "${tpl.name}" dihapus (Mode Contoh).`);
      return;
    }
    try {
      await deleteRpmTemplateApi(tpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      if (selectedTemplateId === tpl.id) setSelectedTemplateId('');
      setNotice(`Contoh referensi "${tpl.name}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus contoh referensi RPM.');
    }
  };

  const activeSecondaryLabel =
    tab === 'explorer'
      ? `Daftar & Folder RPM (${rpms.length})`
      : tab === 'templates'
        ? `Contoh & Template RPM (${templates.length})`
        : tab === 'curriculum'
          ? `Bank CP & Tujuan Belajar (${curriculum.length})`
          : tab === 'versions'
            ? `Salinan Sebelumnya (${versions.length})`
            : null;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5 border-b border-[#E2D9C8]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-[#0D3B66]">
              Perangkat Pembelajaran
            </h1>
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowMoreTabs((v) => !v)}
              aria-expanded={showMoreTabs}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeSecondaryLabel
                  ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                  : 'border-[#E2D9C8] bg-white text-[#0D3B66] hover:bg-[#FAF8F5]'
              }`}
            >
              <Folder className="h-3.5 w-3.5 shrink-0" />
              <span>{activeSecondaryLabel ? `Arsip & Referensi: ${activeSecondaryLabel}` : 'Arsip & Referensi'}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </button>
            {showMoreTabs && (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-[#C4B7A0] bg-white p-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTab('explorer');
                    setShowMoreTabs(false);
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                    tab === 'explorer' ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]'
                  }`}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span>Daftar &amp; Folder RPM ({rpms.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('templates');
                    setShowMoreTabs(false);
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                    tab === 'templates' ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" />
                  <span>Contoh &amp; Template RPM ({templates.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('curriculum');
                    setShowMoreTabs(false);
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                    tab === 'curriculum' ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Bank CP &amp; Tujuan Belajar ({curriculum.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('versions');
                    setShowMoreTabs(false);
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold ${
                    tab === 'versions' ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]'
                  }`}
                >
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span>Salinan Sebelumnya ({versions.length})</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <nav
          aria-label="Menu Perangkat Pembelajaran"
          className="flex flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap"
        >
          <button
            type="button"
            title="Kalender Akademik (1 Tahun)"
            onClick={() => {
              setTab('calendar');
              setShowMoreTabs(false);
            }}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'calendar'
                ? 'border-[#0D3B66] text-[#0D3B66]'
                : 'border-transparent text-[#4B586B] hover:text-[#0D3B66]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>
              Kalender<span className="hidden @3xl:inline"> Akademik (1 Tahun)</span>
            </span>
          </button>
          <button
            type="button"
            title="Susun RPM"
            onClick={() => {
              setTab('editor');
              setShowMoreTabs(false);
            }}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'editor'
                ? 'border-[#0D3B66] text-[#0D3B66]'
                : 'border-transparent text-[#4B586B] hover:text-[#0D3B66]'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span>Susun RPM</span>
          </button>
          <button
            type="button"
            title="Pengolah Kata (Mode Word)"
            onClick={() => {
              if (!content.richDocumentHtml?.trim()) {
                const seedHtml = buildWordHtmlFromStructuredRpm({
                  rpmTitle: title,
                  subject: 'Bahasa Inggris',
                  gradeLevel,
                  semester,
                  content: builtContent,
                });
                setContent((p) => ({ ...p, editorMode: 'word_processor', richDocumentHtml: seedHtml }));
              }
              setTab('word');
              setShowMoreTabs(false);
            }}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'word'
                ? 'border-[#0D3B66] text-[#0D3B66]'
                : 'border-transparent text-[#7A5A12] hover:text-[#0D3B66]'
            }`}
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden @3xl:inline">Pengolah Kata (Mode Word)</span>
            <span className="@3xl:hidden">Mode Word</span>
          </button>
          <button
            type="button"
            title="LKM (Lembar Kerja)"
            onClick={() => {
              setTab('lkm');
              setShowMoreTabs(false);
            }}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'lkm'
                ? 'border-[#0D3B66] text-[#0D3B66]'
                : 'border-transparent text-[#4B586B] hover:text-[#0D3B66]'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5 shrink-0" />
            <span>
              LKM<span className="hidden @3xl:inline"> (Lembar Kerja)</span>
            </span>
          </button>
        </nav>
      </div>

      {offlineMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-4 py-2.5 text-xs text-[#7A5A12]">
          <span>
            Sedang memakai Mode Contoh Lokal karena sesi server belum aktif. Masuk ulang agar perubahan dan ekspor PDF/Word tersimpan ke server.
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/login"
              className="rounded-lg bg-[#0D3B66] px-3 py-1 font-semibold text-white hover:bg-[#092B4C]"
            >
              Masuk ke Akun Guru
            </a>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="cursor-pointer rounded-lg border border-[#C79A3A] bg-white px-3 py-1 font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
            >
              Coba Sambung Ulang
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#5F8F72]/40 bg-[#EFF7F1] px-4 py-2 text-xs font-medium text-[#2F5B40]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="shrink-0 cursor-pointer rounded p-0.5 text-[#2F5B40] hover:bg-[#5F8F72]/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-2 text-xs font-medium text-[#A61D2F]">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Tutup pesan kesalahan"
            className="shrink-0 cursor-pointer rounded p-0.5 text-[#A61D2F] hover:bg-[#D65A71]/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {tab === 'editor' && (
        <div className="grid gap-5 @4xl:grid-cols-12">
          {/* Left Panel: Structured RPM Editor */}
          <form onSubmit={handleSaveRpm} className="min-w-0 space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-4 sm:p-5 @4xl:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <select
                  aria-label="Pilih dokumen RPM"
                  value={selectedRpmId ?? '__new__'}
                  onChange={(e) => {
                    const found = rpms.find((r) => r.id === e.target.value);
                    if (found) applyRpmToEditor(found);
                    else handleCreateBlank();
                  }}
                  className="w-full min-w-0 flex-1 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
                >
                  <option value="__new__">+ Buat RPM Baru</option>
                  {rpms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} (Salinan {r.currentVersionNumber})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCreateBlank}
                  className="shrink-0 cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Plus className="mr-1 inline h-3.5 w-3.5" />
                  Baru
                </button>
                <button
                  type="button"
                  onClick={() => void handleGenerateAiDraft()}
                  disabled={draftingAi}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3 py-2 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2] disabled:opacity-55"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{draftingAi ? 'Menyusun...' : 'Susun Draf Otomatis'}</span>
                </button>
              </div>
              {selectedRpmId && (
                <button
                  type="button"
                  onClick={handleSoftDelete}
                  aria-label="Pindahkan ke Tempat Sampah"
                  className="shrink-0 cursor-pointer rounded-xl border border-[#D65A71]/40 px-2.5 py-2 text-xs font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {currentEditorRpm && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4B586B]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFolderId(currentEditorRpm.folderId ?? null);
                    setTab('explorer');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-0.5 font-medium text-[#4B586B] hover:text-[#0D3B66]"
                >
                  <Folder className="h-3 w-3 text-[#C79A3A]" />
                  <span>Lokasi: {getFolderPathLabel(currentEditorRpm.folderId, folders, 'Semua Dokumen RPM')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMoveRpmTarget(currentEditorRpm)}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#0D3B66] hover:underline"
                >
                  <FolderInput className="h-3 w-3" />
                  <span>Pindah Folder</span>
                </button>
              </div>
            )}

            <div className="grid gap-3 @xl:grid-cols-2">
              <div className="min-w-0 @xl:col-span-2">
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-title">
                  Judul Dokumen RPM
                </label>
                <input
                  id="rpm-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs focus:border-[#0D3B66] focus:outline-none"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-std">
                  Format Dokumen
                </label>
                <select
                  id="rpm-std"
                  value={standardType}
                  onChange={(e) => setStandardType(e.target.value as 'standardized' | 'custom')}
                  className="mt-1 w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                >
                  <option value="standardized">Format Standar Kurikulum</option>
                  <option value="custom">Format Bebas</option>
                </select>
              </div>

              <div className="grid min-w-0 grid-cols-3 gap-2">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-grade">
                    Kelas
                  </label>
                  <select
                    id="rpm-grade"
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value as '7' | '8' | '9')}
                    className="mt-1 w-full min-w-0 rounded-xl border border-[#C4B7A0] px-2 py-2 text-xs"
                  >
                    <option value="7">7</option>
                    <option value="8">8</option>
                    <option value="9">9</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-sem">
                    Smt
                  </label>
                  <select
                    id="rpm-sem"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as '1' | '2')}
                    className="mt-1 w-full min-w-0 rounded-xl border border-[#C4B7A0] px-2 py-2 text-xs"
                  >
                    <option value="1">1</option>
                    <option value="2">2</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-rombel">
                    Rombel
                  </label>
                  <input
                    id="rpm-rombel"
                    value={content.className}
                    onChange={(e) => setContent((p) => ({ ...p, className: e.target.value }))}
                    className="mt-1 w-full min-w-0 rounded-xl border border-[#C4B7A0] px-2 py-2 text-xs"
                  />
                </div>
              </div>

              {classes.length > 0 && (
                <div className="min-w-0 @xl:col-span-2">
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-linked-class">
                    Hubungkan ke Kelas &amp; Tahun Ajaran
                  </label>
                  <select
                    id="rpm-linked-class"
                    value={classes.find((c) => c.name === content.className)?.id ?? ''}
                    onChange={(e) => {
                      const cls = classes.find((c) => c.id === e.target.value);
                      if (!cls) return;
                      const yr = academicYears.find((y) => y.id === cls.academicYearId);
                      const gl = cls.gradeLevel === '7' || cls.gradeLevel === '8' || cls.gradeLevel === '9' ? cls.gradeLevel : gradeLevel;
                      setGradeLevel(gl);
                      if (yr) setSemester(yr.semester);
                      setContent((p) => ({
                        ...p,
                        className: cls.name,
                        academicYear: yr?.label ?? p.academicYear,
                        semester: yr?.semester ?? p.semester,
                      }));
                    }}
                    className="mt-1 w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#0D3B66]"
                  >
                    <option value="">Pilih Kelas agar Tahun Ajaran ikut sinkron...</option>
                    {classes.map((cls) => {
                      const yr = academicYears.find((y) => y.id === cls.academicYearId);
                      return (
                        <option key={cls.id} value={cls.id}>
                          Kelas {cls.name} (Tingkat {cls.gradeLevel} | {yr ? `${yr.label} Sem ${yr.semester}` : 'Tahun Aktif'})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            {activeCalendarSlot && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#5F8F72]/40 bg-[#EAF4EE] px-3 py-2 text-xs text-[#2B593F]">
                <span>Menyusun RPM langsung dari slot Kalender Akademik. Saat disimpan, RPM otomatis tertaut ke jadwal pertemuan tersebut.</span>
                <button
                  type="button"
                  onClick={() => setActiveCalendarSlot(null)}
                  className="cursor-pointer font-semibold underline"
                >
                  Lepas Tautan
                </button>
              </div>
            )}

            {/* Meeting Count (1 Ideal vs Multi-Meeting) */}
            <div className="space-y-2.5 border-t border-[#ECE4D6] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0D3B66]">Jumlah Pertemuan &amp; Alokasi Waktu</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => syncMeetingCount(1)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      (content.meetingCount ?? 1) === 1
                        ? 'bg-[#0D3B66] text-white'
                        : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
                    }`}
                  >
                    1 Pertemuan (Ideal)
                  </button>
                  <button
                    type="button"
                    onClick={() => syncMeetingCount(Math.max(2, content.meetingCount ?? 2))}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      (content.meetingCount ?? 1) > 1
                        ? 'bg-[#0D3B66] text-white'
                        : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
                    }`}
                  >
                    Beberapa Pertemuan (2+)
                  </button>
                </div>
              </div>
              <div className="grid gap-2 @xl:grid-cols-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-[#4B586B]" htmlFor="rpm-meeting-count">
                    Banyak Pertemuan
                  </label>
                  <input
                    id="rpm-meeting-count"
                    type="number"
                    min={1}
                    max={12}
                    value={content.meetingCount ?? 1}
                    onChange={(e) => syncMeetingCount(Number(e.target.value) || 1)}
                    className="font-mono-code mt-1 w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-[#4B586B]" htmlFor="rpm-meeting-range">
                    Label Pertemuan (opsional)
                  </label>
                  <input
                    id="rpm-meeting-range"
                    type="text"
                    value={content.meetingRangeLabel ?? ''}
                    onChange={(e) => setContent((p) => ({ ...p, meetingRangeLabel: e.target.value }))}
                    placeholder="Mis. Pertemuan 1 atau 3-4"
                    className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-[#4B586B]" htmlFor="rpm-duration-min">
                    Total Durasi (menit)
                  </label>
                  <input
                    id="rpm-duration-min"
                    type="number"
                    min={20}
                    max={480}
                    value={content.durationMinutes}
                    onChange={(e) => setContent((p) => ({ ...p, durationMinutes: Number(e.target.value) || 80 }))}
                    className="font-mono-code mt-1 w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              {(content.meetingCount ?? 1) > 1 && (
                <div className="space-y-2 border-t border-[#E2D9C8] pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#0D3B66]">
                      Rincian Skenario per Pertemuan ({content.meetingCount} pertemuan)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMultiMeetingEditor((v) => !v)}
                      className="cursor-pointer text-[11px] font-semibold text-[#0D3B66] underline"
                    >
                      {showMultiMeetingEditor ? 'Sembunyikan' : 'Buka Rincian'}
                    </button>
                  </div>
                  {showMultiMeetingEditor &&
                    (content.meetingScenarios ?? []).map((sc, idx) => (
                      <div key={sc.meetingNumber} className="space-y-1.5 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] p-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#F6E8D2] px-2 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                            Pertemuan {sc.meetingNumber}
                          </span>
                          <input
                            type="text"
                            value={sc.focusTitle ?? ''}
                            onChange={(e) =>
                              setContent((p) => ({
                                ...p,
                                meetingScenarios: (p.meetingScenarios ?? []).map((item, i) =>
                                  i === idx ? { ...item, focusTitle: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder={`Fokus Pertemuan ${sc.meetingNumber}`}
                            className="min-w-0 flex-1 rounded-md border border-[#C4B7A0] bg-white px-2 py-1 text-xs font-semibold text-[#0D3B66]"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={(sc.core ?? []).join('\n')}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              meetingScenarios: (p.meetingScenarios ?? []).map((item, i) =>
                                i === idx ? { ...item, core: splitLines(e.target.value) } : item
                              ),
                            }))
                          }
                          placeholder="Aktivitas inti pertemuan ini (1 baris per langkah)..."
                          className="w-full rounded-md border border-[#C4B7A0] bg-white p-1.5 text-xs"
                        />
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Progressive Disclosure: Format & Susunan Bagian RPM (Modular), Acuan Draf & Dimensi Profil */}
            <div className="border-t border-[#ECE4D6] pt-3">
              <button
                type="button"
                onClick={() => setShowRpmOptions((v) => !v)}
                aria-expanded={showRpmOptions}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2 text-left text-xs font-semibold text-[#0D3B66] hover:bg-[#F6E8D2]/50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <LayoutTemplate className="h-3.5 w-3.5 text-[#C79A3A]" />
                  <span>Format &amp; Susunan Bagian RPM (Modular) &amp; Acuan Draf</span>
                </span>
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${showRpmOptions ? 'rotate-180' : ''}`} />
              </button>

              {showRpmOptions && (
                <div className="mt-3 space-y-3 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
                  {templates.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-2.5 text-xs">
                      <label htmlFor="rpm-ai-tpl" className="font-semibold text-[#0D3B66]">
                        Acuan Format Draf Otomatis:
                      </label>
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <select
                          id="rpm-ai-tpl"
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="w-full min-w-0 flex-1 truncate rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs text-[#0D3B66]"
                        >
                          <option value="">Format Standar Bawaan</option>
                          {templates.map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setTplName(title ? `Acuan: ${title}` : '');
                            setShowNewTplForm(true);
                            setTab('templates');
                          }}
                          className="shrink-0 cursor-pointer font-semibold text-[#7A5A12] underline"
                        >
                          Simpan Jadi Acuan
                        </button>
                      </div>
                    </div>
                  )}

                  {aiCitations.length > 0 && (
                    <div className="rounded-lg border border-[#5F8F72]/35 bg-[#EAF4EE] p-2.5 text-xs">
                      <div className="font-bold text-[#2B593F]">Sumber Bahan Ajar yang Dikutip</div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {aiCitations.map((cit) => (
                          <span
                            key={cit.materialId}
                            className="inline-flex items-center whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                          >
                            {cit.title}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0D3B66]">Susunan Bagian RPM</span>
                      <button
                        type="button"
                        onClick={() => setShowModularConfig((v) => !v)}
                        className="cursor-pointer text-[11px] font-semibold text-[#0D3B66] underline"
                      >
                        {showModularConfig ? 'Tutup Pengaturan Bagian' : 'Atur Judul, Urutan & Isi Bagian'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyLayoutPreset('deep_learning_full')}
                        className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                          (content.layoutPreset ?? 'deep_learning_full') === 'deep_learning_full'
                            ? 'bg-[#0D3B66] text-white'
                            : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
                        }`}
                      >
                        Lengkap (Kurikulum)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyLayoutPreset('compact_lesson_plan')}
                        className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                          content.layoutPreset === 'compact_lesson_plan'
                            ? 'bg-[#0D3B66] text-white'
                            : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
                        }`}
                      >
                        Ringkas (Materi, Tujuan, Skenario &amp; LKM)
                      </button>
                      <button
                        type="button"
                        onClick={() => applyLayoutPreset('custom_modular')}
                        className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                          content.layoutPreset === 'custom_modular'
                            ? 'bg-[#0D3B66] text-white'
                            : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
                        }`}
                      >
                        Bebas Atur Sendiri
                      </button>
                    </div>

                    {showModularConfig && (
                      <div className="space-y-2 border-t border-[#E2D9C8] pt-2.5">
                        {effectiveBlocks.map((blk, idx) => (
                          <div key={blk.id} className="space-y-1.5 rounded-lg border border-[#E2D9C8] bg-white p-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="checkbox"
                                aria-label={`Aktifkan bagian ${blk.title}`}
                                checked={blk.enabled}
                                onChange={(e) => updateSectionBlock(idx, { enabled: e.target.checked })}
                              />
                              <input
                                type="text"
                                value={blk.title}
                                onChange={(e) => updateSectionBlock(idx, { title: e.target.value })}
                                className="min-w-0 flex-1 rounded-md border border-[#C4B7A0] px-2 py-1 text-xs font-semibold text-[#0D3B66]"
                              />
                              <button
                                type="button"
                                onClick={() => moveSectionBlock(idx, -1)}
                                disabled={idx === 0}
                                aria-label="Naikkan bagian"
                                className="cursor-pointer rounded border border-[#E2D9C8] p-1 text-[#0D3B66] disabled:opacity-40"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveSectionBlock(idx, 1)}
                                disabled={idx === effectiveBlocks.length - 1}
                                aria-label="Turunkan bagian"
                                className="cursor-pointer rounded border border-[#E2D9C8] p-1 text-[#0D3B66] disabled:opacity-40"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              {blk.key === 'custom' && (
                                <button
                                  type="button"
                                  onClick={() => removeSectionBlock(idx)}
                                  aria-label="Hapus bagian tambahan"
                                  className="cursor-pointer rounded border border-[#D65A71]/40 p-1 text-[#A61D2F]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            {blk.key === 'custom' && (
                              <textarea
                                rows={2}
                                value={blk.customBody ?? ''}
                                onChange={(e) => updateSectionBlock(idx, { customBody: e.target.value })}
                                placeholder="Isi catatan atau bagian khusus..."
                                className="w-full rounded-md border border-[#C4B7A0] p-1.5 text-xs"
                              />
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={addCustomSectionBlock}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#0D3B66] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Tambah Bagian Khusus Baru</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-[#E2D9C8] pt-2.5">
                    <div className="mb-1 text-xs font-semibold text-[#0D3B66]">Dimensi Profil Lulusan</div>
                    <div className="flex flex-wrap gap-1.5">
                      {GRADUATE_DIMENSIONS.map((dim) => {
                        const active = content.graduateProfileDimensions.includes(dim);
                        return (
                          <button
                            key={dim}
                            type="button"
                            onClick={() => toggleDimension(dim)}
                            className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              active ? 'bg-[#0D3B66] text-white' : 'border border-[#E2D9C8] bg-white text-[#4B586B]'
                            }`}
                          >
                            {dim}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#ECE4D6] pt-3">
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-topic">
                Topik &amp; Materi Pembelajaran Inti
              </label>
              <input
                id="rpm-topic"
                type="text"
                value={content.topic}
                onChange={(e) => setContent((p) => ({ ...p, topic: e.target.value }))}
                placeholder="Mis. Descriptive Text: Historical Places in Banten"
                className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs focus:border-[#0D3B66] focus:outline-none"
              />
              <textarea
                aria-label="Ringkasan Materi Pembelajaran"
                rows={2}
                value={content.learningMaterials}
                onChange={(e) => setContent((p) => ({ ...p, learningMaterials: e.target.value }))}
                placeholder="Ringkasan materi ajar, tata bahasa, dan kosakata inti..."
                className="mt-1.5 w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs focus:border-[#0D3B66] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-cp">
                Capaian Pembelajaran (CP)
              </label>
              <textarea
                id="rpm-cp"
                rows={2}
                value={content.cpText}
                onChange={(e) => setContent((p) => ({ ...p, cpText: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs focus:border-[#0D3B66] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-tp">
                Tujuan Pembelajaran (1 baris per poin)
              </label>
              <textarea
                id="rpm-tp"
                rows={2}
                value={tpLines}
                onChange={(e) => setTpLines(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs focus:border-[#0D3B66] focus:outline-none"
              />
            </div>

            <div className="space-y-2.5 border-t border-[#ECE4D6] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0D3B66]">Pengalaman Belajar (Pembuka / Inti / Penutup)</span>
                <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]">
                  Total: {stageTotalMinutes} / {content.durationMinutes} mnt
                </span>
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B586B]">
                  <span>1. Pembuka (1 baris per aktivitas)</span>
                  <input
                    type="number"
                    aria-label="Menit Pembuka"
                    value={content.learningExperience.opening.durationMinutes}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        learningExperience: {
                          ...p.learningExperience,
                          opening: { ...p.learningExperience.opening, durationMinutes: Number(e.target.value) || 0 },
                        },
                      }))
                    }
                    className="font-mono-code w-16 rounded border border-[#C4B7A0] bg-white px-1.5 py-0.5 text-right text-[11px]"
                  />
                </div>
                <textarea
                  rows={2}
                  value={openingLines}
                  onChange={(e) => setOpeningLines(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-white p-2 text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B586B]">
                  <span>2. Inti (1 baris per aktivitas)</span>
                  <input
                    type="number"
                    aria-label="Menit Inti"
                    value={content.learningExperience.core.durationMinutes}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        learningExperience: {
                          ...p.learningExperience,
                          core: { ...p.learningExperience.core, durationMinutes: Number(e.target.value) || 0 },
                        },
                      }))
                    }
                    className="font-mono-code w-16 rounded border border-[#C4B7A0] bg-white px-1.5 py-0.5 text-right text-[11px]"
                  />
                </div>
                <textarea
                  rows={3}
                  value={coreLines}
                  onChange={(e) => setCoreLines(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-white p-2 text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#4B586B]">
                  <span>3. Penutup (1 baris per aktivitas)</span>
                  <input
                    type="number"
                    aria-label="Menit Penutup"
                    value={content.learningExperience.closing.durationMinutes}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        learningExperience: {
                          ...p.learningExperience,
                          closing: { ...p.learningExperience.closing, durationMinutes: Number(e.target.value) || 0 },
                        },
                      }))
                    }
                    className="font-mono-code w-16 rounded border border-[#C4B7A0] bg-white px-1.5 py-0.5 text-right text-[11px]"
                  />
                </div>
                <textarea
                  rows={2}
                  value={closingLines}
                  onChange={(e) => setClosingLines(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#C4B7A0] bg-white p-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="rpm-assess">
                Rencana Asesmen Pembelajaran
              </label>
              <textarea
                id="rpm-assess"
                rows={2}
                value={content.assessmentPlan}
                onChange={(e) => setContent((p) => ({ ...p, assessmentPlan: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs focus:border-[#0D3B66] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#0D3B66]">
                <input
                  type="checkbox"
                  checked={content.includeLetterhead}
                  onChange={(e) => setContent((p) => ({ ...p, includeLetterhead: e.target.checked }))}
                />
                <span>Sertakan Kop Resmi SMP Negeri 4 Kota Serang</span>
              </label>
              <input
                type="text"
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="Catatan versi..."
                className="min-w-0 max-w-full flex-1 basis-[180px] rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D9C8] pt-3">
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
              >
                <Save className="mr-1.5 inline h-3.5 w-3.5" />
                {selectedRpmId ? 'Simpan Salinan Baru' : 'Simpan Dokumen RPM'}
              </button>

              {selectedRpmId && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={duplicateClass}
                    onChange={(e) => setDuplicateClass(e.target.value)}
                    placeholder="8B"
                    className="w-14 rounded-lg border border-[#C4B7A0] px-2 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    className="cursor-pointer rounded-xl border border-[#0D3B66] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
                  >
                    <Copy className="mr-1 inline h-3.5 w-3.5" />
                    Salin ke Kelas
                  </button>
                </div>
              )}
            </div>
          </form>

          {/* Right Panel: Live A4 Branded Print Preview */}
          <div className="min-w-0 space-y-3 @4xl:col-span-6">
            <div className="space-y-2.5 rounded-2xl border border-[#E2D9C8] bg-white px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0D3B66]">Pratinjau Kertas A4 &amp; Unduh Dokumen</span>
                <div className="flex flex-wrap gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewDocPart('rpm')}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      previewDocPart === 'rpm' ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66]'
                    }`}
                  >
                    RPM Saja
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDocPart('lkm')}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      previewDocPart === 'lkm' ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66]'
                    }`}
                  >
                    LKM Saja
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDocPart('combined')}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      previewDocPart === 'combined' ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66]'
                    }`}
                  >
                    RPM + LKM
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedRpmId && !offlineMode ? (
                  <>
                    <a
                      href={getRpmExportUrl(selectedRpmId, 'pdf', content.includeLetterhead, previewDocPart)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unduh PDF ({previewDocPart === 'rpm' ? 'RPM' : previewDocPart === 'lkm' ? 'LKM' : 'RPM + LKM'})
                    </a>
                    <a
                      href={getRpmExportUrl(selectedRpmId, 'docx', content.includeLetterhead, previewDocPart)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3 py-1.5 text-xs font-semibold text-[#7A5A12]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unduh Word
                    </a>
                    <a
                      href={getRpmExportUrl(selectedRpmId, 'html', content.includeLetterhead, previewDocPart)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E2D9C8] px-3 py-1.5 text-xs font-semibold text-[#0D3B66]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Buka Siap Cetak
                    </a>
                  </>
                ) : (
                  <span className="text-[11px] text-[#6E7A8A]">Simpan RPM saat tersambung ke server untuk mengunduh PDF atau Word.</span>
                )}
              </div>
            </div>

            <div className="min-w-0 overflow-hidden break-words rounded-2xl border border-[#E2D9C8] bg-white p-5 sm:p-7 shadow-sm">
              {content.includeLetterhead && (
                <div className="mb-5">
                  <div className="flex items-center gap-3">
                    <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-12 w-12 shrink-0 object-contain" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold tracking-wider text-[#4B586B]">
                        PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN
                      </div>
                      <div className="font-display text-lg font-bold text-[#0D3B66]">{content.schoolName}</div>
                      <div className="text-xs font-semibold text-[#7A5A12]">Penyusun: {content.teacherName}</div>
                    </div>
                  </div>
                  <div className="mt-3 border-t-2 border-[#0D3B66]" />
                  <div className="mt-0.5 border-t border-[#C79A3A]" />
                </div>
              )}

              {previewDocPart !== 'lkm' && (
                <>
                  <div className="font-display text-base font-bold text-[#0D3B66]">{title}</div>
                  <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#4B586B]">
                    <span>Bahasa Inggris</span>
                    <span>|</span>
                    <span>
                      {content.phase} / Kelas {gradeLevel} ({content.className}) / Semester {semester}
                    </span>
                    <span>|</span>
                    <span>
                      {content.meetingCount ?? 1} Pertemuan{content.meetingRangeLabel ? ` (${content.meetingRangeLabel})` : ''}
                    </span>
                    <span>|</span>
                    <span className="font-mono-code">{content.durationMinutes} menit</span>
                  </div>

                  <div className="mt-4 space-y-3 text-xs text-[#1E293B]">
                    {effectiveBlocks
                      .filter((blk) => blk.enabled)
                      .map((blk, blockIndex) => {
                        const letter = String.fromCharCode(65 + blockIndex);
                        return (
                          <div key={blk.id}>
                            <div className="rounded bg-[#F6E8D2] px-2.5 py-1 font-display font-bold text-[#0D3B66]">
                              {letter}. {blk.title}
                            </div>
                            {blk.key === 'identity' && (
                              <div className="mt-1.5 grid gap-1 text-[#4B586B] sm:grid-cols-2">
                                <div>Sekolah: {content.schoolName}</div>
                                <div>Penyusun: {content.teacherName}</div>
                                <div>Topik: {content.topic || '-'}</div>
                                <div>
                                  Alokasi: {content.meetingCount ?? 1} pertemuan ({content.durationMinutes} menit)
                                </div>
                              </div>
                            )}
                            {blk.key === 'student_profile' && (
                              <div className="mt-1.5 space-y-1 text-[#4B586B]">
                                <p>{content.studentCharacteristics || '-'}</p>
                                {content.graduateProfileDimensions.length > 0 && (
                                  <p>Dimensi Profil: {content.graduateProfileDimensions.join(', ')}</p>
                                )}
                              </div>
                            )}
                            {blk.key === 'cp_tp' && (
                              <div className="mt-1.5">
                                <p className="text-[#4B586B]">{content.cpText || '-'}</p>
                                <ol className="mt-1.5 list-decimal space-y-1 pl-5">
                                  {builtContent.tpList.map((tp, idx) => (
                                    <li key={idx}>{tp}</li>
                                  ))}
                                </ol>
                              </div>
                            )}
                            {blk.key === 'materials' && (
                              <p className="mt-1.5 whitespace-pre-line text-[#4B586B]">
                                {content.learningMaterials || '-'}
                              </p>
                            )}
                            {blk.key === 'pedagogy' && (
                              <div className="mt-1.5 space-y-1 text-[#4B586B]">
                                <p>Praktik Pedagogis: {content.pedagogicalPractice || '-'}</p>
                                <p>Kemitraan Belajar: {content.learningPartnership || '-'}</p>
                                <p>Lingkungan Belajar: {content.learningEnvironment || '-'}</p>
                                <p>Pemanfaatan Digital: {content.digitalTechnology || '-'}</p>
                              </div>
                            )}
                            {blk.key === 'scenario' && (
                              <div className="mt-2 space-y-2">
                                <div className="text-[11px] font-semibold text-[#4B586B]">
                                  Total Pengalaman Belajar: {stageTotalMinutes} menit
                                </div>
                                <div className="rounded-lg border border-[#E2D9C8] p-2.5">
                                  <div className="font-semibold text-[#0D3B66]">
                                    1. Pembuka ({builtContent.learningExperience.opening.durationMinutes} menit)
                                  </div>
                                  <ul className="mt-1 list-disc pl-4 text-[#4B586B]">
                                    {builtContent.learningExperience.opening.activities.map((a, i) => (
                                      <li key={i}>{a}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div className="rounded-lg border border-[#E2D9C8] p-2.5">
                                  <div className="font-semibold text-[#0D3B66]">
                                    2. Inti ({builtContent.learningExperience.core.durationMinutes} menit)
                                  </div>
                                  <ul className="mt-1 list-disc pl-4 text-[#4B586B]">
                                    {builtContent.learningExperience.core.activities.map((a, i) => (
                                      <li key={i}>{a}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div className="rounded-lg border border-[#E2D9C8] p-2.5">
                                  <div className="font-semibold text-[#0D3B66]">
                                    3. Penutup ({builtContent.learningExperience.closing.durationMinutes} menit)
                                  </div>
                                  <ul className="mt-1 list-disc pl-4 text-[#4B586B]">
                                    {builtContent.learningExperience.closing.activities.map((a, i) => (
                                      <li key={i}>{a}</li>
                                    ))}
                                  </ul>
                                </div>
                                {(content.meetingCount ?? 1) > 1 && (content.meetingScenarios ?? []).length > 0 && (
                                  <div className="space-y-1.5 rounded-lg border border-dashed border-[#C79A3A] bg-[#FEF6E2]/50 p-2.5">
                                    <div className="font-semibold text-[#7A5A12]">
                                      Rincian per Pertemuan ({content.meetingCount} pertemuan):
                                    </div>
                                    {(content.meetingScenarios ?? []).map((sc) => (
                                      <div key={sc.meetingNumber} className="text-[#4B586B]">
                                        <span className="font-semibold text-[#0D3B66]">
                                          Pertemuan {sc.meetingNumber}
                                          {sc.date ? ` (${sc.date})` : ''}: {sc.focusTitle}
                                        </span>
                                        {sc.core && sc.core.length > 0 && (
                                          <ul className="mt-0.5 list-disc pl-4">
                                            {sc.core.map((step, sIdx) => (
                                              <li key={sIdx}>{step}</li>
                                            ))}
                                          </ul>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                            {blk.key === 'assessment' && (
                              <p className="mt-1.5 text-[#4B586B]">{content.assessmentPlan || '-'}</p>
                            )}
                            {blk.key === 'reflection' && (
                              <div className="mt-1.5 space-y-1 text-[#4B586B]">
                                <p>{content.reflection || '-'}</p>
                                {content.resources.length > 0 && <p>Sumber: {content.resources.join('; ')}</p>}
                              </div>
                            )}
                            {blk.key === 'worksheet' && (
                              <p className="mt-1.5 text-[#4B586B]">
                                LKM terlampir: {builtContent.worksheet?.title || `LKM - ${content.topic}`} (dapat diedit &amp; dicetak terpisah di tab LKM atau mode RPM + LKM).
                              </p>
                            )}
                            {blk.key === 'custom' && (
                              <p className="mt-1.5 whitespace-pre-line text-[#4B586B]">{blk.customBody || '-'}</p>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </>
              )}

              {(previewDocPart === 'lkm' || previewDocPart === 'combined') && (() => {
                const ws =
                  builtContent.worksheet ??
                  buildAutoWorksheetFromRpm({
                    rpmTitle: title,
                    subject: 'Bahasa Inggris',
                    gradeLevel,
                    semester,
                    content: builtContent,
                  });
                return (
                  <div className={previewDocPart === 'combined' ? 'mt-6 border-t-2 border-dashed border-[#C79A3A] pt-5' : ''}>
                    <div className="font-display text-base font-bold text-[#0D3B66]">
                      {ws.title || `Lembar Kerja Murid (LKM) - ${content.topic}`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#4B586B]">
                      {ws.subtitle || `Bahasa Inggris | Kelas ${gradeLevel} (${content.className}) | Semester ${semester}`}
                    </div>
                    <div className="mt-2.5 grid gap-1.5 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] p-2.5 text-[11px] sm:grid-cols-2">
                      {(ws.studentIdentityFields ?? ['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal']).map((fld, idx) => (
                        <div key={idx} className="text-[#4B586B]">
                          {fld}: ____________________
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 space-y-2.5 text-xs text-[#1E293B]">
                      <div>
                        <div className="rounded bg-[#F6E8D2] px-2 py-0.5 font-display font-bold text-[#0D3B66]">
                          Materi Inti &amp; Petunjuk LKM
                        </div>
                        <p className="mt-1 text-[#4B586B]">{ws.materialSummary || content.learningMaterials || '-'}</p>
                        {ws.instructions && <p className="mt-1 font-medium text-[#0D3B66]">{ws.instructions}</p>}
                      </div>
                      {(ws.activities ?? []).map((act, idx) => (
                        <div key={act.id || idx} className="rounded-lg border border-[#E2D9C8] p-2.5">
                          <div className="font-semibold text-[#0D3B66]">{act.title}</div>
                          {act.instruction && <p className="mt-0.5 text-[#4B586B]">{act.instruction}</p>}
                          {(act.prompts ?? []).length > 0 && (
                            <ul className="mt-1.5 space-y-1 text-[11px] text-[#4B586B]">
                              {(act.prompts ?? []).map((pr, pIdx) => (
                                <li key={pIdx}>{pr}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                      {(ws.reflectionPrompts ?? []).length > 0 && (
                        <div className="rounded-lg border border-[#5F8F72]/35 bg-[#EAF4EE]/40 p-2.5">
                          <div className="font-semibold text-[#2B593F]">Refleksi Murid</div>
                          <ol className="mt-1 list-decimal space-y-1 pl-4 text-[#4B586B]">
                            {(ws.reflectionPrompts ?? []).map((rp, rIdx) => (
                              <li key={rIdx}>{rp}</li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {tab === 'calendar' && (
        <AcademicCalendarPanel
          calendars={calendars}
          setCalendars={setCalendars}
          academicYears={academicYears}
          rpms={rpms}
          offlineMode={offlineMode}
          onCreateOrOpenRpmForSlot={handleCreateOrOpenRpmForSlot}
          onNotice={(msg) => {
            setErrorMsg(null);
            setNotice(msg);
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {tab === 'lkm' && (
        <WorksheetBuilderPanel
          rpmId={selectedRpmId}
          rpmTitle={title}
          subject="Bahasa Inggris"
          gradeLevel={gradeLevel}
          semester={semester}
          content={builtContent}
          classes={classes}
          offlineMode={offlineMode}
          onChangeWorksheet={(nextWs) => setContent((prev) => ({ ...prev, worksheet: nextWs }))}
          onSaveRpmWithWorksheet={async () => {
            await saveRpmInternal({
              ...builtContent,
              worksheet:
                builtContent.worksheet ??
                buildAutoWorksheetFromRpm({
                  rpmTitle: title,
                  subject: 'Bahasa Inggris',
                  gradeLevel,
                  semester,
                  content: builtContent,
                }),
            });
          }}
          onOpenInWordMode={() => {
            const lkmHtml = buildWordHtmlFromStructuredRpm({
              rpmTitle: title,
              subject: 'Bahasa Inggris',
              gradeLevel,
              semester,
              content: builtContent,
              lkmOnly: true,
            });
            setContent((prev) => ({
              ...prev,
              editorMode: 'word_processor',
              richDocumentHtml: lkmHtml,
            }));
            setTab('word');
            setNotice('LKM dimuat ke Pengolah Kata (Mode Word) siap diedit bebas.');
          }}
          onNotice={(msg) => {
            setErrorMsg(null);
            setNotice(msg);
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {tab === 'word' && (
        <WordProcessorEditor
          rpmId={selectedRpmId}
          rpmTitle={title}
          subject="Bahasa Inggris"
          gradeLevel={gradeLevel}
          semester={semester}
          content={builtContent}
          offlineMode={offlineMode}
          onChangeTitle={setTitle}
          onChangeRichDoc={(html, richMeta) =>
            setContent((prev) => ({
              ...prev,
              editorMode: 'word_processor',
              richDocumentHtml: html,
              richDocumentMeta: richMeta,
            }))
          }
          onToggleLetterhead={(val) => setContent((prev) => ({ ...prev, includeLetterhead: val }))}
          onSaveWordDocument={async (html, richMeta) => {
            await saveRpmInternal({
              ...builtContent,
              editorMode: 'word_processor',
              richDocumentHtml: html,
              richDocumentMeta: richMeta,
            });
          }}
          onNotice={(msg) => {
            setErrorMsg(null);
            setNotice(msg);
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {tab === 'templates' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-5">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-bold text-[#0D3B66]">
                Tempat Menyimpan Contoh &amp; Format Resmi RPM Terbaru
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#4B586B]">
                Simpan contoh format RPM resmi terbaru (misalnya Pembelajaran Mendalam Kemendikdasmen 2025/2026 atau contoh dari MGMP) di halaman ini. Ibu dapat memakainya kapan saja atau menjadikannya acuan saat menekan tombol <strong>Susun Draf Otomatis</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewTplForm((v) => !v)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
            >
              <Plus className="h-4 w-4" />
              <span>{showNewTplForm ? 'Tutup Form Acuan' : 'Simpan Contoh Baru'}</span>
            </button>
          </div>

          {showNewTplForm && (
            <form onSubmit={handleSaveAsTemplate} className="space-y-3 rounded-2xl border border-[#0D3B66]/25 bg-white p-5">
              <h3 className="font-display text-base font-bold text-[#0D3B66]">
                Simpan Contoh Referensi &amp; Lampirkan File PDF / Word
              </h3>
              <p className="text-xs text-[#4B586B]">
                Ibu bisa menyimpan isi penyusun RPM saat ini sekaligus menyematkan dokumen resmi (format PDF atau Word .docx) agar selalu mudah dibuka dan dijadikan acuan.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Nama contoh referensi (mis. RPM Pembelajaran Mendalam 2026)"
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={tplDesc}
                  onChange={(e) => setTplDesc(e.target.value)}
                  placeholder="Catatan singkat kapan acuan ini dipakai..."
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setTplDropActive(true);
                }}
                onDragLeave={() => setTplDropActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setTplDropActive(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  void handleSelectTplRefFile(dropped);
                }}
                className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                  tplDropActive ? 'border-[#0D3B66] bg-[#EBF3FA]' : 'border-[#C4B7A0] bg-[#FAF8F5]'
                }`}
              >
                <input
                  ref={tplFileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    void handleSelectTplRefFile(f);
                    e.target.value = '';
                  }}
                />
                <Upload className="mx-auto h-5 w-5 text-[#0D3B66]" />
                <div className="mt-1.5 text-xs font-semibold text-[#0D3B66]">
                  Lampirkan File Referensi Resmi (PDF atau Word .docx)
                </div>
                <p className="mt-0.5 text-[11px] text-[#4B586B]">
                  Tarik dan lepaskan file ke kotak ini, atau pilih file dari komputer.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => tplFileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#0D3B66]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>{tplRefFile ? 'Ganti File Lampiran' : 'Pilih File PDF / Word'}</span>
                  </button>
                  {tplRefFile && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF4EE] px-3 py-1 text-[11px] font-semibold text-[#2B593F]">
                      <span>{tplRefFile.name}</span>
                      <button
                        type="button"
                        onClick={() => setTplRefFile(null)}
                        aria-label="Hapus file lampiran"
                        className="cursor-pointer rounded-full p-0.5 hover:bg-black/10"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0D3B66]" htmlFor="tpl-ref-excerpt">
                  Ringkasan / Kutipan Isi File Referensi (Opsional)
                </label>
                <textarea
                  id="tpl-ref-excerpt"
                  rows={2}
                  value={tplRefExcerpt}
                  onChange={(e) => setTplRefExcerpt(e.target.value)}
                  placeholder="Salin poin penting dari PDF/DOCX agar ikut dirujuk saat menyusun draf otomatis..."
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={tplUploading}
                  className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white disabled:opacity-55"
                >
                  {tplUploading ? 'Mengunggah & Menyimpan...' : 'Simpan Contoh Referensi'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewTplForm(false)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-4 @2xl:grid-cols-2">
            {templates.map((tpl) => {
              const hasAttachedFile = Boolean(tpl.defaultContent.referenceFileName || localPdfUrls[tpl.id]);
              const attachedName = localPdfUrls[tpl.id]?.filename ?? tpl.defaultContent.referenceFileName;
              const attachedMime = localPdfUrls[tpl.id]?.mimeType ?? tpl.defaultContent.referenceFileMime ?? '';
              const isDocx = attachedMime.includes('wordprocessingml') || (attachedName ?? '').toLowerCase().endsWith('.docx');
              const isEditingThisTpl = editingTemplateId === tpl.id;
              return (
              <div key={tpl.id} className="flex flex-col justify-between rounded-2xl border border-[#E2D9C8] bg-white p-5">
                {isEditingThisTpl ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveEditTemplate(tpl.id);
                    }}
                    className="space-y-3 text-xs"
                  >
                    <div className="font-display text-sm font-bold text-[#0D3B66]">Ubah Contoh Referensi RPM</div>
                    <input
                      type="text"
                      required
                      value={editTplName}
                      onChange={(e) => setEditTplName(e.target.value)}
                      placeholder="Nama contoh referensi"
                      className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 font-semibold"
                    />
                    <select
                      value={editTplStdType}
                      onChange={(e) => setEditTplStdType(e.target.value as 'standardized' | 'custom')}
                      className="w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2"
                    >
                      <option value="standardized">Format Standar Kurikulum</option>
                      <option value="custom">Format Bebas</option>
                    </select>
                    <textarea
                      rows={2}
                      value={editTplDesc}
                      onChange={(e) => setEditTplDesc(e.target.value)}
                      placeholder="Deskripsi singkat"
                      className="w-full rounded-xl border border-[#C4B7A0] p-2.5"
                    />
                    <textarea
                      rows={3}
                      value={editTplExcerpt}
                      onChange={(e) => setEditTplExcerpt(e.target.value)}
                      placeholder="Kutipan poin penting contoh RPM (opsional)"
                      className="w-full rounded-xl border border-[#C4B7A0] p-2.5"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingTemplateId(null)}
                        className="cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-1.5 text-[#4B586B]"
                      >
                        Batal
                      </button>
                      <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-1.5 font-semibold text-white">
                        Simpan Perubahan
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-[11px] font-bold text-[#7A5A12]">
                          {tpl.standardType === 'standardized' ? 'Format Standar Kurikulum' : 'Format Bebas'}
                        </span>
                        <div className="flex items-center gap-1">
                          {selectedTemplateId === tpl.id && (
                            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#2B593F]">
                              Acuan Aktif
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTemplateId(tpl.id);
                              setEditTplName(tpl.name);
                              setEditTplStdType(tpl.standardType);
                              setEditTplDesc(tpl.description);
                              setEditTplExcerpt(tpl.defaultContent.referenceFileExcerpt ?? '');
                            }}
                            aria-label={`Ubah template ${tpl.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-[#0D3B66] hover:bg-[#FAF8F5]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTemplate(tpl)}
                            aria-label={`Hapus template ${tpl.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-[#A61D2F] hover:bg-[#FDECEE]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <h3 className="mt-2 font-display text-base font-bold text-[#0D3B66]">{tpl.name}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#4B586B]">{tpl.description}</p>
                      {hasAttachedFile && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2 text-xs">
                          <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#0D3B66]" />
                          <span className="inline-flex items-center whitespace-nowrap rounded bg-[#0D3B66] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {isDocx ? 'DOCX' : 'PDF'}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium text-[#1E293B]">{attachedName}</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E2D9C8] pt-3">
                      <button
                        type="button"
                        onClick={() => applyTemplateToEditor(tpl)}
                        className="cursor-pointer rounded-xl bg-[#0D3B66] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
                      >
                        Gunakan Contoh Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTemplateId(tpl.id);
                          setNotice(`"${tpl.name}" dipilih sebagai acuan draf otomatis.`);
                        }}
                        className="cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#0D3B66]"
                      >
                        Jadikan Acuan Draf Otomatis
                      </button>
                      {hasAttachedFile && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleOpenTemplateRefFile(tpl, false)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#5F8F72]/50 bg-[#EAF4EE] px-3 py-2 text-xs font-semibold text-[#2B593F]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Buka / Pratinjau File</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOpenTemplateRefFile(tpl, true)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-2 text-xs font-semibold text-[#7A5A12]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Unduh Lampiran</span>
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
              );
            })}
          </div>

          {previewRefDoc && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Pratinjau ${previewRefDoc.filename}`}
              onClick={(e) => {
                if (e.target === e.currentTarget) setPreviewRefDoc(null);
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
            >
              <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E2D9C8] bg-white shadow-xl">
                <div className="flex items-center justify-between gap-3 border-b border-[#E2D9C8] px-5 py-3.5">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold truncate text-[#0D3B66]">{previewRefDoc.title}</h3>
                    <p className="text-xs text-[#4B586B]">{previewRefDoc.filename}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={previewRefDoc.url}
                      download={previewRefDoc.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh File</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setPreviewRefDoc(null)}
                      aria-label="Tutup pratinjau dokumen referensi"
                      className="cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="min-h-[380px] flex-1 overflow-auto bg-[#FAF8F5] p-4">
                  {previewRefDoc.mimeType.includes('pdf') || previewRefDoc.filename.toLowerCase().endsWith('.pdf') ? (
                    <iframe
                      src={previewRefDoc.url}
                      title="Pratinjau Dokumen Referensi RPM"
                      className="h-[70vh] w-full rounded-xl border border-[#E2D9C8] bg-white"
                    />
                  ) : (
                    <div className="mx-auto max-w-2xl space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-6 text-xs text-[#1E293B]">
                      <div className="font-bold text-[#0D3B66]">
                        Lampiran Word (.docx): {previewRefDoc.filename}
                      </div>
                      <p className="text-[#4B586B]">
                        Dokumen Word siap diunduh melalui tombol Unduh File di pojok kanan atas untuk dibuka di Microsoft Word atau LibreOffice.
                      </p>
                      {previewRefDoc.excerpt && (
                        <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 whitespace-pre-line leading-relaxed">
                          {previewRefDoc.excerpt}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'curriculum' && (
        <div className="grid gap-5 @4xl:grid-cols-12">
          <form onSubmit={handleAddCurriculum} className="min-w-0 space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-5 @4xl:col-span-5">
            <h2 className="font-display text-base font-bold text-[#0D3B66]">Tambah Item Kurikulum (Fase D)</h2>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={curGrade}
                onChange={(e) => setCurGrade(e.target.value as '7' | '8' | '9')}
                className="rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
              >
                <option value="7">Kelas 7</option>
                <option value="8">Kelas 8</option>
                <option value="9">Kelas 9</option>
              </select>
              <select
                value={curSemester}
                onChange={(e) => setCurSemester(e.target.value as '1' | '2')}
                className="rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
              >
                <option value="1">Semester 1</option>
                <option value="2">Semester 2</option>
              </select>
            </div>
            <input
              required
              value={curTopic}
              onChange={(e) => setCurTopic(e.target.value)}
              placeholder="Topik pembelajaran (mis. Recount Text)"
              className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={3}
              value={curCp}
              onChange={(e) => setCurCp(e.target.value)}
              placeholder="Capaian Pembelajaran (CP)"
              className="w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs"
            />
            <textarea
              required
              rows={3}
              value={curTpLines}
              onChange={(e) => setCurTpLines(e.target.value)}
              placeholder="Tujuan Pembelajaran (1 baris per poin)"
              className="w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs"
            />
            <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white">
              Simpan ke Bank CP &amp; Tujuan Belajar
            </button>
          </form>

          <div className="min-w-0 space-y-3 @4xl:col-span-7">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E2D9C8] bg-white p-3">
              <div className="relative min-w-0 flex-1 basis-[180px]">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#6E7A8A]" />
                <input
                  type="text"
                  value={curSearch}
                  onChange={(e) => setCurSearch(e.target.value)}
                  placeholder="Cari topik, CP, atau tujuan belajar..."
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-1.5 pr-3 pl-8 text-xs"
                />
              </div>
              <select
                aria-label="Saring tingkat kelas kurikulum"
                value={curFilterGrade}
                onChange={(e) => setCurFilterGrade(e.target.value)}
                className="min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs text-[#0D3B66]"
              >
                <option value="">Semua Kelas</option>
                <option value="7">Kelas 7</option>
                <option value="8">Kelas 8</option>
                <option value="9">Kelas 9</option>
              </select>
              <select
                aria-label="Saring semester kurikulum"
                value={curFilterSemester}
                onChange={(e) => setCurFilterSemester(e.target.value)}
                className="min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs text-[#0D3B66]"
              >
                <option value="">Semua Sem</option>
                <option value="1">Semester 1</option>
                <option value="2">Semester 2</option>
              </select>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-[#E2D9C8] bg-white p-6 text-xs text-[#6E7A8A]">Memuat kurikulum...</div>
            ) : (
              curriculum
                .filter((item) => {
                  if (curFilterGrade && item.gradeLevel !== curFilterGrade) return false;
                  if (curFilterSemester && item.semester !== curFilterSemester) return false;
                  if (curSearch.trim()) {
                    const q = curSearch.trim().toLowerCase();
                    const hay = `${item.topic} ${item.cpText} ${item.tpList.join(' ')}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                  }
                  return true;
                })
                .map((item) => (
                <div key={item.id} className="rounded-2xl border border-[#E2D9C8] bg-white p-5">
                  {editingCurriculumId === item.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveEditCurriculum(item.id);
                      }}
                      className="space-y-3 text-xs"
                    >
                      <div className="font-display text-sm font-bold text-[#0D3B66]">Ubah Item Kurikulum</div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={editCurGrade}
                          onChange={(e) => setEditCurGrade(e.target.value as '7' | '8' | '9')}
                          className="rounded-xl border border-[#C4B7A0] px-3 py-2"
                        >
                          <option value="7">Kelas 7</option>
                          <option value="8">Kelas 8</option>
                          <option value="9">Kelas 9</option>
                        </select>
                        <select
                          value={editCurSemester}
                          onChange={(e) => setEditCurSemester(e.target.value as '1' | '2')}
                          className="rounded-xl border border-[#C4B7A0] px-3 py-2"
                        >
                          <option value="1">Semester 1</option>
                          <option value="2">Semester 2</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        required
                        value={editCurTopic}
                        onChange={(e) => setEditCurTopic(e.target.value)}
                        placeholder="Topik pembelajaran"
                        className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 font-semibold"
                      />
                      <textarea
                        rows={3}
                        required
                        value={editCurCp}
                        onChange={(e) => setEditCurCp(e.target.value)}
                        placeholder="Capaian Pembelajaran (CP)"
                        className="w-full rounded-xl border border-[#C4B7A0] p-2.5"
                      />
                      <textarea
                        rows={3}
                        required
                        value={editCurTpLines}
                        onChange={(e) => setEditCurTpLines(e.target.value)}
                        placeholder="Tujuan Pembelajaran (1 baris per poin)"
                        className="w-full rounded-xl border border-[#C4B7A0] p-2.5"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingCurriculumId(null)}
                          className="cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-1.5 text-[#4B586B]"
                        >
                          Batal
                        </button>
                        <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-1.5 font-semibold text-white">
                          Simpan Perubahan
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F6E8D2] px-2.5 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                            {item.phase} | Kelas {item.gradeLevel} | Semester {item.semester}
                          </span>
                          <h3 className="mt-1.5 font-display text-base font-bold text-[#0D3B66]">{item.topic}</h3>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => applyCurriculumToEditor(item)}
                            className="cursor-pointer rounded-xl bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Pakai di Penyusun RPM
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCurriculumId(item.id);
                              setEditCurGrade(item.gradeLevel);
                              setEditCurSemester(item.semester);
                              setEditCurTopic(item.topic);
                              setEditCurCp(item.cpText);
                              setEditCurTpLines(item.tpList.join('\n'));
                            }}
                            aria-label={`Ubah kurikulum ${item.topic}`}
                            className="cursor-pointer rounded-xl border border-[#C4B7A0] px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!offlineMode && (
                            <button
                              type="button"
                              onClick={async () => {
                                setErrorMsg(null);
                                try {
                                  await softDeleteCurriculumApi(item.id);
                                  setCurriculum((p) => p.filter((x) => x.id !== item.id));
                                  setNotice(`Topik kurikulum "${item.topic}" dipindahkan ke Tempat Sampah.`);
                                } catch (err) {
                                  setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan topik kurikulum ke Tempat Sampah.');
                                }
                              }}
                              aria-label={`Hapus kurikulum ${item.topic}`}
                              className="cursor-pointer rounded-xl border border-[#D65A71]/40 px-2.5 py-1.5 text-xs text-[#A61D2F]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-[#4B586B]">{item.cpText}</p>
                      <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-[#1E293B]">
                        {item.tpList.map((tp, i) => (
                          <li key={i}>{tp}</li>
                        ))}
                      </ol>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'versions' && (
        <div className="rounded-2xl border border-[#E2D9C8] bg-white p-6">
          <h2 className="font-display text-base font-bold text-[#0D3B66]">Salinan Dokumen RPM Sebelumnya</h2>
          {versions.length === 0 ? (
            <p className="mt-2 text-xs text-[#4B586B]">
              Pilih atau simpan RPM saat tersambung ke server untuk melihat daftar salinan sebelumnya.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {versions.map((ver) => (
                <div key={ver.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-code rounded bg-[#0D3B66] px-2 py-0.5 text-xs font-bold text-white">
                        Salinan {ver.versionNumber}
                      </span>
                      <span className="text-xs font-bold text-[#0D3B66]">{ver.titleSnapshot}</span>
                    </div>
                    <div className="mt-1 text-xs text-[#4B586B]">
                      {ver.changeSummary} | {new Date(ver.createdAt).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreVersion(ver.versionNumber)}
                    className="cursor-pointer rounded-xl border border-[#0D3B66] bg-white px-3 py-1.5 text-xs font-semibold text-[#0D3B66]"
                  >
                    <RotateCcw className="mr-1 inline h-3.5 w-3.5" />
                    Kembalikan Salinan Ini
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'explorer' && (
        <div className="grid gap-5 @4xl:grid-cols-[270px_minmax(0,1fr)]">
          <ExplorerFolderSidebar
            folders={folders}
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
            rootLabel="Semua Dokumen RPM"
            totalRootCount={rpms.length}
            countForFolder={countRpmsInFolder}
            onCreateFolder={handleCreateRpmFolder}
            onRenameFolder={handleRenameRpmFolder}
            onMoveFolder={handleMoveRpmFolder}
            onMoveItem={handleMoveRpm}
            onDeleteFolder={handleDeleteRpmFolder}
            dragPayload={dragPayload}
            setDragPayload={setDragPayload}
            dropHoverFolderId={dropHoverFolderId}
            setDropHoverFolderId={setDropHoverFolderId}
            createPlaceholder="Buat folder RPM baru..."
          />

          <div className="min-w-0 space-y-4">
            <ExplorerBreadcrumbBar
              folders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              rootLabel="Semua Dokumen RPM"
              searchQuery={explorerSearch}
              onSearchChange={setExplorerSearch}
              searchPlaceholder="Cari judul RPM, topik, atau kelas..."
              sortBy={explorerSort}
              onSortChange={setExplorerSort}
              dragPayload={dragPayload}
              setDragPayload={setDragPayload}
              dropHoverFolderId={dropHoverFolderId}
              setDropHoverFolderId={setDropHoverFolderId}
              onMoveFolder={handleMoveRpmFolder}
              onMoveItem={handleMoveRpm}
              countDirectInFolder={(fid) => rpms.filter((r) => r.folderId === fid).length}
              unitLabel="RPM"
            />

            {visibleRpms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E2D9C8] bg-white px-4 py-10 text-center text-xs text-[#6E7A8A]">
                Belum ada dokumen RPM di folder ini. Buat di Editor A4 atau seret kartu RPM ke folder di sebelah kiri.
              </div>
            ) : (
              <div className="grid gap-4 @3xl:grid-cols-2">
                {visibleRpms.map((rpm) => {
                  const pathLabel = getFolderPathLabel(rpm.folderId, folders, 'Semua Dokumen RPM');
                  return (
                    <div
                      key={rpm.id}
                      draggable
                      onDragStart={(e) => {
                        const payload: ExplorerDragPayload = { kind: 'item', id: rpm.id };
                        setDragPayload(payload);
                        e.dataTransfer.setData(EXPLORER_DRAG_MIME, JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        setDragPayload(null);
                        setDropHoverFolderId(null);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setRpmContextMenu({
                          rpm,
                          x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
                          y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
                        });
                      }}
                      className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-5 transition-colors hover:border-[#0D3B66]/35"
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#6E7A8A]" />
                            <span className="rounded-full bg-[#EBF3FA] px-2.5 py-0.5 font-semibold text-[#0D3B66]">
                              Kelas {rpm.content.className || rpm.gradeLevel}
                            </span>
                            <span className="rounded-full bg-[#F6E8D2] px-2.5 py-0.5 font-semibold text-[#7A5A12]">
                              Semester {rpm.semester}
                            </span>
                            <span className="font-mono-code rounded-full bg-[#FAF8F5] px-2 py-0.5 text-[#4B586B]">
                              Salinan {rpm.currentVersionNumber}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRpmContextMenu({
                                rpm,
                                x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
                                y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
                              });
                            }}
                            aria-label={`Opsi RPM ${rpm.title}`}
                            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#FAF8F5]"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </div>
                        <h3 className="break-words font-display text-base font-bold text-[#0D3B66]">{rpm.title}</h3>
                        <p className="line-clamp-2 text-xs text-[#4B586B]">{rpm.content.topic}</p>
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(rpm.folderId ?? null)}
                          className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-medium text-[#4B586B] hover:text-[#0D3B66]"
                        >
                          <Folder className="h-3 w-3 shrink-0 text-[#C79A3A]" />
                          <span className="truncate">Lokasi: {pathLabel}</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t border-[#E2D9C8]/70 pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            applyRpmToEditor(rpm);
                            setTab('editor');
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Buka di Editor A4</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMoveRpmTarget(rpm)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                        >
                          <FolderInput className="h-3.5 w-3.5" />
                          <span>Pindah Folder</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {rpmContextMenu && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ left: rpmContextMenu.x, top: rpmContextMenu.y }}
          className="fixed z-50 w-52 rounded-xl border border-[#E2D9C8] bg-white p-1.5 text-xs shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = rpmContextMenu.rpm;
              setRpmContextMenu(null);
              applyRpmToEditor(target);
              setTab('editor');
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Buka di Editor A4</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = rpmContextMenu.rpm;
              setRpmContextMenu(null);
              applyRpmToEditor(target);
              setTab('editor');
              void handleDuplicate();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Duplikat ke Kelas Lain</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = rpmContextMenu.rpm;
              setRpmContextMenu(null);
              setMoveRpmTarget(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <FolderInput className="h-3.5 w-3.5" />
            <span>Pindahkan ke Folder...</span>
          </button>
          <div className="my-1 border-t border-[#E2D9C8]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = rpmContextMenu.rpm;
              setRpmContextMenu(null);
              void handleSoftDeleteRpmById(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus RPM</span>
          </button>
        </div>
      )}

      {moveRpmTarget && (
        <ExplorerMoveModal
          itemTitle={moveRpmTarget.title}
          currentFolderId={moveRpmTarget.folderId ?? null}
          folders={folders}
          rootLabel="Semua Dokumen RPM"
          onClose={() => setMoveRpmTarget(null)}
          onConfirm={(targetFolderId) => {
            const targetId = moveRpmTarget.id;
            setMoveRpmTarget(null);
            void handleMoveRpm(targetId, targetFolderId);
          }}
        />
      )}
    </div>
  );
}
