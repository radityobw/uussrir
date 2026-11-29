# Database Schema, State Machines & API/Adapter Contracts — Uus Teaching Workspace

**Versi Dokumen:** 1.0 (Pendamping PRD v3.1 & ADR v1.0)
**Tanggal:** 28 November 2026
**Product Owner:** Uus Sri Rahayuningsih, S.Pd.
**Dokumen Terkait:**
- [PRD-uussrir.md](file:///d:/Downloads/uussrir/PRD-uussrir.md)
- [ADR-uussrir.md](file:///d:/Downloads/uussrir/ADR-uussrir.md)
- [DESIGN-SPEC-uussrir.md](file:///d:/Downloads/uussrir/DESIGN-SPEC-uussrir.md)
- [THREAT-MODEL-uussrir.md](file:///d:/Downloads/uussrir/THREAT-MODEL-uussrir.md)
- [DX-SETUP-uussrir.md](file:///d:/Downloads/uussrir/DX-SETUP-uussrir.md)

---

## 1. Konvensi Skema PostgreSQL & Drizzle ORM

1. **Primary Keys:** Menggunakan **UUIDv7** (`uuid` yang berurutan secara waktu untuk efisiensi indeks B-Tree, namun tidak dapat ditebak secara sekuensial seperti integer auto-increment).
2. **Tenant & Audit Columns:** Seluruh tabel domain menyertakan `workspace_id UUID NOT NULL REFERENCES workspaces(id)`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, dan `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
3. **Soft Delete & Repository Scope (`ADR-009`):**
   - Entitas terlindungi menyertakan `deleted_at TIMESTAMPTZ NULL`, `deleted_by UUID NULL`, `purge_at TIMESTAMPTZ NULL`, `deletion_reason TEXT NULL`.
   - Seluruh repository aplikasi wajib memakai helper `activeOnly()` (`WHERE deleted_at IS NULL`) sebagai default mutlak agar item Trash tidak pernah bocor ke Dashboard, Siswa, maupun RAG.
4. **Partial Unique Indexes:** Constraint keunikan pada tabel soft-delete wajib memakai klausa `WHERE deleted_at IS NULL`.

---

## 2. Blueprint Tabel Inti & Relasi Kritis

### 2.1 Workspace, Identity & UU PDP Consent (`ADR-004`, `ADR-009`)

| Tabel | Kolom Kunci & Tipe | Index & Constraint Kritis |
| :--- | :--- | :--- |
| `workspaces` | `id`, `slug`, `name`, `owner_user_id`, `timezone` (`Asia/Jakarta`), `default_locale` (`id`/`en`), `trash_retention_days` (INT DEFAULT 30) | `UNIQUE (slug)` |
| `users` | `id`, `workspace_id`, `role` (`owner`\|`student`), `username`, `email` (NULLABLE), `password_hash`, `mfa_enabled`, `mfa_secret_enc`, `status` | `UNIQUE (workspace_id, username) WHERE deleted_at IS NULL`; `UNIQUE (workspace_id, email) WHERE email IS NOT NULL AND deleted_at IS NULL` |
| `student_profiles` | `id`, `workspace_id`, `user_id` (NULLABLE FK), `student_code` (NIS/NISN), `full_name`, `birth_date`, `guardian_name`, `guardian_contact`, `account_status` | `UNIQUE (workspace_id, student_code) WHERE deleted_at IS NULL` |
| `consents` | `id`, `workspace_id`, `student_id` (FK), `consent_type` (`account_activation`\|`voice_assessment`\|`cross_border_ai`), `policy_version`, `guardian_name`, `guardian_relation`, `status` (`pending`\|`granted`\|`revoked`), `granted_at`, `revoked_at`, `evidence_meta` (JSONB) | `INDEX (workspace_id, student_id, status)` — Aktivasi akun siswa < 18 tahun diblokir jika belum ada `granted` |
| `academic_years` | `id`, `workspace_id`, `label` (`2026/2027`), `semester` (`1`\|`2`), `is_active` | `UNIQUE (workspace_id, label, semester)` |
| `classes` | `id`, `workspace_id`, `academic_year_id`, `name` (`8A`), `grade_level` (`8`), `deleted_at` | `UNIQUE (workspace_id, academic_year_id, name) WHERE deleted_at IS NULL` |
| `enrollments` | `id`, `workspace_id`, `student_id`, `class_id`, `academic_year_id`, `status` (`active`\|`promoted`\|`graduated`\|`transferred`) | `UNIQUE (student_id, class_id, academic_year_id) WHERE deleted_at IS NULL` |

### 2.2 Files, Materials & Hybrid RAG (`ADR-003`, `ADR-007`)

| Tabel | Kolom Kunci & Tipe | Index & Constraint Kritis |
| :--- | :--- | :--- |
| `files` | `id`, `workspace_id`, `storage_key`, `bucket`, `original_name`, `mime_type`, `size_bytes`, `sha256_hash`, `scan_status` (`pending_upload`\|`processing`\|`ready`\|`rejected`), `exif_stripped` | `INDEX (workspace_id, sha256_hash)` |
| `materials` | `id`, `workspace_id`, `folder_id` (NULLABLE), `title`, `subject_id`, `visibility` (`private`\|`class`\|`link`\|`public`), `current_version_id`, `deleted_at`, `purge_at` | `INDEX (workspace_id, visibility) WHERE deleted_at IS NULL` |
| `material_chunks` | `id`, `workspace_id`, `material_id` (`ON DELETE CASCADE`), `chunk_index`, `page_number`, `content`, `search_tsv` (TSVECTOR), `embedding` (`vector(1536)`) | `GIN (search_tsv)` + `HNSW (embedding vector_cosine_ops)` |
| `share_links` | `id`, `workspace_id`, `resource_type` (`material`\|`form`\|`assessment`), `resource_id`, `token_hash` (SHA-256 dari token 128-bit), `access_code_hash`, `max_attempts`, `expires_at`, `revoked_at` | `UNIQUE (token_hash)` |

### 2.3 Forms & Assessment Runtime (`ADR-005`, `ADR-008`)

| Tabel | Kolom Kunci & Tipe | Index & Constraint Kritis |
| :--- | :--- | :--- |
| `forms` | `id`, `workspace_id`, `title`, `purpose` (`registration`\|`survey`\|`feedback`), `schema_json` (JSONB), `max_submissions`, `status`, `deleted_at` | `INDEX (workspace_id, status) WHERE deleted_at IS NULL` |
| `assessments` | `id`, `workspace_id`, `title`, `category` (`practice`\|`standard_quiz`\|`formal_exam`), `mode` (`practice`\|`standard`\|`strict`), `duration_minutes`, `start_at`, `end_at`, `max_attempts`, `active_version_id`, `status` | `INDEX (workspace_id, status) WHERE deleted_at IS NULL` |
| `assessment_versions` | `id`, `workspace_id`, `assessment_id`, `version_number`, `questions_snapshot` (JSONB immutable), `answer_keys_snapshot` (JSONB — **terpisah dari DTO siswa**), `locked_at` | `UNIQUE (assessment_id, version_number)` |
| `live_sessions` | `id`, `workspace_id`, `assessment_version_id`, `host_user_id`, `room_pin` (6-char), `pacing_mode` (`student_paced`\|`instructor_paced`\|`proctor_monitor`), `projector_privacy_mode` (`aggregate_only`\|`top5_only`\|`anonymous_nicknames`), `current_question_index`, `max_participants`, `is_locked`, `status` (`lobby`\|`active`\|`paused`\|`ended`), `started_at`, `paused_at`, `ended_at` | `UNIQUE (room_pin) WHERE status != 'ended'` (`ADR-014`) |
| `assessment_attempts` | `id`, `workspace_id`, `assessment_version_id`, `live_session_id` (NULLABLE FK), `student_id` (NULLABLE), `guest_roster_token_id` (NULLABLE), `attempt_number`, `status` (`in_progress`\|`submitted`\|`auto_submitted`\|`graded`), `started_at`, `accommodation_minutes`, `effective_deadline`, `last_heartbeat_at`, `submitted_at`, `question_order` (JSONB) | `INDEX (assessment_version_id, student_id)` + `INDEX (live_session_id)` + check transisi `status` atomik |
| `assessment_answers` | `id`, `attempt_id`, `question_id`, `answer_payload` (JSONB), `auto_score`, `ai_draft_score`, `final_score`, `saved_at` | `UNIQUE (attempt_id, question_id)` — mendukung idempotent auto-save upsert |
| `integrity_events` | `id`, `attempt_id`, `event_type`, `severity` (`LOW`\|`MEDIUM`\|`HIGH`), `metadata` (JSONB), `server_ts` | Cap keras aplikasi: maks. 100 baris per `attempt_id` |

### 2.4 Grading, AI Safety, Trash & Outbox (`ADR-002`, `ADR-006`, `ADR-009`, `ADR-011`)

| Tabel | Kolom Kunci & Tipe | Index & Constraint Kritis |
| :--- | :--- | :--- |
| `grade_items` | `id`, `workspace_id`, `class_id`, `assessment_id` (NULLABLE — NULL untuk ulangan kertas offline), `title`, `category`, `weight`, `max_score` | Mendukung ujian online maupun kertas offline |
| `grades` | `id`, `workspace_id`, `grade_item_id` (`ON DELETE SET NULL`), `student_id` (`ON DELETE SET NULL`), `student_name_snapshot`, `class_name_snapshot`, `assessment_title_snapshot`, `score`, `status` (`auto_draft`\|`ai_draft`\|`needs_review`\|`confirmed`\|`published`), `confirmed_by`, `confirmed_at` | Snapshot teks + `ON DELETE SET NULL` menjamin purge Trash tidak merusak nilai |
| `grade_history` | `id`, `grade_id`, `old_score`, `new_score`, `old_status`, `new_status`, `actor_id`, `reason`, `created_at` | **Append-only** (dilarang `UPDATE`/`DELETE`) |
| `grading_jobs` | `id`, `workspace_id`, `job_type` (`ocr_photo`\|`stt_voice`), `sheet_group_id` (NULLABLE), `page_order` (INT), `artifact_file_id`, `extracted_text`, `confidence_score`, `status` | `INDEX (workspace_id, sheet_group_id, page_order)` |
| `ai_mutation_snapshots` | `id`, `workspace_id`, `conversation_id`, `target_table`, `target_id`, `operation` (`update`\|`soft_delete`), `before_state` (JSONB), `undone_at` | Menopang tombol **1-Click Undo** Tier 1 |
| `ai_provider_configs` | `id`, `workspace_id`, `provider`, `api_key_ciphertext`, `api_key_iv`, `api_key_last4`, `daily_budget_usd`, `monthly_budget_usd` | Enkripsi `AES-256-GCM`; ciphertext tidak pernah dikirim ke browser |
| `outbox_events` | `id`, `workspace_id`, `event_type`, `payload` (JSONB), `idempotency_key`, `dispatched_at` | `UNIQUE (idempotency_key)` |
| `background_jobs` | `id`, `workspace_id`, `job_type`, `status`, `retry_count`, `progress_pct`, `error_message`, `result_ref` | Diproses oleh `executeJob(jobId, payload)` (`ADR-013`) |
| `audit_logs` | `id`, `workspace_id`, `actor_type` (`owner`\|`student`\|`guest`\|`ai_class_b`\|`system`), `actor_id`, `action`, `resource_type`, `resource_id`, `metadata`, `created_at` | **Append-only**; AI Tier 3 dilarang akses |
| `backup_runs` | `id`, `started_at`, `completed_at`, `target_bucket`, `object_key`, `sha256_checksum`, `size_bytes`, `status`, `restore_verified_at` | Audit pencapaian `RPO ≤ 24h` & `RTO ≤ 4h` |

---

## 3. Canonical State Machines

### 3.1 `AssessmentAttemptStatus`

```mermaid
stateDiagram-v2
    [*] --> in_progress : "Start Attempt (Snapshot terkunci)"
    in_progress --> submitted : "Siswa klik Submit (Optimistic Lock)"
    in_progress --> auto_submitted : "Effective Deadline + 30s Grace habis"
    submitted --> graded : "Skoring Auto + Konfirmasi Guru"
    auto_submitted --> graded : "Skoring Auto + Konfirmasi Guru"
    graded --> [*]
```

### 3.2 `GradeReviewStatus`

```mermaid
stateDiagram-v2
    [*] --> auto_draft : "Objektif dihitung mesin"
    [*] --> ai_draft : "Subjektif dinilai AI Class A"
    ai_draft --> needs_review : "Confidence < 0.75 atau ada flag OCR/STT"
    ai_draft --> confirmed : "Guru setujui (Enter)"
    auto_draft --> confirmed : "Guru konfirmasi / Auto-accept aktif"
    needs_review --> confirmed : "Guru review / koreksi manual"
    confirmed --> published : "Guru terbitkan ke Portal Siswa"
    published --> confirmed : "Guru tarik sementara untuk koreksi (catat grade_history)"
```

### 3.3 `ConsentStatus`, `FileStatus`, & `AIWorkflowStatus`

| Mesin Status | Transisi Sah | Penegakan Server |
| :--- | :--- | :--- |
| **`ConsentStatus`** | `pending → granted → revoked` | `student_profiles` anak (<18 th) hanya boleh aktivasi saat ada `consents.status = 'granted'` |
| **`FileStatus`** | `pending_upload → processing → ready` \| `rejected` | `pending_upload` tidak muncul di daftar materi; `rejected` otomatis dihapus dari S3/R2 |
| **`AIWorkflowStatus`** | `queued → running → awaiting_confirmation → completed` \| `cancelled` \| `failed` | Aksi Tier 2 wajib berhenti di `awaiting_confirmation` hingga Owner mengeksekusi endpoint konfirmasi |
| **`BackgroundJobStatus`** | `pending → running → completed` \| `retrying → dead_letter` | Maks. 5 kali retry eksponensial sebelum masuk `dead_letter` dan memicu notifikasi |
| **`LiveSessionStatus`** | `lobby → active ↔ paused → ended` | Saat `paused`, timer siswa dihentikan sementara & endpoint auto-save menolak jawaban baru hingga `active` kembali (`ADR-014`) |

---

## 4. Kontrak REST API + SSE (`/api/v1/*`)

### 4.1 Standar Envelope Error (RFC 7807 `application/problem+json`)

```json
{
  "type": "https://uussrir.my.id/errors/validation-failed",
  "title": "Validasi Input Gagal",
  "status": 422,
  "detail": "NIS siswa sudah terdaftar di kelas aktif.",
  "code": "DUPLICATE_STUDENT_CODE",
  "trace_id": "req_01JDR9X2M4",
  "errors": [{ "field": "student_code", "message": "NIS sudah digunakan" }]
}
```

### 4.2 Aturan Kontrak Lintas Endpoint
- **Pagination:** Cursor-based (`?cursor=...&limit=25`, maks. `100`).
- **Idempotency:** Endpoint mutasi sensitif (submit ujian, konfirmasi AI, complete upload, approve registrasi) mendukung header `Idempotency-Key` yang disimpan di `CacheAdapter`/`outbox_events`.
- **DTO Isolation Ujian (`TM-12`):** Skema Zod respons `GET /api/v1/attempts/:id` secara struktural **tidak memiliki field `answer_key` maupun `explanation`** untuk mode `standard` dan `strict`.

### 4.3 Daftar Endpoint Inti

| Domain | Method & Path | Fungsi & Guardrail Kritis |
| :--- | :--- | :--- |
| **Upload (`M02`)** | `POST /api/v1/uploads/init` | Cek RBAC & batas ukuran per format; kembalikan presigned PUT URL (TTL 5 mnt) |
| | `POST /api/v1/uploads/complete` | Verifikasi file ada di R2/S3, picu worker magic-bytes/anti-bomb/EXIF/RAG |
| | `GET /api/v1/materials/:id/signed-url` | Cek RBAC & `deleted_at IS NULL`; kembalikan presigned GET `files.uussrir.my.id` (TTL 10 mnt) |
| **Forms (`M03`)** | `POST /api/v1/public/forms/:token/submit` | Validasi `CaptchaAdapter`, cek kuota form, validasi DAG conditional fields |
| | `GET /api/v1/forms/:id/export?format=xlsx` | Stream ekspor dengan sanitasi formula injection (`'=` prefix) |
| **Assessment (`M03`)** | `POST /api/v1/assessments/:id/attempts` | Kunci snapshot `assessment_versions`, hitung `effective_deadline`, terbitkan media URL aktif |
| | `PATCH /api/v1/attempts/:id/answers` | Auto-save tiap 10–15 detik; tolak jika lewat `effective_deadline + 30s` atau `live_session.status == 'paused'` |
| | `POST /api/v1/attempts/:id/heartbeat` | Perbarui `last_heartbeat_at` tiap 30 detik; terima batch `integrity_events` (cap 100/attempt) |
| | `POST /api/v1/attempts/:id/submit` | Transisi atomik `in_progress → submitted`, jalankan auto-grading objektif |
| **Live Class (`M03`)** | `POST /api/v1/live-sessions` | Buat ruang live (`room_pin` 6-char unik aktif), pilih `pacing_mode` & `projector_privacy_mode` |
| | `POST /api/v1/live-sessions/join` | Validasi `room_pin` (rate-limit per token/IP), cek `is_locked` & `max_participants`, kembalikan token sesi |
| | `POST /api/v1/live-sessions/:id/control` | Aksi Owner: `start \| pause \| resume \| next \| add_time \| kick \| lock \| end` |
| | `GET /api/v1/live-sessions/:id/stream?view=...` | SSE stream (`control \| projector \| student`); `projector` di-*throttle* 2–3s & **DTO-filtered server-side** tanpa PII pada `aggregate_only` |
| **Grading (`M06`)** | `POST /api/v1/grades/:id/confirm` | Konfirmasi nilai guru & catat baris immutable ke `grade_history` |
| **AI & SSE (`M07`)** | `POST /api/v1/ai/chat` (SSE Stream) | Mengirim event `ai.delta`, `ai.citation`, `ai.tool_pending`, `ai.done` |
| | `POST /api/v1/ai/workflows/:id/confirm` | Menyetujui/membatalkan aksi Tier 2 dari status `awaiting_confirmation` |
| | `POST /api/v1/ai/mutations/:id/undo` | Memulihkan `before_state` dari `ai_mutation_snapshots` (1-Click Undo) |
| **Trash (`M09`)** | `POST /api/v1/trash/:recordId/restore` | Cek konflik partial unique index; dukung param `conflictResolution=rename\|cancel` |
| **Internal** | `POST /internal/jobs/execute` | Verifikasi tanda tangan `JobQueueAdapter` (`Upstash-Signature` bila QStash), jalankan `executeJob()` |

---

## 5. Kontrak 7 Adapter Portabilitas (`packages/adapters` — `ADR-013`)

Seluruh logika domain hanya boleh mengimpor interface di bawah ini — dilarang mengimpor SDK penyedia cloud secara langsung:

```typescript
// 1. CacheAdapter: implementasi standar 'ioredis' (Upstash rediss:// atau Valkey/Redis lokal)
export interface CacheAdapter {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  del(keys: string | string[]): Promise<void>;
  rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number }>;
  acquireLock(key: string, ttlMs: number): Promise<string | null>;
  releaseLock(key: string, token: string): Promise<void>;
  hincrby(key: string, field: string, increment: number, ttlSeconds?: number): Promise<number>;
  hgetall(key: string): Promise<Record<string, string>>;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, onMessage: (message: string) => void): Promise<() => Promise<void>>;
}

// 2. JobQueueAdapter: implementasi 'qstash' (Cloud Run) | 'bullmq' | 'pg-boss' (VPS/lokal)
export interface JobQueueAdapter {
  enqueue(job: { jobId: string; type: string; payload: unknown; delaySeconds?: number }): Promise<void>;
  verifyIncomingWebhook(headers: Headers, rawBody: string): Promise<boolean>;
}

// 3. S3StorageAdapter: implementasi AWS SDK v3 S3-compatible (R2 / MinIO / AWS S3 / Backblaze B2)
export interface S3StorageAdapter {
  createPresignedPutUrl(params: { key: string; contentType: string; maxBytes: number; expiresInSec: number }): Promise<string>;
  createPresignedGetUrl(params: { key: string; filename: string; disposition: 'inline' | 'attachment'; expiresInSec: number }): Promise<string>;
  headObject(key: string): Promise<{ sizeBytes: number; contentType?: string } | null>;
  deleteObject(key: string): Promise<void>;
}

// 4. CaptchaAdapter: implementasi 'turnstile' | 'altcha' (self-hosted) | 'disabled'
export interface CaptchaAdapter {
  verifyToken(token: string, remoteIp?: string): Promise<{ valid: boolean; reason?: string }>;
}

// 5. EdgeCacheAdapter: implementasi 'cloudflare' | 'noop'
export interface EdgeCacheAdapter {
  purgeUrls(urls: string[]): Promise<void>;
}

// 6. EmailAdapter: implementasi 'resend' | 'brevo' | 'smtp' (Nodemailer / Mailpit)
export interface EmailAdapter {
  send(msg: { to: string; subject: string; html: string; text: string; replyTo?: string }): Promise<{ messageId: string }>;
}

// 7. AIGateway (+ OCRAdapter & STTAdapter): Class A & Class B terisolasi
export interface AIGateway {
  generateStructured<T>(params: {
    executionClass: 'CLASS_A_UNTRUSTED';
    modelAlias: string;
    systemPrompt: string;
    untrustedXmlPayload: string;
    schemaName: string;
  }): Promise<{ data: T; usage: { inputTokens: number; outputTokens: number; costUsd: number } }>;

  streamCopilot(params: {
    executionClass: 'CLASS_B_COPILOT';
    workspaceId: string;
    messages: Array<{ role: string; content: string }>;
    allowedTools: string[];
    maxToolCalls: number;
  }): AsyncIterable<CopilotStreamEvent>;
}
```
