import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Mic,
  Send,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';

export function StatusLine({
  tone,
  label,
}: {
  tone: 'idle' | 'recording' | 'thinking' | 'awaiting' | 'preview' | 'error';
  label: string;
}) {
  const dotClass =
    tone === 'recording' || tone === 'error'
      ? 'bg-[#D65A71]'
      : tone === 'awaiting' || tone === 'preview'
        ? 'bg-[#C79A3A]'
        : tone === 'thinking'
          ? 'bg-[#0D3B66]'
          : 'bg-[#5F8F72]';

  return (
    <div className="inline-flex min-w-0 items-center gap-1.5 text-xs text-[#4B586B]">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
      <span key={`${tone}-${label}`} className="ai-status-line-item truncate">
        {label}
      </span>
    </div>
  );
}

export function ThoughtLine({
  active,
  steps,
  durationSec = 0,
  defaultExpanded = false,
}: {
  active: boolean;
  steps: string[];
  durationSec?: number;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [elapsedTenths, setElapsedTenths] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsedTenths(Math.max(1, Math.round(durationSec * 10)));
      return;
    }
    setElapsedTenths(0);
    const timer = window.setInterval(() => {
      setElapsedTenths((t) => t + 1);
    }, 100);
    return () => window.clearInterval(timer);
  }, [active, durationSec]);

  const secLabel = `${(elapsedTenths / 10).toFixed(1)} dtk`;

  if (active) {
    return (
      <div className="rounded-xl border border-[#C79A3A]/45 bg-[#FFFDF9] px-3 py-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="ai-thought-shimmer font-semibold">Sedang memeriksa permintaan Ibu...</span>
          <span className="font-mono-code shrink-0 text-[11px] font-semibold text-[#7A5A12]">
            {secLabel}
          </span>
        </div>
        {steps.length > 0 && (
          <ul className="mt-1.5 space-y-1 text-[11px] text-[#4B586B]">
            {steps.map((step) => (
              <li key={step} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C79A3A]" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#4B586B] hover:border-[#C4B7A0] hover:text-[#0D3B66]"
      >
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
        />
        <span>Diproses dalam</span>
        <span className="font-mono-code font-semibold text-[#0D3B66]">{secLabel}</span>
      </button>
      {expanded && steps.length > 0 && (
        <ul className="mt-1.5 space-y-1 rounded-xl border border-[#E2D9C8] bg-white/90 px-3 py-2 text-[11px] text-[#4B586B]">
          {steps.map((step) => (
            <li key={step} className="flex items-center gap-1.5">
              <Check className="h-3 w-3 shrink-0 text-[#5F8F72]" />
              <span>{step}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CallChip({
  label,
  status,
  durationSec = 0,
}: {
  label: string;
  status: 'running' | 'success' | 'pending' | 'error';
  durationSec?: number;
}) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    if (status !== 'running') {
      setTicks(Math.max(1, Math.round(durationSec * 10)));
      return;
    }
    setTicks(0);
    const id = window.setInterval(() => setTicks((v) => v + 1), 100);
    return () => window.clearInterval(id);
  }, [durationSec, status]);

  const styleByStatus =
    status === 'success'
      ? 'border-[#5F8F72]/45 bg-[#EAF4EE] text-[#2B593F]'
      : status === 'pending'
        ? 'border-[#C79A3A]/55 bg-[#FEF6E2] text-[#7A5A12]'
        : status === 'error'
          ? 'ai-call-chip-shake border-[#D65A71]/60 bg-[#FDECEE] text-[#A61D2F]'
          : 'border-[#0D3B66]/25 bg-[#EBF3FA] text-[#0D3B66]';

  return (
    <div
      className={`ai-call-chip relative mb-2 inline-flex max-w-full items-center gap-1.5 overflow-hidden rounded-full border px-2.5 py-1 text-[11px] font-semibold ${styleByStatus}`}
    >
      {status === 'running' && (
        <span aria-hidden="true" className="ai-call-chip-fill pointer-events-none absolute inset-0" />
      )}
      <span className="relative z-10 inline-flex shrink-0 items-center">
        {status === 'success' ? (
          <Check className="h-3 w-3 text-[#5F8F72]" />
        ) : status === 'pending' ? (
          <ShieldAlert className="h-3 w-3 text-[#C79A3A]" />
        ) : status === 'error' ? (
          <AlertCircle className="h-3 w-3 text-[#A61D2F]" />
        ) : (
          <span className="h-2 w-2 rounded-full bg-[#0D3B66]" />
        )}
      </span>
      <span className="relative z-10 truncate">{label}</span>
      <span className="font-mono-code relative z-10 shrink-0 text-[10px] opacity-80">
        {(ticks / 10).toFixed(1)}d
      </span>
    </div>
  );
}

const REFINE_STAGE_LABEL: Record<'queued' | 'uploading' | 'refining' | 'complete', string> = {
  queued: 'Menyiapkan media',
  uploading: 'Mengunggah aman',
  refining: 'Menyamarkan identitas',
  complete: 'Siap dibaca',
};

export function RefineFrame({
  kind,
  src,
  filename,
  stage = 'complete',
}: {
  kind: 'image' | 'video';
  src: string;
  filename: string;
  stage?: 'queued' | 'uploading' | 'refining' | 'complete';
}) {
  const isProcessing = stage !== 'complete';

  return (
    <div className="space-y-1">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-[#F2EDE4]">
        {kind === 'image' ? (
          <img
            src={src}
            alt={filename}
            className={`h-full w-full object-cover transition-opacity duration-300 ${
              isProcessing ? 'opacity-70' : 'opacity-100'
            }`}
          />
        ) : (
          <video
            src={src}
            controls
            playsInline
            className="h-full w-full bg-black object-contain"
          />
        )}
        {isProcessing && (
          <>
            <span aria-hidden="true" className="ai-refine-sweep pointer-events-none absolute inset-0" />
            <span className="absolute bottom-2 left-2 rounded-full bg-[#0D3B66]/90 px-2.5 py-0.5 text-[10px] font-semibold text-white">
              {REFINE_STAGE_LABEL[stage]}
            </span>
          </>
        )}
      </div>
      <div className="truncate px-1 text-[11px] opacity-90">{filename}</div>
    </div>
  );
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoicePill({
  recording,
  elapsedSec,
  onStart,
  onStop,
  onCancel,
}: {
  recording: boolean;
  elapsedSec: number;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
}) {
  const dragStartRef = useRef<number | null>(null);
  const [slideX, setSlideX] = useState(0);

  if (!recording) {
    return (
      <button
        type="button"
        onClick={onStart}
        title="Rekam suara langsung"
        className="flex min-w-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-[#FAF8F5] px-1 py-1.5 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
      >
        <Mic className="h-3 w-3 shrink-0 text-[#D65A71]" />
        <span>Rekam</span>
      </button>
    );
  }

  const onSlidePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragStartRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onSlidePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null) return;
    const dx = Math.max(-72, Math.min(0, e.clientX - dragStartRef.current));
    setSlideX(dx);
    if (dx <= -56) {
      dragStartRef.current = null;
      setSlideX(0);
      onCancel();
    }
  };

  const onSlidePointerUp = () => {
    dragStartRef.current = null;
    setSlideX(0);
  };

  return (
    <div className="ai-voice-pill flex w-full items-center justify-between gap-2 rounded-xl border border-[#D65A71]/60 bg-[#FDECEE] px-2.5 py-2 text-xs text-[#A61D2F]">
      <div className="flex shrink-0 items-center gap-2">
        <span aria-hidden="true" className="flex h-4 items-end gap-0.5">
          {[0, 120, 240, 90, 190].map((delayMs, idx) => (
            <span
              key={idx}
              className="ai-voice-eq-bar h-3.5 w-1 rounded-full bg-[#D65A71]"
              style={{ animationDelay: `${delayMs}ms` }}
            />
          ))}
        </span>
        <span className="font-mono-code font-bold">{formatClock(elapsedSec)}</span>
      </div>

      <div
        onPointerDown={onSlidePointerDown}
        onPointerMove={onSlidePointerMove}
        onPointerUp={onSlidePointerUp}
        onPointerCancel={onSlidePointerUp}
        style={{ transform: `translate3d(${slideX}px, 0, 0)` }}
        className="touch-none inline-flex min-w-0 flex-1 cursor-grab items-center justify-center gap-1 select-none truncate text-[11px] font-medium text-[#A61D2F]/85 active:cursor-grabbing"
      >
        <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">Geser kiri untuk batal</span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Batalkan rekaman suara"
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[#D65A71]/40 bg-white p-1.5 text-[#A61D2F] hover:bg-[#FFFDF9]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onStop}
          aria-label="Selesai rekam suara"
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#D65A71] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95"
        >
          <Square className="h-3 w-3 shrink-0" />
          <span>Stop</span>
        </button>
      </div>
    </div>
  );
}

export function PromptBar({
  dragging,
  sending,
  canSend,
  onSubmit,
  onDragOver,
  onDragLeave,
  onDrop,
  topNotice,
  children,
  toolbar,
  footerHint = 'Enter untuk kirim',
}: {
  dragging: boolean;
  sending: boolean;
  canSend: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLFormElement>) => void;
  onDragLeave: (e: React.DragEvent<HTMLFormElement>) => void;
  onDrop: (e: React.DragEvent<HTMLFormElement>) => void;
  topNotice?: ReactNode;
  children: ReactNode;
  toolbar: ReactNode;
  footerHint?: string;
}) {
  return (
    <form
      onSubmit={onSubmit}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className="border-t border-[#E2D9C8] bg-[#FAF8F5] p-3"
    >
      {topNotice}
      <div
        className={`ai-prompt-bar rounded-2xl border p-2.5 ${
          dragging
            ? 'border-[#0D3B66] bg-[#EBF3FA]/50 ring-2 ring-[#C79A3A]/40'
            : 'border-[#C4B7A0] bg-white focus-within:border-[#0D3B66] focus-within:ring-2 focus-within:ring-[#0D3B66]/10'
        }`}
      >
        {dragging && (
          <div className="mb-1.5 rounded-lg border border-dashed border-[#0D3B66]/40 bg-[#FAF8F5] px-2.5 py-1.5 text-center text-[11px] font-semibold text-[#0D3B66]">
            Lepaskan foto, video, suara, atau dokumen di sini
          </div>
        )}
        {children}
        {toolbar}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] text-[#6E7A8A]">
            <span>{footerHint}</span>
            <ChevronRight className="h-3 w-3 opacity-60" />
          </span>
          <button
            type="submit"
            disabled={sending || !canSend}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? 'Memproses...' : 'Kirim'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
