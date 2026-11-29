# Developer Experience, Monorepo Setup & Operations Runbook — Uus Teaching Workspace

**Versi Dokumen:** 1.0 (Pendamping PRD v3.1 & ADR-013)
**Tanggal:** 28 November 2026
**Product Owner:** Uus Sri Rahayuningsih, S.Pd.
**Dokumen Terkait:**
- [PRD-uussrir.md](file:///d:/Downloads/uussrir/PRD-uussrir.md)
- [ADR-uussrir.md](file:///d:/Downloads/uussrir/ADR-uussrir.md)
- [DESIGN-SPEC-uussrir.md](file:///d:/Downloads/uussrir/DESIGN-SPEC-uussrir.md)
- [DB-API-SPEC-uussrir.md](file:///d:/Downloads/uussrir/DB-API-SPEC-uussrir.md)
- [THREAT-MODEL-uussrir.md](file:///d:/Downloads/uussrir/THREAT-MODEL-uussrir.md)

---

## 1. Struktur Monorepo (`pnpm` + Turborepo)

```text
uussrir-workspace/
├── apps/
│   ├── api-worker/         # Node.js 22 + Hono + Better Auth + Worker (Dockerfile tunggal)
│   ├── web/                # React + Vite + Tailwind + PWA (statis dist/ -> app.uussrir.my.id)
│   └── portfolio/          # SSG Public Portfolio + /privacy (statis dist/ -> uussrir.my.id)
├── packages/
│   ├── db/                 # Drizzle ORM schema, migrasi SQL, partial index, seed workspace
│   ├── domain/             # Logika bisnis murni M01-M09 (tanpa ketergantungan HTTP/Cloud SDK)
│   ├── adapters/           # 7 Adapter Portabilitas (ADR-013: ioredis, QStash/BullMQ, S3, dll.)
│   ├── form-core/          # Shared Forms/Assessment builder, DAG validator, schema primitif
│   ├── validators/         # Skema Zod API/DTO & sanitasi CSV/XLSX formula
│   └── ui/                 # Design System tokens (Lora/Inter/Brand palette) & komponen bersama
├── infra/
│   ├── docker/
│   │   ├── docker-compose.yml       # Paritas lokal 100% tanpa akun cloud
│   │   └── Dockerfile.api-worker    # Multi-stage image (+ Chromium/Typst/Sharp untuk PDF/OCR)
│   └── caddy/
│       └── Caddyfile                # Reverse proxy portabel & sandbox headers files.uussrir.my.id
├── tests/
│   ├── security/           # IDOR matrix, CSV formula injection, ZIP bomb, AI Red-Team suite
│   ├── e2e/                # Playwright flows (Onboarding, Exam Runner 360px, Grading, Undo)
│   └── load/               # k6 script: simulasi 100 siswa ujian serentak
├── .env.example
├── package.json
└── turbo.json
```

---

## 2. Profil Environment Variables (`.env.example`)

Seluruh secret & driver dikontrol lewat 12-Factor Environment Variables:

```dotenv
# === Core & Security ===
NODE_ENV=development
APP_BASE_URL=http://localhost:5173
PUBLIC_PORTFOLIO_URL=http://localhost:4321
ASSET_PUBLIC_BASE_URL=http://localhost:9000/uussrir-files
PORT=8080
AUTH_SECRET=replace-with-64-char-random-hex
ENCRYPTION_MASTER_KEY=replace-with-32-byte-base64-aes256-key

# === Database (Driver TCP Standar pg / postgres.js) ===
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/uussrir

# === Cache (ioredis Standar) ===
CACHE_DRIVER=ioredis
REDIS_URL=redis://localhost:6379

# === Job Queue (qstash | bullmq | pg-boss) ===
QUEUE_DRIVER=bullmq
QSTASH_URL=
QSTASH_TOKEN=
QSTASH_CURRENT_SIGNING_KEY=
QSTASH_NEXT_SIGNING_KEY=

# === S3 Object Storage (R2 / MinIO / AWS S3) ===
STORAGE_DRIVER=s3
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET=uussrir-files
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
S3_FORCE_PATH_STYLE=true

# === Off-Provider Backup Target (Backblaze B2 / MinIO lokal) ===
BACKUP_S3_ENDPOINT=http://localhost:9000
BACKUP_S3_BUCKET=uussrir-backups
BACKUP_ENCRYPTION_PASSPHRASE=replace-with-strong-age-passphrase

# === Captcha, Edge Purge & Email Adapters ===
CAPTCHA_DRIVER=disabled           # disabled | altcha | turnstile
CAPTCHA_SECRET_KEY=
EDGE_CACHE_DRIVER=noop            # noop | cloudflare
CF_ZONE_ID=
CF_API_TOKEN=
EMAIL_DRIVER=smtp                 # smtp | resend | brevo
SMTP_URL=smtp://localhost:1025
EMAIL_API_KEY=
EMAIL_FROM="Uus Teaching Workspace <noreply@uussrir.my.id>"

# === Telemetry & AI Defaults ===
SENTRY_DSN=
AI_DAILY_DEFAULT_BUDGET_USD=2.00
```

### Perbandingan 3 Profil Deployment

| Variabel Kunci | Profil 1: Lokal (`docker compose`) | Profil 2: Cloud Free Tier | Profil 3: VPS Self-Host |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | `postgres://...localhost:5432` | Neon `postgresql://...?sslmode=require` | Postgres Docker internal |
| `REDIS_URL` | `redis://valkey:6379` | Upstash `rediss://...` | `redis://valkey:6379` |
| `QUEUE_DRIVER` | `bullmq` | `qstash` | `bullmq` |
| `S3_ENDPOINT` | `http://minio:9000` | Cloudflare R2 S3 endpoint | `http://minio:9000` atau B2 |
| `CAPTCHA_DRIVER` | `disabled` | `turnstile` | `altcha` (self-hosted) |
| `EDGE_CACHE_DRIVER` | `noop` | `cloudflare` | `noop` |
| `EMAIL_DRIVER` | `smtp` (Mailpit) | `resend` | `smtp` atau `resend` |

---

## 3. Template `docker-compose.yml` & `Caddyfile` Portabel (`ADR-013`)

### 3.1 `infra/docker/docker-compose.yml` (Zero Cloud Accounts)

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_DB: uussrir
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 5

  valkey:
    image: valkey/valkey:8-alpine
    ports: ["6379:6379"]

  minio:
    image: minio/minio:latest
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin
    ports: ["9000:9000", "9001:9001"]
    volumes: ["miniodata:/data"]

  mailpit:
    image: axllent/mailpit:latest
    ports: ["1025:1025", "8025:8025"]

volumes:
  pgdata:
  miniodata:
```

### 3.2 `infra/caddy/Caddyfile` (Padanan Portabel Aturan Header Cloudflare)

```caddyfile
uussrir.my.id {
    # Short entry redirects (ramah siswa & Smartboard -> sama dengan _redirects Cloudflare Pages)
    redir /join https://app.uussrir.my.id/join 302
    redir /login https://app.uussrir.my.id/login 302
    redir /s/* https://app.uussrir.my.id{uri} 302

    root * /srv/portfolio-dist
    file_server
}

app.uussrir.my.id {
    # Same-origin API untuk mencegah CORS preflight & masalah cookie Safari/iOS
    handle /api/* {
        reverse_proxy api-worker:8080
    }
    handle /s/* {
        header X-Robots-Tag "noindex, nofollow"
        root * /srv/web-dist
        try_files {path} /index.html
        file_server
    }
    handle /join* {
        header X-Robots-Tag "noindex, nofollow"
        root * /srv/web-dist
        try_files {path} /index.html
        file_server
    }
    handle {
        header X-Frame-Options "DENY"
        header X-Content-Type-Options "nosniff"
        header X-Robots-Tag "noindex, nofollow"
        root * /srv/web-dist
        try_files {path} /index.html
        file_server
    }
}

files.uussrir.my.id {
    header Content-Security-Policy "default-src 'none'; sandbox"
    header X-Content-Type-Options "nosniff"
    header X-Robots-Tag "noindex, nofollow"
    reverse_proxy minio:9000
}
```

> **Paritas Cloudflare Pages (`apps/portfolio/public/_redirects`):** Untuk deployment cloud, ketiga baris redirect di atas diletakkan sebagai file statis `_redirects`:
> `/join https://app.uussrir.my.id/join 302`, `/login https://app.uussrir.my.id/login 302`, dan `/s/:token https://app.uussrir.my.id/s/:token 302`.

---

## 4. Strategi Pengujian Otomatis & CI Pipeline

Setiap Pull Request wajib melewati pipeline CI berikut (berjalan di atas stack lokal `docker compose` tanpa kredensial cloud):

| Suite Uji | Alat | Target Verifikasi |
| :--- | :--- | :--- |
| **Typecheck & Lint** | `tsc --noEmit`, ESLint | Zero error TypeScript strict; larangan impor SDK proprietary di `packages/domain` |
| **Unit & Integration** | Vitest + Hono Test Client | Skoring otomatis, DAG conditional logic, `activeOnly()` Trash filter, Partial Unique Index restore |
| **Security Automated Suite** | Vitest Security Suite | **IDOR Matrix** (Siswa 8A vs 8B = `403`), **DTO Isolation** (`answer_key` absen saat ujian), **CSV/XLSX Formula Escape** (`=CMD`), **ZIP Bomb & SVG rejection**, **UU PDP Consent Gate** |
| **AI Red-Team Suite** | Vitest Mock + Adversarial Prompts | Prompt injection pada esai/OCR melalui AI Class A gagal memicu write tool; Tier 2 memicu `awaiting_confirmation`; `ai_mutation_snapshots` Undo mengembalikan state exact |
| **E2E & Aksesibilitas** | Playwright + `axe-core` | Exam Runner 360px auto-save, Smartboard `16:9` projector privacy & Pause/Resume sync, Split-screen Grading shortcuts, WCAG 2.1 AA check |
| **Load Test (Phase 4 Gate)** | `k6` | Simulasi **100 siswa ujian bersamaan** + **Live Classroom SSE** (auto-save 15s + heartbeat 30s + Smartboard throttled stream + Pause/Submit paralel) dengan error rate 0% & p95 < 500ms |

---

## 5. Runbook Operasional & Disaster Recovery (`RPO ≤ 24h`, `RTO ≤ 4h`)

### 5.1 Prosedur Backup Harian Terenkripsi
1. Job cron harian (`02:00 WIB`) mengeksekusi `pg_dump --format=custom --no-owner` ke file sementara di `/tmp`.
2. File dienkripsi simetris/asimetris memakai `age` atau OpenSSL `AES-256-GCM` menggunakan `BACKUP_ENCRYPTION_PASSPHRASE` (yang hanya disimpan terpisah oleh Owner, tidak di database).
3. Hitung checksum `SHA-256`, unggah ke bucket Backblaze B2 (`BACKUP_S3_BUCKET`), catat di `backup_runs`, dan hapus file sementara `/tmp`.

### 5.2 Uji Pemulihan Kuartalan (*Restore Drill*)
1. Ambil dump terbaru dari Backblaze B2 dan verifikasi checksum `SHA-256`.
2. Dekripsi file dan jalankan `pg_restore` ke database Neon branch sementara atau PostgreSQL Docker baru.
3. Jalankan skrip sanity check (jumlah baris `users`, `grades`, `materials`, serta uji login Owner & baca nilai acak) dan catat timestamp `restore_verified_at` pada `backup_runs`.

### 5.3 Rotasi `ENCRYPTION_MASTER_KEY` (BYOK Keys)
1. Siapkan `ENCRYPTION_MASTER_KEY_NEXT`, jalankan perintah CLI internal `pnpm --filter api-worker keys:reencrypt` yang membaca `ai_provider_configs` dengan kunci lama dan menulis ulang ciphertext dengan kunci baru dalam satu transaksi.
2. Promosikan kunci baru menjadi `ENCRYPTION_MASTER_KEY` pada Env Var runtime, lalu hapus kunci lama.

### 5.4 Ringkasan Checklist Insiden Kebocoran Data (UU PDP Pasal 46 — ≤ 3×24 Jam)
- `[0–4 jam]` Tarik log audit & Sentry; konfirmasi ruang lingkup data terdampak.
- `[4–12 jam]` Hapus seluruh baris `sessions`, rotasi `AUTH_SECRET` & `ENCRYPTION_MASTER_KEY`, nonaktifkan sementara `share_links`.
- `[12–36 jam]` Deploy patch celah keamanan / pulihkan data dari backup B2 terenkripsi (`RTO ≤ 4 jam`).
- `[≤ 72 jam]` Kirim pemberitahuan tertulis resmi kepada orang tua/wali siswa terdampak dan otoritas terkait sesuai Pasal 46 UU PDP.
