import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type LazyExoticComponent,
} from 'react';
import { TabTransition } from './components/MotionMicro';
import { WarmTooltip } from './components/WorkspaceMicro';
import { HumanCheckWidget } from './components/HumanCheckWidget';
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
function lazyWithRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await loader();
    } catch (err) {
      const msg = String((err as Error)?.message || '');
      const isChunkErr =
        /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|MIME type|error loading dynamically imported module/i.test(
          msg
        );
      if (isChunkErr && typeof window !== 'undefined') {
        try {
          const reloadKey = 'uussrir_chunk_reload_at';
          const lastAt = Number(window.sessionStorage.getItem(reloadKey) || '0');
          if (!Number.isFinite(lastAt) || Date.now() - lastAt > 15000) {
            window.sessionStorage.setItem(reloadKey, String(Date.now()));
            window.location.reload();
          }
        } catch (storageErr) {
          void storageErr;
        }
      }
      throw err;
    }
  });
}

const AccountSettingsView = lazyWithRetry(() =>
  import('./components/AccountSettingsView').then((m) => ({ default: m.AccountSettingsView }))
);
const AiCopilotDock = lazyWithRetry(() =>
  import('./components/AiCopilotDock').then((m) => ({ default: m.AiCopilotDock }))
);
const AssessmentLiveView = lazyWithRetry(() =>
  import('./components/AssessmentLiveView').then((m) => ({ default: m.AssessmentLiveView }))
);
const ExamRunnerView = lazyWithRetry(() =>
  import('./components/ExamRunnerView').then((m) => ({ default: m.ExamRunnerView }))
);
const FormsBuilderView = lazyWithRetry(() =>
  import('./components/FormsBuilderView').then((m) => ({ default: m.FormsBuilderView }))
);
const GradebookView = lazyWithRetry(() =>
  import('./components/GradebookView').then((m) => ({ default: m.GradebookView }))
);
const MaterialsVault = lazyWithRetry(() =>
  import('./components/MaterialsVault').then((m) => ({ default: m.MaterialsVault }))
);
const PublicFormRunner = lazyWithRetry(() =>
  import('./components/PublicFormRunner').then((m) => ({ default: m.PublicFormRunner }))
);
const RpmBuilderView = lazyWithRetry(() =>
  import('./components/RpmBuilderView').then((m) => ({ default: m.RpmBuilderView }))
);
const SmartTrashView = lazyWithRetry(() =>
  import('./components/SmartTrashView').then((m) => ({ default: m.SmartTrashView }))
);
const StudentActivateView = lazyWithRetry(() =>
  import('./components/StudentActivateView').then((m) => ({ default: m.StudentActivateView }))
);
const StudentMaterialsView = lazyWithRetry(() =>
  import('./components/StudentMaterialsView').then((m) => ({ default: m.StudentMaterialsView }))
);
const StudentsClassesView = lazyWithRetry(() =>
  import('./components/StudentsClassesView').then((m) => ({ default: m.StudentsClassesView }))
);
const TeacherDashboardView = lazyWithRetry(() =>
  import('./components/TeacherDashboardView').then((m) => ({ default: m.TeacherDashboardView }))
);
const WordWorkspaceView = lazyWithRetry(() =>
  import('./components/WordWorkspaceView').then((m) => ({ default: m.WordWorkspaceView }))
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6 text-xs font-medium text-[#4B586B]"
    >
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet="/assets/uussrir-logo-blender.svg" />
        <img
          src="/assets/uussrir-loading.gif"
          alt="Memuat halaman"
          width={88}
          height={88}
          decoding="async"
          className="h-[88px] w-[88px] object-contain"
        />
      </picture>
      <span>Memuat halaman...</span>
    </div>
  );
}
import { wipeOfflineDraftsOnLogout } from './lib/offline-drafts';
import { clearNativeSecureSession } from './lib/secure-storage';
import {
  ApiProblemError,
  changePasswordApi,
  getAuthMeApi,
  getStudentOverviewApi,
  joinLiveSessionApi,
  listStudentAssessmentsApi,
  listStudentPublishedGradesApi,
  logoutApi,
  logoutOtherSessionsApi,
  startStudentAttemptApi,
  type AnnouncementItem,
  type GradeEntryDto,
  type StudentAssessmentItem,
  type StudentQuestionDto,
} from './lib/api';

type RoutePath =
  | '/login'
  | '/join'
  | '/s/:token'
  | '/exam/:attemptId'
  | '/teacher/dashboard'
  | '/teacher/materials'
  | '/teacher/forms'
  | '/teacher/assessments'
  | '/teacher/rpm'
  | '/teacher/word'
  | '/teacher/students'
  | '/teacher/grades'
  | '/teacher/trash'
  | '/teacher/settings'
  | '/student/activate/:token'
  | '/student/dashboard'
  | '/student/materials';

function normalizeRoute(pathname: string): RoutePath {
  if (pathname.startsWith('/join')) return '/join';
  if (pathname.startsWith('/s/')) return '/s/:token';
  if (pathname.startsWith('/exam/')) return '/exam/:attemptId';
  if (pathname.startsWith('/teacher/materials')) return '/teacher/materials';
  if (pathname.startsWith('/teacher/forms')) return '/teacher/forms';
  if (pathname.startsWith('/teacher/assessments')) return '/teacher/assessments';
  if (pathname.startsWith('/teacher/rpm')) return '/teacher/rpm';
  if (pathname.startsWith('/teacher/word')) return '/teacher/word';
  if (pathname.startsWith('/teacher/students')) return '/teacher/students';
  if (pathname.startsWith('/teacher/grades')) return '/teacher/grades';
  if (pathname.startsWith('/teacher/trash')) return '/teacher/trash';
  if (pathname.startsWith('/teacher/settings')) return '/teacher/settings';
  if (pathname.startsWith('/teacher/ai') || pathname.startsWith('/teacher')) return '/teacher/dashboard';
  if (pathname.startsWith('/student/activate/')) return '/student/activate/:token';
  if (pathname.startsWith('/student/materials')) return '/student/materials';
  if (pathname.startsWith('/student')) return '/student/dashboard';
  return '/login';
}

function getPortfolioUrl(): string {
  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${protocol}//${hostname}:4321/`;
    }
    if (hostname === 'stg-app.uussrir.my.id') {
      return 'https://stg.uussrir.my.id/';
    }
  }
  return 'https://uussrir.my.id/';
}

interface NavItem {
  id: string;
  label: string;
  group: 'Utama' | 'Mengajar' | 'Kelas & Nilai' | 'Tools' | 'Lainnya';
  route: RoutePath | null;
  icon: typeof LayoutDashboard;
}

