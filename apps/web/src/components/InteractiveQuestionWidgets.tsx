import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Link2, RotateCcw, Unlink } from 'lucide-react';
import type { StudentQuestionDto } from '../lib/api';

function rotateOrder<T>(items: T[], offset = 1): T[] {
  if (items.length <= 1) return [...items];
  const shift = ((offset % items.length) + items.length) % items.length || 1;
  const rotated = [...items.slice(shift), ...items.slice(0, shift)];
  return rotated;
}

export function buildShuffledWordTiles(
  sentence: string,
  distractors: string[] = []
): { options: Array<{ id: string; label: string }>; answerKey: string[] } {
  const words = sentence
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const cleanDistractors = distractors.map((d) => d.trim()).filter(Boolean);
  const combined = [...words, ...cleanDistractors];
  // Deterministic non-sequential shuffle so tiles are never shown already solved
  const indexed = combined.map((word, idx) => ({ id: `w${idx + 1}`, label: word }));
  if (indexed.length > 2) {
    const even = indexed.filter((_, idx) => idx % 2 === 1);
    const odd = indexed.filter((_, idx) => idx % 2 === 0).reverse();
    return {
      options: [...even, ...odd],
      answerKey: words,
    };
  }
  return {
    options: rotateOrder(indexed, 1),
    answerKey: words,
  };
}

export function encodeMatchingOptions(
  pairs: Array<{ id: string; left: string; right: string }>
): { options: Array<{ id: string; label: string }>; answerKey: Record<string, string> } {
  const cleanPairs = pairs.filter((p) => p.left.trim() && p.right.trim());
  const leftOpts = cleanPairs.map((p) => ({
    id: `L:${p.id}`,
    label: p.left.trim(),
  }));
  const rotatedRightTexts = rotateOrder(
    cleanPairs.map((p) => p.right.trim()),
    Math.max(1, Math.floor(cleanPairs.length / 2))
  );
  const rightOpts = rotatedRightTexts.map((txt, idx) => ({
    id: `R:${idx + 1}`,
    label: txt,
  }));
  const answerKey: Record<string, string> = {};
  for (const p of cleanPairs) {
    answerKey[`L:${p.id}`] = p.right.trim();
  }
  return {
    options: [...leftOpts, ...rightOpts],
    answerKey,
  };
}

export function parseMatchingOptions(options: Array<{ id: string; label: string }>): {
  leftItems: Array<{ id: string; label: string }>;
  rightItems: Array<{ id: string; label: string }>;
} {
  const leftItems = options.filter((o) => o.id.startsWith('L:'));
  const rightItems = options.filter((o) => o.id.startsWith('R:'));
  return { leftItems, rightItems };
}

interface InteractiveQuestionInputProps {
  question: StudentQuestionDto;
  value: unknown;
  onChange: (nextVal: unknown) => void;
  disabled?: boolean;
}

