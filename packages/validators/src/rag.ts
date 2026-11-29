import { z } from 'zod';

export const RagSearchSchema = z.object({
  query: z.string().trim().min(2).max(400),
  topK: z.number().int().min(1).max(20).default(8),
  subject: z.string().trim().max(80).optional(),
  folderId: z.string().uuid().optional(),
});

export interface MaterialChunkDraft {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  tokenCount: number;
}

export function chunkMaterialText(
  rawText: string,
  opts: { maxTokens?: number; overlapTokens?: number } = {}
): MaterialChunkDraft[] {
  const clean = rawText.trim();
  if (!clean) return [];

  const maxTokens = Math.max(40, opts.maxTokens ?? 320);
  const overlapTokens = Math.min(Math.floor(maxTokens / 2), opts.overlapTokens ?? 48);
  const step = Math.max(1, maxTokens - overlapTokens);

  const pageSegments = clean.split(/\f|\r?\n---\s*page\s+\d+\s*---\r?\n/i);
  const chunks: MaterialChunkDraft[] = [];
  let chunkIndex = 0;

  pageSegments.forEach((segment, pageIdx) => {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    let cursor = 0;
    while (cursor < words.length) {
      const slice = words.slice(cursor, cursor + maxTokens);
      chunks.push({
        chunkIndex,
        pageNumber: pageIdx + 1,
        content: slice.join(' '),
        tokenCount: slice.length,
      });
      chunkIndex++;
      if (cursor + maxTokens >= words.length) break;
      cursor += step;
    }
  });

  return chunks;
}

export function tokenizeForSearch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);
}

export function bm25LexicalScore(queryTokens: string[], docText: string): number {
  if (queryTokens.length === 0 || !docText) return 0;
  const docTokens = tokenizeForSearch(docText);
  if (docTokens.length === 0) return 0;

  const freq = new Map<string, number>();
  for (const tok of docTokens) {
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  }

  const k1 = 1.5;
  const avgDocLen = 180;
  const normLen = 0.25 + 0.75 * (docTokens.length / avgDocLen);
  let score = 0;

  const uniqueQuery = new Set(queryTokens);
  for (const qt of uniqueQuery) {
    const tf = freq.get(qt) ?? 0;
    if (tf > 0) {
      score += (tf * (k1 + 1)) / (tf + k1 * normLen);
    }
  }

  // Exact normalized phrase bonus
  const phrase = queryTokens.join(' ');
  if (phrase.length >= 4 && docTokens.join(' ').includes(phrase)) {
    score += 1.2;
  }

  return score;
}

function hashString32(str: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic L2-normalized local embedding using signed feature hashing
 * over word tokens and character 3-grams (offline fallback when no external embedding API is configured).
 */
export function computeLocalEmbedding(text: string, dims = 128): number[] {
  const vec = new Float64Array(dims);
  const tokens = tokenizeForSearch(text);

  for (const tok of tokens) {
    const idx = hashString32(tok, 17) % dims;
    const sign = (hashString32(tok, 53) & 1) === 0 ? 1 : -1;
    vec[idx] += sign;

    if (tok.length >= 3) {
      for (let i = 0; i <= tok.length - 3; i++) {
        const tri = tok.slice(i, i + 3);
        const triIdx = hashString32(tri, 97) % dims;
        const triSign = (hashString32(tri, 131) & 1) === 0 ? 1 : -1;
        vec[triIdx] += triSign * 0.35;
      }
    }
  }

  let magSq = 0;
  for (let i = 0; i < dims; i++) magSq += vec[i] * vec[i];
  const mag = Math.sqrt(magSq) || 1;
  return Array.from(vec, (v) => Number((v / mag).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export interface RrfResult<T> {
  item: T;
  rrfScore: number;
  lexicalRank: number | null;
  vectorRank: number | null;
}

export function reciprocalRankFusion<T extends { id: string }>(
  lexicalRanked: T[],
  vectorRanked: T[],
  k = 60
): Array<RrfResult<T>> {
  const map = new Map<string, RrfResult<T>>();

  lexicalRanked.forEach((item, idx) => {
    const rank = idx + 1;
    const prev = map.get(item.id);
    if (prev) {
      prev.lexicalRank = rank;
      prev.rrfScore += 1 / (k + rank);
    } else {
      map.set(item.id, {
        item,
        rrfScore: 1 / (k + rank),
        lexicalRank: rank,
        vectorRank: null,
      });
    }
  });

  vectorRanked.forEach((item, idx) => {
    const rank = idx + 1;
    const prev = map.get(item.id);
    if (prev) {
      prev.vectorRank = rank;
      prev.rrfScore += 1 / (k + rank);
    } else {
      map.set(item.id, {
        item,
        rrfScore: 1 / (k + rank),
        lexicalRank: null,
        vectorRank: rank,
      });
    }
  });

  return Array.from(map.values()).sort((a, b) => b.rrfScore - a.rrfScore);
}
