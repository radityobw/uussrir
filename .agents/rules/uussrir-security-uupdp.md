---
trigger: model_decision
description: >-
  Enforces UU PDP privacy, upload validation, RFC 7807 errors, Pre-Retrieval RBAC for RAG,
  soft-delete activeOnly filtering, AI safety isolation, and assessment integrity in Uus Teaching Workspace.
---

# Uus Workspace Security, Privacy (UU PDP), & Domain Integrity Rule

Terapkan aturan berikut setiap kali menambah atau mengubah kode di `packages/validators`, `packages/db`, `apps/api-worker`, dan `apps/web`:

1. **Privasi & UU PDP**:
   - Jangan pernah menampilkan NIP atau tanggal lahir lengkap pada output API publik maupun HTML statis.
   - Aktivasi akun siswa (< 18 tahun) memerlukan consent orang tua/wali (`consents.status = 'granted'`).
   - Siswa dapat masuk menggunakan `username` atau `NIS / NISN` tanpa wajib memiliki email.

2. **Keamanan HTTP & Upload (`ADR-003` & `TM-04`)**:
   - Seluruh error terstruktur memakai RFC 7807 `application/problem+json` (`createProblem()`).
   - Endpoint mutasi `/api/*` wajib menegakkan pengecekan header `Origin` same-origin.
   - Tolak format SVG, HTML, dan JS (`422`) pada endpoint upload untuk mencegah Stored XSS.
   - Endpoint `/api/v1/uploads/complete` wajib memverifikasi **magic bytes** header file dari objek aktual dan memeriksa rasio ekspansi arsip (maks. `100:1`, maks. `50 MB`). File gagal validasi wajib langsung dihapus dari storage.
   - Akses unduh/preview materi wajib memakai short-lived presigned GET URL (`files.uussrir.my.id`) dengan `Content-Disposition` yang disanitasi.

3. **Soft Delete, Pre-Retrieval RBAC, & Ekspor Aman (`ADR-007`, `ADR-008`, `ADR-009`)**:
   - Semua query daftar/pencarian/ambil entitas aktif wajib memfilter `deleted_at IS NULL` (`activeOnly()`).
   - Hybrid RAG (`POST /api/v1/rag/search`) wajib menyaring tenant `workspaceId`, `deleted_at IS NULL`, serta visibilitas peran/kelas siswa sebelum menghitung skor BM25/pgvector dan sebelum mengirim konteks ke LLM.
   - Penghapusan permanen di Smart Trash (`/api/v1/trash/:recordId/purge`) hanya boleh dipicu Owner dengan konfirmasi literal `"HAPUS PERMANEN"`.
   - DTO soal ujian aktif untuk siswa (`StudentAttemptDtoSchema`) dilarang keras menyertakan `answer_key` maupun penjelasan jawaban pada mode `standard` dan `strict`.
   - Semua ekspor CSV/XLSX wajib menyaring prefix `=`, `+`, `-`, `@`, `\t`, `\r` melalui `sanitizeSpreadsheetCell()`.

4. **Paritas CRUD & Pagar Keamanan Asisten AI (Class A vs Class B)**:
   - AI Class B (**Asisten Mengajar** via `/api/v1/ai/*`) wajib menjaga paritas CRUD penuh lintas seluruh modul guru eksisting maupun fitur baru di masa depan, namun tetap **Owner-only** (`403` untuk siswa) serta menegakkan batas Tier 0 (Baca), Tier 1 (Tulis/Ubah ringan dengan snapshot 1-Click Undo), Tier 2 (Terbit/Consent/Hapus/Pulihkan wajib kartu konfirmasi eksplisit), dan Tier 3 (blokir keras `403 AI_TIER3_FORBIDDEN`).
   - Seluruh keluaran AI wajib melewati `sanitizeCopilotMarkdown()`, penyamaran PII via `pseudonymizeStudentText()`, audit log mutasi, pembersihan edge cache saat visibilitas publik turun, serta AI daily budget Circuit Breaker.
   - AI Class A (`POST /api/v1/grading/ai-evaluate`) wajib tetap **Zero Write Tools** dan tidak pernah mengakses mesin CRUD Class B.
