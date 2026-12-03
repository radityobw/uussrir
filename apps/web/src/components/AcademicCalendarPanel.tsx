import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Download,
  Eye,
  FileImage,
  FileText,
  FolderOpen,
  ListChecks,
  Paperclip,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  completeUploadApi,
  createAcademicCalendarApi,
  deleteAcademicCalendarApi,
  getAcademicCalendarFileUrlApi,
  initUploadApi,
  syncNationalHolidaysApi,
  updateAcademicCalendarApi,
  uploadFileToPresignedUrl,
  type AcademicCalendarItemDto,
  type AcademicYearItem,
  type CalendarEventDto,
  type CalendarMeetingSlotDto,
  type CalendarWeekdayDto,
  type RpmDocumentItem,
} from '../lib/api';
import { CalendarMonthWidget } from './CalendarMonthWidget';
import { useEscapeKey } from '../lib/useEscapeKey';
import { openConfirmDialog, showToast } from '../lib/workspace-feedback';

const WEEKDAY_OPTIONS: Array<{ id: CalendarWeekdayDto; label: string; short: string }> = [
  { id: 'mon', label: 'Senin', short: 'Sen' },
  { id: 'tue', label: 'Selasa', short: 'Sel' },
  { id: 'wed', label: 'Rabu', short: 'Rab' },
  { id: 'thu', label: 'Kamis', short: 'Kam' },
  { id: 'fri', label: 'Jumat', short: 'Jum' },
  { id: 'sat', label: 'Sabtu', short: 'Sab' },
];

const EVENT_CATEGORY_LABELS: Record<CalendarEventDto['category'], string> = {
  holiday: 'Hari Libur Nasional',
  exam: 'Penilaian / Ujian (STS/SAS)',
  school_event: 'Agenda Sekolah (MPLS/Kegiatan)',
  ramadan: 'Libur Ramadan / Idulfitri',
  semester_break: 'Pembagian Rapor & Libur Semester',
};

const ID_MONTH_MAP: Record<string, string> = {
  januari: '01',
  jan: '01',
  februari: '02',
  feb: '02',
  maret: '03',
  mar: '03',
  april: '04',
  apr: '04',
  mei: '05',
  juni: '06',
  jun: '06',
  juli: '07',
  jul: '07',
  agustus: '08',
  agu: '08',
  agt: '08',
  september: '09',
  sep: '09',
  oktober: '10',
  okt: '10',
  november: '11',
  nov: '11',
  desember: '12',
  des: '12',
};

function parseEventsFromNotesLocal(rawText: string): CalendarEventDto[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: CalendarEventDto[] = [];
  for (let i = 0; i < lines.length && out.length < 80; i++) {
    const line = lines[i];
    const iso = line.match(/\b(20\d{2}-\d{2}-\d{2})(?:\s*(?:s\.?d\.?|sampai|-)\s*(20\d{2}-\d{2}-\d{2}))?\b/i);
    if (iso) {
      const title = line.replace(iso[0], '').replace(/^[\s:,-]+|[\s:,-]+$/g, '').slice(0, 180) || 'Agenda Kalender Sekolah';
      out.push({
        id: `doc-ev-${Date.now()}-${i}`,
        date: iso[1],
        endDate: iso[2] ?? null,
        title,
        category: title.toLowerCase().includes('ujian') || title.toLowerCase().includes('sumatif') ? 'exam' : 'holiday',
        blocksTeaching: true,
        source: 'embedded_doc',
      });
      continue;
    }
    const idm = line.match(
      /\b(\d{1,2})(?:\s*(?:s\.?d\.?|-)\s*(\d{1,2}))?\s+(januari|jan|februari|feb|maret|mar|april|apr|mei|juni|jun|juli|jul|agustus|agu|agt|september|sep|oktober|okt|november|nov|desember|des)\s+(20\d{2})\b/i
    );
    if (idm) {
      const m = ID_MONTH_MAP[idm[3].toLowerCase()];
      if (!m) continue;
      const d1 = String(Number(idm[1])).padStart(2, '0');
      const d2 = idm[2] ? String(Number(idm[2])).padStart(2, '0') : null;
      const title = line.replace(idm[0], '').replace(/^[\s:,-]+|[\s:,-]+$/g, '').slice(0, 180) || 'Agenda Kalender Sekolah';
      out.push({
        id: `doc-ev-${Date.now()}-${i}`,
        date: `${idm[4]}-${m}-${d1}`,
        endDate: d2 ? `${idm[4]}-${m}-${d2}` : null,
        title,
        category: title.toLowerCase().includes('ujian') || title.toLowerCase().includes('sumatif') ? 'exam' : 'holiday',
        blocksTeaching: true,
        source: 'embedded_doc',
      });
    }
  }
  return out;
}

