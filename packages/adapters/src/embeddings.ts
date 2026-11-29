import { computeLocalEmbedding } from '@uussrir/validators';
import type { EmbeddingAdapter } from './interfaces.js';

export class LocalHashEmbeddingAdapter implements EmbeddingAdapter {
  constructor(readonly dimensions = 128) {}

  async embed(text: string): Promise<number[]> {
    return computeLocalEmbedding(text, this.dimensions);
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map((t) => computeLocalEmbedding(t, this.dimensions));
  }
}

export class OpenAICompatibleEmbeddingAdapter implements EmbeddingAdapter {
  constructor(
    private readonly config: {
      apiUrl: string;
      apiKey: string;
      model: string;
      dimensions: number;
    }
  ) {}

  get dimensions(): number {
    return this.config.dimensions;
  }

  async embed(text: string): Promise<number[]> {
    const [vec] = await this.embedBatch([text]);
    return vec;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const endpoint = `${this.config.apiUrl.replace(/\/+$/, '')}/embeddings`;
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.config.model,
        input: texts,
      }),
    });
    if (!res.ok) {
      throw new Error(`Embedding request failed (${res.status})`);
    }
    const json = (await res.json()) as { data?: Array<{ embedding: number[]; index: number }> };
    const sorted = (json.data ?? []).slice().sort((a, b) => a.index - b.index);
    return sorted.map((item) => item.embedding);
  }
}
