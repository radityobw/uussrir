# Changelog

Seluruh perubahan penting pada proyek **Uus Teaching Workspace (`uussrir.my.id`)** didokumentasikan pada berkas ini.

## [2.0.1] - 2026-12-02

### Diperbaiki & Ditingkatkan (Keandalan Asisten Mengajar BYOK, Respon Cepat, & Tata Letak Mobile 3D)
- **Respon Instan & Percakapan Natural Asisten Mengajar (`apps/api-worker`, `apps/web`):** Menambahkan jalur cepat instan untuk sapaan ringan dan ucapan terima kasih tanpa panggilan API luar, rute percakapan umum (`general_chat`) agar pertanyaan mengajar tidak lagi diarahkan sebagai pencarian materi kosong, failover otomatis lintas penyedia BYOK yang tersimpan, serta tampilan gelembung chat yang lebih ringkas.
- **Ketahanan Gateway AI BYOK & Pemilihan Model Cepat (`packages/adapters`):** Menambahkan deteksi otomatis model aktif Gemini (`/v1beta/models`) dengan prioritas `gemini-2.5-flash-lite` berlatensi rendah, failover otomatis pada status `404`/`429`/`500`/`502`/`503`/`504`, timeout, maupun jawaban kosong model penalaran (`maxOutputTokens` minimum `512`), bawaan OpenRouter ke router gratis `openrouter/free` dengan pengurutan latensi (`provider.sort = "latency"`), penanganan error terbungkus HTTP `200`, serta cache persisten 24 jam untuk penyedia dan model sehat terakhir.
- **Tata Letak Mobile Portofolio 3D (`apps/portfolio`):** Memperbaiki kanvas logo 3D pada layar ponsel agar tidak lagi menimpa teks hero, memperbaiki ruang header navigasi, dan menonaktifkan snap gulir paksa pada layar sentuh mobile.
- **Tampilan Repositori GitHub (`README.md`):** Menghapus cache jangka panjang pada badge rilis agar selalu menampilkan versi terbaru dan memperbesar logo header utama.

## [2.0.0] - 2026-12-02

### Ditambahkan & Ditingkatkan (Domain Berkas Terisolasi, Cadangan Terenkripsi AEAD, Brevo/Cache Ops, & Tata Kelola Repositori)
- **Worker Domain Berkas Terisolasi (`files.uussrir.my.id`):** Menambahkan `apps/files-worker` (`FILES_BUCKET` R2 + tanda tangan HMAC-SHA256 via `FILES_SIGNING_SECRET`) dengan header isolasi ketat `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, dan `Cache-Control: private, no-store`.
- **Enkripsi Cadangan PostgreSQL ke R2 (`infra/scripts/backup-crypto.mjs`):** Mengganti CLI `openssl enc -aes-256-gcm` yang ditolak runner Ubuntu OpenSSL 3 dengan modul Node.js PBKDF2-SHA256 + AES-256-GCM ber-authentication-tag 16-byte, dilengkapi fitur **Uji Pemulihan Cadangan** (API + UI + Asisten Mengajar `verify_backup_restore`).
- **Email Transaksional Brevo & Cloudflare Edge Cache Purge:** Menambahkan `BrevoEmailAdapter` (`EMAIL_DRIVER=brevo`), tujuan email uji opsional (`recipientEmail`) di **Pengaturan Akun** dan Asisten Mengajar, serta kontrol manual **Segarkan Halaman Publik** (`purge_public_cache`).
- **Keamanan & Header Performa Edge:** Menambahkan HSTS, `nosniff`, `Referrer-Policy`, dan cache aset jangka panjang pada Worker API & Portofolio, serta audit literal rahasia dan header isolasi dalam `run_security_scan.ps1`.
- **Dokumentasi Operasional & Tata Kelola Repositori Publik:** Menambahkan [`docs/setupcustomemail.md`](docs/setupcustomemail.md), [`docs/setupai-byok.md`](docs/setupai-byok.md), rule + skill sinkronisasi GitHub wajib setiap deploy (`.agents/rules/uussrir-github-deploy-sync.md`, `.agents/skills/uussrir-github-deploy-sync/SKILL.md`), rule + skill pencegahan kebocoran secret & data nyata UU PDP di repo publik (`uussrir-public-repo-secret-pii-guard`), lisensi tertutup non-komersial wajib atribusi `radityobw` ([`LICENSE`](LICENSE)), serta berkas standar repositori (`VERSION`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `CITATION.cff`, `.editorconfig`, `.gitattributes`, `.dockerignore`, dan `.github/*`).

## [1.1.0] - 2026-12-01

### Ditambahkan (Multimodal v1.1, SEB, Cron Retensi, & PWA Offline Sync v2.0)
- **Asisten Mengajar Multimodal & 78 Tool CRUD:** Dukungan lampiran foto, video, suara, rekaman mikrofon langsung, pratinjau di chat, penolakan SVG, penyamaran identitas siswa, 1-Click Undo, kartu konfirmasi Tier 2, dan penyegaran halaman otomatis.
- **14 Tipe Soal Lanjutan & Safe Exam Browser (SEB):** Dukungan soal mendengarkan dengan batas pemutaran ulang di sisi server, verifikasi hash SHA-256 SEB, pemotongan/masking header PII pada OCR Foto-ke-Teks, gerbang persetujuan pada STT Suara-ke-Teks, dan retensi artefak 180 hari otomatis via Cron Worker (`0 19 * * *`).
- **Ketahanan Offline & Perlindungan Edge:** PWA shell aman, draf lokal terenkripsi AES-GCM dengan pembersihan saat logout, verifikasi ALTCHA PoW / Turnstile pada endpoint publik, serta cache terdistribusi di PostgreSQL.

## [1.0.0] - 2026-11-28

### Rilis Awal (Arsitektur 4 Zona & Kepatuhan UU PDP)
- **Portofolio Publik 3D (`uussrir.my.id`):** SSG dwibahasa (Indonesia/Inggris) dengan narasi logo 3D (`uussrir.glb`), transisi halus Lenis + ReactBits, serta halaman `/privacy` dan pengalihan `/join`, `/login`, `/s/:token`.
- **Portal Guru, Portal Siswa, & Smartboard Live (`app.uussrir.my.id`):** Manajemen kelas multi-tahun dengan gerbang persetujuan orang tua/wali UU PDP Pasal 25, pengelola materi + Hybrid RAG ber-RBAC pra-pengambilan, Smart Trash aman, formulir bersyarat (DAG) dengan tautan tamu, penyusun RPM/LKM + ekspor berkop resmi SMP Negeri 4 Kota Serang, buku nilai, dan ruang kuis live dual-screen.
