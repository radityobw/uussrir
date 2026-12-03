import { useEffect, useState } from 'react';
import { useEscapeKey } from '../lib/useEscapeKey';
import { openConfirmDialog, openPromptDialog, showToast } from '../lib/workspace-feedback';
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  GripVertical,
  KeyRound,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { TabTransition } from './MotionMicro';
import {
  ApiProblemError,
  bulkImportStudentsApi,
  createAcademicYearApi,
  createAnnouncementApi,
  createClassApi,
  createStudentApi,
  deleteAcademicYearApi,
  deleteAnnouncementApi,
  grantStudentConsentApi,
  issueStudentActivationApi,
  listAcademicYearsApi,
  listAnnouncementsApi,
  listClassesApi,
  listStudentConsentsApi,
  listStudentsApi,
  parseStudentSpreadsheetApi,
  promoteStudentApi,
  resetStudentPasswordApi,
  revokeConsentApi,
  softDeleteClassApi,
  softDeleteStudentApi,
  toLocalClickableUrl,
  updateAcademicYearApi,
  updateAnnouncementApi,
  updateClassApi,
  updateStudentApi,
  type AcademicYearItem,
  type AnnouncementItem,
  type BulkColumnMapping,
  type BulkImportResponseDto,
  type BulkImportResultRow,
  type BulkParseResultDto,
  type ClassItem,
  type StudentConsentItem,
  type StudentItem,
} from '../lib/api';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';

const PREVIEW_YEARS: AcademicYearItem[] = [
  { id: 'prev-ay1', label: '2026/2027', semester: '1', isActive: true },
];

const PREVIEW_CLASSES: ClassItem[] = [
  { id: 'prev-c8a', academicYearId: 'prev-ay1', name: '8A', gradeLevel: '8' },
  { id: 'prev-c8b', academicYearId: 'prev-ay1', name: '8B', gradeLevel: '8' },
];

const PREVIEW_STUDENTS: StudentItem[] = [
  {
    id: 'prev-st1',
    studentCode: '20260801',
    fullName: 'Siti Aminah',
    email: null,
    guardianName: 'Rahmat Hidayat',
    guardianContact: '0812-0000-1111',
    isMinor: true,
    accountStatus: 'ready_for_activation',
    hasActivationConsent: true,
    enrollments: [{ id: 'e1', classId: 'prev-c8a', className: '8A', academicYearLabel: '2026/2027', semester: '1', status: 'active' }],
  },
  {
    id: 'prev-st2',
    studentCode: '20260802',
    fullName: 'Bagas Pratama',
    email: null,
    guardianName: 'Dewi Lestari',
    guardianContact: null,
    isMinor: true,
    accountStatus: 'pending_consent',
    hasActivationConsent: false,
    enrollments: [{ id: 'e2', classId: 'prev-c8a', className: '8A', academicYearLabel: '2026/2027', semester: '1', status: 'active' }],
  },
];

const PREVIEW_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: 'prev-ann1',
    classId: 'prev-c8a',
    title: 'Persiapan Speaking Descriptive Text Pekan Depan',
    body: 'Silakan pelajari kosakata sifat di Materi Belajar sebelum pertemuan hari Selasa.',
    createdAt: '2026-11-28T08:00:00Z',
  },
];

