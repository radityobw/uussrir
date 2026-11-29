# Kamus Istilah Bahasa Awam (Layman Glossary)

Panduan padanan kata baku untuk menerjemahkan istilah teknis pengembang ke bahasa Indonesia sehari-hari bagi **Ibu Uus Sri Rahayuningsih, S.Pd.** di `apps/web` dan `apps/portfolio`.

## 1. Navigasi & Identitas Ruang Kerja

| Istilah Teknis / Lama | Istilah Bahasa Awam yang Wajib Dipakai |
| :--- | :--- |
| `Uus Workspace / Phase 5 Ready` | `Meja Kerja Ibu Uus` / `SMPN 4 Kota Serang` |
| `Workspace Guru (WIB)` | Judul halaman dinamis (`Beranda`, `Bahan Ajar`, dll.) |
| `Dashboard Guru (M01)` | `Beranda` |
| `Command Palette (Ctrl+K)` | `Cari Menu Cepat` |
| `AI Copilot (M07)` / `AI Copilot Class B` | `Asisten AI` (tombol header) / `Asisten Mengajar` (panel kanan) |
| `Materi Belajar (M02)` / `Materials Vault` | `Bahan Ajar` / `Bahan Ajar & Modul` |
| `Kurikulum & Branded RPM Engine (M04)` | `Rencana Pembelajaran (RPM) & Kurikulum` |
| `Asesmen & Live Classroom Smartboard (M03)` | `Kuis & Ujian Kelas Live` |
| `Siswa, Kelas, & Consent UU PDP (M05)` | `Siswa, Kelas & Izin Orang Tua` |
| `Forms Builder & Pendaftaran UU PDP (M03)` | `Formulir Pendaftaran & Survei` |
| `Penilaian & Gradebook (M06)` | `Daftar Nilai & Rekap` |
| `Smart Trash & Retensi 30 Hari (M09)` | `Tempat Sampah` |
| `Uus Teaching Workspace` (halaman login) | `Ruang Belajar Ibu Uus` |

## 2. Istilah Fitur, Keamanan, & AI

| Istilah Teknis / Jargon | Padanan Bahasa Awam |
| :--- | :--- |
| `Hybrid RAG` / `Cari RRF` / `RRF Score` | `Pencarian` / `Cari` / `Halaman X` |
| `Presigned S3` / `Sandboxed Assets` | `Penyimpanan File Aman` |
| `Edge Cache langsung di-purge` | `Langsung disembunyikan dari halaman umum` |
| `Stored XSS (ADR-003)` pada SVG | `Format gambar SVG tidak didukung demi keamanan. Gunakan PNG, JPG, atau PDF.` |
| `Root Vault` | `Folder Utama` |
| `Conditional DAG` / `Auto-Provision` | `Formulir siap dibagikan` / `Otomatis masuk daftar siswa` |
| `Anti-Formula CSV` / `Formula Injection` | `Unduh CSV` / `File CSV aman dibuka di Excel` |
| `Private Teacher Control View` | `Layar Kendali Guru` / `Layar Khusus Ibu Uus (Tidak Tampil di Proyektor)` |
| `Smartboard Projector (Aggregate Only - Zero PII)` | `Layar Proyektor Kelas` / `Layar Proyektor Aman (Nama & Nilai Siswa Disembunyikan)` |
| `Sinyal Integritas` (`N event`) | `Catatan Fokus` (`Fokus` atau `Nx pindah layar`) |
| `SEB SHA-256 Header` / `ConfigKeyHash 64-hex` | `Wajibkan aplikasi ujian khusus (Safe Exam Browser)` / `Kode konfigurasi ujian (opsional)` |
| `Repositori CP/TP` & `Snapshot versi` | `Bank CP & Tujuan Belajar` & `Salinan Sebelumnya` |
| `Gradebook append-only grade_history` | `Riwayat Perubahan Nilai` |
| `AI Class A (Zero Write Tools + PII Pseudonymization)` | `Bantu Koreksi Jawaban Esai` (`Nama siswa disamarkan otomatis`) |
| `Prompt Injection (needs_review)` | `Perlu diperiksa langsung oleh Ibu` |
| `OCR Foto & STT Speaking (v1.1)` | `Koreksi Foto Lembar Kertas & Rekaman Suara` |
| `Tier 0 Read + RAG` | `Info Bahan Ajar` |
| `Tier 1 Reversible Write` / `1-Click Undo` | `Selesai (Bisa Dibatalkan)` / `Batalkan Perubahan` |
| `ai_mutation_snapshots` / `before_state` | `Data kembali seperti semula` |
| `Tier 2 Awaiting Approval` / `Tool: ...` | `Menunggu Izin Ibu` / `Perlu Persetujuan Ibu` |
| `Tier 3 Hard-Block` / `BYOK & SQL mentah` | `Dilindungi Keamanan` (`Kata sandi dan kunci rahasia akun dilindungi sistem`) |
| `Mode Preview Lokal` / `API Terhubung` | `Mode Contoh` / `Tersambung` |
| `Consent Wali` / `Token Aktivasi 72j` | `Izin Orang Tua` / `Buat Tautan Akun` (`Berlaku 3 Hari`) |
| `Multimodal Attachment (Image/Video/Audio/Doc)` | `Foto`, `Video`, `Suara`, `File`, & `Rekam` (`Lampiran Diterima`) |
| `MediaRecorder Unsupported / Permission Denied` | `Izin mikrofon belum dibuka. Ibu tetap bisa melampirkan file audio lewat tombol Suara.` |

