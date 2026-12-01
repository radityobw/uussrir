import { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Layers,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  getAcademicCalendarIcsUrl,
  type AcademicCalendarItemDto,
  type CalendarEventDto,
  type CalendarMeetingSlotDto,
} from '../lib/api';

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const DAY_HEADERS_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

const DAY_NAMES_FULL = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export type GoogleCalViewMode = 'month' | 'week' | 'agenda' | 'year';

interface CalendarDayCell {
  iso: string;
  dayNum: number;
  inCurrentMonth: boolean;
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return { year: 2026, month: 6, day: 20 };
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function toIsoDate(year: number, month0: number, day: number): string {
  const d = new Date(Date.UTC(year, month0, day));
  return d.toISOString().slice(0, 10);
}

function addDaysIso(iso: string, delta: number): string {
  const { year, month, day } = parseIsoParts(iso);
  const d = new Date(Date.UTC(year, month, day + delta));
  return d.toISOString().slice(0, 10);
}

function formatIndonesianDateFull(iso: string): string {
  const { year, month, day } = parseIsoParts(iso);
  const d = new Date(Date.UTC(year, month, day));
  const dayName = DAY_NAMES_FULL[d.getUTCDay()];
  const monthName = MONTH_NAMES_ID[d.getUTCMonth()];
  return `${dayName}, ${d.getUTCDate()} ${monthName} ${d.getUTCFullYear()}`;
}

function getMondayStartIso(iso: string): string {
  const { year, month, day } = parseIsoParts(iso);
  const d = new Date(Date.UTC(year, month, day));
  const monOffset = (d.getUTCDay() + 6) % 7;
  return addDaysIso(iso, -monOffset);
}

function buildMonthGrid(year: number, month0: number): CalendarDayCell[] {
  const firstDow = (new Date(Date.UTC(year, month0, 1)).getUTCDay() + 6) % 7;
  const startCursor = new Date(Date.UTC(year, month0, 1 - firstDow));
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(startCursor.getTime() + i * 86400_000);
    cells.push({
      iso: cellDate.toISOString().slice(0, 10),
      dayNum: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === month0 && cellDate.getUTCFullYear() === year,
    });
  }
  return cells;
}

function doesEventCoverIso(ev: CalendarEventDto, iso: string): boolean {
  const end = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
  return iso >= ev.date && iso <= end;
}

function getEventPillClass(cat: CalendarEventDto['category']): string {
  if (cat === 'holiday' || cat === 'ramadan') {
    return 'bg-[#FDECEE] text-[#A61D2F] border-[#D65A71]/40';
  }
  if (cat === 'exam') {
    return 'bg-[#FEF6E2] text-[#7A5A12] border-[#C79A3A]/45';
  }
  return 'bg-[#EAF4EE] text-[#2B593F] border-[#5F8F72]/45';
}

function getEventDotColor(cat: CalendarEventDto['category']): string {
  if (cat === 'holiday' || cat === 'ramadan') return '#D65A71';
  if (cat === 'exam') return '#C79A3A';
  return '#5F8F72';
}

