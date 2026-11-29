---
name: uussrir-materials-rag-trash
description: >-
  Use this skill when implementing, testing, or debugging Phase 1 features: presigned S3/R2 uploads
  (init/complete with magic-bytes & anti-bomb verification), Materials Vault visibility & edge cache purge,
  Hybrid RAG indexing/search with Pre-Retrieval RBAC, and Smart Trash collision-aware restore/purge.
---

# Phase 1 Engineering Workflow: Materials, RAG, & Smart Trash

## 1. Alur Unggah Presigned 3 Langkah (`ADR-003`)

1. `POST /api/v1/uploads/init`: Validasi `UploadInitSchema` (tolak `.svg`, `image/svg+xml`, `text/html`, JS, serta ukuran melebihi kategori). Simpan metadata file `scan_status = 'pending_upload'` dan terbitkan presigned PUT URL (TTL 5 menit).
2. Klien mengunggah biner langsung ke S3/R2/MinIO menggunakan PUT URL.
3. `POST /api/v1/uploads/complete`: Hormati header `Idempotency-Key`. Verifikasi keberadaan objek (`headObject`), baca header byte (`getObjectRange(key, 0, 4095)`), jalankan `verifyMagicBytes()` dan `checkArchiveBombSafety()`. Jika gagal, hapus objek via `adapters.storage.deleteObject()`, tandai `rejected`, dan kembalikan RFC 7807 `422`. Jika sah, tandai `ready`.

## 2. Materials Vault & Edge Cache Invalidation

- Visibilitas materi mendukung 4 status: `private`, `class` (terikat `material_class_access`), `link` (token 128-bit di `share_links` disimpan sebagai SHA-256 hash), dan `public`.
- Setiap transisi dari `public` ke `private`/`class`/`link` atau saat soft-delete materi `public`, wajib memanggil `adapters.edgeCache.purgeUrls(...)` dan mencatat ke `audit_logs`.
- Unduh/pratinjau lewat `/api/v1/materials/:id/signed-url` mengembalikan presigned GET URL ber-TTL 10 menit sesudah lolos cek `deleted_at IS NULL` + RBAC.

## 3. Hybrid RAG (`ADR-007`)

- Indexing berjalan lewat worker `executeJob` (`type: 'rag_index'`): memeriksa materi aktif, memecah teks lewat `chunkMaterialText()`, membuat embedding lewat `EmbeddingAdapter.embedBatch()`, lalu mengganti baris di `material_chunks`.
- Pencarian (`POST /api/v1/rag/search`) wajib memfilter kandidat materi aktif dan hak akses pemanggil **sebelum** memberi skor `bm25LexicalScore` + `cosineSimilarity` dan menggabungkan peringkat memakai `reciprocalRankFusion(..., 60)`.

## 4. Smart Trash (`ADR-009`)

- Soft-delete mengisi `deleted_at`, `purge_at = now + 30 hari`, dan membuat baris di `deletion_records`.
- Restore memeriksa benturan active partial unique index (`409 RESTORE_NAME_CONFLICT`). Dengan `conflictResolution: 'rename'`, akhiri nama dengan `" (Restored)"`.
- Purge permanen wajib menerima `confirmText: 'HAPUS PERMANEN'`, menghapus objek S3 dan chunks terkait, dan mencatat jejak di `audit_logs`.
