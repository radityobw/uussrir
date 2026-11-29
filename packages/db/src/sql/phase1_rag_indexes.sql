-- Phase 1 Hybrid RAG PostgreSQL Indexes (ADR-007)
-- Executed alongside Drizzle push/migrate when pgvector extension is enabled on target Postgres.

CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE material_chunks
  ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (to_tsvector('simple', coalesce(content, ''))) STORED;

ALTER TABLE material_chunks
  ADD COLUMN IF NOT EXISTS embedding vector(1536);

CREATE INDEX IF NOT EXISTS material_chunks_tsv_gin_idx
  ON material_chunks USING GIN (search_tsv);

CREATE INDEX IF NOT EXISTS material_chunks_embedding_hnsw_idx
  ON material_chunks USING hnsw (embedding vector_cosine_ops);
