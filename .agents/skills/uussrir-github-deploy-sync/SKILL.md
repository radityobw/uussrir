---
name: uussrir-github-deploy-sync
description: >-
  Runbook wajib setiap kali melakukan deployment ke Cloudflare Workers (prod atau staging) agar seluruh
  perubahan kode dan konfigurasi selalu lulus QA, diverifikasi live, dan disinkronkan ke origin/main
  serta origin/dev tanpa membocorkan berkas rahasia.
---

# Prosedur Sinkronisasi GitHub & Deploy Cloudflare (`uussrir.my.id`)

Gunakan prosedur ini setiap kali melakukan deployment atau perubahan konfigurasi Worker di Cloudflare (`app`, `www`, `files`, `stg-app`, `stg`). **Dilarang memperbarui Cloudflare saja tanpa melakukan commit dan push ke repositori GitHub.**

## Langkah 1: Gerbang QA Wajib di Sandbox (`BypassSandbox: false`)

1. Jalankan pemeriksaan anti-slop, privasi UU PDP, dan larangan karakter Unicode dash (`U+2014` / `U+2013`):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/anti-ai-slop-editorial/scripts/check_ai_slop.ps1
   ```
2. Jalankan build & typecheck monorepo penuh serta rangkaian uji Vitest:
   ```powershell
   node scripts/run-qa-build.mjs build --force; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node scripts/run-qa-build.mjs typecheck --force
   pnpm --filter @uussrir/api-worker exec vitest run
   ```
3. Pastikan seluruh perubahan non-rahasia (`vars`, `routes`, `triggers`, `hyperdrive`, `r2_buckets`, `alias`) sudah tertulis di `apps/api-worker/wrangler.jsonc`, `apps/portfolio/wrangler.jsonc`, atau `apps/files-worker/wrangler.jsonc` dan **tidak** hanya disetel manual lewat Cloudflare Dashboard.

## Langkah 2: Deploy Cloudflare Produksi & Staging (`BypassSandbox: true`)

1. Deploy produksi (`app`, `www`, `files`) dan catat Version ID ketiganya:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/deploy-cloudflare.ps1 -Environment prod
   ```
2. Deploy staging (`stg-app`, `stg`) untuk menjaga keselarasan lingkungan pratinjau:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/deploy-cloudflare.ps1 -Environment staging
   ```

## Langkah 3: Verifikasi Endpoint Live HTTPS (`BypassSandbox: true`)

Pastikan minimal URL berikut merespons HTTP `200` (dan `/dl/unauth.pdf` merespons `403` dengan header `Content-Security-Policy: default-src 'none'; sandbox`):
- `https://uussrir.my.id/`
- `https://app.uussrir.my.id/healthz`
- `https://files.uussrir.my.id/healthz`

## Langkah 4: Cek Higienitas Rahasia & Commit/Push ke GitHub (`BypassSandbox: true`)

1. Jalankan pemindai pencegahan kebocoran secret & data nyata terlebih dahulu dan periksa `git status -s`:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/uussrir-public-repo-secret-pii-guard/scripts/check_public_repo_hygiene.ps1
   ```
   Pastikan **tidak ada** berkas rahasia sementara, dump database, atau hasil build (`*.cf-secrets*`, `.env.cf.secrets`, `.env.files.secrets`, `.cf-assets/`, `.wrangler/`, `.env`) yang tampil sebagai untracked/modified.
2. Stage, commit ke branch `main`, lalu push ke `origin/main` dan selaraskan `origin/dev` (pakai sintaks PowerShell 5.1 tanpa `&&`):
   ```powershell
   git add -A; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git commit -m "chore(release): describe verified change"; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git push origin main; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git push origin main:dev
   ```
3. Catat hash commit hasil `git rev-parse --short HEAD` dan verifikasi bersama Version ID Cloudflare dalam laporan akhir ke pengguna.

## Penanganan Jika Push Ditolak

- Jangan gunakan `--force` tanpa izin eksplisit pengguna. Jika `origin/main` lebih baru karena perubahan di GitHub (misalnya edit lewat web UI), hentikan dan periksa perbedaan (`git fetch origin`, `git log HEAD..origin/main`) sebelum menyelaraskan ulang.