const TEACHER_NAV: NavItem[] = [
  { id: 'home', label: 'Beranda', group: 'Utama', route: '/teacher/dashboard', icon: LayoutDashboard },
  { id: 'materials', label: 'Bahan Ajar', group: 'Mengajar', route: '/teacher/materials', icon: FolderOpen },
  { id: 'rpm', label: 'Rencana Ajar (RPM)', group: 'Mengajar', route: '/teacher/rpm', icon: BookOpen },
  { id: 'assessments', label: 'Kuis & Ujian Live', group: 'Mengajar', route: '/teacher/assessments', icon: ClipboardCheck },
  { id: 'students', label: 'Siswa & Kelas', group: 'Kelas & Nilai', route: '/teacher/students', icon: Users },
  { id: 'forms', label: 'Formulir Siswa', group: 'Kelas & Nilai', route: '/teacher/forms', icon: ClipboardList },
  { id: 'grades', label: 'Daftar Nilai', group: 'Kelas & Nilai', route: '/teacher/grades', icon: GraduationCap },
  { id: 'word', label: 'Dokumen Word', group: 'Tools', route: '/teacher/word', icon: FileText },
  { id: 'trash', label: 'Tempat Sampah', group: 'Lainnya', route: '/teacher/trash', icon: Trash2 },
  { id: 'settings', label: 'Pengaturan Akun', group: 'Lainnya', route: '/teacher/settings', icon: Settings },
];

const NAV_GROUPS: Array<NavItem['group']> = ['Utama', 'Mengajar', 'Kelas & Nilai', 'Tools', 'Lainnya'];

const MOBILE_BOTTOM_ROUTES = new Set<RoutePath>([
  '/teacher/dashboard',
  '/teacher/materials',
  '/teacher/rpm',
  '/teacher/grades',
]);

const PAGE_TITLE: Record<string, string> = {
  '/teacher/dashboard': 'Beranda',
  '/teacher/materials': 'Bahan Ajar',
  '/teacher/rpm': 'Rencana Pembelajaran (RPM)',
  '/teacher/word': 'Dokumen Word',
  '/teacher/assessments': 'Kuis & Ujian Live',
  '/teacher/students': 'Siswa & Kelas',
  '/teacher/forms': 'Formulir Siswa',
  '/teacher/grades': 'Daftar Nilai',
  '/teacher/trash': 'Tempat Sampah',
  '/teacher/settings': 'Pengaturan Akun & Keamanan',
};

const QUICK_MENU_ITEMS: Array<{ title: string; hint: string; route: RoutePath; rpmTab?: 'calendar' }> = [
  { title: 'Beranda', hint: 'Ringkasan aktivitas & jalan pintas', route: '/teacher/dashboard' },
  { title: 'Bahan Ajar', hint: 'Simpan PDF, Word, dan materi kelas', route: '/teacher/materials' },
  { title: 'Rencana Ajar (RPM)', hint: 'Susun RPM & cetak PDF ber-kop', route: '/teacher/rpm' },
  {
    title: 'Kalender Akademik (Google Calendar)',
    hint: 'Jadwal mengajar 1 tahun, hari libur & ekspor .ics',
    route: '/teacher/rpm',
    rpmTab: 'calendar',
  },
  {
    title: 'Dokumen Word',
    hint: 'Tulis surat, handout, soal, notulen, RPM & impor/ekspor .docx',
    route: '/teacher/word',
  },
  { title: 'Kuis & Ujian Live', hint: 'Mulai kuis PIN & layar proyektor', route: '/teacher/assessments' },
  { title: 'Siswa & Kelas', hint: 'Daftar siswa, kelas & izin wali', route: '/teacher/students' },
  { title: 'Formulir Siswa', hint: 'Buat pendaftaran online & survei', route: '/teacher/forms' },
  { title: 'Daftar Nilai', hint: 'Periksa nilai & unduh ke Excel', route: '/teacher/grades' },
  { title: 'Tempat Sampah', hint: 'Pulihkan file yang baru dihapus', route: '/teacher/trash' },
  { title: 'Pengaturan Akun & Ubah Sandi', hint: 'Ganti kata sandi, keamanan 2 langkah & draf offline', route: '/teacher/settings' },
  { title: 'Halaman Gabung Kuis Siswa', hint: 'Tampilan layar masuk 6 angka PIN', route: '/join' },
];

interface StudentIdentity {
  fullName: string;
  studentCode: string;
  isPreview: boolean;
}

function translateEnrollmentStatus(status: string): string {
  switch (status) {
    case 'active':
      return 'Aktif';
    case 'promoted':
      return 'Naik Kelas';
    case 'graduated':
      return 'Lulus';
    case 'transferred':
      return 'Pindah';
    default:
      return status;
  }
}

