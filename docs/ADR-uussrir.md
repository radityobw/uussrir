# Architecture Decision Records (ADR) — Uus Teaching Workspace

**Versi Dokumen:** 1.0 (Pendamping PRD v3.1)
**Tanggal:** 28 November 2026
**Product Owner:** Uus Sri Rahayuningsih, S.Pd.
**Status:** Accepted / Baseline Arsitektur Resmi
**Dokumen Terkait:**
- [PRD-uussrir.md](file:///d:/Downloads/uussrir/PRD-uussrir.md)
- [THREAT-MODEL-uussrir.md](file:///d:/Downloads/uussrir/THREAT-MODEL-uussrir.md)

---

## Indeks ADR

| ID | Judul Keputusan | Status | Modul Terdampak | Referensi PRD |
| :--- | :--- | :---: | :--- | :--- |
| `ADR-001` | Runtime Compute Containerized (Cloud Run Free Tier) & Pemisahan Portfolio SSG | Accepted | Semua Modul, M04, M06, M08 | Sec 14.2, 15.1 |
| `ADR-002` | Event-Driven PostgreSQL Outbox dengan Upstash QStash (Zero DB Polling) | Accepted | M02, M04, M06, M07, M09 | Sec 14.5 |
| `ADR-003` | Direct-to-R2 Presigned Storage & Sandboxed Asset Domain (`files.uussrir.my.id`) | Accepted | M02, M03, M06, M08 | Sec 5.2, 16.2 |
| `ADR-004` | Strategi Otentikasi Ganda (Cookie Web + PKCE/Bearer Native) & Login NIS Siswa | Accepted | M03, M05, Cross-Platform | Sec 2.2, 13.1, 16.1 |
| `ADR-005` | Pemisahan Batas Arsitektur Forms Builder vs Assessment Engine | Accepted | M03 | Sec 6.1–6.5 |
| `ADR-006` | Isolasi Keamanan AI Dua Kelas (Class A Zero-Write vs Class B Tiered Undo) | Accepted | M06, M07 | Sec 10.1–10.3 |
| `ADR-007` | Pipeline Hybrid RAG (`tsvector` + `pgvector`) dengan Pre-Retrieval RBAC | Accepted | M02, M04, M07 | Sec 5.5, 10.4 |
| `ADR-008` | Runtime Integrity Asesmen, Snapshots, Mode Sadar Mobile, & Ekspor Aman Formula | Accepted | M03, M06 | Sec 6.3, 6.5, 9.5 |
| `ADR-009` | Multi-Workspace Day-1, Normalisasi Enrollment, & Smart Trash Partial Index | Accepted | M05, M06, M09 | Sec 8.1, 12.3, 14.4 |
| `ADR-010` | Infrastruktur Email Transaksional, Real-Time SSE, & Observability Kuota | Accepted | M01, M05, M07 | Sec 14.2, 17.1 |
| `ADR-011` | Strategi Backup Terenkripsi Off-Provider & Uji Pemulihan (RPO ≤ 24h / RTO ≤ 4h) | Accepted | M09, Infrastruktur | Sec 16.5 |
| `ADR-012` | Pentahapan Rilis MoSCoW (v1.0 → v1.1 → v2.0) & Embedded Security Gates | Accepted | Seluruh Roadmap | Sec 3, 20, 25 |
| `ADR-013` | Kontrak Portabilitas Infra-Agnostic & Paritas Lokal `docker compose` | Accepted | Seluruh Infrastruktur & Adapter | Sec 14.1, 14.6, 15 |
| `ADR-014` | Live Classroom Orchestration, Dual-Screen Smartboard & Throttled SSE | Accepted | M03, M06 | Sec 6.6, 14.4 |
| `ADR-015` | Interactive 3D Brand Storytelling (`uussrir.glb`) pada Portofolio Publik | Accepted | M08 | Sec 11.2, 19, 24 |

---

## ADR-001: Runtime Compute Containerized (Cloud Run Free Tier) & Pemisahan Portfolio SSG

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** PRD v3.0 menargetkan Cloudflare Workers Free Tier sebagai satu-satunya runtime backend sambil mewajibkan hashing sandi yang aman (Better Auth `scrypt`/Argon2id), konversi pratinjau DOCX/PPTX, pembuatan PDF RPM siap cetak, pemrosesan gambar OCR, dan background worker jangka panjang. Workers Free Tier memiliki batas ketat **10 ms CPU time per request**, memori 128 MB, tidak mendukung native binaries (Chromium/Sharp/LibreOffice), dan tidak memiliki runtime worker antrean di paket gratis.
- **Keputusan Arsitektur:**
  1. Memisahkan **Public Portfolio (`uussrir.my.id`)** menjadi situs **SSG / pre-rendered di Cloudflare Pages** agar SEO/OpenGraph maksimal dan tanpa beban server, disertai 3 aturan redirect ringan (`302`) untuk pintu masuk pendek siswa: **`/join`**, **`/login`**, dan **`/s/:token`** menuju `app.uussrir.my.id`.
  2. Menjalankan **API & Compute Worker** sebagai **Containerized Modular Monolith (TypeScript + Node.js 22 + Hono + Better Auth + Drizzle ORM)** di **Google Cloud Run Free Tier** (*scale-to-zero*, 2 juta request/bulan gratis, batas CPU/memori cukup untuk hashing, PDF/DOCX, dan manipulasi gambar) di belakang Cloudflare Edge (DNS, SSL, WAF, Turnstile).
  3. Mengisolasi aplikasi Web/PWA sekaligus endpoint API **same-origin (`app.uussrir.my.id/api/*`)** agar bebas CORS preflight (`OPTIONS`) dan cookie `__Host-` berjalan mulus di Safari/iOS (dilarang membuat `api.uussrir.my.id` terpisah).

| Alternatif yang Dievaluasi | Kelebihan | Kekurangan / Alasan Penolakan |
| :--- | :--- | :--- |
| **Cloudflare Workers Free Tier murni** | Latensi edge rendah | **Gagal keras:** Error 1102 (CPU 10ms) saat password hashing & tidak bisa menjalankan renderer PDF/DOCX/gambar |
| **Cloudflare Workers Paid (USD 5/bln) + External Worker** | Tetap di ekosistem CF | Tetap butuh container terpisah untuk PDF/Chromium/gambar, sehingga melanggar target awal USD 0/bulan |
| **Container Node.js di Google Cloud Run Free Tier (Dipilih)** | 100% portabel Docker ke VPS/Fly.io/AWS; Free Tier lega; mendukung PDF/DOCX/Sharp/Argon2id dalam satu arsitektur bersih | Ada *cold start* singkat (~500–1200ms) saat bangun dari nol |

- **Konsekuensi:** Positif: Zero-cost pada tahap awal, satu bahasa/runtime untuk API dan worker berat, portabilitas Docker penuh. Negatif: Perlu optimasi ukuran image Docker (multi-stage Alpine/Debian slim) untuk mempercepat cold start dan mencegah idle timeout di tengah ujian.
- **Dampak Biaya:** USD 0/bulan dalam batas free tier Cloud Run (2M request, 360k GB-s, 180k vCPU-s/bulan).
- **Kontrak Teknis / Guardrails:** Timeout request API standar 30 detik; endpoint job worker `/internal/jobs/execute` maksimal 300 detik; health-check `/healthz` ringan tanpa menyentuh DB agar tidak membangunkan Neon secara tidak perlu.
- **Jalur Migrasi:** Karena berjalan di Docker standar dengan kontrak HTTP/Env var standar, migrasi ke VPS (Coolify/Dokploy), Fly.io, atau AWS ECS hanya memakan waktu < 1 jam tanpa mengubah satu baris kode domain.

---

## ADR-002: Event-Driven PostgreSQL Outbox dengan Upstash QStash (Zero DB Polling)

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Neon PostgreSQL Free Tier mengandalkan *auto-suspend* setelah 5 menit tidak aktif agar penggunaan tetap di bawah kuota ~100 CU-hours/bulan. Pola klasik *Outbox Poller* yang menjalankan `SELECT ... FROM outbox_events` tiap 5–60 detik akan membuat database aktif 24/7 dan menghabiskan kuota bulanan dalam ~4 hari.
- **Keputusan Arsitektur:**
  1. Setiap mutasi yang memicu job asinkron menulis baris ke `outbox_events` (`status = 'pending'`) **di dalam transaksi database yang sama** dengan perubahan data bisnis.
  2. Segera setelah `COMMIT` transaksi berhasil, aplikasi mengirim pesan HTTP secara asinkron ke **Upstash QStash** (`publishJSON`) yang menargetkan `POST /internal/jobs/execute` milik backend (diamankan verifikasi tanda tangan kriptografis QStash).
  3. Tidak ada loop polling 24/7 ke database. Hanya ada *reconciliation sweep* terjadwal berfrekuensi rendah (mis. setiap 6 jam saat jam operasional) untuk menyapu event langka jika proses sempat mati tepat antara DB commit dan QStash publish.

| Alternatif yang Dievaluasi | Kelebihan | Kekurangan |
| :--- | :--- | :--- |
| **Polling Outbox tiap 10 detik** | Sederhana secara lokal | Menghabiskan kuota Neon Free Tier dalam ~4 hari |
| **In-memory `setTimeout` / Fire-and-forget** | Tanpa komponen eksternal | Hilang total bila container Cloud Run *scale-to-zero* atau restart |
| **PG Outbox + Upstash QStash Push (Dipilih)** | Konsistensi transaksional, retry otomatis, Neon bebas tidur, biaya USD 0 | Ketergantungan ringan pada layanan push QStash |

- **Dampak Biaya:** USD 0/bulan (Upstash QStash Free Tier menyediakan 500 pesan/hari; jika melampaui, paket bayar sesuai pemakaian sangat murah).
- **Kontrak Teknis / Guardrails:** Handler `/internal/jobs/execute` wajib memverifikasi `Upstash-Signature`, memeriksa `idempotency_key` di tabel `background_jobs`, dan menandai event selesai secara atomik.
- **Jalur Migrasi:** Interface `JobDispatcher` dapat dialihkan ke BullMQ (Redis) atau RabbitMQ jika nanti pindah ke VPS yang menyala 24/7.

---

## ADR-003: Direct-to-R2 Presigned Storage & Sandboxed Asset Domain (`files.uussrir.my.id`)

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Menyalurkan upload/download audio/video (hingga 200 MB) lewat server API akan menghabiskan RAM container dan limit egress gratis. Selain itu, menyajikan PDF atau file unggahan pengguna pada domain utama `app.uussrir.my.id` menciptakan kerentanan **Stored XSS** yang dapat mengakses sesi/API.
- **Keputusan Arsitektur:**
  1. Unggah file menggunakan pola 3 langkah: `POST /uploads/init` (validasi RBAC, tipe file, batas ukuran) → klien `PUT` langsung ke R2 memakai **Presigned URL** (dengan `Content-Length` & `Content-Type` dikunci di tanda tangan) → `POST /uploads/complete` memicu verifikasi worker.
  2. Worker pasca-unggah memvalidasi **magic bytes** file, memeriksa rasio ekspansi arsip (anti ZIP/Office bomb maks. 100:1 / 50 MB), menghapus metadata EXIF sensitif dari foto, serta mengekstrak teks untuk RAG.
  3. Seluruh aset disajikan lewat subdomain terisolasi **`files.uussrir.my.id`** dengan *short-lived presigned GET URL* (TTL 5–15 menit) pasca-pengecekan RBAC, membawa header `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, dan `Content-Disposition` sesuai konteks.
  4. **SVG dilarang** sebagai unggahan siswa/publik.
- **Konsekuensi:** Server API tidak pernah terbebani stream file biner besar; risiko eksekusi skrip di origin utama tertutup.
- **Jalur Migrasi:** Menggunakan AWS SDK v3 S3-compatible client sehingga pindah ke AWS S3 atau MinIO cukup mengganti endpoint & kredensial.

---

## ADR-004: Strategi Otentikasi Ganda (Cookie Web + PKCE/Bearer Native) & Login NIS Siswa

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:**
  1. WebView pada Capacitor (`capacitor://localhost`) dan Tauri 2 (`tauri://localhost`) memiliki origin berbeda dari `app.uussrir.my.id`. Cookie `SameSite=Lax` atau `Secure` lintas-origin sering diblokir oleh iOS WKWebView (ITP).
  2. Banyak siswa SMP di Indonesia belum mempunyai email pribadi atau memakai email orang tua bersama saudaranya, sehingga mewajibkan email unik bagi setiap akun siswa akan memblokir operasional lapangan.
- **Keputusan Arsitektur:**
  1. **Web / PWA (v1.0):** Menggunakan cookie sesi Better Auth berbendera `__Host-` (`HttpOnly; Secure; SameSite=Lax; Path=/`) dengan pengecekan ketat header `Origin`/`Referer` pada seluruh mutasi (CSRF defense).
  2. **Aplikasi Native Capacitor & Tauri 2 (v2.0):** Menggunakan alur **OAuth2 Authorization Code + PKCE** melalui system browser (ASWebAuthenticationSession / Custom Tabs) yang menukar kode menjadi **Short-lived Access Token + Rotating Refresh Token**, disimpan **hanya di OS Secure Storage** (Keychain/Keystore/Credential Manager), tidak pernah di `localStorage`.
  3. **Identitas Siswa Fleksibel:** Skema akun siswa mendukung login dengan **`username` atau `NIS / NISN` + `password`**, dengan kolom `email` bersifat opsional (tetap unik parsial jika diisi).
  4. **Pengamanan Akun Owner:** Wajib TOTP MFA, 10 *recovery codes* sekali pakai yang di-hash, notifikasi email login perangkat baru, dan akun terpisah/prosedur pemulihan *break-glass*.
- **Jalur Migrasi:** Standar OAuth2/Better Auth kompatibel dengan migrasi IdP eksternal di masa mendatang tanpa mengubah otorisasi RBAC internal.

---

## ADR-005: Pemisahan Batas Arsitektur Forms Builder vs Assessment Engine

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** PRD v3.0 memerintahkan "satu Forms Engine terpadu" namun mendefinisikan dua set tabel yang sangat berbeda di DB. Menggabungkan seluruh tabel pendaftaran dan tabel ujian ke satu skema tunggal akan menghasilkan puluhan kolom `NULL` dan mencampuradukkan risiko kebocoran kunci jawaban.
- **Keputusan Arsitektur:**
  - Menerapkan pola **Shared Builder & Renderer Core, Separated Domain Persistence**:
    - **Shared Packages (`packages/form-core`):** Komponen UI blok input, drag-and-drop builder, validator *Conditional Logic* (menjamin grafik aturan bebas siklus/DAG dan mengabaikan validasi `required` pada field yang disembunyikan), templat tema, serta modul `share_links`.
    - **Separated DB & Services:** Layanan `forms` (registrasi, persetujuan pendaftar, survei, provisioning akun) terpisah dari layanan `assessments` (versi soal immutable, timer otoritatif, pengacakan per attempt, integritas, dan rubrik skoring).
- **Konsekuensi:** Kode UI dan logika validasi tidak diduplikasi (DRY), sementara data ujian terlindungi dalam domain tersendiri yang mudah diaudit keamanannya.

---

## ADR-006: Isolasi Keamanan AI Dua Kelas (Class A Zero-Write vs Class B Tiered Undo)

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** AI membaca data tidak tepercaya dari siswa (esai, teks OCR foto, transkrip suara, form registrasi) sekaligus memiliki izin CRUD otonom di workspace guru. LLM secara mendasar rentan terhadap *Indirect Prompt Injection* bila data dan instruksi bercampur dalam satu konteks dengan akses write tool.
- **Keputusan Arsitektur:**
  1. **Class A (Untrusted-Content Processor):** Semua tugas yang memproses input eksternal/siswa **dilarang keras memiliki tool tulis/hapus/ubah visibilitas**. Input di-pseudonymisasi PII, dibungkus tag `<untrusted_data>`, dan hanya diizinkan mengeluarkan objek JSON tervalidasi skema Zod ke antrean *draft review*.
  2. **Class B (Teacher Workspace Copilot):** Hanya dapat dipanggil sesi Owner dan tunduk pada 4 tingkat otorisasi:
     - `Tier 0` (Read/Search/Preview): Otonom.
     - `Tier 1` (Single Reversible Write ≤ 5 record, termasuk Soft Delete): Otonom, **wajib menyimpan *before-state* ke `ai_mutation_snapshots`** agar tersedia tombol **1-Click Undo**.
     - `Tier 2` (Escalation ke `Public`, Bulk > 5 record, Publish Assessment, Kirim Email/Undangan, Finalize Grades, Permanent Delete): **Wajib berhenti pada status `awaiting_confirmation`** hingga guru memberi persetujuan eksplisit di UI.
     - `Tier 3` (BYOK Keys, `system_settings`, Auth/RBAC, `audit_logs`, Raw SQL): **Dilarang mutlak** (tidak ada tool yang diekspos ke LLM).
  3. **Guardrails Tambahan:** Envelope encryption (`AES-256-GCM`) untuk BYOK API Keys; batas 10 tool calls/turn & 30 step/workflow; budget cap harian/bulanan dengan *circuit breaker*; serta CSP & Markdown sanitizer di UI chat yang memblokir loading gambar eksternal otomatis (anti-eksfiltrasi).

---

## ADR-007: Pipeline Hybrid RAG (`tsvector` + `pgvector`) dengan Pre-Retrieval RBAC

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Contoh skenario di PRD meminta AI mencari seluruh materi Bahasa Inggris kelas 8 semester 1 untuk dirangkum dan dibuatkan soal. Memuat dokumen mentah langsung ke prompt akan melebihi *context window* LLM dan berisiko membocorkan materi terhapus atau materi rahasia.
- **Keputusan Arsitektur:**
  1. Setiap dokumen (`PDF`, `DOCX`, `PPTX`, `TXT`) diproses di worker pasca-unggah untuk mengekstrak teks, memotong menjadi chunk (~500–800 token dengan overlap), membangun indeks **`tsvector`** (pencarian eksak istilah kurikulum) dan **`pgvector`** (pencarian semantik) di tabel `material_chunks`.
  2. Seluruh query RAG wajib menerapkan **Pre-Retrieval RBAC Filtering** (`WHERE workspace_id = $1 AND deleted_at IS NULL AND <izin akses pemanggil>`) di level SQL sebelum pemeringkatan *Reciprocal Rank Fusion (RRF)*.
  3. Setiap potongan konteks menyertakan metadata sumber (`material_id`, `title`, `page_number`) untuk sitasi di respons AI.
- **Dampak Biaya:** `pgvector` bawaan Neon PostgreSQL bernilai USD 0 tanpa layanan vector database terpisah (seperti Pinecone).

---

## ADR-008: Runtime Integrity Asesmen, Snapshots, Mode Sadar Mobile, & Ekspor Aman Formula

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Ditemukan lima risiko kritis pada desain ujian v3.0: (a) mengedit soal saat ujian berjalan merusak konsistensi nilai, (b) ketiadaan auto-save membuat jawaban hilang saat sinyal/baterai putus, (c) preset *Strict* sebagai default semua asesmen bertabrakan dengan keterbatasan iOS Safari (tanpa Fullscreen API) dan notifikasi ponsel siswa, (d) Guest access rawan impersonasi dan bot spam, serta (e) ekspor nilai ke CSV/XLSX rawan *Formula Injection*.
- **Keputusan Arsitektur:**
  1. **Immutable Snapshots (`assessment_versions`):** Soal, opsi, bobot, dan kunci jawaban dibekukan ke versi snapshot begitu `attempt` pertama dimulai.
  2. **Auto-Save & Effective Deadline:** Klien mengirim auto-save setiap 10–15 detik; batas waktu server dihitung dengan rumus `min(started_at + duration + accommodation_minutes, end_date)` + 30 detik *grace buffer* sebelum auto-submit server.
  3. **Preset Kontekstual & Mobile-Aware:** *Standard Quiz* menjadi default tugas harian; *Strict Examination* hanya default untuk kategori Ujian Formal, dengan aturan iOS/mobile tidak mewajibkan Fullscreen API dan menurunkan bobot notifikasi OS menjadi `LOW`. **Webcam Proctoring dihapus dari lingkup** (UU PDP & biaya R2); **SEB** masuk v1.1.
  4. **Anti-Impersonasi & DTO Isolation:** Mendukung *Roster-bound single-use code* untuk ujian Guest; DTO runtime siswa dijamin tidak mengandung `answer_key`; media soal ujian hanya diberi presigned URL saat `attempt` aktif; heartbeat 30s + batas maksimal 100 event integritas per attempt.
  5. **Sanitasi Ekspor:** Seluruh sel teks masukan user yang diawali `=`, `+`, `-`, `@`, `\t`, `\r` di-prefix `'` / disetel tipe string literal; formula custom XLSX dibatasi pada allowlist (`SUM`, `AVERAGE`, `ROUND`, `IF`, `MIN`, `MAX`, `COUNT`).

---

## ADR-009: Multi-Workspace Day-1, Normalisasi Enrollment, & Smart Trash Partial Index

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** PRD menghendaki kesiapan multi-guru di masa depan tetapi belum menyertakan `workspaces`; menyimpan `class/grade` langsung di profil siswa menimpa riwayat tahun ajaran lama; dan soft delete konvensional sering gagal akibat benturan `UNIQUE` index serta mengorbankan nilai siswa saat permanent purge.
- **Keputusan Arsitektur:**
  1. Menambahkan `workspaces` dan kolom `workspace_id` pada seluruh tabel utama sejak Hari 1 (di-seed dengan 1 workspace milik Uus Sri Rahayuningsih, S.Pd.).
  2. Memisahkan identitas inti (`student_profiles`) dari riwayat kelas/tahun ajaran (`enrollments`), serta mewajibkan catatan persetujuan orang tua/wali (`consents`) sesuai **Pasal 25 UU PDP** sebelum aktivasi akun siswa di bawah 18 tahun.
  3. Menerapkan **Partial Unique Index (`WHERE deleted_at IS NULL`)** pada semua kolom unik yang mendukung soft delete, ditambah UI penyelesaian konflik saat *Restore*.
  4. Menggunakan **Immutable Grade Snapshots** (`student_name_snapshot`, `assessment_title_snapshot`, `class_name_snapshot`) dengan FK **`ON DELETE SET NULL`** pada `grades` agar penghapusan permanen data induk pasca-retensi tidak pernah menghancurkan transkrip nilai resmi maupun menyumbat proses purge.
  5. Menjembatani Photo-to-Text multi-halaman (`sheet_group_id`, `page_order`) & nilai kertas offline (`grade_items` mandiri), serta menyambungkan soal `Speaking` (`M03`) langsung ke antrean STT `M06`.

---

## ADR-010: Infrastruktur Email Transaksional, Real-Time SSE, & Observability Kuota

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Fitur aktivasi akun siswa, pemulihan sandi, notifikasi login baru, serta streaming chat AI dan progres PDF/OCR membutuhkan layanan email dan komunikasi real-time yang sempat absen dari PRD v3.0.
- **Keputusan Arsitektur:**
  1. Membuat **`EmailAdapter`** (provider awal: Resend / Brevo Free Tier) lengkap dengan konfigurasi DNS **SPF, DKIM, dan DMARC** pada `uussrir.my.id`.
  2. Menggunakan **Server-Sent Events (SSE)** untuk streaming respons AI Chat dan progres job (didukung *polling fallback* per 3 detik jika proxy jaringan sekolah memutus koneksi SSE panjang).
  3. Mengintegrasikan **Sentry Free Tier** + **Structured JSON Logging (PII-redacted)** + monitor metrik pemakaian yang memicu peringatan otomatis kepada Owner saat pemakaian Neon/R2/Upstash/Cloud Run mencapai **70% dan 90%** dari batas free tier.

---

## ADR-011: Strategi Backup Terenkripsi Off-Provider & Uji Pemulihan (RPO ≤ 24h / RTO ≤ 4h)

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Neon Free Tier hanya menyediakan *Point-in-Time Recovery (PITR)* pendek (24 jam) dan bergantung pada satu akun penyedia; Smart Trash hanya melindungi dari kesalahan penghapusan logis, bukan kegagalan akun penyedia atau kerusakan skema menyeluruh.
- **Keputusan Arsitektur:**
  1. Menetapkan target pemulihan resmi: **RPO ≤ 24 jam** dan **RTO ≤ 4 jam**.
  2. Job harian otomatis (dipicu QStash Cron) menjalankan `pg_dump --format=custom`, mengenkripsi file menggunakan `AES-256-GCM` / `age` dengan kunci privat di luar cloud database, dan mengunggahnya ke **Backblaze B2 (Free Tier 10 GB)** dengan retensi 30 harian + 12 bulanan.
  3. Mencatat hasil & hash verifikasi ke tabel `backup_runs` dan mewajibkan **uji restore kuartalan** ke branch Neon terisolasi.

---

## ADR-012: Pentahapan Rilis MoSCoW (v1.0 → v1.1 → v2.0) & Embedded Security Gates

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Memasukkan 25 tipe soal, OCR tulisan tangan, STT suara, 6 platform native (termasuk Apple/Play Store), serta AI otonom ke satu target rilis v1.0 mengakibatkan *scope explosion* dan menempatkan audit keamanan di fase terakhir (Phase 8).
- **Keputusan Arsitektur:**
  1. Memecah pengiriman menjadi tiga rilis bertahap yang masing-masing sudah bernilai operasional penuh:
     - **v1.0 (Phases 0–4):** Web & PWA Core MVP — Materials + RAG, Forms + UU PDP Consent, Branded RPM PDF/DOCX, Student Portal + NIS Login, 10+1 Tipe Soal Inti + Auto-save + Gradebook + AI Class A/B Aman, Portfolio SSG, & Smart Trash.
     - **v1.1 (Phase 5):** Photo-to-Text OCR multi-halaman, Voice-to-Text STT + Speaking, 14 Tipe Soal Lanjutan, Safe Exam Browser (SEB), & Batch AI Workflows.
     - **v2.0 (Phase 6):** Capacitor (Android/iOS), Tauri 2 (Desktop), Sinkronisasi Offline Terenkripsi, & Ekspansi Multi-Workspace (dengan pengungkapan biaya Store/Signing).
  2. Menghapus Phase 8 sebagai fase audit terpisah dan **menanamkan Security, AI Safety, & Backup Verification Gate di akhir setiap fase (Phase 0 s.d. Phase 6)**.

---

## ADR-013: Kontrak Portabilitas Infra-Agnostic & Paritas Lokal `docker compose`

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Meskipun `ADR-001` sampai `ADR-012` telah memilih stack container dan protokol standar, masih terdapat enam titik *vendor coupling* halus jika pengembang memanggil SDK khusus penyedia secara langsung: (1) driver HTTP serverless Neon, (2) REST SDK `@upstash/redis`, (3) middleware webhook `Upstash-Signature` yang menyatu dengan handler bisnis job, (4) pemanggilan Cloudflare Turnstile langsung tanpa antarmuka, (5) ketergantungan aturan header keamanan `files.uussrir.my.id` serta *cache purge* pada API Cloudflare, dan (6) pemanggilan Google Cloud Secret Manager SDK di kode aplikasi atau pemakaian Cloudflare Pages Functions di frontend.
- **Keputusan Arsitektur:**
  1. **Driver PostgreSQL TCP Standar:** Aplikasi Node.js wajib memakai driver TCP/Wire-protocol PostgreSQL standar (**`postgres.js` atau `pg`**) melalui `DATABASE_URL` (dilarang memakai `@neondatabase/serverless` HTTP-only driver) agar kompatibel penuh dengan Neon, RDS, Supabase, maupun PostgreSQL Docker lokal.
  2. **`CacheAdapter` Standar (`ioredis`):** Seluruh caching, rate limiting, dan short locks wajib melalui `CacheAdapter` dengan implementasi **`ioredis`** melalui URL koneksi standar `rediss://` / `redis://` (Upstash mendukung koneksi TLS Redis standar; dilarang memakai SDK REST `@upstash/redis`).
  3. **`JobQueueAdapter` Dua Sisi (Transport vs Domain):**
     - **Sisi Produsen:** Layanan domain memanggil `JobQueueAdapter.enqueue(jobId, type, payload)` dengan implementasi `qstash` (serverless Cloud Run), `bullmq` (Redis/Valkey 24/7), atau `pg-boss` (PostgreSQL-only).
     - **Sisi Konsumen:** Logika bisnis job berada di fungsi murni `executeJob(jobId, payload)`. Middleware verifikasi `Upstash-Signature` hanya dipasang pada adapter HTTP `/internal/jobs/execute` saat `QUEUE_DRIVER=qstash`.
  4. **`CaptchaAdapter`:** Seluruh form publik dan proteksi anti-bot memanggil antarmuka `CaptchaAdapter` yang mendukung driver `turnstile` (awal), `altcha` (Proof-of-Work *self-hosted* tanpa pihak ketiga), `hcaptcha`, atau `disabled` (lingkungan dev/intranet lokal).
  5. **`EdgeCacheAdapter` & Header Aset Portabel:**
     - Invalidasi cache saat perubahan visibilitas `Public → Private` memanggil `EdgeCacheAdapter.purge(urls)` (`cloudflare` | `noop`).
     - Aturan keamanan aset (`CSP: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, `Content-Disposition`) dikirim melalui parameter presigned GET S3 (`ResponseContentDisposition`, `ResponseContentType`) serta didokumentasikan dalam file konfigurasi reverse proxy portabel (**Caddyfile / Nginx**) yang setara dengan aturan Cloudflare Transform Rules.
  6. **12-Factor Secrets & Frontend Statis Murni:**
     - Seluruh secret (`ENCRYPTION_MASTER_KEY`, `DATABASE_URL`, `REDIS_URL`, `S3_*`, `EMAIL_API_KEY`) dibaca **hanya dari Environment Variables standar** (dilarang mengimpor SDK Google Cloud Secret Manager/KMS di kode aplikasi).
     - Build SSG Portfolio dan SPA Frontend (`apps/portfolio`, `apps/web`) menghasilkan artefak **statis murni (`dist/`) tanpa Cloudflare Pages Functions**, sehingga dapat langsung disajikan lewat Nginx, Caddy, S3, Vercel, atau Netlify.
  7. **Tolok Ukur Wajib Phase 0 (`docker compose up`):** Seluruh sistem wajib dapat dijalankan 100% secara lokal tanpa satu pun akun cloud melalui `docker compose.yml` berisi: API/Worker container, Frontend statis, PostgreSQL + `pgvector`, Valkey/Redis, MinIO (S3-compatible), Mailpit (SMTP uji), dan driver `bullmq`/`pg-boss`.

| Komponen Coupling | Implementasi Awal (Cloud Free Tier) | Implementasi Alternatif (VPS / Self-Host) | Pengalih (Env Var) |
| :--- | :--- | :--- | :--- |
| PostgreSQL Driver | Neon via `pg`/`postgres.js` | Postgres Docker / RDS / Supabase | `DATABASE_URL` |
| Cache & Rate Limit | Upstash via `ioredis` (`rediss://`) | Valkey / Redis Docker | `REDIS_URL`, `CACHE_DRIVER` |
| Outbox Push / Queue | `qstash` (Upstash QStash) | `bullmq` atau `pg-boss` | `QUEUE_DRIVER` |
| Object Storage | Cloudflare R2 (`S3StorageAdapter`) | MinIO / AWS S3 / Backblaze B2 | `S3_ENDPOINT`, `STORAGE_DRIVER` |
| Captcha Publik | `turnstile` (Cloudflare Turnstile) | `altcha` (self-hosted) / `disabled` | `CAPTCHA_DRIVER` |
| Edge Cache Purge | `cloudflare` | `noop` / Caddy API | `EDGE_CACHE_DRIVER` |
| Secrets | Cloud Run Env / Secret Mount | `.env` / Docker Secrets / Vault | Standard `process.env` |

- **Konsekuensi:** Kode domain dan infrastruktur terisolasi penuh di lapisan adapter (`packages/adapters/*`). Migrasi dari arsitektur Free Tier ke VPS tunggal, AWS/GCP/Azure, atau server sekolah lokal hanya membutuhkan penggantian file `.env`, migrasi data `pg_dump` + `rclone sync`, dan `docker compose up` tanpa menulis ulang kode bisnis.
- **Dampak Biaya:** USD 0 tambahan; justru menghilangkan risiko biaya *rewrite* puluhan juta rupiah bila proyek berpindah penyedia di tahun ke-2 atau ke-3.
- **Kontrak Teknis / Guardrails:** CI/CD wajib menjalankan *smoke test* integrasi terhadap stack `docker compose` lokal pada setiap Pull Request sebelum deploy ke lingkungan cloud.

---

## ADR-014: Live Classroom Orchestration, Dual-Screen Smartboard & Throttled SSE

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Guru membutuhkan mode pengerjaan kuis maupun ujian **live bersama-sama dalam satu ruang kelas** di mana progres kelas dapat diproyeksikan ke Smartboard/proyektor. Memproyeksikan layar kontrol guru mentah ke Smartboard melanggar privasi siswa (UU PDP) dan berisiko mempermalukan siswa dengan nilai rendah (*public shaming*), sementara mengirim event per klik tiap siswa ke 35+ perangkat + proyektor tanpa *throttling* akan memboroskan kuota Upstash Redis dan koneksi database.
- **Keputusan Arsitektur:**
  1. **Lapisan Orkestrasi di Atas Asesmen Inti:** Menambahkan tabel `live_sessions` (`room_pin` 6 karakter unik selama sesi aktif, `pacing_mode`, `projector_privacy_mode`, `current_question_index`, `status`) serta FK opsional `live_session_id` pada `assessment_attempts`. Mesin snapshot soal (`assessment_versions`), auto-save, dan skoring `M03` tetap dipakai ulang tanpa duplikasi.
  2. **Dua Mode Kelas:**
     - **Mode A (Live Gamified Quiz):** Mendukung *Student-Paced Live* (`v1.0`) serta *Instructor-Paced* sinkron per soal + grafik distribusi jawaban A/B/C/D dan *Question Accuracy Heatmap* (`v1.1`). Siswa bergabung lewat QR atau `uussrir.my.id/join` (`302 → app.uussrir.my.id/join`) + 6-digit `room_pin`.
     - **Mode B (Live Exam Proctor Monitor, `v1.0`):** Kontrol kelas terpusat untuk *Start Serentak*, *Pause/Freeze Semua Layar*, *+Waktu Massal*, dan *End Session*.
  3. **Dual-Screen Privacy Enforcement (Server-Side DTO):**
     - `/teacher/live/:sessionId/control` (Layar Guru Privat): Menampilkan detail lengkap per siswa, flag `integrity_events`, dan aksi moderasi.
     - `/teacher/live/:sessionId/projector` (Layar Smartboard 16:9): Endpoint SSE `?view=projector` menyaring payload **di server** sesuai `projector_privacy_mode` (`aggregate_only` default terkunci untuk Ujian Formal — nol PII/skor individu; `top5_only` atau `anonymous_nicknames` opsional untuk kuis formatif).
  4. **Throttled SSE + `CacheAdapter` Pub/Sub (`ioredis`):** Status ephemeral live (lobi, posisi soal, hitungan opsi) diagregasi di `CacheAdapter` (Hash + Pub/Sub) pada Upstash Redis atau Valkey lokal; stream Smartboard di-*throttle* **tiap 2–3 detik**; klien siswa memiliki *polling fallback* 3 detik jika Wi-Fi sekolah memutus koneksi SSE.
- **Konsekuensi:** Positif: Bebas risiko *public shaming* di depan kelas, 100% portabel ke Valkey Docker (`ADR-013`), dan hemat kuota Redis. Negatif: Memerlukan orkestrasi sinkronisasi status `paused` agar timer siswa ikut berhenti sementara saat guru membekukan layar.
- **Dampak Biaya:** USD 0 tambahan (terserap dalam `CacheAdapter` dan Cloud Run container yang sudah ada).
- **Jalur Migrasi:** Karena berjalan di atas `CacheAdapter` (`ioredis` standar) dan SSE HTTP standar, seluruh fitur Live Classroom berjalan identik di Cloud Run + Upstash maupun di VPS/server lokal `docker compose`.

---

## ADR-015: Interactive 3D Brand Storytelling (`uussrir.glb`) pada Portofolio Publik

- **Status:** Accepted
- **Tanggal:** 28 November 2026
- **Konteks & Masalah:** Pemilik menginginkan model logo 3D resmi (`uussrir.glb`, 450 KB, 15 mesh semantik terpisah) terintegrasi ke web dengan animasi berbasis scroll yang halus dan memukau. Inspeksi teknis mengungkap bahwa model terekspor datar di bidang XZ dengan pusat off-center `(0.214, 0, -0.142)` dan 2 pita ketebalan nol (`book-center-fold-gold`, `leaf-vein-green-light`) yang tidak membawa warna dasar (`baseColorFactor`). Selain itu, beban WebGL tidak boleh mengganggu kinerja perangkat siswa saat ujian.
- **Keputusan Arsitektur:**
  1. **Isolasi Ketat ke Portofolio Publik (`uussrir.my.id`):** Mesin 3D hanya dimuat di `apps/portfolio`, **tidak pernah** dimuat di Exam Runner, Guest Runner, maupun Portal Siswa agar HP kelas menengah tetap ringan dan hemat baterai.
  2. **Vanilla Three.js + Offline Procedural PMREM Studio:** Menggunakan `three` (`GLTFLoader` + `PMREMGenerator` adegan studio hangat internal) tanpa CDN HDRI eksternal dan di-chunk terpisah (`React.lazy` + poster instan `uussrir-logo.png` untuk menjaga LCP < 1,2 detik).
  3. **Semantic Rig & Koreksi Otomatis Saat Muat:**
     - Centering global lewat `Box3` dan rotasi tegak `rotation.x = +Math.PI / 2` agar orientasi 100% identik dengan `uussrir.png`.
     - Perbaikan material PBR (`MeshPhysicalMaterial`) pada seluruh 15 mesh, serta duplikasi terangkat (`±0.0316` untuk `book-center-fold-gold` & `±0.0116` untuk `leaf-vein-green-light`, `DoubleSide`) agar pita tipis terlihat tajam dari kedua sisi.
     - Pemindahan titik pivot per bagian (engsel tulang punggung buku, pangkal tangkai daun, titik tengah masing-masing dot, dan bintang).
  4. **Koreografi 5 Babak + Smooth Scroll + Aksesibilitas:** Menggunakan **Lenis** + interpolasi teredam (`THREE.MathUtils.damp`), pembatasan DPR (`≤ 1.5` mobile / `≤ 2` desktop), jeda `requestAnimationFrame` saat tab tersembunyi, serta dukungan `prefers-reduced-motion: reduce` dan fallback otomatis `uussrir-logo.png` jika WebGL tidak didukung atau mengalami *context lost*.
- **Dampak Biaya:** USD 0 tambahan (450 KB aset statis disajikan langsung oleh Cloudflare Pages / Caddy).
- **Jalur Migrasi:** Seluruh aset (`/assets/uussrir.glb`) berada di bundle statis murni `apps/portfolio/dist/` tanpa ketergantungan layanan 3D pihak ketiga.
