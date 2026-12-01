import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, ChevronRight, GripVertical, Loader2, Star } from 'lucide-react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface BranchedMenuItem {
  id: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
  tone?: 'navy' | 'gold' | 'sage' | 'rose';
  onSelect: () => void;
}

const BRANCH_TONE_CLASS: Record<NonNullable<BranchedMenuItem['tone']>, string> = {
  navy: 'border-[#0D3B66]/20 bg-[#EBF3FA]/55 text-[#0D3B66] hover:border-[#0D3B66] hover:bg-[#EBF3FA]',
  gold: 'border-[#C79A3A]/35 bg-[#FEF6E2]/70 text-[#7A5A12] hover:border-[#C79A3A] hover:bg-[#FEF6E2]',
  sage: 'border-[#5F8F72]/30 bg-[#EAF4EE]/70 text-[#2B593F] hover:border-[#5F8F72] hover:bg-[#EAF4EE]',
  rose: 'border-[#D65A71]/30 bg-[#FDECEE]/70 text-[#A6344B] hover:border-[#D65A71] hover:bg-[#FDECEE]',
};

export function BranchedMenu({
  label,
  icon,
  items,
  align = 'right',
  className = '',
}: {
  label: string;
  icon?: ReactNode;
  items: BranchedMenuItem[];
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
          open
            ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
            : 'border-[#C79A3A]/60 bg-[#FEF6E2] text-[#7A5A12] hover:border-[#0D3B66] hover:bg-[#F6E8D2]'
        }`}
      >
        {icon}
        <span>{label}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`ws-branch-panel absolute top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#C4B7A0] bg-white p-3 shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">
            Pilih Tindakan Cepat
          </div>
          <div className="relative space-y-2 pl-6">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2 bottom-2 left-2.5 w-[1.5px] bg-[#E2D9C8]"
            />
            {items.map((item, idx) => {
              const toneCls = BRANCH_TONE_CLASS[item.tone ?? 'navy'];
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  style={{ '--branch-idx': idx } as CSSProperties}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`ws-branch-node relative flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${toneCls}`}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 -left-3.5 h-[1.5px] w-3.5 -translate-y-1/2 bg-[#C79A3A]/75"
                  />
                  {item.icon && <span className="shrink-0">{item.icon}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold">{item.label}</div>
                    {item.hint && <div className="truncate text-[11px] opacity-80">{item.hint}</div>}
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-65" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function WarmTooltip({
  content,
  shortcut,
  side = 'bottom',
  children,
  className = '',
}: {
  content: string;
  shortcut?: string;
  side?: 'top' | 'bottom';
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`ws-tooltip-host relative inline-flex ${className}`}>
      {children}
      <span
        role="tooltip"
        className={`ws-warm-tooltip pointer-events-none absolute left-1/2 z-50 hidden max-w-xs items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#C79A3A]/45 bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-medium text-[#0D3B66] shadow-md sm:inline-flex ${
          side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
        }`}
      >
        <span>{content}</span>
        {shortcut && (
          <span className="font-mono-code rounded bg-[#F6E8D2] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5A12]">
            {shortcut}
          </span>
        )}
      </span>
    </span>
  );
}

export function HoldButton({
  label,
  holdingLabel = 'Terus tahan...',
  doneLabel = 'Selesai',
  holdMs = 900,
  tone = 'danger',
  disabled = false,
  onComplete,
  className = '',
  ariaLabel,
}: {
  label: string;
  holdingLabel?: string;
  doneLabel?: string;
  holdMs?: number;
  tone?: 'danger' | 'navy' | 'sage';
  disabled?: boolean;
  onComplete: () => void | Promise<void>;
  className?: string;
  ariaLabel?: string;
}) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const rafRef = useRef(0);
  const completedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const stopHold = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setHolding(false);
    if (!completedRef.current) {
      setProgress(0);
    }
  };

  const triggerDone = () => {
    completedRef.current = true;
    setHolding(false);
    setProgress(100);
    setDone(true);
    void Promise.resolve(onComplete()).finally(() => {
      window.setTimeout(() => {
        setDone(false);
        setProgress(0);
        completedRef.current = false;
      }, 1100);
    });
  };

  const startHold = () => {
    if (disabled || done || holding) return;
    completedRef.current = false;
    setHolding(true);
    const effectiveHoldMs = prefersReducedMotion() ? Math.min(350, holdMs) : holdMs;
    const startAt = performance.now();

    const tick = (now: number) => {
      const pct = Math.min(100, ((now - startAt) / effectiveHoldMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        rafRef.current = 0;
        triggerDone();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      startHold();
    }
  };

  const handleKeyUp = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      stopHold();
    }
  };

  const baseTone =
    tone === 'navy'
      ? 'border-[#0D3B66] bg-[#EBF3FA] text-[#0D3B66]'
      : tone === 'sage'
        ? 'border-[#5F8F72] bg-[#EAF4EE] text-[#2B593F]'
        : 'border-[#D65A71] bg-[#FDECEE] text-[#A61D2F]';

  const fillTone =
    tone === 'navy'
      ? 'bg-[#0D3B66]'
      : tone === 'sage'
        ? 'bg-[#5F8F72]'
        : 'bg-[#A61D2F]';

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      className={`relative inline-flex select-none items-center justify-center overflow-hidden rounded-xl border px-3.5 py-2 text-xs font-semibold transition-transform disabled:cursor-not-allowed disabled:opacity-50 ${baseTone} ${
        holding ? 'scale-[0.98]' : 'cursor-pointer'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`ws-hold-fill pointer-events-none absolute inset-y-0 left-0 ${fillTone}`}
        style={{ width: `${progress}%`, opacity: holding || done ? 0.92 : 0 }}
      />
      <span className={`relative z-10 inline-flex items-center gap-1.5 ${progress > 45 || done ? 'text-white' : ''}`}>
        {done && <Check className="h-3.5 w-3.5 shrink-0" />}
        <span>{done ? doneLabel : holding ? holdingLabel : label}</span>
      </span>
    </button>
  );
}

const DEFAULT_PEEK_LABELS = ['Perlu Bimbingan', 'Mulai Berkembang', 'Cukup Baik', 'Baik', 'Sangat Baik'];

export function PeekRating({
  value,
  onChange,
  labels = DEFAULT_PEEK_LABELS,
  size = 'sm',
  caption,
  className = '',
}: {
  value: number;
  onChange: (level: number) => void;
  labels?: string[];
  size?: 'sm' | 'md';
  caption?: string;
  className?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const activeLevel = hovered ?? value;
  const peekLabel = activeLevel > 0 ? labels[activeLevel - 1] ?? `Tingkat ${activeLevel}` : '';
  const iconCls = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const btnCls = size === 'md' ? 'h-8 w-8' : 'h-6 w-6';

  return (
    <div
      role="radiogroup"
      aria-label={caption ?? 'Penilaian cepat'}
      onMouseLeave={() => setHovered(null)}
      className={`inline-flex max-w-full flex-wrap items-center gap-1.5 ${className}`}
    >
      {caption && <span className="text-[11px] font-medium text-[#4B586B]">{caption}</span>}
      <div className="inline-flex items-center gap-0.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-1.5 py-0.5">
        {labels.map((lbl, i) => {
          const level = i + 1;
          const filled = activeLevel >= level;
          const dist = hovered === null ? 99 : Math.abs(hovered - level);
          const scaleStyle =
            dist === 0
              ? 'scale(1.2) translateY(-1px)'
              : dist === 1
                ? 'scale(1.08)'
                : 'scale(1)';

          return (
            <button
              key={lbl}
              type="button"
              role="radio"
              aria-checked={value === level}
              aria-label={lbl}
              title={lbl}
              onMouseEnter={() => setHovered(level)}
              onFocus={() => setHovered(level)}
              onBlur={() => setHovered(null)}
              onClick={() => onChange(level)}
              style={{ transform: prefersReducedMotion() ? undefined : scaleStyle }}
              className={`ws-peek-item inline-flex ${btnCls} cursor-pointer items-center justify-center rounded-lg ${
                filled ? 'text-[#C79A3A]' : 'text-[#C4B7A0] hover:text-[#C79A3A]'
              }`}
            >
              <Star className={`${iconCls} ${filled ? 'fill-[#C79A3A]' : ''}`} />
            </button>
          );
        })}
      </div>
      {peekLabel && (
        <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-2 py-0.5 text-[11px] font-semibold text-[#7A5A12]">
          {peekLabel}
        </span>
      )}
    </div>
  );
}

export function SlideCommit({
  label,
  committingLabel = 'Menjalankan...',
  doneLabel = 'Disetujui',
  tone = 'navy',
  disabled = false,
  onCommit,
  className = '',
}: {
  label: string;
  committingLabel?: string;
  doneLabel?: string;
  tone?: 'navy' | 'sage' | 'gold';
  disabled?: boolean;
  onCommit: () => void | Promise<void>;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const maxTravelRef = useRef(1);
  const [dragPx, setDragPx] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'committing' | 'done'>('idle');

  const triggerCommit = () => {
    if (disabled || phase !== 'idle') return;
    setPhase('committing');
    void Promise.resolve(onCommit())
      .then(() => {
        setPhase('done');
      })
      .catch(() => {
        setPhase('idle');
        setDragPx(0);
      });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || phase !== 'idle' || !trackRef.current) return;
    draggingRef.current = true;
    startXRef.current = e.clientX;
    maxTravelRef.current = Math.max(40, trackRef.current.clientWidth - 44);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    const dx = Math.max(0, Math.min(maxTravelRef.current, e.clientX - startXRef.current));
    setDragPx(dx);
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (dragPx >= maxTravelRef.current * 0.78) {
      setDragPx(maxTravelRef.current);
      triggerCommit();
    } else {
      setDragPx(0);
    }
  };

  if (phase === 'done') {
    return (
      <div className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#5F8F72] px-4 py-2 text-xs font-bold text-white ${className}`}>
        <Check className="h-4 w-4 shrink-0" />
        <span>{doneLabel}</span>
      </div>
    );
  }

  const pct = maxTravelRef.current > 0 ? Math.min(100, Math.round((dragPx / maxTravelRef.current) * 100)) : 0;
  const trackTheme =
    tone === 'sage'
      ? 'border-[#5F8F72]/50 bg-[#EAF4EE]'
      : tone === 'gold'
        ? 'border-[#C79A3A] bg-[#FEF6E2]'
        : 'border-[#0D3B66]/35 bg-[#EBF3FA]';

  const thumbTheme =
    tone === 'sage' ? 'bg-[#5F8F72]' : tone === 'gold' ? 'bg-[#7A5A12]' : 'bg-[#0D3B66]';

  return (
    <div
      ref={trackRef}
      className={`ws-slide-track relative flex min-h-[44px] w-full select-none items-center overflow-hidden rounded-xl border px-1.5 ${trackTheme} ${
        disabled ? 'opacity-55' : ''
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 opacity-20 ${thumbTheme}`}
        style={{ width: phase === 'committing' ? '100%' : `${Math.max(12, pct)}%` }}
      />
      <button
        type="button"
        disabled={disabled || phase === 'committing'}
        aria-label={label}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
            e.preventDefault();
            triggerCommit();
          }
        }}
        style={{ transform: `translate3d(${phase === 'committing' ? 0 : dragPx}px, 0, 0)` }}
        className={`ws-slide-thumb relative z-10 inline-flex h-8 w-8 shrink-0 cursor-grab items-center justify-center rounded-lg text-white shadow-xs active:cursor-grabbing ${thumbTheme}`}
      >
        {phase === 'committing' ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
      </button>
      <span className="pointer-events-none flex-1 truncate px-2 text-center text-xs font-bold text-[#0D3B66]">
        {phase === 'committing' ? committingLabel : label}
      </span>
    </div>
  );
}

