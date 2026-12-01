---
trigger: always_on
---

# Aturan Mutlak Pencegahan Kebocoran Secret & Data Nyata di Repo Publik (`uussrir.my.id`)

Repositori GitHub `radityobw/uussrir` bersifat **Publik** dengan lisensi tertutup non-komersial. Setiap kontributor maupun agen AI **wajib** mencegah masuknya rahasia (*secret*) maupun data pribadi/sekolah nyata (*UU PDP*) ke riwayat Git.

## 1. Larangan Mutlak Commit Rahasia (*Zero Secret Leaks*)

Dilarang menaruh atau meng-commit:
- Berkas lingkungan & secret lokal: `.env`, `.env.local`, `.env.*.secrets`, `.env.cf.secrets`, `.env.files.secrets`, `*.cf-secrets*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`.
- API key, token, atau password nyata penyedia mana pun (`CLOUDFLARE_API_TOKEN`, `CF_API_TOKEN`, `AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `FILES_SIGNING_SECRET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `EMAIL_API_KEY` Brevo/Resend, `BACKUP_ENCRYPTION_PASSPHRASE`, `DATABASE_URL` Neon/Postgres jarak jauh, `AIza...` Gemini, `sk-proj-...` OpenAI, `sk-ant-...` Anthropic, `sk-or-v1-...` OpenRouter, `ghp_...`/`github_pat_...` GitHub).
- Rahasia produksi hanya boleh disuntikkan ke **Cloudflare Worker Secrets** (`wrangler secret put/bulk`) atau **GitHub Repository Secrets**.

## 2. Larangan Mutlak Commit Data Nyata Sekolah & PII (UU PDP)

Dilarang menyimpan ke repositori Git segala bentuk data produksi sekolah atau pribadi nyata:
- Salinan database & backup: `*.dump`, `*.dump.enc`, `*.backup.sql`, `backup-*.json`, `backup-*.enc.json`, `*.sqlite`, `*.db`, `.local-demo-state.json*`.
- Daftar siswa nyata, data nilai asli, kiriman formulir nyata, foto tulisan tangan / rekaman suara asli siswa (`*.csv`, `*.xlsx` non-fixture uji).
- Data pribadi sensitif pemilik (**NIP ASN**, **tanggal lahir lengkap**, nomor HP pribadi, alamat rumah, NIK/NISN nyata).
- Seluruh unit test & demo seed wajib hanya memakai nilai fiktif sintetik yang jelas (misal `localhost`, `example.com`, `20260801`, `AIzaTestKey...`, `GuruUus!2026`).

## 3. Gerbang Pemindaian Otomatis Sebelum Setiap Commit & Push

Setiap kali hendak menjalankan `git commit` atau `git push`, wajib memastikan:
1. Pemeriksaan `.gitignore` mencakup pola secret, backup, dan state lokal.
2. Pemindai otomatis lulus bersih:
   `powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/uussrir-public-repo-secret-pii-guard/scripts/check_public_repo_hygiene.ps1` (atau `pnpm run lint:secrets`).
3. Menjalankan pemeriksaan `git status -s` dan meninjau diff sebelum `git add` / `git commit` bila menyentuh berkas sensitif.

## 4. Prosedur Darurat Jika Terlanjur Ter-Commit ke Repo Publik

Karena riwayat Git publik langsung terbaca bot pemindai dalam hitungan detik:
1. **Putar / cabut kunci terlebih dahulu (PRIORITAS UTAMA):** segera revoke & buat ulang token/key/password tersebut di dashboard penyedia (Cloudflare, Neon, Brevo, Gemini/OpenAI, atau GitHub) sebelum melakukan apa pun di Git. Menghapus file pada commit berikutnya saja **tidak** mengamankan kunci yang sudah masuk riwayat Git.
2. Perbarui secret baru lewat `wrangler secret put` dan GitHub Secrets.
3. Jika perlu membersihkan riwayat commit (`git filter-repo`), koordinasikan force-push dengan pemilik repositori dan audit seluruh log akses.