export function CalendarMonthWidget({
  calendar,
  variant = 'full',
  offlineMode = false,
  onSelectSlotRpm,
  onUpdateSlot,
  onAddEvent,
  onDeleteEvent,
  onMoveEvent,
  onOpenFullCalendar,
  onNotice,
}: {
  calendar: AcademicCalendarItemDto;
  variant?: 'full' | 'compact';
  offlineMode?: boolean;
  onSelectSlotRpm?: (slot: CalendarMeetingSlotDto, calendar: AcademicCalendarItemDto) => void;
  onUpdateSlot?: (slotId: string, patch: Partial<CalendarMeetingSlotDto>) => void | Promise<void>;
  onAddEvent?: (event: Omit<CalendarEventDto, 'id' | 'source'>) => void | Promise<void>;
  onDeleteEvent?: (eventId: string) => void | Promise<void>;
  onMoveEvent?: (eventId: string, nextStartIso: string, nextEndIso: string | null) => void | Promise<void>;
  onOpenFullCalendar?: () => void;
  onNotice?: (msg: string) => void;
}) {
  const defaultFocusIso = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    if (today >= calendar.semester1Start && today <= calendar.semester2End) {
      return today;
    }
    return calendar.scheduleEntries[0]?.date || calendar.semester1Start || '2026-07-20';
  }, [calendar.id, calendar.semester1Start, calendar.semester2End, calendar.scheduleEntries]);

  const initialParts = parseIsoParts(defaultFocusIso);
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month);
  const [selectedIso, setSelectedIso] = useState<string>(defaultFocusIso);
  const [viewMode, setViewMode] = useState<GoogleCalViewMode>('month');

  // Google Calendar "Kalender Saya" layer toggles
  const [showTeachingLayer, setShowTeachingLayer] = useState(true);
  const [showHolidayLayer, setShowHolidayLayer] = useState(true);
  const [showExamLayer, setShowExamLayer] = useState(true);
  const [showSchoolLayer, setShowSchoolLayer] = useState(true);

  // Quick-create event composer inside selected day detail / "+ Buat Agenda"
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickStart, setQuickStart] = useState(defaultFocusIso);
  const [quickEnd, setQuickEnd] = useState('');
  const [quickCat, setQuickCat] = useState<CalendarEventDto['category']>('school_event');
  const [quickBlocks, setQuickBlocks] = useState(true);
  const [savingQuick, setSavingQuick] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dragItem, setDragItem] = useState<{ kind: 'slot' | 'event'; id: string; origDate: string } | null>(null);
  const [dropTargetIso, setDropTargetIso] = useState<string | null>(null);

  useEffect(() => {
    const p = parseIsoParts(defaultFocusIso);
    setViewYear(p.year);
    setViewMonth(p.month);
    setSelectedIso(defaultFocusIso);
    setQuickStart(defaultFocusIso);
  }, [defaultFocusIso]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const slotByDate = useMemo(() => {
    const map = new Map<string, CalendarMeetingSlotDto>();
    for (const s of calendar.scheduleEntries) {
      if (trimmedQuery && !s.topic.toLowerCase().includes(trimmedQuery) && !`pertemuan ${s.meetingNumber}`.includes(trimmedQuery)) {
        continue;
      }
      map.set(s.date, s);
    }
    return map;
  }, [calendar.scheduleEntries, trimmedQuery]);

  const visibleEventsForIso = (iso: string): CalendarEventDto[] =>
    calendar.events.filter((ev) => {
      if (!doesEventCoverIso(ev, iso)) return false;
      if (trimmedQuery && !ev.title.toLowerCase().includes(trimmedQuery)) return false;
      if (ev.category === 'holiday' || ev.category === 'ramadan') return showHolidayLayer;
      if (ev.category === 'exam') return showExamLayer;
      return showSchoolLayer;
    });

  const handleDropOnDate = async (targetIso: string) => {
    const active = dragItem;
    setDragItem(null);
    setDropTargetIso(null);
    if (!active || active.origDate === targetIso) return;

    if (active.kind === 'slot' && onUpdateSlot) {
      const p = parseIsoParts(targetIso);
      const dayIdx = new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay();
      const dayLabel = DAY_NAMES_FULL[dayIdx];
      await onUpdateSlot(active.id, { date: targetIso, dayLabel });
      selectDateIso(targetIso);
      onNotice?.(`Jadwal pertemuan digeser ke ${dayLabel}, ${targetIso}.`);
      return;
    }

    if (active.kind === 'event' && onMoveEvent) {
      const ev = calendar.events.find((x) => x.id === active.id);
      if (!ev) return;
      const pOrig = parseIsoParts(ev.date);
      const pNext = parseIsoParts(targetIso);
      const origMs = Date.UTC(pOrig.year, pOrig.month, pOrig.day);
      const nextMs = Date.UTC(pNext.year, pNext.month, pNext.day);
      const diffDays = Math.round((nextMs - origMs) / 86400_000);
      const nextEnd = ev.endDate ? addDaysIso(ev.endDate, diffDays) : null;
      await onMoveEvent(ev.id, targetIso, nextEnd);
      selectDateIso(targetIso);
      onNotice?.(`Agenda "${ev.title}" dipindahkan ke ${targetIso}.`);
    }
  };

  const handleDownloadOfflineIcs = () => {
    const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Uus Teaching Workspace//SMP Negeri 4 Kota Serang//ID',
      ...calendar.scheduleEntries.flatMap((slot) => [
        'BEGIN:VEVENT',
        `UID:${slot.id}@uussrir.my.id`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${slot.date.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${addDaysIso(slot.date, 1).replace(/-/g, '')}`,
        `SUMMARY:${calendar.subject} P${slot.meetingNumber} - ${slot.topic}`,
        'END:VEVENT',
      ]),
      'END:VCALENDAR',
    ];
    const blob = new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kalender-akademik-uussrir.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  };

  const selectDateIso = (iso: string) => {
    const p = parseIsoParts(iso);
    setSelectedIso(iso);
    setQuickStart(iso);
    setViewYear(p.year);
    setViewMonth(p.month);
  };

  const jumpTodayOrStart = () => {
    const today = new Date().toISOString().slice(0, 10);
    const target =
      today >= calendar.semester1Start && today <= calendar.semester2End
        ? today
        : calendar.scheduleEntries[0]?.date || calendar.semester1Start;
    selectDateIso(target);
  };

  const monthCells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const weekMonday = useMemo(() => getMondayStartIso(selectedIso), [selectedIso]);
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(weekMonday, i)),
    [weekMonday]
  );

  // 12-month array starting from semester1Start month (typically Juli 2026 -> Juni 2027)
  const academicYearMonths = useMemo(() => {
    const startParts = parseIsoParts(calendar.semester1Start || '2026-07-13');
    return Array.from({ length: 12 }, (_, idx) => {
      const d = new Date(Date.UTC(startParts.year, startParts.month + idx, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }, [calendar.semester1Start]);

  const agendaItems = useMemo(() => {
    const dateSet = new Set<string>();
    if (showTeachingLayer) {
      for (const s of calendar.scheduleEntries) {
        const p = parseIsoParts(s.date);
        if (p.year === viewYear && p.month === viewMonth) dateSet.add(s.date);
      }
    }
    const monthStart = toIsoDate(viewYear, viewMonth, 1);
    const monthEnd = toIsoDate(viewYear, viewMonth + 1, 0);
    for (const ev of calendar.events) {
      const isHol = ev.category === 'holiday' || ev.category === 'ramadan';
      const isExam = ev.category === 'exam';
      if (isHol && !showHolidayLayer) continue;
      if (isExam && !showExamLayer) continue;
      if (!isHol && !isExam && !showSchoolLayer) continue;
      const evEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      if (evEnd >= monthStart && ev.date <= monthEnd) {
        const clampedStart = ev.date < monthStart ? monthStart : ev.date;
        dateSet.add(clampedStart);
      }
    }
    return Array.from(dateSet).sort();
  }, [calendar.scheduleEntries, calendar.events, viewYear, viewMonth, showTeachingLayer, showHolidayLayer, showExamLayer, showSchoolLayer]);

  const selectedSlot = showTeachingLayer ? slotByDate.get(selectedIso) ?? null : null;
  const selectedEvents = visibleEventsForIso(selectedIso);
  const todayIso = new Date().toISOString().slice(0, 10);

  const handleSubmitQuickEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddEvent || !quickTitle.trim()) return;
    setSavingQuick(true);
    try {
      await onAddEvent({
        date: quickStart,
        endDate: quickEnd && quickEnd >= quickStart ? quickEnd : null,
        title: quickTitle.trim(),
        category: quickCat,
        blocksTeaching: quickBlocks,
      });
      setQuickTitle('');
      setQuickEnd('');
      setShowQuickCreate(false);
    } finally {
      setSavingQuick(false);
    }
  };

  if (variant === 'compact') {
    return (
      <div className="space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <CalendarIcon className="h-4 w-4 text-[#0D3B66]" />
            <h2 className="font-display text-sm font-bold text-[#0D3B66]">
              {MONTH_NAMES_ID[viewMonth]} {viewYear}
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={jumpTodayOrStart}
              className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#F6E8D2]"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="cursor-pointer rounded-full p-1 text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan berikutnya"
              className="cursor-pointer rounded-full p-1 text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-[#6E7A8A]">
          {DAY_HEADERS_SHORT.map((d) => (
            <div key={d} className="py-0.5">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {monthCells.map((cell) => {
            const slot = slotByDate.get(cell.iso);
            const evs = visibleEventsForIso(cell.iso);
            const isSelected = cell.iso === selectedIso;
            const isToday = cell.iso === todayIso;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedIso(cell.iso)}
                className={`flex h-9 cursor-pointer flex-col items-center justify-center rounded-lg border text-[11px] transition-colors ${isSelected
                    ? 'border-[#0D3B66] bg-[#0D3B66] font-bold text-white'
                    : isToday
                      ? 'border-[#C79A3A] bg-[#FEF6E2] font-bold text-[#0D3B66]'
                      : cell.inCurrentMonth
                        ? 'border-transparent bg-[#FAF8F5] text-[#1E293B] hover:border-[#C4B7A0]'
                        : 'border-transparent text-[#94A3B8] hover:bg-[#FAF8F5]'
                  }`}
              >
                <span>{cell.dayNum}</span>
                <span className="mt-0.5 flex gap-0.5">
                  {slot && (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: isSelected ? '#FFFFFF' : slot.rpmId ? '#5F8F72' : '#0D3B66' }}
                    />
                  )}
                  {evs.slice(0, 2).map((ev) => (
                    <span
                      key={ev.id}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: isSelected ? '#F6E8D2' : getEventDotColor(ev.category) }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3 text-xs">
          <div className="font-semibold text-[#0D3B66]">{formatIndonesianDateFull(selectedIso)}</div>
          {!selectedSlot && selectedEvents.length === 0 ? (
            <p className="mt-1 text-[11px] text-[#6E7A8A]">Tidak ada jadwal Bahasa Inggris atau agenda pada tanggal ini.</p>
          ) : (
            <div className="mt-1.5 space-y-1.5">
              {selectedSlot && (
                <div className="rounded-lg border border-[#0D3B66]/20 bg-white px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#0D3B66]">
                    <span>Pertemuan {selectedSlot.meetingNumber} (Sem {selectedSlot.semester})</span>
                    {selectedSlot.rpmId && (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2 py-0.5 text-[10px] text-[#2B593F]">Siap RPM</span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#4B586B]">
                    {selectedSlot.topic || 'Belum ada topik pertemuan'}
                  </div>
                </div>
              )}
              {selectedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${getEventPillClass(ev.category)}`}
                >
                  {ev.title}
                </div>
              ))}
            </div>
          )}
        </div>

        {onOpenFullCalendar && (
          <button
            type="button"
            onClick={onOpenFullCalendar}
            className="w-full cursor-pointer rounded-xl border border-[#0D3B66] bg-[#EBF3FA]/60 px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#EBF3FA]"
          >
            Buka Kalender Lengkap
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-[#E2D9C8] bg-white p-4 sm:p-5">
      {/* Top Google Calendar Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D9C8] pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {onAddEvent && (
            <button
              type="button"
              onClick={() => {
                setQuickStart(selectedIso);
                setShowQuickCreate((v) => !v);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E2D9C8] bg-white px-4 py-2 text-xs font-bold text-[#0D3B66] shadow-xs hover:bg-[#FAF8F5]"
            >
              <CalendarPlus className="h-4 w-4 text-[#C79A3A]" />
              <span>+ Buat Agenda</span>
            </button>
          )}
          <button
            type="button"
            onClick={jumpTodayOrStart}
            className="cursor-pointer rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F6E8D2]"
          >
            Hari Ini
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'week') selectDateIso(addDaysIso(selectedIso, -7));
                else shiftMonth(-1);
              }}
              aria-label="Periode sebelumnya"
              className="cursor-pointer rounded-full p-1.5 text-[#0D3B66] hover:bg-[#FAF8F5]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'week') selectDateIso(addDaysIso(selectedIso, 7));
                else shiftMonth(1);
              }}
              aria-label="Periode berikutnya"
              className="cursor-pointer rounded-full p-1.5 text-[#0D3B66] hover:bg-[#FAF8F5]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <h2 className="font-display text-lg font-bold text-[#0D3B66]">
            {viewMode === 'year'
              ? 'Kalender Akademik 1 Tahun (12 Bulan)'
              : `${MONTH_NAMES_ID[viewMonth]} ${viewYear}`}
          </h2>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                selectDateIso(calendar.semester1Start || '2026-07-13');
                if (viewMode === 'year') setViewMode('month');
              }}
              className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#4B586B] hover:text-[#0D3B66]"
            >
              Sem 1 (Jul)
            </button>
            <button
              type="button"
              onClick={() => {
                selectDateIso(calendar.semester2Start || '2027-01-04');
                if (viewMode === 'year') setViewMode('month');
              }}
              className="inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#4B586B] hover:text-[#0D3B66]"
            >
              Sem 2 (Jan)
            </button>
          </div>
        </div>

        {/* Google Calendar Search, .ics Export & View Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex min-w-0 items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#6E7A8A]" />
            <input
              type="text"
              aria-label="Cari jadwal atau libur"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari topik atau libur..."
              className="w-44 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-1.5 pl-8 pr-6 text-xs text-[#0D3B66] focus:border-[#0D3B66] focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian kalender"
                className="absolute right-1.5 cursor-pointer rounded-full p-0.5 text-[#6E7A8A] hover:text-[#0D3B66]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {offlineMode ? (
            <button
              type="button"
              onClick={handleDownloadOfflineIcs}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#5F8F72]/50 bg-[#EAF4EE] px-2.5 py-1.5 text-xs font-semibold text-[#2B593F]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor (.ics)</span>
            </button>
          ) : (
            <a
              href={getAcademicCalendarIcsUrl(calendar.id)}
              download
              className="inline-flex items-center gap-1 rounded-xl border border-[#5F8F72]/50 bg-[#EAF4EE] px-2.5 py-1.5 text-xs font-semibold text-[#2B593F]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor (.ics)</span>
            </a>
          )}

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-1 text-xs">
            {(
              [
                { id: 'month', label: 'Bulan' },
                { id: 'week', label: 'Minggu' },
                { id: 'agenda', label: 'Agenda' },
                { id: 'year', label: 'Tahun' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold ${viewMode === mode.id ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66] hover:bg-white'
                  }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Google Calendar 2-Column Workspace */}
      <div className="mt-4 grid gap-4 @4xl:grid-cols-12">
        {/* Left Sidebar: Mini Month Picker + Kalender Saya Layers */}
        <aside className="min-w-0 space-y-4 @4xl:col-span-3">
          {/* Mini Month Navigator */}
          <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#0D3B66]">
              <span>
                {MONTH_NAMES_ID[viewMonth]} {viewYear}
              </span>
              <div className="flex gap-0.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Mini kalender bulan lalu"
                  className="cursor-pointer rounded p-0.5 hover:bg-white"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Mini kalender bulan depan"
                  className="cursor-pointer rounded p-0.5 hover:bg-white"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-[#6E7A8A]">
              {DAY_HEADERS_SHORT.map((d) => (
                <div key={d}>{d[0]}</div>
              ))}
              {monthCells.map((cell) => {
                const isSel = cell.iso === selectedIso;
                const hasSlot = showTeachingLayer && slotByDate.has(cell.iso);
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => selectDateIso(cell.iso)}
                    className={`flex h-6 cursor-pointer items-center justify-center rounded-full text-[11px] ${isSel
                        ? 'bg-[#0D3B66] font-bold text-white'
                        : hasSlot
                          ? 'bg-[#EBF3FA] font-bold text-[#0D3B66]'
                          : cell.inCurrentMonth
                            ? 'text-[#1E293B] hover:bg-white'
                            : 'text-[#94A3B8]'
                      }`}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kalender Saya Layer Filters */}
          <div className="rounded-xl border border-[#E2D9C8] bg-white p-3 text-xs">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-[#0D3B66]">
              <Layers className="h-3.5 w-3.5 text-[#C79A3A]" />
              <span>Kalender Saya</span>
            </div>
            <div className="space-y-2 text-[11px]">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showTeachingLayer}
                  onChange={(e) => setShowTeachingLayer(e.target.checked)}
                />
                <span className="h-2.5 w-2.5 shrink-0 rounded-xs bg-[#0D3B66]" />
                <span className="font-medium text-[#1E293B]">Pertemuan Bahasa Inggris (2x/mgg)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showHolidayLayer}
                  onChange={(e) => setShowHolidayLayer(e.target.checked)}
                />
                <span className="h-2.5 w-2.5 shrink-0 rounded-xs bg-[#D65A71]" />
                <span className="font-medium text-[#1E293B]">Hari Libur &amp; Ramadan</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showExamLayer}
                  onChange={(e) => setShowExamLayer(e.target.checked)}
                />
                <span className="h-2.5 w-2.5 shrink-0 rounded-xs bg-[#C79A3A]" />
                <span className="font-medium text-[#1E293B]">Penilaian / Ujian (STS/SAS)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={showSchoolLayer}
                  onChange={(e) => setShowSchoolLayer(e.target.checked)}
                />
                <span className="h-2.5 w-2.5 shrink-0 rounded-xs bg-[#5F8F72]" />
                <span className="font-medium text-[#1E293B]">Agenda Sekolah &amp; RPM Tertaut</span>
              </label>
            </div>
          </div>

          {/* Selected Date Google Calendar Popover / Inspector Card */}
          <div className="overflow-hidden rounded-xl border border-[#C4B7A0] bg-white shadow-xs">
            <div className="h-1.5 bg-[#0D3B66]" />
            <div className="space-y-3 p-3.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E7A8A]">Detail Tanggal Dipilih</div>
                  <div className="font-display text-sm font-bold text-[#0D3B66]">
                    {formatIndonesianDateFull(selectedIso)}
                  </div>
                </div>
                {onAddEvent && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickStart(selectedIso);
                      setShowQuickCreate((v) => !v);
                    }}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#0D3B66]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Agenda</span>
                  </button>
                )}
              </div>

              {showQuickCreate && onAddEvent && (
                <form onSubmit={handleSubmitQuickEvent} className="space-y-2 rounded-xl border border-[#0D3B66]/25 bg-[#FAF8F5] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#0D3B66]">Tambah Agenda di Kalender</span>
                    <button
                      type="button"
                      onClick={() => setShowQuickCreate(false)}
                      aria-label="Tutup form agenda"
                      className="cursor-pointer rounded p-0.5 text-[#4B586B]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Judul agenda atau libur..."
                    className="w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="date"
                      value={quickStart}
                      onChange={(e) => setQuickStart(e.target.value)}
                      className="font-mono-code rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-[11px]"
                    />
                    <input
                      type="date"
                      value={quickEnd}
                      onChange={(e) => setQuickEnd(e.target.value)}
                      title="Tanggal selesai (opsional)"
                      className="font-mono-code rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-[11px]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      value={quickCat}
                      onChange={(e) => setQuickCat(e.target.value as CalendarEventDto['category'])}
                      className="min-w-0 flex-1 truncate rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="holiday">Hari Libur Nasional</option>
                      <option value="exam">Penilaian / Ujian (STS/SAS)</option>
                      <option value="school_event">Agenda Sekolah (MPLS/Kegiatan)</option>
                      <option value="ramadan">Libur Ramadan / Idulfitri</option>
                      <option value="semester_break">Rapor &amp; Libur Semester</option>
                    </select>
                    <label className="flex cursor-pointer items-center gap-1 text-[11px]">
                      <input
                        type="checkbox"
                        checked={quickBlocks}
                        onChange={(e) => setQuickBlocks(e.target.checked)}
                      />
                      <span>Libur KBM</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingQuick}
                    className="w-full cursor-pointer rounded-lg bg-[#0D3B66] py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {savingQuick ? 'Menyimpan...' : 'Simpan & Sesuaikan Jadwal'}
                  </button>
                </form>
              )}

              {selectedSlot && (
                <div className="space-y-2 rounded-xl border border-[#0D3B66]/20 bg-[#EBF3FA]/50 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="rounded bg-[#0D3B66] px-2 py-0.5 text-[10px] font-bold text-white">
                      Pertemuan {selectedSlot.meetingNumber} (Sem {selectedSlot.semester} | Pekan {selectedSlot.weekNumber})
                    </span>
                    {selectedSlot.rpmId && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#2B593F]">
                        <CheckCircle2 className="h-3 w-3" />
                        RPM Terhubung
                      </span>
                    )}
                  </div>
                  {onUpdateSlot ? (
                    <>
                      <input
                        type="text"
                        value={selectedSlot.topic}
                        onChange={(e) => void onUpdateSlot(selectedSlot.id, { topic: e.target.value })}
                        placeholder="Topik pertemuan Bahasa Inggris..."
                        className="w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66]"
                      />
                      <select
                        aria-label="Cakupan pertemuan di slot terpilih"
                        value={selectedSlot.meetingSpan}
                        onChange={(e) => void onUpdateSlot(selectedSlot.id, { meetingSpan: Number(e.target.value) })}
                        className="w-full rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-[11px] text-[#4B586B]"
                      >
                        <option value={1}>1 Pertemuan (Ideal)</option>
                        <option value={2}>2 Pertemuan</option>
                        <option value={3}>3 Pertemuan</option>
                        <option value={4}>4 Pertemuan</option>
                      </select>
                    </>
                  ) : (
                    <p className="text-xs font-semibold text-[#0D3B66]">{selectedSlot.topic}</p>
                  )}
                  {onSelectSlotRpm && (
                    <button
                      type="button"
                      onClick={() => onSelectSlotRpm(selectedSlot, calendar)}
                      className="w-full cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                    >
                      <FileText className="mr-1 inline h-3.5 w-3.5" />
                      {selectedSlot.rpmId ? 'Buka RPM & LKM Pertemuan Ini' : 'Buat RPM & LKM Pertemuan Ini'}
                    </button>
                  )}
                </div>
              )}

              {selectedEvents.length > 0 && (
                <div className="space-y-1.5">
                  {selectedEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${getEventPillClass(ev.category)}`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold">{ev.title}</div>
                        <div className="text-[10px] opacity-80">
                          {ev.blocksTeaching ? 'Tidak ada KBM reguler' : 'KBM tetap berjalan'}
                        </div>
                      </div>
                      {onDeleteEvent && (
                        <button
                          type="button"
                          onClick={() => void onDeleteEvent(ev.id)}
                          aria-label={`Hapus ${ev.title}`}
                          className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-white/60"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {!selectedSlot && selectedEvents.length === 0 && (
                <p className="text-[11px] text-[#6E7A8A]">
                  Belum ada pertemuan atau agenda sekolah pada tanggal ini.
                </p>
              )}
            </div>
          </div>
        </aside>

        {/* Right Main Grid Canvas */}
        <div className="min-w-0 @4xl:col-span-9">
          {viewMode === 'month' && (
            <div className="overflow-hidden rounded-xl border border-[#E2D9C8]">
              <div className="grid grid-cols-7 border-b border-[#E2D9C8] bg-[#FAF8F5] text-center text-[11px] font-bold uppercase text-[#4B586B]">
                {DAY_HEADERS_SHORT.map((d) => (
                  <div key={d} className="border-r border-[#E2D9C8] py-2 last:border-r-0">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthCells.map((cell) => {
                  const slot = showTeachingLayer ? slotByDate.get(cell.iso) : undefined;
                  const evs = visibleEventsForIso(cell.iso);
                  const isSel = cell.iso === selectedIso;
                  const isToday = cell.iso === todayIso;
                  const totalItems = (slot ? 1 : 0) + evs.length;
                  const maxEventPills = slot ? 1 : 2;
                  const overflowCount = Math.max(0, totalItems - (slot ? 1 : 0) - maxEventPills);

                  return (
                    <div
                      key={cell.iso}
                      role="button"
                      tabIndex={0}
                      onClick={() => selectDateIso(cell.iso)}
                      onDragOver={(e) => {
                        if (!dragItem) return;
                        e.preventDefault();
                        if (dropTargetIso !== cell.iso) setDropTargetIso(cell.iso);
                      }}
                      onDragLeave={() => {
                        if (dropTargetIso === cell.iso) setDropTargetIso(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        void handleDropOnDate(cell.iso);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectDateIso(cell.iso);
                        }
                      }}
                      className={`min-h-[86px] min-w-0 cursor-pointer border-b border-r border-[#E2D9C8] p-1.5 text-left transition-colors ${dropTargetIso === cell.iso
                          ? 'bg-[#FEF6E2] ring-2 ring-inset ring-[#C79A3A]'
                          : isSel
                            ? 'bg-[#EBF3FA]/70 ring-2 ring-inset ring-[#0D3B66]'
                            : cell.inCurrentMonth
                              ? 'bg-white hover:bg-[#FAF8F5]'
                              : 'bg-[#FAF8F5]/60 text-[#94A3B8] hover:bg-[#FAF8F5]'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${isSel
                              ? 'bg-[#0D3B66] text-white'
                              : isToday
                                ? 'bg-[#C79A3A] text-white'
                                : cell.inCurrentMonth
                                  ? 'text-[#0D3B66]'
                                  : 'text-[#94A3B8]'
                            }`}
                        >
                          {cell.dayNum}
                        </span>
                        {slot && (
                          <span className="font-mono-code text-[10px] font-semibold text-[#6E7A8A]">
                            P{slot.meetingNumber}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 space-y-1">
                        {slot && (
                          <div
                            draggable={Boolean(onUpdateSlot)}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.setData('text/plain', slot.id);
                              setDragItem({ kind: 'slot', id: slot.id, origDate: slot.date });
                            }}
                            onDragEnd={() => {
                              setDragItem(null);
                              setDropTargetIso(null);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectDateIso(cell.iso);
                            }}
                            title={`${slot.topic} (seret ke tanggal lain untuk menggeser)`}
                            className={`truncate rounded px-1.5 py-0.5 text-[10px] font-semibold ${onUpdateSlot ? 'cursor-grab active:cursor-grabbing' : ''
                              } ${slot.rpmId
                                ? 'border border-[#5F8F72]/50 bg-[#EAF4EE] text-[#2B593F]'
                                : 'bg-[#0D3B66] text-white'
                              }`}
                          >
                            {slot.topic || `Pertemuan ${slot.meetingNumber}`}
                          </div>
                        )}
                        {evs.slice(0, maxEventPills).map((ev) => (
                          <div
                            key={ev.id}
                            draggable={Boolean(onMoveEvent)}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.setData('text/plain', ev.id);
                              setDragItem({ kind: 'event', id: ev.id, origDate: ev.date });
                            }}
                            onDragEnd={() => {
                              setDragItem(null);
                              setDropTargetIso(null);
                            }}
                            title={`${ev.title} (seret ke tanggal lain untuk memindah)`}
                            className={`truncate rounded border px-1.5 py-0.5 text-[10px] font-semibold ${onMoveEvent ? 'cursor-grab active:cursor-grabbing' : ''
                              } ${getEventPillClass(ev.category)}`}
                          >
                            {ev.title}
                          </div>
                        ))}
                        {overflowCount > 0 && (
                          <div className="px-1 text-[10px] font-bold text-[#4B586B]">+{overflowCount} lainnya</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'week' && (
            <div className="overflow-hidden rounded-xl border border-[#E2D9C8]">
              <div className="grid grid-cols-7 border-b border-[#E2D9C8] bg-[#FAF8F5] text-center">
                {weekDates.map((iso, idx) => {
                  const p = parseIsoParts(iso);
                  const isSel = iso === selectedIso;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => selectDateIso(iso)}
                      className={`cursor-pointer border-r border-[#E2D9C8] py-2.5 last:border-r-0 ${isSel ? 'bg-[#EBF3FA]' : 'hover:bg-white'
                        }`}
                    >
                      <div className="text-[10px] font-bold uppercase text-[#6E7A8A]">{DAY_HEADERS_SHORT[idx]}</div>
                      <div
                        className={`mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${isSel ? 'bg-[#0D3B66] text-white' : 'text-[#0D3B66]'
                          }`}
                      >
                        {p.day}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid min-h-[300px] grid-cols-1 divide-y divide-[#E2D9C8] @2xl:grid-cols-7 @2xl:divide-x @2xl:divide-y-0">
                {weekDates.map((iso) => {
                  const slot = showTeachingLayer ? slotByDate.get(iso) : undefined;
                  const evs = visibleEventsForIso(iso);
                  return (
                    <div
                      key={iso}
                      onClick={() => selectDateIso(iso)}
                      onDragOver={(e) => {
                        if (!dragItem) return;
                        e.preventDefault();
                        if (dropTargetIso !== iso) setDropTargetIso(iso);
                      }}
                      onDragLeave={() => {
                        if (dropTargetIso === iso) setDropTargetIso(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        void handleDropOnDate(iso);
                      }}
                      className={`min-w-0 cursor-pointer space-y-2 p-2.5 ${dropTargetIso === iso
                          ? 'bg-[#FEF6E2]'
                          : iso === selectedIso
                            ? 'bg-[#EBF3FA]/45'
                            : 'bg-white'
                        }`}
                    >
                      {evs.map((ev) => (
                        <div
                          key={ev.id}
                          draggable={Boolean(onMoveEvent)}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.setData('text/plain', ev.id);
                            setDragItem({ kind: 'event', id: ev.id, origDate: ev.date });
                          }}
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${onMoveEvent ? 'cursor-grab' : ''
                            } ${getEventPillClass(ev.category)}`}
                        >
                          {ev.title}
                        </div>
                      ))}

                      {slot ? (
                        <div
                          draggable={Boolean(onUpdateSlot)}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.setData('text/plain', slot.id);
                            setDragItem({ kind: 'slot', id: slot.id, origDate: slot.date });
                          }}
                          className={`space-y-1.5 rounded-xl border border-[#0D3B66]/25 bg-[#0D3B66] p-2.5 text-white shadow-xs ${onUpdateSlot ? 'cursor-grab' : ''
                            }`}
                        >
                          <div className="flex items-center gap-1 text-[10px] font-bold text-[#F6E8D2]">
                            <Clock className="h-3 w-3" />
                            <span>2 JP (80 mnt)</span>
                          </div>
                          <div className="text-xs font-bold leading-snug">
                            P{slot.meetingNumber}: {slot.topic || 'Bahasa Inggris'}
                          </div>
                          <div className="text-[10px] text-[#EBF3FA]">
                            Cakupan: {slot.meetingSpan} Pertemuan
                          </div>
                          {onSelectSlotRpm && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectSlotRpm(slot, calendar);
                              }}
                              className="mt-1 w-full cursor-pointer rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-[#0D3B66] hover:bg-[#F6E8D2]"
                            >
                              {slot.rpmId ? 'Buka RPM & LKM' : 'Buat RPM'}
                            </button>
                          )}
                        </div>
                      ) : (
                        evs.length === 0 && (
                          <div className="pt-4 text-center text-[11px] text-[#94A3B8]">Kosong</div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'agenda' && (
            <div className="space-y-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
              {agendaItems.length === 0 ? (
                <div className="rounded-2xl bg-white p-6 text-center text-xs text-[#6E7A8A]">
                  Tidak ada jadwal pertemuan atau agenda di bulan {MONTH_NAMES_ID[viewMonth]} {viewYear}.
                </div>
              ) : (
                agendaItems.map((iso) => {
                  const slot = showTeachingLayer ? slotByDate.get(iso) : undefined;
                  const evs = visibleEventsForIso(iso);
                  return (
                    <div
                      key={iso}
                      onClick={() => selectDateIso(iso)}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-white p-3 text-xs hover:border-[#0D3B66]"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-[#0D3B66]">{formatIndonesianDateFull(iso)}</div>
                        {slot && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#0D3B66] px-2 py-0.5 text-[10px] font-bold text-white">
                              Sem {slot.semester} | Pertemuan {slot.meetingNumber}
                            </span>
                            <span className="font-semibold text-[#1E293B]">{slot.topic}</span>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {evs.map((ev) => (
                            <span
                              key={ev.id}
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getEventPillClass(ev.category)}`}
                            >
                              {ev.title}
                            </span>
                          ))}
                        </div>
                      </div>
                      {slot && onSelectSlotRpm && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectSlotRpm(slot, calendar);
                          }}
                          className="shrink-0 cursor-pointer rounded-xl bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {slot.rpmId ? 'Buka RPM & LKM' : 'Buat RPM'}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {viewMode === 'year' && (
            <div className="grid gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
              {academicYearMonths.map((ym) => {
                const cells = buildMonthGrid(ym.year, ym.month);
                return (
                  <div key={`${ym.year}-${ym.month}`} className="rounded-xl border border-[#E2D9C8] bg-white p-3">
                    <div className="mb-1.5 font-display text-xs font-bold text-[#0D3B66]">
                      {MONTH_NAMES_ID[ym.month]} {ym.year}
                    </div>
                    <div className="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-[#6E7A8A]">
                      {DAY_HEADERS_SHORT.map((d) => (
                        <div key={d}>{d[0]}</div>
                      ))}
                      {cells.map((c) => {
                        const hasSlot = showTeachingLayer && slotByDate.has(c.iso);
                        const evs = visibleEventsForIso(c.iso);
                        const hasHol = evs.some((ev) => ev.blocksTeaching);
                        return (
                          <button
                            key={c.iso}
                            type="button"
                            onClick={() => {
                              selectDateIso(c.iso);
                              setViewMode('month');
                            }}
                            title={formatIndonesianDateFull(c.iso)}
                            className={`flex h-5 cursor-pointer items-center justify-center rounded text-[10px] ${!c.inCurrentMonth
                                ? 'text-[#CBD5E1]'
                                : hasHol
                                  ? 'bg-[#FDECEE] font-bold text-[#A61D2F]'
                                  : hasSlot
                                    ? 'bg-[#0D3B66] font-bold text-white'
                                    : 'text-[#1E293B] hover:bg-[#FAF8F5]'
                              }`}
                          >
                            {c.dayNum}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
