import { z } from 'zod';

export const CalendarWeekdaySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
export type CalendarWeekday = z.infer<typeof CalendarWeekdaySchema>;

export const CalendarEventCategorySchema = z.enum([
  'holiday',
  'exam',
  'school_event',
  'ramadan',
  'semester_break',
]);
export type CalendarEventCategory = z.infer<typeof CalendarEventCategorySchema>;

export const CalendarEventSchema = z.object({
  id: z.string().trim().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  title: z.string().trim().min(1).max(200),
  category: CalendarEventCategorySchema.default('holiday'),
  blocksTeaching: z.boolean().default(true),
  source: z.enum(['kaldik_serang', 'national_holiday', 'embedded_doc', 'manual']).default('manual'),
});
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

export const CalendarMeetingSlotSchema = z.object({
  id: z.string().trim().min(1).max(80),
  semester: z.enum(['1', '2']),
  meetingNumber: z.number().int().min(1).max(200),
  weekNumber: z.number().int().min(1).max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dayLabel: z.string().trim().min(1).max(32),
  topic: z.string().trim().max(240).optional().default(''),
  rpmId: z.string().uuid().nullable().optional().default(null),
  meetingSpan: z.number().int().min(1).max(12).optional().default(1),
  notes: z.string().trim().max(500).optional().default(''),
});
export type CalendarMeetingSlot = z.infer<typeof CalendarMeetingSlotSchema>;

export const CreateAcademicCalendarSchema = z.object({
  academicYearId: z.string().uuid().nullable().optional().default(null),
  title: z.string().trim().min(3).max(200),
  schoolName: z.string().trim().min(2).max(160).optional().default('SMP Negeri 4 Kota Serang'),
  subject: z.string().trim().min(2).max(80).optional().default('Bahasa Inggris'),
  gradeLevel: z.enum(['7', '8', '9']).optional().default('8'),
  meetingsPerWeek: z.number().int().min(1).max(6).optional().default(2),
  meetingDays: z.array(CalendarWeekdaySchema).min(1).max(6).optional().default(['mon', 'thu']),
  semester1Start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().default('2026-07-13'),
  semester1End: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().default('2026-12-18'),
  semester2Start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().default('2027-01-04'),
  semester2End: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().default('2027-06-18'),
  referenceFileId: z.string().uuid().nullable().optional().default(null),
  referenceFileName: z.string().trim().max(260).nullable().optional().default(null),
  referenceFileMime: z.string().trim().max(120).nullable().optional().default(null),
  referenceExcerpt: z.string().trim().max(20_000).optional().default(''),
  events: z.array(CalendarEventSchema).max(200).optional().default([]),
  scheduleEntries: z.array(CalendarMeetingSlotSchema).max(300).optional().default([]),
});

export const UpdateAcademicCalendarSchema = CreateAcademicCalendarSchema.partial().extend({
  regenerateSchedule: z.boolean().optional().default(false),
});