export function AcademicCalendarPanel({
  calendars,
  setCalendars,
  academicYears,
  rpms,
  offlineMode,
  onCreateOrOpenRpmForSlot,
  onNotice,
  onError,
}: {
  calendars: AcademicCalendarItemDto[];
  setCalendars: React.Dispatch<React.SetStateAction<AcademicCalendarItemDto[]>>;
  academicYears: AcademicYearItem[];
  rpms: RpmDocumentItem[];
  offlineMode: boolean;
  onCreateOrOpenRpmForSlot: (slot: CalendarMeetingSlotDto, calendar: AcademicCalendarItemDto) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [selectedCalId, setSelectedCalId] = useState<string>('');
  const [semesterFilter, setSemesterFilter] = useState<'all' | '1' | '2'>('1');
  const [showNewCalForm, setShowNewCalForm] = useState(false);
  const [newCalTitle, setNewCalTitle] = useState('Kalender Akademik Bahasa Inggris Kelas 8 (2026/2027)');
  const [newCalGrade, setNewCalGrade] = useState<'7' | '8' | '9'>('8');
  const [newCalYearId, setNewCalYearId] = useState('');

  // Editable active calendar parameters
  const [calSem1Start, setCalSem1Start] = useState('2026-07-13');
  const [calSem1End, setCalSem1End] = useState('2026-12-18');
  const [calSem2Start, setCalSem2Start] = useState('2027-01-04');
  const [calSem2End, setCalSem2End] = useState('2027-06-18');
  const [calDays, setCalDays] = useState<CalendarWeekdayDto[]>(['mon', 'thu']);
  const [calExcerpt, setCalExcerpt] = useState('');

  // Reference file embed preview (PDF / Word / PNG / JPEG)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [localBlobByCalId, setLocalBlobByCalId] = useState<Record<string, { url: string; filename: string; mimeType: string }>>({});
  const [previewRefDoc, setPreviewRefDoc] = useState<{ title: string; url: string; filename: string; mimeType: string } | null>(null);

  // Add event quick form
  const [evDate, setEvDate] = useState('2026-09-21');
  const [evEndDate, setEvEndDate] = useState('');
  const [evTitle, setEvTitle] = useState('');
  const [evCat, setEvCat] = useState<CalendarEventDto['category']>('school_event');
  const [evBlocks, setEvBlocks] = useState(true);
  const [savingCal, setSavingCal] = useState(false);

  const activeCalendar = calendars.find((c) => c.id === selectedCalId) ?? calendars[0] ?? null;

  useEscapeKey(Boolean(previewRefDoc), () => setPreviewRefDoc(null));

  useEffect(() => {
    if (calendars.length > 0 && (!selectedCalId || !calendars.some((c) => c.id === selectedCalId))) {
      setSelectedCalId(calendars[0].id);
    }
  }, [calendars, selectedCalId]);

  useEffect(() => {
    if (!activeCalendar) return;
    setCalSem1Start(activeCalendar.semester1Start);
    setCalSem1End(activeCalendar.semester1End);
    setCalSem2Start(activeCalendar.semester2Start);
    setCalSem2End(activeCalendar.semester2End);
    setCalDays(activeCalendar.meetingDays);
    setCalExcerpt(activeCalendar.referenceExcerpt || '');
  }, [activeCalendar?.id]);

  const handleCreateCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCalTitle.trim()) return;
    if (offlineMode) {
      const dummy: AcademicCalendarItemDto = {
        id: `prev-cal-${Date.now()}`,
        academicYearId: newCalYearId || null,
        title: newCalTitle.trim(),
        schoolName: 'SMP Negeri 4 Kota Serang',
        subject: 'Bahasa Inggris',
        gradeLevel: newCalGrade,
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
        events: activeCalendar?.events ?? [],
        scheduleEntries: activeCalendar?.scheduleEntries ?? [],
        stats: activeCalendar?.stats ?? {
          semester1Weeks: 19,
          semester2Weeks: 18,
          semester1Meetings: 38,
          semester2Meetings: 36,
          totalMeetings: 74,
          blockedDaysCount: 30,
        },
        updatedAt: new Date().toISOString(),
      };
      setCalendars((prev) => [dummy, ...prev]);
      setSelectedCalId(dummy.id);
      setShowNewCalForm(false);
      onNotice(`Kalender "${dummy.title}" dibuat (Mode Contoh).`);
      return;
    }

    try {
      const created = await createAcademicCalendarApi({
        academicYearId: newCalYearId || academicYears[0]?.id || null,
        title: newCalTitle.trim(),
        gradeLevel: newCalGrade,
        meetingDays: ['mon', 'thu'],
        semester1Start: '2026-07-13',
        semester1End: '2026-12-18',
        semester2Start: '2027-01-04',
        semester2End: '2027-06-18',
      });
      setCalendars((prev) => [created, ...prev]);
      setSelectedCalId(created.id);
      setShowNewCalForm(false);
      onNotice(`Kalender "${created.title}" berhasil dibuat untuk 1 tahun penuh (${created.stats.totalMeetings} pertemuan).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal membuat kalender akademik.');
    }
  };

  const handleUploadCalendarRef = async (file: File | null) => {
    if (!file || !activeCalendar) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.svg') || file.type === 'image/svg+xml') {
      onError('Format SVG tidak diizinkan demi keamanan. Unggah file PDF, Word (.docx), PNG, atau JPEG.');
      return;
    }
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const isDocx = lower.endsWith('.docx') || file.type.includes('wordprocessingml');
    const isImg = lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || file.type.startsWith('image/');
    if (!isPdf && !isDocx && !isImg) {
      onError('Pilih dokumen patokan kalender berformat PDF, Word (.docx), PNG, atau JPEG.');
      return;
    }

    setUploadingRef(true);
    try {
      const blobUrl = URL.createObjectURL(file);
      const mimeType = file.type || (isPdf ? 'application/pdf' : isDocx ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : lower.endsWith('.png') ? 'image/png' : 'image/jpeg');
      setLocalBlobByCalId((prev) => ({ ...prev, [activeCalendar.id]: { url: blobUrl, filename: file.name, mimeType } }));

      if (offlineMode) {
        setCalendars((prev) =>
          prev.map((c) =>
            c.id === activeCalendar.id
              ? { ...c, referenceFileName: file.name, referenceFileMime: mimeType }
              : c
          )
        );
        onNotice(`Dokumen patokan "${file.name}" disematkan ke kalender (Mode Contoh).`);
        return;
      }

      const category = isPdf ? 'pdf' : isDocx ? 'docx' : 'image';
      const init = await initUploadApi({
        filename: file.name,
        mimeType,
        sizeBytes: file.size || 256,
        category,
      });
      await uploadFileToPresignedUrl(init.putUrl, file, mimeType, init.fileId);
      const buf = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      await completeUploadApi({ fileId: init.fileId, objectKey: init.objectKey, sampleBase64: btoa(bin) });

      const updated = await updateAcademicCalendarApi(activeCalendar.id, {
        referenceFileId: init.fileId,
        referenceFileName: file.name,
        referenceFileMime: mimeType,
      });
      setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onNotice(`Patokan kalender "${file.name}" berhasil disematkan.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyematkan file patokan kalender.');
    } finally {
      setUploadingRef(false);
    }
  };

  const handleOpenRefFile = async () => {
    if (!activeCalendar) return;
    const local = localBlobByCalId[activeCalendar.id];
    if (offlineMode || local) {
      if (local) {
        setPreviewRefDoc({ title: activeCalendar.title, url: local.url, filename: local.filename, mimeType: local.mimeType });
      } else {
        onNotice('Unggah file PDF, Word, PNG, atau JPEG terlebih dahulu untuk pratinjau langsung.');
      }
      return;
    }
    try {
      const res = await getAcademicCalendarFileUrlApi(activeCalendar.id, false);
      setPreviewRefDoc({ title: activeCalendar.title, url: res.url, filename: res.filename, mimeType: res.mimeType });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal membuka file patokan kalender.');
    }
  };

  const handleRegenerateFullYear = async () => {
    if (!activeCalendar) return;
    if (calDays.length === 0) {
      onError('Pilih minimal 1 hari mengajar Bahasa Inggris per minggu.');
      return;
    }
    setSavingCal(true);
    try {
      if (offlineMode) {
        onNotice('Jadwal 1 tahun diperbarui mengikuti tanggal efektif dan hari libur (Mode Contoh).');
        return;
      }
      const updated = await updateAcademicCalendarApi(activeCalendar.id, {
        semester1Start: calSem1Start,
        semester1End: calSem1End,
        semester2Start: calSem2Start,
        semester2End: calSem2End,
        meetingDays: calDays,
        referenceExcerpt: calExcerpt,
        events: activeCalendar.events,
        scheduleEntries: activeCalendar.scheduleEntries,
        regenerateSchedule: true,
      });
      setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onNotice(
        `Jadwal 1 tahun disusun ulang: Sem 1 (${updated.stats.semester1Meetings} pertemuan / ${updated.stats.semester1Weeks} minggu) dan Sem 2 (${updated.stats.semester2Meetings} pertemuan / ${updated.stats.semester2Weeks} minggu).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyusun ulang jadwal 1 tahun.');
    } finally {
      setSavingCal(false);
    }
  };

  const handleSyncHolidays = async () => {
    if (!activeCalendar) return;
    setSavingCal(true);
    try {
      const res = await syncNationalHolidaysApi([2026, 2027]);
      const merged = [...activeCalendar.events];
      let addedCount = 0;
      for (const ev of res.events) {
        if (!merged.some((m) => m.date === ev.date)) {
          merged.push(ev);
          addedCount++;
        }
      }
      if (!offlineMode) {
        const updated = await updateAcademicCalendarApi(activeCalendar.id, {
          events: merged,
          regenerateSchedule: true,
        });
        setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      } else {
        setCalendars((prev) => prev.map((c) => (c.id === activeCalendar.id ? { ...c, events: merged } : c)));
      }
      onNotice(
        addedCount > 0
          ? `${addedCount} tanggal libur nasional SKB Menteri ditambahkan otomatis, lalu jadwal efektif disesuaikan.`
          : 'Daftar libur nasional SKB 2026/2027 sudah lengkap dan sesuai di kalender ini.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyinkronkan hari libur nasional.');
    } finally {
      setSavingCal(false);
    }
  };

  const handleExtractNotesToEvents = async () => {
    if (!activeCalendar || !calExcerpt.trim()) return;
    const parsed = parseEventsFromNotesLocal(calExcerpt);
    if (parsed.length === 0) {
      onError('Tidak ditemukan baris tanggal (misal "2026-09-21 STS Ganjil" atau "17 Agustus 2026 HUT RI").');
      return;
    }
    const merged = [...activeCalendar.events];
    let added = 0;
    for (const ev of parsed) {
      if (!merged.some((m) => m.date === ev.date && m.title.toLowerCase() === ev.title.toLowerCase())) {
        merged.push(ev);
        added++;
      }
    }
    if (!offlineMode) {
      try {
        const updated = await updateAcademicCalendarApi(activeCalendar.id, {
          referenceExcerpt: calExcerpt,
          events: merged,
          regenerateSchedule: true,
        });
        setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        onNotice(`Berhasil mengekstrak ${added} agenda tanggal dari catatan patokan kalender.`);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Gagal menyimpan hasil ekstraksi agenda kalender.');
      }
      return;
    }
    setCalendars((prev) =>
      prev.map((c) => (c.id === activeCalendar.id ? { ...c, referenceExcerpt: calExcerpt, events: merged } : c))
    );
    onNotice(`Berhasil mengekstrak ${added} agenda tanggal dari catatan patokan kalender.`);
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCalendar || !evTitle.trim()) return;
    const nextEv: CalendarEventDto = {
      id: `manual-${Date.now()}`,
      date: evDate,
      endDate: evEndDate || null,
      title: evTitle.trim(),
      category: evCat,
      blocksTeaching: evBlocks,
      source: 'manual',
    };
    const merged = [...activeCalendar.events, nextEv].sort((a, b) => a.date.localeCompare(b.date));
    if (!offlineMode) {
      try {
        const updated = await updateAcademicCalendarApi(activeCalendar.id, {
          events: merged,
          regenerateSchedule: true,
        });
        setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Gagal menambahkan agenda kalender.');
        return;
      }
    } else {
      setCalendars((prev) => prev.map((c) => (c.id === activeCalendar.id ? { ...c, events: merged } : c)));
    }
    setEvTitle('');
    setEvEndDate('');
    onNotice(`Agenda "${nextEv.title}" ditambahkan dan jadwal pertemuan disesuaikan.`);
  };

  const handleDeleteEvent = async (evId: string) => {
    if (!activeCalendar) return;
    const nextEvents = activeCalendar.events.filter((x) => x.id !== evId);
    if (!offlineMode) {
      try {
        const updated = await updateAcademicCalendarApi(activeCalendar.id, {
          events: nextEvents,
          regenerateSchedule: true,
        });
        setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Gagal menghapus agenda kalender.');
      }
    } else {
      setCalendars((prev) => prev.map((c) => (c.id === activeCalendar.id ? { ...c, events: nextEvents } : c)));
    }
  };

  const handleUpdateSlot = async (slotId: string, patch: Partial<CalendarMeetingSlotDto>) => {
    if (!activeCalendar) return;
    const nextSlots = activeCalendar.scheduleEntries.map((s) => (s.id === slotId ? { ...s, ...patch } : s));
    setCalendars((prev) => prev.map((c) => (c.id === activeCalendar.id ? { ...c, scheduleEntries: nextSlots } : c)));
    if (!offlineMode) {
      try {
        const updated = await updateAcademicCalendarApi(activeCalendar.id, { scheduleEntries: nextSlots });
        setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan slot pertemuan.');
      }
    }
  };

  const visibleSlots = (activeCalendar?.scheduleEntries ?? []).filter(
    (s) => semesterFilter === 'all' || s.semester === semesterFilter
  );

  return (
    <div className="space-y-5">
      {/* Header selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-[#0D3B66]" />
          <select
            aria-label="Pilih kalender akademik"
            value={activeCalendar?.id ?? ''}
            onChange={(e) => setSelectedCalId(e.target.value)}
            className="min-w-0 flex-1 basis-[240px] truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
          >
            {calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.meetingsPerWeek}x/minggu - {c.stats.totalMeetings} pertemuan)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowNewCalForm((p) => !p)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-3.5 py-2 text-xs font-semibold text-white"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Buat Kalender Baru</span>
          </button>
          {activeCalendar && calendars.length > 1 && !offlineMode && (
            <button
              type="button"
              onClick={async () => {
                const confirmed = await openConfirmDialog({
                  title: 'Hapus Kalender Akademik?',
                  message: `Kalender "${activeCalendar.title}" beserta jadwal di dalamnya akan dihapus dari daftar aktif.`,
                  confirmLabel: 'Ya, Hapus Kalender',
                  cancelLabel: 'Batal',
                  tone: 'danger',
                });
                if (!confirmed) return;
                try {
                  await deleteAcademicCalendarApi(activeCalendar.id);
                  setCalendars((prev) => prev.filter((c) => c.id !== activeCalendar.id));
                  onNotice('Kalender akademik dihapus.');
                  showToast({ tone: 'success', message: `Kalender "${activeCalendar.title}" berhasil dihapus.` });
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'Gagal menghapus kalender akademik.';
                  onError(msg);
                  showToast({ tone: 'error', message: msg });
                }
              }}
              aria-label="Hapus kalender akademik"
              className="cursor-pointer rounded-xl border border-[#D65A71]/40 p-2 text-[#A61D2F] hover:bg-[#FDECEE]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="text-[11px] text-[#4B586B]">
          Pedoman Kaldik SMP Dindikbud Kota Serang (2026/2027) siap pakai dan dapat disesuaikan.
        </div>
      </div>

      {showNewCalForm && (
        <form onSubmit={handleCreateCalendar} className="grid gap-3 rounded-2xl border border-[#0D3B66]/25 bg-white p-4 text-xs @2xl:grid-cols-4">
          <input
            type="text"
            required
            value={newCalTitle}
            onChange={(e) => setNewCalTitle(e.target.value)}
            placeholder="Judul kalender akademik"
            className="@2xl:col-span-2 rounded-xl border border-[#C4B7A0] px-3 py-2 font-semibold"
          />
          <select
            value={newCalGrade}
            onChange={(e) => setNewCalGrade(e.target.value as '7' | '8' | '9')}
            className="rounded-xl border border-[#C4B7A0] bg-white px-3 py-2"
          >
            <option value="7">Bahasa Inggris Kelas 7</option>
            <option value="8">Bahasa Inggris Kelas 8</option>
            <option value="9">Bahasa Inggris Kelas 9</option>
          </select>
          <div className="flex gap-2">
            <select
              value={newCalYearId}
              onChange={(e) => setNewCalYearId(e.target.value)}
              className="min-w-0 flex-1 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2"
            >
              <option value="">Tahun Ajaran Aktif</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label} (Sem {y.semester})
                </option>
              ))}
            </select>
            <button type="submit" className="shrink-0 cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white">
              Simpan
            </button>
          </div>
        </form>
      )}

      {activeCalendar && (
        <>
          {/* Summary Stats Bar */}
          <div className="grid gap-3 @lg:grid-cols-2 @4xl:grid-cols-4">
            <div className="rounded-2xl border border-[#E2D9C8] bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">Semester 1 (Ganjil)</div>
              <div className="mt-1 font-display text-xl font-bold text-[#0D3B66]">
                {activeCalendar.stats.semester1Meetings} Pertemuan
              </div>
              <div className="text-xs text-[#4B586B]">{activeCalendar.stats.semester1Weeks} minggu belajar efektif</div>
            </div>
            <div className="rounded-2xl border border-[#E2D9C8] bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">Semester 2 (Genap)</div>
              <div className="mt-1 font-display text-xl font-bold text-[#0D3B66]">
                {activeCalendar.stats.semester2Meetings} Pertemuan
              </div>
              <div className="text-xs text-[#4B586B]">{activeCalendar.stats.semester2Weeks} minggu belajar efektif</div>
            </div>
            <div className="rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#7A5A12]">Total 1 Tahun Pelajaran</div>
              <div className="mt-1 font-display text-xl font-bold text-[#0D3B66]">
                {activeCalendar.stats.totalMeetings} Sesi
              </div>
              <div className="text-xs text-[#4B586B]">Jadwal {activeCalendar.meetingsPerWeek}x per minggu</div>
            </div>
            <div className="rounded-2xl border border-[#E2D9C8] bg-white p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">Hari Libur / Ujian / MPLS</div>
              <div className="mt-1 font-display text-xl font-bold text-[#A61D2F]">
                {activeCalendar.stats.blockedDaysCount} Hari
              </div>
              <div className="text-xs text-[#4B586B]">Otomatis dilewati dari jadwal KBM</div>
            </div>
          </div>

          <CalendarMonthWidget
            calendar={activeCalendar}
            variant="full"
            offlineMode={offlineMode}
            onNotice={onNotice}
            onSelectSlotRpm={onCreateOrOpenRpmForSlot}
            onUpdateSlot={handleUpdateSlot}
            onMoveEvent={async (eventId, nextStartIso, nextEndIso) => {
              const nextEvents = activeCalendar.events.map((ev) =>
                ev.id === eventId ? { ...ev, date: nextStartIso, endDate: nextEndIso } : ev
              );
              if (!offlineMode) {
                try {
                  const updated = await updateAcademicCalendarApi(activeCalendar.id, {
                    events: nextEvents,
                    regenerateSchedule: true,
                  });
                  setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
                } catch (err) {
                  onError(err instanceof Error ? err.message : 'Gagal memindahkan tanggal agenda kalender.');
                }
              } else {
                setCalendars((prev) =>
                  prev.map((c) => (c.id === activeCalendar.id ? { ...c, events: nextEvents } : c))
                );
              }
            }}
            onAddEvent={async (evData) => {
              const nextEv: CalendarEventDto = {
                id: `cal-ev-${Date.now()}`,
                ...evData,
                source: 'manual',
              };
              const nextEvents = [...activeCalendar.events, nextEv];
              if (!offlineMode) {
                try {
                  const updated = await updateAcademicCalendarApi(activeCalendar.id, {
                    events: nextEvents,
                    regenerateSchedule: true,
                  });
                  setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
                } catch (err) {
                  onError(err instanceof Error ? err.message : 'Gagal menambahkan agenda ke kalender.');
                  return;
                }
              } else {
                setCalendars((prev) =>
                  prev.map((c) => (c.id === activeCalendar.id ? { ...c, events: nextEvents } : c))
                );
              }
              onNotice(`Agenda "${nextEv.title}" ditambahkan dan jadwal pertemuan disesuaikan.`);
            }}
            onDeleteEvent={handleDeleteEvent}
          />

          <div className="grid gap-5 @4xl:grid-cols-12">
            {/* Left Column: Reference File Embed (PDF / DOCX / PNG / JPEG) + Year Setup + Events */}
            <div className="min-w-0 space-y-4 @4xl:col-span-5">
              {/* Embed PDF / DOCX / PNG / JPEG */}
              <section className="space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-[#0D3B66]">
                    Patokan Kalender Sekolah (PDF / Word / Foto)
                  </h2>
                  <button
                    type="button"
                    onClick={() => void handleSyncHolidays()}
                    disabled={savingCal}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#5F8F72]/50 bg-[#EAF4EE] px-2.5 py-1 text-[11px] font-semibold text-[#2B593F]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Sinkron Libur Nasional</span>
                  </button>
                </div>

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleUploadCalendarRef(e.dataTransfer.files?.[0] ?? null);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border border-dashed border-[#C4B7A0] bg-[#FAF8F5] px-4 py-4 text-center hover:border-[#0D3B66]"
                >
                  <Upload className="mx-auto h-5 w-5 text-[#0D3B66]" />
                  <div className="mt-1 font-semibold text-[#0D3B66]">
                    {uploadingRef ? 'Mengunggah file kalender...' : 'Klik atau seret PDF / Word (.docx) / PNG / JPEG kalender ke sini'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6E7A8A]">
                    Mendukung foto atau dokumen resmi Kaldik SMP Negeri 4 Kota Serang (tanpa format SVG).
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.png,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg"
                    onChange={(e) => void handleUploadCalendarRef(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </div>

                {activeCalendar.referenceFileName && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-[#0D3B66]">
                      {activeCalendar.referenceFileMime?.startsWith('image/') ? (
                        <FileImage className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                      ) : (
                        <Paperclip className="h-4 w-4 shrink-0 text-[#0D3B66]" />
                      )}
                      <span className="truncate">{activeCalendar.referenceFileName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOpenRefFile()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0D3B66] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <Eye className="h-3 w-3" />
                      <span>Lihat Dokumen</span>
                    </button>
                  </div>
                )}

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="font-semibold text-[#0D3B66]">
                      Salin Poin / Daftar Tanggal dari Dokumen Kaldik
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleExtractNotesToEvents()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C79A3A] bg-[#FEF6E2] px-2.5 py-1 text-[11px] font-semibold text-[#7A5A12]"
                    >
                      <ListChecks className="h-3 w-3" />
                      <span>Ekstrak Tanggal Otomatis</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={calExcerpt}
                    onChange={(e) => setCalExcerpt(e.target.value)}
                    placeholder={'Contoh:\n13-17 Juli 2026 MPLS & Diagnostik\n21-25 September 2026 STS Ganjil\n2026-12-18 Pembagian Rapor Sem 1'}
                    className="w-full rounded-xl border border-[#C4B7A0] p-2.5 text-xs"
                  />
                </div>
              </section>

              {/* Teaching Days & Semester Range */}
              <section className="space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-4 text-xs">
                <h2 className="font-display text-sm font-bold text-[#0D3B66]">
                  Pengaturan 1 Tahun Pelajaran (2 Semester)
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold text-[#4B586B]">Mulai Sem 1</label>
                    <input
                      type="date"
                      value={calSem1Start}
                      onChange={(e) => setCalSem1Start(e.target.value)}
                      className="font-mono-code w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#4B586B]">Akhir Sem 1</label>
                    <input
                      type="date"
                      value={calSem1End}
                      onChange={(e) => setCalSem1End(e.target.value)}
                      className="font-mono-code w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#4B586B]">Mulai Sem 2</label>
                    <input
                      type="date"
                      value={calSem2Start}
                      onChange={(e) => setCalSem2Start(e.target.value)}
                      className="font-mono-code w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#4B586B]">Akhir Sem 2</label>
                    <input
                      type="date"
                      value={calSem2End}
                      onChange={(e) => setCalSem2End(e.target.value)}
                      className="font-mono-code w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-semibold text-[#0D3B66]">
                    Hari Mengajar Bahasa Inggris ({calDays.length} pertemuan / minggu):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_OPTIONS.map((w) => {
                      const active = calDays.includes(w.id);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() =>
                            setCalDays((prev) =>
                              prev.includes(w.id)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== w.id)
                                  : prev
                                : [...prev, w.id]
                            )
                          }
                          className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${active
                              ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                              : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B]'
                            }`}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingCal}
                  onClick={() => void handleRegenerateFullYear()}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0D3B66] py-2 font-semibold text-white hover:bg-[#092B4C]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Susun Ulang Jadwal Efektif 1 Tahun</span>
                </button>
              </section>

              {/* Events / Holidays */}
              <section className="space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-4 text-xs">
                <h2 className="font-display text-sm font-bold text-[#0D3B66]">
                  Tanggal Libur &amp; Agenda Sekolah ({activeCalendar.events.length})
                </h2>
                <form onSubmit={handleAddEvent} className="space-y-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      className="font-mono-code rounded-lg border border-[#C4B7A0] bg-white px-2 py-1"
                    />
                    <input
                      type="date"
                      value={evEndDate}
                      onChange={(e) => setEvEndDate(e.target.value)}
                      title="Tanggal selesai (opsional)"
                      className="font-mono-code rounded-lg border border-[#C4B7A0] bg-white px-2 py-1"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Nama hari libur atau kegiatan (mis. STS Ganjil)"
                    className="w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      value={evCat}
                      onChange={(e) => setEvCat(e.target.value as CalendarEventDto['category'])}
                      className="min-w-0 flex-1 truncate rounded-lg border border-[#C4B7A0] bg-white px-2 py-1"
                    >
                      {Object.entries(EVENT_CATEGORY_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <label className="flex cursor-pointer items-center gap-1 text-[11px]">
                      <input
                        type="checkbox"
                        checked={evBlocks}
                        onChange={(e) => setEvBlocks(e.target.checked)}
                      />
                      <span>Libur KBM</span>
                    </label>
                    <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1 font-semibold text-white">
                      <Plus className="inline h-3 w-3" /> Tambah
                    </button>
                  </div>
                </form>

                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {activeCalendar.events.map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-2 rounded-xl border border-[#E2D9C8] px-3 py-2">
                      <div className="min-w-0">
                        <div className="font-mono-code text-[11px] font-bold text-[#0D3B66]">
                          {ev.date}{ev.endDate ? ` s.d. ${ev.endDate}` : ''}
                        </div>
                        <div className="font-medium text-[#1E293B]">{ev.title}</div>
                        <div className="text-[10px] text-[#6E7A8A]">
                          {EVENT_CATEGORY_LABELS[ev.category]} | {ev.blocksTeaching ? 'Menjeda jadwal KBM' : 'Tetap mengajar'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(ev.id)}
                        aria-label={`Hapus agenda ${ev.title}`}
                        className="shrink-0 cursor-pointer rounded-lg p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Column: 1-Year Schedule Entries linked to RPM (1 or multi-meeting) */}
            <div className="min-w-0 space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-4 sm:p-5 @4xl:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0D3B66]">
                    Jadwal Pertemuan Bahasa Inggris (1 Tahun / 2 Semester)
                  </h2>
                  <p className="text-xs text-[#4B586B]">
                    Atur apakah setiap RPM mencakup 1 pertemuan (ideal) atau beberapa pertemuan, lalu klik Buat RPM atau Buka RPM.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      { id: '1', label: `Sem 1 (${activeCalendar.stats.semester1Meetings})` },
                      { id: '2', label: `Sem 2 (${activeCalendar.stats.semester2Meetings})` },
                      { id: 'all', label: `Semua (${activeCalendar.stats.totalMeetings})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSemesterFilter(f.id)}
                      className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border px-3 py-1 font-semibold ${semesterFilter === f.id
                          ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                          : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B]'
                        }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[720px] space-y-2 overflow-y-auto pr-1">
                {visibleSlots.map((slot) => {
                  const linkedRpm = slot.rpmId ? rpms.find((r) => r.id === slot.rpmId) ?? null : null;
                  return (
                    <div
                      key={slot.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-[#0D3B66] px-2 py-0.5 text-[11px] font-bold text-white">
                            Sem {slot.semester} | Pekan {slot.weekNumber} | Pertemuan {slot.meetingNumber}
                          </span>
                          <span className="font-mono-code font-semibold text-[#7A5A12]">
                            {slot.dayLabel}, {slot.date}
                          </span>
                          {linkedRpm && (
                            <span className="inline-flex items-center whitespace-nowrap gap-1 rounded-full bg-[#EAF4EE] px-2 py-0.5 text-[11px] font-semibold text-[#2B593F]">
                              <FileText className="h-3 w-3" />
                              <span>Terhubung RPM</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={slot.topic}
                            onChange={(e) => void handleUpdateSlot(slot.id, { topic: e.target.value })}
                            placeholder="Isi topik pembelajaran untuk pertemuan ini..."
                            className="min-w-0 flex-1 basis-[200px] rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 font-medium text-[#0D3B66]"
                          />
                          <select
                            aria-label={`Durasi pertemuan ${slot.meetingNumber}`}
                            value={slot.meetingSpan}
                            onChange={(e) => void handleUpdateSlot(slot.id, { meetingSpan: Number(e.target.value) })}
                            className="rounded-lg border border-[#C4B7A0] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#4B586B]"
                          >
                            <option value={1}>1 Pertemuan (Ideal)</option>
                            <option value={2}>2 Pertemuan</option>
                            <option value={3}>3 Pertemuan</option>
                            <option value={4}>4 Pertemuan</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCreateOrOpenRpmForSlot(slot, activeCalendar)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold ${linkedRpm
                              ? 'border border-[#0D3B66] bg-white text-[#0D3B66] hover:bg-[#EBF3FA]'
                              : 'bg-[#0D3B66] text-white hover:bg-[#092B4C]'
                            }`}
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>{linkedRpm ? 'Buka RPM & LKM' : 'Buat RPM'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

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
                <h3 className="truncate font-display text-base font-bold text-[#0D3B66]">{previewRefDoc.title}</h3>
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
                  aria-label="Tutup pratinjau dokumen kalender"
                  className="cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="min-h-[380px] flex-1 overflow-auto bg-[#FAF8F5] p-4">
              {previewRefDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewRefDoc.url}
                  alt={previewRefDoc.filename}
                  className="mx-auto max-h-[72vh] rounded-xl border border-[#E2D9C8] object-contain bg-white"
                />
              ) : previewRefDoc.mimeType.includes('pdf') || previewRefDoc.filename.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={previewRefDoc.url}
                  title="Pratinjau Kalender Akademik PDF"
                  className="h-[72vh] w-full rounded-xl border border-[#E2D9C8] bg-white"
                />
              ) : (
                <div className="mx-auto max-w-xl rounded-2xl border border-[#E2D9C8] bg-white p-6 text-xs text-[#1E293B]">
                  <div className="font-bold text-[#0D3B66]">Lampiran Word (.docx): {previewRefDoc.filename}</div>
                  <p className="mt-1 text-[#4B586B]">
                    Klik tombol Unduh File di pojok kanan atas untuk membuka dokumen Word ini di Microsoft Word.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
