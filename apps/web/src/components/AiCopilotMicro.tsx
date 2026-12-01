import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  AtSign,
  Check,
  ChevronDown,
  ChevronLeft,
  Mic,
  Paperclip,
  Plus,
  Send,
  ShieldAlert,
  Slash,
  SlidersHorizontal,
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
        aria-label="Rekam suara langsung"
        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] text-[#D65A71] transition-colors hover:border-[#C4B7A0] hover:bg-[#F2EDE4]"
      >
        <Mic className="h-3.5 w-3.5 shrink-0" />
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

export interface PromptBarCommand {
  key: string;
  name: string;
  description: string;
  prompt: string;
}

export interface PromptBarSource {
  key: string;
  name: string;
  description: string;
  attach?: boolean;
  kind?: 'context' | 'image' | 'video' | 'audio' | 'document';
}

export interface PromptBarModel {
  key: string;
  name: string;
  tag: string;
}

export function PromptBar({
  id = 'ai-copilot-prompt',
  value,
  onChange,
  placeholder = 'Tulis permintaan, ketik / perintah atau @ sumber...',
  commands = [],
  sources = [],
  selectedSources = [],
  onToggleSource,
  onSelectAttachSource,
  models = [],
  selectedModel,
  onModelChange,
  efforts = ['Singkat', 'Seimbang', 'Mendalam'],
  selectedEffort = 'Seimbang',
  onEffortChange,
  busy,
  canSend,
  dragging,
  maxRows = 5,
  onSubmit,
  onStop,
  onPasteFiles,
  onDragOver,
  onDragLeave,
  onDrop,
  topNotice,
  toolbar,
  voiceSlot,
  recordingSlot,
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  commands?: PromptBarCommand[];
  sources?: PromptBarSource[];
  selectedSources?: string[];
  onToggleSource?: (key: string) => void;
  onSelectAttachSource?: (kind: 'image' | 'video' | 'audio' | 'document') => void;
  models?: PromptBarModel[];
  selectedModel?: string;
  onModelChange?: (key: string) => void;
  efforts?: string[];
  selectedEffort?: string;
  onEffortChange?: (effort: string) => void;
  busy: boolean;
  canSend: boolean;
  dragging: boolean;
  maxRows?: number;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onStop?: () => void;
  onPasteFiles?: (files: FileList) => void;
  onDragOver: (e: React.DragEvent<HTMLFormElement>) => void;
  onDragLeave: (e: React.DragEvent<HTMLFormElement>) => void;
  onDrop: (e: React.DragEvent<HTMLFormElement>) => void;
  topNotice?: ReactNode;
  toolbar?: ReactNode;
  voiceSlot?: ReactNode;
  recordingSlot?: ReactNode;
}) {
  const [openMenu, setOpenMenu] = useState<'none' | 'command' | 'source' | 'model' | 'effort'>('none');
  const [activeOptionIdx, setActiveOptionIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = Math.max(44, maxRows * 22);
    el.style.height = `${Math.min(maxHeight, Math.max(40, el.scrollHeight))}px`;
  }, [value, maxRows]);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onOutsideClick = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpenMenu('none');
      }
    };
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpenMenu('none');
    };
    document.addEventListener('mousedown', onOutsideClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, [openMenu]);

  const slashQueryMatch = value.match(/^\/([^\s]*)$/);
  const filteredCommands = slashQueryMatch
    ? commands.filter((cmd) => {
        const q = slashQueryMatch[1].toLowerCase();
        return cmd.name.toLowerCase().includes(q) || cmd.description.toLowerCase().includes(q);
      })
    : commands;

  const atQueryMatch = value.match(/(?:^|\s)@([^\s]*)$/);
  const atQuery = atQueryMatch ? atQueryMatch[1].toLowerCase() : '';
  const filteredSources = atQueryMatch
    ? sources.filter(
        (s) => s.name.toLowerCase().includes(atQuery) || s.description.toLowerCase().includes(atQuery)
      )
    : sources;

  const contextSources = filteredSources.filter((s) => !s.attach);
  const attachSources = filteredSources.filter((s) => s.attach);

  const highEffort = efforts.length > 0 && selectedEffort === efforts[efforts.length - 1];
  const activeModelObj = models.find((m) => m.key === selectedModel) ?? models[0];
  const selectedSourceObjects = sources.filter((s) => !s.attach && selectedSources.includes(s.key));

  const applyCommand = (cmd: PromptBarCommand) => {
    onChange(cmd.prompt);
    setOpenMenu('none');
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const applySourceSelection = (src: PromptBarSource) => {
    if (src.attach) {
      if (atQueryMatch) {
        onChange(value.replace(/(?:^|\s)@[^\s]*$/, ' ').trimStart());
      }
      setOpenMenu('none');
      const kind = src.kind && src.kind !== 'context' ? src.kind : 'document';
      onSelectAttachSource?.(kind);
      return;
    }

    onToggleSource?.(src.key);
    if (atQueryMatch) {
      onChange(value.replace(/(?:^|\s)@[^\s]*$/, ' ').trimStart());
    }
    setOpenMenu('none');
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handlePromptChange = (next: string) => {
    onChange(next);
    if (/^\/[^\s]*$/.test(next) && commands.length > 0) {
      setOpenMenu('command');
      setActiveOptionIdx(0);
    } else if (/(?:^|\s)@[^\s]*$/.test(next) && sources.length > 0) {
      setOpenMenu('source');
      setActiveOptionIdx(0);
    } else if (openMenu === 'command' || openMenu === 'source') {
      setOpenMenu('none');
    }
  };

  const handleTextareaKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (openMenu === 'command' && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveOptionIdx((idx) => (idx + 1) % filteredCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveOptionIdx((idx) => (idx - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const chosen = filteredCommands[activeOptionIdx] ?? filteredCommands[0];
        if (chosen) applyCommand(chosen);
        return;
      }
    }

    if (openMenu === 'source' && filteredSources.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveOptionIdx((idx) => (idx + 1) % filteredSources.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveOptionIdx((idx) => (idx - 1 + filteredSources.length) % filteredSources.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const chosen = filteredSources[activeOptionIdx] ?? filteredSources[0];
        if (chosen) applySourceSelection(chosen);
        return;
      }
    }

    if (e.key === 'Escape' && openMenu !== 'none') {
      e.preventDefault();
      setOpenMenu('none');
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!busy && canSend) {
        e.currentTarget.form?.requestSubmit();
      }
    }
  };

  const handlePaste = (e: ReactClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0 && onPasteFiles) {
      onPasteFiles(items);
    }
  };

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
        ref={rootRef}
        className={`ai-prompt-bar relative rounded-2xl border p-2.5 ${
          dragging
            ? 'border-[#0D3B66] bg-[#EBF3FA]/50 ring-2 ring-[#C79A3A]/40'
            : highEffort
              ? 'ai-prompt-bar-spark bg-white'
              : 'border-[#C4B7A0] bg-white focus-within:border-[#0D3B66] focus-within:ring-2 focus-within:ring-[#0D3B66]/10'
        }`}
      >
        {/* Popover Menus (/ Command, @ Source & Attach, Model Picker, Effort Picker) */}
        {openMenu === 'command' && commands.length > 0 && (
          <div
            role="listbox"
            aria-label="Perintah cepat"
            className="ai-prompt-popover absolute inset-x-0 bottom-full z-40 mb-2 max-h-56 overflow-y-auto rounded-2xl border border-[#C4B7A0] bg-white p-1.5 shadow-xl"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6E7A8A]">
              Perintah Cepat (/)
            </div>
            {filteredCommands.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-[#6E7A8A]">Tidak ada perintah yang cocok.</div>
            ) : (
              filteredCommands.map((cmd, idx) => (
                <button
                  key={cmd.key}
                  type="button"
                  onClick={() => applyCommand(cmd)}
                  className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                    idx === activeOptionIdx ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'hover:bg-[#FAF8F5]'
                  }`}
                >
                  <span className="font-mono-code shrink-0 font-bold text-[#0D3B66]">{cmd.name}</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-[#4B586B]">
                    {cmd.description}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {openMenu === 'source' && sources.length > 0 && (
          <div
            role="listbox"
            aria-label="Sumber data & lampiran"
            className="ai-prompt-popover absolute inset-x-0 bottom-full z-40 mb-2 max-h-64 overflow-y-auto rounded-2xl border border-[#C4B7A0] bg-white p-1.5 shadow-xl"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6E7A8A]">
              Konteks Ruang Kerja (@)
            </div>
            {contextSources.map((src) => {
              const active = selectedSources.includes(src.key);
              return (
                <button
                  key={src.key}
                  type="button"
                  onClick={() => applySourceSelection(src)}
                  className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                    active ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'hover:bg-[#FAF8F5]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-[#0D3B66]">{src.name}</div>
                    <div className="truncate text-[11px] text-[#6E7A8A]">{src.description}</div>
                  </div>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />}
                </button>
              );
            })}
            {attachSources.length > 0 && (
              <>
                <div className="mt-1 border-t border-[#F2EDE4] px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#6E7A8A]">
                  Lampirkan Berkas
                </div>
                {attachSources.map((src) => (
                  <button
                    key={src.key}
                    type="button"
                    onClick={() => applySourceSelection(src)}
                    className="flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs hover:bg-[#FAF8F5]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[#7A5A12]">{src.name}</div>
                      <div className="truncate text-[11px] text-[#6E7A8A]">{src.description}</div>
                    </div>
                    <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#C79A3A]" />
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {openMenu === 'model' && models.length > 0 && (
          <div
            role="listbox"
            aria-label="Pilih gaya jawaban asisten"
            className="ai-prompt-popover absolute inset-x-0 bottom-full z-40 mb-2 rounded-2xl border border-[#C4B7A0] bg-white p-1.5 shadow-xl"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6E7A8A]">
              Gaya &amp; Format Jawaban
            </div>
            {models.map((m) => {
              const active = m.key === (activeModelObj?.key ?? '');
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    onModelChange?.(m.key);
                    setOpenMenu('none');
                  }}
                  className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs ${
                    active ? 'bg-[#EBF3FA] text-[#0D3B66]' : 'hover:bg-[#FAF8F5]'
                  }`}
                >
                  <span className="truncate font-semibold">{m.name}</span>
                  <span className="shrink-0 rounded-full bg-[#F6E8D2] px-2 py-0.5 text-[10px] font-semibold text-[#7A5A12]">
                    {m.tag}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {openMenu === 'effort' && efforts.length > 0 && (
          <div
            role="listbox"
            aria-label="Kedalaman analisis asisten"
            className="ai-prompt-popover absolute inset-x-0 bottom-full z-40 mb-2 rounded-2xl border border-[#C4B7A0] bg-white p-2 shadow-xl"
          >
            <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-[#6E7A8A]">
              Kedalaman Analisis
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {efforts.map((eff) => {
                const active = eff === selectedEffort;
                const isSpark = eff === efforts[efforts.length - 1];
                return (
                  <button
                    key={eff}
                    type="button"
                    onClick={() => {
                      onEffortChange?.(eff);
                      setOpenMenu('none');
                    }}
                    className={`cursor-pointer rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? isSpark
                          ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                          : 'border-[#0D3B66] bg-[#0D3B66] text-white'
                        : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B] hover:border-[#C4B7A0]'
                    }`}
                  >
                    {eff}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {dragging && (
          <div className="mb-1.5 rounded-lg border border-dashed border-[#0D3B66]/40 bg-[#FAF8F5] px-2.5 py-1.5 text-center text-[11px] font-semibold text-[#0D3B66]">
            Lepaskan foto, video, suara, atau dokumen di sini
          </div>
        )}

        {selectedSourceObjects.length > 0 && (
          <div className="mb-1.5 flex flex-wrap gap-1">
            {selectedSourceObjects.map((src) => (
              <span
                key={src.key}
                className="inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-[#0D3B66]/20 bg-[#EBF3FA] px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
              >
                <AtSign className="h-3 w-3 shrink-0" />
                <span className="truncate">{src.name}</span>
                <button
                  type="button"
                  onClick={() => onToggleSource?.(src.key)}
                  aria-label={`Hapus konteks ${src.name}`}
                  className="cursor-pointer rounded-full p-0.5 hover:bg-white/70"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          id={id}
          name="prompt"
          rows={2}
          value={value}
          onChange={(e) => handlePromptChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={handleTextareaKeyDown}
          placeholder={placeholder}
          className="w-full min-w-0 resize-none overflow-y-auto bg-transparent px-1.5 py-1 text-sm text-[#1E293B] focus:outline-none"
        />

        {toolbar}

        {recordingSlot ? (
          <div className="mt-2 border-t border-[#F2EDE4] pt-2">{recordingSlot}</div>
        ) : (
        <div className="mt-2 flex flex-nowrap items-center justify-between gap-1.5 border-t border-[#F2EDE4] pt-2">
          <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1">
            {sources.length > 0 && (
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'source' ? 'none' : 'source'))}
                title="Lampirkan berkas atau konteks (@)"
                aria-label="Tambah konteks atau lampiran"
                className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                  openMenu === 'source'
                    ? 'border-[#0D3B66] bg-[#EBF3FA] text-[#0D3B66]'
                    : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B] hover:border-[#C4B7A0] hover:text-[#0D3B66]'
                }`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}

            {commands.length > 0 && (
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'command' ? 'none' : 'command'))}
                title="Daftar perintah cepat (/)"
                aria-label="Perintah cepat"
                className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                  openMenu === 'command'
                    ? 'border-[#0D3B66] bg-[#EBF3FA] text-[#0D3B66]'
                    : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B] hover:border-[#C4B7A0] hover:text-[#0D3B66]'
                }`}
              >
                <Slash className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}

            {models.length > 0 && activeModelObj && (
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'model' ? 'none' : 'model'))}
                title={`Gaya jawaban: ${activeModelObj.name}`}
                aria-label={`Gaya jawaban: ${activeModelObj.name}`}
                className="inline-flex h-7 min-w-0 max-w-[82px] shrink cursor-pointer items-center gap-1 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-2 text-[11px] font-semibold text-[#0D3B66] hover:border-[#C4B7A0]"
              >
                <span className="truncate">{activeModelObj.name}</span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
              </button>
            )}

            {efforts.length > 0 && (
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'effort' ? 'none' : 'effort'))}
                title={`Kedalaman analisis: ${selectedEffort}`}
                aria-label={`Atur kedalaman analisis (${selectedEffort})`}
                className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                  highEffort
                    ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                    : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B] hover:border-[#C4B7A0]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}

            {voiceSlot}
          </div>

          {busy ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Hentikan proses"
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#D65A71] px-2.5 text-[11px] font-semibold text-white hover:opacity-95"
            >
              <Square className="h-3 w-3 shrink-0 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-2.5 text-[11px] font-semibold text-white transition-opacity disabled:opacity-50"
            >
              <Send className="h-3 w-3 shrink-0" />
              <span>Kirim</span>
            </button>
          )}
        </div>
        )}
      </div>
    </form>
  );
}