export const SMPN4_SERANG_2026_2027_EVENTS: CalendarEvent[] = [
  {
    id: 'serang-mpls-2026',
    date: '2026-07-13',
    endDate: '2026-07-17',
    title: 'MPLS & Asesmen Diagnostik Awal Tahun Ajaran 2026/2027',
    category: 'school_event',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-hutri-2026',
    date: '2026-08-17',
    endDate: null,
    title: 'Hari Kemerdekaan RI ke-81',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-maulid-2026',
    date: '2026-08-25',
    endDate: null,
    title: 'Maulid Nabi Muhammad SAW',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-sts1-2026',
    date: '2026-09-21',
    endDate: '2026-09-25',
    title: 'Sumatif Tengah Semester (STS) Ganjil',
    category: 'exam',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-sas1-2026',
    date: '2026-12-07',
    endDate: '2026-12-11',
    title: 'Sumatif Akhir Semester (SAS) Ganjil',
    category: 'exam',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-rapor1-2026',
    date: '2026-12-18',
    endDate: '2027-01-03',
    title: 'Pembagian Rapor & Libur Semester Ganjil',
    category: 'semester_break',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-ny-2027',
    date: '2027-01-01',
    endDate: null,
    title: 'Tahun Baru Masehi 2027',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-isra-2027',
    date: '2027-01-05',
    endDate: null,
    title: 'Isra Miraj Nabi Muhammad SAW',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-imlek-2027',
    date: '2027-02-06',
    endDate: null,
    title: 'Tahun Baru Imlek 2578',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-ramadan-2027',
    date: '2027-02-08',
    endDate: '2027-02-10',
    title: 'Libur Permulaan Puasa Ramadan 1448 H',
    category: 'ramadan',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-nyepi-2027',
    date: '2027-03-09',
    endDate: null,
    title: 'Hari Suci Nyepi Tahun Baru Saka 1949',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-idulfitri-2027',
    date: '2027-03-10',
    endDate: '2027-03-19',
    title: 'Perkiraan Libur Hari Raya Idulfitri 1448 H & Cuti Bersama',
    category: 'ramadan',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-sts2-2027',
    date: '2027-03-22',
    endDate: '2027-03-26',
    title: 'Sumatif Tengah Semester (STS) Genap',
    category: 'exam',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-wafat-2027',
    date: '2027-03-26',
    endDate: null,
    title: 'Wafat Yesus Kristus',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-buruh-2027',
    date: '2027-05-01',
    endDate: null,
    title: 'Hari Buruh Internasional',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-kenaikan-2027',
    date: '2027-05-06',
    endDate: null,
    title: 'Kenaikan Yesus Kristus',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-iduladha-2027',
    date: '2027-05-17',
    endDate: null,
    title: 'Hari Raya Iduladha 1448 H',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-waisak-2027',
    date: '2027-05-20',
    endDate: null,
    title: 'Hari Raya Waisak 2571 BE',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-pancasila-2027',
    date: '2027-06-01',
    endDate: null,
    title: 'Hari Lahir Pancasila',
    category: 'holiday',
    blocksTeaching: true,
    source: 'national_holiday',
  },
  {
    id: 'serang-sas2-2027',
    date: '2027-06-07',
    endDate: '2027-06-11',
    title: 'Sumatif Akhir Tahun (SAT / Kenaikan Kelas)',
    category: 'exam',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
  {
    id: 'serang-rapor2-2027',
    date: '2027-06-18',
    endDate: '2027-07-10',
    title: 'Pembagian Rapor & Libur Akhir Tahun Pelajaran',
    category: 'semester_break',
    blocksTeaching: true,
    source: 'kaldik_serang',
  },
];

export const INDONESIA_BUILTIN_HOLIDAYS_BY_YEAR: Record<number, CalendarEvent[]> = {
  2026: [
    { id: 'id-2026-01-01', date: '2026-01-01', endDate: null, title: 'Tahun Baru Masehi 2026', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2026-05-01', date: '2026-05-01', endDate: null, title: 'Hari Buruh Internasional', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2026-06-01', date: '2026-06-01', endDate: null, title: 'Hari Lahir Pancasila', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2026-08-17', date: '2026-08-17', endDate: null, title: 'Hari Kemerdekaan RI ke-81', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2026-08-25', date: '2026-08-25', endDate: null, title: 'Maulid Nabi Muhammad SAW', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2026-12-25', date: '2026-12-25', endDate: null, title: 'Hari Raya Natal', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
  ],
  2027: [
    { id: 'id-2027-01-01', date: '2027-01-01', endDate: null, title: 'Tahun Baru Masehi 2027', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-01-05', date: '2027-01-05', endDate: null, title: 'Isra Miraj Nabi Muhammad SAW', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-02-06', date: '2027-02-06', endDate: null, title: 'Tahun Baru Imlek 2578', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-03-09', date: '2027-03-09', endDate: null, title: 'Hari Suci Nyepi 1949', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-03-26', date: '2027-03-26', endDate: null, title: 'Wafat Yesus Kristus', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-05-01', date: '2027-05-01', endDate: null, title: 'Hari Buruh Internasional', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-05-06', date: '2027-05-06', endDate: null, title: 'Kenaikan Yesus Kristus', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-05-17', date: '2027-05-17', endDate: null, title: 'Hari Raya Iduladha 1448 H', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-05-20', date: '2027-05-20', endDate: null, title: 'Hari Raya Waisak 2571 BE', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-06-01', date: '2027-06-01', endDate: null, title: 'Hari Lahir Pancasila', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-08-17', date: '2027-08-17', endDate: null, title: 'Hari Kemerdekaan RI ke-82', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
    { id: 'id-2027-12-25', date: '2027-12-25', endDate: null, title: 'Hari Raya Natal', category: 'holiday', blocksTeaching: true, source: 'national_holiday' },
  ],
};

const WEEKDAY_TO_JS_DAY: Record<CalendarWeekday, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const JS_DAY_TO_ID_LABEL: Record<number, string> = {
  0: 'Minggu',
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
};

const DEFAULT_TOPICS_SEM1 = [
  'Descriptive Text: Historical Places in Banten',
  'Descriptive Text: Adjectives & Simple Present Practice',
  'Greeting Cards & Personal Wishes',
  'Recount Text: Memorable School Experience',
  'Recount Text: Regular & Irregular Past Tense',
  'Short Functional Text: Notice & Announcement',
  'Listening & Speaking: Asking and Giving Opinions',
  'Review & Evaluasi Materi Semester 1',
];

const DEFAULT_TOPICS_SEM2 = [
  'Narrative Text: Indonesian Folktales & Legends',
  'Narrative Text: Past Continuous & Moral Value',
  'Procedure Text: Indonesian Traditional Recipe',
  'Procedure Text: Imperatives & Action Verbs',
  'Comparison Degree: Describing Objects Around Us',
  'Song & Poem Appreciation: Expressing Feelings',
  'Project Presentation: Local Culture Showcase',
  'Review & Penguatan Materi Semester 2',
];

function parseIsoUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map((n) => Number(n));
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function formatUtcIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface CalendarStats {
  semester1Weeks: number;
  semester2Weeks: number;
  semester1Meetings: number;
  semester2Meetings: number;
  totalMeetings: number;
  blockedDaysCount: number;
}

export function computeCalendarStats(
  entries: CalendarMeetingSlot[],
  events: CalendarEvent[]
): CalendarStats {
  const sem1 = entries.filter((e) => e.semester === '1');
  const sem2 = entries.filter((e) => e.semester === '2');
  const semester1Weeks = new Set(sem1.map((e) => e.weekNumber)).size;
  const semester2Weeks = new Set(sem2.map((e) => e.weekNumber)).size;

  const blockedSet = new Set<string>();
  for (const ev of events) {
    if (!ev.blocksTeaching) continue;
    const start = parseIsoUtcDate(ev.date);
    const end = parseIsoUtcDate(ev.endDate || ev.date);
    for (let t = start.getTime(); t <= end.getTime() && blockedSet.size < 400; t += 86400_000) {
      blockedSet.add(formatUtcIsoDate(new Date(t)));
    }
  }

  return {
    semester1Weeks,
    semester2Weeks,
    semester1Meetings: sem1.length,
    semester2Meetings: sem2.length,
    totalMeetings: entries.length,
    blockedDaysCount: blockedSet.size,
  };
}

export function generateAnnualEnglishSchedule(params: {
  semester1Start: string;
  semester1End: string;
  semester2Start: string;
  semester2End: string;
  meetingDays: CalendarWeekday[];
  events: CalendarEvent[];
  existingEntries?: CalendarMeetingSlot[];
}): { entries: CalendarMeetingSlot[]; stats: CalendarStats } {
  const activeDayNums = new Set(params.meetingDays.map((d) => WEEKDAY_TO_JS_DAY[d]));
  const existingByDate = new Map((params.existingEntries ?? []).map((e) => [e.date, e]));

  const blockedDates = new Set<string>();
  for (const ev of params.events) {
    if (!ev.blocksTeaching) continue;
    const s = parseIsoUtcDate(ev.date);
    const e = parseIsoUtcDate(ev.endDate || ev.date);
    for (let t = s.getTime(); t <= e.getTime() && blockedDates.size < 400; t += 86400_000) {
      blockedDates.add(formatUtcIsoDate(new Date(t)));
    }
  }

  const walkSemester = (semester: '1' | '2', startIso: string, endIso: string, topicPool: string[]) => {
    const out: CalendarMeetingSlot[] = [];
    const start = parseIsoUtcDate(startIso);
    const end = parseIsoUtcDate(endIso);
    const seenWeeks = new Map<string, number>();
    let meetingCounter = 0;

    for (let t = start.getTime(); t <= end.getTime() && out.length < 150; t += 86400_000) {
      const cur = new Date(t);
      const dayNum = cur.getUTCDay();
      if (!activeDayNums.has(dayNum)) continue;

      const iso = formatUtcIsoDate(cur);
      if (blockedDates.has(iso)) continue;

      // Identify Monday-anchored week key
      const offsetToMon = (dayNum + 6) % 7;
      const mondayIso = formatUtcIsoDate(new Date(t - offsetToMon * 86400_000));
      let wk = seenWeeks.get(mondayIso);
      if (!wk) {
        wk = seenWeeks.size + 1;
        seenWeeks.set(mondayIso, wk);
      }

      meetingCounter++;
      const prev = existingByDate.get(iso);
      const suggestedTopic = topicPool[Math.min(topicPool.length - 1, Math.floor((wk - 1) / 2))] ?? '';
      out.push({
        id: prev?.id ?? `slot-s${semester}-${iso}`,
        semester,
        meetingNumber: meetingCounter,
        weekNumber: wk,
        date: iso,
        dayLabel: JS_DAY_TO_ID_LABEL[dayNum] ?? 'Hari KBM',
        topic: prev?.topic || suggestedTopic,
        rpmId: prev?.rpmId ?? null,
        meetingSpan: prev?.meetingSpan ?? 1,
        notes: prev?.notes ?? '',
      });
    }
    return out;
  };

  const entries = [
    ...walkSemester('1', params.semester1Start, params.semester1End, DEFAULT_TOPICS_SEM1),
    ...walkSemester('2', params.semester2Start, params.semester2End, DEFAULT_TOPICS_SEM2),
  ];

  return {
    entries,
    stats: computeCalendarStats(entries, params.events),
  };
}

const INDONESIAN_MONTHS: Record<string, string> = {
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

export function extractCalendarEventsFromText(rawText: string): CalendarEvent[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const events: CalendarEvent[] = [];
  const seenKeys = new Set<string>();

  for (let idx = 0; idx < lines.length && events.length < 100; idx++) {
    const line = lines[idx];

    const isoMatch = line.match(/\b(20\d{2}-\d{2}-\d{2})(?:\s*(?:s\.?d\.?|sampai|-)\s*(20\d{2}-\d{2}-\d{2}))?\b/i);
    if (isoMatch) {
      const date = isoMatch[1];
      const endDate = isoMatch[2] ?? null;
      const cleanTitle = line
        .replace(isoMatch[0], '')
        .replace(/^[\s:,-]+|[\s:,-]+$/g, '')
        .slice(0, 180) || 'Agenda Kalender Sekolah';
      const key = `${date}|${cleanTitle.toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const lower = cleanTitle.toLowerCase();
        const category: CalendarEventCategory = lower.includes('rapor') || lower.includes('libur semester')
          ? 'semester_break'
          : lower.includes('sumatif') || lower.includes('ujian') || lower.includes('sts') || lower.includes('sas') || lower.includes('pas')
            ? 'exam'
            : lower.includes('ramadan') || lower.includes('idul') || lower.includes('puasa')
              ? 'ramadan'
              : lower.includes('mpls')
                ? 'school_event'
                : 'holiday';
        events.push({
          id: `ext-${idx}-${date}`,
          date,
          endDate,
          title: cleanTitle,
          category,
          blocksTeaching: !lower.includes('pembinaan') && !lower.includes('non-blokir'),
          source: 'embedded_doc',
        });
      }
      continue;
    }

    const idMatch = line.match(
      /\b(\d{1,2})(?:\s*(?:s\.?d\.?|-)\s*(\d{1,2}))?\s+(januari|jan|februari|feb|maret|mar|april|apr|mei|juni|jun|juli|jul|agustus|agu|agt|september|sep|oktober|okt|november|nov|desember|des)\s+(20\d{2})\b/i
    );
    if (idMatch) {
      const day1 = String(Number(idMatch[1])).padStart(2, '0');
      const day2 = idMatch[2] ? String(Number(idMatch[2])).padStart(2, '0') : null;
      const month = INDONESIAN_MONTHS[idMatch[3].toLowerCase()];
      const year = idMatch[4];
      if (!month) continue;

      const date = `${year}-${month}-${day1}`;
      const endDate = day2 ? `${year}-${month}-${day2}` : null;
      const cleanTitle = line
        .replace(idMatch[0], '')
        .replace(/^[\s:,-]+|[\s:,-]+$/g, '')
        .slice(0, 180) || 'Agenda Kalender Sekolah';
      const key = `${date}|${cleanTitle.toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const lower = cleanTitle.toLowerCase();
        const category: CalendarEventCategory = lower.includes('rapor') || lower.includes('libur semester')
          ? 'semester_break'
          : lower.includes('sumatif') || lower.includes('ujian') || lower.includes('sts') || lower.includes('sas') || lower.includes('pas')
            ? 'exam'
            : lower.includes('ramadan') || lower.includes('idul') || lower.includes('puasa')
              ? 'ramadan'
              : lower.includes('mpls')
                ? 'school_event'
                : 'holiday';
        events.push({
          id: `ext-${idx}-${date}`,
          date,
          endDate,
          title: cleanTitle,
          category,
          blocksTeaching: true,
          source: 'embedded_doc',
        });
      }
    }
  }

  return events;
}
