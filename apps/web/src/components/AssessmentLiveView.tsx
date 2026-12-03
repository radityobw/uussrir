import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Folder,
  FolderInput,
  GripVertical,
  Lock,
  Monitor,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  ShieldCheck,
  Trash2,
  Unlock,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  buildShuffledWordTiles,
  encodeMatchingOptions,
  InteractiveQuestionInput,
} from './InteractiveQuestionWidgets';
import {
  EXPLORER_DRAG_MIME,
  ExplorerBreadcrumbBar,
  ExplorerFolderSidebar,
  ExplorerMoveModal,
  getDescendantFolderIds,
  getFolderPathLabel,
  type ExplorerDragPayload,
} from './FileExplorerKit';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';
import { TabTransition } from './MotionMicro';
import { HoldButton, ScrubField } from './WorkspaceMicro';
import { generateQrMatrix } from '../lib/qr-svg';
import { useEscapeKey } from '../lib/useEscapeKey';
import { openConfirmDialog, showToast } from '../lib/workspace-feedback';
import {
  accommodateAttemptApi,
  controlLiveSessionApi,
  createAssessmentApi,
  createFolderApi,
  createLiveSessionApi,
  getAssessmentDetailApi,
  getLiveSnapshotApi,
  listAcademicYearsApi,
  listAssessmentsApi,
  listClassesApi,
  listFoldersApi,
  listLiveSessionsApi,
  publishAssessmentApi,
  softDeleteAssessmentApi,
  softDeleteFolderApi,
  toLocalClickableUrl,
  updateAssessmentApi,
  updateFolderApi,
  type AcademicYearItem,
  type AssessmentItem,
  type ClassItem,
  type FolderItem,
  type LiveSessionItem,
  type LiveStreamSnapshot,
  type StudentQuestionDto,
} from '../lib/api';

const PREVIEW_CLASSES: ClassItem[] = [
  { id: 'prev-c8a', academicYearId: 'prev-ay1', name: '8A', gradeLevel: '8' },
  { id: 'prev-c8b', academicYearId: 'prev-ay1', name: '8B', gradeLevel: '8' },
];

const PREVIEW_YEARS: AcademicYearItem[] = [
  { id: 'prev-ay1', label: '2026/2027', semester: '1', isActive: true },
];

const PREVIEW_ASSESSMENT_FOLDERS: FolderItem[] = [
  { id: 'prev-af-1', name: 'Bank Kuis Kelas 8', parentId: null, scope: 'assessments', createdAt: '2026-11-28T00:00:00Z' },
  { id: 'prev-af-2', name: 'Descriptive Text', parentId: 'prev-af-1', scope: 'assessments', createdAt: '2026-11-28T00:00:00Z' },
  { id: 'prev-af-3', name: 'Ujian Resmi Semester', parentId: null, scope: 'assessments', createdAt: '2026-11-28T00:00:00Z' },
];

const PREVIEW_ASSESSMENTS: AssessmentItem[] = [
  {
    id: 'prev-a1',
    folderId: 'prev-af-2',
    classId: 'prev-c8a',
    academicYearId: 'prev-ay1',
    className: '8A',
    academicYearLabel: '2026/2027 Semester 1',
    title: 'Kuis Harian Descriptive Text Kelas 8A',
    category: 'standard_quiz',
    mode: 'standard',
    durationMinutes: 25,
    maxAttempts: 2,
    status: 'published',
    updatedAt: '2026-11-29T00:10:00Z',
  },
];

function getAssessmentModeLabel(mode: string): string {
  switch (mode) {
    case 'practice':
      return 'Latihan';
    case 'strict':
      return 'Ujian Resmi';
    default:
      return 'Kuis Harian';
  }
}

function getSessionStatusLabel(status?: string): string {
  switch (status) {
    case 'active':
      return 'Sedang Berjalan';
    case 'paused':
      return 'Dijeda';
    case 'ended':
      return 'Selesai';
    default:
      return 'Menunggu Siswa';
  }
}

function getParticipantStatusLabel(status: string): string {
  switch (status) {
    case 'submitted':
      return 'Sudah Mengumpulkan';
    case 'in_progress':
      return 'Sedang Mengerjakan';
    default:
      return status;
  }
}

type InteractiveDraftType =
  | 'multiple_choice'
  | 'multiple_select'
  | 'true_false'
  | 'word_arrangement'
  | 'matching'
  | 'ordering'
  | 'fill_in_blanks'
  | 'short_answer'
  | 'essay';

interface DraftQuestion {
  id: string;
  type: InteractiveDraftType;
  prompt: string;
  points: number;
  options: Array<{ id: string; label: string }>;
  answerKey: string;
  multiAnswerKeys: string[];
  sentence: string;
  distractorWords: string;
  matchingPairs: Array<{ id: string; left: string; right: string }>;
  orderingSteps: string[];
  explanation: string;
}

const DEFAULT_DRAFT_QUESTIONS: DraftQuestion[] = [
  {
    id: 'q1',
    type: 'multiple_choice',
    prompt: 'Choose the correct simple present verb: She ___ to school every day.',
    points: 25,
    options: [
      { id: 'a', label: 'go' },
      { id: 'b', label: 'goes' },
      { id: 'c', label: 'going' },
      { id: 'd', label: 'gone' },
    ],
    answerKey: 'b',
    multiAnswerKeys: ['b'],
    sentence: 'She goes to school every day',
    distractorWords: 'going',
    matchingPairs: [
      { id: 'p1', left: 'Tall', right: 'Tinggi' },
      { id: 'p2', left: 'Clean', right: 'Bersih' },
    ],
    orderingSteps: ['Identification', 'Description of Appearance', 'Conclusion'],
    explanation: 'Subjek tunggal "She" pada Simple Present Tense memakai akhiran -es menjadi "goes".',
  },
  {
    id: 'q2',
    type: 'word_arrangement',
    prompt: 'Susun kata berikut menjadi kalimat Bahasa Inggris yang benar:',
    points: 25,
    options: [
      { id: 'a', label: 'Pilihan A' },
      { id: 'b', label: 'Pilihan B' },
    ],
    answerKey: 'a',
    multiAnswerKeys: ['a'],
    sentence: 'Masjid Agung Banten is a historic mosque',
    distractorWords: 'was, were',
    matchingPairs: [
      { id: 'p1', left: 'Historic', right: 'Bersejarah' },
      { id: 'p2', left: 'Visitor', right: 'Pengunjung' },
    ],
    orderingSteps: ['Orientasi', 'Peristiwa Utama', 'Kesimpulan'],
    explanation: 'Urutan kalimat deskriptif: subjek (Masjid Agung Banten) + to be (is) + frasa benda.',
  },
];

const SUPPORTED_DRAFT_TYPES = new Set<InteractiveDraftType>([
  'multiple_choice',
  'multiple_select',
  'true_false',
  'word_arrangement',
  'matching',
  'ordering',
  'fill_in_blanks',
  'short_answer',
  'essay',
]);

function hydrateDraftQuestionsFromVersion(
  questionsSnapshot?: StudentQuestionDto[],
  answerKeysSnapshot?: Record<string, unknown>
): DraftQuestion[] {
  if (!Array.isArray(questionsSnapshot) || questionsSnapshot.length === 0) {
    return DEFAULT_DRAFT_QUESTIONS.map((q) => ({ ...q }));
  }
  const keys = answerKeysSnapshot ?? {};
  return questionsSnapshot.map((q, idx) => {
    const type: InteractiveDraftType = SUPPORTED_DRAFT_TYPES.has(q.type as InteractiveDraftType)
      ? (q.type as InteractiveDraftType)
      : 'multiple_choice';
    const rawKey = keys[q.id];
    const baseOpts =
      Array.isArray(q.options) && q.options.length > 0
        ? q.options.map((o) => ({ id: o.id, label: o.label }))
        : [
            { id: 'a', label: 'Pilihan A' },
            { id: 'b', label: 'Pilihan B' },
          ];

    let answerKey = 'a';
    let multiAnswerKeys = ['a'];
    let sentence = 'She goes to school every day';
    let distractorWords = '';
    let matchingPairs = [
      { id: 'p1', left: 'Tall', right: 'Tinggi' },
      { id: 'p2', left: 'Clean', right: 'Bersih' },
    ];
    let orderingSteps = ['Langkah 1', 'Langkah 2', 'Langkah 3'];

    if (type === 'multiple_choice') {
      answerKey = typeof rawKey === 'string' && rawKey ? rawKey : baseOpts[0]?.id ?? 'a';
    } else if (type === 'multiple_select') {
      multiAnswerKeys = Array.isArray(rawKey) && rawKey.length > 0 ? rawKey.map(String) : [baseOpts[0]?.id ?? 'a'];
    } else if (type === 'true_false') {
      answerKey = rawKey === false || rawKey === 'false' ? 'false' : 'true';
    } else if (type === 'word_arrangement') {
      const sentenceWords = Array.isArray(rawKey) ? rawKey.map(String) : [];
      sentence = sentenceWords.join(' ') || q.prompt;
      const remaining = new Map<string, number>();
      for (const word of sentenceWords) {
        const lower = word.toLowerCase();
        remaining.set(lower, (remaining.get(lower) ?? 0) + 1);
      }
      const extras: string[] = [];
      for (const opt of baseOpts) {
        const lower = opt.label.toLowerCase();
        const count = remaining.get(lower) ?? 0;
        if (count > 0) {
          remaining.set(lower, count - 1);
        } else {
          extras.push(opt.label);
        }
      }
      distractorWords = extras.join(', ');
    } else if (type === 'matching') {
      const pairObj = typeof rawKey === 'object' && rawKey !== null ? (rawKey as Record<string, string>) : {};
      const entries = Object.entries(pairObj);
      const optLabelById = new Map(baseOpts.map((o) => [o.id, o.label]));
      if (entries.length > 0) {
        matchingPairs = entries.map(([leftKey, right], pIdx) => ({
          id: leftKey.startsWith('L:') ? leftKey.slice(2) : `p${pIdx + 1}`,
          left: optLabelById.get(leftKey) ?? (leftKey.startsWith('L:') ? leftKey.slice(2) : leftKey),
          right: String(right),
        }));
      } else {
        const lefts = baseOpts.filter((o) => o.id.startsWith('L:')).map((o) => o.label);
        const rights = baseOpts.filter((o) => o.id.startsWith('R:')).map((o) => o.label);
        if (lefts.length > 0) {
          matchingPairs = lefts.map((left, pIdx) => ({
            id: `p${pIdx + 1}`,
            left,
            right: rights[pIdx] ?? '',
          }));
        }
      }
    } else if (type === 'ordering') {
      orderingSteps = Array.isArray(rawKey) && rawKey.length > 0 ? rawKey.map(String) : baseOpts.map((o) => o.label);
    } else if (type === 'fill_in_blanks' || type === 'short_answer') {
      answerKey = rawKey != null ? String(rawKey) : '';
    }

    return {
      id: q.id || `q${idx + 1}`,
      type,
      prompt: q.prompt,
      points: typeof q.points === 'number' && q.points > 0 ? q.points : 10,
      options: baseOpts,
      answerKey,
      multiAnswerKeys,
      sentence,
      distractorWords,
      matchingPairs,
      orderingSteps,
      explanation: q.explanation ?? '',
    };
  });
}

