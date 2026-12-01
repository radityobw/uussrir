---
trigger: always_on
---

# Aturan Mutlak Sinkronisasi GitHub Setiap Deploy Cloudflare (`uussrir.my.id`)

Repositori GitHub (`origin/main` dan `origin/dev`) adalah sumber kebenaran tunggal (*single source of truth*) untuk seluruh kode aplikasi, konfigurasi Worker, workflow cadangan, dokumentasi, rules, dan skills. **Dilarang keras memperbarui atau men-deploy Cloudflare saja tanpa menyinkronkan perubahan ke GitHub.**

## 1. Larangan Deploy Sepihak Tanpa Git Commit & Push

1. **Wajib Commit & Push Saat Deploy:** Setiap kali menjalankan deployment ke Cloudflare (`prod`, `staging`, `app`, `www`, `files`, `stg-app`, atau `stg`), seluruh perubahan kode maupun konfigurasi `wrangler.jsonc` yang lulus gerbang QA **wajib** di-commit ke branch `main`, lalu di-push ke `origin/main` dan diselaraskan ke `origin/dev` pada sesi pekerjaan yang sama.
2. **Dilarang Configuration Drift di Dashboard Cloudflare:** Perubahan konfigurasi non-rahasia (`vars`, `routes`, `triggers`, `hyperdrive`, `r2_buckets`, `alias`) dilarang diubah langsung hanya lewat Cloudflare Dashboard tanpa mencatatnya ke berkas `wrangler.jsonc` masing-masing Worker dan melakukan push ke GitHub.
3. **Kesesuaian Kode Workflow GitHub Actions:** Perbaikan pada skrip infrastruktur (seperti `infra/scripts/backup-pg.sh`, `infra/scripts/backup-crypto.mjs`, `.github/workflows/backup-postgres.yml`, atau `infra/scripts/deploy-cloudflare.ps1`) wajib ikut di-push ke `origin/main` dan `origin/dev` sebelum menyatakan perbaikan selesai.

## 2. Higienitas Rahasia Sebelum Commit

Sebelum menjalankan `git add` dan `git push`, jalankan `git status -s` dan pastikan berkas berikut **tidak pernah** ikut ter-commit:
- `.env`, `.env.cf.secrets`, `.env.files.secrets`, `*.cf-secrets*`
- `.cf-assets/`, `.wrangler/`, `dist/`, `.turbo/`
- Nilai rahasia nyata (`AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `FILES_SIGNING_SECRET`, `DATABASE_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CF_API_TOKEN`, `EMAIL_API_KEY`, atau API key AI pengguna). Rahasia produksi hanya diunggah terenkripsi via `wrangler secret put` atau `wrangler secret bulk`.

## 3. Prosedur Operasional Standar

Ikuti prosedur langkah demi langkah pada skill `.agents/skills/uussrir-github-deploy-sync/SKILL.md` setiap kali melakukan rilis atau perubahan konfigurasi Cloudflare.
