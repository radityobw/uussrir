<div align="center">

  <img src="docs/logo/uussrir-logo.png" alt="Logo Uus Teaching Workspace" width="128" />

  # Uus Teaching Workspace (`uussrir.my.id`)
  ### Portofolio Pendidik, Meja Kerja Guru, Portal Siswa, & Kuis Kelas Live Terpadu

  **Platform Pengajaran Bahasa Inggris Terintegrasi UU PDP untuk Uus Sri Rahayuningsih, S.Pd. (SMP Negeri 4 Kota Serang)**

  <p>
    <a href="https://uussrir.my.id"><img src="https://img.shields.io/badge/Portofolio-uussrir.my.id-0D3B66?style=for-the-badge" alt="Portofolio Publik" /></a>
    <a href="https://app.uussrir.my.id"><img src="https://img.shields.io/badge/Portal-app.uussrir.my.id-5F8F72?style=for-the-badge" alt="Portal Aplikasi" /></a>
    <a href="https://github.com/radityobw/uussrir/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/radityobw/uussrir/ci.yml?branch=main&label=CI%20%26%20QA&style=for-the-badge&color=0D3B66" alt="Status CI" /></a>
    <img src="https://img.shields.io/badge/Versi-2.0.0-C79A3A?style=for-the-badge" alt="Versi 2.0.0" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-Non--Commercial_Attribution_(radityobw)-D65A71?style=for-the-badge" alt="Lisensi Tertutup Non-Komersial Wajib Atribusi radityobw" /></a>
  </p>

</div>

---

## Ringkasan Proyek

**Uus Teaching Workspace** adalah monorepo TypeScript portabel (*infra-agnostic* sesuai `ADR-013`) yang memisahkan portofolio publik 3D, meja kerja guru, portal siswa, ruang kuis live dual-screen, dan domain unduhan berkas terisolasi untuk pengajaran Bahasa Inggris di SMP Negeri 4 Kota Serang.

## Arsitektur 4 Zona

