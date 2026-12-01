---
trigger: always_on
---

# Aturan Mutlak Sinkronisasi GitHub Setiap Deploy Cloudflare (`uussrir.my.id`)

Repositori GitHub (`origin/main` dan `origin/dev`) adalah sumber kebenaran tunggal (*single source of truth*) untuk seluruh kode aplikasi, konfigurasi Worker, workflow cadangan, dokumentasi, rules, dan skills.

## 1. Jalur Utama Deployment via GitHub Push (`.github/workflows/deploy-cloudflare.yml`)

1. **GitHub Actions sebagai Jalur Utama:** Deployment rutin ke Cloudflare Workers wajib dijalankan otomatis dari `git push` ke GitHub lewat [`.github/workflows/deploy-cloudflare.yml`](../../.github/workflows/deploy-cloudflare.yml):
   - Push ke `origin/dev` memicu verifikasi QA + hygiene guard lalu auto-deploy Staging (`stg-app`, `stg`).
   - Push ke `origin/main` memicu verifikasi QA + hygiene guard lalu auto-deploy Production (`app`, `www`, `files`) beserta verifikasi live HTTPS `/healthz` dan isolasi `files` `403`.
2. **Pembatasan Wrangler Lokal:** `infra/scripts/deploy-cloudflare.ps1` / `wrangler` lokal hanya digunakan untuk bootstrap awal secret produksi, rotasi secret (`wrangler secret put`), uji `--dry-run`, atau pemulihan darurat saat GitHub Actions tidak tersedia.
3. **Wajib Sinkron Jika Terpaksa Deploy Darurat:** Bila deploy darurat dijalankan lewat Wrangler lokal, perubahan kode dan `wrangler.jsonc` yang sudah lulus QA wajib langsung di-commit dan di-push ke `origin/main` serta diselaraskan ke `origin/dev` pada sesi pekerjaan yang sama.
4. **Perlindungan Secret Existing di Cloudflare:** Workflow GitHub Actions hanya memerlukan `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID`, dan secara bawaan menjaga seluruh Cloudflare Worker Secrets yang sudah terpasang (`AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `FILES_SIGNING_SECRET`, `DATABASE_URL`, `S3_*`, `EMAIL_API_KEY`, `CF_API_TOKEN`) tetap aman tanpa menimpanya.
5. **Dilarang Configuration Drift:** Perubahan konfigurasi non-rahasia (`vars`, `routes`, `triggers`, `hyperdrive`, `r2_buckets`, `alias`) dilarang diubah manual hanya di Cloudflare Dashboard tanpa mencatatnya di `wrangler.jsonc` dan mengirimkannya via `git push`.

## 2. Higienitas Rahasia Sebelum Commit

Sebelum menjalankan `git add` dan `git push`, jalankan `pnpm run lint:secrets` dan `git status -s` serta pastikan berkas berikut **tidak pernah** ikut ter-commit:
- `.env`, `.env.cf.secrets`, `.env.files.secrets`, `*.cf-secrets*`
- `.cf-assets/`, `.wrangler/`, `dist/`, `.turbo/`
- Nilai rahasia nyata (`AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `FILES_SIGNING_SECRET`, `DATABASE_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CF_API_TOKEN`, `EMAIL_API_KEY`, atau API key AI pengguna). Rahasia produksi hanya diunggah terenkripsi via `wrangler secret put` atau `wrangler secret bulk`.

## 3. Prosedur Operasional Standar

Ikuti prosedur langkah demi langkah pada skill `.agents/skills/uussrir-github-deploy-sync/SKILL.md` setiap kali merilis atau memperbarui konfigurasi Cloudflare.
