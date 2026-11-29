import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  LayoutList,
  Mic,
  RotateCcw,
  ShieldCheck,
  Volume2,
  XCircle,
} from 'lucide-react';
import { InteractiveQuestionInput } from './InteractiveQuestionWidgets';
import {
  checkPracticeQuestionApi,
  getAttemptRuntimeApi,
  requestQuestionMediaUrlApi,
  saveAttemptAnswersApi,
  sendAttemptHeartbeatApi,
  submitAttemptApi,
  type AttemptQuestionResultDto,
  type PracticeCheckResultDto,
  type StudentQuestionDto,
} from '../lib/api';

interface ExamRunnerProps {
  attemptId: string;
  participantToken?: string;
  initialData?: {
    title: string;
    mode: 'practice' | 'standard' | 'strict';
    questions: StudentQuestionDto[];
    remainingSeconds: number;
  };
  onExit: () => void;
}

export function ExamRunnerView({ attemptId, participantToken, initialData, onExit }: ExamRunnerProps) {
  const [title, setTitle] = useState(initialData?.title ?? 'Ujian Bahasa Inggris');
  const [mode, setMode] = useState<'practice' | 'standard' | 'strict'>(initialData?.mode ?? 'standard');
  const [questions, setQuestions] = useState<StudentQuestionDto[]>(initialData?.questions ?? []);
  const [remainingSeconds, setRemainingSeconds] = useState(initialData?.remainingSeconds ?? 1800);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [saveLabel, setSaveLabel] = useState('Siap');
  const [submittedSummary, setSubmittedSummary] = useState<{
    autoScore: number;
    maxTotalScore: number;
    pendingManualCount: number;
    questionResults?: AttemptQuestionResultDto[];
  } | null>(null);
  const [checkedResults, setCheckedResults] = useState<Record<string, PracticeCheckResultDto>>({});
  const [checkingQuestionId, setCheckingQuestionId] = useState<string | null>(null);
  const [practiceStreak, setPracticeStreak] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [mediaReplaysLeft, setMediaReplaysLeft] = useState<Record<string, number>>({});
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [runnerLayout, setRunnerLayout] = useState<'focus' | 'all'>('focus');
  const [focusIdx, setFocusIdx] = useState(0);
  const [networkWarning, setNetworkWarning] = useState(false);

  const pendingTextAnswersRef = useRef<Record<string, unknown>>({});
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef(false);

  const handlePlayAudio = async (q: StudentQuestionDto) => {
    setMediaNotice(null);
    if (attemptId.startsWith('prev-')) {
      const cap = q.maxAudioReplays ?? 3;
      const currentLeft = mediaReplaysLeft[q.id] ?? cap;
      if (currentLeft <= 0) {
        setMediaNotice('Batas pemutaran audio soal ini sudah habis.');
        return;
      }
      setMediaReplaysLeft((prev) => ({ ...prev, [q.id]: currentLeft - 1 }));
      setMediaNotice(`Audio soal diputar (Mode Contoh, sisa ${currentLeft - 1} kali).`);
      return;
    }
    try {
      const res = await requestQuestionMediaUrlApi(attemptId, q.id, participantToken);
      setMediaUrls((prev) => ({ ...prev, [q.id]: res.url }));
      setMediaReplaysLeft((prev) => ({ ...prev, [q.id]: res.remainingReplays }));
    } catch (err) {
      setMediaNotice(err instanceof Error ? err.message : 'Batas pemutaran audio telah tercapai.');
    }
  };

  useEffect(() => {
    if (initialData && initialData.questions.length > 0) return;
    getAttemptRuntimeApi(attemptId, participantToken)
      .then((res) => {
        setTitle(res.title);
        setMode(res.mode);
        setQuestions(res.questions);
        setRemainingSeconds(res.remainingSeconds);
        const map: Record<string, unknown> = {};
        for (const a of res.answers) map[a.questionId] = a.payload;
        setAnswers(map);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat paket soal.');
      });
  }, [attemptId, participantToken, initialData]);

  // Countdown tick
  useEffect(() => {
    if (submittedSummary) return;
    const t = setInterval(() => {
      setRemainingSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [submittedSummary]);

  // Mobile-aware heartbeat + visibility telemetry + online/offline status
  useEffect(() => {
    const onOnline = () => setNetworkWarning(false);
    const onOffline = () => setNetworkWarning(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (submittedSummary || attemptId.startsWith('prev-')) {
      return () => {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      };
    }

    const hb = setInterval(() => {
      void sendAttemptHeartbeatApi(attemptId, [], participantToken)
        .then(() => setNetworkWarning(false))
        .catch(() => setNetworkWarning(true));
    }, 30_000);
    const onVis = () => {
      if (document.hidden) {
        void sendAttemptHeartbeatApi(
          attemptId,
          [{ eventType: 'TAB_HIDDEN', severity: 'LOW' }],
          participantToken
        )
          .then(() => setNetworkWarning(false))
          .catch(() => setNetworkWarning(true));
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(hb);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [attemptId, participantToken, submittedSummary]);

  const flushPendingTextAnswers = async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const entries = Object.entries(pendingTextAnswersRef.current);
    pendingTextAnswersRef.current = {};
    if (entries.length === 0 || attemptId.startsWith('prev-')) return;
    setSaveLabel('Menyimpan...');
    try {
      await saveAttemptAnswersApi(
        attemptId,
        entries.map(([questionId, payload]) => ({ questionId, payload })),
        participantToken
      );
      setSaveLabel('Tersimpan otomatis');
    } catch (err) {
      setSaveLabel(err instanceof Error ? err.message : 'Gagal menyimpan otomatis');
    }
  };

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const handleSelectAnswer = async (questionId: string, payload: unknown) => {
    setAnswers((prev) => ({ ...prev, [questionId]: payload }));
    setCheckedResults((prev) => {
      if (!(questionId in prev)) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    if (attemptId.startsWith('prev-')) {
      setSaveLabel('Tersimpan (Contoh)');
      return;
    }
    setSaveLabel('Menyimpan...');
    try {
      await saveAttemptAnswersApi(attemptId, [{ questionId, payload }], participantToken);
      setSaveLabel('Tersimpan otomatis');
    } catch (err) {
      setSaveLabel(err instanceof Error ? err.message : 'Gagal menyimpan otomatis');
    }
  };

  const handleTextAnswerChange = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    setCheckedResults((prev) => {
      if (!(questionId in prev)) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    if (attemptId.startsWith('prev-')) {
      setSaveLabel('Tersimpan (Contoh)');
      return;
    }
    pendingTextAnswersRef.current[questionId] = value;
    setSaveLabel('Menunggu simpan...');
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      void flushPendingTextAnswers();
    }, 450);
  };

  const handleCheckPracticeQuestion = async (q: StudentQuestionDto) => {
    setErrorMsg(null);
    const val = answers[q.id];
    const hasAnswer = Array.isArray(val)
      ? val.length > 0
      : typeof val === 'object' && val !== null
        ? Object.keys(val).length > 0
        : val !== undefined && val !== null && String(val).trim() !== '';

    if (!hasAnswer) {
      setErrorMsg('Pilih atau ketik jawaban terlebih dahulu sebelum memeriksa.');
      return;
    }

    if (attemptId.startsWith('prev-')) {
      let ok = true;
      if (q.id === 'prev-iq1') {
        ok = Array.isArray(val) && val.join(' ').trim().toLowerCase() === 'masjid agung is historic';
      } else if (q.id === 'prev-iq2') {
        ok = val === 'a';
      }
      const previewResult: PracticeCheckResultDto = {
        questionId: q.id,
        autoGraded: true,
        correct: ok,
        earnedPoints: ok ? q.points : 0,
        maxPoints: q.points,
        explanation: q.explanation ?? null,
      };
      setCheckedResults((prev) => ({ ...prev, [q.id]: previewResult }));
      setPracticeStreak((prev) => (ok ? prev + 1 : 0));
      return;
    }

    await flushPendingTextAnswers();
    setCheckingQuestionId(q.id);
    try {
      const res = await checkPracticeQuestionApi(attemptId, q.id, val, participantToken);
      setCheckedResults((prev) => ({ ...prev, [q.id]: res }));
      if (res.autoGraded) {
        setPracticeStreak((prev) => (res.correct ? prev + 1 : 0));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memeriksa jawaban soal.');
    } finally {
      setCheckingQuestionId(null);
    }
  };

  const answeredCount = questions.filter((q) => {
    const val = answers[q.id];
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === 'object' && val !== null) return Object.keys(val).length > 0;
    return val !== undefined && val !== null && String(val).trim() !== '';
  }).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  const handleSubmit = async (force = false) => {
    if (!force && unansweredCount > 0) {
      setConfirmSubmitOpen(true);
      return;
    }
    setConfirmSubmitOpen(false);
    setErrorMsg(null);
    await flushPendingTextAnswers();
    if (attemptId.startsWith('prev-')) {
      const previewResults: AttemptQuestionResultDto[] = questions.map((q) => {
        const val = answers[q.id];
        const hasVal = Array.isArray(val)
          ? val.length > 0
          : typeof val === 'object' && val !== null
            ? Object.keys(val).length > 0
            : val !== undefined && val !== null && String(val).trim() !== '';
        return {
          questionId: q.id,
          prompt: q.prompt,
          type: q.type,
          autoGraded: true,
          correct: hasVal,
          earnedPoints: hasVal ? q.points : 0,
          maxPoints: q.points,
          explanation: q.explanation ?? null,
        };
      });
      const earned = previewResults.reduce((sum, item) => sum + item.earnedPoints, 0);
      const total = previewResults.reduce((sum, item) => sum + item.maxPoints, 0) || 100;
      setSubmittedSummary({
        autoScore: earned,
        maxTotalScore: total,
        pendingManualCount: 0,
        questionResults: previewResults,
      });
      return;
    }
    try {
      const res = await submitAttemptApi(attemptId, participantToken);
      setSubmittedSummary(res.summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengumpulkan ujian.');
    }
  };

  useEffect(() => {
    if (remainingSeconds === 0 && !submittedSummary && !autoSubmittedRef.current && questions.length > 0) {
      autoSubmittedRef.current = true;
      void handleSubmit(true);
    }
  }, [remainingSeconds, submittedSummary, questions.length]);

  useEffect(() => {
    if (submittedSummary || runnerLayout !== 'focus' || questions.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        setFocusIdx((i) => Math.min(questions.length - 1, i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submittedSummary, runnerLayout, questions.length]);

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;

  if (submittedSummary) {
    const accuracyPct =
      submittedSummary.maxTotalScore > 0
        ? Math.round((submittedSummary.autoScore / submittedSummary.maxTotalScore) * 100)
        : 0;
    const questionBreakdown = submittedSummary.questionResults ?? [];
    return (
      <div className="min-h-screen bg-[#FAF8F5] px-4 py-8">
        <div className="mx-auto w-full max-w-2xl space-y-5 rounded-3xl border border-[#E2D9C8] bg-white p-6 shadow-sm sm:p-7">
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#5F8F72]" />
            <h1 className="mt-3 font-display text-xl font-bold text-[#0D3B66]">Jawaban Berhasil Dikumpulkan</h1>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-[#4B586B]">
              <span>
                Skor Objektif:{' '}
                <strong className="font-mono-code text-[#0D3B66]">{submittedSummary.autoScore}</strong> /{' '}
                {submittedSummary.maxTotalScore}
              </span>
              <span className="inline-flex items-center rounded-full bg-[#EAF4EE] px-2.5 py-0.5 font-mono-code font-bold text-[#2B593F]">
                {accuracyPct}%
              </span>
            </div>
            {submittedSummary.pendingManualCount > 0 && (
              <p className="mt-1.5 text-xs text-[#7A5A12]">
                {submittedSummary.pendingManualCount} soal uraian menunggu konfirmasi penilaian Ibu Uus.
              </p>
            )}
          </div>

          {questionBreakdown.length > 0 && (
            <div className="space-y-2.5 border-t border-[#E2D9C8] pt-4">
              <h2 className="font-display text-sm font-bold text-[#0D3B66]">Rincian Hasil Per Soal</h2>
              <div className="space-y-2">
                {questionBreakdown.map((item, rIdx) => (
                  <div
                    key={item.questionId}
                    className={`rounded-2xl border p-3.5 text-xs ${
                      item.correct === true
                        ? 'border-[#5F8F72]/40 bg-[#EAF4EE]/60'
                        : item.correct === false
                          ? 'border-[#D65A71]/40 bg-[#FDECEE]/60'
                          : 'border-[#E2D9C8] bg-[#FAF8F5]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0D3B66]">Soal {rIdx + 1}</span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            item.correct === true
                              ? 'bg-[#EAF4EE] text-[#2B593F]'
                              : item.correct === false
                                ? 'bg-[#FDECEE] text-[#A61D2F]'
                                : 'bg-[#FEF6E2] text-[#7A5A12]'
                          }`}
                        >
                          {item.correct === true ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>Benar</span>
                            </>
                          ) : item.correct === false ? (
                            <>
                              <XCircle className="h-3 w-3" />
                              <span>Perlu Diperbaiki</span>
                            </>
                          ) : (
                            <span>Menunggu Penilaian Ibu Uus</span>
                          )}
                        </span>
                        <span className="font-mono-code font-bold text-[#0D3B66]">
                          {item.earnedPoints}/{item.maxPoints} poin
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[#1E293B]">{item.prompt}</p>
                    {item.explanation && (
                      <p className="mt-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-[#2B593F]">
                        <strong>Penjelasan:</strong> {item.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={onExit}
              className="cursor-pointer rounded-xl bg-[#0D3B66] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  const modeLabel = mode === 'practice' ? 'Latihan' : mode === 'strict' ? 'Ujian Resmi' : 'Kuis';
  const safeFocusIdx = questions.length > 0 ? Math.min(focusIdx, questions.length - 1) : 0;
  const visibleQuestions =
    runnerLayout === 'focus' && questions.length > 0 ? [questions[safeFocusIdx]] : questions;

  const isInteractiveWidgetType = (q: StudentQuestionDto): boolean =>
    q.type === 'word_arrangement' ||
    q.type === 'sentence_construction' ||
    q.type === 'ordering' ||
    q.type === 'matching' ||
    q.type === 'fill_in_blanks' ||
    q.type === 'true_false' ||
    q.type === 'multiple_select' ||
    q.type === 'multiple_choice' ||
    q.type === 'dropdown' ||
    q.type === 'image_based' ||
    q.type === 'audio_based' ||
    q.type === 'video_based' ||
    q.type === 'listening_comprehension' ||
    q.type === 'reading_comprehension';

  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#FAF8F5] p-4 md:p-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="space-y-3 rounded-2xl border border-[#E2D9C8] bg-white px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold text-[#0D3B66]">{title}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B586B]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />
                <span>Jenis: {modeLabel}</span>
                <span>|</span>
                <span>Penyimpanan: {saveLabel}</span>
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]">
                  Terjawab {answeredCount}/{questions.length} soal
                </span>
                {mode === 'practice' && practiceStreak > 0 && (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-[11px] font-bold text-[#7A5A12]">
                    Benar berturut-turut: {practiceStreak}
                  </span>
                )}
              </div>
            </div>
            <div className="font-mono-code flex items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-sm font-bold tabular-nums text-white">
              <Clock className="h-4 w-4 text-[#C79A3A]" />
              <span>
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </span>
            </div>
          </div>

          {networkWarning && (
            <div className="rounded-xl border border-[#E8D5A3] bg-[#FEF9EA] px-3.5 py-2 text-xs font-medium text-[#7A5A12]">
              Koneksi internet sedang tidak stabil; jawaban Anda tetap aman di layar ini dan akan dikirim saat tersambung kembali.
            </div>
          )}

          {/* Duolingo-style Progress Bar + Layout Switcher */}
          {questions.length > 0 && (
            <div className="space-y-2 border-t border-[#E2D9C8] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRunnerLayout('focus')}
                    className={`inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg px-3 py-1 font-semibold ${
                      runnerLayout === 'focus' ? 'bg-[#0D3B66] text-white' : 'bg-[#FAF8F5] text-[#4B586B]'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Satu Per Satu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRunnerLayout('all')}
                    className={`inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center gap-1 rounded-lg px-3 py-1 font-semibold ${
                      runnerLayout === 'all' ? 'bg-[#0D3B66] text-white' : 'bg-[#FAF8F5] text-[#4B586B]'
                    }`}
                  >
                    <LayoutList className="h-3.5 w-3.5" />
                    <span>Semua Soal</span>
                  </button>
                </div>
                <span className="font-mono-code text-[11px] font-bold text-[#2B593F]">{progressPct}% selesai</span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-[#F2EDE4]">
                <div
                  className="h-full rounded-full bg-[#5F8F72] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {questions.map((qItem, qIndex) => {
                  const val = answers[qItem.id];
                  const done = Array.isArray(val)
                    ? val.length > 0
                    : typeof val === 'object' && val !== null
                      ? Object.keys(val).length > 0
                      : val !== undefined && val !== null && String(val).trim() !== '';
                  const current = runnerLayout === 'focus' && safeFocusIdx === qIndex;
                  return (
                    <button
                      key={qItem.id}
                      type="button"
                      onClick={() => {
                        setRunnerLayout('focus');
                        setFocusIdx(qIndex);
                      }}
                      className={`font-mono-code min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer rounded-lg border px-2 text-[11px] font-bold transition-colors ${
                        current
                          ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                          : done
                            ? 'border-[#5F8F72] bg-[#EAF4EE] text-[#2B593F]'
                            : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#6E7A8A]'
                      }`}
                    >
                      {qIndex + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </header>

        {errorMsg && (
          <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-3 text-xs font-medium text-[#A61D2F]">
            {errorMsg}
          </div>
        )}

        <div className="space-y-4">
          {visibleQuestions.map((q) => {
            const idx = questions.findIndex((item) => item.id === q.id);
            const qVal = answers[q.id];
            const isAnswered = Array.isArray(qVal)
              ? qVal.length > 0
              : typeof qVal === 'object' && qVal !== null
                ? Object.keys(qVal).length > 0
                : qVal !== undefined && qVal !== null && String(qVal).trim() !== '';
            return (
            <div key={q.id} className="rounded-2xl border border-[#E2D9C8] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#6E7A8A]">
                <span>Soal {idx + 1} dari {questions.length}</span>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isAnswered ? 'bg-[#EAF4EE] text-[#2B593F]' : 'bg-[#FAF8F5] text-[#6E7A8A]'
                    }`}
                  >
                    {isAnswered ? 'Sudah dijawab' : 'Belum dijawab'}
                  </span>
                  <span className="font-mono-code">{q.points} poin</span>
                </div>
              </div>
              {q.type !== 'fill_in_blanks' && (
                <p className="mt-2 text-base font-medium leading-relaxed text-[#1E293B]">{q.prompt}</p>
              )}

              {(q.type === 'listening_comprehension' || q.type === 'audio_based') && (
                <div className="mt-3 space-y-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePlayAudio(q)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#0D3B66] px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Putar Audio Soal</span>
                    </button>
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5A12]">
                      Sisa putar audio: {mediaReplaysLeft[q.id] ?? q.maxAudioReplays ?? 10}x
                    </span>
                  </div>
                  {mediaNotice && <p className="text-[11px] font-medium text-[#7A5A12]">{mediaNotice}</p>}
                  {mediaUrls[q.id] && <audio controls src={mediaUrls[q.id]} className="w-full" />}
                </div>
              )}

              {isInteractiveWidgetType(q) ? (
                <InteractiveQuestionInput
                  question={q}
                  value={answers[q.id]}
                  onChange={(nextVal) => {
                    if (q.type === 'fill_in_blanks') {
                      handleTextAnswerChange(q.id, String(nextVal ?? ''));
                    } else {
                      void handleSelectAnswer(q.id, nextVal);
                    }
                  }}
                />
              ) : q.type === 'short_answer' || q.type === 'numerical' ? (
                <input
                  type={q.type === 'numerical' ? 'number' : 'text'}
                  value={typeof answers[q.id] === 'string' || typeof answers[q.id] === 'number' ? String(answers[q.id]) : ''}
                  onChange={(e) => handleTextAnswerChange(q.id, e.target.value)}
                  placeholder={q.type === 'numerical' ? 'Masukkan angka jawaban...' : 'Ketik jawaban singkat Anda...'}
                  className="mt-3 min-h-[44px] w-full rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
                />
              ) : q.type === 'speaking_response' ? (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0D3B66]">
                    <Mic className="h-3.5 w-3.5 text-[#D65A71]" />
                    <span>Catatan Jawaban Lisan (Speaking)</span>
                  </div>
                  <textarea
                    rows={3}
                    value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                    onChange={(e) => handleTextAnswerChange(q.id, e.target.value)}
                    placeholder="Tulis ringkasan jawaban lisan Anda atau catatan rekaman..."
                    className="w-full rounded-xl border border-[#C4B7A0] p-3 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
                  />
                </div>
              ) : (
                <textarea
                  rows={4}
                  value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                  onChange={(e) => handleTextAnswerChange(q.id, e.target.value)}
                  placeholder="Tulis jawaban Anda..."
                  className="mt-3 w-full rounded-xl border border-[#C4B7A0] p-3 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
                />
              )}

              {mode === 'practice' && (
                <div className="mt-4 space-y-2.5 border-t border-[#E2D9C8] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={checkingQuestionId === q.id}
                      onClick={() => void handleCheckPracticeQuestion(q)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{checkingQuestionId === q.id ? 'Memeriksa...' : 'Periksa Jawaban'}</span>
                    </button>
                    {checkedResults[q.id]?.autoGraded && checkedResults[q.id]?.correct === false && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleSelectAnswer(q.id, '');
                        }}
                        className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Ulangi Soal</span>
                      </button>
                    )}
                  </div>

                  {checkedResults[q.id] && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        !checkedResults[q.id].autoGraded
                          ? 'border-[#C4B7A0] bg-[#FAF8F5] text-[#0D3B66]'
                          : checkedResults[q.id].correct
                            ? 'border-[#5F8F72]/50 bg-[#EAF4EE] text-[#2B593F]'
                            : 'border-[#D65A71]/50 bg-[#FDECEE] text-[#A61D2F]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        {!checkedResults[q.id].autoGraded ? (
                          <span>Jawaban tersimpan untuk dinilai oleh Ibu Uus.</span>
                        ) : checkedResults[q.id].correct ? (
                          <>
                            <Check className="h-4 w-4 shrink-0" />
                            <span>Benar! (+{checkedResults[q.id].earnedPoints} poin)</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4 shrink-0" />
                            <span>Belum tepat. Coba perbaiki jawaban lalu periksa lagi.</span>
                          </>
                        )}
                      </div>
                      {(checkedResults[q.id].explanation || q.explanation) && (
                        <div className="mt-1.5 text-[11px]">
                          <strong>Pembahasan:</strong> {checkedResults[q.id].explanation || q.explanation}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            );
          })}
        </div>

        {runnerLayout === 'focus' && questions.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={safeFocusIdx === 0}
              onClick={() => setFocusIdx((i) => Math.max(0, i - 1))}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-xl border border-[#C4B7A0] bg-white px-4 py-2 text-xs font-semibold text-[#0D3B66] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Sebelumnya</span>
            </button>
            <button
              type="button"
              disabled={safeFocusIdx >= questions.length - 1}
              onClick={() => setFocusIdx((i) => Math.min(questions.length - 1, i + 1))}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              <span>Soal Berikutnya</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {confirmSubmitOpen && (
          <div className="rounded-2xl border border-[#C79A3A] bg-[#FEF6E2] p-4 text-xs text-[#7A5A12]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="font-bold">
                  Masih ada {unansweredCount} soal yang belum dijawab. Tetap kumpulkan jawaban sekarang?
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSubmit(true)}
                    className="min-h-[44px] cursor-pointer rounded-xl bg-[#D65A71] px-4 py-2 font-semibold text-white"
                  >
                    Ya, Kumpulkan Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(false)}
                    className="min-h-[44px] cursor-pointer rounded-xl border border-[#C4B7A0] bg-white px-4 py-2 font-semibold text-[#0D3B66]"
                  >
                    Periksa Kembali
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleSubmit(false)}
            className="min-h-[48px] cursor-pointer rounded-xl bg-[#D65A71] px-6 py-3 text-sm font-semibold text-white"
          >
            Kumpulkan Jawaban Final
          </button>
        </div>
      </div>
    </div>
  );
}