function StudentDashboardOverview({
  identity,
  onIdentityLoaded,
  onGoLogin,
  onStartExam,
}: {
  identity: StudentIdentity | null;
  onIdentityLoaded: (next: StudentIdentity) => void;
  onGoLogin: () => void;
  onStartExam: (exam: {
    attemptId: string;
    title: string;
    mode: 'practice' | 'standard' | 'strict';
    questions: StudentQuestionDto[];
    remainingSeconds: number;
  }) => void;
}) {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [publishedGrades, setPublishedGrades] = useState<GradeEntryDto[]>([]);
  const [enrollments, setEnrollments] = useState<Array<{ id: string; className?: string; academicYearLabel?: string; status: string }>>([]);
  const [studentAssessments, setStudentAssessments] = useState<StudentAssessmentItem[]>([]);
  const [startingAssessmentId, setStartingAssessmentId] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quizErr, setQuizErr] = useState<string | null>(null);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [showStudentPwd, setShowStudentPwd] = useState(false);
  const [stuCurrentPwd, setStuCurrentPwd] = useState('');
  const [stuNewPwd, setStuNewPwd] = useState('');
  const [stuPwdMsg, setStuPwdMsg] = useState<string | null>(null);
  const [stuPwdErr, setStuPwdErr] = useState<string | null>(null);
  const [stuRevokingOther, setStuRevokingOther] = useState(false);

  const handleStudentLogoutOthers = async () => {
    setStuPwdMsg(null);
    setStuPwdErr(null);
    setStuRevokingOther(true);
    try {
      await logoutOtherSessionsApi();
      setStuPwdMsg('Semua perangkat lain berhasil dikeluarkan demi keamanan akun.');
    } catch (err) {
      setStuPwdErr(err instanceof Error ? err.message : 'Gagal mengeluarkan perangkat lain.');
    } finally {
      setStuRevokingOther(false);
    }
  };

  const handleStudentPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setStuPwdMsg(null);
    setStuPwdErr(null);
    if (stuNewPwd.length < 8) {
      setStuPwdErr('Kata sandi baru minimal 8 karakter.');
      return;
    }
    try {
      await changePasswordApi({ currentPassword: stuCurrentPwd, newPassword: stuNewPwd });
      setStuCurrentPwd('');
      setStuNewPwd('');
      setStuPwdMsg('Kata sandi akun siswa berhasil diperbarui.');
    } catch (err) {
      setStuPwdErr(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    }
  };

  const loadStudentDashboard = useCallback(async () => {
    setRetrying(true);
    setLoadError(null);
    try {
      const [overviewRes, gradesRes, assessmentsRes] = await Promise.allSettled([
        getStudentOverviewApi(),
        listStudentPublishedGradesApi(),
        listStudentAssessmentsApi(),
      ]);

      if (overviewRes.status === 'fulfilled') {
        const res = overviewRes.value;
        setAnnouncements(res.announcements);
        setEnrollments(res.enrollments);
        onIdentityLoaded({
          fullName: res.student?.fullName || res.user?.displayName || 'Siswa',
          studentCode: res.student?.studentCode || res.user?.username || '-',
          isPreview: false,
        });
      } else {
        setLoadError('Sesi Portal Siswa belum terhubung ke server.');
      }

      if (gradesRes.status === 'fulfilled') {
        setPublishedGrades(gradesRes.value);
      } else {
        setPublishedGrades([]);
      }

      if (assessmentsRes.status === 'fulfilled') {
        setStudentAssessments(assessmentsRes.value);
      } else {
        setStudentAssessments([]);
      }
    } finally {
      setRetrying(false);
    }
  }, [onIdentityLoaded]);

  useEffect(() => {
    void loadStudentDashboard();
  }, [loadStudentDashboard]);

  const handleStartClassQuiz = async (ass: StudentAssessmentItem) => {
    setQuizErr(null);
    setStartingAssessmentId(ass.id);
    try {
      const started = await startStudentAttemptApi(ass.id);
      onStartExam({
        attemptId: started.attempt.id,
        title: started.title,
        mode: started.mode,
        questions: started.questions,
        remainingSeconds: Math.max(
          120,
          Math.floor((new Date(started.attempt.effectiveDeadline).getTime() - Date.now()) / 1000)
        ),
      });
    } catch (err) {
      setQuizErr(err instanceof Error ? err.message : 'Gagal membuka latihan atau kuis.');
    } finally {
      setStartingAssessmentId(null);
    }
  };

  const displayName = identity?.fullName ?? 'Siswa';

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#0D3B66]">
            {`Selamat belajar, ${displayName}`}
          </h2>
        </div>
        <p className="mt-1 text-sm text-[#4B586B]">
          Akun belajar ini dijaga privasinya dengan izin orang tua/wali dan hanya menampilkan materi kelas Anda.
        </p>
        {loadError && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5A3] bg-[#FEF9EA] px-3.5 py-2.5 text-xs text-[#7A5A12]">
            <span>{loadError}</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onGoLogin}
                className="inline-flex min-h-[36px] cursor-pointer items-center whitespace-nowrap rounded-lg bg-[#0D3B66] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0A2E50]"
              >
                Masuk ke Portal Siswa
              </button>
              <button
                type="button"
                onClick={() => void loadStudentDashboard()}
                disabled={retrying}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[#C4B7A0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5] disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{retrying ? 'Menyambungkan...' : 'Coba Sambung Ulang'}</span>
              </button>
            </div>
          </div>
        )}
        {enrollments.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {enrollments.map((e) => (
              <span
                key={e.id}
                className="inline-flex items-center whitespace-nowrap rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1 text-xs font-semibold text-[#0D3B66]"
              >
                Kelas {e.className ?? e.id} ({e.academicYearLabel ?? 'Tahun Ini'} | {translateEnrollmentStatus(e.status)})
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0D3B66]">
              <ClipboardCheck className="h-4 w-4 text-[#D65A71]" />
              <span>Latihan &amp; Kuis Kelas Tersedia</span>
            </h3>
            <p className="mt-1 text-xs text-[#4B586B]">
              Latihan interaktif dapat langsung dikerjakan tanpa PIN ruang sesuai kelas Anda.
            </p>
          </div>
        </div>
        {quizErr && (
          <div className="mt-3 rounded-xl border border-[#A61D2F]/30 bg-[#FDECEE] px-3 py-2 text-xs font-medium text-[#A61D2F]">
            {quizErr}
          </div>
        )}
        <div className="mt-3 space-y-2.5">
          {studentAssessments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E2D9C8] bg-[#FAF8F5] px-4 py-4 text-xs text-[#4B586B]">
              Belum ada latihan atau kuis mandiri yang dibagikan untuk kelas Anda saat ini.
            </p>
          ) : (
            studentAssessments.map((ass) => (
              <div
                key={ass.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F6E8D2] px-2.5 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                      {ass.mode === 'practice' ? 'Latihan Interaktif' : ass.mode === 'strict' ? 'Ujian Resmi' : 'Kuis Kelas'}
                    </span>
                    {ass.className && (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]">
                        Kelas {ass.className}
                      </span>
                    )}
                    {ass.academicYearLabel && (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#2B593F]">
                        {ass.academicYearLabel}
                      </span>
                    )}
                    <span className="font-mono-code text-[11px] text-[#4B586B]">
                      {ass.questionCount} soal | {ass.durationMinutes} menit
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-[#0D3B66]">{ass.title}</div>
                </div>
                <button
                  type="button"
                  disabled={startingAssessmentId === ass.id}
                  onClick={() => void handleStartClassQuiz(ass)}
                  className="shrink-0 cursor-pointer rounded-xl bg-[#D65A71] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-55"
                >
                  {startingAssessmentId === ass.id ? 'Membuka...' : 'Kerjakan Sekarang'}
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6">
        <h3 className="font-display text-base font-bold text-[#0D3B66]">Nilai yang Sudah Dibagikan</h3>
        {publishedGrades.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[#E2D9C8] bg-[#FAF8F5] px-4 py-4 text-xs text-[#4B586B]">
            Belum ada nilai resmi yang dibagikan oleh Ibu Uus saat ini.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {publishedGrades.map((g) => (
              <div key={g.id} className="flex items-center justify-between rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#0D3B66]">{g.assessmentTitleSnapshot}</span>
                <span className="font-mono-code font-bold text-[#2F5B40]">{g.score}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0D3B66]">
          <Bell className="h-4 w-4 text-[#C79A3A]" />
          <span>Pengumuman Kelas</span>
        </h3>
        {announcements.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[#E2D9C8] bg-[#FAF8F5] px-4 py-4 text-xs text-[#4B586B]">
            Belum ada pengumuman kelas terbaru dari Ibu Uus.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {announcements.map((a) => (
              <div key={a.id} className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
                <div className="text-xs font-bold text-[#0D3B66]">{a.title}</div>
                <p className="mt-1 text-xs text-[#4B586B]">{a.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-[#0D3B66]">Keamanan Akun Siswa ({displayName})</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={stuRevokingOther}
              onClick={() => void handleStudentLogoutOthers()}
              className="cursor-pointer rounded-lg border border-[#D65A71]/40 bg-[#FDECEE]/60 px-3 py-1.5 text-xs font-semibold text-[#A61D2F] hover:bg-[#FDECEE] disabled:opacity-55"
            >
              {stuRevokingOther ? 'Memproses...' : 'Keluar dari Perangkat Lain'}
            </button>
            <button
              type="button"
              onClick={() => setPwdOpen((v) => !v)}
              className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#0D3B66]"
            >
              {pwdOpen ? 'Tutup Form Sandi' : 'Ubah Kata Sandi'}
            </button>
          </div>
        </div>
        {!pwdOpen && stuPwdMsg && <p className="mt-2.5 text-xs font-medium text-[#2B593F]">{stuPwdMsg}</p>}
        {!pwdOpen && stuPwdErr && <p className="mt-2.5 text-xs font-medium text-[#A61D2F]">{stuPwdErr}</p>}
        {pwdOpen && (
          <form onSubmit={handleStudentPasswordChange} className="mt-3 space-y-2.5 border-t border-[#E2D9C8] pt-3">
            {stuPwdMsg && <p className="text-xs font-medium text-[#2B593F]">{stuPwdMsg}</p>}
            {stuPwdErr && <p className="text-xs font-medium text-[#A61D2F]">{stuPwdErr}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type={showStudentPwd ? 'text' : 'password'}
                required
                value={stuCurrentPwd}
                onChange={(e) => setStuCurrentPwd(e.target.value)}
                placeholder="Kata sandi saat ini"
                className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
              />
              <input
                type={showStudentPwd ? 'text' : 'password'}
                required
                minLength={8}
                value={stuNewPwd}
                onChange={(e) => setStuNewPwd(e.target.value)}
                placeholder="Kata sandi baru (min. 8 karakter)"
                className="w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
              >
                Simpan Kata Sandi Baru
              </button>
              <button
                type="button"
                onClick={() => setShowStudentPwd((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
              >
                {showStudentPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showStudentPwd ? 'Sembunyikan sandi' : 'Tampilkan sandi'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

type AuthSessionUser = {
  id: string;
  workspaceId: string;
  role: string;
  username: string;
  displayName: string;
  mfaEnabled: boolean;
};

export default function App() {
  const [route, setRoute] = useState<RoutePath>(() => normalizeRoute(window.location.pathname));
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [postLoginRoute, setPostLoginRoute] = useState<RoutePath | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [mfaPrompt, setMfaPrompt] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [roomPin, setRoomPin] = useState(() => {
    if (typeof window === 'undefined') return '';
    const pinParam = new URLSearchParams(window.location.search).get('pin') ?? '';
    return pinParam.replace(/\D/g, '').slice(0, 6);
  });
  const [studentName, setStudentName] = useState('');
  const [joinNotice, setJoinNotice] = useState<string | null>(null);
  const [joinCaptchaToken, setJoinCaptchaToken] = useState('');
  const [joinCaptchaRequired, setJoinCaptchaRequired] = useState(false);
  const [joinCaptchaResetSignal, setJoinCaptchaResetSignal] = useState(0);
  const [activeExam, setActiveExam] = useState<{
    attemptId: string;
    participantToken?: string;
    title: string;
    mode: 'practice' | 'standard' | 'strict';
    questions: StudentQuestionDto[];
    remainingSeconds: number;
    returnRoute?: RoutePath;
  } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname.startsWith('/teacher/ai') || params.get('ai') === '1') return true;
    return window.innerWidth >= 1024;
  });
  const [copilotWide, setCopilotWide] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [navNotice, setNavNotice] = useState<string | null>(null);
  const [studentIdentity, setStudentIdentity] = useState<StudentIdentity | null>(null);
  const [openBulkImportNext, setOpenBulkImportNext] = useState(false);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const loginSucceededRef = useRef(false);

  const navigate = (next: RoutePath) => {
    window.history.pushState({}, '', next);
    setRoute(next);
    setNavNotice(null);
    setCmdOpen(false);
    setCmdQuery('');
    setMobileNavOpen(false);
  };

  useEffect(() => {
    let active = true;
    const verifyInitialSession = async () => {
      let timeoutId = 0;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
            reject(new Error('SESSION_CHECK_TIMEOUT'));
          }, 8000);
        });
        const res = await Promise.race([getAuthMeApi(), timeoutPromise]);
        if (!active) return;
        setAuthUser(res.user);
        if (res.user.role === 'student') {
          setStudentIdentity({
            fullName: res.user.displayName || res.user.username,
            studentCode: res.user.username,
            isPreview: false,
          });
        }
      } catch (err) {
        void err;
        if (!active || loginSucceededRef.current) return;
        setAuthUser(null);
      } finally {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (active) setAuthLoading(false);
      }
    };
    void verifyInitialSession();
    return () => {
      active = false;
    };
  }, []);

  const isTeacherRoute = route.startsWith('/teacher');
  const isStudentPortalRoute = route === '/student/dashboard' || route === '/student/materials';

  useEffect(() => {
    if (authLoading) return;
    if ((isTeacherRoute || isStudentPortalRoute) && !authUser) {
      setPostLoginRoute(route);
      window.history.replaceState({}, '', '/login');
      setRoute('/login');
      return;
    }
    if (isTeacherRoute && authUser && authUser.role !== 'owner') {
      window.history.replaceState({}, '', '/student/dashboard');
      setRoute('/student/dashboard');
      return;
    }
    if (isStudentPortalRoute && authUser && authUser.role === 'owner') {
      window.history.replaceState({}, '', '/teacher/dashboard');
      setRoute('/teacher/dashboard');
      return;
    }
    if (route === '/login' && authUser) {
      const target = authUser.role === 'owner' ? '/teacher/dashboard' : '/student/dashboard';
      window.history.replaceState({}, '', target);
      setRoute(target);
    }
  }, [authLoading, authUser, isStudentPortalRoute, isTeacherRoute, route]);

  useEffect(() => {
    if (route === '/student/materials' && authUser && authUser.role !== 'owner' && !studentIdentity) {
      const loadStudentMaterialIdentity = async () => {
        try {
          const res = await getStudentOverviewApi();
          setStudentIdentity({
            fullName: res.student?.fullName || res.user?.displayName || 'Siswa',
            studentCode: res.student?.studentCode || res.user?.username || '-',
            isPreview: false,
          });
        } catch {
          setStudentIdentity(null);
        }
      };
      void loadStudentMaterialIdentity();
    }
  }, [authUser, route, studentIdentity]);

  const handleLogout = async () => {
    loginSucceededRef.current = false;
    try {
      await logoutApi();
    } catch {
      // Tetap bersihkan state lokal meskipun server sedang offline
    }
    wipeOfflineDraftsOnLogout();
    clearNativeSecureSession();
    try {
      window.localStorage.removeItem('uussrir_ai_chatrooms_v1');
    } catch (err) {
      void err;
    }
    setAuthUser(null);
    setPostLoginRoute(null);
    setStudentIdentity(null);
    setIdentifier('');
    setPassword('');
    setShowLoginPassword(false);
    setTotpCode('');
    setMfaPrompt(false);
    navigate('/login');
  };

  useEffect(() => {
    const onPop = () => setRoute(normalizeRoute(window.location.pathname));
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setCopilotOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        setCmdQuery('');
        setMobileNavOpen(false);
      }
    };
    const onWorkspaceMutated = () => setWorkspaceRevision((v) => v + 1);
    const onAuthExpired = () => {
      loginSucceededRef.current = false;
      setAuthUser(null);
      setStudentIdentity(null);
      setLoginError('Sesi masuk Anda telah berakhir. Silakan masuk kembali.');
      const cur = normalizeRoute(window.location.pathname);
      if (cur.startsWith('/teacher') || cur === '/student/dashboard' || cur === '/student/materials') {
        setPostLoginRoute(cur);
        window.history.replaceState({}, '', '/login');
        setRoute('/login');
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    window.addEventListener('uussrir:workspace-mutated', onWorkspaceMutated);
    window.addEventListener('uussrir:auth-expired', onAuthExpired);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('uussrir:workspace-mutated', onWorkspaceMutated);
      window.removeEventListener('uussrir:auth-expired', onAuthExpired);
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          ...(mfaPrompt && totpCode ? { totpCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'MFA_REQUIRED') {
          setMfaPrompt(true);
          setLoginError('Masukkan 6 angka kode keamanan dari aplikasi autentikator Anda.');
          return;
        }
        setLoginError(data.detail ?? 'Gagal masuk. Periksa kembali identitas dan sandi.');
        return;
      }
      loginSucceededRef.current = true;
      setAuthLoading(false);
      setAuthUser(data.user);
      if (data.user.role === 'student') {
        setStudentIdentity({
          fullName: data.user.displayName || data.user.username,
          studentCode: data.user.username,
          isPreview: false,
        });
      } else {
        setStudentIdentity(null);
      }
      setPassword('');
      setShowLoginPassword(false);
      setTotpCode('');
      setMfaPrompt(false);
      const roleDefault: RoutePath = data.user.role === 'owner' ? '/teacher/dashboard' : '/student/dashboard';
      const resumeAllowed =
        postLoginRoute &&
        ((data.user.role === 'owner' && postLoginRoute.startsWith('/teacher')) ||
          (data.user.role !== 'owner' && postLoginRoute.startsWith('/student')));
      const nextTarget = resumeAllowed ? postLoginRoute : roleDefault;
      setPostLoginRoute(null);
      navigate(nextTarget);
    } catch {
      setLoginError('Layanan masuk sedang belum tersambung. Mohon tunggu sebentar lalu coba masuk kembali.');
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinNotice(null);
    const clean = roomPin.replace(/\D/g, '');
    if (clean.length !== 6) {
      setJoinNotice('PIN ruang harus terdiri dari 6 angka yang tampil di layar depan kelas.');
      return;
    }
    if (joinCaptchaRequired && !joinCaptchaToken && !authUser) {
      setJoinNotice('Selesaikan verifikasi keamanan sebelum masuk ruang live.');
      return;
    }
    try {
      const joinPayload: Parameters<typeof joinLiveSessionApi>[0] & { captchaToken?: string } = {
        roomPin: clean,
        ...(studentName.trim().length >= 2 ? { guestName: studentName.trim() } : {}),
        ...(joinCaptchaToken ? { captchaToken: joinCaptchaToken } : {}),
      };
      const joined = await joinLiveSessionApi(joinPayload);
      setActiveExam({
        attemptId: joined.attempt.id,
        participantToken: joined.participantToken,
        title: joined.title,
        mode: joined.mode,
        questions: joined.questions,
        remainingSeconds: Math.max(60, Math.floor((new Date(joined.attempt.effectiveDeadline).getTime() - Date.now()) / 1000)),
      });
      window.history.pushState({}, '', `/exam/${joined.attempt.id}`);
      setRoute('/exam/:attemptId');
    } catch (err) {
      setJoinCaptchaResetSignal((n) => n + 1);
      if (err instanceof ApiProblemError) {
        setJoinNotice(err.message);
        return;
      }
      setJoinNotice('Tidak dapat terhubung ke ruang kuis saat ini. Periksa koneksi internet lalu coba lagi.');
    }
  };

  if (authLoading && (isTeacherRoute || isStudentPortalRoute)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4">
        <RouteLoadingFallback />
      </div>
    );
  }

  if (route === '/exam/:attemptId') {
    const attemptId = activeExam?.attemptId ?? (window.location.pathname.slice(6).split('/')[0] || 'prev-exam');
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <ExamRunnerView
          attemptId={attemptId}
          participantToken={activeExam?.participantToken}
          initialData={activeExam ?? undefined}
          onExit={() => {
            const backTo = activeExam?.returnRoute ?? '/join';
            setActiveExam(null);
            navigate(backTo);
          }}
        />
      </Suspense>
    );
  }

  if (route === '/s/:token') {
    const shareToken = window.location.pathname.slice(3).split('/')[0] ?? '';
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <div className="tab-pane-enter">
          <PublicFormRunner token={shareToken} />
        </div>
      </Suspense>
    );
  }

  if (route === '/join') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
        <div className="tab-pane-enter w-full max-w-md min-w-0 rounded-3xl border border-[#E2D9C8] bg-[#FFFFFF] p-7 shadow-sm">
          <div className="flex items-center gap-3">
            <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-10 w-10 object-contain" />
            <div>
              <h1 className="font-display text-xl font-bold text-[#0D3B66]">Gabung Kelas Live</h1>
              <p className="text-xs text-[#4B586B]">SMP Negeri 4 Kota Serang</p>
            </div>
          </div>

          <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="pin-input">
                Kode PIN Ruang (6 Angka di Layar Kelas)
              </label>
              <input
                id="pin-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={roomPin}
                onChange={(e) => setRoomPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Contoh: 123456"
                className="font-mono-code mt-1.5 min-h-[52px] w-full rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-4 py-3 text-center text-2xl font-semibold tracking-[0.35em] text-[#0D3B66] focus:border-[#0D3B66] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="name-input">
                Nama Lengkap / NIS
              </label>
              <input
                id="name-input"
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Contoh: Siti Aminah (8A)"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#C4B7A0] bg-[#FFFFFF] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
              />
            </div>

            {!authUser && (
              <HumanCheckWidget
                action="live_join"
                resetSignal={joinCaptchaResetSignal}
                onTokenChange={setJoinCaptchaToken}
                onRequiredChange={setJoinCaptchaRequired}
              />
            )}

            {joinNotice && (
              <div className="rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-3.5 py-2.5 text-xs font-medium text-[#7A5A12]">
                {joinNotice}
              </div>
            )}

            <button
              type="submit"
              className="min-h-[48px] w-full cursor-pointer rounded-xl bg-[#D65A71] py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              Masuk Ruang Kuis
            </button>
          </form>

          <div className="mt-5 border-t border-[#E2D9C8] pt-4 text-center text-xs text-[#4B586B]">
            Sudah punya akun siswa atau guru?{' '}
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="cursor-pointer font-semibold text-[#0D3B66] underline"
            >
              Masuk di halaman Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (route.startsWith('/teacher') && authUser?.role === 'owner') {
    const activeTitle = PAGE_TITLE[route] ?? 'Beranda';
    const renderNavSections = (compact: boolean) => (
      <nav className="mt-4 space-y-4" aria-label="Menu Utama Guru">
        {NAV_GROUPS.map((groupName) => {
          const items = TEACHER_NAV.filter((item) => item.group === groupName);
          return (
            <div key={groupName}>
              {!compact && groupName !== 'Utama' && (
                <div className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">
                  {groupName}
                </div>
              )}
              <div className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.route !== null && route === item.route;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.route) {
                          navigate(item.route);
                        } else {
                          setMobileNavOpen(false);
                          setNavNotice(
                            'Akun Ibu dilindungi verifikasi ganda, cadangan otomatis harian, dan perlindungan data siswa sesuai UU PDP.'
                          );
                        }
                      }}
                      title={compact ? item.label : undefined}
                      className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${isActive
                          ? 'bg-[#0D3B66] text-white'
                          : 'text-[#4B586B] hover:bg-[#F2EDE4] hover:text-[#0D3B66]'
                        }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!compact && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    );

    return (
      <div className="flex h-screen overflow-hidden bg-[#FAF8F5]">
        {/* Desktop Sidebar */}
        <aside
          className={`border-r border-[#E2D9C8] bg-[#FFFFFF] transition-all ${sidebarOpen ? 'w-64' : 'w-16'
            } hidden shrink-0 flex-col justify-between overflow-y-auto p-3 md:flex`}
        >
          <div>
            <div className="flex items-center gap-2.5 px-2 py-2">
              <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-8 w-8 shrink-0" />
              {sidebarOpen && (
                <div className="leading-tight">
                  <div className="font-display text-sm font-bold text-[#0D3B66]">Meja Kerja Ibu Uus</div>
                  <div className="text-[11px] text-[#6E7A8A]">SMPN 4 Kota Serang</div>
                </div>
              )}
            </div>

            {renderNavSections(!sidebarOpen)}
          </div>

          <div className="space-y-1 border-t border-[#E2D9C8] pt-3">
            <a
              href={getPortfolioUrl()}
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[#0D3B66] hover:bg-[#F2EDE4]"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-[#C79A3A]" />
              {sidebarOpen && <span>Profil Publik</span>}
            </a>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[#A6344B] hover:bg-[#FDECEE]"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {sidebarOpen && <span>Keluar</span>}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-[#0D3B66]/45"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between overflow-y-auto border-r border-[#E2D9C8] bg-[#FFFFFF] p-4 shadow-xl">
              <div>
                <div className="flex items-center justify-between gap-2 pb-2">
                  <div className="flex items-center gap-2.5">
                    <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-8 w-8 shrink-0" />
                    <div className="leading-tight">
                      <div className="font-display text-sm font-bold text-[#0D3B66]">Meja Kerja Ibu Uus</div>
                      <div className="text-[11px] text-[#6E7A8A]">SMPN 4 Kota Serang</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    aria-label="Tutup menu"
                    className="cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {renderNavSections(false)}
              </div>

              <div className="space-y-1 border-t border-[#E2D9C8] pt-3">
                <a
                  href={getPortfolioUrl()}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[#0D3B66] hover:bg-[#F2EDE4]"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                  <span>Profil Publik</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[#A6344B] hover:bg-[#FDECEE]"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Keluar</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E2D9C8] bg-[#FFFFFF] px-4 py-3 sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <WarmTooltip content={sidebarOpen ? 'Sembunyikan menu samping' : 'Tampilkan menu samping'}>
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  aria-label="Buka atau tutup menu kiri"
                  className="hidden shrink-0 cursor-pointer rounded-lg p-1.5 text-[#0D3B66] hover:bg-[#F2EDE4] md:inline-flex"
                >
                  {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
                </button>
              </WarmTooltip>
              <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-7 w-7 shrink-0 md:hidden" />
              <span className="truncate font-display text-base font-bold text-[#0D3B66]">{activeTitle}</span>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <WarmTooltip content="Cari menu atau halaman kerja" shortcut="Ctrl+K">
                <button
                  type="button"
                  title="Cari menu cepat (Pintasan: Ctrl+K)"
                  onClick={() => {
                    setCmdQuery('');
                    setCmdOpen(true);
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2 text-sm font-medium text-[#4B586B] hover:border-[#C4B7A0] hover:text-[#0D3B66]"
                >
                  <Search className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">Cari Menu</span>
                </button>
              </WarmTooltip>

              <WarmTooltip content="Buka panel Asisten Mengajar" shortcut="Ctrl+L">
                <button
                  type="button"
                  title="Buka atau tutup Asisten Mengajar (Pintasan: Ctrl+L)"
                  onClick={() => setCopilotOpen((v) => !v)}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${copilotOpen
                      ? 'bg-[#0D3B66] text-white'
                      : 'border border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12] hover:bg-[#F6E8D2]'
                    }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                  <span>Asisten AI</span>
                </button>
              </WarmTooltip>
            </div>
          </header>

          <main className="@container flex-1 overflow-y-auto overflow-x-hidden p-4 pb-24 sm:p-6 md:pb-6">
            <div className="mx-auto min-w-0 max-w-6xl space-y-6">
              {navNotice && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-4 py-3 text-xs font-medium text-[#7A5A12]">
                  <span>{navNotice}</span>
                  <button
                    type="button"
                    onClick={() => setNavNotice(null)}
                    className="cursor-pointer font-semibold underline"
                  >
                    Tutup
                  </button>
                </div>
              )}

              <Suspense fallback={<RouteLoadingFallback />}>
                <TabTransition activeKey={route}>
                  <div key={`ws-rev-${workspaceRevision}`} className="contents">
                    {route === '/teacher/materials' ? (
                      <MaterialsVault onOpenWordStudio={() => navigate('/teacher/word')} />
                    ) : route === '/teacher/forms' ? (
                      <FormsBuilderView
                        onOpenBulkImport={() => {
                          setOpenBulkImportNext(true);
                          navigate('/teacher/students');
                        }}
                      />
                    ) : route === '/teacher/assessments' ? (
                      <AssessmentLiveView />
                    ) : route === '/teacher/rpm' ? (
                      <RpmBuilderView onOpenWordStudio={() => navigate('/teacher/word')} />
                    ) : route === '/teacher/word' ? (
                      <WordWorkspaceView />
                    ) : route === '/teacher/students' ? (
                      <StudentsClassesView
                        openBulkInitially={openBulkImportNext}
                        onBulkConsumed={() => setOpenBulkImportNext(false)}
                      />
                    ) : route === '/teacher/grades' ? (
                      <GradebookView />
                    ) : route === '/teacher/trash' ? (
                      <SmartTrashView />
                    ) : route === '/teacher/settings' ? (
                      <AccountSettingsView />
                    ) : (
                      <TeacherDashboardView onNavigate={navigate} />
                    )}
                  </div>
                </TabTransition>
              </Suspense>
            </div>
          </main>
        </div>

        <Suspense fallback={null}>
          <AiCopilotDock
            activeRoute={route}
            open={copilotOpen}
            wide={copilotWide}
            onToggleWide={() => setCopilotWide((v) => !v)}
            onClose={() => setCopilotOpen(false)}
            onNavigate={navigate}
          />
        </Suspense>

        <nav
          aria-label="Navigasi Bawah Ponsel"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2D9C8] bg-[#FFFFFF]/95 backdrop-blur-xs md:hidden"
        >
          <div className="grid grid-cols-5">
            {(
              [
                { label: 'Beranda', route: '/teacher/dashboard' as RoutePath, icon: LayoutDashboard },
                { label: 'Bahan Ajar', route: '/teacher/materials' as RoutePath, icon: FolderOpen },
                { label: 'RPM', route: '/teacher/rpm' as RoutePath, icon: BookOpen },
                { label: 'Nilai', route: '/teacher/grades' as RoutePath, icon: GraduationCap },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = route === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => navigate(item.route)}
                  className={`flex min-h-[56px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold ${active ? 'text-[#0D3B66]' : 'text-[#6E7A8A]'
                    }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#D65A71]' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-expanded={mobileNavOpen}
              aria-label="Buka menu lainnya"
              className={`flex min-h-[56px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold ${mobileNavOpen || !MOBILE_BOTTOM_ROUTES.has(route) ? 'text-[#0D3B66]' : 'text-[#6E7A8A]'
                }`}
            >
              <Menu className="h-4 w-4 shrink-0" />
              <span className="truncate">Lainnya</span>
            </button>
          </div>
        </nav>

        {cmdOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cari Menu Cepat"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setCmdOpen(false);
                setCmdQuery('');
              }
            }}
            className="fixed inset-0 z-50 flex items-start justify-center bg-[#0D3B66]/45 p-4 pt-16 backdrop-blur-xs"
          >
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display text-lg font-bold text-[#0D3B66]">Cari Menu Cepat</div>
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    setCmdQuery('');
                  }}
                  className="cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
                  aria-label="Tutup pencarian menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#6E7A8A]" />
                <input
                  type="text"
                  autoFocus
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                  placeholder="Ketik menu yang dicari (mis. nilai, sandi, kuis)..."
                  className="min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-2.5 pr-3.5 pl-10 text-base sm:text-sm text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
                />
              </div>
              <div className="mt-3 space-y-1 text-sm">
                {(() => {
                  const cleanQuery = cmdQuery.trim().toLowerCase();
                  const matches = cleanQuery
                    ? QUICK_MENU_ITEMS.filter((item) =>
                      `${item.title} ${item.hint}`.toLowerCase().includes(cleanQuery)
                    )
                    : QUICK_MENU_ITEMS;
                  const showAiToggle =
                    !cleanQuery || 'buka tutup asisten mengajar ai panel kanan'.includes(cleanQuery);
                  if (matches.length === 0 && !showAiToggle) {
                    return (
                      <div className="rounded-xl bg-[#FAF8F5] px-4 py-6 text-center text-xs text-[#6E7A8A]">
                        Menu yang cocok belum ditemukan. Coba ketik &quot;sandi&quot;, &quot;nilai&quot;, atau &quot;materi&quot;.
                      </div>
                    );
                  }
                  return (
                    <>
                      {matches.map((item) => (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => {
                            if (item.rpmTab) {
                              window.sessionStorage.setItem('uussrir_rpm_tab', item.rpmTab);
                            }
                            navigate(item.route);
                          }}
                          className="flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left hover:bg-[#F2EDE4]"
                        >
                          <span className="font-semibold text-[#0D3B66]">{item.title}</span>
                          <span className="truncate text-xs text-[#6E7A8A]">{item.hint}</span>
                        </button>
                      ))}
                      {showAiToggle && (
                        <button
                          type="button"
                          onClick={() => {
                            setCopilotOpen((v) => !v);
                            setCmdOpen(false);
                            setCmdQuery('');
                          }}
                          className="mt-1 flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-[#FEF6E2] px-3.5 py-2.5 text-left text-sm text-[#7A5A12] hover:bg-[#F6E8D2]"
                        >
                          <span className="font-semibold">Buka / Tutup Asisten Mengajar</span>
                          <span className="text-xs">Panel Kanan</span>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    setCmdQuery('');
                  }}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B] hover:bg-[#FAF8F5]"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (route === '/student/activate/:token') {
    const token = window.location.pathname.slice('/student/activate/'.length).trim();
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <div className="tab-pane-enter">
          <StudentActivateView token={token} onGoLogin={() => navigate('/login')} />
        </div>
      </Suspense>
    );
  }

  if (isStudentPortalRoute && authUser && authUser.role !== 'owner') {
    return (
      <div className="min-h-screen bg-[#FAF8F5] p-4 pb-24 sm:p-6 md:pb-6">
        <div className="mx-auto max-w-4xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-lg font-bold text-[#0D3B66]">
                    {studentIdentity ? `Portal Siswa - ${studentIdentity.fullName}` : 'Portal Siswa'}
                  </h1>
                  {studentIdentity && (
                    <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]">
                      NIS: {studentIdentity.studentCode}
                    </span>
                  )}
                  {studentIdentity?.isPreview && (
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5A12]">
                      Mode Contoh
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#4B586B]">SMP Negeri 4 Kota Serang | Kelas Bahasa Inggris</p>
              </div>
            </div>
            <div className="hidden flex-wrap gap-2 md:flex">
              <button
                type="button"
                onClick={() => navigate('/student/dashboard')}
                className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold ${route === '/student/dashboard' ? 'bg-[#0D3B66] text-white' : 'border border-[#E2D9C8] text-[#0D3B66]'
                  }`}
              >
                Beranda
              </button>
              <button
                type="button"
                onClick={() => navigate('/student/materials')}
                className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold ${route === '/student/materials' ? 'bg-[#0D3B66] text-white' : 'border border-[#E2D9C8] text-[#0D3B66]'
                  }`}
              >
                Materi Belajar
              </button>
              <button
                type="button"
                onClick={() => navigate('/join')}
                className="cursor-pointer rounded-xl bg-[#D65A71] px-3.5 py-2 text-xs font-semibold text-white"
              >
                Gabung Kuis Live
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-3.5 py-2 text-xs font-semibold text-[#0D3B66]"
              >
                Keluar
              </button>
            </div>
          </div>

          <TabTransition activeKey={route}>
            {route === '/student/materials' ? (
              <Suspense fallback={<RouteLoadingFallback />}>
                <StudentMaterialsView />
              </Suspense>
            ) : (
              <StudentDashboardOverview
                identity={studentIdentity}
                onIdentityLoaded={setStudentIdentity}
                onGoLogin={() => navigate('/login')}
                onStartExam={(exam) => {
                  setActiveExam({ ...exam, returnRoute: '/student/dashboard' });
                  window.history.pushState({}, '', `/exam/${exam.attemptId}`);
                  setRoute('/exam/:attemptId');
                }}
              />
            )}
          </TabTransition>
        </div>

        <nav
          aria-label="Navigasi Bawah Portal Siswa"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2D9C8] bg-[#FFFFFF]/95 backdrop-blur-xs md:hidden"
        >
          <div className="grid grid-cols-4">
            <button
              type="button"
              onClick={() => navigate('/student/dashboard')}
              className={`flex min-h-[56px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold ${route === '/student/dashboard' ? 'text-[#0D3B66]' : 'text-[#6E7A8A]'
                }`}
            >
              <LayoutDashboard className={`h-4 w-4 shrink-0 ${route === '/student/dashboard' ? 'text-[#D65A71]' : ''}`} />
              <span className="truncate">Beranda</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/student/materials')}
              className={`flex min-h-[56px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold ${route === '/student/materials' ? 'text-[#0D3B66]' : 'text-[#6E7A8A]'
                }`}
            >
              <FolderOpen className={`h-4 w-4 shrink-0 ${route === '/student/materials' ? 'text-[#D65A71]' : ''}`} />
              <span className="truncate">Materi</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/join')}
              className="flex min-h-[56px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold text-[#D65A71]"
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" />
              <span className="truncate">Kuis Live</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex min-h-[56px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold text-[#A6344B]"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="truncate">Keluar</span>
            </button>
          </div>
        </nav>
      </div>
    );
  }

  // Default: Unified Login (/login)
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
      <div className="tab-pane-enter w-full max-w-md rounded-3xl border border-[#E2D9C8] bg-[#FFFFFF] p-7 shadow-sm">
        <div className="flex items-center gap-3">
          <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-10 w-10 object-contain" />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-[#0D3B66]">Ruang Belajar Ibu Uus</h1>
            <p className="text-xs text-[#4B586B]">
              Masuk untuk Guru atau Siswa (pakai NIS atau nama pengguna)
            </p>
          </div>
        </div>

        <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="id-input">
              Nama Pengguna / NIS / Email
            </label>
            <input
              id="id-input"
              name="identifier"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Nama pengguna guru atau NIS siswa"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="pw-input">
              Kata Sandi
            </label>
            <div className="relative mt-1.5">
              <input
                id="pw-input"
                name="password"
                type={showLoginPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="min-h-[44px] w-full rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 pr-10 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowLoginPassword((v) => !v)}
                aria-label={showLoginPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4] hover:text-[#0D3B66]"
              >
                {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mfaPrompt && (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0D3B66]" htmlFor="totp-input">
                <KeyRound className="h-3.5 w-3.5 text-[#C79A3A]" />
                Kode Keamanan 6 Angka atau Kode Pemulihan
              </label>
              <input
                id="totp-input"
                name="totpCode"
                type="text"
                autoComplete="one-time-code"
                inputMode="text"
                maxLength={20}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000 atau XXXXX-XXXXX"
                className="font-mono-code mt-1.5 w-full rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3.5 py-2.5 text-center text-lg tracking-widest text-[#0D3B66]"
              />
            </div>
          )}

          {loginError && (
            <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-3.5 py-2.5 text-xs font-medium text-[#A61D2F]">
              {loginError}
            </div>
          )}

          <button
            type="submit"
            className="min-h-[48px] w-full cursor-pointer rounded-xl bg-[#0D3B66] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#092B4C]"
          >
            Masuk
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D9C8] pt-4 text-xs">
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/join')}
              className="cursor-pointer font-semibold text-[#A6344B] hover:underline"
            >
              Gabung Kuis Live
            </button>
            <a
              href={getPortfolioUrl()}
              className="font-medium text-[#0D3B66] hover:underline"
            >
              Halaman Profil
            </a>
          </div>
          <span className="text-[#6E7A8A]">SMP Negeri 4 Kota Serang</span>
        </div>
      </div>
    </div>
  );
}