## 3. Pemetaan Status Enum Mentah ke Bahasa Indonesia

- **Visibilitas Bahan Ajar (`visibility`)**:
  - `private` -> `Hanya Ibu Uus`
  - `class` -> `Khusus Kelas`
  - `link` -> `Lewat Tautan`
  - `public` -> `Halaman Umum`
- **Status Indeks Materi (`ragStatus`)**:
  - `indexed` -> `Siap dicari`
  - lainnya -> `Tersimpan`
- **Status Akun Siswa (`accountStatus`)**:
  - `pending_consent` -> `Menunggu Izin Wali`
  - `ready_for_activation` -> `Siap Diaktifkan`
  - `active` -> `Aktif`
  - `suspended` -> `Dinonaktifkan`
- **Status Nilai (`grade.status`)**:
  - `auto_draft` -> `Draf Otomatis`
  - `needs_review` -> `Perlu Diperiksa`
  - `confirmed` -> `Sudah Diperiksa`
  - `published` -> `Tampil di Siswa`
- **Mode & Status Kuis Live (`mode`, `session.status`, `participant.status`)**:
  - `practice` -> `Latihan`, `standard` -> `Kuis Harian` (atau `Kuis`), `strict` -> `Ujian Resmi`
  - `lobby` -> `Menunggu Siswa`, `active` -> `Sedang Berjalan`, `paused` -> `Dijeda`, `ended` -> `Selesai`
  - `in_progress` -> `Sedang Mengerjakan`, `submitted` -> `Sudah Mengumpulkan`
- **Formulir (`purpose`, `status`, `approvalStatus`)**:
  - `registration` -> `Pendaftaran`, `survey` -> `Survei`, `feedback` -> `Masukan`
  - `published` -> `Aktif`, `draft` -> `Draf`
  - `pending` -> `Menunggu Diperiksa`, `approved` -> `Disetujui`, `rejected` -> `Ditolak`
- **Tempat Sampah (`entityType`, `deletionOrigin`)**:
  - `material` -> `Bahan Ajar`, `folder` -> `Folder`, `rpm` -> `Rencana Ajar`, `form` -> `Formulir`, `student` -> `Data Siswa`
  - `AI` -> `Asisten AI`, `MANUAL` -> `Ibu Uus`
