import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Copy,
  Download,
  Eye,
  Folder,
  FolderInput,
  GripVertical,
  Heading2,
  Link2,
  ListChecks,
  MoreVertical,
  Pencil,
  Plus,
  Power,
  Settings2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  approveFormSubmissionApi,
  createFolderApi,
  createFormApi,
  createFormShareLinkApi,
  listClassesApi,
  listFoldersApi,
  listFormSubmissionsApi,
  listFormsApi,
  listStudentsApi,
  rejectFormSubmissionApi,
  softDeleteFolderApi,
  softDeleteFormApi,
  toLocalClickableUrl,
  updateFolderApi,
  updateFormApi,
  type ClassItem,
  type FolderItem,
  type FormFieldItem,
  type FormItem,
  type FormPurpose,
  type FormSubmissionItem,
} from '../lib/api';
import { distributeQuestionPoints, parseAnswerKeyText } from '../lib/form-quiz-helpers';
import {
  EXPLORER_DRAG_MIME,
  ExplorerBreadcrumbBar,
  ExplorerFolderSidebar,
  ExplorerMoveModal,
  getDescendantFolderIds,
  getFolderPathLabel,
  type ExplorerDragPayload,
} from './FileExplorerKit';
import { useEscapeKey } from '../lib/useEscapeKey';
import { openConfirmDialog, openPromptDialog, showToast } from '../lib/workspace-feedback';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';

const PREVIEW_CLASSES: ClassItem[] = [
  { id: 'prev-c8a', academicYearId: 'prev-ay1', name: '8A', gradeLevel: '8' },
  { id: 'prev-c8b', academicYearId: 'prev-ay1', name: '8B', gradeLevel: '8' },
];

const PREVIEW_FORM_FOLDERS: FolderItem[] = [
  { id: 'prev-ff-1', name: 'Administrasi Siswa', parentId: null, scope: 'forms', createdAt: '2026-11-28T00:00:00Z' },
  { id: 'prev-ff-2', name: 'Pendaftaran & Izin Wali', parentId: 'prev-ff-1', scope: 'forms', createdAt: '2026-11-28T00:00:00Z' },
  { id: 'prev-ff-3', name: 'Survei & Umpan Balik', parentId: null, scope: 'forms', createdAt: '2026-11-28T00:00:00Z' },
];

const PREVIEW_FORMS: FormItem[] = [
  {
    id: 'prev-form-1',
    title: 'Survei Minat & Kesiapan Belajar Bahasa Inggris',
    purpose: 'survey',
    status: 'published',
    maxSubmissions: 200,
    submissionCount: 2,
    schemaJson: {
      description: 'Silakan isi survei singkat ini untuk membantu Ibu Uus menyiapkan bahan ajar yang sesuai.',
      confirmationMessage: 'Terima kasih! Tanggapan Anda sudah kami simpan.',
      requireParentalConsent: false,
      fields: [
        { id: 'sec_intro', label: 'Identitas Pengisi', description: 'Data singkat siswa atau wali kelas.', type: 'section', required: false },
        { id: 'nama', label: 'Nama Lengkap', type: 'short_text', required: true },
        { id: 'paham', label: 'Tingkat Pemahaman Materi Pekan Ini', type: 'rating', required: true },
        {
          id: 'topik',
          label: 'Bagian yang Ingin Diulang',
          type: 'checkbox',
          required: false,
          options: ['Kosakata', 'Membaca', 'Menulis', 'Berbicara'],
        },
      ],
    },
  },
  {
    id: 'prev-form-2',
    title: 'Registrasi Siswa Baru Kelas 8 Bahasa Inggris',
    purpose: 'registration',
    status: 'published',
    maxSubmissions: 150,
    submissionCount: 1,
    schemaJson: {
      description: 'Formulir pendaftaran akun siswa kelas Bahasa Inggris bersama persetujuan orang tua.',
      confirmationMessage: 'Data pendaftaran diterima. Guru akan memeriksa dan mengirimkan tautan aktivasi akun.',
      requireParentalConsent: true,
      fields: [
        { id: 'studentCode', label: 'NIS / NISN', type: 'short_text', required: true },
        { id: 'fullName', label: 'Nama Lengkap Siswa', type: 'short_text', required: true },
        {
          id: 'hasDevice',
          label: 'Memiliki HP/Laptop Pribadi?',
          type: 'dropdown',
          required: true,
          options: ['Ya', 'Tidak'],
        },
        {
          id: 'deviceNote',
          label: 'Keterangan Perangkat Bersama (opsional)',
          type: 'short_text',
          required: true,
          visibleWhen: { sourceFieldId: 'hasDevice', operator: 'equals', value: 'Tidak' },
        },
      ],
    },
  },
];

const PREVIEW_SUBMISSIONS: FormSubmissionItem[] = [
  {
    id: 'prev-sub-1',
    formId: 'prev-form-1',
    approvalStatus: 'approved',
    provisionedStudentId: null,
    answersJson: {
      nama: 'Siti Aminah',
      paham: 5,
      topik: ['Kosakata', 'Berbicara'],
    },
    consentMeta: null,
    createdAt: '2026-11-28T07:45:00Z',
  },
  {
    id: 'prev-sub-2',
    formId: 'prev-form-1',
    approvalStatus: 'pending',
    provisionedStudentId: null,
    answersJson: {
      nama: 'Bagas Pratama',
      paham: 4,
      topik: ['Menulis', 'Kosakata'],
    },
    consentMeta: null,
    createdAt: '2026-11-28T08:10:00Z',
  },
];

interface StarterPreset {
  key: string;
  label: string;
  purpose: FormPurpose;
  title: string;
  description: string;
  confirmationMessage: string;
  requireParentalConsent: boolean;
  isQuiz?: boolean;
  showScoreAfterSubmit?: boolean;
  fields: FormFieldItem[];
}

const QUIZ_STARTER_FIELDS: FormFieldItem[] = [
  { id: 'sec_identitas', label: 'Identitas Peserta', description: 'Pilih nama lengkap dan kode kelas Anda.', type: 'section', required: false },
  {
    id: 'f_nama_siswa',
    label: 'Pilih Nama Lengkap (Kode Kelas & Absen)',
    type: 'dropdown',
    required: true,
    options: ['8E01 NAMA PANJANG', '8E02 NAMA PANJANG'],
  },
  {
    id: 'sec_jawaban',
    label: 'Lembar Jawaban Pilihan Ganda',
    description: 'Pilih jawaban A, B, C, atau D untuk setiap nomor (tanpa teks soal). Total bobot: 100 poin.',
    type: 'section',
    required: false,
  },
  ...Array.from({ length: 10 }, (_, idx) => ({
    id: `q_${idx + 1}`,
    label: `Nomor ${idx + 1}`,
    type: 'radio',
    required: true,
    options: ['A', 'B', 'C', 'D'],
    points: 10,
  })),
];

const FORM_STARTER_PRESETS: StarterPreset[] = [
  {
    key: 'general',
    label: 'Formulir Umum',
    purpose: 'general',
    title: 'Formulir Pengumpulan Data Umum',
    description: 'Isi formulir ini sesuai kebutuhan informasi yang diminta oleh guru.',
    confirmationMessage: 'Terima kasih, data Anda sudah berhasil dikirim.',
    requireParentalConsent: false,
    fields: [
      { id: 'pengisi', label: 'Nama Lengkap Pengisi', type: 'short_text', required: true },
      { id: 'keperluan', label: 'Topik / Keperluan', type: 'short_text', required: true },
      { id: 'keterangan', label: 'Keterangan Lengkap', type: 'long_text', required: false },
    ],
  },
  {
    key: 'survey',
    label: 'Survei & Refleksi',
    purpose: 'survey',
    title: 'Survei & Refleksi Pembelajaran Bahasa Inggris',
    description: 'Bantu Ibu Uus mengetahui pemahaman dan kebutuhan belajar di kelas.',
    confirmationMessage: 'Terima kasih atas tanggapan dan refleksi Anda hari ini!',
    requireParentalConsent: false,
    fields: [
      { id: 'sec_1', label: 'Bagian 1: Identitas & Penilaian', type: 'section', required: false },
      { id: 'nama_kelas', label: 'Nama Lengkap & Kelas', type: 'short_text', required: true },
      { id: 'pemahaman', label: 'Seberapa Paham Materi Hari Ini?', type: 'rating', required: true },
      { id: 'kenyamanan', label: 'Kenyamanan Belajar di Kelas (1-5)', type: 'linear_scale', required: true },
      {
        id: 'materi_ulang',
        label: 'Bagian yang Perlu Dijelaskan Ulang',
        type: 'checkbox',
        required: false,
        options: ['Kosakata', 'Membaca', 'Menulis', 'Berbicara'],
      },
      { id: 'saran', label: 'Pesan atau Saran untuk Ibu Uus', type: 'long_text', required: false },
    ],
  },
  {
    key: 'attendance',
    label: 'Daftar Hadir / Izin',
    purpose: 'attendance',
    title: 'Daftar Hadir & Keterangan Izin Siswa',
    description: 'Diisi oleh siswa atau orang tua ketika konfirmasi kehadiran maupun izin tidak masuk.',
    confirmationMessage: 'Konfirmasi kehadiran sudah diterima oleh Ibu Uus.',
    requireParentalConsent: false,
    fields: [
      { id: 'nama_siswa', label: 'Nama Lengkap Siswa', type: 'short_text', required: true },
      {
        id: 'kelas',
        label: 'Kelas',
        type: 'dropdown',
        required: true,
        options: ['7A', '8A', '8B', '9A'],
      },
      { id: 'tanggal', label: 'Tanggal', type: 'date', required: true },
      {
        id: 'status_hadir',
        label: 'Status Kehadiran',
        type: 'radio',
        required: true,
        options: ['Hadir', 'Izin', 'Sakit'],
      },
      {
        id: 'alasan_izin',
        label: 'Keterangan Singkat (jika Izin atau Sakit)',
        type: 'long_text',
        required: true,
        visibleWhen: { sourceFieldId: 'status_hadir', operator: 'not_equals', value: 'Hadir' },
      },
    ],
  },
  {
    key: 'event',
    label: 'Kegiatan / Tugas',
    purpose: 'event',
    title: 'Pendaftaran Kegiatan & Pengumpulan Tugas',
    description: 'Gunakan formulir ini untuk mendaftar kegiatan, lomba, atau menyerahkan tautan tugas proyek.',
    confirmationMessage: 'Pengiriman tugas atau pendaftaran kegiatan telah tercatat.',
    requireParentalConsent: false,
    fields: [
      { id: 'nama_peserta', label: 'Nama Lengkap', type: 'short_text', required: true },
      { id: 'kelas_asal', label: 'Kelas', type: 'short_text', required: true },
      {
        id: 'jenis_kegiatan',
        label: 'Jenis Kegiatan / Tugas',
        type: 'dropdown',
        required: true,
        options: ['Tugas Proyek', 'Lomba Bahasa Inggris', 'Ekstrakurikuler'],
      },
      { id: 'catatan_hasil', label: 'Tautan atau Catatan Hasil', type: 'long_text', required: true },
    ],
  },
  {
    key: 'registration',
    label: 'Pendaftaran Siswa',
    purpose: 'registration',
    title: 'Pendaftaran Siswa Baru Kelas Bahasa Inggris',
    description: 'Untuk siswa baru agar otomatis dibuatkan draf akun belajar dan izin orang tua.',
    confirmationMessage: 'Pendaftaran siswa berhasil dikirim dan menunggu persetujuan guru.',
    requireParentalConsent: true,
    fields: [
      { id: 'studentCode', label: 'NIS / NISN', type: 'short_text', required: true },
      { id: 'fullName', label: 'Nama Lengkap Siswa', type: 'short_text', required: true },
      {
        id: 'hasDevice',
        label: 'Memiliki HP/Laptop Pribadi?',
        type: 'dropdown',
        required: true,
        options: ['Ya', 'Tidak'],
      },
    ],
  },
  {
    key: 'quiz',
    label: 'Lembar Jawaban / Kuis',
    purpose: 'quiz',
    title: 'Lembar Jawaban Asesmen Bahasa Inggris',
    description: 'Lembar jawaban pilihan ganda dengan pilihan nama siswa di awal, kunci jawaban, dan bobot nilai total 100 poin.',
    confirmationMessage: 'Terima kasih, lembar jawaban Anda sudah tercatat.',
    requireParentalConsent: false,
    isQuiz: true,
    showScoreAfterSubmit: false,
    fields: QUIZ_STARTER_FIELDS,
  },
];

