import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  getDashboardSummaryApi,
  listAcademicCalendarsApi,
  type AcademicCalendarItemDto,
  type DashboardSummaryDto,
} from '../lib/api';
import { CalendarMonthWidget } from './CalendarMonthWidget';
import { BorderGlow, CountUpMetric, FadeContent, ShinyText, SpotlightCard } from './MotionMicro';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';
import { BranchedMenu, WarmTooltip } from './WorkspaceMicro';

type TeacherRouteTarget =
  | '/teacher/materials'
  | '/teacher/forms'
  | '/teacher/assessments'
  | '/teacher/rpm'
  | '/teacher/word'
  | '/teacher/students'
  | '/teacher/grades'
  | '/teacher/trash'
  | '/teacher/settings';

const PREVIEW_SUMMARY: DashboardSummaryDto = {
  workspaceId: 'preview',
  counts: {
    activeMaterials: 4,
    publicMaterials: 1,
    activeRpms: 2,
    activeAssessments: 2,
    publishedAssessments: 1,
    activeLiveSessions: 1,
    pendingGrades: 3,
    publishedGrades: 12,
    activeStudents: 32,
    pendingConsentStudents: 2,
    pendingGradingJobs: 1,
    trashItems: 1,
  },
  aiQuota: {
    dailySpendUsd: 0.14,
    dailyBudgetUsd: 2.0,
    usagePct: 7,
  },
  generatedAt: '2026-11-29T00:00:00Z',
};

const PREVIEW_DASHBOARD_CALENDAR: AcademicCalendarItemDto = {
  id: 'prev-dash-cal',
  academicYearId: 'prev-ay1',
  title: 'Kalender Bahasa Inggris Kelas 8 (2026/2027)',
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
  referenceFileName: null,
  referenceFileMime: null,
  referenceExcerpt: '',
  events: [
    {
      id: 'dash-ev-1',
      date: '2026-07-13',
      endDate: '2026-07-17',
      title: 'MPLS Tahun Ajaran 2026/2027',
      category: 'school_event',
      blocksTeaching: true,
      source: 'kaldik_serang',
    },
    {
      id: 'dash-ev-2',
      date: '2026-08-17',
      endDate: null,
      title: 'Hari Kemerdekaan RI ke-81',
      category: 'holiday',
      blocksTeaching: true,
      source: 'national_holiday',
    },
  ],
  scheduleEntries: [
    {
      id: 'dash-slot-1',
      semester: '1',
      meetingNumber: 1,
      weekNumber: 1,
      date: '2026-07-20',
      dayLabel: 'Senin',
      topic: 'Descriptive Text - Historical Places in Banten',
      rpmId: 'prev-rpm-1',
      meetingSpan: 1,
      notes: '',
    },
    {
      id: 'dash-slot-2',
      semester: '1',
      meetingNumber: 2,
      weekNumber: 1,
      date: '2026-07-23',
      dayLabel: 'Kamis',
      topic: 'Simple Present & Adjective Order Practice',
      rpmId: null,
      meetingSpan: 1,
      notes: '',
    },
  ],
  stats: {
    semester1Weeks: 18,
    semester2Weeks: 16,
    semester1Meetings: 2,
    semester2Meetings: 0,
    totalMeetings: 2,
    blockedDaysCount: 6,
  },
  updatedAt: '2026-11-29T00:00:00Z',
};