export function InteractiveQuestionInput({
  question,
  value,
  onChange,
  disabled = false,
}: InteractiveQuestionInputProps) {
  const [dragWordIdx, setDragWordIdx] = useState<number | null>(null);
  const [dragOrderIdx, setDragOrderIdx] = useState<number | null>(null);
  const [selectedMatchLeftId, setSelectedMatchLeftId] = useState<string | null>(null);
  const [dragMatchLeftId, setDragMatchLeftId] = useState<string | null>(null);

  // Word Arrangement & Sentence Construction (Duolingo tap/drag word tiles)
  if (question.type === 'word_arrangement' || question.type === 'sentence_construction') {
    const allTiles = question.options ?? [];
    const chosenWords = Array.isArray(value) ? value.map((w) => String(w)) : [];

    // Match occurrences accurately even if the same word appears twice
    const remainingTiles: Array<{ id: string; label: string }> = [];
    const usedPool = [...chosenWords];
    for (const tile of allTiles) {
      const matchIdx = usedPool.indexOf(tile.label);
      if (matchIdx >= 0) {
        usedPool.splice(matchIdx, 1);
      } else {
        remainingTiles.push(tile);
      }
    }

    const addWord = (word: string) => {
      if (disabled) return;
      onChange([...chosenWords, word]);
    };

    const removeWordAt = (idx: number) => {
      if (disabled) return;
      onChange(chosenWords.filter((_, i) => i !== idx));
    };

    const reorderWord = (fromIdx: number, toIdx: number) => {
      if (disabled || fromIdx === toIdx) return;
      const next = [...chosenWords];
      const [moved] = next.splice(fromIdx, 1);
      if (moved === undefined) return;
      next.splice(toIdx, 0, moved);
      onChange(next);
    };

    return (
      <div className="mt-3 space-y-3">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const fromBankWord = e.dataTransfer.getData('application/x-word-bank');
            if (fromBankWord) {
              addWord(fromBankWord);
            }
            setDragWordIdx(null);
          }}
          className="min-h-[64px] rounded-2xl border-2 border-dashed border-[#BBD4EA] bg-[#FAF8F5] p-3"
        >
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#4B586B]">
            <span>Susun kalimat di kotak ini (ketuk atau seret kata)</span>
            {chosenWords.length > 0 && !disabled && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 px-2 text-[#0D3B66] hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Ulangi</span>
              </button>
            )}
          </div>
          {chosenWords.length === 0 ? (
            <div className="py-2 text-center text-xs text-[#6E7A8A]">
              Ketuk atau seret potongan kata dari bawah untuk menyusun kalimat...
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {chosenWords.map((word, idx) => (
                <button
                  key={`${word}-${idx}`}
                  type="button"
                  disabled={disabled}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    setDragWordIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragWordIdx !== null) {
                      reorderWord(dragWordIdx, idx);
                      setDragWordIdx(null);
                    }
                  }}
                  onClick={() => removeWordAt(idx)}
                  title="Ketuk untuk kembalikan ke bank kata, atau seret untuk ubah posisi"
                  className="min-h-[44px] cursor-pointer rounded-xl border border-[#0D3B66] border-b-4 bg-white px-3.5 py-2 text-sm font-bold text-[#0D3B66] shadow-2xs transition-transform hover:-translate-y-0.5 active:translate-y-0"
                >
                  {word}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E2D9C8] bg-white p-3">
          <div className="mb-2 text-[11px] font-semibold text-[#6E7A8A]">Pilihan Kata Tersedia:</div>
          {remainingTiles.length === 0 ? (
            <div className="text-xs text-[#5F8F72]">Semua kata sudah disusun di atas.</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {remainingTiles.map((tile) => (
                <button
                  key={tile.id}
                  type="button"
                  disabled={disabled}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-word-bank', tile.label);
                    e.dataTransfer.effectAllowed = 'copyMove';
                  }}
                  onClick={() => addWord(tile.label)}
                  className="min-h-[44px] cursor-pointer rounded-xl border border-[#C4B7A0] border-b-4 bg-[#FAF8F5] px-3.5 py-2 text-sm font-semibold text-[#1E293B] transition-all hover:-translate-y-0.5 hover:border-[#0D3B66] hover:bg-[#EBF3FA] hover:text-[#0D3B66]"
                >
                  {tile.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Ordering (Drag-and-drop sequence cards + touch up/down buttons)
  if (question.type === 'ordering' && question.options && question.options.length > 0) {
    const defaultLabels = question.options.map((o) => o.label);
    const currentOrder =
      Array.isArray(value) && value.length === defaultLabels.length
        ? value.map((v) => String(v))
        : defaultLabels;

    const moveCard = (fromIdx: number, toIdx: number) => {
      if (disabled || toIdx < 0 || toIdx >= currentOrder.length || fromIdx === toIdx) return;
      const next = [...currentOrder];
      const [item] = next.splice(fromIdx, 1);
      if (!item) return;
      next.splice(toIdx, 0, item);
      onChange(next);
    };

    return (
      <div className="mt-3 space-y-2">
        <div className="text-[11px] font-semibold text-[#4B586B]">
          Seret kartu atau gunakan panah atas/bawah untuk mengurutkan dari awal sampai akhir:
        </div>
        {currentOrder.map((label, idx) => (
          <div
            key={`${label}-${idx}`}
            draggable={!disabled}
            onDragStart={() => setDragOrderIdx(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragOrderIdx !== null) {
                moveCard(dragOrderIdx, idx);
                setDragOrderIdx(null);
              }
            }}
            className="flex items-center justify-between gap-2 rounded-2xl border border-[#C4B7A0] border-b-4 bg-[#FAF8F5] px-3.5 py-2.5 text-xs"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="cursor-grab text-[#6E7A8A]">
                <GripVertical className="h-4 w-4" />
              </span>
              <span className="font-mono-code inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0D3B66] text-[11px] font-bold text-white">
                {idx + 1}
              </span>
              <span className="font-semibold text-[#1E293B]">{label}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={disabled || idx === 0}
                onClick={() => moveCard(idx, idx - 1)}
                aria-label={`Geser naik ${label}`}
                className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer items-center justify-center rounded-lg border border-[#E2D9C8] bg-white text-[#0D3B66] disabled:opacity-35"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={disabled || idx === currentOrder.length - 1}
                onClick={() => moveCard(idx, idx + 1)}
                aria-label={`Geser turun ${label}`}
                className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer items-center justify-center rounded-lg border border-[#E2D9C8] bg-white text-[#0D3B66] disabled:opacity-35"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Matching (Drag or tap to pair Left cards <-> Right cards)
  if (question.type === 'matching' && question.options && question.options.length > 0) {
    const { leftItems, rightItems } = parseMatchingOptions(question.options);
    const pairMap: Record<string, string> =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? { ...(value as Record<string, string>) }
        : {};

    const assignPair = (leftId: string, rightLabel: string) => {
      if (disabled) return;
      const next = { ...pairMap, [leftId]: rightLabel };
      setSelectedMatchLeftId(null);
      setDragMatchLeftId(null);
      onChange(next);
    };

    const clearPair = (leftId: string) => {
      if (disabled) return;
      const next = { ...pairMap };
      delete next[leftId];
      onChange(next);
    };

    return (
      <div className="mt-3 space-y-2.5">
        <div className="text-[11px] font-semibold text-[#4B586B]">
          Seret kartu kiri ke pasangannya di sebelah kanan, atau ketuk kartu kiri lalu ketuk kartu kanan:
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            {leftItems.map((left, idx) => {
              const matchedRight = pairMap[left.id];
              const isSelected = selectedMatchLeftId === left.id;
              return (
                <div
                  key={left.id}
                  draggable={!disabled}
                  onDragStart={() => setDragMatchLeftId(left.id)}
                  onClick={() => !disabled && setSelectedMatchLeftId(isSelected ? null : left.id)}
                  className={`flex min-h-[48px] cursor-pointer flex-col justify-center gap-1 rounded-2xl border border-b-4 px-3.5 py-2.5 text-sm sm:text-xs transition-all ${
                    isSelected
                      ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                      : matchedRight
                        ? 'border-[#5F8F72] bg-[#EAF4EE] text-[#2B593F]'
                        : 'border-[#C4B7A0] bg-white text-[#0D3B66] hover:border-[#0D3B66]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span>
                      {idx + 1}. {left.label}
                    </span>
                    {matchedRight && !disabled && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearPair(left.id);
                        }}
                        aria-label={`Lepas pasangan ${left.label}`}
                        className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded text-[#A61D2F] hover:bg-white"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {matchedRight && (
                    <div className="inline-flex items-center gap-1 text-[11px] font-semibold">
                      <Link2 className="h-3 w-3 shrink-0" />
                      <span>Pasangan: {matchedRight}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            {rightItems.map((right) => {
              const pairedLeftIdx = leftItems.findIndex((l) => pairMap[l.id] === right.label);
              return (
                <button
                  key={right.id}
                  type="button"
                  disabled={disabled}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const activeLeft = dragMatchLeftId ?? selectedMatchLeftId;
                    if (activeLeft) assignPair(activeLeft, right.label);
                  }}
                  onClick={() => {
                    if (selectedMatchLeftId) {
                      assignPair(selectedMatchLeftId, right.label);
                    }
                  }}
                  className={`flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border border-b-4 px-3.5 py-2.5 text-left text-sm sm:text-xs font-semibold transition-all ${
                    pairedLeftIdx >= 0
                      ? 'border-[#5F8F72] bg-[#EAF4EE] text-[#2B593F]'
                      : selectedMatchLeftId
                        ? 'border-[#0D3B66] bg-[#EBF3FA] text-[#0D3B66]'
                        : 'border-[#C4B7A0] bg-[#FAF8F5] text-[#1E293B] hover:border-[#0D3B66]'
                  }`}
                >
                  <span>{right.label}</span>
                  {pairedLeftIdx >= 0 && (
                    <span className="font-mono-code inline-flex items-center whitespace-nowrap rounded-full bg-[#2B593F] px-2 py-0.5 text-[10px] font-bold text-white">
                      No. {pairedLeftIdx + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Fill in the blanks with inline highlighted blank box
  if (question.type === 'fill_in_blanks') {
    const hasPlaceholder = question.prompt.includes('___');
    const parts = hasPlaceholder ? question.prompt.split('___') : null;
    return (
      <div className="mt-3 space-y-2">
        {parts && parts.length >= 2 && (
          <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3 text-base leading-relaxed text-[#1E293B]">
            {parts.map((part, idx) => (
              <span key={idx}>
                {part}
                {idx < parts.length - 1 && (
                  <span className="mx-1 inline-block min-w-[70px] border-b-2 border-[#0D3B66] px-2 text-center font-bold text-[#0D3B66]">
                    {typeof value === 'string' && value.trim() ? value : '...'}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}
        <input
          type="text"
          disabled={disabled}
          value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Ketik kata yang tepat untuk melengkapi bagian rumpang..."
          className="min-h-[44px] w-full rounded-xl border border-[#C4B7A0] bg-white px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0D3B66] focus:border-[#0D3B66] focus:outline-none"
        />
      </div>
    );
  }

  // True / False
  if (question.type === 'true_false') {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {[
          { id: 'true', label: 'Benar' },
          { id: 'false', label: 'Salah' },
        ].map((opt) => {
          const selected = String(value ?? '') === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.id)}
              className={`min-h-[48px] cursor-pointer rounded-2xl border border-b-4 px-4 py-3 text-sm font-bold transition-all ${
                selected
                  ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                  : 'border-[#C4B7A0] bg-[#FAF8F5] text-[#1E293B] hover:border-[#0D3B66] hover:bg-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    );
  }

  // Multiple Select
  if (question.type === 'multiple_select' && question.options && question.options.length > 0) {
    const selectedList = Array.isArray(value) ? value.map((x) => String(x)) : [];
    return (
      <div className="mt-3 space-y-2">
        {question.options.map((opt) => {
          const checked = selectedList.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                const next = checked ? selectedList.filter((x) => x !== opt.id) : [...selectedList, opt.id];
                onChange(next);
              }}
              className={`flex min-h-[48px] w-full cursor-pointer items-center gap-3 rounded-2xl border border-b-4 px-4 py-2.5 text-left text-sm transition-all ${
                checked
                  ? 'border-[#0D3B66] bg-[#EBF3FA] font-bold text-[#0D3B66]'
                  : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#1E293B] hover:border-[#0D3B66]'
              }`}
            >
              <span className="font-mono-code font-bold">{checked ? '[v]' : '[ ]'}</span>
              <span className="font-mono-code uppercase">{opt.id}.</span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  // Multiple choice & comprehension / dropdown default options
  if (question.options && question.options.length > 0) {
    return (
      <div className="mt-3 space-y-2">
        {question.options.map((opt) => {
          const selected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.id)}
              className={`flex min-h-[48px] w-full cursor-pointer items-center gap-3 rounded-2xl border border-b-4 px-4 py-3 text-left text-sm transition-all ${
                selected
                  ? 'border-[#0D3B66] bg-[#0D3B66] font-bold text-white'
                  : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#1E293B] hover:border-[#0D3B66] hover:bg-white'
              }`}
            >
              <span
                className={`font-mono-code inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold uppercase ${
                  selected ? 'bg-white text-[#0D3B66]' : 'border border-[#C4B7A0] bg-white text-[#0D3B66]'
                }`}
              >
                {opt.id}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return null;
}
