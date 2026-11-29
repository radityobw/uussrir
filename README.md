# Uus Teaching Workspace (`uussrir.my.id`)

Platform digital pengajaran Bahasa Inggris, portofolio pendidik, penyusunan Rencana Pembelajaran (RPM), kuis kelas live dengan proyektor anonim, serta penilaian terintegrasi UU PDP untuk **Uus Sri Rahayuningsih, S.Pd.** (SMP Negeri 4 Kota Serang).

## Arsitektur 4 Zona

1. **Portofolio Publik (`apps/portfolio` -> `uussrir.my.id`)**: Halaman profil SSG dwibahasa (Indonesia/Inggris), penceritaan logo 3D (`uussrir.glb`), halaman privasi `/privacy`, dan pengalihan tautan `/join`, `/login`, `/s/:token`.
2. **Meja Kerja Guru & Portal Siswa (`apps/web` -> `app.uussrir.my.id`)**: Aplikasi React + PWA (`manifest.webmanifest`, `sw.js` `uussrir-shell-v3` dengan fallback offline aman dan tanpa menyimpan respons `/api/*`), mencakup Dokumen Word + File Explorer, Kalender Akademik, RPM/LKM, serta panel Asisten Mengajar dengan 78 tool CRUD, mode desktop 3-panel, tablet, dan navigasi bawah ponsel (`360px`).
3. **API & Worker (`apps/api-worker` -> `app.uussrir.my.id/api/*`)**: Server Hono modular + antrean job event-driven, pencarian materi hibrida, generator ekspor PDF/DOCX berkop resmi SMP Negeri 4 Kota Serang, dan pengaman AI bertingkat.
4. **Domain Aset Terisolasi (`files.uussrir.my.id`)**: Akses berkas lewat Signed URL berbatas waktu dan header keamanan `Content-Security-Policy: default-src 'none'; sandbox`.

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

## Menjalankan Stack Mandiri Lengkap via Docker

Untuk meniru lingkungan produksi lengkap memakai PostgreSQL + pgvector, Valkey (Redis), MinIO S3, Mailpit SMTP, `api-worker`, dan Caddy reverse proxy tanpa ketergantungan cloud:

```powershell
pnpm run build
docker compose -f infra/docker/docker-compose.yml --profile full up -d
```

Layanan infrastruktur dasar (tanpa build `api-worker` dan `caddy`) dapat dijalankan cukup dengan `pnpm run docker:up`.

## Profil Portabilitas & Operasi (`ADR-013`)

Seluruh integrasi infrastruktur dikontrol lewat variabel lingkungan pada [.env.example](file:///d:/Downloads/uussrir/.env.example):
- **Database**: `STORE_DRIVER=postgres` (`DATABASE_URL` standar PostgreSQL) atau `memory` untuk demo lokal.
- **Cache, Antrean, Storage, Email, Captcha**: `CACHE_DRIVER`, `QUEUE_DRIVER`, `STORAGE_DRIVER`, `EMAIL_DRIVER`, `CAPTCHA_DRIVER`, `EDGE_CACHE_DRIVER`.
- **Rotasi Kunci Master Enkripsi**: `pnpm run keys:reencrypt -- --dry-run` (lihat [reencrypt-keys.ts](file:///d:/Downloads/uussrir/apps/api-worker/src/cli/reencrypt-keys.ts)).
- **Backup Terenkripsi & Restore Drill**: `infra/scripts/backup-pg.ps1` (Windows) dan `infra/scripts/backup-pg.sh` (Linux/macOS).

## Verifikasi Kualitas, Keamanan, & Uji Beban

```powershell
# Jalankan QA Gate cepat (Anti-AI-Slop, build paralel ter-cache, & seluruh Vitest)
pnpm run qa

# Typecheck ketat seluruh 6 paket workspace
pnpm run typecheck

# Audit lint karakter/bahasa saja
pnpm run lint:slop

# Pemindaian Trivy secret/misconfig & SIDIK
pnpm run security:scan

# Uji beban 100 siswa kuis live serentak (membutuhkan k6 & API aktif)
k6 run tests/load/live-exam-100-students.k6.js
```

Spesifikasi uji antarmuka responsif dan E2E tersedia di [workspace.spec.ts](file:///d:/Downloads/uussrir/tests/e2e/workspace.spec.ts).
