import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Folder,
  FolderOpen,
  History,
  Mic,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  completeUploadApi,
  confirmGradeApi,
  createManualGradeApi,
  deleteGradeApi,
  evaluateEssayAiApi,
  finalizeGradingJobApi,
  initUploadApi,
  listAcademicYearsApi,
  listClassesApi,
  listGradebookApi,
  listGradeHistoryApi,
  listGradingJobsApi,
  listStudentsApi,
  transcribeSttJobApi,
  updateGradingJobTranscriptApi,
  uploadFileToPresignedUrl,
  uploadOcrJobApi,
  type AcademicYearItem,
  type ClassItem,
  type GradeEntryDto,
  type GradeHistoryDto,
  type GradingJobItemDto,
  type StudentItem,
} from '../lib/api';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';
import { openConfirmDialog, showToast } from '../lib/workspace-feedback';
import { TabTransition } from './MotionMicro';
import { PeekRating, ScrubField, SlideCommit } from './WorkspaceMicro';
import { useEscapeKey } from '../lib/useEscapeKey';

const RUBRIC_QUICK_SCORES = [60, 70, 80, 88, 95] as const;

function scoreToRubricLevel(score: number): number {
  if (score >= 92) return 5;
  if (score >= 84) return 4;
  if (score >= 75) return 3;
  if (score >= 65) return 2;
  return score > 0 ? 1 : 0;
}

function getGradeStatusLabel(status: string): string {
  switch (status) {
    case 'auto_draft':
      return 'Draf Otomatis';
    case 'ai_draft':
      return 'Saran Nilai AI';
    case 'needs_review':
      return 'Perlu Diperiksa';
    case 'confirmed':
      return 'Sudah Diperiksa';
    case 'published':
      return 'Tampil di Siswa';
    default:
      return status;
  }
}

const PREVIEW_STUDENTS: StudentItem[] = [
  {
    id: 'prev-st1',
    studentCode: '20260801',
    fullName: 'Siti Aminah',
    email: null,
    guardianName: 'Hendra Wijaya',
    guardianContact: null,
    isMinor: true,
    accountStatus: 'active',
    hasActivationConsent: true,
    enrollments: [{ id: 'e1', classId: '8a', className: '8A', status: 'active' }],
  },
  {
    id: 'prev-st2',
    studentCode: '20260802',
    fullName: 'Budi Santoso',
    email: null,
    guardianName: 'Rahmat Santoso',
    guardianContact: null,
    isMinor: true,
    accountStatus: 'active',
    hasActivationConsent: true,
    enrollments: [{ id: 'e2', classId: '8b', className: '8B', status: 'active' }],
  },
];

function getJobStatusLabel(status: GradingJobItemDto['status']): string {
  switch (status) {
    case 'finalized':
      return 'Selesai';
    case 'needs_review':
      return 'Perlu Diperiksa';
    case 'ready':
      return 'Siap Diperiksa';
    default:
      return 'Menunggu';
  }
}

const PREVIEW_GRADES: GradeEntryDto[] = [
  {
    id: 'prev-g1',
    gradeItemId: 'prev-gi1',
    studentNameSnapshot: 'Siti Aminah',
    classNameSnapshot: '8A',
    assessmentTitleSnapshot: 'Kuis Harian Descriptive Text',
    score: 88,
    status: 'confirmed',
    createdAt: '2026-11-29T00:05:00Z',
  },
];

const PREVIEW_JOBS: GradingJobItemDto[] = [
  {
    id: 'prev-job-photo-1',
    jobType: 'ocr_photo',
    sheetGroupId: 'prev-sheet-1',
    pageOrder: 1,
    piiMasked: true,
    extractedText:
      '[NAMA DISAMARKAN]\n1. Masjid Agung Banten has a tall minaret and peaceful courtyard for visitors.',
    confidenceScore: 0.91,
    status: 'ready',
    finalizedAt: null,
    retentionExpiresAt: null,
    artifactDeletedAt: null,
  },
  {
    id: 'prev-job-voice-1',
    jobType: 'stt_voice',
    sheetGroupId: null,
    pageOrder: 1,
    piiMasked: true,
    extractedText: 'My favorite place in Kota Serang is Old Banten Mosque because it has a tall tower.',
    confidenceScore: 0.89,
    status: 'ready',
    finalizedAt: null,
    retentionExpiresAt: null,
    artifactDeletedAt: null,
  },
];

