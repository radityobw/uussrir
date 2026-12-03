/**
 * Distributes `totalPoints` across `questionCount` items using integer-cent rounding
 * so the sum always equals `totalPoints` exactly (browser-safe pure helper).
 */
export function distributeQuestionPoints(questionCount: number, totalPoints = 100): number[] {
  const count = Math.floor(questionCount);
  if (!Number.isFinite(count) || count <= 0) return [];
  const totalCents = Math.round(Math.max(1, totalPoints) * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;
  const weights: number[] = [];
  for (let i = 0; i < count; i++) {
    const cents = i < remainder ? baseCents + 1 : baseCents;
    weights.push(Math.round(cents) / 100);
  }
  return weights;
}

/**
 * Parses numbered pairs (e.g. `1.A 2.C 3) B`) or sequential answer letters
 * (`A, C, B, D` or `ACBD`), returning 1-indexed choices.
 */
export function parseAnswerKeyText(raw: string, allowedOptions?: string[]): Record<number, string> {
  const result: Record<number, string> = {};
  const trimmed = raw.trim();
  if (!trimmed) return result;

  const allowedMap = new Map<string, string>();
  if (allowedOptions && allowedOptions.length > 0) {
    for (const opt of allowedOptions) {
      const clean = opt.trim();
      if (clean) allowedMap.set(clean.toUpperCase(), clean);
    }
  }

  const normalizeChoice = (letter: string): string | null => {
    const upper = letter.trim().toUpperCase();
    if (!upper) return null;
    if (allowedMap.size > 0) {
      return allowedMap.get(upper) ?? null;
    }
    return upper;
  };

  const numberedRx = /(?:^|[\s|,;])(\d{1,3})\s*(?:[.):=\-|\t]|\s+)\s*([A-Ea-e])(?=$|[\s|,;.)\]])/g;
  for (const match of trimmed.matchAll(numberedRx)) {
    const num = Number(match[1]);
    if (!Number.isInteger(num) || num < 1 || num > 300) continue;
    const choice = normalizeChoice(match[2]);
    if (choice) result[num] = choice;
  }

  if (Object.keys(result).length > 0) {
    return result;
  }

  const tokens = trimmed.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => /^[A-Ea-e]$/.test(t))) {
    tokens.forEach((tok, idx) => {
      const choice = normalizeChoice(tok);
      if (choice) result[idx + 1] = choice;
    });
    return result;
  }

  const compact = trimmed.replace(/\s+/g, '');
  if (/^[A-Ea-e]{2,}$/.test(compact)) {
    for (let i = 0; i < compact.length; i++) {
      const choice = normalizeChoice(compact[i]);
      if (choice) result[i + 1] = choice;
    }
  }

  return result;
}
