---
name: uussrir-phase-gate-qa
description: >-
  Use this skill to run the full monorepo build, TypeScript typecheck, Vitest phase gate suites,
  and anti-AI-slop Unicode dash verification cleanly inside the Windows PowerShell 5.1 sandbox.
---

# Phase Gate QA Verification Procedure

## Aturan Eksekusi Windows Sandbox

1. Jalankan `pnpm run qa`, `pnpm run build`, `pnpm run typecheck`, dan `pnpm run test` di dalam sandbox (`BypassSandbox: false`).
2. Gunakan `pnpm install` / `pnpm add` di luar sandbox (`BypassSandbox: true`) hanya bila menambah dependensi baru.
3. Jangan gunakan operator `&&` di PowerShell 5.1. Jalankan skrip QA optimal di bawah ini (fail-fast Anti-AI-Slop -> Node parallel SHA-256 cached build -> Vitest multi-thread):

```powershell
pnpm run qa
```

Untuk build ulang paksa tanpa cache (`--force`) plus `typecheck --force`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/skills/uussrir-phase-gate-qa/scripts/verify_phase.ps1 -Full
```

## Apa yang Diverifikasi Skrip

1. `[1/3]` `.agents/skills/anti-ai-slop-editorial/scripts/check_ai_slop.ps1` (audit single-pass dengan cache memori untuk 6 gerbang: karakter terlarang, klise AI, visual slop, kebersihan kode, privasi UU PDP, dan UI bahasa awam bebas jargon dev).
2. `[2/3]` `node scripts/run-qa-build.mjs build` (build & pengecekan tipe TypeScript paralel 3 gelombang dengan cache SHA-256 lokal `.turbo/local-build-cache.json`).
3. `[3/3]` `vitest run --root apps/api-worker --config vitest.config.ts` (pool thread paralel seluruh berkas `tests/phase*.test.ts`).
4. **Paritas CRUD AI untuk Fitur Baru:** Pastikan setiap fase yang menambah fitur guru menyertakan uji Vitest untuk Asisten Mengajar (RBAC `GET /api/v1/ai/tools`, CRUD bahasa Indonesia alami Tier 0/1/2, 1-Click Undo, blokir Tier 3, serta refresh UI via `uussrir:workspace-mutated`) sesuai rule `uussrir-ai-copilot-crud.md` dan skill `uussrir-ai-copilot-crud`.

## Penanganan Kegagalan

- Jika test gagal resolusi modul `pnpm`, pastikan root `package.json` menjalankan `vitest run --root apps/api-worker --config apps/api-worker/vitest.config.ts` dan test file terletak di `apps/api-worker/tests/`.
- Jangan biarkan command multiline menggantung di background; periksa status atau matikan task macet sebelum mengulang.
