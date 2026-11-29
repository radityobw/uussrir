---
name: uussrir-assessments-live-grading-ai
description: >-
  Use this skill when implementing, testing, or debugging Phase 4 features: Assessment Engine (M03)
  with immutable snapshots & strict Student DTO isolation (TM-12), authoritative server deadline &
  100-event integrity cap (TM-13), Live Classroom Smartboard Dual-Screen privacy (TM-17) & PIN rate
  limit/lock (TM-18), Gradebook & Hybrid Grading (M06) with append-only grade_history and Trash grade
  preservation (TM-15), and AI Class A / Class B security guardrails (M07).
---

# Phase 4 Engineering Workflow: Assessment Engine, Live Smartboard, Gradebook & AI Safety

## 1. Assessment Versioning, Student DTO Isolation & Timer (`TM-12`, `TM-13`)

- Begitu sebuah assessment memiliki `attempt` atau dipublikasikan, snapshot soal dan kunci jawaban dibekukan ke `assessment_versions`. Revisi selanjutnya membuat `versionNumber` baru tanpa merusak skor ujian yang sudah berjalan.
- **DTO Isolation (`TM-12`)**: Endpoint siswa/peserta (`POST /api/v1/assessments/:id/attempts`, `GET /api/v1/attempts/:id`, `POST /api/v1/live-sessions/join`) **wajib** memakai `toStudentQuestionsDto(questions, mode, isReleased)` sehingga field `answerKey`, `numericTolerance`, dan `explanation` (pada mode `standard`/`strict` sebelum rilis hasil) tidak pernah muncul dalam JSON respons.
- **Timer Otoritatif & Double-Submit Lock (`TM-13`)**:
  - `effectiveDeadline = min(startedAt + durationMinutes + accommodationMinutes, endAt)`.
  - Auto-save `PATCH /api/v1/attempts/:id/answers` menolak jawaban lewat `effectiveDeadline + 30_000` (`409 ATTEMPT_DEADLINE_EXCEEDED`), atau saat sesi live berstatus `paused` (`423 LIVE_SESSION_PAUSED`).
  - `POST /api/v1/attempts/:id/submit` menggunakan penguncian atomik `submitAttemptAtomic` sehingga pengajuan ganda serentak hanya meloloskan tepat 1 (`200`) dan sisanya ditolak (`409 ATTEMPT_ALREADY_SUBMITTED`).
  - `POST /api/v1/attempts/:id/heartbeat` membatasi maksimal **100 event integritas** per `attempt` dan mencatat `TELEMETRY_INTERRUPTED` bila jeda heartbeat melampaui 90 detik.

## 2. Live Classroom & Smartboard Privacy (`ADR-014`, `TM-17`, `TM-18`)

- `POST /api/v1/live-sessions/join` dilindungi rate limit per IP melalui `CacheAdapter.rateLimit` (`429 TOO_MANY_PIN_ATTEMPTS`), pengecekan `isLocked` (`423 LIVE_ROOM_LOCKED`), serta batas `maxParticipants` (`409 LIVE_ROOM_FULL`).
- **Dual-Screen Server DTO Filter (`TM-17`)**:
  - `?view=control` hanya boleh diakses Owner (`403` bagi siswa) dan menampilkan progres per siswa.
  - `?view=projector` wajib memfilter DTO di server. Pada mode `aggregate_only`, payload hanya mengembalikan status ruang, PIN, sisa waktu, dan persentase/hitungan agregat tanpa nama, NIS, nilai individu, ataupun flag integritas.

## 3. Gradebook, Append-Only History & Smart Trash Preservation (`M06`, `TM-14`, `TM-15`)

- Setiap konfirmasi atau koreksi nilai di `POST /api/v1/grades/:id/confirm` menulis entri baru ke `grade_history` yang bersifat append-only (`confirmed` vs `published`). Portal siswa (`GET /api/v1/student/grades`) hanya membaca nilai berstatus `published`.
- Ekspor CSV/XLSX (`GET /api/v1/gradebook/export`) memanggil `sanitizeSpreadsheetCell()` di seluruh sel teks untuk mencegah injeksi formula (`TM-14`).
- Menghapus permanen asesmen dari Smart Trash menyetel `grade_items.assessment_id = null` tetapi **mempertahankan seluruh baris `grades`** bersama snapshot `assessmentTitleSnapshot` (`TM-15`).

## 4. Isolasi AI Class A vs Class B (`M07`, OWASP LLM01/02/06/10)

- **AI Class A (`POST /api/v1/grading/ai-evaluate`)**: Zero Write Tools. Input esai di-pseudonymisasi (`pseudonymizeStudentText`) dan dibungkus `<untrusted_student_data>`. Sinyal prompt injection atau skor keyakinan `< 0.75` menurunkan status ke `needs_review` dan mengunci skor dalam batas rubrik `[0, maxPoints]`.
- **AI Class B (`POST /api/v1/ai/chat` & `copilot-crud-engine.ts`)**: Owner-only (`403` untuk siswa), menyediakan katalog CRUD penuh lintas seluruh modul guru via `GET /api/v1/ai/tools`:
  - **Tier 3** (`read_byok_keys`, `raw_sql`, `read_audit_logs`, `modify_rbac`, `read_secrets`, `delete_workspace`, `purge_trash_permanently`): diblokir keras `403 AI_TIER3_FORBIDDEN` (baik eksplisit maupun via kata kunci teks bebas).
  - **Tier 2** (`update_material_visibility`, `publish_grades`, `publish_form`, `publish_assessment`, `grant_parental_consent`, `restore_trash_item`, `delete_*`, `bulk_delete`, `permanent_delete`): ditahan sebagai workflow `awaiting_confirmation` hingga Owner menyetujui via `POST /api/v1/ai/workflows/:id/confirm` (berakhir `completed`).
  - **Tier 1** (`create_*`, `update_*`, `duplicate_rpm`, `add_calendar_event`): mencatat `beforeState` di `ai_mutation_snapshots` agar mendukung 1-Click Undo (`POST /api/v1/ai/mutations/:id/undo`).
  - **Tier 0** (`workspace_overview`, `list_*`): baca/ringkas otomatis khusus data aktif (`deleted_at IS NULL`).
  - **Aturan Ekstensi Fitur Baru:** Setiap fitur guru baru yang ditambahkan di masa depan wajib memperluas `COPILOT_TOOL_CATALOG`, `resolveCopilotIntent()`, handler Tier 0/1/2/Undo, UI `AiCopilotDock.tsx`, serta live refresh `uussrir:workspace-mutated` sesuai skill `uussrir-ai-copilot-crud`.
  - Seluruh balasan Markdown melewati `sanitizeCopilotMarkdown()` untuk memblokir URL gambar eksternal (`LLM02`), dan pengeluaran token/biaya harian dijaga Circuit Breaker (`429 AI_BUDGET_EXCEEDED`).
