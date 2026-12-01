---
name: uussrir-public-repo-secret-pii-guard
description: >-
  Runbook wajib sebelum commit dan push ke repositori publik radityobw/uussrir untuk memblokir
  kebocoran API key, token, private key, dump database, serta data pribadi siswa/guru (UU PDP).
---

# Pencegahan Kebocoran Secret & Data Nyata pada Repo Publik

Gunakan skill ini setiap kali mempersiapkan commit ke `origin/main` atau `origin/dev`, menambahkan integrasi eksternal baru, membuat dokumentasi operasional, atau meninjau PR pada repositori publik `radityobw/uussrir`.

## Langkah 1: Jalankan Pemindai Kebersihan Repo Publik (`check_public_repo_hygiene.ps1`)

Di Windows maupun Linux (`pwsh`), jalankan:

```powershell
pnpm run lint:secrets
```

Atau langsung memanggil skrip:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/uussrir-public-repo-secret-pii-guard/scripts/check_public_repo_hygiene.ps1
```

Skrip memverifikasi 4 gerbang sekaligus:
1. **`[1/4]` Berkas Terlarang:** Memastikan tidak ada `.env`, `.env.cf.secrets`, `.env.files.secrets`, `*.cf-secrets*`, `*.pem`, `*.key`, `*.dump`, `*.dump.enc`, `backup-*.json`, `*.sqlite`, `*.db`, `.local-demo-state.json*`, atau ekspor CSV/XLSX data nyata.
2. **`[2/4]` Literal Secret Beresiko Tinggi:** Memindai `apps/`, `packages/`, `infra/`, `docs/`, `.github/`, `.agents/`, dan root agar bebas token nyata Brevo (`xkeysib-...`), Gemini (`AIza...` panjang penuh), OpenAI/Anthropic/OpenRouter (`sk-...`), GitHub PAT (`ghp_` / `github_pat_`), AWS/R2 (`AKIA...`), Private Key PEM, serta URI `postgresql://` non-lokal.
3. **`[3/4]` Identitas Sensitif UU PDP:** Memblokir kemunculan NIP ASN 18 digit atau NIK 16 digit pada kode/dokumen non-tes.
4. **`[4/4]` Penjaga `.gitignore`:** Memastikan seluruh pola berkas secret dan cadangan tetap tercantum di `.gitignore`.

## Langkah 2: Aturan Menulis Dokumentasi, Contoh Env, & Tes

- Di `docs/` atau `README.md`, selalu pakai placeholder pendek atau terpotong (contoh: `AIza...`, `xkeysib-...`, `YOUR_API_KEY`), jangan pernah menempel token uji sungguhan.
- Di `.env.example`, gunakan nilai lokal atau placeholder (`change-me-...`, `postgresql://postgres:postgres@localhost:5432/uussrir`).
- Di `apps/api-worker/tests/`, gunakan prefix sintetik yang jelas palsu (`AIzaTestKey`, `xkeysib-secret-test-key-never-leak`, `AKIATESTKEY12345`) dan pastikan `.github/secret_scanning.yml` hanya mengecualikan direktori tes tersebut.
- Saat menulis kode backend, jangan pernah mencantumkan `apiKey`, `secret`, `token`, atau `DATABASE_URL` di pesan error maupun audit log.

## Langkah 3: Tinjau Output `git status -s` & `git diff --cached` Sebelum Push

Sebelum `git push origin main` dan `git push origin main:dev`:
1. Pastikan hanya berkas sumber, konfigurasi non-rahasia (`wrangler.jsonc` tanpa secret), workflow, dan dokumentasi yang masuk ke staging Git.
2. Jika suatu saat secret terlanjur masuk commit publik: **cabut/ganti secret di penyedia terlebih dahulu** (`wrangler secret put` + GitHub Secrets), baru bersihkan kode/riwayat.