export function ScrubField({
  id,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  scrubStep,
  unit,
  ariaLabel,
  required,
  className = '',
}: {
  id?: string;
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  scrubStep?: number;
  unit?: string;
  ariaLabel?: string;
  required?: boolean;
  className?: string;
}) {
  const dragStateRef = useRef<{ active: boolean; startX: number; startValue: number }>({
    active: false,
    startX: 0,
    startValue: value,
  });
  const [bounceDir, setBounceDir] = useState<-1 | 0 | 1>(0);
  const deltaStep = scrubStep ?? step;

  const clampValue = (raw: number) => {
    const rounded = Math.round(raw / step) * step;
    if (rounded < min) {
      setBounceDir(-1);
      window.setTimeout(() => setBounceDir(0), 230);
      return min;
    }
    if (rounded > max) {
      setBounceDir(1);
      window.setTimeout(() => setBounceDir(0), 230);
      return max;
    }
    return Number(rounded.toFixed(2));
  };

  const handleGripPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    dragStateRef.current = { active: true, startX: e.clientX, startValue: value };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleGripPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const stepsMoved = Math.trunc(dx / 8);
    const nextVal = clampValue(dragStateRef.current.startValue + stepsMoved * deltaStep);
    if (nextVal !== value) {
      onChange(nextVal);
    }
  };

  const handleGripPointerUp = () => {
    dragStateRef.current.active = false;
  };

  return (
    <div
      style={
        bounceDir !== 0 ? ({ '--bounce-dir': `${bounceDir * 3}px` } as CSSProperties) : undefined
      }
      className={`ws-scrub-field flex min-w-0 items-center overflow-hidden rounded-xl border border-[#C4B7A0] bg-white focus-within:border-[#0D3B66] ${
        bounceDir !== 0 ? 'ws-scrub-bounce' : ''
      } ${className}`}
    >
      <button
        type="button"
        title="Geser kanan atau kiri untuk mengubah angka"
        aria-label={`Geser untuk ubah ${ariaLabel ?? 'nilai angka'}`}
        onPointerDown={handleGripPointerDown}
        onPointerMove={handleGripPointerMove}
        onPointerUp={handleGripPointerUp}
        onPointerCancel={handleGripPointerUp}
        className="touch-none inline-flex shrink-0 cursor-ew-resize items-center justify-center border-r border-[#E2D9C8] bg-[#FAF8F5] px-1.5 py-2 text-[#7A5A12] hover:bg-[#F6E8D2]"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        required={required}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) {
            onChange(Math.max(min, Math.min(max, parsed)));
          }
        }}
        className="font-mono-code w-full min-w-0 bg-transparent px-2 py-1.5 text-center text-xs font-bold text-[#0D3B66] focus:outline-none"
      />
      {unit && (
        <span className="shrink-0 pr-2 text-[11px] font-medium text-[#6E7A8A]">{unit}</span>
      )}
    </div>
  );
}
