---
name: anti-ai-slop-editorial
description: >-
  Use this skill when writing or reviewing UI copy, documentation, portfolio text, UI layouts,
  test titles, or code comments for Uus Teaching Workspace so all content stays natural,
  visually grounded in brand tokens, UU PDP compliant, and passes automated anti-slop checks.
---

# Anti-AI-Slop Editorial, Design & Code Hygiene Workflow

Panduan lengkap ciri dan taksonomi AI slop tersedia di [references/ai-slop-taxonomy.md](./references/ai-slop-taxonomy.md).

## Fakta Terverifikasi Profil Pemilik (Single Source of Truth)

- **Nama Resmi**: Uus Sri Rahayuningsih, S.Pd.
- **Instansi**: SMP Negeri 4 Kota Serang, Banten (Akreditasi A, NPSN `20605166`, Jl. Juhdi No. 20).
- **Jabatan & Masa Kerja**: Guru Bahasa Inggris ASN (Pembina IV/a), mengajar sejak Desember 2000 (25+ tahun).
- **Almamater**: Lulusan **Universitas Pendidikan Indonesia (UPI)**.
- **Pengembangan Profesional**: Alumna **PKGBI 2024** (Kemendikbudristek) dan peserta kursus **TESOL** (*Teaching and Assessing Young Learners*, TESOL International Association & U.S. Department of State).
- **Batasan Privasi UU PDP**: Dilarang memuat NIP atau tanggal lahir lengkap pada halaman web publik (`apps/portfolio` maupun `apps/web`).

## 4 Dimensi Pencegahan AI Slop

1. **Penulisan & Nada**: Hindari `U+2014` (em-dash), `U+2013` (en-dash), curly quotes (`U+2018`/`U+2019`/`U+201C`/`U+201D`), negative parallelism ("bukan sekadar X melainkan Y"), trikolon paksa (3 kata sifat berderet), dan buzzword AI.
2. **Desain Visual**: Kunci ke palet `uussrir.png` (`#0D3B66`, `#FAF8F5`, `#F6E8D2`, `#C79A3A`, `#D65A71`, `#5F8F72`). Tolak gradien ungu/indigo/cyan SaaS generik, blob `blur-3xl`, `animate-ping`, dan emoji/kilau dekoratif di tombol standar.
3. **Kebersihan Kode**: Pakai ulang `@uussrir/validators` & `@uussrir/adapters`, hindari komentar tutorial yang mengulang sintaks, serta larang blok `catch {}` kosong.
4. **Verifikasi Otomatis**: Jalankan linter mekanis sebelum menyerahkan hasil ke pengguna.

## Prosedur Audit Otomatis

Jalankan dari root workspace `d:\Downloads\uussrir`:

```powershell
pnpm run lint:slop
```

Atau panggil langsung skrip PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/anti-ai-slop-editorial/scripts/check_ai_slop.ps1
```

Pastikan semua 6 pengecekan (`Unicode & Invisible`, `Copywriting Cliche`, `UI Visual Slop`, `Code Hygiene`, `UU PDP Privacy`, dan `UI Layman's Terms / Zero Dev Jargon`) berstatus `[PASS]` dan menghasilkan `ALL ANTI-AI-SLOP CHECKS PASSED (0 violations)` dengan kode keluar `0`.