function createEmptyDraftQuestion(type: InteractiveDraftType, nextIndex: number): DraftQuestion {
  const promptMap: Record<InteractiveDraftType, string> = {
    multiple_choice: 'Pilih satu jawaban Bahasa Inggris yang paling tepat:',
    multiple_select: 'Pilih SEMUA pernyataan Bahasa Inggris yang benar:',
    true_false: 'Apakah pernyataan berikut benar atau salah?',
    word_arrangement: 'Susun potongan kata berikut menjadi kalimat yang benar:',
    matching: 'Pasangkan kosakata Bahasa Inggris dengan artinya:',
    ordering: 'Urutkan langkah atau susunan paragraf dari awal sampai akhir:',
    fill_in_blanks: 'Masjid Agung Banten ___ located in Kota Serang.',
    short_answer: 'Tuliskan satu kata jawaban yang tepat:',
    essay: 'Tuliskan 3 sampai 5 kalimat deskriptif tentang sekolah kita:',
  };
  return {
    id: `q${nextIndex}_${Date.now().toString(36)}`,
    type,
    prompt: promptMap[type],
    points: 25,
    options: [
      { id: 'a', label: 'Pilihan A' },
      { id: 'b', label: 'Pilihan B' },
      { id: 'c', label: 'Pilihan C' },
      { id: 'd', label: 'Pilihan D' },
    ],
    answerKey: type === 'true_false' ? 'true' : type === 'fill_in_blanks' ? 'is' : 'a',
    multiAnswerKeys: ['a'],
    sentence: 'The library is clean and quiet',
    distractorWords: 'are',
    matchingPairs: [
      { id: 'p1', left: 'Quiet', right: 'Tenang' },
      { id: 'p2', left: 'Bright', right: 'Cerah' },
      { id: 'p3', left: 'Spacious', right: 'Luas' },
    ],
    orderingSteps: ['Langkah 1: Pembuka', 'Langkah 2: Isi Utama', 'Langkah 3: Penutup'],
    explanation: '',
  };
}

