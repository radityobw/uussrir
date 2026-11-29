# UI/UX Design Specification & Information Architecture — Uus Teaching Workspace

**Versi Dokumen:** 1.0 (Pendamping PRD v3.1)
**Tanggal:** 28 November 2026
**Product Owner:** Uus Sri Rahayuningsih, S.Pd. (*English Educator*)
**Sumber Identitas Visual:** [uussrir.png](file:///d:/Downloads/uussrir/uussrir.png)
**Dokumen Terkait:**
- [PRD-uussrir.md](file:///d:/Downloads/uussrir/PRD-uussrir.md)
- [ADR-uussrir.md](file:///d:/Downloads/uussrir/ADR-uussrir.md)
- [DB-API-SPEC-uussrir.md](file:///d:/Downloads/uussrir/DB-API-SPEC-uussrir.md)
- [THREAT-MODEL-uussrir.md](file:///d:/Downloads/uussrir/THREAT-MODEL-uussrir.md)
- [DX-SETUP-uussrir.md](file:///d:/Downloads/uussrir/DX-SETUP-uussrir.md)

---

## 1. Filosofi Desain & Identitas Visual Resmi

Desain antarmuka memadukan **kehangatan akademik klasik** pada halaman portofolio dan dokumen cetak dengan **ketenangan, kejelasan, dan kecepatan operasional** pada workspace mengajar serta layar ujian siswa.

- **Identitas Pemilik:** `Uus Sri Rahayuningsih, S.Pd.` — *English Educator* — *"25+ Years of Inspiring Learning"*.
- **Target Aksesibilitas:** **WCAG 2.1 Level AA** (rasio kontras teks normal ≥ 4.5:1, teks besar/ikon UI ≥ 3:1, target sentuh minimum `44×44 px` di perangkat mobile, navigasi keyboard penuh).

---

## 2. Design System & Token Tailwind CSS v4

### 2.1 Palet Warna Resmi, Netral, & Semantik (Terverifikasi WCAG AA)

```css
/* packages/ui/src/tokens.css */
:root {
  /* === Brand Colors (dari uussrir.png) === */
  --brand-navy: #0D3B66;       /* Primer: Header, tombol utama, navigasi aktif */
  --brand-navy-hover: #092B4C;
  --brand-rose: #D65A71;       /* Aksen ramah: badge dekoratif, highlight */
  --brand-rose-text: #A6344B;  /* Teks kecil di atas putih/cream (>= 5.4:1) */
  --brand-sage: #5F8F72;       /* Aksen pertumbuhan: progress bar, status positif */
  --brand-sage-text: #3B664C;  /* Teks kecil di atas putih/cream (>= 5.6:1) */
  --brand-gold: #C79A3A;       /* Aksen prestasi: border, ikon, lencana (bukan teks kecil!) */
  --brand-gold-text: #7A5A12;  /* Teks aksen emas di atas terang (>= 5.2:1) */
  --brand-cream: #F6E8D2;      /* Latar hangat portofolio, kop RPM, kartu sorotan */

  /* === Neutral Surfaces & Inks === */
  --bg-canvas: #FAF8F5;        /* Latar workspace utama (hangat, tidak silau) */
  --bg-surface: #FFFFFF;       /* Kartu, modal, panel editor */
  --bg-subtle: #F2EDE4;        /* Latar input hover, header tabel, chip */
  --border-subtle: #E2D9C8;
  --border-strong: #C4B7A0;
  --ink-primary: #1A2433;      /* Teks utama (>= 14:1 di putih) */
  --ink-secondary: #4B586B;    /* Teks label/subjudul (>= 6.8:1 di putih) */
  --ink-muted: #6E7A8A;        /* Placeholder/metadata (>= 4.5:1 di putih) */

  /* === Semantic Feedback === */
  --status-success-bg: #EAF4EE;
  --status-success-text: #2B593F;
  --status-warn-bg: #FEF6E2;
  --status-warn-text: #7D5308;
  --status-danger-bg: #FDECEE;
  --status-danger-text: #A61D2F;
  --status-info-bg: #EBF3FA;
  --status-info-text: #0D3B66;
}
```

### 2.2 Tipografi, Spacing, Radius, & Elevasi

| Kategori | Token | Nilai & Pemakaian |
| :--- | :--- | :--- |
| **Font Display / Heading** | `--font-display` | `'Lora', Georgia, serif` — Judul Portofolio (`uussrir.my.id`), Kop Dokumen RPM, sapaan Dashboard |
| **Font UI / Body** | `--font-sans` | `'Inter', system-ui, -apple-system, sans-serif` — Navigasi, formulir, tabel Gradebook, soal ujian, chat AI |
| **Font Monospace** | `--font-mono` | `'JetBrains Mono', monospace` — Access Code, NIS/NISN, Token, ID audit, countdown timer (`tabular-nums`) |
| **Skala Ukuran Teks** | `display` / `h1` / `h2` / `body` / `caption` | `36px` / `24px` / `18px` / `15px` (min `16px` pada mobile Exam Runner) / `13px` |
| **Grid Spacing** | Basis `4px` | `4, 8, 12, 16, 20, 24, 32, 48` px (padding kartu `20px` desktop / `16px` mobile) |
| **Border Radius** | `--radius-sm/md/lg` | `6px` (input/badge), `10px` (tombol/kartu), `16px` (modal/drawer), `9999px` (pill status) |
| **Elevasi** | `--shadow-card/popover/modal` | Tipis dan tenang (`0 1px 3px rgba(13,59,102,0.08)` untuk kartu; border lebih diutamakan daripada bayangan tebal) |

### 2.3 Aturan Pemakaian Varian Logo (`uussrir.png`)

1. **Emblem Utama Berbingkai:** Hanya pada Hero Portofolio `uussrir.my.id` dan halaman login/tentang.
2. **Logo Horizontal:** Topbar Dashboard Guru, Header Portal Siswa, dan **Kop Dokumen Resmi RPM (PDF/DOCX)**.
3. **Ikon Berbingkai (Grid 8×8, Rasio 1:1):** Favicon browser, ikon PWA (`192×192`, `512×512`), dan avatar AI Workspace Copilot.
4. **Monokrom Gelap / Terang:** Watermark dokumen cetak hitam-putih atau latar gelap `#0D3B66`.

### 2.4 Matriks State Komponen UI Wajib

Setiap komponen interaktif (tombol, tabel, kartu, form input, daftar) wajib mendefinisikan seluruh 6 state berikut sebelum dianggap selesai:
- **Default & Hover:** Kontras border/fill meningkat halus (`150ms ease`).
- **Focus-Visible (Keyboard):** Ring fokus 2px `#0D3B66` + offset 2px (tidak pernah `outline: none` tanpa pengganti).
- **Disabled:** Opacity 55%, kursor `not-allowed`, atribut `aria-disabled="true"`.
- **Loading / Skeleton:** Skeleton beranimasi halus yang menjaga tinggi layout (*zero layout shift* / CLS < 0.05) untuk halaman data; spinner + label status untuk tombol mutasi.
- **Empty State:** Ilustrasi ikon ringan + kalimat penjelas + 1 tombol CTA primer (*mis. "Belum ada materi di folder ini — Unggah Materi Pertama"*).
- **Error / Retry State:** Pesan spesifik manusiawi (bukan kode mentah) + tombol **Coba Lagi** atau simpan draf lokal.

---

## 3. Information Architecture & Route Map (4 Zona)

### 3.1 Peta Rute Lengkap

| Zona & Origin | Rute | Modul | Akses |
| :--- | :--- | :---: | :--- |
| **Zona 1: Portfolio Publik (`uussrir.my.id`, SSG)** | `/` | M08 | Publik |
| | `/about`, `/materials`, `/articles`, `/contact`, `/privacy` | M08 | Publik (`/privacy` = UU PDP Notice) |
| *(Short Entry Redirects di Root Domain)* | `/join`, `/login`, `/s/:token` (`302 → app.uussrir.my.id/...`) | Auth/M03 | Pintu masuk pendek bebas typo untuk siswa & Smartboard |
| **Zona 2: Teacher Workspace (`app.uussrir.my.id/teacher/*`)** | `/login` (Unified Login), `/teacher/login`, `/teacher/onboarding` | Auth | Owner (TOTP MFA) |
| | `/teacher/dashboard` | M01 | Owner |
| | `/teacher/materials`, `/teacher/materials/folder/:id` | M02 | Owner |
| | `/teacher/forms`, `/teacher/forms/:id/edit`, `/teacher/forms/:id/submissions` | M03 | Owner |
| | `/teacher/assessments`, `/teacher/assessments/:id/edit`, `/teacher/assessments/:id/monitor` | M03 | Owner |
| | `/teacher/live/:sessionId/control`, `/teacher/live/:sessionId/projector` | M03 | Owner (Kontrol Privat vs Smartboard 16:9) |
| | `/teacher/curriculum`, `/teacher/rpm`, `/teacher/rpm/:id/edit` | M04 | Owner |
| | `/teacher/students`, `/teacher/classes`, `/teacher/classes/:id`, `/teacher/announcements` | M05 | Owner |
| | `/teacher/grading`, `/teacher/grading/queue`, `/teacher/grading/ocr` (`v1.1`), `/teacher/gradebook` | M06 | Owner |
| | `/teacher/portfolio` | M08 | Owner (Kelola konten publik) |
| | `/teacher/trash` | M09 | Owner |
| | `/teacher/settings` (Profil, MFA, AI/BYOK, Budget, Consent UU PDP, Backups) | Sys | Owner |
| **Zona 3: Student Portal (`app.uussrir.my.id/student/*`)** | `/student/login`, `/student/activate/:token` | Auth | Siswa (NIS/Username + Sandi) |
| | `/student/dashboard`, `/student/classes/:id`, `/student/materials`, `/join` | M05/M03 | Siswa terdaftar / PIN Ruang Live |
| | `/student/assessments/:id/intro`, `/student/assessments/:id/run`, `/student/assessments/:id/result` | M03 | Siswa terdaftar |
| | `/student/grades`, `/student/profile` | M05/M06 | Siswa terdaftar |
| **Zona 4: Guest Runner (`app.uussrir.my.id/s/*`, `noindex`)** | `/s/:token` (Material/Form/Exam Gate + Access Code/Roster Token) | M02/M03 | Tamu terotorisasi token (tautan pendek `uussrir.my.id/s/:token`) |
| | `/s/:token/run` (Guest Exam Runner) | M03 | Tamu terotorisasi token |

### 3.2 Pola Navigasi Responsif

- **Desktop (≥ 1024px) — Guru:** Sidebar kiri dapat diciutkan (`240px` ↔ `64px`) berisi 9 item modul inti + Command Palette **`Ctrl/Cmd + K`** (lompat cepat ke kelas, siswa, materi, atau aksi) + Dock/Drawer **AI Copilot** di sisi kanan yang dapat dibuka di modul mana pun tanpa meninggalkan halaman.
- **Mobile (< 768px) — Guru:** Bottom Navigation (4 tab utama: `Home`, `Materi`, `Nilai`, `AI` + menu `Lainnya` untuk modul lain).
- **Mobile & Desktop — Siswa:** Navigasi atas minimalis (`Beranda`, `Kelas & Materi`, `Ujian`, `Nilai`). Saat masuk layar `Exam Runner` (`/run`), **seluruh navigasi portal disembunyikan** untuk fokus penuh bebas distraksi.

---

## 4. Blueprint Wireframe & Aturan Interaksi (8 Layar Kritis)

### Layar 1: Teacher Dashboard (`M01`)
```text
+-----------------------------------------------------------------------+
| [Logo Horizontal]   Uus Teaching Workspace    [Ctrl+K Cari] [AI] [Uus]|
+------------+----------------------------------------------------------+
| Dashboard  | Selamat mengajar, Ibu Uus (WIB - 28 Nov 2026)            |
| Materi     | [ + Upload ] [ + Form/Ujian ] [ + RPM ] [ + Nilai ]      |
| Form/Ujian |----------------------------------------------------------|
| Kurikulum  | [Antrean Koreksi: 14] [Ujian Aktif: 1] [Trash: 3 item]   |
| Siswa/Kls  |----------------------------------------------------------|
| Penilaian  | AKTIVITAS TERBARU             | JADWAL & KUOTA SISTEM    |
| Portofolio | - 8A mengumpulkan Quiz Tenses | - UTS Kelas 8B: 09:00 WIB|
| Trash      | - AI RPM Deskriptif (Draf)    | - Neon Storage: 18%      |
| Pengaturan | - Pendaftar baru menunggu (4) | - Backup B2: Sukses 02:00|
+------------+----------------------------------------------------------+
```

### Layar 2: Material Vault & Safe Preview (`M02`)
- **Layout:** Tree folder di panel kiri + Toolbar pencarian gabungan (*Keyword + Makna Semantik*) + Grid/List file dengan badge visibilitas (`Private`, `Kelas 8A`, `Link`, `Public`).
- **Safe Preview Modal:** Memuat pratinjau PDF (PDF.js) / Gambar / Audio / Video dari domain sandbox `files.uussrir.my.id` (presigned TTL 10 menit). Mengubah toggle `Public → Private` langsung menampilkan konfirmasi ringan dan memicu purge instan via `EdgeCacheAdapter`.

### Layar 3: Unified Form & Assessment Builder (`M03`)
- **Layout 3 Kolom (Desktop):**
  - *Kiri:* Palet blok soal/field (dibagi jelas: *10+1 Tipe Inti v1.0* dan *Lanjutan v1.1* dengan lencana status).
  - *Tengah:* Kanvas drag-and-drop per section, dilengkapi indikator visual cabang logika (menampilkan error merah real-time jika ada aturan *Conditional Logic* yang membentuk siklus/DAG).
  - *Kanan:* Panel Properti: untuk Assessment, guru memilih kategori terlebih dahulu (`Latihan` | `Kuis Harian` | `Ujian Formal`) sehingga preset mode (**Practice / Standard / Strict**) otomatis terpasang secara tepat (*tidak memaksa Strict pada kuis harian*).

### Layar 4: Mobile-First Exam Runner (`360px` & Desktop — `M03`)
```text
+----------------------------------+
| UTS Bahasa Inggris Kelas 8       |
| [Sisa: 42:18]  [Tersimpan 3d]    |  <-- Sticky Topbar (tabular-nums)
+----------------------------------+
| Soal 4 dari 20   [Daftar Soal v] |
|----------------------------------|
| Read the text below carefully... |
| (Teks wacana mudah digulir,      |
|  ukuran font >= 16px)            |
|                                  |
| ( ) A. Descriptive paragraph     |  <-- Target sentuh >= 48px
| (*) B. Narrative sequence        |
| ( ) C. Procedure steps           |
| ( ) D. Recount event             |
+----------------------------------+
| [< Sebelumnya]   [Selanjutnya >] |  <-- Sticky Bottom Action Bar
+----------------------------------+
```
- **Indikator Auto-Save & Gangguan Jaringan:**
  - Normal: Pill hijau sage `"Tersimpan 3 dtk lalu"`.
  - Jaringan terputus sementara: Pill kuning tenang `"Koneksi terputus — menyimpan di perangkat & mencoba kirim ulang..."` (mengantrekan di memori/IndexedDB lokal hingga sinkron).
  - 5 menit terakhir: Timer berubah warna `--status-warn-text` tanpa bunyi/pop-up memblokir.
  - Melewati `effective_deadline` (masuk **30 detik grace buffer**): Banner atas `"Waktu habis — mengirim jawaban terakhir Anda ke server..."` lalu auto-submit otomatis.
- **Pesan Mode Sadar Mobile:** Pada iOS/HP, tidak memunculkan blokir error fullscreen; banner awal ujian hanya mengingatkan dengan tenang agar siswa tidak menutup tab.

### Layar 5: Split-Screen Hybrid Grading & Rubric Workstation (`M06`)
```text
+-----------------------------------------------------------------------+
| Grading: Esai Descriptive Text (8A) | [12/35 Selesai] | [XLSX Export] |
+-----------------------------------+-----------------------------------+
| JAWABAN SISWA (#12 - CANDIDATE)   | RUBRIK & PENILAIAN (AI Class A)   |
|-----------------------------------|-----------------------------------|
| (v1.0: Teks Esai / File)          | [AI Draft - Confidence: 0.88]     |
| (v1.1: Foto Lembar OCR + Zoom/    | Kriteria 1: Grammar (Bobot 40%)   |
|  Rotasi | Audio Player+Transkrip) | [1][2][*3*][4]  Skor: 15/20       |
|                                   | Bukti AI: "Penggunaan simple      |
| "My cat is very cute. He have     | present konsisten kecuali 'have'" |
|  white fur and blue eyes..."      |                                   |
|                                   | Kriteria 2: Vocabulary (Bobot 30%)|
| [E] Edit Teks OCR/Transkrip       | [1][2][3][*4*]  Skor: 15/15       |
|-----------------------------------|-----------------------------------|
| Catatan Guru: [_________________] | Total: 82/100  [Enter: Konfirmasi]|
+-----------------------------------+-----------------------------------+
```
- **Keyboard Shortcuts Wajib (Agar 35 siswa selesai dalam hitungan menit):**
  - `J` / `K` : Siswa berikutnya / sebelumnya.
  - `1`–`4` : Pilih level skor kriteria rubrik aktif.
  - `E` : Fokus edit teks OCR atau transkrip STT (v1.1).
  - `Enter` (atau `Ctrl+Enter`) : **Confirm Grade** (menyimpan ke `grades` + `grade_history`) dan otomatis maju ke siswa berikutnya yang berstatus `pending_review`.

### Layar 6: AI Copilot Drawer (`M07`)
- **Streaming SSE:** Jawaban dan langkah tool AI muncul progresif (*"Mencari materi Kelas 8... Ditemukan 3 sumber..."*), lengkap dengan **chip sitasi** yang bisa diklik untuk membuka pratinjau file asal.
- **Tier-1 Action Toast:** Setiap mutasi `Update` / `Soft Delete` ≤ 5 item langsung memunculkan toast mengambang selama 15 detik: `"AI memperbarui 2 materi — [Urungkan / Undo]"` (memanggil `ai_mutation_snapshots`).
- **Tier-2 Mandatory Confirmation Gate Card (Merah/Kuning Tegas):**
```text
+-----------------------------------------------------------+
| [!] KONFIRMASI DIPERLUKAN (Aksi Dampak Tinggi - Tier 2)   |
| AI meminta izin untuk: Mengubah visibilitas ke PUBLIC     |
| Target: "Ringkasan_Tenses_Kelas8.pdf" (ID: mat_9182)      |
| Dampak: Materi akan tampil di halaman publik uussrir.my.id|
|                                                           |
|           [ Tolak / Batalkan ]    [ Setujui & Jalankan ]  |
+-----------------------------------------------------------+
```

### Layar 7: RPM Builder & Branded Print Preview (`M04`)
- **Split View:** Editor bagian terstruktur di kiri (Identitas, CP/TP, Profil Lulusan, Langkah 3-tahap, Asesmen, Refleksi) dan pratinjau kertas A4 live di kanan menampilkan **Kop Surat Resmi `Uus Sri Rahayuningsih, S.Pd.`** (Logo Horizontal + garis ganda `#0D3B66` & `#C79A3A` + font `Lora`) serta toggle opsi kop aktif/nonaktif saat ekspor PDF/DOCX.

### Layar 8: Smart Trash & Collision-Aware Restore (`M09`)
- Menampilkan filter tipe entitas, kolom **Asal Lokasi**, **Dihapus Oleh** (`Guru` vs `AI Copilot` dengan badge khusus), dan **Sisa Hari Purge** (`24 hari lagi`).
- Jika saat klik **Restore** terjadi tabrakan nama folder atau NIS aktif, modal muncul: `"NIS 20260801 sudah digunakan oleh record aktif lain"` dengan pilihan **`Pulihkan sebagai (Restored)`** atau **`Batal`**.

### Layar 9: Live Classroom — Dual View (Teacher Control vs Smartboard 16:9 Projector) (`M03`, `ADR-014`)
- **Layar Guru Privat (`/teacher/live/:sessionId/control`):** Tabel status per siswa real-time (`Lobby`, `Soal 12/20`, `Idle > 60d`, `Selesai`), badge flag integritas, tombol **Lock Room**, **Kick**, **Pause/Freeze Semua Layar**, **+5 Menit Massal**, serta tombol **Buka Layar Smartboard** (tab proyektor terpisah).
- **Layar Proyektor Smartboard 16:9 (`/teacher/live/:sessionId/projector`):**
```text
+-----------------------------------------------------------------------+
|  [Logo]  UTS BAHASA INGGRIS KELAS 8A         MODE: EXAM (AGGREGATE)   |
|=======================================================================|
|                                                                       |
|     [ QR CODE ]      GABUNG: uussrir.my.id/join                       |
|     [  SCAN   ]      PIN RUANG:  8 4 9 - 2 1 7                        |
|                                                                       |
|                      SISA WAKTU:  34 : 12                             |
|                                                                       |
|   PROGRES KELAS:  [==================>........]  28 / 35 Mengerjakan  |
|                   (7 Siswa Sudah Mengumpulkan • 0 Data Pribadi Tampil)|
|                                                                       |
|   [!] INSTRUKSI GURU: "Periksa kembali soal nomor 14 sebelum submit." |
+-----------------------------------------------------------------------+
```
- **Aturan Desain Smartboard:** Tipografi ekstra besar (`24–64px`) dengan kontras tinggi (`#0D3B66` di atas `#F6E8D2` atau `#FFFFFF`) agar terbaca dari jarak 6–8 meter. Guru membagikan akses via QR atau `room_pin` 6 digit, sementara preset privasi proyektor default untuk Ujian Formal terkunci ke **`aggregate_only`** (menampilkan nol nama/skor individu). Saat guru menekan **Pause**, layar siswa langsung menampilkan overlay penuh *"Ujian dijeda sementara oleh Guru — tunggu instruksi di Smartboard"*. Untuk kuis formatif dengan `top5_only` atau `v1.1` *Instructor-Paced*, area bawah Smartboard menampilkan podium 5 besar atau diagram batang distribusi jawaban A/B/C/D tanpa skor terendah.

### Layar 10: Public Portfolio 3D Scroll Storytelling (`uussrir.my.id`, `ADR-015`)
- **Kanvas 3D Interaktif (`uussrir.glb` — 15 Mesh Semantik):**
  1. **Babak 1 — Hero (`0%–20%`):** Emblem utuh melayang tenang di sisi kanan (desktop) / atas (mobile) dengan kilau bintang & denyut 3 titik gelembung bicara; mendukung *pointer parallax* dan *drag-to-tilt* berpegas elastis.
  2. **Babak 2 — *25+ Years of Literacy* (`20%–42%`):** Emblem bergeser ke kiri; sayap kiri/kanan buku (`book-left/right-*`) merekah halus di engsel punggung emas sementara `letter-U-navy` terangkat elegan.
  3. **Babak 3 — *Two-Way Communication* (`42%–65%`):** Emblem bergeser ke kanan; `speech-bubble-red` dan 3 titik putih (`dot-*-white`) melaju ke depan berlapis-lapis dengan gelombang bercahaya.
  4. **Babak 4 — *Growth & Inspiration* (`65%–84%`):** Emblem bergeser ke kiri; `leaf-green` + `leaf-vein-green-light` mekar dari pangkal tangkai sementara `sparkle-gold` naik menangkap cahaya studio hangat.
  5. **Babak 5 — *One Unified Workspace* (`84%–100%`):** Seluruh 15 elemen menyatu kembali di tengah atas tombol CTA (`Masuk Workspace` / `uussrir.my.id/join`).
- **Guardrails LCP & Aksesibilitas:** Poster instan `uussrir-logo.png` tampil segera sebelum chunk Three.js selesai dimuat; mematuhi `prefers-reduced-motion: reduce` dan fallback otomatis 2D bila WebGL tidak tersedia.

---

## 5. Alur First-Time Onboarding Guru

Saat Owner pertama kali login ke `app.uussrir.my.id`:
1. **Langkah 1 — Keamanan Akun (Wajib):** Scan QR **TOTP MFA** dan unduh/simpan **10 Recovery Codes**.
2. **Langkah 2 — Identitas Workspace & Akademik:** Verifikasi nama tampilan, bahasa default (`ID`/`EN`), zona waktu (`Asia/Jakarta`), dan buat Tahun Ajaran + Kelas pertama (mis. `2026/2027 — Kelas 8A`).
3. **Langkah 3 — AI Assistant (Opsional, Bisa Lewati):** Masukkan kunci API BYOK (OpenAI/Anthropic/Google) dan pasang **batas anggaran bulanan** (*circuit breaker*).
4. **Langkah 4 — Portofolio Publik:** Tinjau halaman draf `uussrir.my.id` dan halaman `/privacy` sebelum mengklik **Terbitkan Portofolio**.

---

## 6. Pedoman Microcopy Bilingual (ID / EN)

- **Workspace Guru:** Default Bahasa Indonesia formal-hangat (*"3 jawaban esai menunggu konfirmasi Anda"*), dengan istilah pedagogi Kurikulum Merdeka/RPM tetap akurat (`Capaian Pembelajaran`, `Tujuan Pembelajaran`).
- **Portal Siswa & Exam Runner:** Bahasa yang jelas, tidak mengintimidasi, dan mendukung pengalihan penuh ke Bahasa Inggris untuk kelas/ujian Bahasa Inggris (*"Time remaining: 14:20 — Answers saved automatically"*).
- **Error Messages:** Selalu berbentuk **[Apa yang terjadi] + [Status data] + [Langkah berikutnya]**, contoh: *"Gagal mengunggah foto (ukuran 14 MB melebihi batas 10 MB). Data lain Anda tetap aman; silakan kompres gambar lalu unggah ulang."*