function getStudentAccountStatusLabel(status: string): string {
  switch (status) {
    case 'pending_consent':
      return 'Menunggu Izin Wali';
    case 'ready_for_activation':
      return 'Siap Diaktifkan';
    case 'active':
      return 'Aktif';
    case 'suspended':
      return 'Dinonaktifkan';
    default:
      return status.replace(/_/g, ' ');
  }
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function parseConsentCellFrontend(
  rawConsent: string,
  rawGuardianName?: string
): { granted: boolean; guardianName: string | null } {
  const cleanConsent = rawConsent.trim();
  const lower = cleanConsent.toLowerCase();
  const cleanGuardian = (rawGuardianName ?? '').trim();
  const parenMatch = cleanConsent.match(/granted\s*\(([^)]+)\)/i);
  const extracted = parenMatch?.[1]?.trim() ?? '';
  const resolvedGuardian = cleanGuardian || (extracted && extracted !== '-' ? extracted : '');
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

function getBulkFormatLabel(fmt: 'csv' | 'xls_xml' | 'xlsx'): string {
  if (fmt === 'xlsx') return 'Excel Modern (.xlsx)';
  if (fmt === 'xls_xml') return 'Tabel Excel (.xls)';
  return 'CSV';
}

function getBulkStatusBadge(status: BulkImportResultRow['status']): { label: string; badgeClass: string } {
  switch (status) {
    case 'created_active':
      return { label: 'Akun Aktif', badgeClass: 'bg-[#EAF4EE] text-[#2B593F]' };
    case 'created_ready_activation':
      return { label: 'Siap Aktivasi', badgeClass: 'bg-[#EBF3FA] text-[#0D3B66]' };
    case 'created_profile_only':
      return { label: 'Profil Tersimpan', badgeClass: 'bg-[#F2EDE4] text-[#0D3B66]' };
    case 'created_pending_consent':
      return { label: 'Menunggu Izin Wali', badgeClass: 'bg-[#FEF6E2] text-[#7A5A12]' };
    case 'skipped_duplicate':
      return { label: 'Dilewati (Sudah Ada)', badgeClass: 'bg-[#FAF8F5] text-[#6E7A8A]' };
    default:
      return { label: 'Perlu Diperbaiki', badgeClass: 'bg-[#FDECEE] text-[#A61D2F]' };
  }
}

function downloadBulkResultsCsv(results: BulkImportResultRow[]): void {
  const safeCell = (val: unknown) => {
    const raw = val === null || val === undefined ? '' : String(val);
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
  };
  const headers = ['Baris', 'NIS', 'Nama Siswa', 'Kelas', 'Status', 'Sandi Awal', 'Tautan Aktivasi', 'Catatan'];
  const lines = [headers.map(safeCell).join(',')];
  for (const r of results) {
    lines.push(
      [
        r.rowNumber,
        r.studentCode,
        r.fullName,
        r.className ?? '',
        getBulkStatusBadge(r.status).label,
        r.temporaryPassword ?? '',
        r.activationUrl ? toLocalClickableUrl(new URL(r.activationUrl, window.location.origin).pathname, r.activationUrl) : '',
        r.note,
      ]
        .map(safeCell)
        .join(',')
    );
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rekap-akun-siswa-massal.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export function StudentsClassesView({
  openBulkInitially = false,
  onBulkConsumed,
}: {
  openBulkInitially?: boolean;
  onBulkConsumed?: () => void;
} = {}) {
  const [tab, setTab] = useState<'students' | 'classes' | 'announcements'>('students');
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newNis, setNewNis] = useState('');
  const [newName, setNewName] = useState('');
  const [newGuardian, setNewGuardian] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBulkPanel, setShowBulkPanel] = useState(openBulkInitially);
  const [bulkParsing, setBulkParsing] = useState(false);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkFilename, setBulkFilename] = useState('');
  const [bulkParsed, setBulkParsed] = useState<BulkParseResultDto | null>(null);
  const [bulkMapping, setBulkMapping] = useState<BulkColumnMapping>({
    studentCode: null,
    fullName: null,
    className: null,
    academicYearLabel: null,
    email: null,
    guardianName: null,
    guardianRelation: null,
    guardianContact: null,
    consentStatus: null,
    initialPassword: null,
  });
  const [bulkDefaultClassId, setBulkDefaultClassId] = useState('');
  const [bulkActivationMode, setBulkActivationMode] = useState<'direct_activate' | 'activation_link' | 'profile_only'>('direct_activate');
  const [bulkSkipDuplicates, setBulkSkipDuplicates] = useState(true);
  const [bulkResult, setBulkResult] = useState<BulkImportResponseDto | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [manageStudent, setManageStudent] = useState<StudentItem | null>(null);

  const [newYearLabel, setNewYearLabel] = useState('2026/2027');
  const [newSemester, setNewSemester] = useState<'1' | '2'>('2');
  const [newClassName, setNewClassName] = useState('');
  const [newGradeLevel, setNewGradeLevel] = useState('8');
  const [newClassYearId, setNewClassYearId] = useState('');
  const [selectedYearFilter, setSelectedYearFilter] = useState('');
  const [studentYearFilter, setStudentYearFilter] = useState('');

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annClassId, setAnnClassId] = useState('');

  const [activationResult, setActivationResult] = useState<{ student: string; url: string } | null>(null);
  const [resetPwdResult, setResetPwdResult] = useState<{
    fullName: string;
    studentCode: string;
    temporaryPassword: string;
  } | null>(null);

  const [promoteStudentTarget, setPromoteStudentTarget] = useState<StudentItem | null>(null);
  const [promoteClassId, setPromoteClassId] = useState('');
  const [promoteYearId, setPromoteYearId] = useState('');

  const [consentStudent, setConsentStudent] = useState<StudentItem | null>(null);
  const [consents, setConsents] = useState<StudentConsentItem[]>([]);
  const [loadingConsents, setLoadingConsents] = useState(false);
  const [consentGuardian, setConsentGuardian] = useState('');
  const [consentRelation, setConsentRelation] = useState('Orang Tua / Wali');

  // Explorer drag-drop & Full CRUD state
  const [expandedYearIds, setExpandedYearIds] = useState<Set<string>>(() => new Set());
  const [dragStudentId, setDragStudentId] = useState<string | null>(null);
  const [dropTargetClassId, setDropTargetClassId] = useState<string | null>(null);
  const [dragClassId, setDragClassId] = useState<string | null>(null);
  const [dropTargetYearId, setDropTargetYearId] = useState<string | null>(null);
  const [studentContextMenu, setStudentContextMenu] = useState<{ student: StudentItem; x: number; y: number } | null>(null);

  const [editStudentTarget, setEditStudentTarget] = useState<StudentItem | null>(null);
  const [editStudentNis, setEditStudentNis] = useState('');

  useEscapeKey(Boolean(manageStudent || promoteStudentTarget || consentStudent || editStudentTarget), () => {
    setManageStudent(null);
    setPromoteStudentTarget(null);
    setConsentStudent(null);
    setEditStudentTarget(null);
  });
  const [editStudentName, setEditStudentName] = useState('');
  const [editStudentEmail, setEditStudentEmail] = useState('');
  const [editStudentGuardian, setEditStudentGuardian] = useState('');
  const [editStudentContact, setEditStudentContact] = useState('');

  const [editingYearId, setEditingYearId] = useState<string | null>(null);
  const [editYearLabel, setEditYearLabel] = useState('');
  const [editYearSemester, setEditYearSemester] = useState<'1' | '2'>('1');
  const [editYearActive, setEditYearActive] = useState(true);

  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editClassGrade, setEditClassGrade] = useState('8');
  const [editClassYearId, setEditClassYearId] = useState('');

  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editAnnTitle, setEditAnnTitle] = useState('');
  const [editAnnBody, setEditAnnBody] = useState('');
  const [editAnnClassId, setEditAnnClassId] = useState('');

  const handleResetStudentPassword = async (st: StudentItem) => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setResetPwdResult({
        fullName: st.fullName,
        studentCode: st.studentCode,
        temporaryPassword: 'Siswa-Contoh8A',
      });
      return;
    }
    try {
      const res = await resetStudentPasswordApi(st.id);
      setResetPwdResult({
        fullName: res.fullName,
        studentCode: res.studentCode,
        temporaryPassword: res.temporaryPassword,
      });
      setNotice(`Kata sandi sementara untuk ${res.fullName} berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengatur ulang kata sandi siswa.');
    }
  };

  const loadAll = async () => {
    try {
      const [ay, cls, st, ann] = await Promise.all([
        listAcademicYearsApi(),
        listClassesApi(),
        listStudentsApi(),
        listAnnouncementsApi(),
      ]);
      setYears(ay);
      setClasses(cls);
      setStudents(st);
      setAnnouncements(ann);
      if (ay[0] && !newClassYearId) setNewClassYearId(ay[0].id);
      setOfflineMode(false);
    } catch {
      setYears(PREVIEW_YEARS);
      setClasses(PREVIEW_CLASSES);
      setStudents(PREVIEW_STUDENTS);
      setAnnouncements(PREVIEW_ANNOUNCEMENTS);
      if (PREVIEW_YEARS[0] && !newClassYearId) setNewClassYearId(PREVIEW_YEARS[0].id);
      setOfflineMode(true);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (openBulkInitially) {
      setTab('students');
      setShowBulkPanel(true);
      onBulkConsumed?.();
    }
  }, [openBulkInitially, onBulkConsumed]);

  const handleSelectBulkFile = async (file: File) => {
    setErrorMsg(null);
    setNotice(null);
    setBulkResult(null);
    setBulkFilename(file.name);
    if (offlineMode) {
      try {
        const text = await file.text();
        const rawLines = text
          .replace(/^\uFEFF/, '')
          .split(/\r?\n/)
          .map((l) => l.split(/[,;]/).map((c) => c.trim().replace(/^"|"$/g, '')))
          .filter((r) => r.some(Boolean));
        if (rawLines.length < 2) {
          setErrorMsg('Berkas harus berisi baris judul kolom dan minimal 1 baris data siswa.');
          return;
        }
        const headers = rawLines[0];
        const lower = headers.map((h) => h.toLowerCase());
        setBulkParsed({
          format: 'csv',
          headers,
          totalRows: rawLines.length - 1,
          suggestedMapping: {
            studentCode: lower.findIndex((h) => h.includes('nis')) >= 0 ? lower.findIndex((h) => h.includes('nis')) : 0,
            fullName: lower.findIndex((h) => h.includes('nama')) >= 0 ? lower.findIndex((h) => h.includes('nama')) : 1,
            className: lower.findIndex((h) => h.includes('kelas')) >= 0 ? lower.findIndex((h) => h.includes('kelas')) : null,
            academicYearLabel: null,
            email: null,
            guardianName:
              lower.findIndex((h) => h.includes('wali') && h.includes('nama')) >= 0
                ? lower.findIndex((h) => h.includes('wali') && h.includes('nama'))
                : null,
            guardianRelation: null,
            guardianContact: null,
            consentStatus:
              lower.findIndex((h) => h.includes('persetujuan') || h.includes('consent')) >= 0
                ? lower.findIndex((h) => h.includes('persetujuan') || h.includes('consent'))
                : null,
            initialPassword: null,
          },
          rows: rawLines.slice(1),
        });
      } catch {
        setErrorMsg('Gagal membaca file contoh pada mode contoh.');
      }
      return;
    }

    setBulkParsing(true);
    try {
      const buf = await file.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      const parsed = await parseStudentSpreadsheetApi(file.name, b64);
      setBulkParsed(parsed);
      setBulkMapping(parsed.suggestedMapping);
      if (classes[0] && !bulkDefaultClassId) setBulkDefaultClassId(classes[0].id);
      setNotice(`Berhasil membaca ${parsed.totalRows} baris dari "${file.name}". Periksa pemetaan kolom lalu klik Buat Akun Massal.`);
    } catch (err) {
      setBulkParsed(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca berkas CSV atau Excel.');
    } finally {
      setBulkParsing(false);
    }
  };

  const handleExecuteBulkImport = async () => {
    if (!bulkParsed) return;
    setErrorMsg(null);
    setNotice(null);
    if (bulkMapping.studentCode === null || bulkMapping.fullName === null) {
      setErrorMsg('Pilih kolom sumber untuk NIS dan Nama Lengkap Siswa terlebih dahulu.');
      return;
    }

    const mappedRows = bulkParsed.rows.map((cells, idx) => {
      const pick = (colIdx: number | null) => (colIdx !== null ? (cells[colIdx] ?? '').trim() : '');
      const rawCode = pick(bulkMapping.studentCode);
      const rawName = pick(bulkMapping.fullName);
      const rawClass = pick(bulkMapping.className);
      const rawYear = pick(bulkMapping.academicYearLabel);
      const rawEmail = pick(bulkMapping.email);
      const rawGuardian = pick(bulkMapping.guardianName);
      const rawRel = pick(bulkMapping.guardianRelation);
      const rawPhone = pick(bulkMapping.guardianContact);
      const rawConsent = pick(bulkMapping.consentStatus);
      const rawPwd = pick(bulkMapping.initialPassword);
      const consentInfo = parseConsentCellFrontend(rawConsent, rawGuardian);

      return {
        rowNumber: idx + 1,
        studentCode: rawCode,
        fullName: rawName,
        className: rawClass || null,
        academicYearLabel: rawYear || null,
        email: rawEmail || null,
        guardianName: consentInfo.guardianName,
        guardianRelation: rawRel || null,
        guardianContact: rawPhone || null,
        consentGranted: consentInfo.granted,
        isMinor: true,
        initialPassword: rawPwd || null,
      };
    });

    if (offlineMode) {
      const results: BulkImportResultRow[] = mappedRows.map((r) => ({
        rowNumber: r.rowNumber,
        studentCode: r.studentCode,
        fullName: r.fullName,
        className: r.className ?? '8A',
        status: r.consentGranted && r.guardianName ? 'created_active' : 'created_pending_consent',
        accountStatus: r.consentGranted && r.guardianName ? 'active' : 'pending_consent',
        studentId: `prev-bulk-${r.rowNumber}`,
        activationUrl: null,
        temporaryPassword: r.consentGranted && r.guardianName ? 'SiswaDemo26!' : null,
        note: 'Hasil contoh impor massal.',
      }));
      setBulkResult({
        summary: {
          totalRows: results.length,
          createdActive: results.filter((x) => x.status === 'created_active').length,
          createdReadyActivation: 0,
          createdProfileOnly: 0,
          createdPendingConsent: results.filter((x) => x.status === 'created_pending_consent').length,
          skippedDuplicates: 0,
          failed: 0,
        },
        results,
      });
      setNotice('Simulasi impor massal selesai pada Mode Contoh.');
      return;
    }

    setBulkImporting(true);
    try {
      const defClass = classes.find((c) => c.id === bulkDefaultClassId);
      const res = await bulkImportStudentsApi({
        defaultClassId: bulkDefaultClassId || null,
        defaultAcademicYearId: defClass?.academicYearId ?? null,
        activationMode: bulkActivationMode,
        skipExistingCodes: bulkSkipDuplicates,
        rows: mappedRows,
      });
      setBulkResult(res);
      setNotice(
        `Impor selesai: ${res.summary.createdActive} akun langsung aktif, ${res.summary.createdReadyActivation} siap aktivasi, ${res.summary.createdPendingConsent} menunggu izin wali, ${res.summary.skippedDuplicates} dilewati.`
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan pembuatan akun massal.');
    } finally {
      setBulkImporting(false);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newNis.trim() || !newName.trim()) return;

    const chosenClass = classes.find((c) => c.id === selectedClassId);
    if (offlineMode) {
      if (students.some((s) => s.studentCode.toLowerCase() === newNis.trim().toLowerCase())) {
        setErrorMsg(`NIS ${newNis} sudah digunakan siswa aktif lain.`);
        return;
      }
      const created: StudentItem = {
        id: `prev-st-${Date.now()}`,
        studentCode: newNis.trim(),
        fullName: newName.trim(),
        email: null,
        guardianName: newGuardian.trim() || null,
        guardianContact: null,
        isMinor: true,
        accountStatus: 'pending_consent',
        hasActivationConsent: false,
        enrollments: chosenClass
          ? [
              {
                id: `enr-${Date.now()}`,
                classId: chosenClass.id,
                className: chosenClass.name,
                academicYearLabel: '2026/2027',
                semester: '1',
                status: 'active',
              },
            ]
          : [],
      };
      setStudents((prev) => [created, ...prev]);
      setNewNis('');
      setNewName('');
      setNewGuardian('');
      setShowAddForm(false);
      setNotice(`Siswa "${created.fullName}" ditambahkan (menunggu izin orang tua).`);
      return;
    }

    try {
      const st = await createStudentApi({
        studentCode: newNis.trim(),
        fullName: newName.trim(),
        guardianName: newGuardian.trim() || null,
        isMinor: true,
        classId: chosenClass?.id,
        academicYearId: chosenClass?.academicYearId,
      });
      await loadAll();
      setNewNis('');
      setNewName('');
      setNewGuardian('');
      setShowAddForm(false);
      setNotice(`Siswa "${st.fullName}" berhasil didaftarkan (menunggu izin orang tua).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah siswa.');
    }
  };

  const handleGrantConsent = async (student: StudentItem) => {
    setErrorMsg(null);
    const guardian =
      student.guardianName ||
      (await openPromptDialog({
        title: 'Catat Persetujuan Orang Tua / Wali',
        message: `Masukkan nama lengkap orang tua atau wali dari ${student.fullName} sebelum akun diaktifkan.`,
        inputLabel: 'Nama Lengkap Orang Tua / Wali',
        inputHint: 'Contoh: Bapak Ahmad / Ibu Sari',
        confirmLabel: 'Simpan Persetujuan',
        cancelLabel: 'Batal',
        allowEmpty: false,
      }));
    if (!guardian?.trim()) return;

    if (offlineMode) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === student.id
            ? { ...s, hasActivationConsent: true, accountStatus: 'ready_for_activation', guardianName: guardian.trim() }
            : s
        )
      );
      setNotice(`Izin orang tua (${guardian.trim()}) sudah dicatat untuk ${student.fullName}.`);
      showToast({ tone: 'success', message: `Izin orang tua untuk ${student.fullName} sudah dicatat.` });
      return;
    }

    try {
      await grantStudentConsentApi(student.id, {
        consentType: 'account_activation',
        policyVersion: 'v1.0-uupdp',
        guardianName: guardian.trim(),
        guardianRelation: 'Orang Tua / Wali',
      });
      await loadAll();
      setNotice(`Izin orang tua sudah dicatat untuk ${student.fullName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat izin orang tua.');
    }
  };

  const handleIssueActivation = async (student: StudentItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      if (student.isMinor && !student.hasActivationConsent) {
        setErrorMsg('Perlu izin orang tua terlebih dahulu sebelum mengaktifkan akun siswa (aturan UU PDP).');
        return;
      }
      setActivationResult({
        student: student.fullName,
        url: `https://app.uussrir.my.id/student/activate/demo-${student.studentCode}`,
      });
      return;
    }

    try {
      const res = await issueStudentActivationApi(student.id);
      const localUrl = res.activationToken
        ? toLocalClickableUrl(`/student/activate/${res.activationToken}`, res.activationUrl)
        : res.activationUrl;
      setActivationResult({ student: student.fullName, url: localUrl });
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'PARENTAL_CONSENT_REQUIRED') {
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat tautan aktivasi akun.');
    }
  };

  const openPromoteModal = (student: StudentItem) => {
    setErrorMsg(null);
    setPromoteStudentTarget(student);
    setPromoteClassId(classes[0]?.id ?? '');
    setPromoteYearId(years[0]?.id ?? '');
  };

  const handleSubmitPromote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteStudentTarget || !promoteClassId || !promoteYearId) return;
    setErrorMsg(null);

    const targetClass = classes.find((c) => c.id === promoteClassId);
    const targetYear = years.find((y) => y.id === promoteYearId);

    if (offlineMode) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === promoteStudentTarget.id
            ? {
                ...s,
                enrollments: [
                  ...s.enrollments.map((en) => (en.status === 'active' ? { ...en, status: 'promoted' } : en)),
                  {
                    id: `enr-${Date.now()}`,
                    classId: promoteClassId,
                    className: targetClass?.name ?? promoteClassId,
                    academicYearLabel: targetYear?.label ?? '2026/2027',
                    semester: targetYear?.semester ?? '1',
                    status: 'active',
                  },
                ],
              }
            : s
        )
      );
      setNotice(`Siswa "${promoteStudentTarget.fullName}" berhasil dipindahkan ke kelas baru (riwayat kelas lama tetap tersimpan).`);
      setPromoteStudentTarget(null);
      return;
    }

    try {
      await promoteStudentApi(promoteStudentTarget.id, {
        targetClassId: promoteClassId,
        targetAcademicYearId: promoteYearId,
      });
      await loadAll();
      setNotice(`Siswa "${promoteStudentTarget.fullName}" berhasil dipindahkan ke kelas baru (riwayat kelas lama tetap tersimpan).`);
      setPromoteStudentTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses kenaikan kelas siswa.');
    }
  };

  const openConsentModal = async (student: StudentItem) => {
    setErrorMsg(null);
    setConsentStudent(student);
    setConsentGuardian(student.guardianName ?? '');
    setConsentRelation('Orang Tua / Wali');
    setLoadingConsents(true);

    if (offlineMode) {
      const mock: StudentConsentItem[] = student.hasActivationConsent
        ? [
            {
              id: `prev-con-${student.id}`,
              studentId: student.id,
              consentType: 'account_activation',
              status: 'granted',
              policyVersion: 'v1.0-uupdp',
              guardianName: student.guardianName || 'Orang Tua / Wali',
              guardianRelation: 'Orang Tua / Wali',
              grantedAt: '2026-11-28T07:00:00Z',
              revokedAt: null,
            },
          ]
        : [];
      setConsents(mock);
      setLoadingConsents(false);
      return;
    }

    try {
      const list = await listStudentConsentsApi(student.id);
      setConsents(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat catatan izin orang tua.');
    } finally {
      setLoadingConsents(false);
    }
  };

  const handleGrantConsentFromModal = async (consentType: 'account_activation' | 'voice_assessment') => {
    if (!consentStudent) return;
    const guardian = consentGuardian.trim();
    if (!guardian) {
      setErrorMsg('Isi nama lengkap orang tua atau wali terlebih dahulu.');
      return;
    }
    setErrorMsg(null);

    if (offlineMode) {
      const next: StudentConsentItem = {
        id: `prev-con-${consentType}-${Date.now()}`,
        studentId: consentStudent.id,
        consentType,
        status: 'granted',
        policyVersion: 'v1.0-uupdp',
        guardianName: guardian,
        guardianRelation: consentRelation.trim() || 'Orang Tua / Wali',
        grantedAt: new Date().toISOString(),
        revokedAt: null,
      };
      setConsents((prev) => [next, ...prev]);
      if (consentType === 'account_activation') {
        setStudents((prev) =>
          prev.map((s) =>
            s.id === consentStudent.id
              ? { ...s, hasActivationConsent: true, accountStatus: 'ready_for_activation', guardianName: guardian }
              : s
          )
        );
      }
      setNotice(`Izin wali untuk ${consentStudent.fullName} berhasil dicatat.`);
      return;
    }

    try {
      await grantStudentConsentApi(consentStudent.id, {
        consentType,
        policyVersion: 'v1.0-uupdp',
        guardianName: guardian,
        guardianRelation: consentRelation.trim() || 'Orang Tua / Wali',
      });
      const [updatedList] = await Promise.all([listStudentConsentsApi(consentStudent.id), loadAll()]);
      setConsents(updatedList);
      setNotice(`Izin wali untuk ${consentStudent.fullName} berhasil dicatat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencatat izin orang tua.');
    }
  };

  const handleRevokeConsentFromModal = async (record: StudentConsentItem) => {
    if (!consentStudent) return;
    setErrorMsg(null);
    if (offlineMode) {
      const nextList = consents.map((c) =>
        c.id === record.id ? { ...c, status: 'revoked' as const, revokedAt: new Date().toISOString() } : c
      );
      setConsents(nextList);
      const stillHasActivation = nextList.some((c) => c.consentType === 'account_activation' && c.status === 'granted');
      setStudents((prev) =>
        prev.map((s) => (s.id === consentStudent.id ? { ...s, hasActivationConsent: stillHasActivation } : s))
      );
      setNotice('Izin orang tua berhasil dicabut.');
      return;
    }

    try {
      await revokeConsentApi(record.id);
      const [updatedList] = await Promise.all([listStudentConsentsApi(consentStudent.id), loadAll()]);
      setConsents(updatedList);
      setNotice('Izin orang tua berhasil dicabut.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencabut izin orang tua.');
    }
  };

  const handleSoftDeleteStudent = async (student: StudentItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      setStudents((prev) => prev.filter((s) => s.id !== student.id));
      setNotice(`Data "${student.fullName}" dipindahkan ke Tempat Sampah.`);
      return;
    }
    try {
      await softDeleteStudentApi(student.id);
      setStudents((prev) => prev.filter((s) => s.id !== student.id));
      setNotice(`Data "${student.fullName}" dipindahkan ke Tempat Sampah.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan ke Tempat Sampah.');
    }
  };

  const handleCreateAcademicYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (offlineMode) {
      setYears((prev) => [
        ...prev,
        { id: `prev-ay-${Date.now()}`, label: newYearLabel, semester: newSemester, isActive: true },
      ]);
      return;
    }
    try {
      await createAcademicYearApi({ label: newYearLabel, semester: newSemester, isActive: true });
      await loadAll();
      setNotice(`Tahun ajaran ${newYearLabel} Semester ${newSemester} ditambahkan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat tahun ajaran.');
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const chosenYear = years.find((y) => y.id === newClassYearId) ?? years[0];
    if (!newClassName.trim() || !chosenYear) return;
    if (offlineMode) {
      setClasses((prev) => [
        ...prev,
        { id: `prev-cls-${Date.now()}`, academicYearId: chosenYear.id, name: newClassName.trim(), gradeLevel: newGradeLevel },
      ]);
      setNewClassName('');
      setNotice(`Kelas "${newClassName.trim()}" ditambahkan pada Tahun Ajaran ${chosenYear.label} Sem ${chosenYear.semester}.`);
      return;
    }
    try {
      await createClassApi({ academicYearId: chosenYear.id, name: newClassName.trim(), gradeLevel: newGradeLevel });
      await loadAll();
      setNewClassName('');
      setNotice(`Kelas "${newClassName.trim()}" berhasil dibuat dan dihubungkan ke Tahun Ajaran ${chosenYear.label} (Semester ${chosenYear.semester}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat kelas.');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!annTitle.trim() || !annBody.trim()) return;
    if (offlineMode) {
      setAnnouncements((prev) => [
        {
          id: `prev-ann-${Date.now()}`,
          classId: annClassId || null,
          title: annTitle.trim(),
          body: annBody.trim(),
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setAnnTitle('');
      setAnnBody('');
      return;
    }
    try {
      await createAnnouncementApi({
        classId: annClassId || null,
        title: annTitle.trim(),
        body: annBody.trim(),
      });
      await loadAll();
      setAnnTitle('');
      setAnnBody('');
      setNotice('Pengumuman berhasil dikirim ke Portal Siswa terkait.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim pengumuman.');
    }
  };

  useEffect(() => {
    setExpandedYearIds((prev) => {
      if (prev.size > 0 || years.length === 0) return prev;
      return new Set(years.map((y) => y.id));
    });
  }, [years]);

  useEffect(() => {
    if (!studentContextMenu) return;
    const onClose = () => setStudentContextMenu(null);
    window.addEventListener('click', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [studentContextMenu]);

  const openEditStudentModal = (st: StudentItem) => {
    setEditStudentTarget(st);
    setEditStudentNis(st.studentCode);
    setEditStudentName(st.fullName);
    setEditStudentEmail(st.email ?? '');
    setEditStudentGuardian(st.guardianName ?? '');
    setEditStudentContact(st.guardianContact ?? '');
  };

  const handleSaveEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStudentTarget) return;
    setErrorMsg(null);
    const patch = {
      studentCode: editStudentNis.trim(),
      fullName: editStudentName.trim(),
      email: editStudentEmail.trim() || null,
      guardianName: editStudentGuardian.trim() || null,
      guardianContact: editStudentContact.trim() || null,
    };
    if (offlineMode) {
      setStudents((prev) => prev.map((s) => (s.id === editStudentTarget.id ? { ...s, ...patch } : s)));
      setEditStudentTarget(null);
      setNotice(`Data siswa "${patch.fullName}" berhasil diperbarui (Mode Contoh).`);
      return;
    }
    try {
      await updateStudentApi(editStudentTarget.id, patch);
      await loadAll();
      setEditStudentTarget(null);
      setNotice(`Data siswa "${patch.fullName}" berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui data siswa.');
    }
  };

  const handleDropStudentOnClass = async (studentId: string, cls: ClassItem) => {
    const st = students.find((s) => s.id === studentId);
    if (!st) return;
    const yr = years.find((y) => y.id === cls.academicYearId);
    setErrorMsg(null);
    if (offlineMode) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId
            ? {
                ...s,
                enrollments: [
                  {
                    id: `enr-${Date.now()}`,
                    classId: cls.id,
                    className: cls.name,
                    academicYearLabel: yr?.label,
                    semester: yr?.semester,
                    status: 'active',
                  },
                ],
              }
            : s
        )
      );
      setNotice(`Siswa "${st.fullName}" dipindahkan ke Kelas ${cls.name} (Mode Contoh).`);
      return;
    }
    try {
      await promoteStudentApi(studentId, { targetClassId: cls.id, targetAcademicYearId: cls.academicYearId });
      await loadAll();
      setNotice(`Siswa "${st.fullName}" ditempatkan ke Kelas ${cls.name}${yr ? ` (${yr.label} Sem ${yr.semester})` : ''}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan siswa ke kelas tersebut.');
    }
  };

  const handleSaveEditYear = async (yearId: string) => {
    setErrorMsg(null);
    const patch = { label: editYearLabel.trim(), semester: editYearSemester, isActive: editYearActive };
    if (!patch.label) return;
    if (offlineMode) {
      setYears((prev) => prev.map((y) => (y.id === yearId ? { ...y, ...patch } : y)));
      setEditingYearId(null);
      setNotice(`Tahun ajaran "${patch.label}" diperbarui (Mode Contoh).`);
      return;
    }
    try {
      await updateAcademicYearApi(yearId, patch);
      setEditingYearId(null);
      await loadAll();
      setNotice(`Tahun ajaran "${patch.label} Semester ${patch.semester}" diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui tahun ajaran.');
    }
  };

  const handleDeleteYear = async (y: AcademicYearItem) => {
    const confirmed = await openConfirmDialog({
      title: 'Hapus Tahun Ajaran?',
      message: `Tahun Ajaran "${y.label} (Semester ${y.semester})" akan dihapus dari daftar aktif.`,
      confirmLabel: 'Ya, Hapus Tahun Ajaran',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!confirmed) return;
    setErrorMsg(null);
    if (offlineMode) {
      if (classes.some((c) => c.academicYearId === y.id)) {
        const msg = 'Tahun ajaran masih memiliki kelas. Hapus atau pindahkan kelasnya terlebih dahulu.';
        setErrorMsg(msg);
        showToast({ tone: 'warning', message: msg });
        return;
      }
      setYears((prev) => prev.filter((item) => item.id !== y.id));
      if (selectedYearFilter === y.id) setSelectedYearFilter('');
      setNotice(`Tahun ajaran "${y.label}" dihapus (Mode Contoh).`);
      showToast({ tone: 'info', message: `Tahun ajaran "${y.label}" dihapus (Mode Contoh).` });
      return;
    }
    try {
      await deleteAcademicYearApi(y.id);
      if (selectedYearFilter === y.id) setSelectedYearFilter('');
      await loadAll();
      setNotice(`Tahun ajaran "${y.label} (Semester ${y.semester})" berhasil dihapus.`);
      showToast({ tone: 'success', message: `Tahun ajaran "${y.label}" berhasil dihapus.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus tahun ajaran.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleSaveEditClass = async (classId: string) => {
    setErrorMsg(null);
    const patch = {
      name: editClassName.trim(),
      gradeLevel: editClassGrade.trim() || '8',
      academicYearId: editClassYearId,
    };
    if (!patch.name) return;
    if (offlineMode) {
      setClasses((prev) => prev.map((c) => (c.id === classId ? { ...c, ...patch } : c)));
      setEditingClassId(null);
      setNotice(`Kelas "${patch.name}" diperbarui (Mode Contoh).`);
      return;
    }
    try {
      await updateClassApi(classId, patch);
      setEditingClassId(null);
      await loadAll();
      setNotice(`Kelas "${patch.name}" berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui kelas.');
    }
  };

  const handleMoveClassToYear = async (classId: string, targetYearId: string) => {
    const cls = classes.find((c) => c.id === classId);
    const yr = years.find((y) => y.id === targetYearId);
    if (!cls || !yr || cls.academicYearId === targetYearId) return;
    setErrorMsg(null);
    if (offlineMode) {
      setClasses((prev) => prev.map((c) => (c.id === classId ? { ...c, academicYearId: targetYearId } : c)));
      setNotice(`Kelas "${cls.name}" dipindahkan ke ${yr.label} Sem ${yr.semester} (Mode Contoh).`);
      return;
    }
    try {
      await updateClassApi(classId, { academicYearId: targetYearId });
      await loadAll();
      setNotice(`Kelas "${cls.name}" dipindahkan ke ${yr.label} (Semester ${yr.semester}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan kelas ke tahun ajaran tersebut.');
    }
  };

  const handleDeleteClass = async (cls: ClassItem) => {
    const confirmed = await openConfirmDialog({
      title: 'Pindahkan Kelas ke Tempat Sampah?',
      message: `Kelas "${cls.name}" akan dipindahkan ke Tempat Sampah dan dapat dipulihkan kembali dalam 30 hari.`,
      confirmLabel: 'Ya, Pindahkan',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!confirmed) return;
    setErrorMsg(null);
    if (offlineMode) {
      setClasses((prev) => prev.filter((c) => c.id !== cls.id));
      if (classFilter === cls.id) setClassFilter('');
      setNotice(`Kelas "${cls.name}" dihapus (Mode Contoh).`);
      showToast({ tone: 'info', message: `Kelas "${cls.name}" dihapus (Mode Contoh).` });
      return;
    }
    try {
      await softDeleteClassApi(cls.id);
      if (classFilter === cls.id) setClassFilter('');
      await loadAll();
      setNotice(`Kelas "${cls.name}" dipindahkan ke Tempat Sampah.`);
      showToast({ tone: 'success', message: `Kelas "${cls.name}" dipindahkan ke Tempat Sampah.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus kelas.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleSaveEditAnnouncement = async (annId: string) => {
    setErrorMsg(null);
    const patch = {
      title: editAnnTitle.trim(),
      body: editAnnBody.trim(),
      classId: editAnnClassId || null,
    };
    if (!patch.title || !patch.body) return;
    if (offlineMode) {
      setAnnouncements((prev) => prev.map((a) => (a.id === annId ? { ...a, ...patch } : a)));
      setEditingAnnId(null);
      setNotice('Pengumuman diperbarui (Mode Contoh).');
      return;
    }
    try {
      await updateAnnouncementApi(annId, patch);
      setEditingAnnId(null);
      await loadAll();
      setNotice('Pengumuman berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui pengumuman.');
    }
  };

  const handleDeleteAnnouncement = async (ann: AnnouncementItem) => {
    const confirmed = await openConfirmDialog({
      title: 'Hapus Pengumuman Kelas?',
      message: `Pengumuman "${ann.title}" tidak akan tampil lagi di Portal Siswa setelah dihapus.`,
      confirmLabel: 'Ya, Hapus Pengumuman',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!confirmed) return;
    setErrorMsg(null);
    if (offlineMode) {
      setAnnouncements((prev) => prev.filter((a) => a.id !== ann.id));
      setNotice('Pengumuman dihapus (Mode Contoh).');
      showToast({ tone: 'info', message: 'Pengumuman dihapus (Mode Contoh).' });
      return;
    }
    try {
      await deleteAnnouncementApi(ann.id);
      await loadAll();
      setNotice(`Pengumuman "${ann.title}" berhasil dihapus.`);
      showToast({ tone: 'success', message: `Pengumuman "${ann.title}" berhasil dihapus.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus pengumuman.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0D3B66]">Siswa, Kelas &amp; Izin Orang Tua</h1>
          <p className="mt-1 text-sm text-[#4B586B]">
            Siswa cukup masuk memakai NIS tanpa perlu email. Akun siswa dilengkapi catatan persetujuan orang tua sesuai UU PDP.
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
              setTab('students');
              setShowBulkPanel((prev) => !prev);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#0D3B66] bg-white px-4 py-2.5 text-sm font-semibold text-[#0D3B66] hover:bg-[#EBF3FA]"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>{showBulkPanel && tab === 'students' ? 'Tutup Impor Massal' : 'Impor Massal (CSV / Excel)'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('students');
              setShowAddForm((prev) => !prev);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
          >
            <Plus className="h-4 w-4" />
            <span>{showAddForm && tab === 'students' ? 'Tutup Form' : 'Tambah Siswa'}</span>
          </button>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void loadAll()} />}

      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-[#E2D9C8] pb-3 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab('students')}
          className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-2 ${
            tab === 'students' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
          }`}
        >
          Daftar Siswa ({students.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('classes')}
          className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-2 ${
            tab === 'classes' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
          }`}
        >
          Kelas &amp; Tahun Ajaran ({classes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('announcements')}
          className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-2 ${
            tab === 'announcements' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
          }`}
        >
          Pengumuman Kelas ({announcements.length})
        </button>
      </div>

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

      {activationResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-4 py-3 text-xs text-[#7A5A12]">
          <div className="min-w-0">
            <strong>Tautan Aktifkan Akun (Berlaku 3 Hari - {activationResult.student}):</strong>{' '}
            <code className="font-mono-code break-all rounded bg-white px-2 py-0.5 text-[#0D3B66]">{activationResult.url}</code>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(activationResult.url);
                setNotice('Tautan aktivasi disalin.');
              }}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold underline"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Tautan</span>
            </button>
            <a
              href={activationResult.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#0D3B66] underline"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Buka Tautan</span>
            </a>
            <button
              type="button"
              onClick={() => setActivationResult(null)}
              className="cursor-pointer font-semibold underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {resetPwdResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#5F8F72] bg-[#EAF4EE] px-4 py-3 text-xs text-[#2B593F]">
          <div className="min-w-0">
            <strong>Sandi Sementara untuk {resetPwdResult.fullName} (NIS {resetPwdResult.studentCode}):</strong>{' '}
            <code className="font-mono-code rounded bg-white px-2 py-0.5 font-bold text-[#0D3B66]">
              {resetPwdResult.temporaryPassword}
            </code>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(resetPwdResult.temporaryPassword);
                setNotice('Kata sandi sementara disalin.');
              }}
              className="cursor-pointer font-semibold underline"
            >
              Salin Sandi Sementara
            </button>
            <button
              type="button"
              onClick={() => setResetPwdResult(null)}
              className="cursor-pointer font-semibold underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      <TabTransition activeKey={tab}>
      {tab === 'students' && (
        <div className="space-y-4">
          {showBulkPanel && (
            <section className="space-y-4 rounded-2xl border border-[#0D3B66]/25 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2D9C8] pb-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-[#0D3B66]">
                    Pembuatan Akun Siswa Massal dari Excel atau CSV
                  </h2>
                  <p className="mt-0.5 text-xs text-[#4B586B]">
                    Unggah file hasil unduhan dari menu Formulir (CSV atau Excel) atau isi template untuk membuat banyak akun sekaligus.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <a
                    href={offlineMode ? '#tpl-csv' : '/api/v1/students/bulk-template?format=csv'}
                    onClick={(e) => {
                      if (offlineMode) {
                        e.preventDefault();
                        setNotice('Template CSV tersedia saat tersambung ke server.');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Template CSV</span>
                  </a>
                  <a
                    href={offlineMode ? '#tpl-xlsx' : '/api/v1/students/bulk-template?format=xlsx'}
                    onClick={(e) => {
                      if (offlineMode) {
                        e.preventDefault();
                        setNotice('Template Excel tersedia saat tersambung ke server.');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FEF6E2] px-3 py-1.5 font-semibold text-[#7A5A12] hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Template Excel</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowBulkPanel(false)}
                    className="cursor-pointer rounded-lg px-2.5 py-1.5 font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
                  >
                    Tutup
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#0D3B66]/40 bg-[#FAF8F5] p-4">
                <div className="min-w-0 text-xs text-[#1E293B]">
                  <div className="font-bold text-[#0D3B66]">Langkah 1: Pilih Berkas Pendaftaran (.csv, .xls, atau .xlsx)</div>
                  <div className="mt-0.5 text-[#4B586B]">
                    {bulkFilename ? `File dipilih: ${bulkFilename}` : 'Belum ada berkas yang dipilih (maksimal 5 MB, hingga 500 siswa).'}
                  </div>
                </div>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{bulkParsing ? 'Membaca Tabel...' : 'Pilih File CSV / Excel'}</span>
                  <input
                    type="file"
                    accept=".csv,.xls,.xlsx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleSelectBulkFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {bulkParsed && (
                <div className="space-y-4 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#0D3B66]">
                      Langkah 2: Sesuaikan Kolom &amp; Cara Aktivasi ({bulkParsed.totalRows} baris | {getBulkFormatLabel(bulkParsed.format)})
                    </div>
                  </div>

                  <div className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3">
                    {(
                      [
                        { key: 'studentCode', label: 'Kolom NIS / NISN (Wajib)' },
                        { key: 'fullName', label: 'Kolom Nama Lengkap Siswa (Wajib)' },
                        { key: 'className', label: 'Kolom Kelas Tujuan' },
                        { key: 'guardianName', label: 'Kolom Nama Orang Tua / Wali' },
                        { key: 'consentStatus', label: 'Kolom Persetujuan Wali (UU PDP)' },
                        { key: 'guardianContact', label: 'Kolom WhatsApp / Kontak Wali' },
                        { key: 'guardianRelation', label: 'Kolom Hubungan Wali' },
                        { key: 'email', label: 'Kolom Email Siswa (Opsional)' },
                        { key: 'initialPassword', label: 'Kolom Sandi Awal (Opsional)' },
                      ] as const
                    ).map((col) => (
                      <label key={col.key} className="block min-w-0 space-y-1 text-xs">
                        <span className="font-semibold text-[#0D3B66]">{col.label}</span>
                        <select
                          value={bulkMapping[col.key] === null ? '' : String(bulkMapping[col.key])}
                          onChange={(e) => {
                            const val = e.target.value === '' ? null : Number(e.target.value);
                            setBulkMapping((prev) => ({ ...prev, [col.key]: val }));
                          }}
                          className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs text-[#1E293B]"
                        >
                          <option value="">-- Tidak digunakan --</option>
                          {bulkParsed.headers.map((h, hIdx) => (
                            <option key={`${col.key}-${hIdx}`} value={String(hIdx)}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>

                  <div className="grid gap-3 border-t border-[#E2D9C8] pt-3 @lg:grid-cols-2 @3xl:grid-cols-3">
                    <label className="block min-w-0 space-y-1 text-xs">
                      <span className="font-semibold text-[#0D3B66]">Kelas Bawaan (jika kolom kelas kosong)</span>
                      <select
                        value={bulkDefaultClassId}
                        onChange={(e) => setBulkDefaultClassId(e.target.value)}
                        className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs text-[#0D3B66]"
                      >
                        <option value="">Tanpa kelas bawaan</option>
                        {classes.map((c) => {
                          const yr = years.find((y) => y.id === c.academicYearId);
                          return (
                            <option key={c.id} value={c.id}>
                              Kelas {c.name}{yr ? ` (${yr.label} Sem ${yr.semester})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </label>

                    <label className="block min-w-0 space-y-1 text-xs">
                      <span className="font-semibold text-[#0D3B66]">Cara Pembuatan Akun Siswa</span>
                      <select
                        value={bulkActivationMode}
                        onChange={(e) =>
                          setBulkActivationMode(e.target.value as 'direct_activate' | 'activation_link' | 'profile_only')
                        }
                        className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs text-[#0D3B66]"
                      >
                        <option value="direct_activate">Langsung Aktifkan Akun + Buat Sandi Awal</option>
                        <option value="activation_link">Buat Tautan Aktivasi Mandiri (72 Jam)</option>
                        <option value="profile_only">Simpan Profil Siswa Saja</option>
                      </select>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs font-medium text-[#1E293B]">
                      <input
                        type="checkbox"
                        checked={bulkSkipDuplicates}
                        onChange={(e) => setBulkSkipDuplicates(e.target.checked)}
                      />
                      <span>Lewati otomatis NIS yang sudah terdaftar</span>
                    </label>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-[#E2D9C8] bg-white">
                    <table className="min-w-full text-left text-[11px]">
                      <thead className="bg-[#FAF8F5] text-[#4B586B]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Baris</th>
                          <th className="px-3 py-2 font-semibold">NIS</th>
                          <th className="px-3 py-2 font-semibold">Nama Siswa</th>
                          <th className="px-3 py-2 font-semibold">Kelas</th>
                          <th className="px-3 py-2 font-semibold">Orang Tua / Wali</th>
                          <th className="px-3 py-2 font-semibold">Persetujuan Wali</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2D9C8]">
                        {bulkParsed.rows.slice(0, 5).map((r, rIdx) => {
                          const nisVal = bulkMapping.studentCode !== null ? r[bulkMapping.studentCode] ?? '' : '';
                          const nameVal = bulkMapping.fullName !== null ? r[bulkMapping.fullName] ?? '' : '';
                          const clsVal = bulkMapping.className !== null ? r[bulkMapping.className] ?? '' : '';
                          const guardRaw = bulkMapping.guardianName !== null ? r[bulkMapping.guardianName] ?? '' : '';
                          const consentRaw = bulkMapping.consentStatus !== null ? r[bulkMapping.consentStatus] ?? '' : '';
                          const consentParsed = parseConsentCellFrontend(consentRaw, guardRaw);
                          return (
                            <tr key={rIdx}>
                              <td className="font-mono-code px-3 py-2 text-[#6E7A8A]">{rIdx + 1}</td>
                              <td className="font-mono-code px-3 py-2 font-semibold text-[#0D3B66]">{nisVal || '-'}</td>
                              <td className="px-3 py-2 font-medium text-[#1E293B]">{nameVal || '-'}</td>
                              <td className="px-3 py-2 text-[#4B586B]">{clsVal || 'Kelas bawaan'}</td>
                              <td className="px-3 py-2 text-[#4B586B]">{consentParsed.guardianName || '-'}</td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${
                                    consentParsed.granted && consentParsed.guardianName
                                      ? 'bg-[#EAF4EE] text-[#2B593F]'
                                      : 'bg-[#FEF6E2] text-[#7A5A12]'
                                  }`}
                                >
                                  {consentParsed.granted && consentParsed.guardianName ? 'Sudah Disetujui' : 'Menunggu Izin'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#4B586B]">
                      Catatan UU PDP: Siswa tanpa izin orang tua/wali tetap disimpan sebagai profil dan otomatis ditahan hingga izin diberikan.
                    </span>
                    <button
                      type="button"
                      disabled={bulkImporting}
                      onClick={() => void handleExecuteBulkImport()}
                      className="cursor-pointer rounded-xl bg-[#0D3B66] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#092B4C] disabled:opacity-50"
                    >
                      {bulkImporting ? 'Memproses Akun...' : `Buat Akun Massal (${bulkParsed.totalRows} Siswa)`}
                    </button>
                  </div>
                </div>
              )}

              {bulkResult && (
                <div className="space-y-3 rounded-xl border border-[#5F8F72]/40 bg-[#EAF4EE]/45 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#2B593F]">
                      Langkah 3: Rekap Pembuatan Akun ({bulkResult.summary.totalRows} baris diproses)
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBulkResultsCsv(bulkResult.results)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh Rekap Akun (CSV)</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                    <div className="rounded-xl border border-[#E2D9C8] bg-white p-2.5">
                      <div className="text-[11px] text-[#4B586B]">Akun Aktif</div>
                      <div className="font-mono-code text-base font-bold text-[#2B593F]">{bulkResult.summary.createdActive}</div>
                    </div>
                    <div className="rounded-xl border border-[#E2D9C8] bg-white p-2.5">
                      <div className="text-[11px] text-[#4B586B]">Siap Aktivasi</div>
                      <div className="font-mono-code text-base font-bold text-[#0D3B66]">{bulkResult.summary.createdReadyActivation}</div>
                    </div>
                    <div className="rounded-xl border border-[#E2D9C8] bg-white p-2.5">
                      <div className="text-[11px] text-[#4B586B]">Menunggu Izin</div>
                      <div className="font-mono-code text-base font-bold text-[#7A5A12]">{bulkResult.summary.createdPendingConsent}</div>
                    </div>
                    <div className="rounded-xl border border-[#E2D9C8] bg-white p-2.5">
                      <div className="text-[11px] text-[#4B586B]">Dilewati</div>
                      <div className="font-mono-code text-base font-bold text-[#4B586B]">{bulkResult.summary.skippedDuplicates}</div>
                    </div>
                    <div className="rounded-xl border border-[#E2D9C8] bg-white p-2.5">
                      <div className="text-[11px] text-[#4B586B]">Gagal</div>
                      <div className="font-mono-code text-base font-bold text-[#A61D2F]">{bulkResult.summary.failed}</div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-[#E2D9C8] bg-white">
                    <table className="min-w-full text-left text-[11px]">
                      <thead className="bg-[#FAF8F5] text-[#4B586B]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">NIS</th>
                          <th className="px-3 py-2 font-semibold">Nama Siswa</th>
                          <th className="px-3 py-2 font-semibold">Kelas</th>
                          <th className="px-3 py-2 font-semibold">Status</th>
                          <th className="px-3 py-2 font-semibold">Sandi Awal / Tautan Aktivasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2D9C8]">
                        {bulkResult.results.map((r) => {
                          const badge = getBulkStatusBadge(r.status);
                          const clickableActivation = r.activationUrl
                            ? toLocalClickableUrl(new URL(r.activationUrl, window.location.origin).pathname, r.activationUrl)
                            : null;
                          return (
                            <tr key={`${r.rowNumber}-${r.studentCode}`}>
                              <td className="font-mono-code px-3 py-2 font-semibold text-[#0D3B66]">{r.studentCode || '-'}</td>
                              <td className="px-3 py-2 font-medium text-[#1E293B]">{r.fullName || '-'}</td>
                              <td className="px-3 py-2 text-[#4B586B]">{r.className || '-'}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${badge.badgeClass}`}>
                                  {badge.label}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                {r.temporaryPassword ? (
                                  <code className="font-mono-code rounded bg-[#FAF8F5] px-2 py-0.5 font-bold text-[#0D3B66]">
                                    {r.temporaryPassword}
                                  </code>
                                ) : clickableActivation ? (
                                  <a
                                    href={clickableActivation}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono-code break-all text-[#0D3B66] underline"
                                  >
                                    {clickableActivation}
                                  </a>
                                ) : (
                                  <span className="text-[#4B586B]">{r.note}</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {showAddForm && (
            <form onSubmit={handleCreateStudent} className="space-y-3 rounded-2xl border border-[#0D3B66]/25 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] pb-2.5">
                <h2 className="font-display text-base font-bold text-[#0D3B66]">Daftarkan Siswa Baru</h2>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
                >
                  Batal
                </button>
              </div>
              <div className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-4">
                <input
                  type="text"
                  required
                  value={newNis}
                  onChange={(e) => setNewNis(e.target.value)}
                  placeholder="NIS (mis. 20260805)"
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-sm"
                />
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama Lengkap Siswa"
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-sm"
                />
                <input
                  type="text"
                  value={newGuardian}
                  onChange={(e) => setNewGuardian(e.target.value)}
                  placeholder="Nama Orang Tua / Wali (opsional)"
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-sm"
                />
                <div className="flex min-w-0 gap-2">
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full min-w-0 flex-1 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="">Pilih Kelas...</option>
                    {classes.map((c) => {
                      const yr = years.find((y) => y.id === c.academicYearId);
                      return (
                        <option key={c.id} value={c.id}>
                          Kelas {c.name}{yr ? ` (${yr.label} Sem ${yr.semester})` : ''}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="submit"
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Simpan</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="grid gap-5 @4xl:grid-cols-[270px_minmax(0,1fr)]">
            <aside className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#6E7A8A]">Penjelajah Kelas</div>
                <span className="text-[10px] text-[#6E7A8A]">Seret siswa ke kelas</span>
              </div>

              <div className="mt-3 space-y-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStudentYearFilter('');
                    setClassFilter('');
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left font-semibold transition-colors ${
                    !studentYearFilter && !classFilter ? 'bg-[#0D3B66] text-white' : 'text-[#1A2433] hover:bg-[#F2EDE4]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 shrink-0" />
                    <span>Semua Siswa</span>
                  </span>
                  <span className="font-mono-code text-[11px] opacity-80">{students.length}</span>
                </button>

                {years.map((yr) => {
                  const yrClasses = classes.filter((c) => c.academicYearId === yr.id);
                  const isExpanded = expandedYearIds.has(yr.id);
                  const isYearSelected = studentYearFilter === yr.id && !classFilter;
                  const yrClassSet = new Set(yrClasses.map((c) => c.id));
                  const yrStudentCount = students.filter((st) => st.enrollments.some((en) => yrClassSet.has(en.classId))).length;

                  return (
                    <div key={yr.id} className="space-y-1">
                      <div
                        className={`flex items-center justify-between gap-1 rounded-xl px-2 py-1.5 transition-colors ${
                          isYearSelected ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66] hover:bg-[#F2EDE4]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedYearIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(yr.id)) next.delete(yr.id);
                                else next.add(yr.id);
                                return next;
                              })
                            }
                            aria-label={isExpanded ? `Tutup ${yr.label}` : `Buka ${yr.label}`}
                            className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-black/10"
                          >
                            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStudentYearFilter(yr.id);
                              setClassFilter('');
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left font-semibold"
                          >
                            <Folder className={`h-3.5 w-3.5 shrink-0 ${isYearSelected ? 'text-[#F6E8D2]' : 'text-[#C79A3A]'}`} />
                            <span className="truncate">
                              {yr.label} (Sem {yr.semester})
                            </span>
                          </button>
                        </div>
                        <span className="font-mono-code shrink-0 text-[11px] opacity-80">{yrStudentCount}</span>
                      </div>

                      {isExpanded && (
                        <div className="space-y-1 pl-5">
                          {yrClasses.length === 0 ? (
                            <div className="px-2 py-1 text-[11px] text-[#6E7A8A]">Belum ada kelas</div>
                          ) : (
                            yrClasses.map((cls) => {
                              const isClsSelected = classFilter === cls.id;
                              const isDropHover = dropTargetClassId === cls.id;
                              const clsCount = students.filter((st) => st.enrollments.some((en) => en.classId === cls.id)).length;
                              return (
                                <button
                                  key={cls.id}
                                  type="button"
                                  onClick={() => {
                                    setStudentYearFilter(cls.academicYearId);
                                    setClassFilter(cls.id);
                                  }}
                                  onDragOver={(e) => {
                                    if (!dragStudentId) return;
                                    e.preventDefault();
                                    setDropTargetClassId(cls.id);
                                  }}
                                  onDragLeave={() => setDropTargetClassId((cur) => (cur === cls.id ? null : cur))}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    setDropTargetClassId(null);
                                    const stId = e.dataTransfer.getData('text/student-id') || dragStudentId;
                                    setDragStudentId(null);
                                    if (stId) {
                                      void handleDropStudentOnClass(stId, cls);
                                    }
                                  }}
                                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                                    isDropHover
                                      ? 'border-[#C79A3A] bg-[#FEF6E2] font-bold text-[#7A5A12]'
                                      : isClsSelected
                                        ? 'border-transparent bg-[#0D3B66] font-semibold text-white'
                                        : 'border-transparent text-[#1A2433] hover:bg-[#FAF8F5]'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <Users className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />
                                    <span className="truncate">Kelas {cls.name}</span>
                                  </span>
                                  <span className="font-mono-code shrink-0 text-[11px] opacity-80">{clsCount}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </aside>

            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-4">
                <div className="relative min-w-0 flex-1 basis-[220px]">
                  <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#6E7A8A]" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Cari nama atau NIS siswa..."
                    className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-2 pr-3.5 pl-10 text-sm text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Saring siswa berdasarkan tahun ajaran"
                  value={studentYearFilter}
                  onChange={(e) => {
                    setStudentYearFilter(e.target.value);
                    setClassFilter('');
                  }}
                  className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-sm text-[#0D3B66] sm:w-52"
                >
                  <option value="">Semua Tahun Ajaran</option>
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label} (Semester {y.semester})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Saring berdasarkan kelas"
                  value={classFilter}
                  onChange={(e) => {
                    const nextCls = e.target.value;
                    setClassFilter(nextCls);
                    const found = classes.find((c) => c.id === nextCls);
                    if (found) setStudentYearFilter(found.academicYearId);
                  }}
                  className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-sm text-[#0D3B66] sm:w-52"
                >
                  <option value="">Semua Kelas</option>
                  {classes
                    .filter((c) => !studentYearFilter || c.academicYearId === studentYearFilter)
                    .map((c) => {
                      const yr = years.find((y) => y.id === c.academicYearId);
                      return (
                        <option key={c.id} value={c.id}>
                          Kelas {c.name}{yr ? ` (${yr.label} Sem ${yr.semester})` : ''}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div className="min-w-0 max-w-full overflow-x-auto rounded-2xl border border-[#E2D9C8] bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E2D9C8] bg-[#F2EDE4] text-xs font-bold uppercase tracking-wider text-[#4B586B]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">NIS</th>
                      <th className="px-4 py-3 font-semibold">Nama Siswa</th>
                      <th className="px-4 py-3 font-semibold">Kelas</th>
                      <th className="px-4 py-3 font-semibold">Izin Orang Tua</th>
                      <th className="px-4 py-3 font-semibold">Status Akun</th>
                      <th className="px-4 py-3 text-right font-semibold">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2D9C8]">
                    {(() => {
                      const q = studentSearch.trim().toLowerCase();
                      const allowedClassIdsForYear = studentYearFilter
                        ? new Set(classes.filter((c) => c.academicYearId === studentYearFilter).map((c) => c.id))
                        : null;
                      const filteredStudents = students.filter((st) => {
                        if (allowedClassIdsForYear && !st.enrollments.some((e) => allowedClassIdsForYear.has(e.classId))) return false;
                        if (classFilter && !st.enrollments.some((e) => e.classId === classFilter)) return false;
                        if (!q) return true;
                        return `${st.fullName} ${st.studentCode} ${st.guardianName ?? ''}`.toLowerCase().includes(q);
                      });
                      if (filteredStudents.length === 0) {
                        return (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#6E7A8A]">
                              Tidak ada siswa yang cocok dengan pencarian ini.
                            </td>
                          </tr>
                        );
                      }
                      return filteredStudents.map((st) => (
                      <tr
                        key={st.id}
                        draggable
                        onDragStart={(e) => {
                          setDragStudentId(st.id);
                          e.dataTransfer.setData('text/student-id', st.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDragStudentId(null);
                          setDropTargetClassId(null);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setStudentContextMenu({
                            student: st,
                            x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
                            y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
                          });
                        }}
                        className="hover:bg-[#FAF8F5]"
                      >
                        <td className="font-mono-code px-4 py-3.5 font-semibold text-[#0D3B66]">
                          <span className="inline-flex items-center gap-1.5">
                            <GripVertical className="h-3.5 w-3.5 cursor-grab text-[#6E7A8A]" />
                            <span>{st.studentCode}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-[#1A2433]">
                          <div>{st.fullName}</div>
                          {st.guardianName && <div className="text-xs text-[#6E7A8A]">Wali: {st.guardianName}</div>}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#4B586B]">
                          {st.enrollments.length > 0
                            ? st.enrollments
                                .map((e) => {
                                  const yr = e.academicYearLabel ? ` (${e.academicYearLabel})` : '';
                                  return `Kelas ${e.className ?? e.classId}${yr}`;
                                })
                                .join(', ')
                            : 'Belum ditempatkan'}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => void openConsentModal(st)}
                            className="cursor-pointer"
                            title="Klik untuk mengelola izin orang tua"
                          >
                            {st.hasActivationConsent ? (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-xs font-semibold text-[#2B593F]">
                                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                                <span>Sudah Disetujui</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-xs font-semibold text-[#7A5A12]">
                                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                                <span>Belum Ada Izin</span>
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#4B586B]">{getStudentAccountStatusLabel(st.accountStatus)}</td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {!st.hasActivationConsent ? (
                              <button
                                type="button"
                                onClick={() => void handleGrantConsent(st)}
                                className="cursor-pointer rounded-lg bg-[#EAF4EE] px-3 py-1.5 text-xs font-semibold text-[#2B593F] hover:bg-[#DCECE2]"
                              >
                                Catat Izin Wali
                              </button>
                            ) : st.accountStatus !== 'active' ? (
                              <button
                                type="button"
                                onClick={() => void handleIssueActivation(st)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                                <span>Buat Tautan Akun</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleResetStudentPassword(st)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-1.5 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                                <span>Atur Ulang Sandi</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditStudentModal(st)}
                              aria-label={`Ubah data ${st.fullName}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Ubah</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setManageStudent(st)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              <span>Kelola</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setStudentContextMenu({
                                  student: st,
                                  x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
                                  y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
                                });
                              }}
                              aria-label={`Menu opsi ${st.fullName}`}
                              className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white p-1.5 text-[#4B586B] hover:bg-[#FAF8F5]"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'classes' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#BBD4EA] bg-[#EBF3FA] px-4 py-3 text-xs leading-relaxed text-[#0D3B66]">
            <strong>Hubungan Tahun Ajaran dan Kelas:</strong> Setiap <strong>Tahun Ajaran (Semester)</strong> menaungi daftar <strong>Kelas</strong> untuk periode tersebut (misalnya Kelas 8A dan 8B berada di bawah 2026/2027 Semester 1). Klik salah satu Tahun Ajaran di kiri untuk menyaring kelas di sebelah kanan.
          </div>

          <div className="grid gap-5 @3xl:grid-cols-2">
            <div className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#0D3B66]">Tahun Ajaran Aktif</h2>
                {selectedYearFilter && (
                  <button
                    type="button"
                    onClick={() => setSelectedYearFilter('')}
                    className="cursor-pointer text-xs font-semibold text-[#0D3B66] underline"
                  >
                    Tampilkan Semua
                  </button>
                )}
              </div>
              <ul className="mt-3 space-y-2 text-xs">
                {years.map((y) => {
                  const classesInYear = classes.filter((c) => c.academicYearId === y.id);
                  const classIdsInYear = new Set(classesInYear.map((c) => c.id));
                  const enrolledInYear = students.filter((st) =>
                    st.enrollments.some((en) => classIdsInYear.has(en.classId))
                  ).length;
                  const activeSelection = selectedYearFilter === y.id;
                  const isDropYear = dropTargetYearId === y.id;
                  const isEditingThisYear = editingYearId === y.id;
                  return (
                    <li
                      key={y.id}
                      onDragOver={(e) => {
                        if (!dragClassId) return;
                        e.preventDefault();
                        setDropTargetYearId(y.id);
                      }}
                      onDragLeave={() => setDropTargetYearId((cur) => (cur === y.id ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDropTargetYearId(null);
                        const clsId = e.dataTransfer.getData('text/class-id') || dragClassId;
                        setDragClassId(null);
                        if (clsId) void handleMoveClassToYear(clsId, y.id);
                      }}
                      className={`rounded-xl border transition-colors ${
                        isDropYear
                          ? 'border-[#C79A3A] bg-[#FEF6E2]'
                          : activeSelection
                            ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                            : 'border-transparent bg-[#FAF8F5] text-[#0D3B66] hover:border-[#C4B7A0]'
                      }`}
                    >
                      {isEditingThisYear ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveEditYear(y.id);
                          }}
                          className="space-y-2 p-3 text-[#0D3B66] bg-white rounded-xl"
                        >
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              required
                              value={editYearLabel}
                              onChange={(e) => setEditYearLabel(e.target.value)}
                              className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                            />
                            <select
                              value={editYearSemester}
                              onChange={(e) => setEditYearSemester(e.target.value as '1' | '2')}
                              className="rounded-lg border border-[#C4B7A0] bg-white px-2 py-1.5 text-xs"
                            >
                              <option value="1">Sem 1</option>
                              <option value="2">Sem 2</option>
                            </select>
                            <label className="flex cursor-pointer items-center gap-1 text-xs font-medium">
                              <input
                                type="checkbox"
                                checked={editYearActive}
                                onChange={(e) => setEditYearActive(e.target.checked)}
                              />
                              <span>Aktif</span>
                            </label>
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingYearId(null)}
                              className="cursor-pointer rounded-lg border border-[#E2D9C8] px-2.5 py-1 text-xs text-[#4B586B]"
                            >
                              Batal
                            </button>
                            <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1 text-xs font-semibold text-white">
                              Simpan
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              const next = activeSelection ? '' : y.id;
                              setSelectedYearFilter(next);
                              if (next) setNewClassYearId(next);
                            }}
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <div className="font-semibold">
                              {y.label} (Semester {y.semester})
                            </div>
                            <div className={`mt-0.5 text-[11px] ${activeSelection ? 'text-white/80' : 'text-[#4B586B]'}`}>
                              {classesInYear.length} kelas | {enrolledInYear} siswa terdaftar
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                activeSelection
                                  ? 'bg-white/20 text-white'
                                  : y.isActive
                                    ? 'bg-[#EAF4EE] text-[#2B593F]'
                                    : 'bg-[#F2EDE4] text-[#4B586B]'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>{y.isActive ? 'Aktif' : 'Arsip'}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingYearId(y.id);
                                setEditYearLabel(y.label);
                                setEditYearSemester(y.semester);
                                setEditYearActive(y.isActive);
                              }}
                              aria-label={`Ubah tahun ajaran ${y.label}`}
                              className={`cursor-pointer rounded-lg p-1.5 ${
                                activeSelection ? 'hover:bg-white/20 text-white' : 'text-[#0D3B66] hover:bg-[#E2D9C8]/60'
                              }`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteYear(y)}
                              aria-label={`Hapus tahun ajaran ${y.label}`}
                              className={`cursor-pointer rounded-lg p-1.5 ${
                                activeSelection ? 'hover:bg-white/20 text-[#FDECEE]' : 'text-[#A61D2F] hover:bg-[#FDECEE]'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <form onSubmit={handleCreateAcademicYear} className="mt-4 flex flex-wrap gap-2 border-t border-[#E2D9C8] pt-3">
                <input
                  type="text"
                  value={newYearLabel}
                  onChange={(e) => setNewYearLabel(e.target.value)}
                  className="min-w-0 flex-1 basis-[130px] rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                />
                <select
                  value={newSemester}
                  onChange={(e) => setNewSemester(e.target.value as '1' | '2')}
                  className="rounded-lg border border-[#C4B7A0] bg-white px-2 py-1.5 text-xs"
                >
                  <option value="1">Sem 1</option>
                  <option value="2">Sem 2</option>
                </select>
                <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white">
                  Simpan
                </button>
              </form>
            </div>

            <div className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#0D3B66]">
                Daftar Kelas
                {selectedYearFilter
                  ? (() => {
                      const yr = years.find((y) => y.id === selectedYearFilter);
                      return yr ? ` (${yr.label} Sem ${yr.semester})` : '';
                    })()
                  : ''}
              </h2>
              <div className="mt-3 space-y-2">
                {classes
                  .filter((c) => !selectedYearFilter || c.academicYearId === selectedYearFilter)
                  .map((c) => {
                    const yr = years.find((y) => y.id === c.academicYearId);
                    const memberCount = students.filter((st) => st.enrollments.some((en) => en.classId === c.id)).length;
                    const isEditingThisClass = editingClassId === c.id;
                    return (
                      <div
                        key={c.id}
                        draggable={!isEditingThisClass}
                        onDragStart={(e) => {
                          setDragClassId(c.id);
                          e.dataTransfer.setData('text/class-id', c.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDragClassId(null);
                          setDropTargetYearId(null);
                        }}
                        className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2.5 text-xs"
                      >
                        {isEditingThisClass ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSaveEditClass(c.id);
                            }}
                            className="space-y-2 bg-white p-2 rounded-lg"
                          >
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                required
                                value={editClassName}
                                onChange={(e) => setEditClassName(e.target.value)}
                                placeholder="Nama kelas"
                                className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                required
                                value={editClassGrade}
                                onChange={(e) => setEditClassGrade(e.target.value)}
                                placeholder="Tingkat"
                                className="w-16 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <select
                              value={editClassYearId}
                              onChange={(e) => setEditClassYearId(e.target.value)}
                              className="w-full min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs"
                            >
                              {years.map((y) => (
                                <option key={y.id} value={y.id}>
                                  {y.label} (Semester {y.semester})
                                </option>
                              ))}
                            </select>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingClassId(null)}
                                className="cursor-pointer rounded-lg border border-[#E2D9C8] px-2.5 py-1 text-xs text-[#4B586B]"
                              >
                                Batal
                              </button>
                              <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1 text-xs font-semibold text-white">
                                Simpan Kelas
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-semibold text-[#0D3B66]">
                              <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-[#6E7A8A]" />
                              <Users className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />
                              <span>
                                Kelas {c.name} (Tingkat {c.gradeLevel})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]">
                                {yr ? `${yr.label} Sem ${yr.semester}` : 'Tahun Aktif'}
                              </span>
                              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#4B586B]">
                                {memberCount} siswa
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClassId(c.id);
                                  setEditClassName(c.name);
                                  setEditClassGrade(c.gradeLevel);
                                  setEditClassYearId(c.academicYearId);
                                }}
                                aria-label={`Ubah kelas ${c.name}`}
                                className="cursor-pointer rounded-lg p-1 text-[#0D3B66] hover:bg-[#E2D9C8]/60"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteClass(c)}
                                aria-label={`Hapus kelas ${c.name}`}
                                className="cursor-pointer rounded-lg p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
              <form onSubmit={handleCreateClass} className="mt-4 space-y-2 border-t border-[#E2D9C8] pt-3">
                <div className="text-[11px] font-semibold text-[#4B586B]">Tambah Kelas Baru ke Tahun Ajaran</div>
                <select
                  aria-label="Tahun ajaran kelas baru"
                  value={newClassYearId || years[0]?.id || ''}
                  onChange={(e) => setNewClassYearId(e.target.value)}
                  className="w-full min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#0D3B66]"
                >
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      Tahun Ajaran: {y.label} (Semester {y.semester})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="Nama kelas (mis. 9C)"
                    className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={newGradeLevel}
                    onChange={(e) => setNewGradeLevel(e.target.value)}
                    placeholder="7/8/9"
                    className="w-16 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                  />
                  <button type="submit" className="shrink-0 cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white">
                    Tambah Kelas
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {tab === 'announcements' && (
        <div className="grid gap-5 @4xl:grid-cols-[300px_minmax(0,1fr)]">
          <form onSubmit={handleCreateAnnouncement} className="min-w-0 space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-5">
            <h2 className="font-display text-base font-bold text-[#0D3B66]">Terbitkan Pengumuman Kelas</h2>
            <select
              value={annClassId}
              onChange={(e) => setAnnClassId(e.target.value)}
              className="w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs"
            >
              <option value="">Semua Kelas (Umum)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Khusus Kelas {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Judul pengumuman..."
              className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
            />
            <textarea
              rows={4}
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Instruksi tugas atau pengingat kelas..."
              className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full cursor-pointer rounded-xl bg-[#0D3B66] py-2.5 text-xs font-semibold text-white">
              Kirim Pengumuman
            </button>
          </form>

          <div className="space-y-3">
            {announcements.map((a) => (
              <article key={a.id} className="rounded-2xl border border-[#E2D9C8] bg-white p-4">
                {editingAnnId === a.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveEditAnnouncement(a.id);
                    }}
                    className="space-y-2.5"
                  >
                    <select
                      value={editAnnClassId}
                      onChange={(e) => setEditAnnClassId(e.target.value)}
                      className="w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs"
                    >
                      <option value="">Semua Kelas (Umum)</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          Khusus Kelas {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={editAnnTitle}
                      onChange={(e) => setEditAnnTitle(e.target.value)}
                      className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs font-semibold"
                    />
                    <textarea
                      rows={3}
                      required
                      value={editAnnBody}
                      onChange={(e) => setEditAnnBody(e.target.value)}
                      className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAnnId(null)}
                        className="cursor-pointer rounded-lg border border-[#E2D9C8] px-3 py-1.5 text-xs text-[#4B586B]"
                      >
                        Batal
                      </button>
                      <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-3.5 py-1.5 text-xs font-semibold text-white">
                        Simpan Perubahan
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#7A5A12]">
                        <Bell className="h-3.5 w-3.5 text-[#C79A3A]" />
                        <span>{a.classId ? `Kelas Terkait (${classes.find((c) => c.id === a.classId)?.name ?? a.classId})` : 'Semua Kelas'}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAnnId(a.id);
                            setEditAnnTitle(a.title);
                            setEditAnnBody(a.body);
                            setEditAnnClassId(a.classId ?? '');
                          }}
                          aria-label={`Ubah pengumuman ${a.title}`}
                          className="cursor-pointer rounded-lg p-1.5 text-[#0D3B66] hover:bg-[#FAF8F5]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAnnouncement(a)}
                          aria-label={`Hapus pengumuman ${a.title}`}
                          className="cursor-pointer rounded-lg p-1.5 text-[#A61D2F] hover:bg-[#FDECEE]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-bold text-[#0D3B66]">{a.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#4B586B]">{a.body}</p>
                  </>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
      </TabTransition>

      {manageStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Kelola ${manageStudent.fullName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setManageStudent(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Kelola Data Siswa</h2>
                <p className="text-xs text-[#4B586B]">
                  {manageStudent.fullName} | NIS {manageStudent.studentCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageStudent(null)}
                aria-label="Tutup kelola siswa"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-sm">
              <button
                type="button"
                onClick={() => {
                  const target = manageStudent;
                  setManageStudent(null);
                  void openConsentModal(target);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-3 text-left font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
              >
                <span className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#5F8F72]" />
                  <span>Kelola Izin Orang Tua / Wali</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#6E7A8A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = manageStudent;
                  setManageStudent(null);
                  openPromoteModal(target);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-3 text-left font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 text-[#0D3B66]" />
                  <span>Naik Kelas / Ubah Penempatan</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#6E7A8A]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = manageStudent;
                  setManageStudent(null);
                  void handleIssueActivation(target);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-3 text-left font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
              >
                <span className="flex items-center gap-2.5">
                  <KeyRound className="h-4 w-4 text-[#C79A3A]" />
                  <span>Buat Tautan Aktivasi Akun</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#6E7A8A]" />
              </button>

              {manageStudent.accountStatus === 'active' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = manageStudent;
                    setManageStudent(null);
                    void handleResetStudentPassword(target);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-4 py-3 text-left font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
                >
                  <span className="flex items-center gap-2.5">
                    <KeyRound className="h-4 w-4" />
                    <span>Atur Ulang Kata Sandi Siswa</span>
                  </span>
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              )}

              <div className="border-t border-[#E2D9C8] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    const target = manageStudent;
                    setManageStudent(null);
                    void handleSoftDeleteStudent(target);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE]/60 px-4 py-3 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Pindahkan ke Tempat Sampah</span>
                </button>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setManageStudent(null)}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {promoteStudentTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Naik Kelas ${promoteStudentTarget.fullName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPromoteStudentTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Kenaikan / Pindah Kelas Siswa</h2>
                <p className="text-xs text-[#4B586B]">
                  {promoteStudentTarget.fullName} (NIS {promoteStudentTarget.studentCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPromoteStudentTarget(null)}
                aria-label="Tutup kenaikan kelas"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPromote} className="mt-4 space-y-3">
              <p className="text-xs text-[#4B586B]">
                Riwayat nilai dan kelas sebelumnya tetap tersimpan aman saat siswa dipindahkan ke kelas atau tahun ajaran baru.
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="promote-year">
                  Tahun Ajaran Tujuan
                </label>
                <select
                  id="promote-year"
                  value={promoteYearId}
                  onChange={(e) => {
                    const nextYr = e.target.value;
                    setPromoteYearId(nextYr);
                    const matching = classes.find((c) => c.academicYearId === nextYr);
                    if (matching) setPromoteClassId(matching.id);
                  }}
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs"
                >
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label} (Semester {y.semester})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="promote-class">
                  Kelas Tujuan
                </label>
                <select
                  id="promote-class"
                  value={promoteClassId}
                  onChange={(e) => {
                    const nextClsId = e.target.value;
                    setPromoteClassId(nextClsId);
                    const found = classes.find((c) => c.id === nextClsId);
                    if (found) setPromoteYearId(found.academicYearId);
                  }}
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs"
                >
                  {classes.map((c) => {
                    const yr = years.find((y) => y.id === c.academicYearId);
                    return (
                      <option key={c.id} value={c.id}>
                        Kelas {c.name} (Tingkat {c.gradeLevel}{yr ? ` | ${yr.label} Sem ${yr.semester}` : ''})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPromoteStudentTarget(null)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan Kelas Baru
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {consentStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Kelola Izin Wali ${consentStudent.fullName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setConsentStudent(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Izin Orang Tua / Wali (UU PDP)</h2>
                <p className="text-xs text-[#4B586B]">
                  {consentStudent.fullName} (NIS {consentStudent.studentCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConsentStudent(null)}
                aria-label="Tutup kelola izin"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={consentGuardian}
                  onChange={(e) => setConsentGuardian(e.target.value)}
                  placeholder="Nama Lengkap Orang Tua / Wali"
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={consentRelation}
                  onChange={(e) => setConsentRelation(e.target.value)}
                  placeholder="Hubungan (mis. Ibu / Ayah Kandung)"
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
              </div>

              {loadingConsents ? (
                <p className="text-xs text-[#6E7A8A]">Memuat catatan izin wali...</p>
              ) : (
                <div className="space-y-3">
                  {(
                    [
                      {
                        type: 'account_activation',
                        title: 'Izin Aktivasi Akun Belajar',
                        desc: 'Diperlukan sebelum siswa di bawah 18 tahun dapat mengaktifkan akun belajar.',
                      },
                      {
                        type: 'voice_assessment',
                        title: 'Izin Rekaman Suara Latihan Berbicara',
                        desc: 'Diperlukan agar tugas pengucapan suara siswa dapat direkam dan diperiksa.',
                      },
                    ] as const
                  ).map((item) => {
                    const activeGrant = consents.find((c) => c.consentType === item.type && c.status === 'granted');
                    const latestRecord = consents.find((c) => c.consentType === item.type);
                    return (
                      <div key={item.type} className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0D3B66]">{item.title}</span>
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              activeGrant
                                ? 'bg-[#EAF4EE] text-[#2B593F]'
                                : latestRecord?.status === 'revoked'
                                  ? 'bg-[#FDECEE] text-[#A61D2F]'
                                  : 'bg-[#FEF6E2] text-[#7A5A12]'
                            }`}
                          >
                            {activeGrant ? 'Disetujui' : latestRecord?.status === 'revoked' ? 'Dicabut' : 'Belum Disetujui'}
                          </span>
                        </div>
                        <p className="mt-1 text-[#4B586B]">{item.desc}</p>
                        {activeGrant ? (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D9C8] pt-2">
                            <span className="text-[11px] text-[#4B586B]">
                              Wali: {activeGrant.guardianName} ({activeGrant.guardianRelation})
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleRevokeConsentFromModal(activeGrant)}
                              className="cursor-pointer rounded-lg border border-[#D65A71]/40 bg-[#FDECEE] px-2.5 py-1 text-[11px] font-semibold text-[#A61D2F]"
                            >
                              Cabut Izin
                            </button>
                          </div>
                        ) : (
                          <div className="mt-2.5 flex justify-end border-t border-[#E2D9C8] pt-2">
                            <button
                              type="button"
                              onClick={() => void handleGrantConsentFromModal(item.type)}
                              className="cursor-pointer rounded-lg bg-[#2B593F] px-3 py-1 text-[11px] font-semibold text-white"
                            >
                              Catat Izin Wali
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setConsentStudent(null)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {studentContextMenu && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ left: studentContextMenu.x, top: studentContextMenu.y }}
          className="fixed z-50 w-52 rounded-xl border border-[#E2D9C8] bg-white p-1.5 text-xs shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = studentContextMenu.student;
              setStudentContextMenu(null);
              openEditStudentModal(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Ubah Data Siswa</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = studentContextMenu.student;
              setStudentContextMenu(null);
              void openConsentModal(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#5F8F72]" />
            <span>Kelola Izin Wali</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = studentContextMenu.student;
              setStudentContextMenu(null);
              openPromoteModal(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Pindah / Naik Kelas</span>
          </button>
          <div className="my-1 border-t border-[#E2D9C8]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = studentContextMenu.student;
              setStudentContextMenu(null);
              void handleSoftDeleteStudent(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus ke Tempat Sampah</span>
          </button>
        </div>
      )}

      {editStudentTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ubah data ${editStudentTarget.fullName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditStudentTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Ubah Profil Siswa</h2>
                <p className="text-xs text-[#4B586B]">Perubahan NIS langsung menyelaraskan akun login siswa.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditStudentTarget(null)}
                aria-label="Tutup ubah siswa"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditStudent} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">NIS Siswa</label>
                <input
                  type="text"
                  required
                  value={editStudentNis}
                  onChange={(e) => setEditStudentNis(e.target.value)}
                  className="font-mono-code w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Nama Lengkap Siswa</label>
                <input
                  type="text"
                  required
                  value={editStudentName}
                  onChange={(e) => setEditStudentName(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Email (Opsional)</label>
                <input
                  type="email"
                  value={editStudentEmail}
                  onChange={(e) => setEditStudentEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Nama Orang Tua / Wali</label>
                <input
                  type="text"
                  value={editStudentGuardian}
                  onChange={(e) => setEditStudentGuardian(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Kontak Wali (WhatsApp / Telepon)</label>
                <input
                  type="text"
                  value={editStudentContact}
                  onChange={(e) => setEditStudentContact(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditStudentTarget(null)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
                <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white">
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
