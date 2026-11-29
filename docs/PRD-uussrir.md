# UUS TEACHING WORKSPACE

## Product Requirements Document (PRD)

**Version:** 3.1
**Date:** 28 November 2026
**Product Owner:** Uus Sri Rahayuningsih, S.Pd. (*English Educator*)
**Primary Domain:** https://uussrir.my.id (`app.uussrir.my.id` untuk aplikasi, `files.uussrir.my.id` untuk sandboxed assets)
**Product Category:** AI-Powered Teaching & Learning Management Workspace
**Status:** Finalized Engineering-Ready Specification
**Dokumen Terkait:**
- [ADR-uussrir.md](file:///d:/Downloads/uussrir/ADR-uussrir.md) — Architecture Decision Records (`ADR-001` s.d. `ADR-015`)
- [THREAT-MODEL-uussrir.md](file:///d:/Downloads/uussrir/THREAT-MODEL-uussrir.md) — Threat Model (STRIDE, OWASP LLM Top 10, Anti-Cheat, & Kepatuhan UU PDP)
- [DESIGN-SPEC-uussrir.md](file:///d:/Downloads/uussrir/DESIGN-SPEC-uussrir.md) — Spesifikasi UI/UX, Information Architecture & Design System
- [DB-API-SPEC-uussrir.md](file:///d:/Downloads/uussrir/DB-API-SPEC-uussrir.md) — Blueprint Skema DB, State Machines, Kontrak REST/SSE & 7 Adapter
- [DX-SETUP-uussrir.md](file:///d:/Downloads/uussrir/DX-SETUP-uussrir.md) — Setup Monorepo, Paritas Lokal `docker compose` & Runbook Operasional/DR

---

## Ringkasan Perubahan (Changelog v3.0 → v3.1)

Revisi v3.1 menutup seluruh temuan audit arsitektur, keamanan, kepatuhan hukum, konsistensi internal, dan kelayakan eksekusi dari v3.0:

1. **Arsitektur Compute & Event-Driven Outbox (`ADR-001`, `ADR-002`, `ADR-013`):** Memindahkan API & worker dari Cloudflare Workers Free Tier (yang dibatasi CPU 10ms dan tidak mendukung native processing) ke Containerized Modular Monolith (Node.js 22 + Hono + Better Auth + Drizzle ORM) di Google Cloud Run Free Tier (scale-to-zero, 100% portabel via Docker) di belakang Cloudflare Edge. Mengganti DB polling Outbox menjadi `JobQueueAdapter` berbasis push (**Upstash QStash** di cloud serverless, **BullMQ / `pg-boss`** di VPS/lokal) agar Neon PostgreSQL tetap bisa *auto-suspend* dan hemat kuota CU-hours.
2. **Storage & Keamanan Aset (`ADR-003`):** Menetapkan direct-to-S3/R2 *presigned PUT/GET URLs*, domain terisolasi `files.uussrir.my.id` dengan `CSP: sandbox`, `X-Content-Type-Options: nosniff`, validasi *magic bytes*, proteksi ZIP/Office bomb, EXIF stripping, dan proteksi SSRF.
3. **Dual Authentication & Realitas Sekolah Indonesia (`ADR-004`):** Menambahkan strategi otentikasi ganda (HttpOnly cookie untuk Web/PWA + OAuth2 PKCE/Bearer di OS Secure Storage untuk Capacitor/Tauri v2.0), TOTP MFA + recovery codes untuk Owner, serta login siswa berbasis **Username / NIS / NISN** (email bersifat opsional).
4. **Pemisahan Jelas Forms vs Assessment & Runtime Safety (`ADR-005`, `ADR-008`):** Menetapkan batas arsitektur antara UI Builder bersama dan tabel domain terpisah; menambahkan auto-save server setiap 10–15 detik, *immutable question snapshot* (`assessment_versions`), aturan deadline eksplisit + *grace buffer*, preset mode adaptif (*Practice*, *Standard Quiz* untuk tugas harian, *Formal Exam/Strict* khusus ujian formal dengan degradasi aman untuk iOS/mobile), token roster anti-impersonasi Guest, serta proteksi CSV/XLSX Formula Injection. Webcam proctoring dipindahkan ke *Out of Scope* demi kepatuhan UU PDP dan efisiensi R2.
5. **Keamanan AI & Hybrid RAG (`ADR-006`, `ADR-007`):** Memisahkan agen pemroses konten tidak tepercaya (**Class A: Zero Write Tools**) dari kopilot guru (**Class B: Tier 0–3 Confirmation Policy + Mutation Snapshots untuk 1-click Undo**), mengenkripsi kunci BYOK dengan *envelope encryption*, menetapkan budget cap & circuit breaker, serta menambahkan pipeline ekstraksi teks + `pgvector` + `tsvector` FTS dengan filter RBAC pra-retrieval.
6. **Kepatuhan UU No. 27 Tahun 2022 (UU PDP):** Menambahkan alur *parental/guardian consent* (Pasal 25), tabel `consents`, pseudonymization PII sebelum prompt AI/OCR/STT, jadwal retensi data konkret, transparansi transfer data lintas negara (Pasal 56), dan prosedur respons insiden maksimal 3×24 jam (Pasal 46).
7. **Konsistensi 9 Modul, Skema DB Lengkap, & Brand Identity (`ADR-009`):** Melengkapi daftar menjadi 9 modul penuh (`M01`–`M09`), memasukkan `M08 Portfolio` & `Student Dashboard` ke Roadmap/DB/Checklist/DoD, menambahkan tabel `workspaces` sejak hari pertama, menormalisasi `enrollments`, menyelesaikan jebakan *partial unique index* & *immutable grade snapshots* pada Smart Trash, menjembatani Photo-to-Text multi-halaman & Speaking↔Voice-to-Text, menghapus referensi desain ambigu di `M03`, serta mengintegrasikan identitas visual resmi pemilik (`uussrir.png`).
8. **Pentahapan MoSCoW, Embedded Security Gates, & Portabilitas 100% (`ADR-010`, `ADR-011`, `ADR-012`, `ADR-013`):** Membagi rilis secara realistis menjadi **v1.0 (Web/PWA Core MVP)**, **v1.1 (Multimodal Grading & Advanced Assessment)**, dan **v2.0 (Native Cross-Platform & Encrypted Offline Sync)** dengan gerbang verifikasi keamanan, AI safety, backup, serta **kontrak paritas `docker compose up` lokal tanpa akun cloud** sejak Phase 0, dan metrik terukur (RPO ≤ 24 jam, RTO ≤ 4 jam, konkurensi ≥ 100 siswa ujian).
9. **Live Classroom & Smartboard Mode (`ADR-014`):** Menambahkan mode pengerjaan kuis/ujian serentak di kelas (QR + 6-digit Room PIN, kontrol Start/Pause/Freeze/End oleh guru, serta **Dual-Screen Smartboard Projector View** yang aman privasi UU PDP di `v1.0`, diikuti *Instructor-Paced Sync* & grafik distribusi jawaban di `v1.1`).

---

# 1. PRODUCT OVERVIEW

## 1.1 Product Vision

Uus Teaching Workspace adalah platform operasional pengajaran digital terpadu berbasis AI yang dirancang khusus untuk **Uus Sri Rahayuningsih, S.Pd.** guna mengelola seluruh aktivitas mengajar secara efektif, efisien, aman, terstruktur, dan terotomasi.

Platform ini bukan sekadar website profil pribadi atau repositori file statis, melainkan pusat komando pengajaran yang menyatukan sembilan kapabilitas inti dalam satu ekosistem:

1. Teaching & Learning Materials Management (`M02`).
2. Interactive Forms & Assessment Engine (`M03`).
3. Curriculum Development & RPM Generation (`M04`).
4. Student & Class Management (`M05`).
5. Hybrid Automated, AI-Assisted & Manual Grading (`M06`).
6. Scoped & Auditable AI Teaching Assistant (`M07`).
7. Teacher Portfolio, Public Resources & Privacy Center (`M08`).
8. Dependency-Aware Smart Trash & Recovery System (`M09`).
9. Centralized Teacher & Student Operational Dashboard (`M01` & `M05`).

Seluruh modul dihubungkan oleh satu **AI Teaching Assistant** yang memahami konteks kerja guru, bekerja dengan batasan izin berbasis risiko (*risk-tiered autonomy*), serta menjalankan operasi Create, Read, Update, dan Delete (CRUD) yang sepenuhnya tercatat di audit log dan dapat dipulihkan.

## 1.2 Product Objectives

- Mengurangi beban administratif harian guru hingga ≥ 50% melalui otomasi dokumen dan manajemen kelas.
- Mempercepat penyusunan Rencana Pembelajaran Mendalam (RPM) sesuai standar Kurikulum nasional maupun format kustom.
- Memudahkan pembuatan formulir pendaftaran, lembar kerja interaktif, kuis harian, dan ujian formal yang tahan gangguan jaringan.
- Mempercepat pemeriksaan nilai objektif, esai berbasis rubrik, lembar jawaban foto (OCR), dan respons lisan (STT) dengan kontrol akhir tetap di tangan guru.
- Menyediakan akses pembelajaran digital yang ramah bagi siswa SMP/SMA di Indonesia (termasuk siswa tanpa email pribadi dan pengguna ponsel pintar).
- Menjamin perlindungan data pribadi siswa di bawah umur sesuai **UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)**.
- Memastikan seluruh data akademik kritis tahan terhadap kesalahan manusia maupun AI melalui Smart Trash dan backup terenkripsi lintas penyedia.

## 1.3 Product Philosophy

**One Workspace, Complete Teaching Lifecycle.**

Platform mendukung siklus pengajaran menyeluruh:

`Curriculum Planning → Material Preparation → Teaching → Assessment → Grading → Evaluation → Improvement`

> *"Let the teacher focus on teaching. Let the workspace handle the operations."*

AI diposisikan sebagai **kopilot operasional dengan pagar pengaman deterministik**, bukan agen tanpa kendali yang dapat membocorkan data atau mengubah nilai akademik tanpa persetujuan guru.

## 1.4 Brand Identity & Design System (Berdasarkan Identitas Resmi)

Seluruh antarmuka web, portofolio publik (`uussrir.my.id`), serta kop dokumen ekspor PDF/DOCX mengadopsi identitas visual resmi **Uus Sri Rahayuningsih, S.Pd.**:

- **Identitas & Tagline:** `Uus Sri Rahayuningsih, S.Pd.` — *English Educator* — *"25+ Years of Inspiring Learning"*.
- **Simbolisme Visual:** Inisial `U` (identitas personal), gelembung bicara (komunikasi dua arah & pengajaran bahasa), buku terbuka (literasi berkelanjutan), daun (pertumbuhan siswa), dan bintang (inspirasi & dedikasi).
- **Palet Warna Resmi & Aturan Kontras WCAG 2.1 AA:**

| Token | Hex | Peran Visual | Aturan Kontras Aksesibilitas |
| :--- | :--- | :--- | :--- |
| `--brand-navy` | `#0D3B66` | Warna utama: header, navigasi, tombol primer, teks judul | Kontras tinggi di atas Cream/Putih; teks di atas Navy wajib Putih (`#FFFFFF`) atau Cream (`#F6E8D2`) |
| `--brand-rose` | `#D65A71` | Aksen ramah: badge peran, highlight interaktif | Untuk teks kecil di atas putih/cream, gunakan varian gelap `--brand-rose-text` (`#A6344B`, rasio ≥ 4.5:1) |
| `--brand-sage` | `#5F8F72` | Aksen pertumbuhan: status sukses, progres belajar | Untuk teks kecil di atas latar terang, gunakan `--brand-sage-text` (`#3B664C`, rasio ≥ 4.5:1) |
| `--brand-gold` | `#C79A3A` | Aksen prestasi: border, ikon dekoratif, lencana | **Dilarang** dipakai untuk teks isi berukuran kecil di atas Cream/Putih; gunakan `--brand-gold-text` (`#7A5A12`) untuk teks |
| `--brand-cream` | `#F6E8D2` | Latar hangat portofolio, kop surat, kartu sorotan | Padukan dengan `--brand-navy` atau `--ink-dark` (`#1A2433`) untuk keterbacaan optimal |

- **Tipografi Resmi:**
  - **Heading & Kop Dokumen:** `Lora` (serif akademik yang elegan dan berkarakter).
  - **UI Body, Tabel, & Formulir:** `Inter` (sans-serif modern, bersih, mudah dibaca di layar kecil).
- **Varian Logo Wajib Tersedia di Aset Aplikasi:**
  1. Emblem Utama Berbingkai (untuk Portofolio & Splash).
  2. Logo Horizontal (untuk Kop Surat RPM, Export PDF/DOCX, & Topbar Web).
  3. Ikon Berbingkai 1:1 (konstruksi grid 8×8, favicon, ikon PWA/aplikasi).
  4. Monokrom Gelap & Terang (untuk mode cetak hitam-putih / watermark).

## 1.5 Kebijakan Bahasa (i18n) & Zona Waktu

- **Bahasa Antarmuka (UI):** Mendukung **Bahasa Indonesia** (default operasional administrasi guru) dan **Bahasa Inggris** (krusial untuk konteks pengajar Bahasa Inggris & materi siswa), dapat dialihkan per pengguna atau per sesi form/assessment.
- **Zona Waktu (Timezone):** Seluruh stempel waktu disimpan di PostgreSQL dalam format **UTC (`TIMESTAMPTZ`)**. Antarmuka menampilkan dan menerima input jadwal dalam zona waktu workspace yang dikonfigurasi (default: **`Asia/Jakarta` / WIB**), dengan label zona waktu ditampilkan secara eksplisit pada seluruh jadwal ujian dan log audit.

---

# 2. USERS, ACCESS MODEL & RBAC

## 2.1 Primary User: Teacher / Owner

Dashboard dirancang dengan pengalaman **personal workspace** yang fokus dan bebas gangguan birokrasi multi-admin pada tahap awal, namun **skema database sejak Hari 1 menyertakan tabel `workspaces` dan kolom `workspace_id`** (`ADR-009`) agar ekspansi ke beberapa guru atau sekolah di masa depan tidak memerlukan migrasi ulang seluruh tabel, prefix R2, maupun kunci Redis.

Guru / Owner memiliki kendali penuh atas:
- Seluruh materi pembelajaran, folder, dan versi dokumen.
- Kurikulum, tujuan pembelajaran, dan dokumen RPM.
- Data profil siswa, pendaftaran, kelas, dan tahun ajaran (`enrollments`).
- Formulir pengumpulan data dan mesin asesmen.
- Pemeriksaan jawaban, rubrik, gradebook, dan publikasi nilai.
- Halaman portofolio publik dan kebijakan visibilitas konten.
- Konfigurasi AI Assistant, kunci API (BYOK), dan batas anggaran pemakaian.
- Manajemen persetujuan orang tua/wali (UU PDP), Smart Trash, dan ekspor/verifikasi backup.

**Keamanan Akun Owner:** Wajib dilindungi TOTP Multi-Factor Authentication (MFA), 10 *recovery codes* sekali pakai yang di-hash, notifikasi email login perangkat baru, penguncian brute-force, serta prosedur *break-glass recovery* terdokumentasi (`THREAT-MODEL-uussrir.md`).

## 2.2 Secondary User: Students

Siswa memiliki dua metode akses yang dirancang sesuai kondisi lapangan sekolah di Indonesia:

### A. Guest Access (Akses Tautan Tanpa Akun Penuh)

Digunakan untuk formulir pendaftaran, materi terbuka kelas, latihan publik, atau ujian cepat berbasis tautan terenkripsi (`share_links` dengan token acak minimal 128-bit):
- Tidak mewajibkan registrasi akun penuh sebelumnya.
- Dapat dilindungi **Access Code** (dengan pembatasan percobaan berbasis token + sidik sesi, bukan semata-mata blokir IP karena satu Wi-Fi/lab sekolah berbagi 1 IP NAT).
- Dapat dibatasi jadwal buka/tutup dan kuota submission.
- **Anti-Impersonation (Mode Roster Token):** Untuk ujian formal yang tetap memakai Guest Link, guru dapat mengaktifkan *Roster-Bound Single-Use Code* atau verifikasi NIS + kode unik per siswa sehingga Siswa A tidak dapat memakai nama Siswa B untuk menghabiskan jatah percobaan ujian.
- Seluruh rute Guest Link wajib mengirim header `X-Robots-Tag: noindex, nofollow`.

### B. Registered Student Account

Siswa memiliki akun personal yang terikat pada profil akademik dan catatan persetujuan orang tua/wali (untuk siswa di bawah 18 tahun sesuai Pasal 25 UU PDP):
- **Metode Identitas Fleksibel:** Login mendukung **Username / NIS / NISN + Password** (email bersifat **opsional** untuk mengakomodasi siswa SMP yang belum memiliki email pribadi atau berbagi email orang tua dengan saudaranya).
- **Fitur Portal Siswa (`Student Dashboard`):**
  - Kelas yang diikuti (*Enrolled Classes* sesuai tahun ajaran aktif).
  - Materi pembelajaran yang dibagikan ke kelas/individu.
  - Tugas dan ujian yang ditugaskan (*Upcoming & Active Assessments*).
  - Riwayat pengumpulan jawaban (*Submission History*).
  - Nilai dan umpan balik guru (hanya setelah status nilai `PUBLISHED`).
  - Pengumuman kelas (*Announcements*).
  - Manajemen profil terbatas & status persetujuan privasi.

## 2.3 Role, Permission & AI Execution Model

| Role / Actor | Ruang Lingkup Kewenangan | Batasan Kritis |
| :--- | :--- | :--- |
| **Owner / Teacher** | Kontrol penuh atas workspace miliknya | Wajib MFA untuk aksi sensitif; mutasi tercatat di `audit_logs` |
| **Student** | Akses baca & submit pada resource yang ditugaskan ke kelas/dirinya | Dilarang melihat kunci jawaban sebelum rilis, nilai siswa lain, atau data draft guru |
| **Guest** | Akses terbatas hanya pada resource milik token tautan aktif | Dilarang enumerasi ID; tunduk pada Turnstile (form publik) & batas percobaan |
| **AI Class A (Untrusted Processor)** | Memproses input eksternal/siswa (esai, foto OCR, transkrip suara, form registrasi) | **ZERO write/CRUD tools**. Output wajib JSON terstruktur (Zod) ke antrean review guru |
| **AI Class B (Workspace Copilot)** | Membantu guru mengelola modul workspace lewat tool terotorisasi | Hanya aktif untuk sesi Owner; tunduk pada *Confirmation Policy Tier 0–3* (`ADR-006`) |

---

# 3. PRODUCT MODULES & RELEASE MATRIX

Platform terdiri dari **9 modul utama (`M01`–`M09`)**. Untuk menjaga kualitas rilis dan menghindari *scope explosion*, fitur dipetakan ke dalam tiga tahap rilis (MoSCoW):
- **v1.0 (Core Operational Web/PWA MVP — Phases 0–4):** Siap pakai operasional penuh untuk mengajar harian di Web & PWA.
- **v1.1 (Multimodal Grading, Advanced Assessments, & Autonomous Workflows — Phase 5):** Photo-to-Text OCR, Voice-to-Text STT, 14 tipe soal lanjutan, SEB, & workflow AI lintas modul.
- **v2.0 (Native Cross-Platform & Encrypted Offline Sync — Phase 6):** Capacitor (Android/iOS), Tauri 2 (Desktop), sinkronisasi offline terenkripsi, & fondasi multi-guru.

| ID | Modul | Tujuan Utama | Target Rilis Inti |
| :--- | :--- | :--- | :--- |
| **M01** | Dashboard | Pusat komando harian guru | v1.0 |
| **M02** | Teaching Materials | Penyimpanan, organisasi, pratinjau, & indeksasi RAG materi | v1.0 |
| **M03** | Forms & Assessment Engine | Form pengumpulan data & mesin ujian interaktif | v1.0 (10 tipe inti) → v1.1 (14 tipe lanjutan & SEB) |
| **M04** | Curriculum & RPM | Perencanaan kurikulum & generator RPM standar/kustom | v1.0 |
| **M05** | Students & Classes | Manajemen siswa, enrollment per tahun ajaran, & Student Dashboard | v1.0 |
| **M06** | Grading & Evaluation | Penilaian hybrid, rubrik, gradebook, & ekspor XLSX | v1.0 (Auto/AI/Manual) → v1.1 (OCR Photo & STT Voice) |
| **M07** | AI Teaching Assistant | Asisten operasional dengan pagar keamanan Class A/B & RAG | v1.0 (Copilot Tier 0–2) → v1.1 (Batch Workflows) |
| **M08** | Portfolio & Public Pages | Kehadiran publik `uussrir.my.id`, materi terbuka, & pusat privasi | v1.0 |
| **M09** | Smart Trash & Recovery | Soft delete lintas modul, retensi, & pemulihan sadar dependensi | v1.0 |

---

# 4. MODULE 01 — DASHBOARD (v1.0)

## 4.1 Overview

Dashboard adalah layar beranda operasional guru setelah login. Desain mengikuti palet **Navy Blue (`#0D3B66`)**, **Cream (`#F6E8D2`)**, dan aksen **Rose/Sage/Gold** dengan tata letak minimalis agar guru langsung mengetahui pekerjaan prioritas hari itu.

## 4.2 Dashboard Components

- **Welcome & Daily Summary:** Sapaan personal dan ringkasan jadwal/ujian aktif hari ini.
- **Quick Actions:** Akses satu klik ke workflow utama.
- **Pending Grading Queue:** Jumlah jawaban esai, kuis, atau (di v1.1) hasil OCR/STT yang menunggu konfirmasi guru.
- **Upcoming & Active Assessments:** Status ujian yang sedang berlangsung (jumlah siswa aktif & submission masuk).
- **Recent Submissions & Student Overview:** Aktivitas pengumpulan tugas terbaru dan ringkasan kelas aktif.
- **Curriculum & RPM Progress:** Progres ketercapaian topik/RPM pada semester berjalan.
- **Material Shortcuts & Trash Alerts:** File terbaru dan peringatan item Trash yang mendekati tanggal `purge_at`.
- **AI Assistant Dock & System Notifications:** Panel cepat AI Assistant, status *background jobs*, notifikasi keamanan (login baru), serta peringatan kuota infrastruktur (70%/90%).

## 4.3 Quick Actions

Guru dapat langsung mengeksekusi:
- Upload Material (`M02`).
- Create Form / Create Assessment (`M03`).
- Create RPM (`M04`).
- Add Student / Create Class / Post Announcement (`M05`).
- Grade Submissions (`M06`).
- Ask AI Copilot (`M07`).

## 4.4 Acceptance Criteria

- Seluruh widget menampilkan data aktual dari PostgreSQL (dengan cache Redis ter-invalidasi otomatis saat ada mutasi) dalam waktu < 3 detik pada koneksi broadband standar.
- Item yang berada di Smart Trash (`deleted_at IS NOT NULL`) tidak pernah muncul pada statistik atau widget Dashboard.
- Quick actions membuka alur kerja modul yang tepat pada desktop maupun mobile browser.
- AI Class B dapat membaca ringkasan Dashboard melalui tool `read_dashboard_summary` tanpa akses langsung ke secrets atau log internal sistem.

---

# 5. MODULE 02 — TEACHING MATERIALS MANAGEMENT (v1.0)

## 5.1 Overview

Modul ini berfungsi sebagai pusat penyimpanan, pengorganisasian, pencarian semantik, pratinjau aman, dan distribusi materi pembelajaran.

## 5.2 Supported File Formats & Upload Policy

Semua proses unggah dilakukan **langsung dari klien ke Cloudflare R2 menggunakan Presigned PUT URL** (`ADR-003`) yang dibatasi ukuran (`Content-Length` enforced) dan tipe MIME, kemudian divalidasi oleh worker pasca-unggah (`magic bytes`, batas rasio dekompresi ZIP/Office maksimal 100:1 / 50MB dekompresi untuk mencegah *Archive Bomb*, serta pembersihan metadata EXIF).

| Format | Maks. Ukuran | Kemampuan v1.0 | Catatan Keamanan & Preview |
| :--- | :---: | :--- | :--- |
| **PDF** | 25 MB | Preview native (PDF.js), download, ekstraksi teks RAG | Disajikan dari `files.uussrir.my.id` dengan `CSP: sandbox` |
| **DOCX** | 25 MB | Download, ekstraksi teks RAG, konversi pratinjau PDF di server worker | Parser XML menonaktifkan DTD/external entity (anti-XXE) |
| **XLSX / CSV** | 15 MB | Pratinjau tabel aman di klien, import/export, ekstraksi teks | Escaping formula berbahaya saat pratinjau/ekspor |
| **PPTX** | 50 MB | Download, ekstraksi teks slide untuk RAG, konversi pratinjau PDF di worker | Tidak memakai Google/Office Online Viewer agar file privat tidak bocor |
| **PNG / JPG / WEBP** | 10 MB | Pratinjau gambar langsung, kompresi thumbnail | **SVG tidak diizinkan** sebagai upload siswa/publik; EXIF lokasi dihapus |
| **TXT / MD** | 5 MB | Pratinjau teks tersanitasi, ekstraksi langsung ke RAG | Markdown disanitasi ketat |
| **ZIP** | 50 MB | Penyimpanan arsip & download | Dilarang auto-extract tanpa batas ukuran/jumlah file (anti-Zip Slip) |
| **Audio (MP3/WAV/M4A/OGG)** | 50 MB | Pemutar audio HTML5, dipakai soal Listening (`M03`), transkripsi (v1.1) | Streaming via short-lived presigned URL |
| **Video (MP4/WEBM)** | 200 MB | Pemutar video HTML5 & storage | Format non-browser (MKV/AVI) tetap tersimpan untuk diunduh tanpa transcoding berat di v1.0 |

## 5.3 Material Management & Versioning

- Upload tunggal & bulk upload (dengan antrean progres paralel di klien).
- Folder bertingkat (*nested folders*) dengan pencegahan siklus (*cycle check* saat memindahkan folder).
- Penandaan (*tagging*), pencarian gabungan teks penuh + semantik (`tsvector` + `pgvector`), dan filter.
- Rename, duplicate, move, copy, download, preview aman.
- **Version History:** Menyimpan riwayat versi dokumen (`material_versions`) dengan SHA-256 hash untuk deteksi duplikasi persis (*exact deduplication*).
- Soft delete ke Smart Trash & Restore (`M09`).

## 5.4 Material Organization & Visibility

Materi dapat diorganisasikan berdasarkan:
- `Subject` (Mata Pelajaran), `Grade / Class`, `Semester`, `Academic Year`, `Topic`, `Curriculum`, dan `Learning Objectives`.

Tingkat visibilitas setiap materi:
1. **Private:** Hanya Owner.
2. **Assigned to Classes / Students:** Hanya siswa terdaftar di kelas terkait (`class_materials`).
3. **Share Link (Guest Token):** Siapa pun pemegang tautan kriptografis aktif (opsional dengan expiry & access code).
4. **Public (Portfolio):** Ditampilkan di `uussrir.my.id` (`Cache-Control` di-purge otomatis jika visibilitas diturunkan menjadi Private/Class).

## 5.5 AI & Hybrid RAG Integration

Saat materi diunggah atau diperbarui, *background job* (dipicu via Upstash QStash) mengekstrak teks, memecahnya menjadi potongan terstruktur (`material_chunks`), membangun indeks **PostgreSQL Full-Text Search (`tsvector`)**, dan menghasilkan *vector embeddings* (**`pgvector`**).

- **Pencarian Sadar Izin (Pre-Retrieval RBAC):** Query RAG wajib memfilter `workspace_id`, `deleted_at IS NULL`, serta hak akses pemanggil **sebelum** menggabungkan skor kemiripan.
- Kapabilitas AI atas materi: merangkum bahan ajar, mengekstrak tujuan pembelajaran, menyusun draf soal berdasarkan tingkat kesulitan (Taksonomi Bloom), menyusun draf RPM, serta mendeteksi dokumen duplikat.

## 5.6 Acceptance Criteria

- Upload file langsung ke R2 berhasil untuk semua format yang didukung dan menolak file yang ukuran atau *magic bytes*-nya tidak valid.
- File privat tidak pernah dapat diakses via URL langsung R2 tanpa presigned URL berumur pendek (5–15 menit) setelah pengecekan RBAC.
- Pencarian materi (kata kunci + semantik) mengembalikan hasil relevan dengan latensi p95 < 500ms pada kondisi hangat.
- Mengubah status materi dari `Public` ke `Private` langsung mencabut akses publik dan meng-invalidasi cache dalam < 5 detik.

---

# 6. MODULE 03 — FORMS & ASSESSMENT ENGINE

## 6.1 Overview & Batas Arsitektur Terpadu (`ADR-005`)

Modul ini mengatasi duplikasi tanpa menciptakan *god-table* yang berantakan melalui arsitektur **Shared UI & Engine Core, Separated Domain Persistence**:

1. **Komponen Bersama (Shared Core):** Editor visual drag-and-drop, definisi primitif field/pertanyaan, editor section & pagination, *Conditional Logic Validator* (deteksi *circular dependency* DAG pada saat publish dan evaluasi ulang di server saat submit), *Theme Engine* (mengadopsi palet brand), *Share Link & Access Code Engine*, serta *Form/Assessment Renderer*.
2. **Domain Terpisah di PostgreSQL:**
   - **Data Collection Forms (`forms`, `form_fields`, `form_submissions`):** Berfokus pada pendaftaran siswa, survei, umpan balik, presensi/izin, dan pengumpulan data administrasi dengan alur review & provisioning.
   - **Interactive Assessments (`assessments`, `assessment_versions`, `assessment_questions`, `assessment_attempts`, `assessment_answers`, `integrity_events`):** Berfokus pada *immutable question snapshot*, timer server-otoritatif, pengacakan per *attempt*, auto-save, kunci jawaban terproteksi, skoring, dan telemetri integritas.

## 6.2 Forms Builder Capabilities

- Drag-and-drop editor berbasis blok dan *reusable templates*.
- *Conditional logic* antar field/section (aturan wajib: jika suatu field disembunyikan oleh kondisi pada saat submit, validasi `required` otomatis diabaikan dan nilainya tidak diproses).
- Validasi tipe input di klien (Zod) dan **wajib divalidasi ulang di server**.
- Preview mode responsif (tampilan desktop & smartphone).
- Publikasi terkontrol: `Draft`, `Published (Private/Class)`, `Published (Guest Link)`, `Closed`.

## 6.3 Data Collection Forms & Student Registration

Digunakan untuk registrasi siswa baru, pemutakhiran data, survei orang tua/siswa, formulir izin kegiatan, dan pengumpulan data akademik umum.

### Supported Input Types
Short text, Long text, Email, Phone number, Number, Date, Time, Dropdown, Radio button, Checkbox, Multiple selection, File upload (maks. 5 MB pada form publik), Image upload (maks. 5 MB), Address, URL, Rating scale, Linear scale, Matrix questions, dan Repeatable fields.

### Registration & UU PDP Parental Consent Workflow (`Pasal 25`)
1. Guru membuat & mempublikasikan formulir registrasi (dilengkapi **Cloudflare Turnstile** anti-bot dan batas kuota submisi).
2. Siswa/Orang Tua mengisi data identitas (termasuk NIS/NISN, nama, kelas tujuan, dan kontak orang tua/wali; **password tidak pernah dikumpulkan lewat form**).
3. Untuk siswa berusia < 18 tahun (SMP/SMA), form menyertakan persetujuan jelas (*Privacy Notice* + nama/kontak wali + checkbox persetujuan eksplisit atau alur konfirmasi tautan wali) yang dicatat ke tabel `consents`.
4. Sistem memvalidasi data dan mendeteksi potensi duplikasi (NIS/NISN, nama + tanggal lahir, atau email).
5. Guru meninjau daftar pendaftar dan memilih *Approve* (satuan atau massal).
6. Sistem membuat `student_profiles`, `enrollments`, dan menerbitkan token aktivasi akun sekali pakai (berlaku 72 jam) via Email (atau kode aktivasi cetak/WhatsApp dari guru bagi siswa tanpa email).
7. Siswa mengaktifkan akun dan menetapkan password sendiri.

### Data Export & Proteksi Formula Injection (`ADR-008`)
- Mendukung ekspor ke **XLSX, CSV, JSON, dan PDF Report** dengan custom column mapping, selective export, dan preview.
- **Aturan Wajib Anti-Formula Injection:** Seluruh sel teks yang berasal dari input pengguna yang diawali karakter `=`, `+`, `-`, `@`, `\t`, atau `\r` wajib di-escape (diawali tanda kutip tunggal `'` atau dibungkus sebagai tipe string literal di XLSX) saat ekspor CSV/XLSX.

## 6.4 Interactive Assessment Engine

Untuk menjaga stabilitas rilis v1.0, 25 tipe pertanyaan dibagi menjadi **10+1 Tipe Inti (v1.0)** dan **14 Tipe Lanjutan (v1.1)**:

### A. Core Question Types — v1.0 (Wajib Tersedia di Rilis Pertama)
1. **Multiple Choice** (Pilihan Ganda).
2. **Multiple Select** (Pilihan Ganda Kompleks).
3. **True / False** (Benar / Salah).
4. **Short Answer** (Isian Singkat dengan pencocokan eksak/normalisasi atau AI/manual).
5. **Long Answer / Essay** (Uraian dengan rubrik).
6. **Fill in the Blanks** (Melengkapi kalimat rumpang).
7. **Matching** (Menjodohkan pasangan).
8. **Ordering / Sequencing** (Mengurutkan kalimat/proses).
9. **Dropdown** (Pilihan dalam teks).
10. **Numerical Answer** (Jawaban angka dengan toleransi presisi).
11. **File-based Submission** (Unggah tugas dokumen/gambar).

### B. Advanced Question Types — v1.1
12. Drag and Drop.
13. Image-based Questions.
14. Audio-based Questions (dengan batas jumlah pemutaran yang dicatat di server).
15. Video-based Questions.
16. Listening Comprehension (terintegrasi audio player terkontrol).
17. Reading Comprehension (layout *split-pane* wacana & soal).
18. Sentence Construction (menyusun kata menjadi kalimat Bahasa Inggris).
19. Word Arrangement.
20. Categorization (pengelompokan ke keranjang kategori).
21. Hotspot Questions (klik area pada gambar).
22. Matrix Questions.
23. Interactive Worksheet (overlay kotak isian di atas gambar/PDF halaman).
24. Speaking / Oral Response (rekam suara di browser/mobile yang terhubung langsung ke pipeline **Voice-to-Text Grading `M06`**).

### Referensi Interaksi UX (Telah Diklarifikasi)
Desain UX mengadopsi pola interaksi terbaik dari **Pearson** (asesmen terstruktur), **Duolingo** (latihan bahasa interaktif & penyusunan kalimat), **Live Worksheets** (lembar kerja berbasis dokumen), serta **Quizizz / Wayground / Quizlet** (kejelasan navigasi soal & kuis), tanpa meniru merek dagang pihak ketiga.

## 6.5 Assessment Configuration, Versioning, & Runtime Integrity (`ADR-008`)

### A. Immutable Question Snapshot (`assessment_versions`)
Begitu sebuah assessment memiliki **minimal 1 attempt siswa (`status != 'draft'`)**, soal, bobot, dan kunci jawaban di dalam versi tersebut **terkunci (*immutable snapshot*)**. Jika guru perlu memperbaiki typo atau mengganti kunci jawaban setelah ujian berjalan, perubahan dilakukan pada *revision* terkontrol dengan alur **Re-grade** eksplisit agar nilai siswa yang sudah masuk tidak korup atau tidak konsisten. Perubahan pada `question_bank` utama tidak pernah mengubah isi ujian semester lalu secara retroaktif.

### B. Preset Mode yang Sadar Konteks & Mobile-Friendly
Untuk mencegah guru tidak sengaja memblokir siswa saat kuis latihan di ponsel:
- **Practice Mode (Latihan):** Default untuk kategori *Practice*. Percobaan tak terbatas/konfigurasi bebas, umpan balik & pembahasan instan, tanpa telemetri fokus.
- **Standard Quiz / Worksheet (Default Tugas & Kuis Harian):** Timer opsional, pengacakan soal/opsi, batas percobaan, tanpa kunci fullscreen yang mengganggu ponsel.
- **Formal Examination / Strict Mode:** Default **hanya ketika kategori dipilih sebagai `Formal Exam (UTS/UAS/Ujian)`**.
  - **Mobile-Aware Degradation:** Pada iOS Safari (yang tidak mendukung Fullscreen API) dan perangkat layar kecil, tidak memblokir ujian secara paksa; perubahan fokus singkat akibat notifikasi OS diklasifikasikan sebagai tingkat keparahan `LOW` dan dicatat sebagai konteks informatif, bukan vonis otomatis.
  - Dukungan verifikasi **Safe Exam Browser (SEB)** via header `X-SafeExamBrowser-RequestHash` / `ConfigKeyHash` dijadwalkan di **v1.1**.
  - **Webcam Proctoring / Biometrik** secara eksplisit **TIDAK termasuk lingkup (Out of Scope)** karena risiko kepatuhan UU PDP data spesifik anak dan beban penyimpanan/bandwidth R2.

### C. Runtime Execution, Auto-Save, & Deadline Rules
- **Server-Side Auto-Save:** Klien mengirim perubahan jawaban secara berkala setiap **10–15 detik** (plus saat berpindah soal) melalui `PATCH /api/v1/attempts/:id/answers`. Draf jawaban aman di PostgreSQL jika baterai habis atau browser tertutup.
- **Aturan Waktu Otoritatif:**
  `effective_deadline = min(started_at + duration_minutes + accommodation_minutes, assessment.end_date)`
  Ditambah **network grace buffer 30 detik** di server untuk menangani latensi detik terakhir sebelum server mengeksekusi *auto-submit* otomatis atas jawaban terakhir yang tersimpan.
- **Akomodasi Per Siswa:** Guru dapat memberikan `accommodation_minutes` (perpanjangan waktu khusus disabilitas atau kendala teknis) per *student/attempt*.
- **Proteksi Double-Submit & Concurrent Tab:** Transisi status `in_progress → submitted` dijaga transaksi DB dengan *optimistic locking* dan token sesi tunggal aktif per *attempt*.
- **Active-Attempt Media Protection:** Presigned URL untuk gambar/audio/video soal pada ujian formal hanya diterbitkan **setelah `attempt` dimulai dalam jendela waktu aktif**, mencegah bocornya soal listening sebelum ujian.
- **DTO Isolation:** Endpoint runtime siswa untuk `Standard` dan `Formal Exam` secara skema Zod/DTO **tidak pernah menyertakan** kolom `answer_key` maupun `explanation` sebelum guru merilis hasil.

### D. Integrity Monitoring & Anti-Flood Guardrails
- Event yang dicatat: `ASSESSMENT_STARTED`, `FULLSCREEN_ENTERED`, `FULLSCREEN_EXITED`, `TAB_HIDDEN`, `WINDOW_BLURRED`, `COPY_ATTEMPTED`, `PASTE_ATTEMPTED`, `SESSION_CHANGED`, `TELEMETRY_INTERRUPTED`, `ANSWER_SUBMITTED`, `ASSESSMENT_COMPLETED`.
- **Deteksi Pemblokiran Telemetri:** Klien mengirim *signed heartbeat* setiap 30 detik; jika jeda melebihi 90 detik tanpa `ASSESSMENT_COMPLETED`, server mencatat `TELEMETRY_INTERRUPTED`.
- **Anti-Flood Cap:** Maksimal 100 event per *attempt* (event berulang beruntun diagregasi) agar bot tidak dapat memenuhi Neon DB.
- **Prinsip Keadilan:** Event integritas **tidak pernah** mendiskualifikasi atau memotong nilai secara otomatis; guru memegang kendali penilaian akhir.

## 6.6 Live Classroom & Smartboard Mode (`v1.0` & `v1.1` — `ADR-014`)

Platform mendukung pengerjaan kuis maupun ujian secara **serentak langsung di dalam satu ruang kelas** dengan tampilan proyektor/Smartboard terpisah dari layar kendali guru:

### A. Dua Mode Pengerjaan Live
1. **Mode A — Live Gamified Quiz (Kuis Interaktif Kelas):**
   - **Student-Paced Live (`v1.0`):** Siswa masuk lewat QR Code raksasa atau mengetik **`uussrir.my.id/join`** (otomatis redirect ke `app.uussrir.my.id/join`) + **6-digit Room PIN**, lalu mengerjakan sesuai kecepatan masing-masing sementara progress kelas tampil real-time di Smartboard.
   - **Instructor-Paced (`v1.1`):** Guru mengendalikan perpindahan soal secara sinkron (*Next Question*); setelah waktu tiap soal berakhir, Smartboard menampilkan grafik distribusi jawaban A/B/C/D serta *Question Accuracy Heatmap* untuk dibahas langsung.
2. **Mode B — Live Exam Monitor (`v1.0`, untuk Ulangan / UTS / UAS):**
   - Siswa mengerjakan secara sinkron dengan kontrol ruang guru: **Start Serentak**, **Pause / Freeze Semua Layar** (saat memberi ralat/pengumuman), **Tambah Waktu Massal (+5 menit)**, dan **End Session**.

### B. Dual-Screen Privacy Rule (UU PDP & Anti-Shaming)
Untuk mencegah kebocoran nilai individu atau rasa malu publik (*public shaming*) di depan kelas saat layar laptop diproyeksikan ke Smartboard:
- **Private Teacher Control View (`/teacher/live/:sessionId/control`):** Hanya di perangkat guru; menampilkan detail per siswa (status `lobby`/`active`/`idle`/`submitted`, soal ke berapa, flag `integrity_events`, kontrol +waktu per siswa, dan force-submit).
- **Projector-Safe Smartboard View (`/teacher/live/:sessionId/projector`):** Dirancang untuk proyektor 16:9 (font 24–64px kontras tinggi `#0D3B66`/`#F6E8D2`), dengan pemfilteran **DTO ketat di sisi server** (bukan sekadar disembunyikan di CSS):
  - Preset **`aggregate_only`** (default terkunci untuk *Formal Exam*): Hanya menampilkan Timer raksasa, QR/Room PIN, instruksi guru, dan bar progres agregat kelas (*mis. 28/35 mengerjakan • 7 selesai*) — **nol nama/skor individu/flag integritas**.
  - Preset kuis formatif opsional: **`top5_only`** (hanya 5 besar/podium) atau **`anonymous_nicknames`** (nama samaran/inisial).

### C. Mekanisme Sinkronisasi & Efisiensi Free Tier
- Status live sementara (kehadiran lobi, posisi soal, distribusi jawaban) diagregasi di **`CacheAdapter` (`ioredis` Hash + Pub/Sub)**, sedangkan jawaban resmi tetap tersimpan ke PostgreSQL (`assessment_answers`).
- Stream SSE ke Smartboard di-*throttle* setiap **2–3 detik** agar tampilan proyektor halus dan hemat command Redis/Neon; perangkat siswa memiliki *polling fallback* 3 detik jika Wi-Fi sekolah memutus koneksi SSE.

## 6.7 Assessment Results & Acceptance Criteria

- Mendukung skor otomatis, penilaian esai berbasis rubrik (Class A AI), koreksi manual, *partial credit*, bobot soal, serta analisis per siswa dan per butir soal (*item analysis*).
- **Acceptance Criteria:**
  - Practice, Standard, dan Formal Exam beroperasi sesuai aturan profil masing-masing pada desktop dan ponsel Android/iOS.
  - Payload jaringan siswa pada mode ujian tidak mengandung kunci jawaban (terverifikasi tes integrasi otomatis).
  - Auto-save memulihkan 100% jawaban saat browser di-refresh di tengah ujian.
  - Mengubah soal setelah ujian berjalan tidak merusak riwayat nilai siswa yang sudah submit.
  - Mode Live Classroom + Smartboard Projector dapat menampung ≥ 100 siswa bersamaan dengan DTO `projector` (`aggregate_only`) bebas PII dan nilai individu.
  - Ekspor XLSX/CSV meng-escape karakter formula berbahaya (`=`, `+`, `-`, `@`).

---

# 7. MODULE 04 — CURRICULUM & RPM ENGINE (v1.0)

## 7.1 Overview

Modul ini membantu guru menyusun, memelihara versi, dan mengekspor dokumen kurikulum serta **Rencana Pembelajaran Mendalam (RPM)** yang selaras dengan standar pedagogis terkini.

## 7.2 RPM Standards

Platform mendukung dua pendekatan dalam satu mesin templat:
- **A. Standardized RPM:** Templat terstruktur sesuai ketentuan format RPM yang berlaku, dengan validasi kelengkapan elemen wajib berdasarkan jenjang (mis. Fase D / SMP) dan mata pelajaran.
- **B. Flexible / Custom RPM:** Templat yang dapat dikustomisasi (menambah/menyusun ulang bagian, tujuan pembelajaran, kegiatan, rubrik asesmen) serta dapat disimpan ulang sebagai `rpm_templates`.

## 7.3 RPM Components

Templat standar mengakomodasi komponen:
- Identitas pembelajaran, Satuan pendidikan, Mata pelajaran, Fase/kelas, Semester, Alokasi waktu.
- Karakteristik peserta didik, Capaian pembelajaran (CP), Tujuan pembelajaran (TP), Materi pembelajaran.
- Dimensi profil lulusan, Praktik pedagogis, Kemitraan pembelajaran, Lingkungan pembelajaran, Pemanfaatan teknologi digital.
- Pengalaman belajar (Kegiatan pembuka, Kegiatan inti, Kegiatan penutup), Asesmen pembelajaran, Refleksi, dan Sumber belajar.

## 7.4 Curriculum Management & RPM Builder

- Repositori kurikulum (`curriculum`, `curriculum_versions`, `learning_objectives`) dengan pemetaan fase/kelas, semester, topik, dan keterkaitan ke materi (`M02`) serta asesmen (`M03`).
- Editor terstruktur berbasis form + rich text yang mendukung *document version history* (`rpm_versions`), duplikasi lintas kelas, dan pratinjau cetak real-time.

## 7.5 AI Integration & Branded Document Export

- AI (`Class B Copilot`) dapat menyusun draf RPM dari instruksi bahasa alami maupun dari materi `M02` melalui Hybrid RAG, menyesuaikan alokasi waktu kegiatan (mis. `2 × 40 menit`), mengecek konsistensi antara TP dan asesmen, serta mengonversi antar templat.
- **Ekspor PDF & DOCX Berkualitas Cetak:**
  - Dijalankan pada container background worker (bukan di browser atau serverless 10ms) agar tata letak tabel, *page break*, nomor halaman, *header/footer*, dan **Kop Dokumen Resmi** (`Logo Horizontal Uus Sri Rahayuningsih, S.Pd.`, font `Lora` & `Inter`, aksen warna `#0D3B66` & `#C79A3A`) konsisten dan siap cetak.
  - Ekspor `DOCX` menghasilkan dokumen yang tetap mudah disunting ulang di Microsoft Word / LibreOffice.

## 7.6 Acceptance Criteria

- Guru dapat membuat, menyunting, menduplikasi, dan membandingkan riwayat versi RPM baik format standar maupun kustom.
- AI menghasilkan draf RPM dengan referensi sumber materi yang valid dalam < 30 detik.
- File PDF dan DOCX hasil ekspor menampilkan tabel yang tidak terpotong buruk, memiliki kop resmi (opsional aktif/nonaktif), dan bebas dari kebocoran SSRF saat memproses gambar tertanam.

---

# 8. MODULE 05 — STUDENTS & CLASSES MANAGEMENT (v1.0)

## 8.1 Data Model & Normalisasi Tahun Ajaran (`ADR-009`)

Untuk menjaga riwayat akademik lintas tahun ajaran saat siswa naik kelas (mis. dari kelas 7A ke 8B ke 9A):
- **`student_profiles`** hanya menyimpan identitas inti yang minim dan perlu (*data minimization*): `student_code` (NIS/NISN), `username`, `full_name`, `email` (opsional), `guardian_name`, `guardian_contact`, `account_status`, dan referensi ke `users` jika memiliki akun.
- **`enrollments`** menyimpan hubungan siswa dengan `classes` dan `academic_years` beserta status (`active`, `promoted`, `graduated`, `transferred`), sehingga riwayat kelas dan nilai tahun sebelumnya **tidak pernah tertimpa** saat kenaikan kelas.

## 8.2 Student & Class Management Features

- Tambah, edit, arsip/soft-delete siswa; deteksi duplikasi berbasis NIS/NISN, email (jika ada), atau kemiripan nama+kelas.
- **Bulk Import (CSV/XLSX)** dengan pratinjau validasi per baris (menolak baris error tanpa menggagalkan seluruh file atau memberi opsi *atomic import*) dan **Bulk Export** aman formula.
- Manajemen kelas (`classes`), tahun ajaran (`academic_years`), pengelompokan belajar, serta penugasan resource ke kelas (`class_materials`, `class_assessments`, `class_rpms`).
- **Pengumuman Kelas (`announcements`):** Guru dapat mengirim pengumuman ke satu/beberapa kelas yang muncul di Dashboard Siswa dan notifikasi.
- **Account Provisioning & UU PDP Gate:** Pembuatan akun siswa dari pendaftaran atau import **wajib memiliki catatan persetujuan (`consents`) yang valid** untuk anak di bawah 18 tahun sebelum akun diaktifkan.

## 8.3 Student Dashboard (`v1.0`)

Siswa yang masuk ke portal (`app.uussrir.my.id/student`) dapat melihat secara terotorisasi:
- Daftar kelas aktif dan arsip kelas sebelumnya.
- Materi pembelajaran (`M02`) dan pengumuman kelas (`announcements`).
- Jadwal tugas & ujian mendatang beserta batas waktu (`Asia/Jakarta`).
- Riwayat submisi, status penilaian, dan nilai yang **sudah dipublikasikan guru**.
- Progres penyelesaian pembelajaran.

Guru mengontrol visibilitas nilai, pembahasan, dan rincian skor per asesmen.

## 8.4 Acceptance Criteria

- Siswa dapat login dengan **NIS/Username + Password** tanpa wajib memiliki alamat email pribadi.
- Siswa yang naik ke tahun ajaran baru tetap memiliki riwayat kelas dan nilai tahun lalu secara utuh.
- Siswa Kelas 8A tidak dapat mengakses materi/ujian khusus Kelas 8B meskipun mencoba menebak ID endpoint API (terverifikasi *IDOR integration test*).
- Akun siswa di bawah umur tidak dapat diaktifkan jika status `consents` orang tua/wali masih `pending`/`revoked`.

---

# 9. MODULE 06 — GRADING & EVALUATION ENGINE

## 9.1 Overview

Menggunakan alur penilaian hybrid:
`Automated Scoring (Objektif) → AI-Assisted Rubric Evaluation (Class A, Subjektif) → Confidence Flagging → Teacher Review → Explicit Final Confirmation`

**Aturan Emas:** AI **tidak pernah** mengunci atau menimpa nilai akademik terkonfirmasi secara diam-diam. Setiap perubahan nilai setelah konfirmasi dicatat dalam **`grade_history`** yang bersifat *append-only*.

## 9.2 Automated & AI-Assisted Grading (`v1.0`)

- **Automated Grading:** Multiple choice, multiple select, true/false, matching, ordering, fill in the blanks (mendukung toleransi spasi/kapitalisasi), dan numerical answer (toleransi margin error).
- **AI-Assisted Grading (Class A — Zero Write Tools):**
  - Mendukung Short Answer, Essay, dan Written Assignment menggunakan **Rubrik Penilaian Terstruktur** (`grading_rubrics`: mendukung mode *Analitik* per kriteria dengan bobot/level skor maupun *Holistik*).
  - Prompt penilaian mencantumkan versi templat rubrik & versi model agar hasil konsisten untuk satu kelas, menyamarkan identitas siswa (`CANDIDATE_ID`), membungkus jawaban dalam tag data XML, dan mewajibkan AI mengembalikan **rekomendasi skor per kriteria, kutipan bukti jawaban (*evidence*), alasan, dan skor kepercayaan (`confidence_score`)**.
  - Nilai dengan `confidence_score < threshold` (mis. < 0.75) otomatis diberi bendera **Needs Teacher Review**.

## 9.3 Photo-to-Text Grading (`v1.1`)

Fitur ekstraksi jawaban dari foto lembar jawaban kertas siswa:
1. Guru mengunggah foto tunggal/batch (JPG, PNG, WEBP, PDF scan).
2. Worker melakukan pra-pemrosesan gambar (rotasi, *deskew/perspective correction*, serta **auto-crop/masking area header nama jika guru memilih mode privasi sebelum dikirim ke OCR/AI eksternal**).
3. **Dukungan Multi-Halaman:** Foto dikelompokkan melalui `sheet_group_id` dan `page_order` sehingga 1 siswa dengan 3 halaman jawaban digabung menjadi satu kesatuan sebelum dipetakan ke pertanyaan dan siswa.
4. OCR + Handwriting recognition mengekstrak teks dengan *confidence score* per area jawaban; hasil berkeyakinan rendah ditandai merah/kuning untuk koreksi manual oleh guru.
5. **Integrasi ke Gradebook:** Dapat terhubung ke asesmen `M03` yang dicetak **maupun** ke **`grade_items` mandiri (ujian kertas offline)** agar nilai langsung masuk ke Gradebook tanpa perlu membuat ulang ujian online penuh.

## 9.4 Voice-to-Text Grading & Speaking Bridge (`v1.1`)

Fitur penilaian respons lisan (krusial untuk *English Educator*):
1. Mendukung unggahan audio manual guru (MP3, WAV, M4A, WEBM) **maupun otomatis mengambil rekaman dari tipe soal `Speaking / Oral Response` (`M03`)**.
2. Worker menjalankan Speech-to-Text (STT) dengan pemilihan bahasa (Inggris/Indonesia/Bilingual), timestamp, dan confidence score.
3. Guru dapat memutar audio sambil mengedit transkrip jika ada salah dengar sebelum atau sesudah AI mengevaluasi berdasarkan rubrik *speaking/fluency/grammar*.

## 9.5 Gradebook & XLSX Export (`v1.0`)

- **Gradebook:** Tampilan matriks per kelas dan transkrip per siswa, bobot kategori nilai (Tugas, Kuis, UTS, UAS), skala nilai kustom (KKM/predikat A–D), pelacakan tugas belum dikumpulkan (*missing submissions*), dan riwayat perubahan nilai (`grade_history`).
- **XLSX Export Aman Formula (`ADR-008`):**
  - Menyertakan Nama, NIS, Kelas, Judul Asesmen/Item, skor per butir/kriteria, total skor, skor berbobot, nilai akhir, status review, dan catatan guru.
  - Mendukung multi-sheet, pemetaan kolom kustom, serta formula Excel **terbatas pada daftar izin aman (*formula allowlist*: `SUM`, `AVERAGE`, `ROUND`, `IF`, `MIN`, `MAX`, `COUNT`)**. Seluruh input teks siswa di-escape agar tidak memicu *DDE/Formula Injection*.

## 9.6 Acceptance Criteria

- Penilaian otomatis menghasilkan skor akurat 100% sesuai kunci dan bobot, serta mendukung *re-grade* jika ada revisi kunci oleh guru.
- AI Grading (Class A) tidak bisa mengubah database nilai secara langsung; seluruh output masuk sebagai draf `pending_review` dengan alasan & bukti rubrik.
- Setiap edit manual atau konfirmasi nilai tercatat di `grade_history` (nilai lama, nilai baru, aktor, timestamp, alasan).
- Ekspor XLSX memetakan setiap siswa ke nilai yang benar dan menetralkan seluruh sel yang diawali `=`, `+`, `-`, `@`.

---

# 10. MODULE 07 — AI TEACHING ASSISTANT

## 10.1 Overview & Model Isolasi Keamanan (`ADR-006`)

AI Assistant beroperasi melalui **AI Gateway independen penyedia** (mendukung OpenAI, Anthropic, Google Gemini, dan model kompatibel OpenAI-API) dengan pemisahan hak istimewa dua kelas untuk menutup ancaman *Indirect Prompt Injection*:

### A. Class A — Untrusted-Content Processor (Zero Write Tools)
Digunakan setiap kali AI memproses teks atau media dari pihak ketiga/siswa (esai, jawaban singkat, foto OCR, transkrip suara, form registrasi, lampiran siswa):
- **Hak Akses Tool:** **0 tool tulis/CRUD/hapus/ubah visibilitas**. Hanya menerima input ter-pseudonymisasi dalam pembatas data XML (`<student_submission_data>...</student_submission_data>`) dan hanya dapat mengembalikan JSON sesuai skema Zod ke layanan backend.

### B. Class B — Teacher Workspace Copilot (Risk-Tiered Autonomy)
Hanya aktif pada sesi terotentikasi **Owner/Teacher** dan menjalankan operasi lintas modul sesuai kebijakan berjenjang berikut:

| Tier | Kategori Operasi | Kebijakan Eksekusi | Mekanisme Pengaman |
| :---: | :--- | :--- | :--- |
| **Tier 0** | Read, Search, Summarize, Analisis Dashboard, Preview Draf | **Autonomous** | Filter RBAC & `deleted_at IS NULL` sebelum akses data |
| **Tier 1** | Single Reversible Write (Buat draf materi/RPM/kuis, Rename, Move, Edit metadata, Soft Delete ≤ 5 record) | **Autonomous dengan Snapshot** | **Wajib menyimpan `ai_mutation_snapshots` (before-state JSON)** sebelum mutasi agar guru dapat **1-Click Undo** di UI; Soft Delete masuk ke Smart Trash |
| **Tier 2** | High-Impact / External / Bulk Mutations: **Ubah visibilitas menjadi `Public`/Share Link**, **Bulk Update/Delete (> 5 record)**, **Publish Assessment**, **Kirim Email/Undangan**, **Ubah Kunci Jawaban Ujian Aktif**, **Finalize Grades**, **Permanent Delete** | **Mandatory Explicit Teacher Confirmation Gate** | AI hanya menyiapkan *Execution Plan Preview* (jumlah & daftar target ID); eksekusi tertahan di status `awaiting_confirmation` sampai guru menekan konfirmasi di UI |
| **Tier 3** | Akses/Ubah BYOK API Keys, `system_settings` secrets, Konfigurasi Auth/RBAC, Ubah/Hapus `audit_logs`, Raw SQL | **Hard Forbidden (Ditolak Sistem)** | Tool tidak pernah didaftarkan ke model AI sama sekali |

## 10.2 Guardrails Eksekusi & Pencegahan Runaway Cost

- **Target Resolution First:** Sebelum mutasi apa pun, AI wajib menyelesaikan ID target spesifik dan menyertakan *idempotency key* untuk mencegah eksekusi ganda.
- **Batch Semantics:** Operasi massal melaporkan ringkasan per item (*succeeded / failed / skipped*) dan tidak pernah mengklaim sukses penuh jika sebagian gagal.
- **Loop & Budget Circuit Breaker:**
  - Maksimal **10 tool call per giliran chat** dan **30 langkah per background workflow**.
  - Guru dapat menetapkan **batas anggaran token & estimasi biaya harian/bulanan**; jika tercapai, eksekusi otonom berhenti aman (*graceful halt*) dan memberi notifikasi.
- **Keamanan UI Chat:** Renderer Markdown pada respons AI memblokir gambar/tautan eksternal otomatis (*no remote image fetch*) dan menerapkan CSP ketat guna mencegah *data exfiltration* berbasis Markdown.

## 10.3 Keamanan BYOK (Bring Your Own Key) & AI Provider Independence

- Kunci API milik guru (OpenAI/Anthropic/Google) dienkripsi menggunakan **Envelope Encryption (`AES-256-GCM`)** dengan *Master Key* yang disuntikkan melalui Environment Variable standar 12-Factor (`ENCRYPTION_MASTER_KEY`, terpisah dari database Neon dan tanpa SDK KMS proprietary di kode aplikasi) dan tidak pernah dikembalikan ke browser setelah disimpan (hanya tampilkan 4 karakter terakhir).
- Mendukung pemilihan model per tugas (mis. model cepat/hemat untuk ringkasan, model penalaran kuat untuk RPM/rubrik), fallback antar-provider, dan pelacakan penggunaan (`ai_usage_records`).

## 10.4 Hybrid RAG & Contextual Memory (`ADR-007`)

- Menggabungkan pencarian kata kunci PostgreSQL `tsvector` + kemiripan vektor `pgvector` di atas `material_chunks` (`v1.0`).
- Seluruh konteks RAG menyertakan sitasi sumber (*nama file & halaman/bagian*) sehingga guru dapat memverifikasi klaim AI dan menekan risiko halusinasi.

## 10.5 Acceptance Criteria

- AI Class A gagal mengeksekusi tool mutasi walaupun disisipi payload *prompt injection* di dalam esai atau gambar OCR siswa (terverifikasi *red-team adversarial test suite*).
- AI Class B menahan seluruh aksi Tier 2 (termasuk perubahan file menjadi `Public` atau bulk update > 5 item) hingga guru memberi konfirmasi eksplisit di UI.
- Setiap aksi `Update` Tier 1 oleh AI memiliki tombol **Undo** fungsional yang memulihkan data persis ke kondisi sebelum mutasi.
- Mengganti provider LLM (mis. dari OpenAI ke Google Gemini) hanya membutuhkan perubahan konfigurasi/adapter tanpa mengubah kode domain.

---

# 11. MODULE 08 — PORTFOLIO & PUBLIC PAGES (v1.0)

## 11.1 Overview

Menyajikan kehadiran publik profesional bagi **Uus Sri Rahayuningsih, S.Pd.** di `https://uussrir.my.id` sekaligus menjadi pintu masuk materi pembelajaran terbuka, formulir publik, dan pusat transparansi privasi.

## 11.2 Struktur Halaman Publik & SEO

Menggunakan **Static Site Generation (SSG) / Pre-rendered pages (`dist/` statis murni)** (terpisah dari SPA dashboard di `app.uussrir.my.id`) agar ramah mesin pencari (SEO) dan menghasilkan pratinjau tautan (*OpenGraph*) yang rapi saat dibagikan ke WhatsApp/sosial media:
- **Beranda Profil & Scroll-Storytelling 3D (`uussrir.glb`, `ADR-015`):** Menyajikan profil pendidik 25+ tahun dan filosofi mengajar melalui animasi scroll 5 babak yang menggerakkan ke-15 mesh emblem 3D resmi (buku terbuka, huruf U, gelembung bicara, daun, dan bintang) secara halus, dilengkapi *lazy-loaded* Three.js, poster instan untuk LCP < 1,2 detik, serta kepatuhan `prefers-reduced-motion` dan fallback 2D otomatis (*eksklusif di portofolio publik; tidak pernah dimuat di Exam Runner/Portal Siswa*).
- **Mata Pelajaran & Sumber Belajar Terbuka:** Daftar materi (`M02`) yang secara eksplisit ditandai `Public`.
- **Artikel / Konten Edukatif (`public_contents`)** & informasi kontak terkontrol (melalui form kontak terlindungi `CaptchaAdapter` untuk mencegah spam email).
- **Formulir Publik (`M03`):** Tautan pendaftaran siswa atau survei yang disematkan.
- **Pusat Privasi (`/privacy`):** Kebijakan Privasi berbahasa Indonesia yang menjelaskan jenis data yang dikumpulkan, hak orang tua/siswa, daftar pemroses data lintas negara, serta kontak pengajuan koreksi/hapus data (UU PDP).

## 11.3 Cache & Privasi Konten Publik

- **Pemisahan Ketat:** Data siswa, nilai, kelas privat, atau log integritas **tidak pernah** dirender atau diekspos melalui API publik.
- **Invalidasi Cache Seketika:** Ketika guru mengubah status materi/halaman dari `Public` menjadi `Private`, server secara atomik memperbarui database, melakukan purge `CacheAdapter` (`ioredis`), dan memanggil `EdgeCacheAdapter.purge()` agar konten langsung tidak dapat diakses publik.

## 11.4 Acceptance Criteria

- Halaman utama `uussrir.my.id` ter-render sebagai HTML bermakna (SEO/OpenGraph valid) dengan skor Lighthouse Performance & Accessibility ≥ 90.
- Seluruh konten berstatus `Private`, `Class-Only`, atau berada di Trash mengembalikan `403`/`404` pada rute publik tanpa jejak di sitemap atau cache.
- Perubahan profil, konten portofolio, dan materi publik dapat dikelola penuh melalui Dashboard Guru (`M01`).

---

# 12. MODULE 09 — SMART TRASH & RECOVERY SYSTEM (v1.0)

## 12.1 Overview & Entitas Terlindungi

Smart Trash adalah sistem pemulihan lintas modul yang menyaring seluruh query operasional aplikasi melalui *repository scope default* (`activeOnly`: `WHERE deleted_at IS NULL`) sehingga data terhapus tidak pernah bocor ke Dashboard, Portal Siswa, maupun konteks AI.

**Entitas Terlindungi (Lengkap):**
`workspaces` (arsip), `folders`, `materials`, `material_versions`, `rpm_documents`, `rpm_templates`, `curriculum`, `learning_objectives`, `forms`, `form_submissions`, `assessments`, `question_bank`, `assessment_attempts`, `classes`, `student_profiles`, `enrollments`, `grade_items`, `grades`, `grading_rubrics`, `announcements`, `portfolio_pages`, `public_contents`, dan `reports`.

## 12.2 Mekanisme Soft Delete & Metadata

Setiap penghapusan standar mencatat:
- `deleted_at`, `deleted_by` (User ID atau `AI_COPILOT`), `deletion_origin` (`MANUAL` | `AI_AUTONOMOUS` | `CASCADE_PARENT`), `purge_at` (default `deleted_at + 30 hari`, dapat dikonfigurasi per workspace antara 7–365 hari), dan `deletion_reason`.
- Selain mencatat di tabel target, dibuat entri terindeks pada `deletion_records` agar antarmuka Trash dapat menampilkan satu daftar terpadu lengkap dengan lokasi asal dan hitung mundur penghapusan permanen.

## 12.3 Solusi Jebakan Relasi & Unique Constraint (`ADR-009`)

1. **Partial Unique Indexes:** Seluruh constraint unik pada data yang mendukung soft delete (seperti `student_profiles.student_code`, `student_profiles.username`, `folders(parent_id, name)`) wajib memakai **PostgreSQL Partial Unique Index (`WHERE deleted_at IS NULL`)**. Dengan demikian, guru dapat menghapus siswa/folder lalu membuat entitas baru dengan kode/nama sama tanpa error *duplicate key*.
2. **Collision Resolution saat Restore:** Jika item yang di-restore berbenturan nama/kode dengan item aktif yang baru dibuat setelahnya, UI menawarkan dialog: *Rename otomatis (mis. `nama (Restored)`)* atau *Merge/Cancel*, mencegah kegagalan database.
3. **Immutable Grade Snapshots saat Permanent Purge:** Menghapus permanen suatu `assessment`, `class`, atau `student_profile` setelah melewati masa retensi Trash **tidak boleh merusak riwayat nilai terkonfirmasi** yang masih masuk masa retensi hukum/akademik. Tabel `grades` menyimpan snapshot teks (`assessment_title_snapshot`, `student_name_snapshot`, `class_name_snapshot`) dengan foreign key `ON DELETE SET NULL` (bukan `CASCADE` yang menghancurkan nilai dan bukan `RESTRICT` yang menyumbat purge selamanya).

## 12.4 Permanent Deletion & Scheduled Purge

- Penghapusan permanen manual wajib melewati konfirmasi ganda (mengetik nama item atau konfirmasi eksplisit pada dialog).
- Job terjadwal harian (via QStash Cron) membersihkan record yang telah melewati `purge_at`, menghapus objek file terkait di Cloudflare R2 setelah memastikan tidak ada referensi versi aktif lain (`reference count = 0`), dan menulis catatan permanen ke `audit_logs`.

## 12.5 Acceptance Criteria

- Seluruh entitas terlindungi yang dihapus guru maupun AI masuk ke Trash dengan asal lokasi dan sisa hari retensi yang akurat.
- Soft-deleting siswa lalu mendaftarkan siswa baru dengan NIS sama berjalan mulus; me-restore data lama memicu penanganan konflik yang aman.
- Menghapus permanen kelas atau asesmen lama tetap mempertahankan rekor nilai historis terkonfirmasi di laporan transkrip siswa.
- Restore folder mengembalikan seluruh sub-folder dan file di dalamnya secara utuh.

---

# 13. GLOBAL CROSS-PLATFORM & OFFLINE ARCHITECTURE

## 13.1 Pentahapan Platform (`ADR-004`, `ADR-012`)

Untuk memastikan rilis v1.0 cepat dipakai dan bebas jebakan biaya distribusi aplikasi native:

| Platform | Teknologi | Target Rilis | Strategi Auth & Penyimpanan |
| :--- | :--- | :---: | :--- |
| **Web & PWA** | React + Vite + Tailwind + Workbox | **v1.0** | Better Auth `__Host-` HttpOnly Cookie; Cache Asset & Draf ringan via IndexedDB |
| **Android & iOS** | Capacitor | **v2.0** | OAuth2 PKCE + Bearer Token di iOS Keychain / Android Keystore (`ADR-004`) |
| **Windows, macOS, Linux** | Tauri 2 | **v2.0** | OAuth2 PKCE + Bearer Token di OS Credential Manager + SQLite lokal terenkripsi |

> **Catatan Transparansi Biaya Cross-Platform (v2.0):** Aplikasi Web/PWA di v1.0 berjalan di Android/iOS/Desktop melalui browser tanpa biaya toko aplikasi. Saat memasuki distribusi toko aplikasi native di v2.0, pemilik perlu menganggarkan biaya wajib pihak ketiga di luar infrastruktur cloud (Google Play Console USD 25 satu kali, Apple Developer Program USD 99/tahun, serta sertifikat *code-signing* Windows/macOS).

## 13.2 Shared Codebase & Monorepo Core

Menggunakan struktur monorepo (`packages/domain`, `packages/api-contracts`, `packages/validators`, `packages/ui`) agar skema Zod, logika penghitungan nilai, dan komponen UI dipakai bersama lintas Web, Mobile, dan Desktop.

## 13.3 Offline Support & Encrypted Sync (`v1.0 Ringan → v2.0 Penuh`)

- **v1.0 (PWA Resilience):**
  - Service Worker men-cache shell aplikasi dan materi yang ditandai *Available Offline*.
  - *Resilient Draft Buffer* sementara di browser untuk formulir dan input koreksi nilai (auto-retry jika koneksi terputus sesaat).
  - **Aturan Tegas Ujian:** *Formal Examination* wajib online; bila koneksi putus > batas grace, UI memperingatkan secara transparan dan tidak mengklaim integritas browser offline penuh.
- **v2.0 (Full Offline Drafts & Sync):**
  - Draf RPM, asesmen, dan nilai disimpan di SQLite (Tauri/Capacitor) atau IndexedDB **dengan enkripsi lokal (*encryption-at-rest* memakai kunci sesi pengguna)** serta **penghapusan otomatis (*wipe-on-logout / remote revoke*)** agar data pribadi siswa aman jika perangkat hilang.
  - Sinkronisasi memakai **`version` (*optimistic concurrency control*)**; jika guru mengedit dokumen secara offline sementara ada versi lebih baru di server (mis. diedit dari perangkat lain atau AI), sistem menampilkan **Conflict Resolution UI** (pilih versi lokal, versi server, atau gabungkan) dan **tidak pernah menimpa diam-diam**.

## 13.4 Acceptance Criteria

- Antarmuka responsif dan nyaman dipakai pada layar smartphone (360px), tablet (768px), laptop, hingga desktop.
- Sesi login di Capacitor/Tauri (v2.0) tidak bergantung pada third-party WebView cookies yang diblokir iOS WKWebView.
- Logout atau *session revocation* menghapus seluruh cache data siswa terenkripsi di perangkat.
- Konflik sinkronisasi offline terdeteksi lewat `version` mismatch dan terselesaikan tanpa kehilangan data.

---

# 14. TECHNICAL ARCHITECTURE

## 14.1 Architectural Principles

1. **Containerized Modular Monolith First:** Batas domain antar modul (`materials`, `forms`, `assessments`, `curriculum`, `students`, `grading`, `ai`, `portfolio`, `trash`) jelas di dalam satu repositori terpadu, siap dijalankan sebagai container tunggal maupun dipecah di masa depan.
2. **API-First & Typed Contracts:** Seluruh endpoint REST + SSE terdokumentasi OpenAPI dengan validasi Zod end-to-end.
3. **PostgreSQL as Single Source of Truth:** Data transaksional, vector embeddings (`pgvector`), dan teks penuh (`tsvector`) tersimpan di PostgreSQL yang diakses lewat driver TCP standar (`pg`/`postgres.js`), bukan SDK proprietary vendor.
4. **Event-Driven Outbox via Adapter (Zero DB Polling):** `outbox_events` ditulis atomik dalam transaksi DB lalu dikirim via **`JobQueueAdapter`** (`qstash` di serverless cloud untuk menjaga *auto-suspend* Neon; `bullmq`/`pg-boss` di VPS/lokal) menuju fungsi bisnis murni `executeJob(jobId, payload)` (`ADR-002`, `ADR-013`).
5. **Sandboxed Direct-to-Object-Storage:** Unggah/unduh media biner menggunakan protokol S3 standar tanpa membebani memori server aplikasi (`ADR-003`).
6. **100% Infra-Agnostic Adapters & 12-Factor Parity:** Seluruh ketergantungan cloud (Database, Cache, Queue, S3 Storage, Email, Captcha, Edge Purge, AI, OCR, STT, Secrets) dikunci di balik adapter dan Environment Variables standar, dengan kewajiban **lulus uji jalan lokal `docker compose up` tanpa akun cloud** (`ADR-013`).

## 14.2 Technology Stack

| Lapisan | Teknologi & Runtime | Kontrak Portabilitas (`ADR-013`) |
| :--- | :--- | :--- |
| **Public Portfolio** | Cloudflare Pages (SSG / Pre-rendered React) | Build statis murni `dist/` + `_redirects` (`/join`, `/login`, `/s/:token` → `app.uussrir.my.id`) **tanpa Pages Functions**; portabel ke Nginx/Caddy |
| **App Frontend (PWA) & API Origin** | TypeScript, React, Vite, Tailwind CSS, TanStack Query, Zod | SPA statis murni di `app.uussrir.my.id` + **`/api/*` same-origin** (0 CORS preflight, cookie `__Host-` aman di iOS Safari) |
| **API & Compute Worker** | TypeScript, Node.js 22, Hono, Drizzle ORM, Better Auth | Container Docker di Cloud Run Free Tier; 12-Factor Env Vars (tanpa SDK cloud KMS) |
| **Edge Proxy & Captcha** | Cloudflare Edge + `CaptchaAdapter` (awal: Turnstile) | Dapat diganti ke Caddy/Nginx + `altcha` self-hosted via `CAPTCHA_DRIVER` |
| **Database** | Neon PostgreSQL (`pgvector` + `pg_trgm`) | Driver TCP standar `pg`/`postgres.js`; tanpa `@neondatabase/serverless` |
| **Cache & Event Queue** | `CacheAdapter` (`ioredis`) + `JobQueueAdapter` (QStash/BullMQ) | Koneksi `rediss://` standar (bukan REST SDK Upstash); logika job bebas dari transport |
| **Object Storage** | `S3StorageAdapter` (awal: R2 + `files.uussrir.my.id`) | AWS SDK v3 S3-compatible; migrasi 1-baris env ke MinIO/AWS S3 |
| **Transactional Email** | `EmailAdapter` (Awal: Resend / Brevo Free Tier) | Dapat dialihkan ke SMTP standar/SES/Mailpit via `EMAIL_DRIVER` |
| **Observability** | Sentry Free Tier + Structured JSON Logs + Quota Monitor | Logging JSON standar ke `stdout` agar kompatibel dengan log collector mana pun |
| **Document/Media Engine** | Playwright/Chromium headless atau PDFKit/Typst, `docx`, `exceljs`, `sharp` | Berjalan di container worker tanpa batasan isolate 10ms |
| **AI / OCR / STT** | Provider-Independent Gateway (OpenAI / Anthropic / Google + OCR/STT Adapters) | Class A & Class B terisolasi |

## 14.3 Infrastructure Architecture Diagram

```text
                       PENGGUNA (Guru, Siswa, Tamu)
                                    |
         +--------------------------+--------------------------+
         |                          |                          |
  uussrir.my.id              app.uussrir.my.id        files.uussrir.my.id
 (Static SSG dist/)         (Static SPA/PWA)          (S3/R2 Sandboxed)
         |                          |                          ^
         |                          v                          | Presigned PUT/GET
         |         EDGE PROXY / WAF / CaptchaAdapter           | (5-15 min TTL)
         |         (Cloudflare -> Portabel ke Caddy/Nginx)     |
         +--------------------------+--------------------------+
                                    |
                                    v
                  DOCKERIZED MODULAR MONOLITH CONTAINER
           (Node.js 22 + Hono + Better Auth + 12-Factor Env Vars)
                   |                |                |
          +--------+--------+       |       +--------+--------+
          |                 |       |       |                 |
          v                 v       v       v                 v
   POSTGRESQL (TCP)  CacheAdapter  JobQueueAdapter   Email & Telemetry
  (Neon / PG Docker  (ioredis:     (QStash -> Cloud  (EmailAdapter +
   + pgvector +       Upstash /     BullMQ -> VPS)    Sentry/stdout)
   outbox_events)     Valkey)             |
                                          v
                            executeJob(jobId, payload)
                        (PDF/DOCX, RAG, OCR, STT, AI, Backup)
                                          |
                        +-----------------+-----------------+
                        |                 |                 |
                    AI GATEWAY       OCR / STT        S3-BACKUP TARGET
                  (Class A & B)      ADAPTERS      (Backblaze B2 / MinIO)
```

## 14.4 Complete Database Schema Entities

Seluruh tabel inti menyertakan `workspace_id`, `created_at`, `updated_at`, dan (untuk entitas terlindungi) kolom soft-delete `deleted_at`, `deleted_by`, `purge_at`, `deletion_reason`.

- **Workspace & Identity:** `workspaces`, `users`, `accounts`, `sessions`, `verification_tokens`, `invitations`, `consents` (UU PDP Pasal 25), `student_profiles`, `teacher_profiles`.
- **Academic & Relations:** `academic_years`, `classes`, `enrollments`, `subjects`, `curriculum`, `curriculum_versions`, `learning_objectives`, `rpm_templates`, `rpm_documents`, `rpm_versions`, `class_materials`, `class_assessments`, `class_rpms`, `announcements`.
- **Materials & Hybrid RAG:** `folders`, `materials`, `material_versions`, `material_tags`, `material_permissions`, `material_chunks` (berisi `content`, `tsvector`, dan kolom `embedding vector`).
- **Sharing & Portfolio (`M08`):** `share_links` (128-bit token hash, scope, expiry, `max_attempts`, `access_code_hash`), `portfolio_pages`, `public_contents`.
- **Forms:** `forms`, `form_sections`, `form_fields`, `form_submissions`, `submission_answers`.
- **Assessment:** `assessments`, `assessment_versions` (snapshot immutable), `live_sessions` (`room_pin`, `pacing_mode`, `projector_privacy_mode`, `current_question_index`, `status`), `question_bank`, `assessment_questions`, `question_options`, `assessment_attempts` (termasuk `live_session_id`, `effective_deadline`, `accommodation_minutes`, `last_heartbeat_at`), `assessment_answers`, `assessment_results`, `integrity_events`.
- **Grading:** `gradebooks`, `grade_items` (mendukung ujian online maupun offline kertas), `grades` (menyimpan snapshot nama siswa/kelas/judul asesmen & `ON DELETE SET NULL`), `grade_history` (*append-only*), `grading_rubrics`, `grading_reviews`, `grading_jobs` (menyimpan `sheet_group_id` & `page_order` untuk OCR multi-halaman), `grading_artifacts`.
- **AI & Safety (`M07`):** `ai_conversations`, `ai_messages`, `ai_tool_executions`, `ai_mutation_snapshots` (*before-state* untuk Undo), `ai_workflows`, `ai_workflow_steps`, `ai_usage_records`, `ai_provider_configs` (BYOK terenkripsi AES-256-GCM).
- **Infrastructure & Governance:** `files`, `notifications`, `background_jobs`, `outbox_events`, `audit_logs`, `deletion_records`, `backup_runs`, `system_settings`.

## 14.5 Redis & Event-Driven Outbox Responsibilities

- **`CacheAdapter` (`ioredis` standar) digunakan untuk:** Cache ringkasan dashboard & metadata publik, *rate limiting* terdistribusi (login, kode akses, endpoint publik), *short-lived distributed locks* saat konfirmasi upload/submit, dan status sementara SSE. Redis/Valkey **tidak pernah** menjadi satu-satunya penyimpan data akademik maupun status job permanen. Jika cache mengalami gangguan, aplikasi melakukan *graceful fallback* ke PostgreSQL (kecuali rate limit sensitif yang mengaktifkan mode proteksi konservatif).
- **Zero-Polling Outbox via `JobQueueAdapter` (`ADR-002`, `ADR-013`):** Ketika layanan menulis event ke `outbox_events`, setelah *transaction commit* aplikasi langsung memanggil `JobQueueAdapter.enqueue()` (mode awal: **Upstash QStash** mengeksekusi `/internal/jobs/execute` dengan *HMAC signature* dan *retry exponential backoff*). Rekonsiliasi sweep hanya berjalan tiap beberapa jam sehingga Neon PostgreSQL tetap bisa tidur (*auto-suspend*). Saat migrasi ke VPS/server lokal, pengembang cukup mengubah `QUEUE_DRIVER=bullmq` atau `pg-boss` tanpa menyentuh fungsi bisnis `executeJob()`.

## 14.6 Infra-Agnostic Portability Contract & `docker compose` Parity (`ADR-013`)

Untuk menjamin platform dapat dimigrasi kapan saja ke VPS, AWS/GCP/Azure, atau server intranet sekolah tanpa *rewrite*:

1. **Dilarang Memakai SDK Proprietary Cloud di Kode Domain:** Kode aplikasi wajib memakai `pg`/`postgres.js` (bukan `@neondatabase/serverless`), `ioredis` via `rediss://` (bukan `@upstash/redis`), AWS SDK v3 S3 standar, serta Environment Variables standar (bukan Google Secret Manager SDK).
2. **Adapter Terkontrak untuk Layanan Edge:**
   - `CaptchaAdapter`: `turnstile` (awal) ↔ `altcha` (self-hosted PoW) ↔ `disabled` (dev/intranet).
   - `EdgeCacheAdapter`: `cloudflare` (awal) ↔ `noop` / Caddy cache purge.
   - `EmailAdapter`: `resend` / `brevo` (awal) ↔ `smtp` standar (Nodemailer/Mailpit).
3. **Frontend Statis Murni:** Aplikasi portofolio dan web SPA tidak boleh bergantung pada Cloudflare Pages Functions atau middleware proprietary edge.
4. **Local Parity Gate (`docker compose up`):** Seluruh stack wajib berjalan lengkap di laptop pengembang / VPS baru hanya dengan `docker compose up` (PostgreSQL `pgvector` + Valkey/Redis + MinIO S3 + Mailpit + Caddy + BullMQ/`pg-boss`) tanpa koneksi ke satu pun akun cloud.

---

# 15. INFRASTRUCTURE PROVIDER DECISIONS & REALISTIC COST MODEL

## 15.1 Selected Providers & Migration Paths

| Layer | Penyedia Awal (Free Tier) | Jalur Migrasi Standar (Zero Code Rewrite) |
| :--- | :--- | :--- |
| **Domain & Edge** | Cloudflare (`uussrir.my.id`) | Nginx / Caddy reverse proxy di VPS + `EdgeCacheAdapter=noop` + `CAPTCHA_DRIVER=altcha` |
| **Frontend Hosting** | Cloudflare Pages (Static `dist/`) | Nginx / Caddy / Vercel / AWS S3 + CloudFront |
| **API & Compute Worker** | Google Cloud Run (Free Tier, Docker) | VPS tunggal (Coolify/Docker Compose), Fly.io, Railway, atau AWS ECS |
| **Database** | Neon PostgreSQL (`pgvector`) | `pg_dump` → `pg_restore` ke PostgreSQL Docker / RDS / Supabase via `DATABASE_URL` |
| **Cache & Event Queue** | Upstash Redis + Upstash QStash | Valkey / Redis Docker + `QUEUE_DRIVER=bullmq` atau `pg-boss` |
| **Object Storage** | Cloudflare R2 | `rclone sync` ke MinIO / AWS S3 / Wasabi via `S3_ENDPOINT` |
| **Off-Provider Backup** | Backblaze B2 (Free 10 GB) | Bucket S3 eksternal lain / NAS terenkripsi |
| **Transactional Email** | Resend / Brevo (Free Tier) | SMTP Postfix / Amazon SES / Brevo via `EMAIL_DRIVER` |
| **Authentication** | Better Auth (Self-contained PG tables) | Portabel 100% bersama database PostgreSQL |
| **ORM** | Drizzle ORM | SQL migrasi standar lintas semua PostgreSQL |
| **Observability** | Sentry Free Tier + `stdout` JSON | Self-hosted GlitchTip / Grafana Loki / OpenTelemetry |

## 15.2 Strategi Biaya Awal & Transparansi Ambang Batas

- **Target Infrastruktur Awal:** **USD 0/bulan** selama penggunaan masih berada dalam kuota free tier masing-masing penyedia (Cloud Run: 2 juta request & 360.000 GB-detik/bulan; Neon: 0,5 GB storage & ~100 CU-jam/bulan; R2: 10 GB storage; Upstash: kuota harian gratis; Backblaze B2: 10 GB).
- **Biaya Variabel di Luar Hosting Infrastruktur:**
  - Pemakaian API AI (BYOK OpenAI/Anthropic/Google), layanan OCR/STT pihak ketiga jika tidak memakai model lokal/tier gratis, perpanjangan domain `.my.id`, dan biaya distribusi toko aplikasi native (Google Play / Apple Developer) pada fase v2.0.
- **Ambang Escalation (Upgrade Trigger):**
  - Jika jumlah siswa aktif > 300 atau penyimpanan materi & scan OCR mendekati 80% kuota gratis Neon (0,4 GB) / Upstash, sistem mengirim alert ke Owner untuk mengaktifkan paket berbayar terukur (mis. Neon Launch / VPS tunggal Docker ~USD 5–15/bulan) tanpa mengubah arsitektur kode.

---

# 16. SECURITY, PRIVACY & UU PDP COMPLIANCE

Seluruh kontrol di bagian ini dirinci teknisnya dalam [THREAT-MODEL-uussrir.md](file:///d:/Downloads/uussrir/THREAT-MODEL-uussrir.md).

## 16.1 Authentication & Access Control

- Password hashing adaptif (`Argon2id` / `scrypt`) di server container.
- Owner wajib **TOTP MFA** + 10 recovery codes sekali pakai; notifikasi email otomatis untuk login dari perangkat baru.
- Proteksi brute-force dengan exponential backoff & lockout sementara pada login maupun validasi Access Code Guest.
- Otorisasi menerapkan **RBAC + Resource-Level Ownership + Workspace Isolation (`workspace_id`)** di setiap endpoint server (anti-IDOR).

## 16.2 Data, File, & Export Protection

- HTTPS wajib (`HSTS`), header keamanan (`CSP`, `X-Frame-Options: DENY` untuk area app, `X-Content-Type-Options: nosniff`).
- Seluruh asset unggahan user dilayani dari domain terpisah **`files.uussrir.my.id`** dengan `Content-Disposition` dan `CSP: sandbox`.
- Validasi *magic bytes*, batas ukuran per kategori, pembersihan EXIF, dan perlindungan XXE/Zip-Bomb/SSRF.
- Sanitasi ketat formula CSV/XLSX (`=`, `+`, `-`, `@`, `\t`, `\r`).

## 16.3 Kepatuhan UU No. 27 Tahun 2022 (UU PDP)

Mengingat target utama siswa adalah pelajar SMP/SMA di Indonesia (termasuk anak di bawah 18 tahun):

1. **Persetujuan Orang Tua / Wali (Pasal 25 UU PDP):** Pemrosesan data pribadi anak untuk pembuatan akun siswa wajib disertai persetujuan orang tua/wali yang terekam dengan timestamp, versi kebijakan privasi, dan identitas wali di tabel `consents`.
2. **Pembatasan Data Pribadi Spesifik (Pasal 4 ayat 2):** Pengumpulan rekaman suara (*Speaking*) hanya diaktifkan untuk keperluan asesmen bahasa atas persetujuan yang sah; **Webcam Proctoring / biometrik wajah tidak diaktifkan**.
3. **Minimisasi & Pseudonymization PII pada AI/OCR/STT:** Sebelum teks jawaban siswa atau foto dikirim ke LLM/OCR/STT eksternal, sistem mengganti nama/NIS/email dengan token anonim (`CANDIDATE_01`) dan memotong area identitas lembar jawaban jika diaktifkan guru.
4. **Transparansi Transfer Data Lintas Negara (Pasal 56):** Halaman `uussrir.my.id/privacy` secara jujur mencantumkan daftar sub-prosesor luar negeri (Cloudflare, Neon, Google Cloud Run, Upstash, serta penyedia AI BYOK pilihan guru) beserta dasar perlindungan data dan kebijakan *zero-training* pada API komersial.
5. **Hak Subjek Data (DSR):** Tersedia mekanisme bagi orang tua/siswa untuk meminta akses, koreksi, maupun penghapusan data pribadi (tetap menjaga kewajiban retensi nilai akademik resmi sekolah sesuai Pasal 16 & pengecualian kewajiban hukum).
6. **Penanganan Insiden Kebocoran Data (Pasal 46):** Tersedia prosedur *Incident Response* untuk memberitahu subjek data (orang tua/siswa) dan otoritas terkait paling lambat **3×24 jam** sejak insiden diketahui.

## 16.4 Jadwal Retensi Data (Data Retention Schedule)

| Jenis Data | Masa Retensi Aktif | Perlakuan Pasca-Retensi |
| :--- | :--- | :--- |
| **Nilai Akademik Resmi & Transkrip (`grades`, `grade_history`)** | 5 tahun (dapat dikonfigurasi per workspace) | Diarsipkan atau dianonimkan saat siswa lulus sesuai kebijakan sekolah |
| **Foto Lembar Jawaban OCR & Audio Rekaman Suara (`grading_artifacts`)** | 180 hari setelah nilai dikonfirmasi final (kecuali ditandai arsip) | **Auto-purge permanen** dari R2 untuk menghemat storage & lindungi privasi |
| **Telemetri Integritas Ujian (`integrity_events`)** | 180 hari setelah ujian ditutup | Auto-purge permanen setelah masa sanggah nilai selesai |
| **Item di Smart Trash (`deleted_at`)** | 30 hari default (konfigurasi 7–365 hari) | Dihapus permanen oleh job terjadwal kecuali *grade snapshots* |
| **Audit Logs Keamanan** | 1 tahun aktif di PostgreSQL | Diekspor terenkripsi ke arsip R2/B2 untuk retensi jangka panjang |

## 16.5 Backup & Disaster Recovery (RPO & RTO)

Smart Trash **bukan** backup. Sistem memiliki mekanisme pemulihan bencana independen (`ADR-011`):
- **Target Pemulihan Terukur:** **RPO ≤ 24 jam** (kehilangan data maksimal 1 hari pada skenario terburuk) dan **RTO ≤ 4 jam** (layanan dapat dipulihkan ke container & DB baru dalam ≤ 4 jam).
- **Mekanisme:** Job harian melakukan `pg_dump` terkompresi, mengenkripsinya menggunakan `AES-256-GCM` / `age`, memverifikasi integritas checksum SHA-256, dan mengunggahnya ke **Backblaze B2** (terpisah dari akun Cloudflare & Neon), disertai sinkronisasi metadata/manifest file R2.
- **Uji Pemulihan (Restore Drill):** Dilakukan minimal setiap kuartal ke branch Neon sementara untuk memastikan backup benar-benar bisa dipulihkan.

---

# 17. QUANTIFIED NON-FUNCTIONAL REQUIREMENTS

## 17.1 Performance & Concurrency Targets

- **Target Konkurensi Awal:** Mendukung minimal **100 siswa mengerjakan ujian secara bersamaan** dalam satu kelas/sesi paralel (auto-save setiap 15 detik ≈ 7 write/detik, plus heartbeat) tanpa kegagalan database connection pool.
- **Latensi API Baca Umum:** p95 < 500ms pada kondisi *warm instance* (< 1.500ms saat *cold start* Cloud Run + Neon auto-resume).
- **Render Awal Dashboard:** < 3 detik pada koneksi broadband/4G representatif.
- **Streaming & Progress:** Respons AI Chat dan progres background job (PDF export, OCR batch, bulk import) dikirim via **SSE** (dengan *polling fallback* per 3 detik).

## 17.2 Reliability & Transaction Integrity

- Seluruh operasi penting idempoten dengan `idempotency_key`.
- Pekerjaan asinkron di-retry otomatis (maks. 5 kali dengan *exponential backoff*) sebelum masuk status `dead_letter` dan memicu notifikasi ke guru.
- Tidak ada nilai terkonfirmasi yang boleh hilang atau tertimpa secara diam-diam.

## 17.3 Accessibility (WCAG 2.1 Level AA)

- Navigasi penuh via keyboard (`Tab`, `Enter`, `Esc`, fokus indikator jelas).
- Dukungan pembaca layar (`ARIA labels`, struktur heading semantik pada halaman soal).
- Rasio kontras warna teks minimal **4.5:1** sesuai tabel penyesuaian palet Brand (`Section 1.4`).
- Pesan error formulir spesifik per field dan ramah dipahami siswa.

## 17.4 Maintainability & Testability

- Modular monolith TypeScript strict-mode dengan kontrak API terbagi.
- Automated test coverage mencakup: unit test skoring & formula sanitization, integration test RBAC/anti-IDOR & kunci jawaban ujian, serta adversarial prompt-injection test untuk AI Class A & Class B.

---

# 18. END-TO-END USER FLOWS

## 18.1 Teacher Creates Branded RPM with AI
1. Guru membuka Dashboard → pilih Quick Action **Create RPM** atau buka **AI Copilot (`Class B`)**.
2. Guru memberi instruksi (contoh: *"Buatkan RPM Bahasa Inggris kelas 8 materi Descriptive Text, 2×40 menit, format standar, ambil referensi dari materi Semester 1"*).
3. AI mencari materi relevan via Hybrid RAG (`Class B Tier 0`, hanya membaca materi non-Trash) dan menyusun draf RPM dengan sitasi sumber.
4. Guru meninjau & menyunting bagian di RPM Builder; sistem menyimpan versi draf.
5. Guru memilih **Export PDF / DOCX**; QStash memicu container worker merender dokumen dengan Kop Resmi `Uus Sri Rahayuningsih, S.Pd.` dan mengirimkan notifikasi siap unduh.

## 18.2 Teacher Creates & Runs Interactive Assessment (with Auto-Save)
1. Guru membuat asesmen di `M03`, memilih kategori **Formal Exam (UTS)** (otomatis mengaktifkan preset *Strict* dengan degradasi mobile-aman) atau **Quiz Harian** (preset *Standard*).
2. Guru menambahkan 20 soal dari Question Bank / AI draft, menyetel jadwal (`Asia/Jakarta`), durasi, batas percobaan, dan mempublikasikan.
3. Begitu siswa pertama menekan *Start Attempt*, sistem mengunci *immutable snapshot* (`assessment_versions`), menghitung `effective_deadline`, dan menerbitkan URL media soal sementara.
4. Selama ujian, jawaban di-auto-save setiap 10–15 detik; heartbeat 30 detik memantau konektivitas.
5. Saat waktu habis atau siswa klik Submit, server memvalidasi transisi status sekali jalan, menjalankan skoring otomatis soal objektif, dan memasukkan soal esai ke antrean **AI Class A Rubric Draft**.

## 18.3 Student Registration & Parental Consent (UU PDP)
1. Guru mempublikasikan form registrasi kelas baru (mengaktifkan Cloudflare Turnstile & batas submisi).
2. Orang tua/siswa membuka tautan, mengisi identitas (termasuk NIS/Username tanpa wajib email siswa) dan mencentang persetujuan orang tua/wali (`Pasal 25 UU PDP`).
3. Sistem memvalidasi, mendeteksi duplikasi NIS/nama, dan menyimpan ke daftar tinjau.
4. Guru menyetujui pendaftar; sistem membuat `student_profiles`, `enrollments`, dan `consents`, lalu mengirim undangan aktivasi email atau mencetak kode aktivasi untuk siswa tanpa email.
5. Siswa mengaktifkan akun dan menetapkan sandi pribadinya.

## 18.4 Photo-to-Text Multi-Page Grading (`v1.1`)
1. Guru membuka Grading → pilih **Photo-to-Text**, lalu mengunggah batch foto lembar jawaban kertas (mis. 2 halaman per siswa).
2. Worker mengelompokkan foto via `sheet_group_id` + `page_order`, meluruskan rotasi/perspektif, dan (jika diaktifkan) menyamarkan kotak header nama siswa.
3. OCR mengekstrak teks; skor kepercayaan rendah ditandai kuning/merah.
4. AI Class A menilai berdasarkan rubrik terstruktur (tanpa akses tulis DB).
5. Guru meninjau, memperbaiki teks OCR jika perlu, lalu menekan **Confirm Grades** ke Gradebook dan mengekspor XLSX aman formula.

## 18.5 Voice-to-Text & Speaking Assessment (`v1.1`)
1. Siswa menjawab soal `Speaking / Oral Response` (`M03`) atau guru mengunggah rekaman audio kelas ke `M06`.
2. Worker mentranskripsi audio (STT) dan menautkannya ke rubrik penilaian berbicara.
3. Guru mendengar ulang audio sambil mengoreksi teks transkrip jika ada kekeliruan pengucapan/STT, lalu mengonfirmasi nilai akhir.

## 18.6 AI Performs CRUD with Confirmation Gate & Undo
1. Guru memerintahkan AI Copilot: *"Arsipkan 3 materi lama kelas 7 dan jadikan materi Ringkasan Tenses kelas 8 menjadi Public di portofolio."*
2. AI mengidentifikasi ID 4 file spesifik melalui tool `Tier 0`.
3. Untuk pengarsipan 3 materi (`Tier 1`, ≤ 5 record), AI menyimpan `ai_mutation_snapshots` lalu memindahkannya ke Smart Trash dan menampilkan tombol **1-Click Undo**.
4. Untuk perubahan visibilitas materi menjadi `Public` (`Tier 2`), sistem **menahan eksekusi** dan menampilkan kartu konfirmasi merah kepada guru (*"AI meminta izin mempublikasikan 'Ringkasan Tenses Kelas 8' ke halaman publik uussrir.my.id"*).
5. Perubahan hanya terjadi setelah guru menekan **Approve**.

## 18.7 Smart Trash Restore with Collision Handling
1. Guru membuka Smart Trash, memfilter berdasarkan tipe/tanggal/aktor (termasuk penghapusan oleh AI).
2. Guru memilih **Restore** pada folder/profil siswa yang sebelumnya dihapus.
3. Sistem memeriksa apakah ada nama folder atau NIS aktif yang sama; jika ada benturan, UI menampilkan pilihan *Rename otomatis* atau *Batal*.
4. Item dan relasi turunannya dipulihkan utuh dan dicatat ke `audit_logs`.

## 18.8 Live Classroom & Smartboard Session (`ADR-014`)
1. Guru membuka asesmen/kuis di `M03` dan menekan **Mulai Sesi Live Kelas** (memilih `Student-Paced Live` / `Proctor Monitor` di `v1.0`, atau `Instructor-Paced` di `v1.1`, serta preset privasi proyektor `aggregate_only` untuk ujian / `top5_only` untuk kuis).
2. Guru membuka tab **Smartboard Projector View** di layar proyektor kelas (menampilkan QR raksasa + 6-digit `room_pin`), sementara laptop guru tetap di **Private Control View**.
3. Siswa di kelas memindai QR atau membuka **`uussrir.my.id/join`** (otomatis redirect ke `app.uussrir.my.id/join`) dan memasukkan `room_pin`; nama mereka muncul di lobi kontrol guru.
4. Guru mengklik **Start Serentak** (dan dapat menekan **Pause/Freeze** kapan saja jika memberi instruksi lisan atau **+5 Menit** massal); proyektor Smartboard memperbarui timer raksasa & progres agregat tiap 2–3 detik tanpa membocorkan nilai individu siswa.
5. Setelah waktu selesai atau guru klik **End Session**, seluruh jawaban otomatis dikumpulkan dan hasil siap ditinjau di Grading (`M06`).

---

# 19. MASTER ACCEPTANCE CRITERIA CHECKLIST

## M01 — Dashboard (v1.0)
- [ ] Personal dashboard menampilkan data aktual (pending grading, ujian aktif, progres RPM, kuota sistem).
- [ ] Quick actions mengarahkan tepat ke workflow seluruh modul.
- [ ] Tidak ada record berstatus `deleted_at != NULL` yang tampil di widget.

## M02 — Teaching Materials (v1.0)
- [ ] Direct-to-R2 presigned upload/download via `files.uussrir.my.id` dengan validasi ukuran & *magic bytes*.
- [ ] Pratinjau PDF, Gambar, CSV/XLSX, Audio, Video, serta konversi pratinjau DOCX/PPTX berfungsi tanpa bocor ke layanan pihak ketiga.
- [ ] Proteksi ZIP/Office bomb & EXIF stripping berjalan pada worker pasca-unggah.
- [ ] Hybrid RAG (`tsvector` + `pgvector`) menghormati izin akses & status Trash.

## M03 — Forms & Assessment Engine (v1.0 & v1.1)
- [ ] Shared Builder mendukung drag-and-drop, conditional logic bebas siklus (DAG), & validasi server-side (`v1.0`).
- [ ] Form registrasi publik dilindungi Turnstile, batas submisi, deteksi duplikat, & alur persetujuan wali UU PDP (`v1.0`).
- [ ] Ekspor CSV/XLSX menetralkan formula injection (`=`, `+`, `-`, `@`) (`v1.0`).
- [ ] 10+1 tipe soal inti berfungsi di desktop & smartphone (`v1.0`); 14 tipe soal lanjutan + SEB (`v1.1`).
- [ ] *Immutable snapshot* (`assessment_versions`), auto-save 10–15 detik, `effective_deadline` + grace 30 detik, DTO tanpa kunci jawaban, & mode Strict aware mobile berjalan penuh (`v1.0`).
- [ ] Live Classroom (QR + 6-digit `room_pin`, kontrol `Start`/`Pause`/`+Waktu`, Dual-Screen Private Control vs Smartboard `projector` bebas PII pada `aggregate_only`) berjalan untuk ≥ 100 siswa (`v1.0`), ditambah *Instructor-Paced Sync* & grafik A/B/C/D (`v1.1`).

## M04 — Curriculum & RPM (v1.0)
- [ ] Mendukung Standardized RPM & Custom RPM beserta riwayat versi.
- [ ] AI menghasilkan draf RPM terstruktur beserta sitasi materi sumber.
- [ ] Ekspor PDF & DOCX mempertahankan tabel, tipografi (`Lora`/`Inter`), & kop dokumen resmi.

## M05 — Students & Classes (v1.0)
- [ ] Profil siswa mendukung login **NIS/Username + Password** dengan email opsional.
- [ ] `enrollments` menjaga riwayat kelas lintas tahun ajaran tanpa menimpa data lama.
- [ ] Student Dashboard & Announcements berfungsi dengan isolasi akses antarkelas/siswa (anti-IDOR).

## M06 — Grading & Evaluation (v1.0 & v1.1)
- [ ] Automated grading, AI Class A rubric-based draft grading, & manual override berfungsi (`v1.0`).
- [ ] Gradebook, bobot nilai, `grade_history` *append-only*, & ekspor XLSX ber-allowlist formula (`v1.0`).
- [ ] Photo-to-Text multi-halaman + deskew/crop + standalone offline `grade_items` (`v1.1`).
- [ ] Voice-to-Text STT + koreksi transkrip + jembatan dari soal Speaking (`v1.1`).

## M07 — AI Teaching Assistant (v1.0 & v1.1)
- [ ] Isolasi tegas AI Class A (Zero Write Tools) vs Class B (Tier 0–3 Policy).
- [ ] Konfirmasi eksplisit wajib untuk perubahan `Public`, bulk > 5, publish ujian, finalisasi nilai, & permanent delete.
- [ ] `ai_mutation_snapshots` menyediakan 1-Click Undo untuk `Update` oleh AI.
- [ ] BYOK terenkripsi AES-256-GCM & batas anggaran token/biaya aktif.
- [ ] Multi-step autonomous cross-module workflows (`v1.1`).

## M08 — Portfolio & Public Pages (v1.0)
- [ ] `uussrir.my.id` ter-render SSG ramah SEO/OpenGraph dengan identitas visual resmi & scroll-storytelling 3D (`uussrir.glb` 15 mesh, `prefers-reduced-motion`, fallback 2D).
- [ ] Halaman `/privacy` UU PDP tersedia dan lengkap.
- [ ] Perubahan `Public → Private` langsung meng-invalidasi cache dan memblokir akses publik.

## M09 — Smart Trash & Recovery (v1.0)
- [ ] Soft delete + 30 hari retensi (dapat dikonfigurasi) untuk seluruh 23 entitas terlindungi.
- [ ] Partial unique indexes (`WHERE deleted_at IS NULL`) & dialog konflik saat Restore.
- [ ] Permanent purge menjaga *immutable grade snapshots* tetap utuh.

## Security, UU PDP, Infrastructure & Cross-Platform
- [ ] Dual-Auth siap: Cookie Web (`v1.0`) & PKCE/Bearer OS Secure Storage untuk Capacitor/Tauri (`v2.0`).
- [ ] TOTP MFA + recovery codes aktif untuk Owner; audit log lengkap berjalan.
- [ ] Backup harian `pg_dump` terenkripsi ke Backblaze B2 terverifikasi (RPO ≤ 24h, RTO ≤ 4h).
- [ ] Outbox push via `JobQueueAdapter` (`qstash` / `bullmq`) berfungsi tanpa DB polling 24/7.
- [ ] Uji paritas lokal `docker compose up` lulus 100% tanpa akun cloud (`ADR-013`).
- [ ] Web/PWA (`v1.0`); Paket Android/iOS/Desktop + Offline Sync Terenkripsi (`v2.0`).

---

# 20. INCREMENTAL DEVELOPMENT ROADMAP (WITH EMBEDDED SECURITY GATES)

Berbeda dari praktik berisiko yang menunda audit keamanan ke fase akhir, **verifikasi keamanan, AI safety, dan pemulihan data ditanamkan di setiap fase**:

## Phase 0 — Foundation, Auth, Security & Backup Gate (v1.0)
- Setup monorepo TypeScript (`apps/api-worker`, `apps/web`, `apps/portfolio`, `packages/shared`, `packages/adapters`).
- Skema Drizzle ORM awal dengan `workspaces`, `consents`, `audit_logs`, `deletion_records`, partial unique indexes.
- Better Auth + TOTP MFA + recovery codes + `CaptchaAdapter` (Turnstile/Altcha) + Sentry + `EmailAdapter`.
- Integrasi Cloud Run Docker container + driver PG TCP (`pg`/`postgres.js`) + `CacheAdapter` (`ioredis`) + `JobQueueAdapter` (QStash/BullMQ) + S3/R2 (`files.uussrir.my.id`) + `EdgeCacheAdapter` + `docker compose.yml` lokal.
- Design System resmi (`#0D3B66`, `#D65A71`, `#5F8F72`, `#C79A3A`, `#F6E8D2`, `Lora`, `Inter`, logo variants).
- **Phase 0 Gate:** Uji login, MFA, *CSP sandbox* di domain aset, backup terenkripsi ke B2 + *test restore* pertama, verifikasi Neon auto-suspend (0 DB polling), dan **uji jalan penuh `docker compose up` lokal tanpa satu pun akun cloud** (`ADR-013`).

## Phase 1 — Core Workspace, Materials, Portfolio M08 & Trash M09 (v1.0)
- Dashboard (`M01`), Materials Management (`M02`) dengan presigned PUT/GET & worker pasca-unggah (magic bytes, anti-bomb, EXIF strip, konversi pratinjau DOCX/PPTX).
- Indeksasi Hybrid RAG (`tsvector` + `pgvector`), UI Smart Trash (`M09`), serta SSG Public Portfolio & `/privacy` (`M08`).
- **Phase 1 Gate:** Uji Stored XSS/SVG/Zip-bomb, uji kebocoran cache saat `Public → Private`, dan uji filter `deleted_at IS NULL` di pencarian & RAG.

## Phase 2 — Students, Classes, UU PDP Consent & Unified Forms (v1.0)
- Student & Class Management (`M05`) dengan `enrollments`, login **NIS/Username**, Student Dashboard, dan Announcements.
- Shared Forms Builder (`M03 Data Collection`), alur Registrasi + **Parental Consent (`Pasal 25 UU PDP`)**, dan ekspor CSV/XLSX anti-formula injection.
- Guest Link Engine (128-bit token, `noindex`, access code rate limiter).
- **Phase 2 Gate:** Uji IDOR antarsiswa/antarkelas, uji blokir aktivasi akun tanpa `consents`, uji Turnstile & payload formula `=CMD` pada ekspor.

## Phase 3 — Curriculum & Branded RPM Engine (v1.0)
- Repositori Kurikulum, Tujuan Pembelajaran, Standardized & Custom RPM Templates (`M04`), Version History.
- Ekspor PDF & DOCX berkop resmi melalui container worker.
- **Phase 3 Gate:** Uji SSRF pada generator PDF, verifikasi tata letak cetak, dan isolasi RBAC dokumen RPM.

## Phase 4 — Core Assessment Engine, Live Classroom v1.0, Hybrid Grading & Scoped AI Copilot (v1.0 MVP Launch)
- Assessment Engine (`M03`) dengan 10+1 tipe soal inti, `assessment_versions` snapshot, auto-save 10–15 detik, *effective deadline*, dan preset mode sadar mobile.
- **Live Classroom & Smartboard v1.0 (`ADR-014`):** `live_sessions` (QR + 6-digit `room_pin`), *Student-Paced Live* & *Proctor Monitor*, kontrol `Start`/`Pause`/`+Waktu`/`Lock`, Dual-Screen Private Control vs Smartboard 16:9 Projector (`aggregate_only` / `top5_only`) via throttled SSE.
- Gradebook (`M06`), Automated Grading, AI Class A Rubric Grading, `grade_history`, dan ekspor XLSX.
- AI Gateway independen (`M07`), BYOK AES-256-GCM, Class B Copilot (Tier 0–2 Confirmation Gate + `ai_mutation_snapshots` Undo), dan circuit breaker anggaran.
- **Phase 4 Gate (v1.0 Launch Readiness):** Load test **100 siswa ujian serentak + Live Smartboard SSE**, uji DTO tidak membocorkan `answer_key` maupun PII di `?view=projector`, uji brute-force PIN, *Red-Team Prompt Injection Test Suite* pada Class A & Class B, dan verifikasi aksesibilitas WCAG AA.

## Phase 5 — Multimodal Grading, Instructor-Paced Live & Advanced Assessments (v1.1)
- Photo-to-Text OCR multi-halaman + deskew/crop + offline `grade_items` (`M06`).
- Voice-to-Text STT + koneksi langsung dari soal Speaking (`M03 ↔ M06`).
- **Live Quiz Gamified Penuh (`M03`, `ADR-014`):** *Instructor-Paced Sync* per soal, grafik distribusi jawaban A/B/C/D real-time di Smartboard, podium/streak, dan *Question Accuracy Heatmap*.
- 14 tipe soal lanjutan (Drag & Drop, Hotspot, Interactive Worksheet, Listening/Reading split-pane, dll.) & verifikasi kriptografis Safe Exam Browser (SEB).
- Cross-module multi-step AI batch workflows dengan preview & pelaporan parsial.
- **Phase 5 Gate:** Uji akurasi & privasi PII crop OCR, uji *cleanup job* retensi 180 hari untuk foto/audio, dan uji SEB request hash.

## Phase 6 — Native Cross-Platform & Encrypted Offline Sync (v2.0)
- Paket Android & iOS (Capacitor) serta Windows, macOS, & Linux (Tauri 2).
- Dual-Auth PKCE/Bearer di OS Secure Storage, penyimpanan draf lokal terenkripsi + wipe-on-logout, sinkronisasi optimistis (`version`), dan Conflict Resolution UI.
- Aktivasi fitur multi-teacher/multi-workspace jika dibutuhkan.
- **Phase 6 Gate:** Uji keamanan penyimpanan token di Keychain/Keystore/Credential Manager, uji konflik edit offline vs AI/web, dan uji kepatuhan review App Store/Play Store.

---

# 21. RISKS & MITIGATIONS

| Risiko | Dampak | Mitigasi Teknis & Operasional |
| :--- | :--- | :--- |
| **Limit CPU/Storage Free Tier terlampaui saat ujian** | Layanan melambat atau mati | Container Cloud Run untuk compute berat; QStash push tanpa polling DB; alert kuota 70%/90%; jalur upgrade instan |
| **Indirect Prompt Injection dari input siswa** | Perubahan nilai atau kebocoran data | Pemisahan mutlak AI Class A (0 write tools) + Tier-2 Confirmation Gate + `ai_mutation_snapshots` Undo + sanitasi Markdown CSP |
| **Pelanggaran UU PDP pada data anak** | Risiko hukum & etika | Alur `consents` wali (Pasal 25), hapus webcam proctoring dari scope, pseudonymization PII sebelum LLM/OCR/STT, jadwal retensi 180 hari |
| **Kebocoran kunci jawaban atau manipulasi ujian** | Ketidakadilan akademik | Snapshot versi soal, DTO terpisah tanpa kunci, auto-save 15 detik, media presigned URL hanya saat ujian aktif, SEB di v1.1 |
| **False positive integritas pada HP siswa** | Siswa dirugikan oleh notifikasi OS | Strict mode hanya default untuk Ujian Formal; degradasi sadar mobile/iOS; guru pemegang keputusan akhir |
| **Formula Injection di Excel guru** | Eksekusi payload berbahaya saat buka XLSX/CSV | Escaping karakter awal `= + - @ \t \r` & allowlist ketat untuk formula kustom |
| **Kegagalan backup atau kehancuran nilai saat purge** | Kehilangan arsip akademik permanen | Backup harian terenkripsi ke Backblaze B2 + uji restore kuartalan + *immutable grade snapshots* (`ON DELETE SET NULL`) |

---

# 22. QUANTIFIED SUCCESS METRICS

| Dimensi | Metrik Operasional | Target Terukur |
| :--- | :--- | :--- |
| **Efisiensi Guru** | Waktu penyusunan 1 dokumen RPM lengkap | Berkurang **≥ 50%** dibanding penyusunan manual |
| **Efisiensi Penilaian** | Waktu pemeriksaan tugas/ulangan kelas (35 siswa) | Berkurang **≥ 60%** (v1.0 auto/rubrik) dan **≥ 70%** (v1.1 dengan OCR/STT) |
| **Akurasi AI & OCR** | Kesepakatan skor draf AI vs nilai final guru | **≥ 85%** dalam selisih ≤ 10% skala rubrik |
| **Akurasi OCR (v1.1)** | Karakter terbaca benar pada tulisan tangan terbaca jelas | **≥ 90%** sebelum koreksi manual |
| **Keamanan AI** | Insiden mutasi destruktif/publikasi tanpa izin akibat prompt injection | **0 insiden** (100% tertahan di Class A / Tier 2 Gate) |
| **Keandalan Sistem** | Ketersediaan API saat jam sekolah (07:00–17:00 WIB) | **≥ 99.5%** |
| **Pemulihan Bencana** | Recovery Point Objective (RPO) & Recovery Time Objective (RTO) | **RPO ≤ 24 jam**, **RTO ≤ 4 jam** |

---

# 23. FUTURE EXPANSION & OUT-OF-SCOPE

## 23.1 Future Expansion (Kompatibel dengan Arsitektur)
- Dukungan penuh multi-guru & multi-sekolah (memanfaatkan tabel `workspaces` yang sudah ada sejak Phase 0).
- Portal Orang Tua (*Parent Access*) untuk memantau perkembangan & mengelola persetujuan UU PDP.
- Analitik pembelajaran adaptif dan *self-hosted Docker Compose bundle* untuk instansi sekolah.

## 23.2 Explicitly Out of Scope (v1.0–v2.0)
- **Webcam / Biometric Proctoring:** Dikeluarkan secara sadar karena beban privasi data biometrik anak (UU PDP Pasal 4 ayat 2) dan pemborosan kapasitas penyimpanan/egress video.
- **Live Video Conferencing (pengganti Zoom/Meet):** Platform fokus pada operasional pengajaran, materi, kurikulum, asesmen, dan penilaian.

---

# 24. FINAL ARCHITECTURAL DECISIONS (DISINKRONKAN DENGAN ADR)

| Keputusan | Pilihan Final | Referensi ADR |
| :--- | :--- | :--- |
| **Nama & Domain** | Uus Teaching Workspace (`uussrir.my.id`, `app.uussrir.my.id`, `files.uussrir.my.id`) | `ADR-001`, `ADR-003` |
| **Portfolio Publik & 3D** | Cloudflare Pages SSG + `/privacy` + Scroll-Storytelling 3D `uussrir.glb` (eksklusif publik) | `ADR-001`, `ADR-015` |
| **API & Compute Worker** | Containerized Modular Monolith (Node.js 22 + Hono + Drizzle + Better Auth) di Cloud Run Free Tier | `ADR-001` |
| **Database & RAG** | Neon PostgreSQL + `pgvector` + `tsvector` FTS | `ADR-007`, `ADR-009` |
| **Cache & Event Queue** | `CacheAdapter` (`ioredis`) + `JobQueueAdapter` (QStash Cloud / BullMQ VPS, Zero DB Polling) | `ADR-002`, `ADR-013` |
| **Storage & Asset Isolation** | `S3StorageAdapter` (R2/MinIO/S3) + Presigned PUT/GET + Domain Sandbox terpisah | `ADR-003`, `ADR-013` |
| **Email & Observability** | `EmailAdapter` (Resend/Brevo/SMTP) + Sentry + Quota Alerts (70%/90%) | `ADR-010`, `ADR-013` |
| **Portabilitas Infrastruktur** | 12-Factor Env Vars + `CaptchaAdapter` + `EdgeCacheAdapter` + Paritas Lokal `docker compose` | `ADR-013` |
| **Authentication** | Dual-Auth (Cookie Web + PKCE/Bearer OS Secure Storage v2.0), Owner MFA, Login NIS/Username | `ADR-004` |
| **Forms vs Assessment** | Shared UI Builder Core + Tabel Domain Terpisah + Snapshots + Auto-save 15s | `ADR-005`, `ADR-008` |
| **Live Classroom & Smartboard** | Orkestrasi `live_sessions` + Dual-Screen DTO Privacy + Throttled SSE via `CacheAdapter` | `ADR-014` |
| **AI Safety** | Isolasi Class A (0 Write Tools) vs Class B (Tier 0–3 + Undo Snapshots + BYOK AES-256-GCM) | `ADR-006` |
| **Trash & Data Model** | Multi-workspace Day-1, Normalized `enrollments`, Partial Unique Index, Grade Snapshots | `ADR-009` |
| **Backup & DR** | Daily encrypted `pg_dump` ke Backblaze B2 (RPO ≤ 24h, RTO ≤ 4h) + uji restore kuartalan | `ADR-011` |
| **Delivery Roadmap** | v1.0 Web/PWA MVP → v1.1 Multimodal OCR/STT & SEB → v2.0 Native Capacitor/Tauri 2 | `ADR-012` |

---

# 25. TIERED DEFINITION OF DONE

## 25.1 Definition of Done — v1.0 (Operational Web/PWA MVP)
1. Portofolio resmi `uussrir.my.id` (SSG) dan halaman `/privacy` aktif dengan identitas visual resmi `Uus Sri Rahayuningsih, S.Pd.`.
2. Guru dapat mengunggah, mengorganisasi, mencari (Hybrid RAG), mempratinjau aman via `files.uussrir.my.id`, dan mengelola materi pembelajaran.
3. Guru dapat membuat formulir pendaftaran siswa (Turnstile + UU PDP Parental Consent) dan mengekspor data bebas formula injection.
4. Siswa dapat login menggunakan NIS/Username maupun mengakses materi/asesmen via Guest Link aman; riwayat kelas tersimpan via `enrollments`.
5. Guru dapat menyusun RPM standar/kustom dengan AI dan mengekspor PDF/DOCX berkop resmi.
6. Guru dapat menjalankan asesmen dan **Live Classroom + Smartboard Projector View** (QR/PIN, Start/Pause/+Waktu, *aggregate_only* bebas PII) dengan 10+1 tipe soal inti, *immutable snapshot*, auto-save 15 detik, dan teruji untuk 100 siswa bersamaan.
7. Guru dapat menilai secara otomatis, AI Class A berbasis rubrik, dan manual, serta mengekspor Gradebook ke XLSX.
8. AI Class B Copilot beroperasi penuh dengan Tier 2 Confirmation Gate, 1-Click Undo (`ai_mutation_snapshots`), dan BYOK terenkripsi.
9. Smart Trash melindungi seluruh entitas terkait tanpa merusak riwayat nilai saat purge, dan backup terenkripsi ke Backblaze B2 telah lulus uji restore.

## 25.2 Definition of Done — v1.1 (Multimodal & Advanced Assessment)
1. Photo-to-Text (multi-halaman + deskew + crop privasi) dan Voice-to-Text (terhubung ke soal Speaking) aktif beserta auto-purge retensi 180 hari.
2. Seluruh 14 tipe soal lanjutan, *Instructor-Paced Live Quiz* dengan grafik distribusi Smartboard, dan verifikasi Safe Exam Browser (SEB) berjalan stabil.
3. AI mendukung multi-step cross-module batch workflows dengan laporan status per item.

## 25.3 Definition of Done — v2.0 (Cross-Platform Native & Offline Sync)
1. Aplikasi Android, iOS (Capacitor), dan Windows/macOS/Linux (Tauri 2) terpaketkan dengan otentikasi Bearer/PKCE di OS Secure Storage.
2. Penyimpanan lokal terenkripsi, wipe-on-logout, dan sinkronisasi resolusi konflik berbasis `version` berjalan mulus.

---

**Product:** Uus Teaching Workspace
**Domain:** `uussrir.my.id`
**Version:** 3.1 (Finalized Engineering-Ready Specification)
