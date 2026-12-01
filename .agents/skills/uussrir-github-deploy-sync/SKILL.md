---
name: uussrir-github-deploy-sync
description: >-
  Runbook wajib untuk deployment Cloudflare Workers via Jalur Utama GitHub Push (.github/workflows/deploy-cloudflare.yml)
  maupun jalur cadangan darurat Wrangler lokal agar seluruh perubahan lulus QA, menjaga secret Cloudflare tetap utuh,
  dan selalu tersinkron di origin/main serta origin/dev.
---

# Prosedur Sinkronisasi GitHub & Deploy Cloudflare (`uussrir.my.id`)

Gunakan prosedur ini setiap kali merilis perubahan aplikasi atau konfigurasi Worker (`app`, `www`, `files`, `stg-app`, `stg`). **Jalur Utama deployment adalah push ke GitHub** melalui [`.github/workflows/deploy-cloudflare.yml`](../../../.github/workflows/deploy-cloudflare.yml), bukan menjalankan `wrangler` lokal secara rutin.

## Langkah 1: Gerbang QA & Higienitas Wajib di Sandbox (`BypassSandbox: false`)

1. Jalankan pemeriksaan anti-slop, privasi UU PDP, dan larangan karakter Unicode dash (`U+2014` / `U+2013`):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/anti-ai-slop-editorial/scripts/check_ai_slop.ps1
   ```
2. Jalankan pemindai pencegahan kebocoran secret & data nyata:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/uussrir-public-repo-secret-pii-guard/scripts/check_public_repo_hygiene.ps1
   ```
3. Jalankan build & typecheck monorepo penuh serta rangkaian uji Vitest:
   ```powershell
   node scripts/run-qa-build.mjs build --force; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node scripts/run-qa-build.mjs typecheck --force; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm --filter @uussrir/api-worker exec vitest run
   ```
4. Pastikan seluruh perubahan non-rahasia (`vars`, `routes`, `triggers`, `hyperdrive`, `r2_buckets`, `alias`) sudah tercatat di `apps/api-worker/wrangler.jsonc`, `apps/portfolio/wrangler.jsonc`, atau `apps/files-worker/wrangler.jsonc` dan **tidak** hanya disetel manual di Cloudflare Dashboard.

## Langkah 2: Jalur Utama - Commit & Push GitHub untuk Auto-Deploy Cloudflare (`BypassSandbox: true`)

1. Periksa `git status -s` untuk memastikan tidak ada berkas rahasia sementara, dump database, atau hasil build (`*.cf-secrets*`, `.env.cf.secrets`, `.env.files.secrets`, `.cf-assets/`, `.wrangler/`, `.env`) yang ikut terbawa.
2. Stage, commit ke branch kerja (`dev` untuk pratinjau Staging, `main` untuk rilis Production), lalu push ke GitHub (pakai sintaks PowerShell 5.1 tanpa `&&`):
   ```powershell
   git add -A; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git commit -m "chore(release): describe verified change"; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git push origin main; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git push origin main:dev
   ```
3. Push ke `origin/dev` otomatis memicu deploy Staging (`stg-app`, `stg`) dan push ke `origin/main` otomatis memicu deploy Production (`app`, `www`, `files`) di `.github/workflows/deploy-cloudflare.yml` dengan hanya memakai GitHub Secrets `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, sambil menjaga Cloudflare Worker Secrets yang sudah ada tetap utuh.

## Langkah 3: Pantau GitHub Actions & Verifikasi Endpoint Live HTTPS (`BypassSandbox: true`)

Pastikan job `verify` dan `deploy` di tab **Actions -> Deploy Cloudflare Workers (Prod & Staging)** selesai hijau (`Live HTTPS health checks passed`), atau cek langsung:
- `https://uussrir.my.id/` -> HTTP `200`
- `https://app.uussrir.my.id/healthz` -> HTTP `200`
- `https://files.uussrir.my.id/healthz` -> HTTP `200` dan `https://files.uussrir.my.id/dl/unauth.pdf` -> HTTP `403`

Catat hash commit `git rev-parse --short HEAD` dan link/status GitHub Actions run dalam ringkasan ke pengguna.

## Langkah 4: Jalur Cadangan - Wrangler Lokal (Khusus Bootstrap Secret / Rotasi / Darurat)

Gunakan `infra/scripts/deploy-cloudflare.ps1` **hanya** untuk menyuntikkan atau merotasi Cloudflare Worker Secrets (`AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `FILES_SIGNING_SECRET`, `DATABASE_URL`, `EMAIL_API_KEY`, dll.), `--dry-run`, atau deploy darurat ketika GitHub Actions terganggu:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/deploy-cloudflare.ps1 -Environment prod
```

Setiap pemakaian jalur cadangan wajib langsung diikuti sinkronisasi `git commit` + `git push origin main` dan `git push origin main:dev`.

## Penanganan Jika Push Ditolak

- Jangan gunakan `--force` tanpa izin eksplisit pengguna. Jika `origin/main` lebih baru karena perubahan di GitHub (misalnya edit lewat web UI), hentikan dan periksa perbedaan (`git fetch origin`, `git log HEAD..origin/main`) sebelum menyelaraskan ulang.