export function TeacherDashboardView({
  onNavigate,
}: {
  onNavigate: (route: TeacherRouteTarget) => void;
}) {
  const [summary, setSummary] = useState<DashboardSummaryDto>(PREVIEW_SUMMARY);
  const [calendar, setCalendar] = useState<AcademicCalendarItemDto>(PREVIEW_DASHBOARD_CALENDAR);
  const [offlineMode, setOfflineMode] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadSummary = useCallback(() => {
    setRefreshing(true);
    return Promise.all([getDashboardSummaryApi(), listAcademicCalendarsApi().catch(() => [])])
      .then(([res, calList]) => {
        setSummary(res);
        if (calList.length > 0) setCalendar(calList[0]);
        setOfflineMode(false);
      })
      .catch(() => {
        setSummary(PREVIEW_SUMMARY);
        setCalendar(PREVIEW_DASHBOARD_CALENDAR);
        setOfflineMode(true);
      })
      .finally(() => {
        setRefreshing(false);
      });
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const hasPendingGrades = summary.counts.pendingGrades > 0 || summary.counts.pendingGradingJobs > 0;
  const hasActiveLive = summary.counts.activeLiveSessions > 0;
  const hasPendingConsent = summary.counts.pendingConsentStudents > 0;

  return (
    <div className="workspace-enter space-y-6">
      {/* Welcome Banner */}
      <section className="rounded-3xl border border-[#E2D9C8] bg-[#FFFFFF] p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <FadeContent
                as="h1"
                text="Selamat mengajar, Ibu Uus"
                className="block font-display text-2xl font-bold text-[#0D3B66]"
              />
              {offlineMode && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-3 py-0.5 text-xs font-semibold text-[#7A5A12]">
                  Mode Contoh
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm">
              <ShinyText text="SMP Negeri 4 Kota Serang | Tahun Ajaran 2026/2027 Semester 1" />
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <BranchedMenu
              label="Buat Cepat"
              icon={<Plus className="h-3.5 w-3.5 shrink-0" />}
              items={[
                {
                  id: 'quick-rpm',
                  label: 'Rencana Ajar Baru',
                  hint: 'Buka kalender, CP/TP, dan RPM siap cetak',
                  icon: <BookOpen className="h-4 w-4" />,
                  tone: 'gold',
                  onSelect: () => onNavigate('/teacher/rpm'),
                },
                {
                  id: 'quick-word',
                  label: 'Naskah Word Baru',
                  hint: 'Tulis surat wali murid atau handout F4/A4',
                  icon: <FileText className="h-4 w-4" />,
                  tone: 'navy',
                  onSelect: () => onNavigate('/teacher/word'),
                },
                {
                  id: 'quick-quiz',
                  label: 'Paket Kuis Baru',
                  hint: 'Susun soal latihan atau sesi live kelas',
                  icon: <ClipboardCheck className="h-4 w-4" />,
                  tone: 'rose',
                  onSelect: () => onNavigate('/teacher/assessments'),
                },
                {
                  id: 'quick-grade',
                  label: 'Rekap Nilai Cepat',
                  hint: 'Periksa nilai tugas, esai, dan ekspor Excel',
                  icon: <GraduationCap className="h-4 w-4" />,
                  tone: 'sage',
                  onSelect: () => onNavigate('/teacher/grades'),
                },
              ]}
            />
            <WarmTooltip content="Segarkan angka ringkasan dan jadwal hari ini">
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void loadSummary()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2.5 text-xs font-semibold text-[#4B586B] hover:border-[#C4B7A0] hover:text-[#0D3B66] disabled:opacity-55"
              >
                <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                <span>
                  Perbarui (
                  {new Date(summary.generatedAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  )
                </span>
              </button>
            </WarmTooltip>
          </div>
        </div>
      </section>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void loadSummary()} />}

      {/* 4 Actionable Priority Cards */}
      <section aria-label="Ringkasan Prioritas Hari Ini" className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-4">
        <BorderGlow className="flex min-w-0">
          <SpotlightCard
            as="button"
            type="button"
            onClick={() => onNavigate('/teacher/grades')}
            className={`flex w-full min-w-0 cursor-pointer flex-col justify-between rounded-2xl border p-5 text-left transition-colors hover:border-[#0D3B66] ${
              hasPendingGrades ? 'border-[#D65A71]/45 bg-[#FDECEE]/35' : 'border-[#E2D9C8] bg-[#FFFFFF]'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-[#4B586B]">Nilai Perlu Diperiksa</div>
              <div className="font-mono-code mt-2 text-3xl font-bold text-[#A6344B]">
                <CountUpMetric value={summary.counts.pendingGrades} />
              </div>
              <p className="mt-1 text-xs text-[#4B586B]">
                {summary.counts.pendingGradingJobs > 0
                  ? `${summary.counts.pendingGradingJobs} lembar foto/suara menunggu tinjauan`
                  : `${summary.counts.publishedGrades} nilai sudah dibagikan ke siswa`}
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#A6344B]">
              <span>{hasPendingGrades ? 'Tinjau nilai sekarang' : 'Buka daftar nilai'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </SpotlightCard>
        </BorderGlow>

        <BorderGlow className="flex min-w-0">
          <SpotlightCard
            as="button"
            type="button"
            onClick={() => onNavigate('/teacher/assessments')}
            className={`flex w-full min-w-0 cursor-pointer flex-col justify-between rounded-2xl border p-5 text-left transition-colors hover:border-[#0D3B66] ${
              hasActiveLive ? 'border-[#0D3B66]/40 bg-[#EBF3FA]/50' : 'border-[#E2D9C8] bg-[#FFFFFF]'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-[#4B586B]">Kuis Live Aktif</div>
              <div className="font-mono-code mt-2 text-3xl font-bold text-[#0D3B66]">
                <CountUpMetric value={summary.counts.activeLiveSessions} />
              </div>
              <p className="mt-1 text-xs text-[#4B586B]">
                {summary.counts.publishedAssessments} paket soal siap dipakai di kelas
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#0D3B66]">
              <span>{hasActiveLive ? 'Buka ruang kuis' : 'Siapkan kuis kelas'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </SpotlightCard>
        </BorderGlow>

        <BorderGlow className="flex min-w-0">
          <SpotlightCard
            as="button"
            type="button"
            onClick={() => onNavigate('/teacher/rpm')}
            className="flex w-full min-w-0 cursor-pointer flex-col justify-between rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-5 text-left transition-colors hover:border-[#0D3B66]"
          >
            <div>
              <div className="text-sm font-semibold text-[#4B586B]">Rencana Ajar (RPM)</div>
              <div className="font-mono-code mt-2 text-3xl font-bold text-[#7A5A12]">
                <CountUpMetric value={summary.counts.activeRpms} />
              </div>
              <p className="mt-1 text-xs text-[#4B586B]">
                {summary.counts.activeMaterials} bahan ajar aktif ({summary.counts.publicMaterials} umum)
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#7A5A12]">
              <span>Kelola rencana &amp; bahan ajar</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </SpotlightCard>
        </BorderGlow>

        <BorderGlow className="flex min-w-0">
          <SpotlightCard
            as="button"
            type="button"
            onClick={() => onNavigate('/teacher/students')}
            className={`flex w-full min-w-0 cursor-pointer flex-col justify-between rounded-2xl border p-5 text-left transition-colors hover:border-[#0D3B66] ${
              hasPendingConsent ? 'border-[#C79A3A]/55 bg-[#FEF6E2]/55' : 'border-[#E2D9C8] bg-[#FFFFFF]'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-[#4B586B]">Izin Orang Tua Menunggu</div>
              <div className="font-mono-code mt-2 text-3xl font-bold text-[#2B593F]">
                <CountUpMetric value={summary.counts.pendingConsentStudents} />
              </div>
              <p className="mt-1 text-xs text-[#4B586B]">
                Dari {summary.counts.activeStudents} siswa aktif terdaftar
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#2B593F]">
              <span>{hasPendingConsent ? 'Catat izin wali' : 'Kelola data siswa'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </SpotlightCard>
        </BorderGlow>
      </section>

      {/* Calm 2-Column Lower Area */}
      <div className="grid gap-6 @4xl:grid-cols-12">
        <section className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6 @4xl:col-span-8">
          <FadeContent
            as="h2"
            text="Alur Mengajar Hari Ini"
            className="block font-display text-lg font-bold text-[#0D3B66]"
          />
          <p className="mt-1 text-xs text-[#4B586B]">
            Langkah berurutan dari persiapan materi hingga pembagian nilai kepada siswa.
          </p>

          <div className="mt-4 divide-y divide-[#F2EDE4]">
            <div className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-2">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FEF6E2] text-xs font-bold text-[#7A5A12]">
                  1
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0D3B66]">Siapkan Materi &amp; Rencana Ajar</div>
                  <p className="mt-0.5 text-xs text-[#4B586B]">
                    Simpan file pelajaran per topik lalu susun menjadi dokumen RPM siap cetak dengan kop sekolah.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/materials')}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
                >
                  Bahan Ajar
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/rpm')}
                  className="cursor-pointer rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-3.5 py-2 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
                >
                  Rencana Ajar
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/word')}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
                >
                  Dokumen Word
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FDECEE] text-xs font-bold text-[#A6344B]">
                  2
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0D3B66]">Jalankan Kuis atau Survei Kelas</div>
                  <p className="mt-0.5 text-xs text-[#4B586B]">
                    Tampilkan PIN 6 angka di proyektor untuk kuis serentak, atau bagikan formulir pendaftaran siswa.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/assessments')}
                  className="cursor-pointer rounded-xl border border-[#D65A71]/40 bg-[#FDECEE]/60 px-3.5 py-2 text-xs font-semibold text-[#A6344B] hover:bg-[#FDECEE]"
                >
                  Kuis Live
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/forms')}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
                >
                  Formulir Siswa
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 py-4 last:pb-1">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EAF4EE] text-xs font-bold text-[#2B593F]">
                  3
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0D3B66]">Periksa &amp; Bagikan Nilai Siswa</div>
                  <p className="mt-0.5 text-xs text-[#4B586B]">
                    Sahkan hasil ujian atau koreksi foto kertas, atur izin orang tua, dan unduh rekap nilai ke Excel.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/grades')}
                  className="cursor-pointer rounded-xl border border-[#5F8F72]/45 bg-[#EAF4EE] px-3.5 py-2 text-xs font-semibold text-[#2B593F] hover:bg-[#DCECE2]"
                >
                  Daftar Nilai
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/teacher/students')}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#0D3B66] hover:border-[#0D3B66]"
                >
                  Siswa &amp; Kelas
                </button>
              </div>
            </div>
          </div>
        </section>

        <aside className="min-w-0 space-y-4 @4xl:col-span-4">
          <CalendarMonthWidget
            calendar={calendar}
            variant="compact"
            onOpenFullCalendar={() => {
              window.sessionStorage.setItem('uussrir_rpm_tab', 'calendar');
              onNavigate('/teacher/rpm');
            }}
          />
          <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-5">
            <FadeContent
              as="h2"
              text="Ringkasan Ruang Kerja"
              className="block font-display text-base font-bold text-[#0D3B66]"
            />

            <div className="mt-4 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0D3B66]">Pemakaian Asisten AI Hari Ini</span>
                <span className="font-mono-code font-bold text-[#2B593F]">{summary.aiQuota.usagePct}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E2D9C8]">
                <div
                  className="h-full rounded-full bg-[#5F8F72] transition-all"
                  style={{ width: `${Math.min(100, Math.max(4, summary.aiQuota.usagePct))}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-[#4B586B]">
                Gunakan tombol <strong className="text-[#0D3B66]">Asisten AI</strong> di kanan atas kapan saja untuk bertanya atau merangkum bahan ajar.
              </p>
            </div>

            <div className="mt-4">
              <button
                type="button"
                onClick={() => onNavigate('/teacher/trash')}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#E2D9C8] bg-[#F6E8D2]/40 px-3.5 py-3 text-left transition-colors hover:border-[#0D3B66]"
              >
                <div>
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#0D3B66]">
                    <Trash2 className="h-4 w-4 shrink-0 text-[#A6344B]" />
                    <span>Tempat Sampah ({summary.counts.trashItems} item)</span>
                  </span>
                  <div className="mt-0.5 pl-6 text-[11px] text-[#4B586B]">Pulihkan data dalam 30 hari</div>
                </div>
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#5F8F72]" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
