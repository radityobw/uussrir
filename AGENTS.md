# Uus Teaching Workspace Rules (`uussrir.my.id`)

Workspace monorepo untuk **Uus Sri Rahayuningsih, S.Pd.** (Guru Bahasa Inggris ASN di SMP Negeri 4 Kota Serang, alumni Universitas Pendidikan Indonesia / UPI, mengajar sejak Desember 2000).

## Arsitektur 4 Zona

- `uussrir.my.id` (`apps/portfolio`): Portofolio publik SSG + 3D GLB Logo Storytelling (`uussrir.glb`) + redirect `/join`, `/login`, `/s/:token`.
- `app.uussrir.my.id` (`apps/web` + `apps/api-worker`): Portal Guru, Portal Siswa, Live Classroom/Smartboard, dan Guest Exam Runner (`same-origin /api/*`).
- `files.uussrir.my.id`: Domain aset terisolasi (S3/R2 presigned GET URL + `Content-Security-Policy: default-src 'none'; sandbox`).

## Aturan Mutlak

1. **Zero AI Slop & Zero Unicode Dash**: Dilarang menggunakan karakter `U+2014` (em-dash) atau `U+2013` (en-dash) di UI, kode, dokumentasi, maupun jawaban ke user. Gunakan koma, titik dua, tanda kurung, atau hyphen ASCII `-`.
2. **Privasi UU PDP**: Dilarang mempublikasikan NIP maupun tanggal lahir lengkap pada halaman web publik. Akun siswa di bawah 18 tahun wajib memiliki catatan persetujuan orang tua/wali (`consents`) sebelum aktivasi.
3. **Portabilitas Infra-Agnostic (ADR-013)**: Kode domain di `apps/*` dan `packages/*` dilarang mengimpor SDK vendor cloud secara langsung (Neon serverless HTTP, `@upstash/redis`, Google KMS, Cloudflare Pages Functions). Gunakan interface di `@uussrir/adapters` dan standard 12-Factor environment variables.
4. **Soft Delete & Pre-Retrieval RBAC (ADR-007 & ADR-009)**: Seluruh query repositori aktif wajib memakai filter `deleted_at IS NULL` (`activeOnly()`). Pipeline Hybrid RAG wajib memfilter `workspaceId`, `deleted_at IS NULL`, serta hak akses peran/kelas sebelum melakukan pemeringkatan atau pengiriman konteks ke LLM.
5. **Isolasi WebGL 3D (ADR-015)**: Three.js / WebGL hanya dimuat di `apps/portfolio`. Dilarang memuat runtime 3D di `apps/web` (Portal Siswa maupun Exam Runner).
6. **Windows PowerShell 5.1**: Jangan pernah memakai operator `&&` di command shell. Gunakan `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`. Jalankan `pnpm run build`, `pnpm run typecheck`, `pnpm run test`, dan `pnpm run lint:slop` di dalam sandbox; jalankan `pnpm install` / `pnpm add` di luar sandbox.
7. **Bahasa Awam & UX Intuitif (Layman's Terms First)**: Pengguna utama adalah guru senior non-teknis. Seluruh teks antarmuka di `apps/web` dan `apps/portfolio` wajib memakai bahasa Indonesia sehari-hari tanpa jargon pengembang (`M01`-`M09`, `RAG`, `RRF`, `DAG`, `Tier 0-3`, `BYOK`, `SQL`, `SEB SHA-256`, `ConfigKeyHash`) dan wajib menerjemahkan enum mentah `snake_case`. Tombol **Asisten AI** hanya boleh tampil satu kali di pojok kanan atas untuk membuka panel kanan (tanpa duplikat di panel kiri).
8. **Zero Overflow Lintas Perangkat & Asisten AI Multimodal**: Setiap halaman wajib bebas overflow horizontal di semua ukuran layar (ponsel 360px, tablet 768px, desktop 3-panel 1280px, dan layar lebar 1440px+) dengan memakai CSS Container Queries (`@container` / `@xl:` / `@4xl:`) pada panel utama serta `min-w-0` dan `minmax(0, 1fr)` pada kolom dan `<select>`. Panel **Asisten Mengajar** wajib mendukung lampiran multimodal (`Foto`, `Video`, `Suara`, `Rekam` mikrofon, dan `File` dokumen dengan pratinjau langsung di chat, menolak SVG, serta menyamarkan teks identitas siswa).
9. **Paritas CRUD Penuh Asisten AI (Semua Fitur Lama & Baru)**: Setiap modul dan entitas kerja guru yang ada maupun fitur baru yang akan diimplementasikan di masa depan wajib terhubung penuh ke mesin CRUD **Asisten Mengajar** (`apps/api-worker/src/ai/copilot-crud-engine.ts`, `apps/api-worker/src/routes/ai.ts`, `apps/web/src/components/AiCopilotDock.tsx`, dan auto-refresh `uussrir:workspace-mutated` di `apps/web/src/App.tsx`) lengkap dengan baca/cari otomatis (Tier 0), tambah/ubah/duplikasi dengan 1-Click Undo (Tier 1), konfirmasi eksplisit untuk terbit/consent/hapus/pulihkan (Tier 2), blokir permanen aksi sensitif (Tier 3), parser bahasa Indonesia alami, label UI ramah awam, dan pengujian Vitest.
10. **Sinkronisasi GitHub Setiap Deploy (GitHub Push sebagai Jalur Utama)**: **Jalur Utama** deployment ke Cloudflare adalah push ke GitHub (`.github/workflows/deploy-cloudflare.yml`: `origin/dev` -> Staging `stg-app`/`stg`, `origin/main` -> Production `app`/`www`/`files`), sehingga deployment rutin tidak bergantung pada `wrangler` lokal dan tetap menjaga Cloudflare Worker Secrets yang sudah terpasang tetap aman. Wrangler lokal (`infra/scripts/deploy-cloudflare.ps1`) hanya dipakai untuk bootstrap/rotasi secret atau pemulihan darurat, dan setiap perubahan kode maupun `wrangler.jsonc` wajib di-commit serta di-push ke `origin/main` dan `origin/dev` tanpa berkas rahasia sementara (`.env.cf.secrets`, `.env.files.secrets`, `*.cf-secrets*`). Ikuti rule `uussrir-github-deploy-sync.md` dan skill `uussrir-github-deploy-sync`.
11. **Pencegahan Kebocoran Secret & Data Nyata di Repo Publik**: Repositori GitHub bersifat **Publik** dengan lisensi tertutup non-komersial wajib atribusi `radityobw`. Dilarang keras memasukkan API key, token, private key, string koneksi database jarak jauh, backup/dump PostgreSQL, maupun data pribadi/sekolah nyata (NIP, NIK, NISN, nilai asli, berkas siswa nyata) ke riwayat Git. Wajib lulus `pnpm run lint:secrets` (`check_public_repo_hygiene.ps1`) sebelum setiap `git commit` dan `git push`. Ikuti rule `uussrir-public-repo-secret-pii-guard.md` dan skill `uussrir-public-repo-secret-pii-guard`.

## Direktori Rules & Skills

- Rules aktif di `.agents/rules/`:
  - `anti-ai-slop.md` (selalu aktif)
  - `uussrir-ai-copilot-crud.md` (selalu aktif; wajib memastikan setiap fitur lama maupun baru dapat di-CRUD oleh Asisten AI)
  - `uussrir-github-deploy-sync.md` (selalu aktif; menetapkan GitHub Push CI/CD sebagai jalur utama deploy Cloudflare dan menjaga sinkronisasi `origin/main` serta `origin/dev`)
  - `uussrir-public-repo-secret-pii-guard.md` (selalu aktif; memblokir kebocoran secret maupun data nyata sekolah UU PDP di repositori publik)
  - `uussrir-design-taste.md` (saat menyentuh UI, CSS, `apps/web`, atau `apps/portfolio`)
  - `uussrir-layman-ux.md` (saat menyentuh copy, navigasi, label status, atau ergonomi guru di `apps/web` / `apps/portfolio`)
  - `uussrir-security-uupdp.md` (saat menyentuh auth, upload, RAG, asesmen, AI, trash, atau DB)
  - `uussrir-infra-portability.md` (saat menyentuh adapter, storage, queue, cache, env, atau Docker)
- Skills khusus di `.agents/skills/`:
  - `anti-ai-slop-editorial`
  - `uussrir-github-deploy-sync`
  - `uussrir-public-repo-secret-pii-guard`
  - `uussrir-ai-copilot-crud`
  - `uussrir-layman-educator-ux`
  - `threejs-scroll-3d-brand`
  - `uussrir-materials-rag-trash`
  - `uussrir-students-forms-uupdp`
  - `uussrir-curriculum-rpm-export`
  - `uussrir-assessments-live-grading-ai`
  - `uussrir-multimodal-seb-v11`
  - `uussrir-offline-sync-v20`
  - `uussrir-phase-gate-qa`
