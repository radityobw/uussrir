<div align="center">

  <img src="docs/logo/uussrir-logo.png" alt="Logo Uus Teaching Workspace" width="128" />

  # Uus Teaching Workspace (`uussrir.my.id`)
  ### Portofolio Pendidik, Meja Kerja Guru, Portal Siswa, & Kuis Kelas Live Terpadu
  *Portable 4-Zone English Teaching Platform, 3D Educator Portfolio, Live Classroom Quiz & UU PDP School Workspace*

  <p>
    <a href="https://uussrir.my.id"><img src="https://img.shields.io/badge/Portofolio-uussrir.my.id-0D3B66?style=for-the-badge" alt="Portofolio Publik" /></a>
    <a href="https://app.uussrir.my.id"><img src="https://img.shields.io/badge/Portal-app.uussrir.my.id-5F8F72?style=for-the-badge" alt="Portal Aplikasi" /></a>
    <a href="https://github.com/radityobw/uussrir/releases/latest"><img src="https://img.shields.io/github/v/release/radityobw/uussrir?label=Release&color=C79A3A&style=for-the-badge&cacheSeconds=3600" alt="GitHub Release" /></a>
    <a href="https://github.com/radityobw/uussrir/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/radityobw/uussrir/ci.yml?branch=main&label=CI%20%26%20QA&style=for-the-badge&color=0D3B66" alt="Status CI" /></a>
    <a href="https://github.com/radityobw/uussrir/pkgs/container/uussrir"><img src="https://img.shields.io/badge/GHCR-ghcr.io%2Fradityobw%2Fuussrir-0D3B66?style=for-the-badge&logo=docker&logoColor=white" alt="Paket Docker GHCR" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-Non--Commercial_Attribution_(radityobw)-D65A71?style=for-the-badge" alt="Lisensi Tertutup Non-Komersial Wajib Atribusi radityobw" /></a>
  </p>

  [**Bahasa Indonesia**](#bahasa-indonesia) | [**English**](#english) | [**Quick Start**](#quick-start-mode-demo-lokal) | [**Docker & GHCR**](#docker--paket-ghcr) | [**Keamanan & Lisensi**](#lisensi--atribusi-sumber-radityobw)

</div>

---

# Bahasa Indonesia

## Tentang Proyek

**Uus Teaching Workspace** adalah platform pengajaran Bahasa Inggris terpadu dan portabel (*infra-agnostic* sesuai `ADR-013`) untuk **Uus Sri Rahayuningsih, S.Pd.** di **SMP Negeri 4 Kota Serang**. Sistem ini memisahkan portofolio publik 3D, meja kerja guru, portal siswa, ruang kuis kelas live dual-screen, dan domain unduhan berkas terisolasi dengan kepatuhan privasi **UU PDP** (UU No. 27 Tahun 2022).

---

## Arsitektur 4 Zona

| Zona | Aplikasi / Direktori | Alamat Produksi | Fungsi Utama |
| :--- | :--- | :--- | :--- |
| **Portofolio Publik** | [`apps/portfolio`](apps/portfolio) | [`https://uussrir.my.id`](https://uussrir.my.id) | Profil pendidik dwibahasa (ID/EN), penceritaan logo 3D (`uussrir.glb`), materi terbuka, `/privacy`, serta pengalihan `/join`, `/login`, `/s/:token`. |
| **Portal Guru & Siswa** | [`apps/web`](apps/web) | [`https://app.uussrir.my.id`](https://app.uussrir.my.id) | React + PWA (`manifest.webmanifest`, `sw.js`), Dokumen Word + File Explorer, Kalender Akademik, penyusun RPM/LKM, Gradebook, Kuis Live, & Asisten Mengajar multimodal (78 tool CRUD). |
| **API & Cron Worker** | [`apps/api-worker`](apps/api-worker) | `https://app.uussrir.my.id/api/*` | Hono modular di Cloudflare Workers + PostgreSQL Hyperdrive, Hybrid RAG ber-RBAC pra-pengambilan, ekspor PDF/DOCX berkop resmi sekolah, Brevo Email, Edge Cache Purge, & Cron retensi 180 hari (`0 19 * * *`). |
| **Domain Berkas Terisolasi** | [`apps/files-worker`](apps/files-worker) | `https://files.uussrir.my.id` | Penyajian objek R2 (`uussrir-files`) berbatas waktu via HMAC-SHA256 dengan `Content-Security-Policy: default-src 'none'; sandbox` dan `X-Content-Type-Options: nosniff`. |

---

## Quick Start (Mode Demo Lokal)

Jalankan seluruh alur login guru, Portal Siswa, pengunggahan materi, ekspor RPM PDF/Word, serta kuis live (PIN `849217`) secara instan tanpa Docker:

```powershell
# 1. Jalankan backend mode demo terisi di port 8080
pnpm run dev:api:demo

# 2. Di terminal lain, jalankan Meja Kerja (port 5174, proxy /api -> 8080)
pnpm run dev:web

# 3. Di terminal lain, jalankan Portofolio Publik (port 4321)
pnpm run dev:portfolio
```

Akun uji bawaan saat `STORE_DRIVER=memory` (state demo lokal disimpan otomatis lewat `DEMO_STATE_FILE`, bawaan `apps/api-worker/.local-demo-state.json` oleh `dev:api:demo`):
- **Guru (Pemilik):** username `uussrir` | sandi bawaan lokal `GuruUus!2026` (dapat diubah via `DEMO_OWNER_PASSWORD`)
- **Siswa Terdaftar:** NIS `20260801` (8A) dan `20260802` (8B) | sandi bawaan lokal `Siswa8A!2026` (dapat diubah via `DEMO_STUDENT_PASSWORD`)
- **PIN Kuis Live Aktif:** `849217` (buka `http://127.0.0.1:5174/join?pin=849217`)

---

## Docker & Paket GHCR

Selain Cloudflare Workers, image container `api-worker` diterbitkan otomatis lewat [`.github/workflows/release.yml`](.github/workflows/release.yml) ke GitHub Container Registry (**GHCR**):

```bash
# Tarik image produksi dari GHCR
docker pull ghcr.io/radityobw/uussrir:latest
```

Untuk menjalankan seluruh stack mandiri (PostgreSQL + pgvector, Valkey/Redis, MinIO S3, Mailpit SMTP, `api-worker`, dan Caddy reverse proxy) secara lokal:

```powershell
pnpm run build
docker compose -f infra/docker/docker-compose.yml --profile full up -d
```

Layanan infrastruktur dasar saja dapat dijalankan dengan `pnpm run docker:up`.

---

## Portabilitas & Operasi (`ADR-013`)

Seluruh integrasi infrastruktur dikontrol melalui variabel lingkungan standar pada [`.env.example`](.env.example):
- **Database & Cache:** `STORE_DRIVER=postgres` (`DATABASE_URL`), `CACHE_DRIVER=postgres|ioredis|memory`.
- **Storage, Email, & Edge:** `STORAGE_DRIVER=s3|memory`, `ASSET_PUBLIC_BASE_URL`, `FILES_SIGNING_SECRET`, `EMAIL_DRIVER=brevo|resend|smtp|memory`, `EDGE_CACHE_DRIVER=cloudflare|noop`, `CAPTCHA_DRIVER=altcha|turnstile|disabled`.
- **Rotasi Kunci Master Enkripsi:** `pnpm run keys:reencrypt -- --dry-run` (lihat [`reencrypt-keys.ts`](apps/api-worker/src/cli/reencrypt-keys.ts)).
- **Backup Terenkripsi AEAD & Restore Drill:** [`infra/scripts/backup-pg.ps1`](infra/scripts/backup-pg.ps1) (Windows), [`infra/scripts/backup-pg.sh`](infra/scripts/backup-pg.sh) + [`infra/scripts/backup-crypto.mjs`](infra/scripts/backup-crypto.mjs) (Linux/macOS & GitHub Actions).

---

## Verifikasi Kualitas, Keamanan, & Uji Beban

```powershell
# QA Gate cepat (Anti-AI-Slop, build paralel ter-cache, & seluruh Vitest)
pnpm run qa

# Typecheck ketat seluruh 6 paket workspace
pnpm run typecheck

# Audit lint karakter/bahasa & kepatuhan UI awam
pnpm run lint:slop

# Pemindai pencegahan kebocoran secret & data pribadi (UU PDP)
pnpm run lint:secrets

# Pemindaian Trivy secret/misconfig, audit isolasi files-worker, & SIDIK
pnpm run security:scan

# Uji beban 100 siswa kuis live serentak (membutuhkan k6 & API aktif)
k6 run tests/load/live-exam-100-students.k6.js
```

Spesifikasi uji antarmuka responsif dan E2E tersedia di [`tests/e2e/workspace.spec.ts`](tests/e2e/workspace.spec.ts).

---

# English

## Overview

**Uus Teaching Workspace** (`uussrir.my.id`) is a portable, infra-agnostic (`ADR-013`) TypeScript monorepo built for **Uus Sri Rahayuningsih, S.Pd.** at **SMP Negeri 4 Kota Serang**. It separates the public 3D educator showcase, teacher workspace, student portal, live dual-screen smartboard quiz runner, and isolated file-delivery edge domain while enforcing Indonesian Personal Data Protection (**UU PDP**) controls.

---

## Key Capabilities

- **Bilingual 3D Brand Showcase (`apps/portfolio`):** Static SSG site with interactive Three.js GLB storytelling (`uussrir.glb`), smooth Lenis transitions, WCAG fallbacks, and clean redirect routes (`/join`, `/login`, `/s/:token`).
- **Teacher & Student Portal (`apps/web`):** React + PWA shell with offline AES-GCM encrypted drafts, Word-style workspace + File Explorer, Academic Calendar, SMP Negeri 4 Kota Serang branded RPM/LKM DOCX/PDF exports, hybrid gradebook, and live classroom room management.
- **Multimodal AI Copilot Parity:** 78 deterministic Teacher CRUD tools across Tier 0 (read), Tier 1 (reversible + 1-Click Undo), Tier 2 (explicit confirmation), and Tier 3 (`403` blocked sensitive actions), with BYOK provider support (`Google Gemini`, `OpenAI`, `Anthropic Claude`, `OpenRouter`).
- **Isolated Asset Delivery (`apps/files-worker`):** Time-limited HMAC-SHA256 signed R2 downloads served under `files.uussrir.my.id` with `Content-Security-Policy: default-src 'none'; sandbox` and `Cache-Control: private, no-store`.
- **Automated Backup & Security Gates:** Node.js PBKDF2-SHA256 + AES-256-GCM authenticated backup encryption (`infra/scripts/backup-crypto.mjs`), scheduled 180-day artifact retention sweeps, Trivy, SIDIK, and pre-commit secret/PII leakage scanning.

---

## Local Setup & Commands

```powershell
# Install workspace dependencies
pnpm install

# Start backend with seeded in-memory demo data (port 8080)
pnpm run dev:api:demo

# Start Teacher & Student portal (port 5174) and 3D Portfolio (port 4321)
pnpm run dev:web
pnpm run dev:portfolio
```

Run the full quality and security gates before opening a pull request:

```powershell
pnpm run qa
pnpm run typecheck
pnpm run lint:secrets
pnpm run security:scan
```

Release tarballs, `SHA256SUMS.txt`, and the container image (`ghcr.io/radityobw/uussrir`) are built automatically from tagged releases (`v*`) via [`.github/workflows/release.yml`](.github/workflows/release.yml).

---

## Dokumentasi & Tata Kelola / Documentation & Governance

- **Operational Guides:** [`docs/setupcustomemail.md`](docs/setupcustomemail.md), [`docs/setupai-byok.md`](docs/setupai-byok.md)
- **Canonical Specs (`SSOT`):** [`docs/PRD-uussrir.md`](docs/PRD-uussrir.md), [`docs/ADR-uussrir.md`](docs/ADR-uussrir.md), [`docs/DB-API-SPEC-uussrir.md`](docs/DB-API-SPEC-uussrir.md), [`docs/SECURITY-THREAT-MODEL-uussrir.md`](docs/SECURITY-THREAT-MODEL-uussrir.md)
- **Governance & Security:** [`CHANGELOG.md`](CHANGELOG.md), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md), [`CITATION.cff`](CITATION.cff), [`VERSION`](VERSION)
- **AI Rules & Hygiene Guards:** [`AGENTS.md`](AGENTS.md), [`.agents/rules/uussrir-github-deploy-sync.md`](.agents/rules/uussrir-github-deploy-sync.md), [`.agents/rules/uussrir-public-repo-secret-pii-guard.md`](.agents/rules/uussrir-public-repo-secret-pii-guard.md)

---

## Lisensi & Atribusi Sumber (`radityobw`)

Repositori ini menggunakan **Lisensi Source-Available Tertutup Non-Komersial** ([`LICENSE`](LICENSE)): kode dapat dilihat secara publik untuk pembelajaran dan referensi portofolio, namun **dilarang digunakan, disalin, dimodifikasi, dijual, atau dihosting ulang untuk kepentingan komersial** tanpa izin tertulis. Setiap pembagian non-komersial atau kutipan yang diizinkan **wajib menyebutkan sumber asli secara jelas**:

`Source: Radityo Budi Waskito (radityobw) - https://github.com/radityobw/uussrir`