const MASKABLE_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function maskImageHeaderForPrivacy(
  file: File,
  heightPct = 18
): Promise<{ file: File; visuallyMasked: boolean }> {
  const mime = (file.type || '').toLowerCase();
  if (!MASKABLE_IMAGE_MIMES.has(mime)) {
    return { file, visuallyMasked: false };
  }
  if (typeof document === 'undefined') {
    return { file, visuallyMasked: false };
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    let width = 0;
    let height = 0;
    let source: CanvasImageSource | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        width = bitmap.width;
        height = bitmap.height;
        source = bitmap;
      } catch (bitmapErr) {
        void bitmapErr;
      }
    }

    if (!source && typeof Image !== 'undefined' && typeof URL.createObjectURL === 'function') {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal memuat gambar untuk penyamaran identitas.'));
        el.src = objectUrl!;
      });
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      source = img;
    }

    if (!source || !width || !height) {
      return { file, visuallyMasked: false };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, visuallyMasked: false };
    }

    ctx.drawImage(source, 0, 0, width, height);

    const ratio = Math.max(0.12, Math.min(0.4, heightPct / 100));
    const maskHeight = Math.max(24, Math.round(height * ratio));

    ctx.fillStyle = '#0D3B66';
    ctx.fillRect(0, 0, width, maskHeight);

    const fontSize = Math.max(12, Math.min(28, Math.round(maskHeight * 0.28)));
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('IDENTITAS SISWA DISAMARKAN', width / 2, maskHeight / 2, Math.max(40, width - 24));

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9);
    });
    if (!blob) {
      return { file, visuallyMasked: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'lembar-kerja';
    const maskedFile = new File([blob], `${baseName}-disamarkan.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified || Date.now(),
    });
    return { file: maskedFile, visuallyMasked: true };
  } catch (err) {
    void err;
    return { file, visuallyMasked: false };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function GradebookView() {
  const [grades, setGrades] = useState<GradeEntryDto[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState('');
  const [selectedClassName, setSelectedClassName] = useState('');
  const [history, setHistory] = useState<GradeHistoryDto[]>([]);
  const [historyGradeTitle, setHistoryGradeTitle] = useState<string | null>(null);
  const [jobs, setJobs] = useState<GradingJobItemDto[]>([]);
  const [jobDraftScores, setJobDraftScores] = useState<Record<string, number>>({});
  const [jobSelectedStudentId, setJobSelectedStudentId] = useState<Record<string, string>>({});
  const [editingGrade, setEditingGrade] = useState<GradeEntryDto | null>(null);
  const [editScore, setEditScore] = useState(0);

  useEscapeKey(Boolean(editingGrade), () => setEditingGrade(null));
  const [editStatus, setEditStatus] = useState<'confirmed' | 'published'>('confirmed');
  const [editReason, setEditReason] = useState('Penyesuaian nilai oleh guru');
  const [activeTab, setActiveTab] = useState<'grades' | 'artifacts' | 'essay'>('grades');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'confirmed' | 'published'>('all');
  const [offlineMode, setOfflineMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Explorer tree & Manual Grade CRUD state
  const [expandedYearIds, setExpandedYearIds] = useState<Set<string>>(() => new Set());
  const [showAddGradePanel, setShowAddGradePanel] = useState(false);
  const [manualStudentId, setManualStudentId] = useState('');
  const [manualStudentName, setManualStudentName] = useState('');
  const [manualClassName, setManualClassName] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualScore, setManualScore] = useState(85);
  const [manualStatus, setManualStatus] = useState<'confirmed' | 'published'>('confirmed');
  const [manualReason, setManualReason] = useState('Input nilai manual guru');

  const photoInputRef = useRef<HTMLInputElement>(null);
  const voiceInputRef = useRef<HTMLInputElement>(null);

  // Essay evaluator state
  const [studentName, setStudentName] = useState('Siti Aminah');
  const [essayText, setEssayText] = useState(
    'Masjid Agung Banten is a historic mosque in Serang. Its tall tower welcomes visitors every day.'
  );
  const [aiResult, setAiResult] = useState<{
    totalScore: number;
    maxScore: number;
    confidenceScore: number;
    rationale: string;
    needsReview: boolean;
    pseudonymizedExcerpt: string;
    promptInjectionDetected: boolean;
  } | null>(null);
  const [jobAiSuggestions, setJobAiSuggestions] = useState<
    Record<
      string,
      {
        totalScore: number;
        maxScore: number;
        confidenceScore: number;
        rationale: string;
        promptInjectionDetected: boolean;
      }
    >
  >({});
  const [evaluatingJobId, setEvaluatingJobId] = useState<string | null>(null);

  const loadGradebook = async () => {
    try {
      const [gbRes, jobList, studentList, clsList, yrList] = await Promise.all([
        listGradebookApi(),
        listGradingJobsApi().catch(() => []),
        listStudentsApi().catch(() => []),
        listClassesApi().catch(() => []),
        listAcademicYearsApi().catch(() => []),
      ]);
      setGrades(gbRes.grades);
      setJobs(jobList);
      setStudents(studentList);
      setClasses(clsList);
      setAcademicYears(yrList);
      setOfflineMode(false);
    } catch {
      setGrades(PREVIEW_GRADES);
      setJobs(PREVIEW_JOBS);
      setClasses([
        { id: 'prev-c8a', academicYearId: 'prev-ay1', name: '8A', gradeLevel: '8' },
        { id: 'prev-c8b', academicYearId: 'prev-ay1', name: '8B', gradeLevel: '8' },
      ]);
      setAcademicYears([{ id: 'prev-ay1', label: '2026/2027', semester: '1', isActive: true }]);
      setStudents(PREVIEW_STUDENTS);
      setOfflineMode(true);
    }
  };

  useEffect(() => {
    void loadGradebook();
  }, []);

  const handleConfirm = async (grade: GradeEntryDto, targetStatus: 'confirmed' | 'published') => {
    setErrorMsg(null);
    if (offlineMode) {
      setGrades((p) => p.map((g) => (g.id === grade.id ? { ...g, status: targetStatus } : g)));
      setNotice(`Nilai ${grade.studentNameSnapshot} ditandai "${getGradeStatusLabel(targetStatus)}".`);
      return;
    }
    try {
      const res = await confirmGradeApi(grade.id, {
        score: grade.score,
        status: targetStatus,
        reason: targetStatus === 'published' ? 'Diterbitkan ke Portal Siswa' : 'Disahkan oleh Ibu Uus',
      });
      setGrades((p) => p.map((g) => (g.id === grade.id ? res.grade : g)));
      setNotice(`Nilai ${grade.studentNameSnapshot} disimpan (${getGradeStatusLabel(targetStatus)}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status nilai.');
    }
  };

  const handleViewHistory = async (grade: GradeEntryDto) => {
    setHistoryGradeTitle(grade.studentNameSnapshot);
    if (offlineMode) {
      setHistory([
        {
          id: 'prev-h1',
          oldScore: 85,
          newScore: 88,
          oldStatus: 'auto_draft',
          newStatus: 'confirmed',
          reason: 'Penyesuaian rubrik deskriptif',
          createdAt: '2026-11-29T00:08:00Z',
        },
      ]);
      return;
    }
    setErrorMsg(null);
    try {
      setHistory(await listGradeHistoryApi(grade.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat riwayat perubahan nilai.');
    }
  };

  const handleEvaluateClassA = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (offlineMode) {
      setAiResult({
        totalScore: 78,
        maxScore: 100,
        confidenceScore: 0.84,
        rationale: 'Saran penilaian sesuai rubrik. Nama siswa disamarkan otomatis.',
        needsReview: false,
        pseudonymizedExcerpt: 'CANDIDATE_01 wrote about Masjid Agung Banten.',
        promptInjectionDetected: false,
      });
      return;
    }
    try {
      const res = await evaluateEssayAiApi({
        studentName,
        essayText,
        rubricCriteria: [{ name: 'Struktur & Kosakata Descriptive Text', maxPoints: 100 }],
      });
      setAiResult({
        ...res.evaluation,
        pseudonymizedExcerpt: res.pseudonymizedExcerpt,
        promptInjectionDetected: res.promptInjectionDetected,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal meminta saran nilai.');
    }
  };

  const handleUploadArtifact = async (file: File, kind: 'photo' | 'voice') => {
    setErrorMsg(null);
    setNotice(null);
    if (file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml') {
      setErrorMsg('Format gambar SVG tidak didukung demi keamanan. Gunakan PNG, JPG, atau WebP.');
      return;
    }

    const masked = kind === 'photo' ? await maskImageHeaderForPrivacy(file) : { file, visuallyMasked: false };
    const uploadFile = masked.file;
    const uploadMime = uploadFile.type || (kind === 'photo' ? 'image/png' : 'audio/mpeg');

    if (offlineMode) {
      const localJob: GradingJobItemDto = {
        id: `prev-job-${Date.now()}`,
        jobType: kind === 'photo' ? 'ocr_photo' : 'stt_voice',
        sheetGroupId: kind === 'photo' ? `sheet-${Date.now()}` : null,
        pageOrder: 1,
        piiMasked: true,
        extractedText:
          kind === 'photo'
            ? `[NAMA DISAMARKAN]\nHasil baca dari "${file.name}": Siswa menjawab 4 dari 5 kalimat deskriptif dengan tepat.`
            : `Transkrip suara dari "${file.name}": Students described their school library in clear English sentences.`,
        confidenceScore: 0.9,
        status: 'ready',
        finalizedAt: null,
        retentionExpiresAt: null,
        artifactDeletedAt: null,
      };
      setJobs((prev) => [localJob, ...prev]);
      setNotice(
        kind === 'photo'
          ? `Foto lembar kerja "${file.name}" ditambahkan ke antrean (nama siswa disamarkan otomatis).`
          : `Rekaman suara "${file.name}" ditambahkan ke antrean untuk diperiksa.`
      );
      return;
    }

    try {
      const init = await initUploadApi({
        filename: uploadFile.name,
        mimeType: uploadMime,
        sizeBytes: Math.max(1, uploadFile.size),
        category: kind === 'photo' ? 'image' : 'audio',
      });
      await uploadFileToPresignedUrl(init.putUrl, uploadFile, uploadMime, init.fileId);
      const headerSlice = new Uint8Array(await uploadFile.slice(0, 4096).arrayBuffer());
      const sampleBase64 = btoa(String.fromCharCode(...headerSlice));
      await completeUploadApi({ fileId: init.fileId, objectKey: init.objectKey, sampleBase64 });

      if (kind === 'photo') {
        const res = (await uploadOcrJobApi({
          artifactFileId: init.fileId,
          privacyMaskEnabled: true,
          headerVisuallyMasked: masked.visuallyMasked,
        } as Parameters<typeof uploadOcrJobApi>[0] & { headerVisuallyMasked?: boolean })) as {
          job: GradingJobItemDto;
          engineMode?: string;
        };
        setJobs((prev) => [res.job, ...prev]);
        if (res.engineMode === 'personal_ai') {
          setNotice(
            masked.visuallyMasked
              ? `Foto lembar kerja "${file.name}" sudah disamarkan bagian namanya dan dibaca memakai Layanan AI Pribadi Ibu.`
              : `Foto lembar kerja "${file.name}" dibaca memakai Layanan AI Pribadi Ibu. Silakan periksa hasilnya di bawah.`
          );
        } else if (res.engineMode) {
          setNotice(
            masked.visuallyMasked
              ? `Foto lembar kerja "${file.name}" sudah disamarkan bagian namanya dan siap diperiksa memakai pembaca otomatis bawaan.`
              : `Foto lembar kerja "${file.name}" siap diperiksa memakai pembaca otomatis bawaan.`
          );
        } else {
          setNotice(
            masked.visuallyMasked
              ? `Foto lembar kerja "${file.name}" sudah disamarkan bagian namanya dan siap diperiksa pada antrean di bawah.`
              : `Berkas "${file.name}" siap diperiksa pada antrean di bawah.`
          );
        }
      } else {
        const res = (await transcribeSttJobApi({
          artifactFileId: init.fileId,
          language: 'bilingual',
        })) as { job: GradingJobItemDto; engineMode?: string };
        setJobs((prev) => [res.job, ...prev]);
        if (res.engineMode === 'personal_ai') {
          setNotice(
            `Rekaman suara "${file.name}" berhasil diubah ke teks memakai Layanan AI Pribadi Ibu.`
          );
        } else if (res.engineMode) {
          setNotice(
            `Rekaman suara "${file.name}" siap diperiksa memakai transkripsi bawaan.`
          );
        } else {
          setNotice(`Berkas "${file.name}" siap diperiksa pada antrean di bawah.`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah berkas untuk koreksi.');
    }
  };

  const openEditGrade = (grade: GradeEntryDto) => {
    setErrorMsg(null);
    setEditingGrade(grade);
    setEditScore(grade.score);
    setEditStatus(grade.status === 'published' ? 'published' : 'confirmed');
    setEditReason('Penyesuaian nilai oleh Ibu Uus');
  };

  const executeEditGradeSave = async () => {
    if (!editingGrade) return;
    setErrorMsg(null);
    const cleanReason = editReason.trim() || 'Penyesuaian nilai oleh guru';

    if (offlineMode) {
      setGrades((p) =>
        p.map((g) => (g.id === editingGrade.id ? { ...g, score: editScore, status: editStatus } : g))
      );
      setNotice(`Nilai ${editingGrade.studentNameSnapshot} diperbarui menjadi ${editScore} (Mode Contoh).`);
      setEditingGrade(null);
      return;
    }

    try {
      const res = await confirmGradeApi(editingGrade.id, {
        score: editScore,
        status: editStatus,
        reason: cleanReason,
      });
      setGrades((p) => p.map((g) => (g.id === editingGrade.id ? res.grade : g)));
      setNotice(`Nilai ${editingGrade.studentNameSnapshot} diperbarui menjadi ${res.grade.score}.`);
      setEditingGrade(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui nilai.');
      throw err;
    }
  };

  const handleSubmitEditGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await executeEditGradeSave();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui nilai.');
    }
  };

  useEffect(() => {
    setExpandedYearIds((prev) => {
      if (prev.size > 0 || academicYears.length === 0) return prev;
      return new Set(academicYears.map((y) => y.id));
    });
  }, [academicYears]);

  const handleCreateManualGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const selectedStudent = students.find((s) => s.id === manualStudentId) ?? null;
    const chosenName = (selectedStudent?.fullName ?? manualStudentName).trim();
    const chosenClass = (
      manualClassName.trim() ||
      selectedStudent?.enrollments?.[0]?.className ||
      selectedClassName ||
      '8A'
    ).trim();

    if (!chosenName || !manualTitle.trim()) {
      setErrorMsg('Pilih atau tulis nama siswa serta nama tugas / penilaian.');
      return;
    }

    if (offlineMode) {
      const created: GradeEntryDto = {
        id: `prev-g-${Date.now()}`,
        gradeItemId: null,
        studentNameSnapshot: chosenName,
        classNameSnapshot: chosenClass,
        assessmentTitleSnapshot: manualTitle.trim(),
        score: manualScore,
        status: manualStatus,
        createdAt: new Date().toISOString(),
      };
      setGrades((p) => [created, ...p]);
      setManualTitle('');
      setShowAddGradePanel(false);
      setNotice(`Nilai manual (${created.score}) untuk ${created.studentNameSnapshot} dicatat (Mode Contoh).`);
      return;
    }

    try {
      const res = await createManualGradeApi({
        studentId: selectedStudent?.id ?? null,
        studentNameSnapshot: chosenName,
        classNameSnapshot: chosenClass,
        assessmentTitleSnapshot: manualTitle.trim(),
        score: manualScore,
        status: manualStatus,
        reason: manualReason.trim() || 'Input nilai manual guru',
      });
      setGrades((p) => [res.grade, ...p]);
      setManualTitle('');
      setShowAddGradePanel(false);
      setNotice(`Nilai manual (${res.grade.score}) untuk ${res.grade.studentNameSnapshot} berhasil disimpan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan nilai manual.');
    }
  };

  const handleDeleteGrade = async (g: GradeEntryDto) => {
    const confirmed = await openConfirmDialog({
      title: 'Hapus Entri Nilai Siswa?',
      message: `Entri nilai "${g.assessmentTitleSnapshot}" milik ${g.studentNameSnapshot} akan dihapus dari daftar nilai aktif.`,
      confirmLabel: 'Ya, Hapus Nilai',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!confirmed) return;
    setErrorMsg(null);
    if (offlineMode) {
      setGrades((p) => p.filter((item) => item.id !== g.id));
      setNotice(`Entri nilai ${g.studentNameSnapshot} dihapus (Mode Contoh).`);
      showToast({ tone: 'info', message: `Entri nilai ${g.studentNameSnapshot} dihapus (Mode Contoh).` });
      return;
    }
    try {
      await deleteGradeApi(g.id);
      setGrades((p) => p.filter((item) => item.id !== g.id));
      setNotice(`Entri nilai "${g.assessmentTitleSnapshot}" milik ${g.studentNameSnapshot} dihapus.`);
      showToast({ tone: 'success', message: `Entri nilai ${g.studentNameSnapshot} berhasil dihapus.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus entri nilai.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handleSuggestJobScore = async (job: GradingJobItemDto) => {
    setErrorMsg(null);
    setNotice(null);
    const extracted = (job.extractedText ?? '').trim();
    if (extracted.length < 3) {
      setErrorMsg('Teks jawaban siswa belum tersedia. Ketik atau perbaiki teks terlebih dahulu.');
      return;
    }

    const chosenId = jobSelectedStudentId[job.id] ?? students[0]?.id ?? '';
    const chosenStudent = students.find((s) => s.id === chosenId) ?? students[0];
    const targetName = chosenStudent?.fullName ?? 'Siswa Kelas 8A';

    if (offlineMode) {
      const previewScore = Math.min(95, Math.max(72, 70 + Math.floor(extracted.split(/\s+/).length * 1.4)));
      setJobAiSuggestions((prev) => ({
        ...prev,
        [job.id]: {
          totalScore: previewScore,
          maxScore: 100,
          confidenceScore: 0.86,
          rationale:
            job.jobType === 'ocr_photo'
              ? 'Saran rubrik berdasarkan kelengkapan struktur kalimat dan kosakata dari hasil pindai foto kertas.'
              : 'Saran rubrik berdasarkan kejelasan pengucapan dan susunan kalimat dari rekaman suara.',
          promptInjectionDetected: false,
        },
      }));
      setJobDraftScores((prev) => ({ ...prev, [job.id]: previewScore }));
      setNotice(`Saran nilai rubrik (${previewScore}) terisi otomatis untuk ${targetName}. Silakan periksa sebelum menyimpan.`);
      return;
    }

    setEvaluatingJobId(job.id);
    try {
      const res = await evaluateEssayAiApi({
        studentName: targetName,
        essayText: extracted,
        rubricCriteria: [
          {
            name:
              job.jobType === 'ocr_photo'
                ? 'Struktur & Kosakata Jawaban Tertulis'
                : 'Kejelasan & Struktur Berbicara',
            maxPoints: 100,
          },
        ],
      });
      const suggested = Math.max(0, Math.min(100, Math.round(res.evaluation.totalScore)));
      setJobAiSuggestions((prev) => ({
        ...prev,
        [job.id]: {
          totalScore: suggested,
          maxScore: res.evaluation.maxScore,
          confidenceScore: res.evaluation.confidenceScore,
          rationale: res.evaluation.rationale,
          promptInjectionDetected: res.promptInjectionDetected,
        },
      }));
      setJobDraftScores((prev) => ({ ...prev, [job.id]: suggested }));
      setNotice(`Saran skor rubrik (${suggested}) siap diperiksa untuk ${targetName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal meminta saran skor rubrik.');
    } finally {
      setEvaluatingJobId(null);
    }
  };

  const handleSendJobToEssayTab = (job: GradingJobItemDto) => {
    const chosenId = jobSelectedStudentId[job.id] ?? students[0]?.id ?? '';
    const chosenStudent = students.find((s) => s.id === chosenId) ?? students[0];
    setStudentName(chosenStudent?.fullName ?? 'Siswa Kelas 8A');
    setEssayText(job.extractedText ?? '');
    setActiveTab('essay');
    setNotice('Teks hasil foto/suara dipindahkan ke Bantu Koreksi Esai agar Ibu bisa menilai rubriknya secara rinci.');
  };

  const handleSaveJobScore = async (job: GradingJobItemDto) => {
    setErrorMsg(null);
    const score = jobDraftScores[job.id] ?? 85;
    const chosenId = jobSelectedStudentId[job.id] ?? students[0]?.id ?? '';
    const chosenStudent = students.find((s) => s.id === chosenId) ?? students[0];
    const studentNameSnapshot = chosenStudent?.fullName ?? 'Siswa Kelas 8A';
    const classNameSnapshot = chosenStudent?.enrollments[0]?.className ?? '8A';
    const assessmentTitleSnapshot =
      job.jobType === 'ocr_photo' ? 'Tugas Foto Lembar Kertas' : 'Penilaian Berbicara (Rekaman)';

    if (offlineMode) {
      setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status: 'finalized' } : j)));
      setGrades((prev) => [
        {
          id: `grade-from-${job.id}`,
          gradeItemId: null,
          studentNameSnapshot,
          classNameSnapshot,
          assessmentTitleSnapshot,
          score,
          status: 'confirmed',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setNotice(`Nilai (${score}) untuk ${studentNameSnapshot} dimasukkan ke Daftar Nilai.`);
      return;
    }

    try {
      const editedText = (job.extractedText ?? '').trim();
      if (editedText.length > 0) {
        await updateGradingJobTranscriptApi(job.id, editedText);
      }
      const res = await finalizeGradingJobApi(job.id, {
        score,
        studentNameSnapshot,
        classNameSnapshot,
        assessmentTitleSnapshot,
        reason: 'Disimpan dari antrean koreksi foto/suara',
      });
      setJobs((prev) => prev.map((j) => (j.id === job.id ? res.job : j)));
      setGrades((prev) => [res.grade, ...prev.filter((g) => g.id !== res.grade.id)]);
      setNotice(
        `Nilai (${res.grade.score}) untuk ${res.grade.studentNameSnapshot} tersimpan di Daftar Nilai (berkas otomatis dihapus dalam ${res.retentionDays} hari).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan nilai dari antrean koreksi.');
    }
  };

  const pendingJobsCount = jobs.filter((j) => j.status !== 'finalized').length;
  const cleanSearch = searchQuery.trim().toLowerCase();
  const allowedClassNamesForYear = selectedYearId
    ? new Set(classes.filter((c) => c.academicYearId === selectedYearId).map((c) => c.name))
    : null;
  const filteredGrades = grades.filter((g) => {
    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'pending'
          ? g.status === 'auto_draft' || g.status === 'ai_draft' || g.status === 'needs_review'
          : g.status === statusFilter;
    if (!matchesStatus) return false;
    if (allowedClassNamesForYear && !allowedClassNamesForYear.has(g.classNameSnapshot)) return false;
    if (selectedClassName && g.classNameSnapshot !== selectedClassName) return false;
    if (!cleanSearch) return true;
    const hay = `${g.studentNameSnapshot} ${g.classNameSnapshot} ${g.assessmentTitleSnapshot}`.toLowerCase();
    return hay.includes(cleanSearch);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0D3B66]">Daftar Nilai &amp; Rekap</h1>
          <p className="mt-1 text-sm text-[#4B586B]">
            Periksa dan sahkan nilai sebelum dibagikan ke Portal Siswa, pantau riwayat perubahan nilai, lalu unduh rekap untuk Excel.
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
              setActiveTab('grades');
              setShowAddGradePanel((p) => !p);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5F8F72] px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showAddGradePanel ? 'Tutup Form Nilai' : 'Catat Nilai Manual'}</span>
          </button>
          <a
            href="/api/v1/gradebook/export?format=csv"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh CSV
          </a>
          <a
            href="/api/v1/gradebook/export?format=xlsx"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-4 py-2 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh Excel
          </a>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void loadGradebook()} />}

      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-[#E2D9C8] pb-3 text-sm font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('grades')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 transition-colors ${activeTab === 'grades' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
            }`}
        >
          <span>Rekap Nilai ({grades.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('artifacts')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 transition-colors ${activeTab === 'artifacts' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
            }`}
        >
          <Camera className="h-4 w-4 shrink-0" />
          <span>Koreksi Foto &amp; Suara ({pendingJobsCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('essay')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 transition-colors ${activeTab === 'essay' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
            }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Bantu Koreksi Esai</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#5F8F72]/40 bg-[#EFF7F1] px-4 py-3 text-sm font-medium text-[#2F5B40]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-3 text-sm font-medium text-[#A61D2F]">
          {errorMsg}
        </div>
      )}

      <TabTransition activeKey={activeTab}>
      {activeTab === 'grades' && (
        <div className="space-y-4">
          {showAddGradePanel && (
            <form onSubmit={handleCreateManualGrade} className="space-y-3 rounded-2xl border border-[#5F8F72]/40 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] pb-2.5">
                <h2 className="font-display text-base font-bold text-[#0D3B66]">Catat Nilai Tugas / Praktik Harian</h2>
                <button
                  type="button"
                  onClick={() => setShowAddGradePanel(false)}
                  className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
                >
                  Batal
                </button>
              </div>
              <div className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-4 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Pilih Siswa</label>
                  <select
                    value={manualStudentId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setManualStudentId(nextId);
                      const st = students.find((s) => s.id === nextId);
                      if (st) {
                        setManualStudentName(st.fullName);
                        if (st.enrollments[0]?.className) setManualClassName(st.enrollments[0].className);
                      }
                    }}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2"
                  >
                    <option value="">Ketik nama sendiri / pilih siswa...</option>
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.fullName} ({st.studentCode})
                      </option>
                    ))}
                  </select>
                </div>
                {!manualStudentId && (
                  <div>
                    <label className="mb-1 block font-semibold text-[#0D3B66]">Nama Siswa</label>
                    <input
                      type="text"
                      required={!manualStudentId}
                      value={manualStudentName}
                      onChange={(e) => setManualStudentName(e.target.value)}
                      placeholder="Nama lengkap siswa"
                      className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Kelas</label>
                  <input
                    type="text"
                    value={manualClassName}
                    onChange={(e) => setManualClassName(e.target.value)}
                    placeholder="mis. 8A"
                    className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Nama Tugas / Kuis</label>
                  <input
                    type="text"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="mis. Praktik Membaca Nyaring"
                    className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div className="w-36">
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Nilai (0-100)</label>
                  <ScrubField
                    value={manualScore}
                    onChange={setManualScore}
                    min={0}
                    max={1000}
                    step={1}
                    unit="poin"
                    required
                    ariaLabel="Nilai manual siswa"
                  />
                </div>
                <div className="min-w-0">
                  <div className="mb-1 text-[11px] font-semibold text-[#0D3B66]">Preset Rubrik Cepat</div>
                  <PeekRating
                    value={scoreToRubricLevel(manualScore)}
                    onChange={(lvl) => setManualScore(RUBRIC_QUICK_SCORES[lvl - 1] ?? 80)}
                  />
                </div>
                <div className="w-48">
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Tampilan Nilai</label>
                  <select
                    value={manualStatus}
                    onChange={(e) => setManualStatus(e.target.value as 'confirmed' | 'published')}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2"
                  >
                    <option value="confirmed">Simpan untuk Ibu Uus</option>
                    <option value="published">Langsung Tampil di Siswa</option>
                  </select>
                </div>
                <div className="min-w-0 flex-1 basis-[200px]">
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Catatan Singkat</label>
                  <input
                    type="text"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2"
                  />
                </div>
                <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-5 py-2.5 font-semibold text-white hover:bg-[#092B4C]">
                  Simpan Nilai
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-5 @4xl:grid-cols-[260px_minmax(0,1fr)]">
            <aside className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#6E7A8A]">Penjelajah Kelas</div>
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYearId('');
                    setSelectedClassName('');
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left font-semibold transition-colors ${!selectedYearId && !selectedClassName ? 'bg-[#0D3B66] text-white' : 'text-[#1A2433] hover:bg-[#F2EDE4]'
                    }`}
                >
                  <span className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 shrink-0" />
                    <span>Semua Nilai</span>
                  </span>
                  <span className="font-mono-code text-[11px] opacity-80">{grades.length}</span>
                </button>

                {academicYears.map((yr) => {
                  const yrClasses = classes.filter((c) => c.academicYearId === yr.id);
                  const yrClassNames = new Set(yrClasses.map((c) => c.name));
                  const isExpanded = expandedYearIds.has(yr.id);
                  const isYearSelected = selectedYearId === yr.id && !selectedClassName;
                  const yrCount = grades.filter((g) => yrClassNames.has(g.classNameSnapshot)).length;
                  return (
                    <div key={yr.id} className="space-y-1">
                      <div
                        className={`flex items-center justify-between gap-1 rounded-xl px-2 py-1.5 transition-colors ${isYearSelected ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66] hover:bg-[#F2EDE4]'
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
                              setSelectedYearId(yr.id);
                              setSelectedClassName('');
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left font-semibold"
                          >
                            <Folder className={`h-3.5 w-3.5 shrink-0 ${isYearSelected ? 'text-[#F6E8D2]' : 'text-[#C79A3A]'}`} />
                            <span className="truncate">
                              {yr.label} (Sem {yr.semester})
                            </span>
                          </button>
                        </div>
                        <span className="font-mono-code shrink-0 text-[11px] opacity-80">{yrCount}</span>
                      </div>

                      {isExpanded && (
                        <div className="space-y-1 pl-5">
                          {yrClasses.map((cls) => {
                            const isClsSelected = selectedClassName === cls.name;
                            const clsCount = grades.filter((g) => g.classNameSnapshot === cls.name).length;
                            return (
                              <button
                                key={cls.id}
                                type="button"
                                onClick={() => {
                                  setSelectedYearId(cls.academicYearId);
                                  setSelectedClassName(cls.name);
                                }}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${isClsSelected
                                    ? 'bg-[#0D3B66] font-semibold text-white'
                                    : 'text-[#1A2433] hover:bg-[#FAF8F5]'
                                  }`}
                              >
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <Users className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />
                                  <span className="truncate">Kelas {cls.name}</span>
                                </span>
                                <span className="font-mono-code shrink-0 text-[11px] opacity-80">{clsCount}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </aside>

            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-4">
                <div className="relative min-w-0 flex-1 basis-[220px]">
                  <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#6E7A8A]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama siswa, kelas, atau tugas..."
                    className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-2 pr-3.5 pl-10 text-sm text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
                  />
                </div>

                {academicYears.length > 0 && (
                  <select
                    aria-label="Saring nilai berdasarkan tahun ajaran"
                    value={selectedYearId}
                    onChange={(e) => {
                      setSelectedYearId(e.target.value);
                      setSelectedClassName('');
                    }}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs font-semibold text-[#0D3B66] sm:w-44"
                  >
                    <option value="">Semua Tahun Ajaran</option>
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.label} (Sem {y.semester})
                      </option>
                    ))}
                  </select>
                )}

                {classes.length > 0 && (
                  <select
                    aria-label="Saring nilai berdasarkan kelas"
                    value={selectedClassName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setSelectedClassName(nextName);
                      const found = classes.find((c) => c.name === nextName);
                      if (found) setSelectedYearId(found.academicYearId);
                    }}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs font-semibold text-[#0D3B66] sm:w-40"
                  >
                    <option value="">Semua Kelas</option>
                    {classes
                      .filter((c) => !selectedYearId || c.academicYearId === selectedYearId)
                      .map((c) => {
                        const yr = academicYears.find((y) => y.id === c.academicYearId);
                        return (
                          <option key={c.id} value={c.name}>
                            Kelas {c.name}{yr ? ` (${yr.label})` : ''}
                          </option>
                        );
                      })}
                  </select>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'pending', label: 'Perlu Diperiksa' },
                      { id: 'confirmed', label: 'Sudah Diperiksa' },
                      { id: 'published', label: 'Tampil di Siswa' },
                    ] as const
                  ).map((flt) => (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => setStatusFilter(flt.id)}
                      className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${statusFilter === flt.id
                          ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                          : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B] hover:border-[#C4B7A0]'
                        }`}
                    >
                      {flt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0 max-w-full overflow-x-auto rounded-2xl border border-[#E2D9C8] bg-white p-5">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2D9C8] text-xs font-bold uppercase tracking-wider text-[#6E7A8A]">
                      <th className="py-2.5 pr-4">Nama Siswa</th>
                      <th className="py-2.5 pr-4">Kelas</th>
                      <th className="py-2.5 pr-4">Tugas / Kuis</th>
                      <th className="py-2.5 pr-4">Nilai</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGrades.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-sm text-[#6E7A8A]">
                          Belum ada nilai yang cocok dengan pencarian ini.
                        </td>
                      </tr>
                    ) : (
                      filteredGrades.map((g) => {
                        const badgeClass =
                          g.status === 'published'
                            ? 'bg-[#EAF4EE] text-[#2B593F]'
                            : g.status === 'confirmed'
                              ? 'bg-[#EBF3FA] text-[#0D3B66]'
                              : 'bg-[#FEF6E2] text-[#7A5A12]';
                        return (
                          <tr key={g.id} className="border-b border-[#F2EDE4] last:border-b-0">
                            <td className="py-3 pr-4 font-semibold text-[#0D3B66]">{g.studentNameSnapshot}</td>
                            <td className="whitespace-nowrap py-3 pr-4 text-[#4B586B]">{g.classNameSnapshot}</td>
                            <td className="py-3 pr-4 text-[#1A2433]">{g.assessmentTitleSnapshot}</td>
                            <td className="font-mono-code whitespace-nowrap py-3 pr-4 text-base font-bold text-[#0D3B66]">
                              {g.score}
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${badgeClass}`}
                              >
                                {getGradeStatusLabel(g.status)}
                              </span>
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {g.status !== 'confirmed' && g.status !== 'published' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleConfirm(g, 'confirmed')}
                                    className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                                  >
                                    <CheckCircle2 className="mr-1 h-3.5 w-3.5 shrink-0" />
                                    <span>Sahkan</span>
                                  </button>
                                ) : g.status === 'confirmed' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleConfirm(g, 'published')}
                                    className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-[#5F8F72] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                                  >
                                    Bagikan ke Siswa
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center whitespace-nowrap rounded-lg bg-[#EAF4EE] px-2.5 py-1 text-xs font-semibold text-[#2B593F]">
                                    Sudah Tampil
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditGrade(g)}
                                  className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                                >
                                  <Pencil className="mr-1 h-3.5 w-3.5 shrink-0" />
                                  <span>Ubah</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleViewHistory(g)}
                                  className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B586B] hover:bg-[#FAF8F5]"
                                >
                                  <History className="mr-1 h-3.5 w-3.5 shrink-0" />
                                  <span>Riwayat</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteGrade(g)}
                                  aria-label={`Hapus nilai ${g.studentNameSnapshot}`}
                                  className="cursor-pointer rounded-lg border border-[#E2D9C8] p-1.5 text-[#A61D2F] hover:bg-[#FDECEE]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {historyGradeTitle && (
            <div className="rounded-2xl border border-[#E2D9C8] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#0D3B66]">
                  Riwayat Perubahan Nilai: {historyGradeTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setHistoryGradeTitle(null)}
                  className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
                >
                  Tutup
                </button>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                {history.length === 0 ? (
                  <p className="text-[#6E7A8A]">Belum ada catatan perubahan untuk nilai ini.</p>
                ) : (
                  history.map((h) => (
                    <div key={h.id} className="rounded-xl bg-[#FAF8F5] px-3.5 py-2.5">
                      Nilai {h.oldScore ?? '-'} -&gt; <strong>{h.newScore}</strong> (
                      {h.oldStatus ? getGradeStatusLabel(h.oldStatus) : '-'} -&gt; {getGradeStatusLabel(h.newStatus)}) | {h.reason}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'essay' && (
        <form onSubmit={handleEvaluateClassA} className="min-w-0 space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-6">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#5F8F72]" />
              <h2 className="font-display text-base font-bold text-[#0D3B66]">Bantu Koreksi Esai (Teks Langsung &amp; Rubrik)</h2>
            </div>
            <p className="mt-1 text-xs text-[#4B586B]">
              Tempel jawaban teks langsung (misalnya dari WhatsApp, dokumen ketikan, atau hasil salinan kuis). Untuk tugas berbentuk foto kertas atau rekaman suara, gunakan tab <strong>Koreksi Foto &amp; Suara</strong> yang memakai mesin rubrik yang sama. Nama siswa selalu disamarkan otomatis.
            </p>
          </div>
          <input
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
            placeholder="Nama siswa"
            className="w-full min-w-0 max-w-xs rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
          />
          <textarea
            rows={3}
            value={essayText}
            onChange={(e) => setEssayText(e.target.value)}
            className="w-full min-w-0 rounded-xl border border-[#C4B7A0] p-3 text-xs"
          />
          <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white">
            Minta Saran Nilai Esai
          </button>

          {aiResult && (
            <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5 text-xs">
              <div>
                Saran Nilai: <strong>{aiResult.totalScore}</strong> / {aiResult.maxScore} | Keyakinan:{' '}
                {Math.round(aiResult.confidenceScore * 100)}% |{' '}
                {aiResult.promptInjectionDetected ? 'Perlu diperiksa langsung oleh Ibu' : 'Siap ditinjau'}
              </div>
              <div className="mt-1 text-[#4B586B]">{aiResult.rationale}</div>
            </div>
          )}
        </form>
      )}

      {activeTab === 'artifacts' && (
        <div className="min-w-0 space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#0D3B66]">
                Koreksi Foto Lembar Kertas &amp; Rekaman Suara
              </h2>
              <p className="mt-0.5 text-xs text-[#4B586B]">
                Langkah 1: Foto atau rekaman suara diubah menjadi teks dan nama di kertas disamarkan otomatis. Langkah 2: Klik <strong>Minta Saran Skor Rubrik</strong> (terhubung ke mesin Bantu Koreksi Esai) lalu simpan ke Daftar Nilai. Foto dan audio terhapus otomatis setelah 180 hari.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[#EFF7F1] px-3 py-1 text-[11px] font-semibold text-[#2F5B40]">
              Hapus Otomatis: 180 Hari
            </span>
          </div>

          <input
            ref={photoInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadArtifact(f, 'photo');
              e.target.value = '';
            }}
          />
          <input
            ref={voiceInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.ogg,.webm"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadArtifact(f, 'voice');
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3.5 py-2 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
            >
              <Camera className="h-4 w-4 shrink-0" />
              <span>Unggah Foto Lembar Kertas</span>
            </button>
            <button
              type="button"
              onClick={() => voiceInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#5F8F72] bg-[#EAF4EE] px-3.5 py-2 text-xs font-semibold text-[#2B593F] hover:bg-[#dceee3]"
            >
              <Mic className="h-4 w-4 shrink-0" />
              <span>Unggah Rekaman Suara</span>
            </button>
          </div>

          <div className="grid gap-3 @2xl:grid-cols-2">
            {jobs.map((job) => (
              <div key={job.id} className="min-w-0 space-y-2.5 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                      {job.jobType === 'ocr_photo' ? 'Foto Kertas' : 'Rekaman Suara'}
                    </span>
                    {job.piiMasked && (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#2B593F]">
                        Nama Disamarkan
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F6E8D2] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5A12]">
                    {getJobStatusLabel(job.status)}
                  </span>
                </div>

                <textarea
                  rows={3}
                  value={job.extractedText ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setJobs((prev) => prev.map((x) => (x.id === job.id ? { ...x, extractedText: val } : x)));
                  }}
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-white p-2.5 text-xs text-[#1A2433]"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={evaluatingJobId === job.id}
                    onClick={() => void handleSuggestJobScore(job)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#5F8F72]/50 bg-[#EAF4EE] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B593F] hover:bg-[#dceee3] disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>{evaluatingJobId === job.id ? 'Menilai Rubrik...' : 'Minta Saran Skor Rubrik'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendJobToEssayTab(job)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    <span>Buka di Bantu Koreksi Esai</span>
                  </button>
                </div>

                {jobAiSuggestions[job.id] && (
                  <div className="rounded-xl border border-[#5F8F72]/30 bg-white p-3 text-[11px] text-[#1A2433]">
                    <div className="font-semibold text-[#2B593F]">
                      Saran Skor Rubrik: {jobAiSuggestions[job.id].totalScore} / {jobAiSuggestions[job.id].maxScore} | Keyakinan:{' '}
                      {Math.round(jobAiSuggestions[job.id].confidenceScore * 100)}%
                      {jobAiSuggestions[job.id].promptInjectionDetected ? ' | Perlu diperiksa langsung oleh Ibu' : ''}
                    </div>
                    <div className="mt-1 text-[#4B586B]">{jobAiSuggestions[job.id].rationale}</div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {students.length > 0 && (
                      <select
                        aria-label="Pilih siswa pemilik tugas"
                        value={jobSelectedStudentId[job.id] ?? students[0]?.id ?? ''}
                        onChange={(e) =>
                          setJobSelectedStudentId((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        className="max-w-[190px] min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-[11px] font-medium text-[#0D3B66]"
                      >
                        {students.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.fullName} (Kelas {st.enrollments[0]?.className ?? 'Aktif'})
                          </option>
                        ))}
                      </select>
                    )}
                    <label htmlFor={`score-${job.id}`} className="font-semibold text-[#0D3B66]">
                      Nilai:
                    </label>
                    <ScrubField
                      id={`score-${job.id}`}
                      min={0}
                      max={100}
                      step={1}
                      value={jobDraftScores[job.id] ?? 85}
                      onChange={(nextScore) =>
                        setJobDraftScores((prev) => ({
                          ...prev,
                          [job.id]: Math.max(0, Math.min(100, nextScore)),
                        }))
                      }
                      ariaLabel="Skor tugas siswa"
                      className="w-24"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={job.status === 'finalized'}
                    onClick={() => void handleSaveJobScore(job)}
                    className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-lg bg-[#0D3B66] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-55"
                  >
                    {job.status === 'finalized' ? 'Tersimpan di Nilai' : 'Simpan ke Daftar Nilai'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      </TabTransition>

      {editingGrade && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ubah Nilai ${editingGrade.studentNameSnapshot}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingGrade(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Ubah Nilai Siswa</h2>
                <p className="text-xs text-[#4B586B]">
                  {editingGrade.studentNameSnapshot} | {editingGrade.assessmentTitleSnapshot}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingGrade(null)}
                aria-label="Tutup ubah nilai"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEditGrade} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#0D3B66]" htmlFor="edit-grade-score">
                  Nilai Baru (0 - 100)
                </label>
                <div className="mt-1 space-y-2">
                  <ScrubField
                    id="edit-grade-score"
                    min={0}
                    max={1000}
                    step={0.5}
                    scrubStep={1}
                    unit="poin"
                    required
                    value={editScore}
                    onChange={setEditScore}
                    ariaLabel="Nilai baru siswa"
                  />
                  <PeekRating
                    value={scoreToRubricLevel(editScore)}
                    onChange={(lvl) => setEditScore(RUBRIC_QUICK_SCORES[lvl - 1] ?? 80)}
                    caption="Rubrik:"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#0D3B66]" htmlFor="edit-grade-status">
                  Status Penampilan
                </label>
                <select
                  id="edit-grade-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'confirmed' | 'published')}
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2"
                >
                  <option value="confirmed">Sudah Diperiksa (Disimpan guru)</option>
                  <option value="published">Tampil di Siswa (Dibagikan ke Portal Siswa)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#0D3B66]" htmlFor="edit-grade-reason">
                  Alasan Perubahan (Tercatat di Riwayat)
                </label>
                <input
                  id="edit-grade-reason"
                  type="text"
                  required
                  minLength={2}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>

              {editStatus === 'published' ? (
                <div className="space-y-2 pt-2">
                  <SlideCommit
                    label="Geser untuk Bagikan ke Siswa"
                    committingLabel="Membagikan nilai..."
                    doneLabel="Tampil di Portal Siswa"
                    tone="sage"
                    onCommit={executeEditGradeSave}
                  />
                  <button
                    type="button"
                    onClick={() => setEditingGrade(null)}
                    className="w-full cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 font-semibold text-[#4B586B]"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingGrade(null)}
                    className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 font-semibold text-[#4B586B]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white"
                  >
                    Simpan Perubahan Nilai
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