| Zona | Aplikasi / Direktori | Alamat Produksi | Fungsi Utama |
| :--- | :--- | :--- | :--- |
| **Portofolio Publik** | [`apps/portfolio`](apps/portfolio) | [`https://uussrir.my.id`](https://uussrir.my.id) | Profil pendidik dwibahasa (ID/EN), narasi logo 3D (`uussrir.glb`), materi terbuka, `/privacy`, serta redirect `/join`, `/login`, `/s/:token`. |
| **Portal Guru & Siswa** | [`apps/web`](apps/web) | [`https://app.uussrir.my.id`](https://app.uussrir.my.id) | React + PWA (`manifest.webmanifest`, `sw.js`), Dokumen Word, File Explorer, Kalender Akademik, RPM/LKM, Gradebook, Kuis Live, & Asisten Mengajar multimodal (78 tool CRUD). |
| **API & Cron Worker** | [`apps/api-worker`](apps/api-worker) | `https://app.uussrir.my.id/api/*` | Hono modular di Cloudflare Workers + PostgreSQL Hyperdrive, Hybrid RAG ber-RBAC pra-pengambilan, ekspor PDF/DOCX resmi, Brevo Email, Edge Cache Purge, & Cron retensi 180 hari (`0 19 * * *`). |
| **Domain Berkas Terisolasi** | [`apps/files-worker`](apps/files-worker) | `https://files.uussrir.my.id` | Penyajian objek R2 (`uussrir-files`) berbatas waktu via HMAC-SHA256 dengan `Content-Security-Policy: default-src 'none'; sandbox` dan `X-Content-Type-Options: nosniff`. |

---

## Menjalankan Mode Demo Lokal Instan (Tanpa Docker)

Gunakan mode ini jika ingin langsung mencoba seluruh alur login guru, Portal Siswa, pengunggahan materi, ekspor RPM PDF/Word, serta kuis live dengan PIN `849217`:

```powershell
# 1. Jalankan backend mode demo terisi di port 8080
pnpm run dev:api:demo

# 2. Di terminal lain, jalankan Meja Kerja (port 5174, proxy /api -> 8080)
pnpm run dev:web

# 3. Di terminal lain, jalankan Portofolio Publik (port 4321)
pnpm run dev:portfolio
```

Akun uji bawaan saat `STORE_DRIVER=memory` (state demo lokal disimpan otomatis lewat `DEMO_STATE_FILE`, bawaan `apps/api-worker/.local-demo-state.json` oleh `dev:api:demo`):
- **Guru (Pemilik)**: username `uussrir` | sandi bawaan lokal `GuruUus!2026` (dapat diubah via `DEMO_OWNER_PASSWORD`)
- **Siswa Terdaftar**: NIS `20260801` (8A) dan `20260802` (8B) | sandi bawaan lokal `Siswa8A!2026` (dapat diubah via `DEMO_STUDENT_PASSWORD`)
- **PIN Kuis Live Aktif**: `849217` (buka `http://127.0.0.1:5174/join?pin=849217`)

---

## Menjalankan Stack Mandiri Lengkap via Docker

Untuk meniru lingkungan produksi lengkap memakai PostgreSQL + pgvector, Valkey (Redis), MinIO S3, Mailpit SMTP, `api-worker`, dan Caddy reverse proxy tanpa ketergantungan cloud:

```powershell
pnpm run build
docker compose -f infra/docker/docker-compose.yml --profile full up -d
```

Layanan infrastruktur dasar (tanpa build `api-worker` dan `caddy`) dapat dijalankan cukup dengan `pnpm run docker:up`.

---

## Portabilitas & Operasi (`ADR-013`)

Seluruh integrasi infrastruktur dikontrol lewat variabel lingkungan standar pada [`.env.example`](.env.example):
- **Database & Cache:** `STORE_DRIVER=postgres` (`DATABASE_URL`), `CACHE_DRIVER=postgres|ioredis|memory`.
- **Storage, Email, & Edge:** `STORAGE_DRIVER=s3|memory`, `ASSET_PUBLIC_BASE_URL`, `FILES_SIGNING_SECRET`, `EMAIL_DRIVER=brevo|resend|smtp|memory`, `EDGE_CACHE_DRIVER=cloudflare|noop`, `CAPTCHA_DRIVER=altcha|turnstile|disabled`.
- **Rotasi Kunci Master Enkripsi:** `pnpm run keys:reencrypt -- --dry-run` (lihat [`reencrypt-keys.ts`](apps/api-worker/src/cli/reencrypt-keys.ts)).
- **Backup Terenkripsi AEAD & Restore Drill:** [`infra/scripts/backup-pg.ps1`](infra/scripts/backup-pg.ps1) (Windows), [`infra/scripts/backup-pg.sh`](infra/scripts/backup-pg.sh) + [`infra/scripts/backup-crypto.mjs`](infra/scripts/backup-crypto.mjs) (Linux/macOS & GitHub Actions).

---

## Verifikasi Kualitas, Keamanan, & Uji Beban

```powershell
# Jalankan QA Gate cepat (Anti-AI-Slop, build paralel ter-cache, & seluruh Vitest)
pnpm run qa

# Typecheck ketat seluruh 6 paket workspace
pnpm run typecheck

# Audit lint karakter/bahasa saja
pnpm run lint:slop

# Pemindaian Trivy secret/misconfig, audit isolasi files-worker, & SIDIK
pnpm run security:scan

# Uji beban 100 siswa kuis live serentak (membutuhkan k6 & API aktif)
k6 run tests/load/live-exam-100-students.k6.js
```

Spesifikasi uji antarmuka responsif dan E2E tersedia di [`tests/e2e/workspace.spec.ts`](tests/e2e/workspace.spec.ts).

---

## Dokumentasi & Tata Kelola Repositori

- **Panduan Operasional:**
  - Setup Email Kustom `uussrir.my.id` (Cloudflare Email Routing + Brevo SMTP + Gmail): [`docs/setupcustomemail.md`](docs/setupcustomemail.md)
  - Setup Kunci API AI Pribadi (Google Gemini, OpenAI, Anthropic, OpenRouter): [`docs/setupai-byok.md`](docs/setupai-byok.md)
- **Spesifikasi Inti (`SSOT`):** [`docs/PRD-uussrir.md`](docs/PRD-uussrir.md), [`docs/ADR-uussrir.md`](docs/ADR-uussrir.md), [`docs/DB-API-SPEC-uussrir.md`](docs/DB-API-SPEC-uussrir.md), [`docs/SECURITY-THREAT-MODEL-uussrir.md`](docs/SECURITY-THREAT-MODEL-uussrir.md)
- **Tata Kelola & Keamanan:** [`CHANGELOG.md`](CHANGELOG.md), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md), [`CITATION.cff`](CITATION.cff), [`LICENSE`](LICENSE), [`VERSION`](VERSION)
- **Aturan Pengembangan, Sinkronisasi Deploy, & Pencegahan Kebocoran Repo Publik:** [`AGENTS.md`](AGENTS.md), [`.agents/rules/uussrir-github-deploy-sync.md`](.agents/rules/uussrir-github-deploy-sync.md), dan [`.agents/rules/uussrir-public-repo-secret-pii-guard.md`](.agents/rules/uussrir-public-repo-secret-pii-guard.md)

---

## Lisensi & Atribusi Sumber (`radityobw`)

Repositori ini bersifat **Source-Available Tertutup (Non-Komersial)**: kode dapat dilihat secara publik untuk tujuan pembelajaran dan referensi portofolio, namun **dilarang digunakan ulang, didistribusikan, atau dimonetisasi untuk kepentingan komersial** tanpa izin tertulis dari pemilik hak cipta. Setiap pembagian ulang non-komersial atau kutipan yang diizinkan **wajib menyebutkan sumber asli: `Radityo Budi Waskito (radityobw) - https://github.com/radityobw/uussrir`**. Lihat rincian lengkap pada [`LICENSE`](LICENSE).