function getFormPurposeLabel(purpose: string): string {
  switch (purpose) {
    case 'general':
      return 'Formulir Umum';
    case 'survey':
      return 'Survei';
    case 'feedback':
      return 'Umpan Balik';
    case 'attendance':
      return 'Daftar Hadir / Izin';
    case 'event':
      return 'Kegiatan / Tugas';
    case 'registration':
      return 'Pendaftaran Siswa';
    case 'quiz':
      return 'Lembar Jawaban / Kuis';
    default:
      return purpose;
  }
}

function getFormStatusLabel(status: string): string {
  if (status === 'published') return 'Aktif';
  if (status === 'draft') return 'Draf';
  if (status === 'closed') return 'Ditutup';
  return status;
}

function getApprovalStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Menunggu Diperiksa';
    case 'approved':
      return 'Diterima';
    case 'rejected':
      return 'Ditolak';
    default:
      return status;
  }
}

export function FormsBuilderView({
  onOpenBulkImport,
}: {
  onOpenBulkImport?: () => void;
} = {}) {
  const [forms, setForms] = useState<FormItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<FormSubmissionItem[]>([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shareUrlInfo, setShareUrlInfo] = useState<string | null>(null);

  // Google Forms workspace tabs & editor state
  const [formTab, setFormTab] = useState<'questions' | 'responses' | 'settings'>('questions');
  const [responseSubTab, setResponseSubTab] = useState<'summary' | 'individual'>('summary');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingFormId, setEditingFormId] = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [draggedFieldIdx, setDraggedFieldIdx] = useState<number | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, unknown>>({});

  useEscapeKey(previewOpen, () => setPreviewOpen(false));

  // Explorer folder & drag-drop state
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [explorerSearch, setExplorerSearch] = useState('');
  const [explorerSort, setExplorerSort] = useState<'recent' | 'name'>('recent');
  const [dragPayload, setDragPayload] = useState<ExplorerDragPayload | null>(null);
  const [dropHoverFolderId, setDropHoverFolderId] = useState<string | null>(null);
  const [moveFormTarget, setMoveFormTarget] = useState<FormItem | null>(null);
  const [formContextMenu, setFormContextMenu] = useState<{ form: FormItem; x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const editorContainerRef = useRef<HTMLFormElement | null>(null);

  useEscapeKey(Boolean(formContextMenu), () => setFormContextMenu(null));

  const openContextMenuAt = (form: FormItem, clientX: number, clientY: number) => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 900;
    const h = typeof window !== 'undefined' ? window.innerHeight : 700;
    setFormContextMenu({
      form,
      x: Math.max(16, Math.min(clientX, w - 224)),
      y: Math.max(16, Math.min(clientY, h - 220)),
    });
  };

  // Draft schema fields
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newConfirmationMessage, setNewConfirmationMessage] = useState('');
  const [newPurpose, setNewPurpose] = useState<FormPurpose>('general');
  const [newStatus, setNewStatus] = useState<'draft' | 'published' | 'closed'>('published');
  const [newMaxSubmissions, setNewMaxSubmissions] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [requireConsent, setRequireConsent] = useState(false);
  const [isQuiz, setIsQuiz] = useState(false);
  const [showScoreAfterSubmit, setShowScoreAfterSubmit] = useState(false);
  const [bulkKeyInput, setBulkKeyInput] = useState('');
  const [bulkOptionsFieldId, setBulkOptionsFieldId] = useState<string | null>(null);
  const [bulkOptionsDraft, setBulkOptionsDraft] = useState('');
  const [expandedOptionFieldIds, setExpandedOptionFieldIds] = useState<Record<string, boolean>>({});
  const [loadingStudentsFieldId, setLoadingStudentsFieldId] = useState<string | null>(null);
  const [fields, setFields] = useState<FormFieldItem[]>(FORM_STARTER_PRESETS[0].fields);

  const loadForms = async () => {
    try {
      const [list, clsList, folderList] = await Promise.all([
        listFormsApi(),
        listClassesApi().catch(() => []),
        listFoldersApi('forms').catch(() => []),
      ]);
      setForms(list);
      setClasses(clsList);
      setFolders(folderList);
      setOfflineMode(false);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch {
      setForms(PREVIEW_FORMS);
      setClasses(PREVIEW_CLASSES);
      setFolders(PREVIEW_FORM_FOLDERS);
      setSubmissions(PREVIEW_SUBMISSIONS);
      setSelectedId(PREVIEW_FORMS[0].id);
      setOfflineMode(true);
    }
  };

  useEffect(() => {
    void loadForms();
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    if (offlineMode) {
      setSubmissions(PREVIEW_SUBMISSIONS.filter((s) => s.formId === selectedId));
      return;
    }
    listFormSubmissionsApi(selectedId)
      .then(setSubmissions)
      .catch(() => setSubmissions([]));
  }, [selectedId, offlineMode]);

  const selectedForm = forms.find((f) => f.id === selectedId) ?? null;

  const applyPreset = (preset: StarterPreset) => {
    setNewTitle(preset.title);
    setNewDescription(preset.description);
    setNewConfirmationMessage(preset.confirmationMessage);
    setNewPurpose(preset.purpose);
    setNewStatus('published');
    setRequireConsent(preset.requireParentalConsent);
    setIsQuiz(Boolean(preset.isQuiz));
    setShowScoreAfterSubmit(Boolean(preset.showScoreAfterSubmit));
    setBulkKeyInput('');
    setBulkOptionsFieldId(null);
    setTargetClassId('');
    const clonedFields = preset.fields.map((f) => ({
      ...f,
      options: f.options ? [...f.options] : undefined,
      visibleWhen: f.visibleWhen ? { ...f.visibleWhen } : null,
    }));
    setFields(clonedFields);
    setActiveFieldId(clonedFields[0]?.id ?? null);
  };

  const openNewFormBuilder = () => {
    setEditingFormId(null);
    applyPreset(FORM_STARTER_PRESETS[0]);
    setNewTitle('');
    setNewMaxSubmissions('');
    setFormTab('questions');
    setShowCreateForm(true);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        editorContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const openEditForm = (form: FormItem) => {
    setEditingFormId(form.id);
    setNewTitle(form.title);
    setNewDescription(form.schemaJson.description ?? '');
    setNewConfirmationMessage(form.schemaJson.confirmationMessage ?? '');
    setNewPurpose(form.purpose);
    setNewStatus(form.status);
    setNewMaxSubmissions(form.maxSubmissions ? String(form.maxSubmissions) : '');
    setTargetClassId(form.schemaJson.targetClassId ?? '');
    setRequireConsent(Boolean(form.schemaJson.requireParentalConsent));
    const hasQuizFields =
      form.purpose === 'quiz' ||
      Boolean(form.schemaJson.isQuiz) ||
      form.schemaJson.fields.some((f) => typeof f.points === 'number' && f.points > 0);
    setIsQuiz(hasQuizFields);
    setShowScoreAfterSubmit(Boolean(form.schemaJson.showScoreAfterSubmit));
    setBulkKeyInput('');
    setBulkOptionsFieldId(null);
    const clonedFields = form.schemaJson.fields.map((f) => ({
      ...f,
      options: f.options ? [...f.options] : undefined,
      visibleWhen: f.visibleWhen ? { ...f.visibleWhen } : null,
    }));
    setFields(clonedFields);
    setActiveFieldId(clonedFields[0]?.id ?? null);
    setFormTab('questions');
    setShowCreateForm(true);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        editorContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const handleAddField = (kind: 'question' | 'section' = 'question') => {
    const idx = fields.length + 1;
    const newId = `${kind === 'section' ? 'sec' : 'field'}_${Date.now().toString(36)}_${idx}`;
    const nextItem: FormFieldItem =
      kind === 'section'
        ? { id: newId, label: `Bagian ${idx}`, description: '', type: 'section', required: false }
        : { id: newId, label: `Pertanyaan ${idx}`, type: 'radio', options: ['Pilihan 1', 'Pilihan 2'], required: false };
    setFields((prev) => [...prev, nextItem]);
    setActiveFieldId(newId);
  };

  const handleDuplicateField = (idx: number) => {
    const src = fields[idx];
    if (!src) return;
    const copyId = `${src.type === 'section' ? 'sec' : 'field'}_${Date.now().toString(36)}_copy`;
    const copy: FormFieldItem = {
      ...src,
      id: copyId,
      label: `${src.label} (Salinan)`,
      options: src.options ? [...src.options] : undefined,
      visibleWhen: null,
    };
    setFields((prev) => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]);
    setActiveFieldId(copyId);
  };

  const handleMoveField = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= fields.length || fromIdx === toIdx) return;
    setFields((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
  };

  const handleFieldTypeChange = (idx: number, nextType: string) => {
    const field = fields[idx];
    if (!field) return;
    const needsOptions = nextType === 'dropdown' || nextType === 'radio' || nextType === 'checkbox';
    setFields((prev) =>
      prev.map((x, i) =>
        i === idx
          ? {
            ...x,
            type: nextType,
            required: nextType === 'section' ? false : x.required,
            options: needsOptions ? (x.options && x.options.length > 0 ? x.options : ['Pilihan 1', 'Pilihan 2']) : undefined,
          }
          : x
      )
    );
  };

  const handleRemoveField = (idx: number) => {
    if (fields.length <= 1) return;
    const targetId = fields[idx]?.id;
    setFields((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((x) => (x.visibleWhen?.sourceFieldId === targetId ? { ...x, visibleWhen: null } : x))
    );
  };

  const handleSaveForm = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    if (!newTitle.trim() || fields.length === 0) {
      setErrorMsg('Judul formulir wajib diisi.');
      return;
    }

    const preparedFields: FormFieldItem[] = fields.map((fld) => {
      const needsOptions = fld.type === 'dropdown' || fld.type === 'radio' || fld.type === 'checkbox';
      const cleanedOpts = needsOptions
        ? (fld.options ?? ['Pilihan 1']).map((s) => s.trim()).filter(Boolean)
        : undefined;
      const validPoints =
        isQuiz && fld.type !== 'section' && typeof fld.points === 'number' && Number.isFinite(fld.points) && fld.points > 0
          ? Math.round(fld.points * 100) / 100
          : undefined;
      const validKey =
        isQuiz && fld.type !== 'section'
          ? Array.isArray(fld.answerKey)
            ? fld.answerKey.map((x) => x.trim()).filter(Boolean)
            : typeof fld.answerKey === 'string' && fld.answerKey.trim()
              ? fld.answerKey.trim()
              : undefined
          : undefined;
      return {
        ...fld,
        label: fld.label.trim() || fld.id,
        description: fld.description?.trim() || undefined,
        required: fld.type === 'section' ? false : fld.required,
        options: needsOptions ? (cleanedOpts && cleanedOpts.length > 0 ? cleanedOpts : ['Pilihan 1']) : undefined,
        points: validPoints,
        answerKey: Array.isArray(validKey) ? (validKey.length > 0 ? validKey : undefined) : validKey,
        visibleWhen: fld.visibleWhen?.sourceFieldId ? fld.visibleWhen : null,
      };
    });

    const chosenTargetClass = newPurpose === 'registration' && targetClassId ? targetClassId : null;
    const parsedMax = newMaxSubmissions.trim() ? Number(newMaxSubmissions.trim()) : null;
    const maxSubmissions = parsedMax && parsedMax > 0 ? Math.floor(parsedMax) : null;

    const schemaPayload = {
      description: newDescription.trim(),
      confirmationMessage: newConfirmationMessage.trim(),
      requireParentalConsent: requireConsent,
      fields: preparedFields,
      targetClassId: chosenTargetClass,
      isQuiz,
      totalPointsTarget: isQuiz ? 100 : undefined,
      showScoreAfterSubmit: isQuiz ? showScoreAfterSubmit : false,
    };

    if (offlineMode) {
      if (editingFormId) {
        setForms((prev) =>
          prev.map((f) =>
            f.id === editingFormId
              ? {
                ...f,
                title: newTitle.trim(),
                purpose: newPurpose,
                status: newStatus,
                maxSubmissions,
                schemaJson: schemaPayload,
              }
              : f
          )
        );
        setNotice(`Perubahan pada formulir "${newTitle.trim()}" berhasil disimpan (mode contoh).`);
        showToast({ tone: 'info', message: `Perubahan formulir "${newTitle.trim()}" disimpan (mode contoh).` });
      } else {
        const created: FormItem = {
          id: `prev-form-${Date.now()}`,
          folderId: selectedFolderId ?? null,
          title: newTitle.trim(),
          purpose: newPurpose,
          status: newStatus,
          maxSubmissions,
          submissionCount: 0,
          schemaJson: schemaPayload,
        };
        setForms((prev) => [created, ...prev]);
        setSelectedId(created.id);
        setNotice(`Formulir "${created.title}" berhasil dibuat (mode contoh).`);
        showToast({ tone: 'info', message: `Formulir "${created.title}" berhasil dibuat (mode contoh).` });
      }
      setEditingFormId(null);
      setShowCreateForm(false);
      return;
    }

    try {
      if (editingFormId) {
        const updated = await updateFormApi(editingFormId, {
          title: newTitle.trim(),
          purpose: newPurpose,
          status: newStatus,
          maxSubmissions,
          schema: schemaPayload,
        });
        await loadForms();
        setSelectedId(updated.id);
        setNotice(`Perubahan formulir "${updated.title}" sudah disimpan.`);
        showToast({ tone: 'success', message: `Perubahan formulir "${updated.title}" sudah disimpan.` });
      } else {
        const created = await createFormApi({
          folderId: selectedFolderId ?? null,
          title: newTitle.trim(),
          purpose: newPurpose,
          status: newStatus,
          maxSubmissions,
          schema: schemaPayload,
        });
        await loadForms();
        setSelectedId(created.id);
        setNotice(`Formulir "${created.title}" berhasil dibuat dan siap dibagikan.`);
        showToast({ tone: 'success', message: `Formulir "${created.title}" berhasil dibuat.` });
      }
      setEditingFormId(null);
      setShowCreateForm(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan formulir.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleToggleFormStatus = async (form: FormItem) => {
    setErrorMsg(null);
    const nextStatus = form.status === 'published' ? 'closed' : 'published';
    if (offlineMode) {
      setForms((prev) => prev.map((f) => (f.id === form.id ? { ...f, status: nextStatus } : f)));
      setNotice(`Status formulir diubah menjadi "${getFormStatusLabel(nextStatus)}".`);
      showToast({ tone: 'info', message: `Status formulir diubah menjadi "${getFormStatusLabel(nextStatus)}".` });
      return;
    }
    try {
      await updateFormApi(form.id, { status: nextStatus });
      await loadForms();
      setNotice(`Formulir "${form.title}" sekarang berstatus ${getFormStatusLabel(nextStatus)}.`);
      showToast({ tone: 'success', message: `Formulir "${form.title}" sekarang berstatus ${getFormStatusLabel(nextStatus)}.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengubah status formulir.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleApproveSubmission = async (sub: FormSubmissionItem) => {
    if (!selectedForm) return;
    setErrorMsg(null);
    const isReg = selectedForm.purpose === 'registration';
    if (offlineMode) {
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === sub.id
            ? { ...s, approvalStatus: 'approved', provisionedStudentId: isReg ? 'prev-st-new' : null }
            : s
        )
      );
      setNotice(
        isReg
          ? 'Pendaftar disetujui dan otomatis masuk ke daftar siswa.'
          : 'Kiriman formulir ditandai sudah diterima.'
      );
      return;
    }
    try {
      await approveFormSubmissionApi(selectedForm.id, sub.id);
      const list = await listFormSubmissionsApi(selectedForm.id);
      setSubmissions(list);
      setNotice(
        isReg
          ? 'Pendaftar disetujui dan masuk ke daftar siswa.'
          : 'Kiriman formulir ditandai sudah diterima.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses kiriman.');
    }
  };

  const handleRejectSubmission = async (sub: FormSubmissionItem) => {
    if (!selectedForm) return;
    if (offlineMode) {
      setSubmissions((prev) => prev.map((s) => (s.id === sub.id ? { ...s, approvalStatus: 'rejected' } : s)));
      return;
    }
    try {
      await rejectFormSubmissionApi(selectedForm.id, sub.id);
      const list = await listFormSubmissionsApi(selectedForm.id);
      setSubmissions(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menolak kiriman.');
    }
  };

  const handleCreateLink = async (form: FormItem) => {
    if (offlineMode) {
      setShareUrlInfo(`https://uussrir.my.id/s/demo-${form.id.slice(-6)}`);
      showToast({ tone: 'info', title: 'Tautan Formulir Siap', message: 'Tautan formulir contoh berhasil dibuat.' });
      return;
    }
    try {
      const code = await openPromptDialog({
        title: 'Buat Tautan Bagikan Formulir',
        message: 'Opsional: masukkan kode sandi agar hanya siswa tertentu yang dapat membuka tautan ini. Kosongkan jika tanpa kode sandi.',
        inputLabel: 'Kode Sandi Tautan (Opsional)',
        inputHint: 'Kosongkan jika tanpa kode',
        confirmLabel: 'Buat Tautan',
        cancelLabel: 'Batal',
        allowEmpty: true,
      });
      if (code === null) return;
      const res = await createFormShareLinkApi(form.id, code.trim() || undefined);
      setShareUrlInfo(res.token ? toLocalClickableUrl(`/s/${res.token}`, res.appUrl) : res.appUrl);
      showToast({
        tone: 'success',
        title: 'Tautan Formulir Siap',
        message: 'Tautan formulir berhasil dibuat dan siap dibagikan.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat tautan formulir.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleDeleteForm = async (form: FormItem) => {
    const confirmed = await openConfirmDialog({
      title: 'Pindahkan Formulir ke Tempat Sampah?',
      message: `Formulir "${form.title}" akan dipindahkan ke Tempat Sampah dan masih dapat dipulihkan kembali dalam 30 hari.`,
      confirmLabel: 'Ya, Pindahkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!confirmed) return;
    if (offlineMode) {
      setForms((prev) => prev.filter((f) => f.id !== form.id));
      if (selectedId === form.id) setSelectedId(null);
      setNotice(`Formulir "${form.title}" dihapus (mode contoh).`);
      showToast({ tone: 'info', message: `Formulir "${form.title}" dipindahkan ke Tempat Sampah.` });
      return;
    }
    try {
      await softDeleteFormApi(form.id);
      await loadForms();
      if (selectedId === form.id) setSelectedId(null);
      setNotice(`Formulir "${form.title}" dipindahkan ke Tempat Sampah.`);
      showToast({ tone: 'success', message: `Formulir "${form.title}" dipindahkan ke Tempat Sampah.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus formulir.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  useEffect(() => {
    if (!formContextMenu) return;
    const onMouseDown = (e: globalThis.MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setFormContextMenu(null);
      }
    };
    const onScroll = () => setFormContextMenu(null);
    window.addEventListener('mousedown', onMouseDown);
    const frame = window.requestAnimationFrame(() => {
      window.addEventListener('scroll', onScroll, true);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [formContextMenu]);

  const handleCreateFormFolder = async (name: string, parentId: string | null) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => [
        ...prev,
        { id: `prev-ff-${Date.now()}`, name, parentId, scope: 'forms', createdAt: new Date().toISOString() },
      ]);
      setNotice(`Folder "${name}" ditambahkan (mode contoh).`);
      return;
    }
    try {
      await createFolderApi(name, parentId, 'forms');
      await loadForms();
      setNotice(`Folder "${name}" berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat folder formulir.');
    }
  };

  const handleRenameFormFolder = async (folderId: string, nextName: string) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: nextName } : f)));
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
      return;
    }
    try {
      await updateFolderApi(folderId, { name: nextName });
      await loadForms();
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah nama folder.');
    }
  };

  const handleMoveFormFolder = async (folderId: string, targetParentId: string | null) => {
    setErrorMsg(null);
    if (folderId === targetParentId) return;
    if (targetParentId && getDescendantFolderIds(folderId, folders).has(targetParentId)) {
      setErrorMsg('Folder tidak dapat dipindahkan ke dalam dirinya sendiri atau sub-foldernya.');
      return;
    }
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, parentId: targetParentId } : f)));
      setNotice('Folder formulir berhasil dipindahkan (mode contoh).');
      return;
    }
    try {
      await updateFolderApi(folderId, { parentId: targetParentId });
      await loadForms();
      setNotice('Folder formulir berhasil dipindahkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan folder.');
    }
  };

  const handleMoveForm = async (formId: string, targetFolderId: string | null) => {
    setErrorMsg(null);
    const destName = getFolderPathLabel(targetFolderId, folders, 'Semua Formulir');
    if (offlineMode) {
      setForms((prev) => prev.map((f) => (f.id === formId ? { ...f, folderId: targetFolderId } : f)));
      setNotice(`Formulir dipindahkan ke "${destName}" (mode contoh).`);
      return;
    }
    try {
      await updateFormApi(formId, { folderId: targetFolderId });
      await loadForms();
      setNotice(`Formulir dipindahkan ke "${destName}".`);
      showToast({ tone: 'success', message: `Formulir dipindahkan ke "${destName}".` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memindahkan formulir.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleDeleteFormFolder = async (folder: FolderItem) => {
    const confirmed = await openConfirmDialog({
      title: 'Hapus Folder Formulir?',
      message: `Folder "${folder.name}" akan dihapus. Formulir di dalamnya tetap aman dan dipindahkan ke Folder Utama.`,
      confirmLabel: 'Ya, Hapus Folder',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!confirmed) {
      return;
    }
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      setForms((prev) => prev.map((f) => (f.folderId === folder.id ? { ...f, folderId: null } : f)));
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      setNotice(`Folder "${folder.name}" dihapus (mode contoh).`);
      showToast({ tone: 'info', message: `Folder "${folder.name}" dihapus (mode contoh).` });
      return;
    }
    try {
      await softDeleteFolderApi(folder.id);
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      await loadForms();
      setNotice(`Folder "${folder.name}" dipindahkan ke Tempat Sampah.`);
      showToast({ tone: 'success', message: `Folder "${folder.name}" dipindahkan ke Tempat Sampah.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus folder.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const countFormsInFolder = (folderId: string) => {
    const scopeIds = getDescendantFolderIds(folderId, folders);
    return forms.filter((f) => f.folderId && scopeIds.has(f.folderId)).length;
  };

  const visibleForms = forms
    .filter((f) => {
      if (selectedFolderId) {
        const scopeIds = getDescendantFolderIds(selectedFolderId, folders);
        if (!f.folderId || !scopeIds.has(f.folderId)) return false;
      }
      if (explorerSearch.trim()) {
        const q = explorerSearch.trim().toLowerCase();
        const hay = `${f.title} ${getFormPurposeLabel(f.purpose)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (explorerSort === 'name' ? a.title.localeCompare(b.title) : 0));

  const getScoredFieldIds = (fieldList: FormFieldItem[]): Set<string> => {
    const withPoints = fieldList.filter(
      (f) => f.type !== 'section' && typeof f.points === 'number' && f.points > 0
    );
    if (withPoints.length > 0) {
      return new Set(withPoints.map((f) => f.id));
    }
    return new Set(
      fieldList
        .filter((f) => f.type !== 'section' && f.id !== 'f_nama_siswa' && !/^(?:pilih\s+)?nama/i.test(f.label))
        .map((f) => f.id)
    );
  };

  const scoredFieldIdSet = getScoredFieldIds(fields);
  const totalDraftPoints = Math.round(
    fields.reduce(
      (sum, f) => sum + (f.type !== 'section' && typeof f.points === 'number' && f.points > 0 ? f.points : 0),
      0
    ) * 100
  ) / 100;

  const handleDistributeWeightsEvenly = () => {
    const targetIds = Array.from(scoredFieldIdSet);
    if (targetIds.length === 0) return;
    const weights = distributeQuestionPoints(targetIds.length, 100);
    const weightById = new Map<string, number>();
    targetIds.forEach((id, idx) => weightById.set(id, weights[idx] ?? 0));
    setFields((prev) =>
      prev.map((f) => (weightById.has(f.id) ? { ...f, points: weightById.get(f.id) } : f))
    );
    setNotice(`Bobot nilai dibagikan merata untuk ${targetIds.length} nomor (total persis 100 poin).`);
  };

  const handleApplyBulkKeys = () => {
    const parsed = parseAnswerKeyText(bulkKeyInput);
    const entries = Object.entries(parsed);
    if (entries.length === 0) {
      setErrorMsg('Format kunci jawaban belum terbaca. Gunakan contoh: 1.A 2.C 3.B 4.D atau A, C, B, D.');
      return;
    }
    setErrorMsg(null);
    const targetFields = fields.filter((f) => scoredFieldIdSet.has(f.id));
    const appliedById = new Map<string, string>();
    targetFields.forEach((f, idx) => {
      const byPos = parsed[idx + 1];
      const numMatch = f.id.match(/^q_(\d+)$/) ?? f.label.match(/(\d+)/);
      const byNum = numMatch ? parsed[Number(numMatch[1])] : undefined;
      const val = byNum ?? byPos;
      if (val) appliedById.set(f.id, val);
    });
    setFields((prev) =>
      prev.map((f) => (appliedById.has(f.id) ? { ...f, answerKey: appliedById.get(f.id) } : f))
    );
    setNotice(`${appliedById.size} kunci jawaban berhasil diterapkan.`);
  };

  const handleLoadStudentsToField = async (fieldId: string) => {
    setErrorMsg(null);
    setLoadingStudentsFieldId(fieldId);
    try {
      if (offlineMode) {
        const demoOpts = ['8E01 NAMA PANJANG', '8E02 NAMA PANJANG'];
        setFields((prev) => prev.map((f) => (f.id === fieldId ? { ...f, options: demoOpts } : f)));
        setNotice('Daftar contoh nama siswa dimuat (mode contoh).');
        return;
      }
      const studentList = await listStudentsApi();
      const byClass = new Map<string, string[]>();
      for (const stu of studentList) {
        const activeEnr = stu.enrollments.find((e) => e.status === 'active') ?? stu.enrollments[0];
        const clsCode = (activeEnr?.className ?? 'UMUM').replace(/^kelas\s+/i, '').trim().toUpperCase();
        const arr = byClass.get(clsCode) ?? [];
        arr.push(stu.fullName.trim().toUpperCase());
        byClass.set(clsCode, arr);
      }
      const nextOptions: string[] = [];
      const sortedClasses = Array.from(byClass.keys()).sort((a, b) => a.localeCompare(b, 'id'));
      for (const clsCode of sortedClasses) {
        const names = (byClass.get(clsCode) ?? []).sort((a, b) => a.localeCompare(b, 'id'));
        names.forEach((name, idx) => {
          nextOptions.push(`${clsCode}${String(idx + 1).padStart(2, '0')} ${name}`);
        });
      }
      if (nextOptions.length === 0) {
        setErrorMsg('Belum ada data siswa aktif di menu Siswa & Kelas.');
        return;
      }
      setFields((prev) =>
        prev.map((f) => (f.id === fieldId ? { ...f, options: nextOptions.slice(0, 500) } : f))
      );
      setNotice(`Berhasil memuat ${Math.min(nextOptions.length, 500)} nama siswa dari Siswa & Kelas.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar siswa.');
    } finally {
      setLoadingStudentsFieldId(null);
    }
  };

  const activePreviewFields = showCreateForm ? fields : (selectedForm?.schemaJson.fields ?? []);
  const activePreviewTitle = showCreateForm ? newTitle || 'Formulir Tanpa Judul' : (selectedForm?.title ?? 'Pratinjau Formulir');
  const activePreviewDesc = showCreateForm ? newDescription : (selectedForm?.schemaJson.description ?? '');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0D3B66]">Formulir Multifungsi &amp; Survei</h1>
          <p className="mt-1 text-sm text-[#4B586B]">
            Susun formulir umum, survei, daftar hadir, atau pendaftaran siswa dengan tampilan kartu interaktif, bagikan tautan, lalu lihat ringkasan grafik dan ekspor ke Excel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {offlineMode && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-1 text-xs font-semibold text-[#7A5A12]">
              Mode Contoh
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              if (showCreateForm) {
                setShowCreateForm(false);
                setEditingFormId(null);
              } else {
                openNewFormBuilder();
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
          >
            <Plus className="h-4 w-4" />
            <span>{showCreateForm ? 'Tutup Form' : 'Buat Formulir Baru'}</span>
          </button>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void loadForms()} />}

      {notice && (
        <div className="rounded-xl border border-[#5F8F72]/40 bg-[#EAF4EE] px-4 py-2.5 text-xs font-medium text-[#2B593F]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-2.5 text-xs font-medium text-[#A61D2F]">
          {errorMsg}
        </div>
      )}
      {shareUrlInfo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-4 py-3 text-xs text-[#7A5A12]">
          <div className="min-w-0">
            <strong>Tautan Formulir:</strong>{' '}
            <a
              href={shareUrlInfo}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono-code break-all font-bold text-[#0D3B66] underline"
            >
              {shareUrlInfo}
            </a>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareUrlInfo);
                setNotice('Tautan formulir disalin.');
                showToast({ tone: 'success', message: 'Tautan formulir disalin ke papan klip.' });
              }}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold underline"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Tautan</span>
            </button>
            <button
              type="button"
              onClick={() => setShareUrlInfo(null)}
              className="cursor-pointer font-semibold underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Google Forms Interactive Canvas (Create / Edit Mode) */}
      {showCreateForm && (
        <form
          ref={editorContainerRef}
          onSubmit={handleSaveForm}
          className="space-y-4 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-lg font-bold text-[#0D3B66]">
                {editingFormId ? 'Ubah Formulir' : 'Buat Formulir Baru'}
              </span>
              {!editingFormId && (
                <div className="flex flex-wrap gap-1.5">
                  {FORM_STARTER_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${newPurpose === preset.purpose
                          ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                          : 'border-[#C4B7A0] bg-white text-[#0D3B66] hover:bg-[#F2EDE4]'
                        }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{editingFormId ? 'Simpan Perubahan' : 'Simpan & Terbitkan'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewAnswers({});
                  setPreviewOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#C4B7A0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Pratinjau Formulir</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false);
                  setEditingFormId(null);
                }}
                className="cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                Tutup
              </button>
            </div>
          </div>

          <div className="mx-auto grid max-w-4xl gap-4 @3xl:grid-cols-[minmax(0,1fr)_180px]">
            {/* Left/Center Single-Column Google Forms Canvas */}
            <div className="min-w-0 space-y-3.5">
              {/* Header Card */}
              <div className="rounded-2xl border border-[#E2D9C8] border-t-4 border-t-[#0D3B66] bg-white p-5 shadow-xs">
                <input
                  id="form-builder-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Judul formulir (klik untuk mengetik)..."
                  className="font-display w-full border-b border-transparent pb-1.5 text-xl font-bold text-[#0D3B66] focus:border-[#0D3B66] focus:outline-none"
                />
                <textarea
                  id="form-builder-desc"
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Deskripsi atau petunjuk pengisian formulir..."
                  className="mt-2 w-full border-b border-[#E2D9C8] pb-1.5 text-xs text-[#4B586B] focus:border-[#0D3B66] focus:outline-none"
                />

                <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4B586B]" htmlFor="form-builder-purpose">
                      Kegunaan
                    </label>
                    <select
                      id="form-builder-purpose"
                      value={newPurpose}
                      onChange={(e) => {
                        const p = e.target.value as FormPurpose;
                        setNewPurpose(p);
                        if (p === 'quiz') {
                          setIsQuiz(true);
                        }
                        if (!editingFormId) {
                          setRequireConsent(p === 'registration');
                        }
                      }}
                      className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-[#0D3B66]"
                    >
                      <option value="general">Formulir Umum</option>
                      <option value="quiz">Lembar Jawaban / Kuis</option>
                      <option value="survey">Survei &amp; Refleksi</option>
                      <option value="feedback">Umpan Balik</option>
                      <option value="attendance">Daftar Hadir / Izin</option>
                      <option value="event">Kegiatan / Tugas</option>
                      <option value="registration">Pendaftaran Siswa</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4B586B]" htmlFor="form-builder-status">
                      Status
                    </label>
                    <select
                      id="form-builder-status"
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as 'draft' | 'published' | 'closed')}
                      className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-[#0D3B66]"
                    >
                      <option value="published">Aktif (Bisa Diisi)</option>
                      <option value="draft">Draf</option>
                      <option value="closed">Ditutup</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#4B586B]" htmlFor="form-builder-max">
                      Batas Pengisi
                    </label>
                    <input
                      id="form-builder-max"
                      type="number"
                      min={1}
                      max={50000}
                      value={newMaxSubmissions}
                      onChange={(e) => setNewMaxSubmissions(e.target.value)}
                      placeholder="Tanpa batas"
                      className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                {newPurpose === 'registration' && classes.length > 0 && (
                  <div className="mt-2.5">
                    <select
                      value={targetClassId}
                      onChange={(e) => setTargetClassId(e.target.value)}
                      aria-label="Kelas tujuan pendaftaran"
                      className="w-full rounded-lg border border-[#C4B7A0] bg-[#EBF3FA] px-3 py-1.5 text-xs font-medium text-[#0D3B66]"
                    >
                      <option value="">Kelas Tujuan Pendaftaran (Opsional)</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          Otomatis masuk Kelas {cls.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  <input
                    id="form-builder-confirm"
                    type="text"
                    value={newConfirmationMessage}
                    onChange={(e) => setNewConfirmationMessage(e.target.value)}
                    placeholder="Pesan terima kasih setelah dikirim..."
                    className="w-full min-w-0 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1.5 text-xs"
                  />
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[#1A2433]">
                    <input
                      type="checkbox"
                      checked={requireConsent}
                      onChange={(e) => setRequireConsent(e.target.checked)}
                    />
                    <span>Minta persetujuan orang tua / wali</span>
                  </label>
                </div>

                <div className="mt-3 space-y-2.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0D3B66]">
                      <input
                        type="checkbox"
                        checked={isQuiz}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIsQuiz(checked);
                          if (checked && newPurpose === 'general') {
                            setNewPurpose('quiz');
                          }
                        }}
                      />
                      <span>Mode Penilaian Otomatis (Kunci Jawaban &amp; Bobot Nilai)</span>
                    </label>
                    {isQuiz && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-mono-code inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            Math.abs(totalDraftPoints - 100) < 0.05
                              ? 'bg-[#EAF4EE] text-[#2B593F]'
                              : 'bg-[#FEF6E2] text-[#7A5A12]'
                          }`}
                        >
                          Total Bobot: {totalDraftPoints} / 100 poin
                        </span>
                        <button
                          type="button"
                          onClick={handleDistributeWeightsEvenly}
                          className="cursor-pointer rounded-lg border border-[#0D3B66]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#EBF3FA]"
                        >
                          Bagi Bobot Rata (Total 100)
                        </button>
                      </div>
                    )}
                  </div>

                  {isQuiz && (
                    <div className="space-y-2 border-t border-[#E2D9C8] pt-2.5">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[#4B586B]">
                        <input
                          type="checkbox"
                          checked={showScoreAfterSubmit}
                          onChange={(e) => setShowScoreAfterSubmit(e.target.checked)}
                        />
                        <span>Tampilkan nilai otomatis setelah siswa mengirim jawaban</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={bulkKeyInput}
                          onChange={(e) => setBulkKeyInput(e.target.value)}
                          placeholder="Isi kunci jawaban massal, misal: 1.A 2.C 3.B 4.D atau A, C, B, D"
                          className="min-w-0 flex-1 basis-[220px] rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleApplyBulkKeys}
                          className="shrink-0 cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                        >
                          Terapkan Kunci
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Individual Question & Section Cards (Google Forms Canvas, Active-Card Expanded) */}
              {(() => {
                let draftQuestionOrder = 0;
                const typeLabels: Record<string, string> = {
                  short_text: 'Jawaban Singkat',
                  long_text: 'Paragraf',
                  radio: 'Pilihan Ganda',
                  checkbox: 'Kotak Centang',
                  dropdown: 'Dropdown',
                  rating: 'Bintang 1-5',
                  linear_scale: 'Skala 1-5',
                  date: 'Tanggal',
                  number: 'Angka',
                  email: 'Email',
                  phone: 'Nomor HP',
                  section: 'Pemisah Bagian',
                };
                return fields.map((fld, idx) => {
                  const isActive = activeFieldId === fld.id || (activeFieldId === null && idx === 0);
                  const isSection = fld.type === 'section';
                  if (!isSection) draftQuestionOrder += 1;
                  const needsOptions = fld.type === 'dropdown' || fld.type === 'radio' || fld.type === 'checkbox';
                  const headerTag = isSection
                    ? 'Judul Bagian (Pemisah)'
                    : /^Nomor\s+\d+\b/i.test(fld.label.trim())
                      ? fld.label.trim()
                      : `Pertanyaan ${draftQuestionOrder}`;

                  if (!isActive) {
                    const optsCount = fld.options?.length ?? 0;
                    const optSummary =
                      optsCount > 6
                        ? `${optsCount} pilihan`
                        : optsCount > 0
                          ? fld.options!.join(', ')
                          : '';
                    return (
                      <div
                        key={fld.id}
                        draggable
                        onClick={() => setActiveFieldId(fld.id)}
                        onDragStart={() => setDraggedFieldIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (draggedFieldIdx !== null && draggedFieldIdx !== idx) {
                            handleMoveField(draggedFieldIdx, idx);
                          }
                          setDraggedFieldIdx(null);
                        }}
                        className={`cursor-pointer rounded-2xl border bg-white p-3.5 shadow-xs transition-colors hover:border-[#C4B7A0] ${
                          isSection ? 'border-[#C79A3A] border-t-4 border-t-[#C79A3A] bg-[#FEF6E2]/35' : 'border-[#E2D9C8]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <span className="inline-flex shrink-0 cursor-grab items-center text-[#6E7A8A]">
                              <GripVertical className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-bold text-[#0D3B66]">
                                {isSection ? fld.label || 'Bagian Tanpa Judul' : `${draftQuestionOrder}. ${fld.label || 'Pertanyaan Tanpa Judul'}`}
                                {fld.required && !isSection ? ' *' : ''}
                              </div>
                              {(fld.description || optSummary) && (
                                <div className="mt-0.5 truncate text-[11px] text-[#6E7A8A]">
                                  {optSummary || fld.description}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {isQuiz && typeof fld.points === 'number' && fld.points > 0 && (
                              <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2 py-0.5 font-bold text-[#7A5A12]">
                                {fld.points} poin
                              </span>
                            )}
                            {isQuiz && fld.answerKey && (
                              <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2 py-0.5 font-bold text-[#2B593F]">
                                Kunci: {Array.isArray(fld.answerKey) ? fld.answerKey.join(', ') : fld.answerKey}
                              </span>
                            )}
                            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FAF8F5] px-2 py-0.5 font-medium text-[#4B586B]">
                              {typeLabels[fld.type] ?? fld.type}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveFieldId(fld.id);
                              }}
                              className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-1 font-semibold text-[#0D3B66] hover:bg-[#EBF3FA]"
                            >
                              Ubah
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const prevFields = fields.slice(0, idx).filter((pf) => pf.type !== 'section');
                  const inlineOptionLimit = expandedOptionFieldIds[fld.id] ? 30 : 8;
                  const totalOpts = fld.options?.length ?? 0;

                  return (
                    <div
                      key={fld.id}
                      draggable
                      onClick={() => setActiveFieldId(fld.id)}
                      onDragStart={() => setDraggedFieldIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (draggedFieldIdx !== null && draggedFieldIdx !== idx) {
                          handleMoveField(draggedFieldIdx, idx);
                        }
                        setDraggedFieldIdx(null);
                      }}
                      className={`rounded-2xl border bg-white p-4 shadow-xs transition-all ${isSection
                          ? 'border-[#C79A3A] border-t-4 border-t-[#C79A3A]'
                          : 'border-[#0D3B66] border-l-4 border-l-[#0D3B66]'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#6E7A8A]">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex cursor-grab items-center text-[#6E7A8A]" title="Seret untuk mengatur urutan">
                            <GripVertical className="h-4 w-4" />
                          </span>
                          <span className="font-semibold text-[#0D3B66]">
                            {headerTag}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveField(idx, idx - 1)}
                            aria-label={`Geser ke atas ${fld.label}`}
                            className="cursor-pointer rounded p-1 hover:bg-[#FAF8F5] disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === fields.length - 1}
                            onClick={() => handleMoveField(idx, idx + 1)}
                            aria-label={`Geser ke bawah ${fld.label}`}
                            className="cursor-pointer rounded p-1 hover:bg-[#FAF8F5] disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={fld.label}
                          onChange={(e) =>
                            setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                          }
                          placeholder={isSection ? 'Judul bagian...' : 'Ketik pertanyaan di sini...'}
                          className="min-w-0 flex-1 basis-[220px] rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-sm font-medium text-[#0D3B66] focus:border-[#0D3B66] focus:bg-white focus:outline-none"
                        />
                        <select
                          value={fld.type}
                          onChange={(e) => handleFieldTypeChange(idx, e.target.value)}
                          className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs font-semibold text-[#0D3B66] sm:w-52"
                        >
                          <option value="short_text">Jawaban Singkat</option>
                          <option value="long_text">Paragraf</option>
                          <option value="radio">Pilihan Ganda (Satu Jawaban)</option>
                          <option value="checkbox">Kotak Centang (Banyak Jawaban)</option>
                          <option value="dropdown">Menu Tarik-Turun (Dropdown)</option>
                          <option value="rating">Penilaian Bintang (1-5)</option>
                          <option value="linear_scale">Skala Angka (1-5)</option>
                          <option value="date">Tanggal</option>
                          <option value="number">Angka</option>
                          <option value="email">Email</option>
                          <option value="phone">Nomor HP</option>
                          <option value="section">Pemisah Bagian (Judul)</option>
                        </select>
                      </div>

                      <input
                        type="text"
                        value={fld.description ?? ''}
                        onChange={(e) =>
                          setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))
                        }
                        placeholder={isSection ? 'Keterangan sub-bagian (opsional)...' : 'Keterangan bantuan pertanyaan (opsional)...'}
                        className="mt-2 w-full border-b border-[#E2D9C8] pb-1 text-xs text-[#4B586B] focus:border-[#0D3B66] focus:outline-none"
                      />

                      {/* Google Forms-style per-option editor */}
                      {needsOptions && (
                        <div className="mt-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (bulkOptionsFieldId === fld.id) {
                                  setBulkOptionsFieldId(null);
                                } else {
                                  setBulkOptionsFieldId(fld.id);
                                  setBulkOptionsDraft((fld.options ?? []).join('\n'));
                                }
                              }}
                              className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                            >
                              {bulkOptionsFieldId === fld.id ? 'Tutup Edit Massal' : 'Edit Daftar Massal'}
                            </button>
                            {fld.type === 'dropdown' && (
                              <button
                                type="button"
                                disabled={loadingStudentsFieldId === fld.id}
                                onClick={() => void handleLoadStudentsToField(fld.id)}
                                className="cursor-pointer rounded-lg border border-[#0D3B66]/25 bg-[#EBF3FA] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#dceaf7] disabled:opacity-55"
                              >
                                {loadingStudentsFieldId === fld.id ? 'Memuat Siswa...' : 'Muat dari Siswa & Kelas'}
                              </button>
                            )}
                            {totalOpts > 8 && (
                              <span className="text-[11px] text-[#6E7A8A]">
                                Total {totalOpts} pilihan
                              </span>
                            )}
                          </div>

                          {bulkOptionsFieldId === fld.id ? (
                            <div className="space-y-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
                              <p className="text-[11px] text-[#4B586B]">
                                Tempel atau ketik daftar pilihan (satu baris per pilihan, misal: 8E01 NAMA PANJANG).
                              </p>
                              <textarea
                                rows={6}
                                value={bulkOptionsDraft}
                                onChange={(e) => setBulkOptionsDraft(e.target.value)}
                                className="font-mono-code w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const lines = bulkOptionsDraft
                                      .split(/\r?\n/)
                                      .map((s) => s.trim())
                                      .filter(Boolean)
                                      .slice(0, 500);
                                    if (lines.length > 0) {
                                      setFields((prev) =>
                                        prev.map((x, i) => (i === idx ? { ...x, options: lines } : x))
                                      );
                                      setBulkOptionsFieldId(null);
                                    }
                                  }}
                                  className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white"
                                >
                                  Simpan Daftar Pilihan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBulkOptionsFieldId(null)}
                                  className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-3 py-1.5 text-xs font-medium text-[#4B586B]"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {(fld.options ?? ['Pilihan 1'])
                                .slice(0, inlineOptionLimit)
                                .map((optVal, optIdx) => (
                                  <div key={optIdx} className="flex items-center gap-2 text-xs">
                                    <span className="font-mono-code w-5 shrink-0 text-center text-[#6E7A8A]">
                                      {fld.type === 'radio' ? '( )' : fld.type === 'checkbox' ? '[ ]' : `${optIdx + 1}.`}
                                    </span>
                                    <input
                                      type="text"
                                      value={optVal}
                                      onChange={(e) => {
                                        const nextOpts = [...(fld.options ?? ['Pilihan 1'])];
                                        nextOpts[optIdx] = e.target.value;
                                        setFields((prev) =>
                                          prev.map((x, i) => (i === idx ? { ...x, options: nextOpts } : x))
                                        );
                                      }}
                                      className="min-w-0 flex-1 border-b border-[#E2D9C8] py-1 text-xs text-[#1E293B] focus:border-[#0D3B66] focus:outline-none"
                                    />
                                    {totalOpts > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextOpts = (fld.options ?? []).filter((_, k) => k !== optIdx);
                                          setFields((prev) =>
                                            prev.map((x, i) => (i === idx ? { ...x, options: nextOpts } : x))
                                          );
                                        }}
                                        aria-label="Hapus pilihan"
                                        className="cursor-pointer rounded p-1 text-[#6E7A8A] hover:bg-[#FDECEE] hover:text-[#A61D2F]"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              {totalOpts > 8 && (
                                <div className="flex flex-wrap items-center gap-3 pl-7 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedOptionFieldIds((prev) => ({ ...prev, [fld.id]: !prev[fld.id] }))
                                    }
                                    className="cursor-pointer font-semibold text-[#4B586B] hover:text-[#0D3B66] hover:underline"
                                  >
                                    {expandedOptionFieldIds[fld.id]
                                      ? 'Ringkas daftar pilihan'
                                      : `Lihat lebih banyak (${Math.min(totalOpts, 30)} dari ${totalOpts})`}
                                  </button>
                                  {totalOpts > 30 && (
                                    <span className="text-[#6E7A8A]">
                                      Gunakan Edit Daftar Massal untuk menyunting seluruh {totalOpts} pilihan sekaligus.
                                    </span>
                                  )}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const nextOpts = [...(fld.options ?? []), `Pilihan ${(fld.options?.length ?? 0) + 1}`];
                                  setFields((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, options: nextOpts } : x))
                                  );
                                }}
                                className="mt-1 inline-flex cursor-pointer items-center gap-1 pl-7 text-xs font-semibold text-[#0D3B66] hover:underline"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Tambah pilihan</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {isQuiz && !isSection && (
                        <div className="mt-3 grid gap-2.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-2.5 text-xs sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-[#4B586B]">
                              Bobot Poin
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              step="0.01"
                              value={typeof fld.points === 'number' ? fld.points : ''}
                              onChange={(e) => {
                                const rawNum = e.target.value.trim();
                                const val = rawNum === '' ? undefined : Number(rawNum);
                                setFields((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, points: val !== undefined && Number.isFinite(val) ? val : undefined } : x
                                  )
                                );
                              }}
                              placeholder="Opsional (misal 2.5)"
                              className="font-mono-code w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-[#4B586B]">
                              Kunci Jawaban
                            </label>
                            {(fld.type === 'radio' || fld.type === 'dropdown') && fld.options && fld.options.length > 0 ? (
                              <select
                                value={typeof fld.answerKey === 'string' ? fld.answerKey : ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFields((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, answerKey: val || undefined } : x))
                                  );
                                }}
                                className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66]"
                              >
                                <option value="">Belum diisi</option>
                                {fld.options.slice(0, 50).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={Array.isArray(fld.answerKey) ? fld.answerKey.join(', ') : (fld.answerKey ?? '')}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFields((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, answerKey: val || undefined } : x))
                                  );
                                }}
                                placeholder="Jawaban benar..."
                                className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                              />
                            )}
                          </div>
                        </div>
                      )}

                      {fld.type === 'rating' && (
                        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#C79A3A]">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <span key={star} className="inline-flex items-center gap-0.5 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-1">
                              <Star className="h-3.5 w-3.5" />
                              <span>{star}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      {fld.type === 'linear_scale' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B586B]">
                          <span>Kurang</span>
                          {[1, 2, 3, 4, 5].map((num) => (
                            <span key={num} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] font-bold text-[#0D3B66]">
                              {num}
                            </span>
                          ))}
                          <span>Sangat Baik</span>
                        </div>
                      )}

                      {/* Bottom Card Toolbar */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D9C8] pt-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {!isSection && prevFields.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={fld.visibleWhen?.sourceFieldId ?? ''}
                                onChange={(e) => {
                                  const sourceFieldId = e.target.value;
                                  setFields((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? {
                                          ...x,
                                          visibleWhen: sourceFieldId
                                            ? { sourceFieldId, operator: 'equals', value: x.visibleWhen?.value ?? '' }
                                            : null,
                                        }
                                        : x
                                    )
                                  );
                                }}
                                className="max-w-[160px] min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2 py-1 text-[11px]"
                              >
                                <option value="">Selalu tampil</option>
                                {prevFields.map((pf) => (
                                  <option key={pf.id} value={pf.id}>
                                    Jika &quot;{pf.label}&quot; =
                                  </option>
                                ))}
                              </select>
                              {fld.visibleWhen?.sourceFieldId && (
                                <input
                                  type="text"
                                  value={String(fld.visibleWhen.value ?? '')}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setFields((prev) =>
                                      prev.map((x, i) =>
                                        i === idx && x.visibleWhen
                                          ? { ...x, visibleWhen: { ...x.visibleWhen, value: nextVal } }
                                          : x
                                      )
                                    );
                                  }}
                                  placeholder="Nilai syarat..."
                                  className="w-28 rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-[11px]"
                                />
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleDuplicateField(idx)}
                            aria-label={`Duplikat ${fld.label}`}
                            className="inline-flex cursor-pointer items-center gap-1 text-[#0D3B66] hover:underline"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Duplikat</span>
                          </button>
                          {fields.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveField(idx)}
                              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#A61D2F] hover:underline"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          )}
                          {!isSection && (
                            <label className="flex cursor-pointer items-center gap-1.5 border-l border-[#E2D9C8] pl-3 font-semibold text-[#0D3B66]">
                              <input
                                type="checkbox"
                                checked={fld.required}
                                onChange={(e) =>
                                  setFields((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, required: e.target.checked } : x))
                                  )
                                }
                              />
                              <span>Wajib</span>
                            </label>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Right Sticky Google Forms Tool Rail */}
            <div className="space-y-2.5 @3xl:sticky @3xl:top-20 @3xl:self-start">
              <div className="rounded-2xl border border-[#E2D9C8] bg-white p-3 shadow-xs">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">Alat Susun</div>
                <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-1">
                  <button
                    type="button"
                    onClick={() => handleAddField('question')}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#0D3B66]/25 bg-[#EBF3FA] px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#dceaf7]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Pertanyaan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddField('section')}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-2 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
                  >
                    <Heading2 className="h-3.5 w-3.5" />
                    <span>Tambah Bagian</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAnswers({});
                      setPreviewOpen(true);
                    }}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E2D9C8] bg-white px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Pratinjau</span>
                  </button>
                </div>

                <div className="mt-3 border-t border-[#E2D9C8] pt-3 space-y-2">
                  <button
                    type="submit"
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0D3B66] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{editingFormId ? 'Simpan Perubahan' : 'Simpan & Terbitkan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateForm(false);
                      setEditingFormId(null);
                    }}
                    className="w-full cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-2 text-xs font-semibold text-[#4B586B] hover:bg-[#FAF8F5]"
                  >
                    Batal
                  </button>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      <ExplorerBreadcrumbBar
        folders={folders}
        selectedFolderId={selectedFolderId}
        onSelectFolder={setSelectedFolderId}
        rootLabel="Semua Formulir"
        searchQuery={explorerSearch}
        onSearchChange={setExplorerSearch}
        searchPlaceholder="Cari judul atau tujuan formulir..."
        sortBy={explorerSort}
        onSortChange={setExplorerSort}
        dragPayload={dragPayload}
        setDragPayload={setDragPayload}
        dropHoverFolderId={dropHoverFolderId}
        setDropHoverFolderId={setDropHoverFolderId}
        onMoveFolder={handleMoveFormFolder}
        onMoveItem={handleMoveForm}
        countDirectInFolder={(fid) => forms.filter((f) => f.folderId === fid).length}
        unitLabel="formulir"
      />

      <div className="grid gap-5 @4xl:grid-cols-[290px_minmax(0,1fr)]">
        {/* Left: Folder Explorer + Form List */}
        <div className="min-w-0 space-y-4">
          <ExplorerFolderSidebar
            folders={folders}
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
            rootLabel="Semua Formulir"
            totalRootCount={forms.length}
            countForFolder={countFormsInFolder}
            onCreateFolder={handleCreateFormFolder}
            onRenameFolder={handleRenameFormFolder}
            onMoveFolder={handleMoveFormFolder}
            onMoveItem={handleMoveForm}
            onDeleteFolder={handleDeleteFormFolder}
            dragPayload={dragPayload}
            setDragPayload={setDragPayload}
            dropHoverFolderId={dropHoverFolderId}
            setDropHoverFolderId={setDropHoverFolderId}
            createPlaceholder="Buat folder formulir baru..."
          />

          <div className="rounded-2xl border border-[#E2D9C8] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#6E7A8A]">
                Daftar Formulir ({visibleForms.length})
              </h2>
              <span className="text-[10px] text-[#6E7A8A]">Seret ke folder</span>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {visibleForms.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2D9C8] bg-[#FAF8F5] px-3 py-5 text-center text-xs text-[#6E7A8A]">
                  Belum ada formulir di folder ini. Buat baru atau seret formulir ke sini.
                </div>
              ) : (
                visibleForms.map((f) => {
                  const isActive = selectedId === f.id;
                  const pathLabel = getFolderPathLabel(f.folderId, folders, 'Semua Formulir');
                  return (
                    <div
                      key={f.id}
                      draggable
                      onDragStart={(e) => {
                        const payload: ExplorerDragPayload = { kind: 'item', id: f.id };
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
                        openContextMenuAt(f, e.clientX, e.clientY);
                      }}
                      className={`group flex items-start gap-1 rounded-xl border p-1.5 transition-colors ${isActive ? 'border-[#0D3B66] bg-[#0D3B66] text-white' : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#0D3B66] hover:bg-[#F2EDE4]'
                        }`}
                    >
                      <div className="min-w-0 flex-1 px-1.5 py-1 text-left text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setSelectedId(f.id)}
                          className="w-full cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <GripVertical className="h-3.5 w-3.5 shrink-0 opacity-60" />
                            <span className="truncate">{f.title}</span>
                          </div>
                          <div className="mt-0.5 pl-5 text-[11px] opacity-85">
                            {getFormPurposeLabel(f.purpose)} | {getFormStatusLabel(f.status)}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(f.folderId ?? null)}
                          className={`mt-1 ml-5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${isActive ? 'bg-white/15 text-[#F6E8D2] hover:bg-white/25' : 'bg-white text-[#4B586B] hover:text-[#0D3B66]'
                            }`}
                        >
                          <Folder className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">Lokasi: {pathLabel}</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openContextMenuAt(f, e.clientX, e.clientY);
                        }}
                        aria-label={`Opsi formulir ${f.title}`}
                        className={`shrink-0 cursor-pointer rounded-lg p-1.5 ${isActive ? 'hover:bg-white/20' : 'text-[#4B586B] hover:bg-[#E2D9C8]/60'
                          }`}
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right: Google Forms Tabs (Pertanyaan | Jawaban | Pengaturan) */}
        <div className="min-w-0 break-words rounded-2xl border border-[#E2D9C8] bg-white p-4 sm:p-5">
          {!selectedForm ? (
            <div className="py-12 text-center text-xs text-[#6E7A8A]">
              Pilih formulir di panel kiri untuk mengubah pertanyaan, melihat ringkasan jawaban, atau mengunduh data ke Excel.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2D9C8] pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                      {getFormPurposeLabel(selectedForm.purpose)}
                    </span>
                    <span
                      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${selectedForm.status === 'published'
                          ? 'bg-[#EAF4EE] text-[#2B593F]'
                          : selectedForm.status === 'closed'
                            ? 'bg-[#FDECEE] text-[#A61D2F]'
                            : 'bg-[#FEF6E2] text-[#7A5A12]'
                        }`}
                    >
                      {getFormStatusLabel(selectedForm.status)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFolderId(selectedForm.folderId ?? null)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#4B586B] hover:text-[#0D3B66]"
                    >
                      <Folder className="h-3 w-3 text-[#C79A3A]" />
                      <span>Lokasi: {getFolderPathLabel(selectedForm.folderId, folders, 'Semua Formulir')}</span>
                    </button>
                  </div>
                  <h2 className="mt-1.5 font-display text-lg font-bold text-[#0D3B66]">{selectedForm.title}</h2>
                  {selectedForm.schemaJson.description && (
                    <p className="mt-1 text-xs text-[#4B586B]">{selectedForm.schemaJson.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => openEditForm(selectedForm)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#0D3B66]/25 bg-white px-3 py-1.5 font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Ubah Formulir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMoveFormTarget(selectedForm)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                    <span>Pindahkan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAnswers({});
                      setPreviewOpen(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Pratinjau</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateLink(selectedForm)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-3 py-1.5 font-semibold text-white"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Kirim / Buat Tautan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteForm(selectedForm)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-3 py-1.5 font-semibold text-[#A61D2F] hover:bg-[#fbdce1]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>

              {/* Centered Google Forms Navigation Strip */}
              <div className="flex flex-wrap items-center justify-center gap-2 border-b border-[#E2D9C8] pb-3 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFormTab('questions')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 ${formTab === 'questions' ? 'bg-[#0D3B66] text-white' : 'bg-[#FAF8F5] text-[#4B586B] hover:bg-[#F2EDE4]'
                    }`}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  <span>Pertanyaan ({selectedForm.schemaJson.fields.filter((f) => f.type !== 'section').length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormTab('responses')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 ${formTab === 'responses' ? 'bg-[#0D3B66] text-white' : 'bg-[#FAF8F5] text-[#4B586B] hover:bg-[#F2EDE4]'
                    }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>Jawaban ({submissions.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormTab('settings')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 ${formTab === 'settings' ? 'bg-[#0D3B66] text-white' : 'bg-[#FAF8F5] text-[#4B586B] hover:bg-[#F2EDE4]'
                    }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Pengaturan</span>
                </button>
              </div>

              {formTab === 'questions' && (
                <div className="space-y-3">
                  {(selectedForm.purpose === 'quiz' ||
                    selectedForm.schemaJson.isQuiz ||
                    selectedForm.schemaJson.fields.some((f) => typeof f.points === 'number' && f.points > 0)) && (() => {
                    const scored = selectedForm.schemaJson.fields.filter(
                      (f) => f.type !== 'section' && typeof f.points === 'number' && f.points > 0
                    );
                    const totalPts = Math.round(scored.reduce((s, f) => s + (f.points ?? 0), 0) * 100) / 100;
                    const keyedCount = scored.filter((f) =>
                      Array.isArray(f.answerKey) ? f.answerKey.length > 0 : Boolean(String(f.answerKey ?? '').trim())
                    ).length;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0D3B66]/20 bg-[#EBF3FA] px-4 py-2.5 text-xs font-semibold text-[#0D3B66]">
                        <span>
                          Lembar Jawaban Berbobot: {scored.length} nomor | Total Bobot: {totalPts} poin
                        </span>
                        <span className="font-mono-code">
                          Kunci Terisi: {keyedCount}/{scored.length}
                        </span>
                      </div>
                    );
                  })()}
                  {(() => {
                    let questionOrder = 0;
                    return selectedForm.schemaJson.fields.map((fld) => {
                      if (fld.type !== 'section') questionOrder += 1;
                      const isExpanded = Boolean(expandedOptionFieldIds[fld.id]);
                      const opts = fld.options ?? [];
                      const visibleOpts = isExpanded || opts.length <= 12 ? opts : opts.slice(0, 8);
                      const displayLabel =
                        fld.type === 'section'
                          ? fld.label
                          : /^Nomor\s+\d+\b/i.test(fld.label.trim())
                            ? fld.label
                            : `${questionOrder}. ${fld.label}`;
                      return (
                        <div
                          key={fld.id}
                          className={`rounded-xl border p-3.5 text-xs ${fld.type === 'section'
                              ? 'border-[#C79A3A] border-t-4 border-t-[#C79A3A] bg-[#FEF6E2]/50'
                              : 'border-[#E2D9C8] bg-[#FAF8F5]'
                            }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#0D3B66]">
                              {displayLabel}
                              {fld.required ? ' *' : ''}
                            </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {typeof fld.points === 'number' && fld.points > 0 && (
                              <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-[11px] font-bold text-[#7A5A12]">
                                {fld.points} poin
                              </span>
                            )}
                            {fld.answerKey && (
                              <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-bold text-[#2B593F]">
                                Kunci: {Array.isArray(fld.answerKey) ? fld.answerKey.join(', ') : fld.answerKey}
                              </span>
                            )}
                            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#4B586B]">
                              {fld.type === 'section'
                                ? 'Pemisah Bagian'
                                : fld.type === 'checkbox'
                                  ? 'Kotak Centang'
                                  : fld.type === 'radio'
                                    ? 'Pilihan Tunggal'
                                    : fld.type === 'dropdown'
                                      ? 'Dropdown'
                                      : fld.type === 'rating'
                                        ? 'Bintang 1-5'
                                        : fld.type === 'linear_scale'
                                          ? 'Skala 1-5'
                                          : fld.type}
                            </span>
                          </div>
                        </div>
                        {fld.description && <p className="mt-1 text-[11px] text-[#4B586B]">{fld.description}</p>}
                        {opts.length > 0 && (
                          <div className="mt-2 space-y-1.5">
                            <div className="flex flex-wrap gap-1.5">
                              {visibleOpts.map((opt) => (
                                <span key={opt} className="rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1 text-[11px] text-[#1E293B]">
                                  {opt}
                                </span>
                              ))}
                            </div>
                            {opts.length > 12 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedOptionFieldIds((prev) => ({ ...prev, [fld.id]: !prev[fld.id] }))
                                }
                                className="cursor-pointer text-[11px] font-semibold text-[#0D3B66] hover:underline"
                              >
                                {isExpanded ? 'Ringkas daftar pilihan' : `Lihat semua (${opts.length} pilihan)`}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
                </div>
              )}

              {formTab === 'responses' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setResponseSubTab('summary')}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 ${responseSubTab === 'summary' ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'bg-[#FAF8F5] text-[#4B586B]'
                          }`}
                      >
                        Ringkasan Grafik
                      </button>
                      <button
                        type="button"
                        onClick={() => setResponseSubTab('individual')}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 ${responseSubTab === 'individual' ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'bg-[#FAF8F5] text-[#4B586B]'
                          }`}
                      >
                        Daftar Per Pengisi ({submissions.length})
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <a
                        href={offlineMode ? '#export-csv' : `/api/v1/forms/${selectedForm.id}/export?format=csv`}
                        onClick={(e) => {
                          if (offlineMode) {
                            e.preventDefault();
                            setNotice('File CSV aman siap diunduh dan langsung bisa dibuka di Excel.');
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#EAF4EE] px-3 py-1.5 font-semibold text-[#2B593F]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh CSV</span>
                      </a>
                      <a
                        href={offlineMode ? '#export-xlsx' : `/api/v1/forms/${selectedForm.id}/export?format=xlsx`}
                        onClick={(e) => {
                          if (offlineMode) {
                            e.preventDefault();
                            setNotice('File Excel siap diunduh dengan format tabel yang aman.');
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#FEF6E2] px-3 py-1.5 font-semibold text-[#7A5A12]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh Excel</span>
                      </a>
                    </div>
                  </div>

                  {selectedForm.purpose === 'registration' && onOpenBulkImport && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0D3B66]/20 bg-[#EBF3FA] px-4 py-3 text-xs text-[#0D3B66]">
                      <div className="min-w-0 flex-1">
                        <strong>Buat Akun Siswa Massal dari Hasil Formulir:</strong> Unduh hasil tanggapan dalam format CSV atau Excel di atas, lalu unggah file tersebut untuk membuat seluruh akun siswa sekaligus.
                      </div>
                      <button
                        type="button"
                        onClick={onOpenBulkImport}
                        className="shrink-0 cursor-pointer rounded-xl bg-[#0D3B66] px-3.5 py-2 font-semibold text-white hover:bg-[#092B4C]"
                      >
                        Lanjut ke Impor Akun Massal
                      </button>
                    </div>
                  )}

                  {submissions.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#6E7A8A]">Belum ada tanggapan pada formulir ini.</p>
                  ) : responseSubTab === 'summary' ? (
                    <div className="space-y-3">
                      {selectedForm.schemaJson.fields
                        .filter((f) => f.type !== 'section')
                        .map((fld) => {
                          const answersForField = submissions
                            .map((s) => s.answersJson[fld.id])
                            .filter((v) => v !== undefined && v !== null && String(v).trim() !== '');
                          return (
                            <div key={fld.id} className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-xs">
                              <div className="font-bold text-[#0D3B66]">{fld.label}</div>
                              <div className="mt-0.5 text-[11px] text-[#6E7A8A]">{answersForField.length} tanggapan</div>

                              {(fld.type === 'radio' || fld.type === 'dropdown' || fld.type === 'checkbox') && fld.options ? (
                                <div className="mt-3 space-y-2">
                                  {fld.options.map((opt) => {
                                    const hits = answersForField.filter((v) =>
                                      Array.isArray(v) ? v.includes(opt) : String(v) === opt
                                    ).length;
                                    const pct = answersForField.length > 0 ? Math.round((hits / answersForField.length) * 100) : 0;
                                    return (
                                      <div key={opt} className="space-y-1">
                                        <div className="flex justify-between text-[11px]">
                                          <span className="font-medium text-[#1E293B]">{opt}</span>
                                          <span className="font-mono-code font-semibold text-[#0D3B66]">
                                            {hits} ({pct}%)
                                          </span>
                                        </div>
                                        <div className="h-2 overflow-hidden rounded-full bg-white">
                                          <div className="h-full bg-[#0D3B66]" style={{ width: `${pct}%` }} />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : fld.type === 'rating' || fld.type === 'linear_scale' ? (() => {
                                const nums = answersForField.map(Number).filter(Number.isFinite);
                                const avg = nums.length > 0 ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1) : '0';
                                return (
                                  <div className="mt-2.5 flex items-center gap-3">
                                    <span className="font-mono-code text-lg font-bold text-[#0D3B66]">{avg} / 5</span>
                                    <span className="text-[11px] text-[#4B586B]">Rata-rata dari {nums.length} penilai</span>
                                  </div>
                                );
                              })() : (
                                <div className="mt-2.5 flex flex-wrap gap-1.5">
                                  {answersForField.slice(0, 6).map((v, i) => (
                                    <span key={i} className="rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1 text-[11px] text-[#1E293B]">
                                      {Array.isArray(v) ? v.join(', ') : String(v)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {submissions.map((sub) => {
                        const firstFieldVal = selectedForm.schemaJson.fields.find((f) => f.type !== 'section')
                          ? sub.answersJson[selectedForm.schemaJson.fields.find((f) => f.type !== 'section')!.id]
                          : undefined;
                        const headingName =
                          sub.answersJson.fullName ??
                          sub.answersJson.nama ??
                          sub.answersJson.nama_siswa ??
                          sub.answersJson.pengisi ??
                          firstFieldVal ??
                          sub.id;
                        return (
                          <div
                            key={sub.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[#0D3B66]">{String(headingName)}</span>
                                {sub.grading?.isGraded && (
                                  <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-bold text-[#2B593F]">
                                    Nilai: {sub.grading.score100} / 100 ({sub.grading.correctCount}/{sub.grading.gradedCount} benar)
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 text-[11px] text-[#4B586B]">
                                {Object.entries(sub.answersJson)
                                  .map(([k, v]) => {
                                    const fieldLabel = selectedForm.schemaJson.fields.find((f) => f.id === k)?.label ?? k;
                                    const displayVal = Array.isArray(v) ? v.join(', ') : String(v);
                                    return `${fieldLabel}: ${displayVal}`;
                                  })
                                  .join(' | ')}
                              </div>
                              {sub.consentMeta && (
                                <div className="mt-1 text-[11px] font-medium text-[#2B593F]">
                                  Orang Tua / Wali: {String((sub.consentMeta as { guardianName?: string }).guardianName ?? '-')}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#4B586B]">
                                {getApprovalStatusLabel(sub.approvalStatus)}
                              </span>
                              {sub.approvalStatus === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleApproveSubmission(sub)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0D3B66] px-2.5 py-1 font-semibold text-white"
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>
                                      {selectedForm.purpose === 'registration'
                                        ? 'Setujui & Masukkan Siswa'
                                        : 'Tandai Diterima'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRejectSubmission(sub)}
                                    className="cursor-pointer rounded-lg bg-[#FDECEE] px-2.5 py-1 font-semibold text-[#A61D2F]"
                                  >
                                    Tolak
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {formTab === 'settings' && (
                <div className="space-y-3 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#0D3B66]">Penerimaan Jawaban</div>
                      <p className="text-[11px] text-[#4B586B]">
                        Status saat ini: <strong>{getFormStatusLabel(selectedForm.status)}</strong>
                        {selectedForm.maxSubmissions ? ` | Batas maksimal ${selectedForm.maxSubmissions} pengisi` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleFormStatus(selectedForm)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#C4B7A0] bg-white px-3.5 py-2 font-semibold text-[#0D3B66]"
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{selectedForm.status === 'published' ? 'Tutup Formulir' : 'Buka Kembali'}</span>
                    </button>
                  </div>
                  <div className="border-t border-[#E2D9C8] pt-3">
                    <div className="font-semibold text-[#0D3B66]">Pesan Terima Kasih</div>
                    <p className="mt-0.5 text-[#4B586B]">
                      {selectedForm.schemaJson.confirmationMessage || 'Terima kasih, jawaban Anda sudah tercatat.'}
                    </p>
                  </div>
                  <div className="border-t border-[#E2D9C8] pt-3">
                    <div className="font-semibold text-[#0D3B66]">Persetujuan Orang Tua / Wali</div>
                    <p className="mt-0.5 text-[#4B586B]">
                      {selectedForm.schemaJson.requireParentalConsent
                        ? 'Aktif (wajib diisi wali saat mengirim formulir)'
                        : 'Tidak diwajibkan untuk formulir ini'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live Form Preview Modal */}
      {previewOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${activePreviewTitle}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2 rounded-2xl border border-[#E2D9C8] border-t-4 border-t-[#0D3B66] bg-white p-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">{activePreviewTitle}</h2>
                {activePreviewDesc && <p className="mt-1 text-xs text-[#4B586B]">{activePreviewDesc}</p>}
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Tutup pratinjau formulir"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {activePreviewFields.map((fld) => {
                if (fld.type === 'section') {
                  return (
                    <div key={fld.id} className="rounded-xl border border-[#C79A3A] border-t-4 border-t-[#C79A3A] bg-white p-3.5">
                      <div className="font-display text-sm font-bold text-[#0D3B66]">{fld.label}</div>
                      {fld.description && <p className="mt-0.5 text-xs text-[#4B586B]">{fld.description}</p>}
                    </div>
                  );
                }
                return (
                  <div key={fld.id} className="rounded-xl border border-[#E2D9C8] bg-white p-3.5 text-xs">
                    <div className="font-semibold text-[#0D3B66]">
                      {fld.label} {fld.required ? '*' : ''}
                    </div>
                    {fld.description && <p className="mt-0.5 text-[11px] text-[#4B586B]">{fld.description}</p>}
                    {fld.type === 'checkbox' && fld.options ? (
                      <div className="mt-2 space-y-1">
                        {fld.options.map((opt) => {
                          const list = Array.isArray(previewAnswers[fld.id]) ? (previewAnswers[fld.id] as string[]) : [];
                          const checked = list.includes(opt);
                          return (
                            <label key={opt} className="flex cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked ? [...list, opt] : list.filter((x) => x !== opt);
                                  setPreviewAnswers((p) => ({ ...p, [fld.id]: next }));
                                }}
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (fld.type === 'radio' || fld.type === 'dropdown') && fld.options ? (
                      <div className="mt-2 space-y-1">
                        {fld.options.map((opt) => (
                          <label key={opt} className="flex cursor-pointer items-center gap-2">
                            <input
                              type="radio"
                              name={`prev-${fld.id}`}
                              checked={previewAnswers[fld.id] === opt}
                              onChange={() => setPreviewAnswers((p) => ({ ...p, [fld.id]: opt }))}
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    ) : fld.type === 'rating' || fld.type === 'linear_scale' ? (
                      <div className="mt-2 flex gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setPreviewAnswers((p) => ({ ...p, [fld.id]: n }))}
                            className={`h-8 w-8 cursor-pointer rounded-lg border font-bold ${previewAnswers[fld.id] === n ? 'border-[#0D3B66] bg-[#0D3B66] text-white' : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#0D3B66]'
                              }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={String(previewAnswers[fld.id] ?? '')}
                        onChange={(e) => setPreviewAnswers((p) => ({ ...p, [fld.id]: e.target.value }))}
                        placeholder="Pratinjau kolom isian..."
                        className="mt-2 w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {formContextMenu && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ left: formContextMenu.x, top: formContextMenu.y }}
          className="fixed z-[90] w-52 rounded-xl border border-[#E2D9C8] bg-white p-1.5 text-xs shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = formContextMenu.form;
              setFormContextMenu(null);
              openEditForm(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Ubah Formulir</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = formContextMenu.form;
              setFormContextMenu(null);
              setMoveFormTarget(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <FolderInput className="h-3.5 w-3.5" />
            <span>Pindahkan ke Folder...</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = formContextMenu.form;
              setFormContextMenu(null);
              void handleCreateLink(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Buat Tautan Bagikan</span>
          </button>
          <div className="my-1 border-t border-[#E2D9C8]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = formContextMenu.form;
              setFormContextMenu(null);
              void handleDeleteForm(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus Formulir</span>
          </button>
        </div>,
        document.body
      )}

      {moveFormTarget && (
        <ExplorerMoveModal
          itemTitle={moveFormTarget.title}
          currentFolderId={moveFormTarget.folderId ?? null}
          folders={folders}
          rootLabel="Semua Formulir"
          onClose={() => setMoveFormTarget(null)}
          onConfirm={(targetFolderId) => {
            const targetId = moveFormTarget.id;
            setMoveFormTarget(null);
            void handleMoveForm(targetId, targetFolderId);
          }}
        />
      )}
    </div>
  );
}