export function AssessmentLiveView() {
  const [tab, setTab] = useState<'bank' | 'control' | 'projector'>('bank');
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSessionItem[]>([]);
  const [activeSession, setActiveSession] = useState<LiveSessionItem | null>(null);
  const [controlSnap, setControlSnap] = useState<LiveStreamSnapshot | null>(null);
  const [projectorSnap, setProjectorSnap] = useState<LiveStreamSnapshot | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [liveSyncWarning, setLiveSyncWarning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create form & interactive Duolingo builder states
  const [title, setTitle] = useState('');
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState('');
  const [bankYearFilter, setBankYearFilter] = useState('');
  const [bankClassFilter, setBankClassFilter] = useState('');
  const [category, setCategory] = useState<'practice' | 'standard_quiz' | 'formal_exam'>('standard_quiz');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [requireSeb, setRequireSeb] = useState(false);
  const [sebConfigKeyHash, setSebConfigKeyHash] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestion[]>(DEFAULT_DRAFT_QUESTIONS);
  const [dragQuestionIdx, setDragQuestionIdx] = useState<number | null>(null);
  const [quizPreviewOpen, setQuizPreviewOpen] = useState(false);

  useEscapeKey(quizPreviewOpen, () => setQuizPreviewOpen(false));
  const [quizPreviewIdx, setQuizPreviewIdx] = useState(0);
  const [quizPreviewAnswers, setQuizPreviewAnswers] = useState<Record<string, unknown>>({});
  const [quizPreviewChecked, setQuizPreviewChecked] = useState<Record<string, boolean>>({});
  const [editingAssessmentId, setEditingAssessmentId] = useState<string | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
  const [livePacingMode, setLivePacingMode] = useState<'student_paced' | 'instructor_paced'>('student_paced');
  const [projectorPrivacyMode, setProjectorPrivacyMode] = useState<'aggregate_only' | 'top5_only'>('aggregate_only');

  // Explorer state for Bank Kuis & Ujian
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [explorerSearch, setExplorerSearch] = useState('');
  const [explorerSort, setExplorerSort] = useState<'recent' | 'name'>('recent');
  const [dragPayload, setDragPayload] = useState<ExplorerDragPayload | null>(null);
  const [dropHoverFolderId, setDropHoverFolderId] = useState<string | null>(null);
  const [moveAssessmentTarget, setMoveAssessmentTarget] = useState<AssessmentItem | null>(null);
  const [assessmentContextMenu, setAssessmentContextMenu] = useState<{ ass: AssessmentItem; x: number; y: number } | null>(null);

  const refreshData = async () => {
    try {
      const [assList, liveList, clsList, yrList, folderList] = await Promise.all([
        listAssessmentsApi(),
        listLiveSessionsApi(),
        listClassesApi().catch(() => []),
        listAcademicYearsApi().catch(() => []),
        listFoldersApi('assessments').catch(() => []),
      ]);
      setAssessments(assList);
      setLiveSessions(liveList);
      setClasses(clsList);
      setAcademicYears(yrList);
      setFolders(folderList);
      if (clsList[0] && !selectedClassId) setSelectedClassId(clsList[0].id);
      if (yrList[0] && !selectedAcademicYearId) setSelectedAcademicYearId(yrList[0].id);
      if (liveList[0] && !activeSession) {
        setActiveSession(liveList[0]);
      }
      setOfflineMode(false);
    } catch {
      setAssessments(PREVIEW_ASSESSMENTS);
      setClasses(PREVIEW_CLASSES);
      setAcademicYears(PREVIEW_YEARS);
      setFolders(PREVIEW_ASSESSMENT_FOLDERS);
      setSelectedClassId(PREVIEW_CLASSES[0].id);
      setSelectedAcademicYearId(PREVIEW_YEARS[0].id);
      const previewLive: LiveSessionItem = {
        id: 'prev-live-1',
        assessmentVersionId: 'prev-v1',
        classId: 'prev-c8a',
        academicYearId: 'prev-ay1',
        assessmentTitle: PREVIEW_ASSESSMENTS[0].title,
        className: '8A',
        academicYearLabel: '2026/2027 Semester 1',
        roomPin: '849217',
        pacingMode: 'student_paced',
        projectorPrivacyMode: 'aggregate_only',
        currentQuestionIndex: 0,
        maxParticipants: 120,
        isLocked: false,
        status: 'active',
      };
      setLiveSessions([previewLive]);
      setActiveSession(previewLive);
      setProjectorSnap({
        view: 'projector',
        mode: 'aggregate_only',
        pacingMode: 'instructor_paced',
        sessionId: 'prev-live-1',
        roomPin: '849217',
        assessmentTitle: PREVIEW_ASSESSMENTS[0].title,
        assessmentCategory: 'standard_quiz',
        assessmentMode: 'standard',
        className: '8A',
        academicYearLabel: '2026/2027 Semester 1',
        status: 'active',
        isLocked: false,
        currentQuestionIndex: 0,
        totalQuestions: 3,
        currentQuestion: {
          id: 'q1',
          type: 'multiple_choice',
          prompt: 'Choose the correct simple present verb: She ___ to school every day.',
          points: 100,
          options: [
            { id: 'a', label: 'go' },
            { id: 'b', label: 'goes' },
            { id: 'c', label: 'going' },
            { id: 'd', label: 'gone' },
          ],
        },
        optionDistribution: [
          { optionId: 'a', label: 'go', count: 4, pct: 13 },
          { optionId: 'b', label: 'goes', count: 24, pct: 75 },
          { optionId: 'c', label: 'going', count: 3, pct: 9 },
          { optionId: 'd', label: 'gone', count: 1, pct: 3 },
        ],
        questionHeatmap: [
          { questionId: 'q1', index: 1, answeredCount: 32, correctCount: 24, accuracyPct: 75 },
          { questionId: 'q2', index: 2, answeredCount: 29, correctCount: 26, accuracyPct: 90 },
          { questionId: 'q3', index: 3, answeredCount: 25, correctCount: 14, accuracyPct: 56 },
        ],
        totalParticipants: 32,
        activeCount: 25,
        submittedCount: 7,
        averageProgressPct: 22,
      });
      setControlSnap({
        view: 'control',
        pacingMode: 'instructor_paced',
        sessionId: 'prev-live-1',
        roomPin: '849217',
        assessmentTitle: PREVIEW_ASSESSMENTS[0].title,
        assessmentCategory: 'standard_quiz',
        assessmentMode: 'standard',
        className: '8A',
        academicYearLabel: '2026/2027 Semester 1',
        status: 'active',
        isLocked: false,
        currentQuestionIndex: 0,
        totalQuestions: 3,
        questionHeatmap: [
          { questionId: 'q1', index: 1, answeredCount: 32, correctCount: 24, accuracyPct: 75 },
          { questionId: 'q2', index: 2, answeredCount: 29, correctCount: 26, accuracyPct: 90 },
          { questionId: 'q3', index: 3, answeredCount: 25, correctCount: 14, accuracyPct: 56 },
        ],
        totalParticipants: 32,
        activeCount: 25,
        submittedCount: 7,
        participants: [
          {
            attemptId: 'att-1',
            displayName: 'Siti Aminah (8A)',
            status: 'submitted',
            answeredCount: 5,
            totalQuestions: 5,
            integrityEventCount: 1,
            kicked: false,
          },
          {
            attemptId: 'att-2',
            displayName: 'Budi Santoso (8A)',
            status: 'in_progress',
            answeredCount: 3,
            totalQuestions: 5,
            integrityEventCount: 2,
            kicked: false,
          },
        ],
      });
      setOfflineMode(true);
    }
  };

  useEffect(() => {
    void refreshData();
  }, []);

  useEffect(() => {
    if (!activeSession || offlineMode) return;
    const syncSnapshots = () => {
      void getLiveSnapshotApi(activeSession.id, 'control')
        .then((snap) => {
          setControlSnap(snap);
          setLiveSyncWarning(false);
        })
        .catch(() => setLiveSyncWarning(true));
      void getLiveSnapshotApi(activeSession.id, 'projector')
        .then((snap) => {
          setProjectorSnap(snap);
          setLiveSyncWarning(false);
        })
        .catch(() => setLiveSyncWarning(true));
    };
    syncSnapshots();
    const id = setInterval(syncSnapshots, 3000);
    return () => clearInterval(id);
  }, [activeSession?.id, offlineMode]);

  const handleAddDraftQuestion = (nextType: InteractiveDraftType = 'multiple_choice') => {
    setDraftQuestions((prev) => [...prev, createEmptyDraftQuestion(nextType, prev.length + 1)]);
  };

  const handleDuplicateDraftQuestion = (idx: number) => {
    const src = draftQuestions[idx];
    if (!src) return;
    const copy: DraftQuestion = {
      ...src,
      id: `${src.id}_copy_${Date.now().toString(36)}`,
      options: src.options.map((o) => ({ ...o })),
      multiAnswerKeys: [...src.multiAnswerKeys],
      matchingPairs: src.matchingPairs.map((p) => ({ ...p })),
      orderingSteps: [...src.orderingSteps],
    };
    setDraftQuestions((prev) => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]);
  };

  const handleMoveDraftQuestion = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draftQuestions.length || fromIdx === toIdx) return;
    setDraftQuestions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleUpdateDraftQuestion = (idx: number, patch: Partial<DraftQuestion>) => {
    setDraftQuestions((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleRemoveDraftQuestion = (idx: number) => {
    if (draftQuestions.length <= 1) return;
    setDraftQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const toSerializableQuestion = (q: DraftQuestion) => {
    const baseExp = q.explanation.trim() || undefined;
    if (q.type === 'multiple_choice') {
      const cleanOpts = q.options.filter((o) => o.label.trim().length > 0);
      return {
        id: q.id,
        type: 'multiple_choice' as const,
        prompt: q.prompt.trim(),
        points: q.points,
        options: cleanOpts,
        answerKey: cleanOpts.some((o) => o.id === q.answerKey) ? q.answerKey : cleanOpts[0]?.id ?? 'a',
        explanation: baseExp,
      };
    }
    if (q.type === 'multiple_select') {
      const cleanOpts = q.options.filter((o) => o.label.trim().length > 0);
      const validIds = new Set(cleanOpts.map((o) => o.id));
      const keys = q.multiAnswerKeys.filter((k) => validIds.has(k));
      return {
        id: q.id,
        type: 'multiple_select' as const,
        prompt: q.prompt.trim(),
        points: q.points,
        options: cleanOpts,
        answerKey: keys.length > 0 ? keys : [cleanOpts[0]?.id ?? 'a'],
        explanation: baseExp,
      };
    }
    if (q.type === 'word_arrangement') {
      const distractors = q.distractorWords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const built = buildShuffledWordTiles(q.sentence, distractors);
      return {
        id: q.id,
        type: 'word_arrangement' as const,
        prompt: q.prompt.trim(),
        points: q.points,
        options: built.options,
        answerKey: built.answerKey,
        explanation: baseExp,
      };
    }
    if (q.type === 'matching') {
      const built = encodeMatchingOptions(q.matchingPairs);
      return {
        id: q.id,
        type: 'matching' as const,
        prompt: q.prompt.trim(),
        points: q.points,
        options: built.options,
        answerKey: built.answerKey,
        explanation: baseExp,
      };
    }
    if (q.type === 'ordering') {
      const steps = q.orderingSteps.map((s) => s.trim()).filter(Boolean);
      const shuffled = steps.length > 1 ? [...steps.slice(1), steps[0]] : steps;
      return {
        id: q.id,
        type: 'ordering' as const,
        prompt: q.prompt.trim(),
        points: q.points,
        options: shuffled.map((s, k) => ({ id: `ord_${k + 1}`, label: s })),
        answerKey: steps,
        explanation: baseExp,
      };
    }
    if (q.type === 'true_false') {
      return {
        id: q.id,
        type: 'true_false' as const,
        prompt: q.prompt.trim(),
        points: q.points,
        options: [
          { id: 'true', label: 'Benar' },
          { id: 'false', label: 'Salah' },
        ],
        answerKey: q.answerKey === 'false' ? false : true,
        explanation: baseExp,
      };
    }
    if (q.type === 'fill_in_blanks' || q.type === 'short_answer') {
      return {
        id: q.id,
        type: q.type,
        prompt: q.prompt.trim(),
        points: q.points,
        answerKey: q.answerKey.trim(),
        explanation: baseExp,
      };
    }
    return {
      id: q.id,
      type: 'essay' as const,
      prompt: q.prompt.trim(),
      points: q.points,
      explanation: baseExp,
    };
  };

  const toPreviewStudentQuestion = (q: DraftQuestion): StudentQuestionDto => {
    const ser = toSerializableQuestion(q);
    return {
      id: ser.id,
      type: ser.type,
      prompt: ser.prompt || 'Pratinjau Soal',
      points: ser.points,
      options: 'options' in ser ? ser.options : undefined,
      explanation: ser.explanation,
    };
  };

  const checkPreviewQuestionCorrect = (q: DraftQuestion, submitted: unknown): boolean => {
    const ser = toSerializableQuestion(q);
    if (!('answerKey' in ser)) return true;
    const key = ser.answerKey;
    if (q.type === 'word_arrangement' || q.type === 'ordering') {
      const expected = Array.isArray(key) ? key.map((x) => String(x).trim().toLowerCase()) : [];
      const actual = Array.isArray(submitted) ? submitted.map((x) => String(x).trim().toLowerCase()) : [];
      return expected.length > 0 && expected.length === actual.length && expected.every((v, i) => v === actual[i]);
    }
    if (q.type === 'matching') {
      const kObj = typeof key === 'object' && key !== null ? (key as Record<string, string>) : {};
      const sObj = typeof submitted === 'object' && submitted !== null ? (submitted as Record<string, string>) : {};
      const keys = Object.keys(kObj);
      return keys.length > 0 && keys.every((k) => String(sObj[k] ?? '').trim().toLowerCase() === String(kObj[k]).trim().toLowerCase());
    }
    if (q.type === 'multiple_select') {
      const exp = new Set(Array.isArray(key) ? key.map(String) : []);
      const act = new Set(Array.isArray(submitted) ? submitted.map(String) : []);
      return exp.size > 0 && exp.size === act.size && [...exp].every((x) => act.has(x));
    }
    return String(submitted ?? '').trim().toLowerCase() === String(key ?? '').trim().toLowerCase();
  };

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    for (let i = 0; i < draftQuestions.length; i++) {
      const q = draftQuestions[i];
      if (!q.prompt.trim()) {
        setErrorMsg(`Teks pertanyaan pada Soal ${i + 1} belum diisi.`);
        return;
      }
      if ((q.type === 'multiple_choice' || q.type === 'multiple_select') && q.options.filter((o) => o.label.trim()).length < 2) {
        setErrorMsg(`Soal ${i + 1} minimal memiliki 2 pilihan jawaban.`);
        return;
      }
      if (q.type === 'word_arrangement' && q.sentence.trim().split(/\s+/).filter(Boolean).length < 2) {
        setErrorMsg(`Soal ${i + 1} (Susun Kata) minimal terdiri dari 2 kata dalam kalimat target.`);
        return;
      }
      if (q.type === 'matching' && q.matchingPairs.filter((p) => p.left.trim() && p.right.trim()).length < 2) {
        setErrorMsg(`Soal ${i + 1} (Pasangkan Kartu) minimal memiliki 2 pasangan.`);
        return;
      }
      if (q.type === 'ordering' && q.orderingSteps.filter((s) => s.trim()).length < 2) {
        setErrorMsg(`Soal ${i + 1} (Urutkan Langkah) minimal memiliki 2 langkah.`);
        return;
      }
    }

    const mode = category === 'practice' ? 'practice' : category === 'formal_exam' ? 'strict' : 'standard';
    if (offlineMode) {
      const chosenCls = classes.find((c) => c.id === selectedClassId);
      const chosenYr = academicYears.find((y) => y.id === selectedAcademicYearId);
      if (editingAssessmentId) {
        setAssessments((prev) =>
          prev.map((item) =>
            item.id === editingAssessmentId
              ? {
                  ...item,
                  classId: chosenCls?.id ?? null,
                  academicYearId: chosenYr?.id ?? null,
                  className: chosenCls?.name ?? null,
                  academicYearLabel: chosenYr ? `${chosenYr.label} Semester ${chosenYr.semester}` : null,
                  title,
                  category,
                  mode,
                  durationMinutes,
                  updatedAt: new Date().toISOString(),
                }
              : item
          )
        );
        setNotice(`Perubahan kuis "${title}" (${draftQuestions.length} soal) disimpan pada Mode Contoh.`);
      } else {
        setAssessments((p) => [
          {
            id: `prev-${Date.now()}`,
            folderId: selectedFolderId ?? null,
            classId: chosenCls?.id ?? null,
            academicYearId: chosenYr?.id ?? null,
            className: chosenCls?.name ?? null,
            academicYearLabel: chosenYr ? `${chosenYr.label} Semester ${chosenYr.semester}` : null,
            title,
            category,
            mode,
            durationMinutes,
            maxAttempts: 1,
            status: 'published',
            updatedAt: new Date().toISOString(),
          },
          ...p,
        ]);
        setNotice(`Paket kuis (${draftQuestions.length} soal interaktif) siap digunakan pada Mode Contoh.`);
      }
      setEditingAssessmentId(null);
      setTitle('');
      setDraftQuestions(DEFAULT_DRAFT_QUESTIONS);
      setShowCreatePanel(false);
      return;
    }

    const questionsPayload = draftQuestions.map(toSerializableQuestion);
    const sebHashValue =
      category === 'formal_exam' && requireSeb && /^[a-fA-F0-9]{64}$/.test(sebConfigKeyHash.trim())
        ? sebConfigKeyHash.trim()
        : null;

    try {
      if (editingAssessmentId) {
        const updated = await updateAssessmentApi(editingAssessmentId, {
          title,
          category,
          mode,
          classId: selectedClassId || null,
          academicYearId: selectedAcademicYearId || null,
          durationMinutes,
          requireSeb: category === 'formal_exam' ? requireSeb : false,
          sebConfigKeyHash: sebHashValue,
          questions: questionsPayload,
        });
        await publishAssessmentApi(editingAssessmentId);
        setEditingAssessmentId(null);
        setTitle('');
        setDraftQuestions(DEFAULT_DRAFT_QUESTIONS);
        setShowCreatePanel(false);
        setNotice(`Perubahan kuis "${updated.assessment.title}" (${questionsPayload.length} soal) berhasil disimpan dan dipublikasikan.`);
        await refreshData();
        return;
      }

      const created = await createAssessmentApi({
        folderId: selectedFolderId ?? null,
        title,
        category,
        mode,
        classId: selectedClassId || null,
        academicYearId: selectedAcademicYearId || null,
        durationMinutes,
        requireSeb: category === 'formal_exam' ? requireSeb : false,
        sebConfigKeyHash: sebHashValue,
        questions: questionsPayload,
      });
      await publishAssessmentApi(created.assessment.id);
      setTitle('');
      setDraftQuestions(DEFAULT_DRAFT_QUESTIONS);
      setShowCreatePanel(false);
      setNotice(`Asesmen "${created.assessment.title}" (${questionsPayload.length} soal) berhasil dibuat dan dipublikasikan.`);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan asesmen.');
    }
  };

  const handleEditAssessment = async (ass: AssessmentItem) => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setEditingAssessmentId(ass.id);
      setTitle(ass.title);
      setCategory(ass.category as 'practice' | 'standard_quiz' | 'formal_exam');
      setSelectedClassId(ass.classId ?? '');
      setSelectedAcademicYearId(ass.academicYearId ?? '');
      setDurationMinutes(ass.durationMinutes);
      setDraftQuestions(DEFAULT_DRAFT_QUESTIONS.map((q) => ({ ...q })));
      setShowCreatePanel(true);
      return;
    }
    setLoadingEditId(ass.id);
    try {
      const detail = await getAssessmentDetailApi(ass.id);
      const hydrated = hydrateDraftQuestionsFromVersion(
        detail.version?.questionsSnapshot,
        detail.version?.answerKeysSnapshot
      );
      setEditingAssessmentId(detail.assessment.id);
      setTitle(detail.assessment.title);
      setCategory(detail.assessment.category as 'practice' | 'standard_quiz' | 'formal_exam');
      setSelectedClassId(detail.assessment.classId ?? '');
      setSelectedAcademicYearId(detail.assessment.academicYearId ?? '');
      setDurationMinutes(detail.assessment.durationMinutes);
      setDraftQuestions(hydrated);
      setShowCreatePanel(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat isi soal untuk diubah.');
    } finally {
      setLoadingEditId(null);
    }
  };

  const handlePreviewSavedAssessment = async (ass: AssessmentItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      setDraftQuestions(DEFAULT_DRAFT_QUESTIONS.map((q) => ({ ...q })));
      setQuizPreviewIdx(0);
      setQuizPreviewAnswers({});
      setQuizPreviewChecked({});
      setQuizPreviewOpen(true);
      return;
    }
    setLoadingEditId(ass.id);
    try {
      const detail = await getAssessmentDetailApi(ass.id);
      const hydrated = hydrateDraftQuestionsFromVersion(
        detail.version?.questionsSnapshot,
        detail.version?.answerKeysSnapshot
      );
      setDraftQuestions(hydrated);
      setQuizPreviewIdx(0);
      setQuizPreviewAnswers({});
      setQuizPreviewChecked({});
      setQuizPreviewOpen(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat pratinjau soal kuis.');
    } finally {
      setLoadingEditId(null);
    }
  };

  const handleStartLive = async (ass: AssessmentItem) => {
    const safePrivacy = ass.mode === 'strict' ? 'aggregate_only' : projectorPrivacyMode;
    if (offlineMode) {
      setActiveSession((prev) =>
        prev
          ? {
              ...prev,
              assessmentTitle: ass.title,
              classId: ass.classId ?? prev.classId,
              academicYearId: ass.academicYearId ?? prev.academicYearId,
              className: ass.className ?? prev.className,
              academicYearLabel: ass.academicYearLabel ?? prev.academicYearLabel,
              pacingMode: livePacingMode,
              projectorPrivacyMode: safePrivacy,
            }
          : prev
      );
      setProjectorSnap((prev) =>
        prev
          ? {
              ...prev,
              assessmentTitle: ass.title,
              className: ass.className ?? prev.className,
              academicYearLabel: ass.academicYearLabel ?? prev.academicYearLabel,
            }
          : prev
      );
      setTab('projector');
      return;
    }
    try {
      const live = await createLiveSessionApi({
        assessmentId: ass.id,
        classId: ass.classId ?? (selectedClassId || null),
        academicYearId: ass.academicYearId ?? (selectedAcademicYearId || null),
        pacingMode: livePacingMode,
        projectorPrivacyMode: safePrivacy,
      });
      setLiveSessions((p) => [live, ...p]);
      setActiveSession(live);
      setTab('control');
      setNotice(
        safePrivacy === 'top5_only'
          ? `Ruang kuis dibuka dengan PIN ${live.roomPin}. Layar proyektor menampilkan statistik dan 5 besar kuis.`
          : `Ruang kuis dibuka dengan PIN ${live.roomPin}. Layar proyektor menyembunyikan nama dan nilai siswa.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka ruang kuis.');
    }
  };

  const handleControl = async (action: 'start' | 'pause' | 'resume' | 'next' | 'add_time' | 'lock' | 'unlock' | 'end') => {
    if (!activeSession) return;
    if (offlineMode) {
      const actionLabels: Record<typeof action, string> = {
        start: 'Kuis dimulai',
        pause: 'Semua layar dijeda sementara',
        resume: 'Kuis dilanjutkan',
        next: 'Pindah ke soal berikutnya',
        add_time: 'Waktu ditambah 5 menit',
        lock: 'Ruang dikunci (tidak menerima peserta baru)',
        unlock: 'Kunci ruang dibuka',
        end: 'Sesi kuis diakhiri',
      };
      if (action === 'next') {
        setActiveSession((prev) =>
          prev ? { ...prev, currentQuestionIndex: prev.currentQuestionIndex + 1 } : prev
        );
      }
      setNotice(`${actionLabels[action]} (Mode Contoh).`);
      return;
    }
    setErrorMsg(null);
    try {
      const res = await controlLiveSessionApi(activeSession.id, action, action === 'add_time' ? { extraMinutes: 5 } : undefined);
      setActiveSession(res.liveSession);
      setControlSnap(await getLiveSnapshotApi(activeSession.id, 'control'));
      setProjectorSnap(await getLiveSnapshotApi(activeSession.id, 'projector'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui kontrol sesi kuis live.');
    }
  };

  const handleDeleteAssessment = async (ass: AssessmentItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      setAssessments((p) => p.filter((x) => x.id !== ass.id));
      setNotice(`"${ass.title}" dipindahkan ke Tempat Sampah (Mode Contoh).`);
      return;
    }
    try {
      await softDeleteAssessmentApi(ass.id);
      setAssessments((p) => p.filter((x) => x.id !== ass.id));
      setNotice(`"${ass.title}" dipindahkan ke Tempat Sampah (tersimpan 30 hari).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus paket kuis.');
    }
  };

  useEffect(() => {
    if (!assessmentContextMenu) return;
    const onClose = () => setAssessmentContextMenu(null);
    window.addEventListener('click', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [assessmentContextMenu]);

  const handleCreateAssessmentFolder = async (name: string, parentId: string | null) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => [
        ...prev,
        { id: `prev-af-${Date.now()}`, name, parentId, scope: 'assessments', createdAt: new Date().toISOString() },
      ]);
      setNotice(`Folder kuis "${name}" ditambahkan (Mode Contoh).`);
      return;
    }
    try {
      await createFolderApi(name, parentId, 'assessments');
      await refreshData();
      setNotice(`Folder kuis "${name}" berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat folder kuis.');
    }
  };

  const handleRenameAssessmentFolder = async (folderId: string, nextName: string) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: nextName } : f)));
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
      return;
    }
    try {
      await updateFolderApi(folderId, { name: nextName });
      await refreshData();
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah nama folder.');
    }
  };

  const handleMoveAssessmentFolder = async (folderId: string, targetParentId: string | null) => {
    setErrorMsg(null);
    if (folderId === targetParentId) return;
    if (targetParentId && getDescendantFolderIds(folderId, folders).has(targetParentId)) {
      setErrorMsg('Folder tidak dapat dipindahkan ke dalam dirinya sendiri atau sub-foldernya.');
      return;
    }
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, parentId: targetParentId } : f)));
      setNotice('Folder kuis berhasil dipindahkan (Mode Contoh).');
      return;
    }
    try {
      await updateFolderApi(folderId, { parentId: targetParentId });
      await refreshData();
      setNotice('Folder kuis berhasil dipindahkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan folder.');
    }
  };

  const handleMoveAssessment = async (assessmentId: string, targetFolderId: string | null) => {
    setErrorMsg(null);
    const destLabel = getFolderPathLabel(targetFolderId, folders, 'Semua Kuis & Ujian');
    if (offlineMode) {
      setAssessments((prev) => prev.map((a) => (a.id === assessmentId ? { ...a, folderId: targetFolderId } : a)));
      setNotice(`Kuis dipindahkan ke "${destLabel}" (Mode Contoh).`);
      return;
    }
    try {
      await updateAssessmentApi(assessmentId, { folderId: targetFolderId });
      await refreshData();
      setNotice(`Kuis dipindahkan ke "${destLabel}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan kuis.');
    }
  };

  const handleDeleteAssessmentFolder = async (folder: FolderItem) => {
    const confirmed = await openConfirmDialog({
      title: 'Hapus Folder Paket Kuis?',
      message: `Folder "${folder.name}" akan dihapus. Paket kuis di dalamnya tetap aman dan dipindahkan ke Folder Utama.`,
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
      setAssessments((prev) => prev.map((a) => (a.folderId === folder.id ? { ...a, folderId: null } : a)));
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      setNotice(`Folder "${folder.name}" dihapus (Mode Contoh).`);
      showToast({ tone: 'info', message: `Folder "${folder.name}" dihapus (Mode Contoh).` });
      return;
    }
    try {
      await softDeleteFolderApi(folder.id);
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      await refreshData();
      setNotice(`Folder "${folder.name}" dipindahkan ke Tempat Sampah.`);
      showToast({ tone: 'success', message: `Folder "${folder.name}" dipindahkan ke Tempat Sampah.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus folder.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const countAssessmentsInFolder = (folderId: string) => {
    const scopeIds = getDescendantFolderIds(folderId, folders);
    return assessments.filter((a) => a.folderId && scopeIds.has(a.folderId)).length;
  };

  const visibleAssessments = assessments
    .filter((ass) => {
      if (selectedFolderId) {
        const scopeIds = getDescendantFolderIds(selectedFolderId, folders);
        if (!ass.folderId || !scopeIds.has(ass.folderId)) return false;
      }
      if (bankYearFilter && ass.academicYearId && ass.academicYearId !== bankYearFilter) return false;
      if (bankClassFilter && ass.classId && ass.classId !== bankClassFilter) return false;
      if (explorerSearch.trim()) {
        const q = explorerSearch.trim().toLowerCase();
        const hay = `${ass.title} ${ass.className ?? ''} ${ass.academicYearLabel ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (explorerSort === 'name' ? a.title.localeCompare(b.title) : 0));

  const handleAccommodateParticipant = async (attemptId: string, displayName: string) => {
    setErrorMsg(null);
    if (offlineMode) {
      setNotice(`Tambahan waktu 5 menit diberikan untuk ${displayName} (Mode Contoh).`);
      return;
    }
    try {
      await accommodateAttemptApi(attemptId, 5);
      setNotice(`Tambahan waktu 5 menit diberikan untuk ${displayName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memberi tambahan waktu.');
    }
  };

  const handleKickParticipant = async (attemptId: string, displayName: string) => {
    if (!activeSession) return;
    setErrorMsg(null);
    if (offlineMode) {
      setControlSnap((prev) =>
        prev
          ? {
              ...prev,
              participants: (prev.participants ?? []).map((p) =>
                p.attemptId === attemptId ? { ...p, kicked: true } : p
              ),
            }
          : prev
      );
      setNotice(`${displayName} dikeluarkan dari ruang kuis (Mode Contoh).`);
      return;
    }
    try {
      await controlLiveSessionApi(activeSession.id, 'kick', { attemptId });
      setControlSnap(await getLiveSnapshotApi(activeSession.id, 'control'));
      setProjectorSnap(await getLiveSnapshotApi(activeSession.id, 'projector'));
      setNotice(`${displayName} dikeluarkan dari ruang kuis.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengeluarkan peserta.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0D3B66]">Kuis &amp; Ujian Kelas Live</h1>
          <p className="mt-1 text-sm text-[#4B586B]">
            Buat soal kuis atau ujian, tampilkan kode PIN di layar proyektor kelas, dan pantau siswa yang sedang mengerjakan.
          </p>
        </div>
        <div className="flex max-w-full flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => setTab('bank')}
            className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold ${
              tab === 'bank' ? 'bg-[#0D3B66] text-white' : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
            }`}
          >
            Daftar Kuis ({assessments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('control')}
            className={`inline-flex shrink-0 cursor-pointer items-center rounded-xl px-3.5 py-2 text-xs font-semibold ${
              tab === 'control' ? 'bg-[#0D3B66] text-white' : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
            }`}
          >
            <Users className="mr-1.5 inline h-3.5 w-3.5 shrink-0" />
            Layar Kendali Guru
          </button>
          <button
            type="button"
            onClick={() => setTab('projector')}
            className={`inline-flex shrink-0 cursor-pointer items-center rounded-xl px-3.5 py-2 text-xs font-semibold ${
              tab === 'projector' ? 'bg-[#0D3B66] text-white' : 'border border-[#E2D9C8] bg-white text-[#0D3B66]'
            }`}
          >
            <Monitor className="mr-1.5 inline h-3.5 w-3.5 shrink-0" />
            Layar Proyektor Kelas
          </button>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void refreshData()} />}

      {notice && (
        <div className="rounded-xl border border-[#5F8F72]/40 bg-[#EFF7F1] px-4 py-2.5 text-xs font-medium text-[#2F5B40]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-2.5 text-xs font-medium text-[#A61D2F]">
          {errorMsg}
        </div>
      )}

      <TabTransition activeKey={tab}>
      {tab === 'bank' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-4 sm:p-5">
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="live-pacing-mode" className="mb-1.5 block text-xs font-semibold text-[#0D3B66]">
                  Pengaturan Jalannya Kuis Live
                </label>
                <select
                  id="live-pacing-mode"
                  value={livePacingMode}
                  onChange={(e) => setLivePacingMode(e.target.value as 'student_paced' | 'instructor_paced')}
                  className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-sm"
                >
                  <option value="student_paced">Kerjakan Mandiri</option>
                  <option value="instructor_paced">Dipandu Per Soal di Proyektor</option>
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="live-projector-privacy" className="mb-1.5 block text-xs font-semibold text-[#0D3B66]">
                  Tampilan Layar Proyektor
                </label>
                <select
                  id="live-projector-privacy"
                  value={projectorPrivacyMode}
                  onChange={(e) => setProjectorPrivacyMode(e.target.value as 'aggregate_only' | 'top5_only')}
                  className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-sm"
                >
                  <option value="aggregate_only">Statistik Kelas Saja</option>
                  <option value="top5_only">5 Teratas (Untuk Kuis)</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (showCreatePanel) {
                  setEditingAssessmentId(null);
                  setShowCreatePanel(false);
                } else {
                  setEditingAssessmentId(null);
                  setTitle('');
                  setDraftQuestions(DEFAULT_DRAFT_QUESTIONS);
                  setShowCreatePanel(true);
                }
              }}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
            >
              <Plus className="h-4 w-4" />
              <span>{showCreatePanel ? 'Tutup Form Kuis' : 'Buat Kuis Baru'}</span>
            </button>
          </div>

          {showCreatePanel && (
            <form onSubmit={handleCreateAssessment} className="min-w-0 space-y-4 rounded-2xl border border-[#0D3B66]/25 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">
                  {editingAssessmentId ? 'Ubah Kuis atau Ujian' : 'Buat Kuis atau Ujian Baru'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAssessmentId(null);
                    setShowCreatePanel(false);
                  }}
                  className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
                >
                  Batal
                </button>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0D3B66]" htmlFor="ass-title">
                  Judul Kuis / Ujian
                </label>
                <input
                  id="ass-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mis. UTS Bahasa Inggris Kelas 8"
                  className="w-full rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#0D3B66]" htmlFor="ass-category">
                    Jenis
                  </label>
                  <select
                    id="ass-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as 'practice' | 'standard_quiz' | 'formal_exam')}
                    className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2.5 text-sm"
                  >
                    <option value="practice">Latihan</option>
                    <option value="standard_quiz">Kuis Harian</option>
                    <option value="formal_exam">Ujian Resmi</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#0D3B66]" htmlFor="ass-duration">
                    Durasi (Menit)
                  </label>
                  <ScrubField
                    id="ass-duration"
                    min={1}
                    max={240}
                    step={1}
                    scrubStep={5}
                    unit="mnt"
                    value={durationMinutes}
                    onChange={(nextMin) => setDurationMinutes(Math.max(1, Math.min(240, nextMin)))}
                    ariaLabel="Durasi kuis dalam menit"
                    className="py-1"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1.5 block text-xs font-semibold text-[#0D3B66]" htmlFor="ass-year">
                    Tahun Ajaran &amp; Semester
                  </label>
                  <select
                    id="ass-year"
                    value={selectedAcademicYearId}
                    onChange={(e) => {
                      const nextYrId = e.target.value;
                      setSelectedAcademicYearId(nextYrId);
                      if (selectedClassId) {
                        const cls = classes.find((c) => c.id === selectedClassId);
                        if (cls && nextYrId && cls.academicYearId !== nextYrId) {
                          setSelectedClassId('');
                        }
                      }
                    }}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="">Tahun Ajaran Aktif</option>
                    {academicYears.map((yr) => (
                      <option key={yr.id} value={yr.id}>
                        {yr.label} (Semester {yr.semester})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="mb-1.5 block text-xs font-semibold text-[#0D3B66]" htmlFor="ass-class">
                    Kelas Tujuan
                  </label>
                  <select
                    id="ass-class"
                    value={selectedClassId}
                    onChange={(e) => {
                      const nextClsId = e.target.value;
                      setSelectedClassId(nextClsId);
                      const found = classes.find((c) => c.id === nextClsId);
                      if (found) setSelectedAcademicYearId(found.academicYearId);
                    }}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="">Semua Kelas / Umum</option>
                    {classes
                      .filter((cls) => !selectedAcademicYearId || cls.academicYearId === selectedAcademicYearId)
                      .map((cls) => {
                        const yr = academicYears.find((y) => y.id === cls.academicYearId);
                        return (
                          <option key={cls.id} value={cls.id}>
                            Kelas {cls.name} (Tingkat {cls.gradeLevel}{yr ? ` | ${yr.label} Sem ${yr.semester}` : ''})
                          </option>
                        );
                      })}
                  </select>
                </div>
              </div>
              <div className="space-y-3 border-t border-[#E2D9C8] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[#0D3B66]">
                      Daftar Soal Interaktif ({draftQuestions.length})
                    </span>
                    <p className="text-[11px] text-[#4B586B]">
                      Seret kartu soal untuk mengatur urutan, pilih bentuk permainan belajar (susun kata, pasangkan kartu, urutkan), lalu coba kerjakan sebelum disimpan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizPreviewIdx(0);
                      setQuizPreviewAnswers({});
                      setQuizPreviewChecked({});
                      setQuizPreviewOpen(true);
                    }}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#5F8F72] bg-[#EAF4EE] px-3 py-1.5 text-xs font-semibold text-[#2B593F] hover:bg-[#dceee3]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Coba Kerjakan (Pratinjau Interaktif)</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-2.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('multiple_choice')}
                    className="cursor-pointer rounded-lg border border-[#0D3B66]/25 bg-white px-2.5 py-1.5 text-[#0D3B66] hover:bg-[#EBF3FA]"
                  >
                    + Pilihan Ganda
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('word_arrangement')}
                    className="cursor-pointer rounded-lg border border-[#5F8F72]/50 bg-[#EAF4EE] px-2.5 py-1.5 text-[#2B593F] hover:bg-[#dceee3]"
                  >
                    + Susun Kata (Duolingo)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('matching')}
                    className="cursor-pointer rounded-lg border border-[#C79A3A]/50 bg-[#FEF6E2] px-2.5 py-1.5 text-[#7A5A12] hover:bg-[#F6E8D2]"
                  >
                    + Pasangkan Kartu
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('ordering')}
                    className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    + Urutkan Langkah
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('fill_in_blanks')}
                    className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    + Lengkapi Kalimat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('multiple_select')}
                    className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    + Pilih Banyak
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('true_false')}
                    className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    + Benar/Salah
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddDraftQuestion('essay')}
                    className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-[#0D3B66] hover:bg-[#F2EDE4]"
                  >
                    + Esai
                  </button>
                </div>

                {draftQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={() => setDragQuestionIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragQuestionIdx !== null && dragQuestionIdx !== idx) {
                        handleMoveDraftQuestion(dragQuestionIdx, idx);
                      }
                      setDragQuestionIdx(null);
                    }}
                    className="space-y-2.5 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-xs shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex cursor-grab items-center text-[#6E7A8A]" title="Seret untuk mengubah urutan soal">
                          <GripVertical className="h-4 w-4" />
                        </span>
                        <span className="font-bold text-[#0D3B66]">Soal {idx + 1}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          value={q.type}
                          onChange={(e) => {
                            const nextType = e.target.value as InteractiveDraftType;
                            handleUpdateDraftQuestion(idx, {
                              type: nextType,
                              answerKey: nextType === 'true_false' ? 'true' : nextType === 'multiple_choice' ? 'a' : q.answerKey,
                            });
                          }}
                          className="rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-xs font-semibold text-[#0D3B66]"
                        >
                          <option value="multiple_choice">Pilihan Ganda</option>
                          <option value="multiple_select">Pilih Banyak Jawaban</option>
                          <option value="true_false">Benar / Salah</option>
                          <option value="word_arrangement">Susun Kata (Ala Duolingo)</option>
                          <option value="matching">Pasangkan Kartu</option>
                          <option value="ordering">Urutkan Langkah</option>
                          <option value="fill_in_blanks">Lengkapi Kalimat Rumpang</option>
                          <option value="short_answer">Isian Singkat</option>
                          <option value="essay">Esai / Uraian</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={q.points}
                          onChange={(e) => handleUpdateDraftQuestion(idx, { points: Math.max(1, Number(e.target.value) || 10) })}
                          aria-label={`Poin Soal ${idx + 1}`}
                          className="font-mono-code w-16 rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 text-center text-xs"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveDraftQuestion(idx, idx - 1)}
                          aria-label={`Geser naik Soal ${idx + 1}`}
                          className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white p-1 text-[#4B586B] disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftQuestions.length - 1}
                          onClick={() => handleMoveDraftQuestion(idx, idx + 1)}
                          aria-label={`Geser turun Soal ${idx + 1}`}
                          className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white p-1 text-[#4B586B] disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateDraftQuestion(idx)}
                          aria-label={`Duplikat Soal ${idx + 1}`}
                          className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white p-1 text-[#0D3B66]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {draftQuestions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftQuestion(idx)}
                            aria-label={`Hapus Soal ${idx + 1}`}
                            className="cursor-pointer rounded-lg p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={q.prompt}
                      onChange={(e) => handleUpdateDraftQuestion(idx, { prompt: e.target.value })}
                      placeholder={
                        q.type === 'fill_in_blanks'
                          ? 'Gunakan tanda ___ untuk bagian kosong (contoh: She ___ to school every day.)'
                          : 'Tulis instruksi atau pertanyaan untuk siswa di sini...'
                      }
                      className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-white p-2.5 text-sm"
                    />

                    {q.type === 'multiple_choice' && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-2">
                          {q.options.map((opt, oIdx) => (
                            <input
                              key={opt.id}
                              type="text"
                              value={opt.label}
                              onChange={(e) => {
                                const nextOpts = q.options.map((item, k) =>
                                  k === oIdx ? { ...item, label: e.target.value } : item
                                );
                                handleUpdateDraftQuestion(idx, { options: nextOpts });
                              }}
                              placeholder={`Pilihan ${opt.id.toUpperCase()}`}
                              className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                            />
                          ))}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#4B586B]">Kunci Jawaban:</span>
                          <select
                            value={q.answerKey}
                            onChange={(e) => handleUpdateDraftQuestion(idx, { answerKey: e.target.value })}
                            className="rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1 font-semibold text-[#0D3B66]"
                          >
                            {q.options.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.id.toUpperCase()} ({opt.label || '-'})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {q.type === 'multiple_select' && (
                      <div className="space-y-2 rounded-xl border border-[#E2D9C8] bg-white p-3">
                        <div className="text-[11px] font-semibold text-[#4B586B]">
                          Centang pilihan yang termasuk jawaban benar (bisa lebih dari satu):
                        </div>
                        {q.options.map((opt, oIdx) => {
                          const checked = q.multiAnswerKeys.includes(opt.id);
                          return (
                            <div key={opt.id} className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const nextKeys = e.target.checked
                                    ? [...q.multiAnswerKeys, opt.id]
                                    : q.multiAnswerKeys.filter((k) => k !== opt.id);
                                  handleUpdateDraftQuestion(idx, { multiAnswerKeys: nextKeys });
                                }}
                                aria-label={`Tandai ${opt.id} benar`}
                              />
                              <input
                                type="text"
                                value={opt.label}
                                onChange={(e) => {
                                  const nextOpts = q.options.map((item, k) =>
                                    k === oIdx ? { ...item, label: e.target.value } : item
                                  );
                                  handleUpdateDraftQuestion(idx, { options: nextOpts });
                                }}
                                className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] px-2.5 py-1 text-xs"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'word_arrangement' && (
                      <div className="space-y-2 rounded-xl border border-[#5F8F72]/35 bg-white p-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#0D3B66]">
                            Kalimat Target yang Harus Disusun Siswa
                          </label>
                          <input
                            type="text"
                            value={q.sentence}
                            onChange={(e) => handleUpdateDraftQuestion(idx, { sentence: e.target.value })}
                            placeholder="Contoh: Masjid Agung Banten is a historic mosque"
                            className="w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs font-medium text-[#0D3B66]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#4B586B]">
                            Kata Pengecoh Opsional (pisahkan dengan koma)
                          </label>
                          <input
                            type="text"
                            value={q.distractorWords}
                            onChange={(e) => handleUpdateDraftQuestion(idx, { distractorWords: e.target.value })}
                            placeholder="Contoh: was, were"
                            className="w-full rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {buildShuffledWordTiles(
                            q.sentence,
                            q.distractorWords.split(',').map((s) => s.trim()).filter(Boolean)
                          ).options.map((tile) => (
                            <span
                              key={tile.id}
                              className="rounded-lg border border-[#C4B7A0] border-b-2 bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66]"
                            >
                              {tile.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {q.type === 'matching' && (
                      <div className="space-y-2 rounded-xl border border-[#C79A3A]/40 bg-white p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#0D3B66]">
                            Pasangan Kartu Kiri dan Kanan (akan diacak otomatis ke siswa)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateDraftQuestion(idx, {
                                matchingPairs: [
                                  ...q.matchingPairs,
                                  { id: `p${Date.now().toString(36)}`, left: '', right: '' },
                                ],
                              })
                            }
                            className="cursor-pointer text-[11px] font-bold text-[#0D3B66] underline"
                          >
                            + Tambah Pasangan
                          </button>
                        </div>
                        {q.matchingPairs.map((pair, pIdx) => (
                          <div key={pair.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
                            <input
                              type="text"
                              value={pair.left}
                              onChange={(e) => {
                                const next = q.matchingPairs.map((it, k) => (k === pIdx ? { ...it, left: e.target.value } : it));
                                handleUpdateDraftQuestion(idx, { matchingPairs: next });
                              }}
                              placeholder="Kartu Kiri (Bahasa Inggris)"
                              className="rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              value={pair.right}
                              onChange={(e) => {
                                const next = q.matchingPairs.map((it, k) => (k === pIdx ? { ...it, right: e.target.value } : it));
                                handleUpdateDraftQuestion(idx, { matchingPairs: next });
                              }}
                              placeholder="Pasangan Kanan (Arti/Cocok)"
                              className="rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                            />
                            {q.matchingPairs.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateDraftQuestion(idx, {
                                    matchingPairs: q.matchingPairs.filter((_, k) => k !== pIdx),
                                  })
                                }
                                aria-label="Hapus pasangan"
                                className="cursor-pointer rounded p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {q.type === 'ordering' && (
                      <div className="space-y-2 rounded-xl border border-[#E2D9C8] bg-white p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#0D3B66]">
                            Urutan Langkah yang Benar (dari urutan 1 ke akhir)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateDraftQuestion(idx, {
                                orderingSteps: [...q.orderingSteps, `Langkah ${q.orderingSteps.length + 1}`],
                              })
                            }
                            className="cursor-pointer text-[11px] font-bold text-[#0D3B66] underline"
                          >
                            + Tambah Langkah
                          </button>
                        </div>
                        {q.orderingSteps.map((step, sIdx) => (
                          <div key={sIdx} className="flex items-center gap-2">
                            <span className="font-mono-code w-5 text-center font-bold text-[#0D3B66]">{sIdx + 1}.</span>
                            <input
                              type="text"
                              value={step}
                              onChange={(e) => {
                                const next = q.orderingSteps.map((it, k) => (k === sIdx ? e.target.value : it));
                                handleUpdateDraftQuestion(idx, { orderingSteps: next });
                              }}
                              className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs"
                            />
                            {q.orderingSteps.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateDraftQuestion(idx, {
                                    orderingSteps: q.orderingSteps.filter((_, k) => k !== sIdx),
                                  })
                                }
                                aria-label="Hapus langkah"
                                className="cursor-pointer rounded p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {q.type === 'true_false' && (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#4B586B]">Kunci Jawaban:</span>
                        <select
                          value={q.answerKey === 'false' ? 'false' : 'true'}
                          onChange={(e) => handleUpdateDraftQuestion(idx, { answerKey: e.target.value })}
                          className="rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1 font-semibold text-[#0D3B66]"
                        >
                          <option value="true">Benar</option>
                          <option value="false">Salah</option>
                        </select>
                      </div>
                    )}

                    {(q.type === 'short_answer' || q.type === 'fill_in_blanks') && (
                      <input
                        type="text"
                        value={q.answerKey}
                        onChange={(e) => handleUpdateDraftQuestion(idx, { answerKey: e.target.value })}
                        placeholder={
                          q.type === 'fill_in_blanks'
                            ? 'Kata jawaban yang tepat untuk mengisi tanda ___'
                            : 'Kunci jawaban singkat (tidak peka huruf besar/kecil)'
                        }
                        className="w-full min-w-0 rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                      />
                    )}

                    {q.type === 'essay' && (
                      <p className="text-xs text-[#4B586B]">
                        Jawaban esai diperiksa di menu Daftar Nilai (dapat dibantu saran skor rubrik).
                      </p>
                    )}

                    <input
                      type="text"
                      value={q.explanation}
                      onChange={(e) => handleUpdateDraftQuestion(idx, { explanation: e.target.value })}
                      placeholder="Pembahasan singkat (tampil otomatis di mode Latihan, opsional)..."
                      className="w-full min-w-0 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1 text-[11px] text-[#4B586B]"
                    />
                  </div>
                ))}
              </div>
              {category === 'formal_exam' && (
                <div className="space-y-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#0D3B66]">
                    <input
                      type="checkbox"
                      checked={requireSeb}
                      onChange={(e) => setRequireSeb(e.target.checked)}
                    />
                    <span>Wajibkan aplikasi ujian khusus (Safe Exam Browser)</span>
                  </label>
                  {requireSeb && (
                    <input
                      value={sebConfigKeyHash}
                      onChange={(e) => setSebConfigKeyHash(e.target.value)}
                      placeholder="Kode konfigurasi ujian (opsional, boleh dikosongkan)"
                      className="font-mono-code w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                <button type="submit" className="cursor-pointer rounded-xl bg-[#0D3B66] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]">
                  <Plus className="mr-1.5 inline h-4 w-4" />
                  {editingAssessmentId ? 'Simpan Perubahan Kuis' : 'Simpan & Siapkan Kuis'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAssessmentId(null);
                    setShowCreatePanel(false);
                  }}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2.5 text-sm font-semibold text-[#4B586B] hover:bg-[#FAF8F5]"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-5 @4xl:grid-cols-[270px_minmax(0,1fr)]">
            <ExplorerFolderSidebar
              folders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              rootLabel="Semua Kuis & Ujian"
              totalRootCount={assessments.length}
              countForFolder={countAssessmentsInFolder}
              onCreateFolder={handleCreateAssessmentFolder}
              onRenameFolder={handleRenameAssessmentFolder}
              onMoveFolder={handleMoveAssessmentFolder}
              onMoveItem={handleMoveAssessment}
              onDeleteFolder={handleDeleteAssessmentFolder}
              dragPayload={dragPayload}
              setDragPayload={setDragPayload}
              dropHoverFolderId={dropHoverFolderId}
              setDropHoverFolderId={setDropHoverFolderId}
              createPlaceholder="Buat folder kuis baru..."
            />

            <div className="min-w-0 space-y-4">
              <ExplorerBreadcrumbBar
                folders={folders}
                selectedFolderId={selectedFolderId}
                onSelectFolder={setSelectedFolderId}
                rootLabel="Semua Kuis & Ujian"
                searchQuery={explorerSearch}
                onSearchChange={setExplorerSearch}
                searchPlaceholder="Cari judul kuis, kelas, atau materi..."
                sortBy={explorerSort}
                onSortChange={setExplorerSort}
                dragPayload={dragPayload}
                setDragPayload={setDragPayload}
                dropHoverFolderId={dropHoverFolderId}
                setDropHoverFolderId={setDropHoverFolderId}
                onMoveFolder={handleMoveAssessmentFolder}
                onMoveItem={handleMoveAssessment}
                countDirectInFolder={(fid) => assessments.filter((a) => a.folderId === fid).length}
                unitLabel="kuis"
              />

              {(academicYears.length > 0 || classes.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E2D9C8] bg-white px-4 py-3 text-xs">
                  <span className="font-bold text-[#0D3B66]">Saring Kuis:</span>
                  <select
                    aria-label="Saring kuis berdasarkan tahun ajaran"
                    value={bankYearFilter}
                    onChange={(e) => {
                      setBankYearFilter(e.target.value);
                      setBankClassFilter('');
                    }}
                    className="min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold text-[#0D3B66]"
                  >
                    <option value="">Semua Tahun Ajaran</option>
                    {academicYears.map((yr) => (
                      <option key={yr.id} value={yr.id}>
                        {yr.label} (Sem {yr.semester})
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Saring kuis berdasarkan kelas"
                    value={bankClassFilter}
                    onChange={(e) => {
                      const nextCls = e.target.value;
                      setBankClassFilter(nextCls);
                      const found = classes.find((c) => c.id === nextCls);
                      if (found) setBankYearFilter(found.academicYearId);
                    }}
                    className="min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold text-[#0D3B66]"
                  >
                    <option value="">Semua Kelas</option>
                    {classes
                      .filter((c) => !bankYearFilter || c.academicYearId === bankYearFilter)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          Kelas {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {visibleAssessments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E2D9C8] bg-white px-4 py-10 text-center text-xs text-[#6E7A8A]">
                  Belum ada paket kuis di folder atau saringan ini. Klik "+ Buat Kuis Baru" atau seret kartu kuis ke folder kiri.
                </div>
              ) : (
                <div className="grid gap-4 @3xl:grid-cols-2">
                  {visibleAssessments.map((ass) => {
                    const pathLabel = getFolderPathLabel(ass.folderId, folders, 'Semua Kuis & Ujian');
                    return (
                      <div
                        key={ass.id}
                        draggable
                        onDragStart={(e) => {
                          const payload: ExplorerDragPayload = { kind: 'item', id: ass.id };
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
                          setAssessmentContextMenu({
                            ass,
                            x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
                            y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
                          });
                        }}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-5 transition-colors hover:border-[#0D3B66]/35"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#6E7A8A]" />
                            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F6E8D2] px-2.5 py-0.5 text-xs font-bold text-[#0D3B66]">
                              {getAssessmentModeLabel(ass.mode)}
                            </span>
                            {ass.className && (
                              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-xs font-semibold text-[#0D3B66]">
                                Kelas {ass.className}
                              </span>
                            )}
                            {ass.academicYearLabel && (
                              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-xs font-semibold text-[#2B593F]">
                                {ass.academicYearLabel}
                              </span>
                            )}
                            <span className="font-mono-code whitespace-nowrap text-xs text-[#4B586B]">{ass.durationMinutes} menit</span>
                          </div>
                          <h3 className="mt-1.5 break-words font-display text-base font-bold text-[#0D3B66]">{ass.title}</h3>
                          <button
                            type="button"
                            onClick={() => setSelectedFolderId(ass.folderId ?? null)}
                            className="mt-1 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-medium text-[#4B586B] hover:text-[#0D3B66]"
                          >
                            <Folder className="h-3 w-3 shrink-0 text-[#C79A3A]" />
                            <span className="truncate">Lokasi: {pathLabel}</span>
                          </button>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={loadingEditId === ass.id}
                            onClick={() => void handlePreviewSavedAssessment(ass)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4] disabled:opacity-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Pratinjau
                          </button>
                          <button
                            type="button"
                            disabled={loadingEditId === ass.id}
                            onClick={() => void handleEditAssessment(ass)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5] disabled:opacity-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {loadingEditId === ass.id ? 'Memuat...' : 'Ubah Soal'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartLive(ass)}
                            className="cursor-pointer rounded-xl bg-[#D65A71] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                          >
                            <Radio className="mr-1.5 inline h-4 w-4" />
                            Mulai Kuis di Kelas
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAssessmentContextMenu({
                                ass,
                                x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
                                y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
                              });
                            }}
                            aria-label={`Opsi kuis ${ass.title}`}
                            className="cursor-pointer rounded-xl border border-[#E2D9C8] p-2.5 text-[#4B586B] hover:bg-[#FAF8F5]"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'control' && (
        <div className="min-w-0 space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D9C8] pb-4">
            <div className="min-w-0 space-y-2">
              <div className="text-xs font-semibold text-[#6E7A8A]">Layar Khusus Ibu Uus (Tidak Tampil di Proyektor)</div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">
                  {controlSnap?.assessmentTitle ?? activeSession?.assessmentTitle ?? 'Sesi Kuis Live'}
                </h2>
                {(controlSnap?.className || activeSession?.className) && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-xs font-semibold text-[#0D3B66]">
                    Kelas {controlSnap?.className ?? activeSession?.className}
                  </span>
                )}
                {(controlSnap?.academicYearLabel || activeSession?.academicYearLabel) && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-xs font-semibold text-[#2B593F]">
                    {controlSnap?.academicYearLabel ?? activeSession?.academicYearLabel}
                  </span>
                )}
                {liveSyncWarning && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-xs font-semibold text-[#7A5A12]">
                    Menyambung ulang live...
                  </span>
                )}
              </div>
              {liveSessions.length > 1 && (
                <select
                  aria-label="Pilih sesi kuis live aktif"
                  value={activeSession?.id ?? ''}
                  onChange={(e) => {
                    const nextSess = liveSessions.find((ls) => ls.id === e.target.value);
                    if (nextSess) setActiveSession(nextSess);
                  }}
                  className="max-w-sm rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#0D3B66]"
                >
                  {liveSessions.map((ls) => (
                    <option key={ls.id} value={ls.id}>
                      PIN {ls.roomPin} | {ls.assessmentTitle ?? 'Kuis'} {ls.className ? `(Kelas ${ls.className})` : ''}
                    </option>
                  ))}
                </select>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <span className="font-mono-code rounded-xl bg-[#0D3B66] px-4 py-1.5 text-xl font-bold tracking-widest text-white">
                  PIN: {activeSession?.roomPin ?? '------'}
                </span>
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F6E8D2] px-3 py-1 text-xs font-bold text-[#0D3B66]">
                  Status: {getSessionStatusLabel(activeSession?.status)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleControl('start')}
                className="cursor-pointer rounded-xl bg-[#5F8F72] px-3 py-2 text-xs font-semibold text-white"
              >
                <Play className="mr-1 inline h-3.5 w-3.5" />
                Mulai Bersama
              </button>
              <button
                type="button"
                onClick={() => handleControl(activeSession?.status === 'paused' ? 'resume' : 'pause')}
                className="cursor-pointer rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3 py-2 text-xs font-semibold text-[#7A5A12]"
              >
                <Pause className="mr-1 inline h-3.5 w-3.5" />
                {activeSession?.status === 'paused' ? 'Lanjutkan' : 'Jeda Sementara'}
              </button>
              <button
                type="button"
                onClick={() => handleControl('add_time')}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
              >
                +5 Menit
              </button>
              {activeSession?.pacingMode === 'instructor_paced' && (
                <button
                  type="button"
                  onClick={() => handleControl('next')}
                  className="cursor-pointer rounded-xl border border-[#0D3B66] bg-[#EBF3FA] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
                >
                  Soal Berikutnya
                </button>
              )}
              <button
                type="button"
                onClick={() => handleControl(activeSession?.isLocked ? 'unlock' : 'lock')}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
              >
                {activeSession?.isLocked ? <Unlock className="mr-1 inline h-3.5 w-3.5" /> : <Lock className="mr-1 inline h-3.5 w-3.5" />}
                {activeSession?.isLocked ? 'Buka Ruang' : 'Kunci Ruang'}
              </button>
              <HoldButton
                label="Tahan: Akhiri Sesi"
                holdingLabel="Terus tahan untuk mengakhiri..."
                doneLabel="Sesi Diakhiri"
                tone="danger"
                onComplete={() => handleControl('end')}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D9C8] text-[#4B586B]">
                  <th className="py-2 pr-3">Nama Siswa</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Terjawab</th>
                  <th className="py-2 pr-3">Catatan Fokus</th>
                  <th className="py-2 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {(controlSnap?.participants ?? []).map((p) => (
                  <tr key={p.attemptId} className="border-b border-[#F2EDE4]">
                    <td className="py-2.5 pr-3 font-semibold text-[#0D3B66]">{p.displayName}</td>
                    <td className="py-2.5 pr-3">{getParticipantStatusLabel(p.status)}</td>
                    <td className="font-mono-code py-2.5 pr-3">
                      {p.answeredCount}/{p.totalQuestions}
                    </td>
                    <td className="py-2.5 pr-3 text-[#4B586B]">
                      {p.integrityEventCount === 0 ? 'Fokus' : `${p.integrityEventCount}x pindah layar`}
                    </td>
                    <td className="py-2.5 text-right">
                      {p.kicked ? (
                        <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FDECEE] px-2.5 py-0.5 text-[11px] font-semibold text-[#A61D2F]">
                          Dikeluarkan
                        </span>
                      ) : (
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleAccommodateParticipant(p.attemptId, p.displayName)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#0D3B66]"
                          >
                            <Clock className="h-3 w-3" />
                            <span>+5 Menit</span>
                          </button>
                          {p.status === 'in_progress' && (
                            <button
                              type="button"
                              onClick={() => void handleKickParticipant(p.attemptId, p.displayName)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D65A71]/40 bg-[#FDECEE] px-2 py-1 text-[11px] font-semibold text-[#A61D2F]"
                            >
                              <UserX className="h-3 w-3" />
                              <span>Keluarkan</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {liveSessions.length === 0 && <p className="mt-3 text-xs text-[#6E7A8A]">Belum ada sesi kuis yang sedang berjalan.</p>}
          </div>

          {(controlSnap?.questionHeatmap?.length ?? 0) > 0 && (
            <div className="border-t border-[#E2D9C8] pt-4">
              <div className="text-xs font-bold text-[#0D3B66]">Peta Ketepatan Soal</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {controlSnap?.questionHeatmap?.map((hm) => (
                  <span
                    key={hm.questionId}
                    className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold ${
                      hm.accuracyPct === null
                        ? 'bg-[#F2EDE4] text-[#4B586B]'
                        : hm.accuracyPct >= 70
                          ? 'bg-[#EAF4EE] text-[#2B593F]'
                          : 'bg-[#FEF6E2] text-[#7A5A12]'
                    }`}
                  >
                    Soal {hm.index}: {hm.accuracyPct === null ? `${hm.answeredCount} dijawab` : `${hm.accuracyPct}% benar`}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'projector' && (
        <div className="min-w-0 overflow-hidden rounded-3xl border-4 border-[#C79A3A] bg-[#0D3B66] p-5 sm:p-8 text-[#FAF8F5] shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#FAF8F5]/20 pb-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#F6E8D2]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                <span>Layar Proyektor Aman (Nama &amp; Nilai Siswa Disembunyikan)</span>
              </div>
              <h2 className="mt-2 break-words font-display text-2xl sm:text-3xl font-bold text-white">
                {projectorSnap?.assessmentTitle ?? activeSession?.assessmentTitle ?? assessments[0]?.title ?? 'Kuis Live Bahasa Inggris'}
              </h2>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#C79A3A] px-3 py-1 text-[#0D3B66]">
                  {(projectorSnap?.className ?? activeSession?.className)
                    ? `Kelas ${projectorSnap?.className ?? activeSession?.className}`
                    : 'Semua Kelas'}
                </span>
                {(projectorSnap?.academicYearLabel ?? activeSession?.academicYearLabel) && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white/15 px-3 py-1 text-[#FAF8F5]">
                    {projectorSnap?.academicYearLabel ?? activeSession?.academicYearLabel}
                  </span>
                )}
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white/15 px-3 py-1 text-[#F6E8D2]">
                  Status: {getSessionStatusLabel(projectorSnap?.status ?? activeSession?.status)}
                </span>
              </div>
              <p className="mt-3 text-sm font-medium text-[#F6E8D2]">
                Buka <strong className="text-white">uussrir.my.id/join</strong> di HP atau Laptop lalu masukkan PIN:
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {(() => {
                const activePin = projectorSnap?.roomPin ?? activeSession?.roomPin ?? '';
                const joinUrl = activePin
                  ? toLocalClickableUrl(`/join?pin=${activePin}`, `https://uussrir.my.id/join?pin=${activePin}`)
                  : toLocalClickableUrl('/join', 'https://uussrir.my.id/join');
                const qr = generateQrMatrix(joinUrl);
                return (
                  <div className="flex items-center gap-3 rounded-2xl border border-[#C79A3A] bg-white p-2.5">
                    <svg
                      viewBox={`-2 -2 ${qr.length + 4} ${qr.length + 4}`}
                      shapeRendering="crispEdges"
                      aria-label={activePin ? `Kode QR gabung ruang PIN ${activePin}` : 'Kode QR halaman gabung ruang kuis'}
                      className="h-24 w-24 shrink-0"
                    >
                      <rect x={-2} y={-2} width={qr.length + 4} height={qr.length + 4} fill="#FFFFFF" />
                      {qr.map((row, rIdx) =>
                        row.map((cell, cIdx) =>
                          cell ? <rect key={`${rIdx}-${cIdx}`} x={cIdx} y={rIdx} width={1} height={1} fill="#0D3B66" /> : null
                        )
                      )}
                    </svg>
                    <div className="pr-2 text-left">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#0D3B66]">Kode PIN Ruang</div>
                      <div className="font-mono-code text-2xl sm:text-3xl font-bold tracking-[0.2em] text-[#0D3B66]">
                        {projectorSnap?.roomPin ?? activeSession?.roomPin ?? '------'}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(joinUrl);
                          setNotice(`Tautan gabung (${joinUrl}) disalin.`);
                        }}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#F6E8D2] px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#E2D9C8]"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Salin Tautan Gabung</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="mt-8 grid gap-4 @xl:grid-cols-3">
            <div className="min-w-0 rounded-2xl bg-white/10 p-5">
              <div className="text-sm text-[#F6E8D2]">Total Siswa Masuk</div>
              <div className="font-mono-code mt-2 text-4xl font-bold text-white">{projectorSnap?.totalParticipants ?? 0}</div>
            </div>
            <div className="min-w-0 rounded-2xl bg-white/10 p-5">
              <div className="text-sm text-[#F6E8D2]">Sedang Mengerjakan</div>
              <div className="font-mono-code mt-2 text-4xl font-bold text-[#F6E8D2]">{projectorSnap?.activeCount ?? 0}</div>
            </div>
            <div className="min-w-0 rounded-2xl bg-white/10 p-5">
              <div className="text-sm text-[#F6E8D2]">Sudah Mengumpulkan</div>
              <div className="font-mono-code mt-2 text-4xl font-bold text-[#C79A3A]">{projectorSnap?.submittedCount ?? 0}</div>
            </div>
          </div>

          <div className="mt-8">
            <div className="flex justify-between text-sm font-semibold text-[#F6E8D2]">
              <span>Kemajuan Kelas</span>
              <span className="font-mono-code">{projectorSnap?.averageProgressPct ?? 0}%</span>
            </div>
            <div className="mt-2 h-4 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full bg-[#C79A3A] transition-all"
                style={{ width: `${projectorSnap?.averageProgressPct ?? 0}%` }}
              />
            </div>
          </div>

          {projectorSnap?.currentQuestion && (
            <div className="mt-6 rounded-2xl border border-white/15 bg-white/10 p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#F6E8D2]">
                Soal Aktif ({(projectorSnap.currentQuestionIndex ?? 0) + 1} / {projectorSnap.totalQuestions ?? 1})
              </div>
              <p className="mt-2 text-base font-semibold text-white">{projectorSnap.currentQuestion.prompt}</p>
            </div>
          )}

          {(projectorSnap?.optionDistribution?.length ?? 0) > 0 && (
            <div className="mt-6 rounded-2xl bg-white/10 p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#F6E8D2]">Sebaran Jawaban Kelas</div>
              <div className="mt-3 space-y-2.5">
                {projectorSnap?.optionDistribution?.map((opt) => (
                  <div key={opt.optionId} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium text-[#FAF8F5]">
                      <span className="truncate pr-2">
                        {opt.optionId.toUpperCase()}. {opt.label}
                      </span>
                      <span className="font-mono-code shrink-0">
                        {opt.count} siswa ({opt.pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div className="h-full rounded-full bg-[#C79A3A]" style={{ width: `${opt.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(projectorSnap?.questionHeatmap?.length ?? 0) > 0 && (
            <div className="mt-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#F6E8D2]">Peta Ketepatan Soal</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {projectorSnap?.questionHeatmap?.map((hm) => (
                  <span
                    key={hm.questionId}
                    className="inline-flex items-center whitespace-nowrap rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#FAF8F5]"
                  >
                    Soal {hm.index}: {hm.accuracyPct === null ? `${hm.answeredCount} dijawab` : `${hm.accuracyPct}% benar`}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(projectorSnap?.topLeaderboard?.length ?? 0) > 0 && (
            <div className="mt-6 rounded-2xl border border-[#C79A3A]/50 bg-white/10 p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#C79A3A]">5 Teratas Kuis</div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {projectorSnap?.topLeaderboard?.map((row) => (
                  <div key={row.rank} className="flex items-center justify-between rounded-xl bg-[#092B4C] px-3 py-2 text-xs">
                    <span className="font-semibold text-white">
                      #{row.rank} {row.displayLabel}
                    </span>
                    <span className="font-mono-code font-bold text-[#C79A3A]">{row.score}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      </TabTransition>
      {quizPreviewOpen && draftQuestions.length > 0 && (() => {
        const safeIdx = Math.min(quizPreviewIdx, draftQuestions.length - 1);
        const currentDraft = draftQuestions[safeIdx];
        const previewQuestion = toPreviewStudentQuestion(currentDraft);
        const currentAns = quizPreviewAnswers[currentDraft.id];
        const isChecked = Boolean(quizPreviewChecked[currentDraft.id]);
        const isCorrect = isChecked ? checkPreviewQuestionCorrect(currentDraft, currentAns) : false;
        const pct = Math.round(((safeIdx + 1) / draftQuestions.length) * 100);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pratinjau Kuis Interaktif"
            onClick={(e) => {
              if (e.target === e.currentTarget) setQuizPreviewOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
          >
            <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E2D9C8] bg-[#FAF8F5] p-6 shadow-xl">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0D3B66]">
                    <span>Pratinjau Interaktif Siswa (Soal {safeIdx + 1} / {draftQuestions.length})</span>
                    <span className="font-mono-code text-[#2B593F]">{pct}%</span>
                  </div>
                  <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-[#E2D9C8]">
                    <div className="h-full rounded-full bg-[#5F8F72] transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuizPreviewOpen(false)}
                  aria-label="Tutup pratinjau kuis"
                  className="cursor-pointer rounded-xl bg-white p-2 text-[#4B586B] hover:bg-[#F2EDE4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 rounded-2xl border border-[#E2D9C8] bg-white p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#6E7A8A]">
                  <span>{title.trim() || 'Kuis Latihan Bahasa Inggris'}</span>
                  <span className="font-mono-code">{currentDraft.points} poin</span>
                </div>
                {currentDraft.type !== 'fill_in_blanks' && (
                  <p className="mt-2 text-base font-semibold text-[#0D3B66]">{previewQuestion.prompt}</p>
                )}

                {currentDraft.type === 'short_answer' || currentDraft.type === 'essay' ? (
                  <textarea
                    rows={currentDraft.type === 'essay' ? 3 : 2}
                    value={typeof currentAns === 'string' ? currentAns : ''}
                    onChange={(e) => {
                      setQuizPreviewChecked((p) => ({ ...p, [currentDraft.id]: false }));
                      setQuizPreviewAnswers((p) => ({ ...p, [currentDraft.id]: e.target.value }));
                    }}
                    placeholder="Ketik jawaban pratinjau..."
                    className="mt-3 w-full rounded-xl border border-[#C4B7A0] p-3 text-xs"
                  />
                ) : (
                  <InteractiveQuestionInput
                    question={previewQuestion}
                    value={currentAns}
                    onChange={(nextVal) => {
                      setQuizPreviewChecked((p) => ({ ...p, [currentDraft.id]: false }));
                      setQuizPreviewAnswers((p) => ({ ...p, [currentDraft.id]: nextVal }));
                    }}
                  />
                )}

                {isChecked && (
                  <div
                    className={`mt-4 flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                      isCorrect
                        ? 'border-[#5F8F72] bg-[#EAF4EE] text-[#2B593F]'
                        : 'border-[#D65A71] bg-[#FDECEE] text-[#A61D2F]'
                    }`}
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div>{isCorrect ? 'Hebat! Jawaban cocok dengan kunci.' : 'Belum tepat, coba periksa kembali susunan atau pilihan jawaban.'}</div>
                      {currentDraft.explanation && (
                        <div className="mt-1 font-normal">{currentDraft.explanation}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={safeIdx === 0}
                    onClick={() => setQuizPreviewIdx((i) => Math.max(0, i - 1))}
                    className="cursor-pointer rounded-xl border border-[#C4B7A0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D3B66] disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safeIdx >= draftQuestions.length - 1}
                    onClick={() => setQuizPreviewIdx((i) => Math.min(draftQuestions.length - 1, i + 1))}
                    className="cursor-pointer rounded-xl border border-[#C4B7A0] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D3B66] disabled:opacity-40"
                  >
                    Soal Berikutnya
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setQuizPreviewChecked((p) => ({ ...p, [currentDraft.id]: true }))}
                  className="cursor-pointer rounded-xl bg-[#5F8F72] px-5 py-2.5 text-xs font-bold text-white hover:opacity-95"
                >
                  Periksa Jawaban
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {assessmentContextMenu && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ left: assessmentContextMenu.x, top: assessmentContextMenu.y }}
          className="fixed z-50 w-52 rounded-xl border border-[#E2D9C8] bg-white p-1.5 text-xs shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = assessmentContextMenu.ass;
              setAssessmentContextMenu(null);
              void handlePreviewSavedAssessment(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Pratinjau Soal</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = assessmentContextMenu.ass;
              setAssessmentContextMenu(null);
              void handleEditAssessment(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Ubah Soal</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = assessmentContextMenu.ass;
              setAssessmentContextMenu(null);
              void handleStartLive(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#D65A71] hover:bg-[#FAF8F5]"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Mulai Kuis di Kelas</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = assessmentContextMenu.ass;
              setAssessmentContextMenu(null);
              setMoveAssessmentTarget(target);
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
              const target = assessmentContextMenu.ass;
              setAssessmentContextMenu(null);
              void handleDeleteAssessment(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus Kuis</span>
          </button>
        </div>
      )}

      {moveAssessmentTarget && (
        <ExplorerMoveModal
          itemTitle={moveAssessmentTarget.title}
          currentFolderId={moveAssessmentTarget.folderId ?? null}
          folders={folders}
          rootLabel="Semua Kuis & Ujian"
          onClose={() => setMoveAssessmentTarget(null)}
          onConfirm={(targetFolderId) => {
            const targetId = moveAssessmentTarget.id;
            setMoveAssessmentTarget(null);
            void handleMoveAssessment(targetId, targetFolderId);
          }}
        />
      )}
    </div>
  );
}
