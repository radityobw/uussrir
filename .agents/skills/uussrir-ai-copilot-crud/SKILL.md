---
name: uussrir-ai-copilot-crud
description: >-
  Use this skill whenever implementing a new workspace feature or extending an existing module so
  that Asisten Mengajar (AI Copilot) gets full Tier 0/1/2/3 CRUD parity, natural-language Indonesian
  intent routing, 1-Click Undo, Tier 2 confirmation cards, live UI refresh, and Vitest coverage.
---

# Engineering Workflow: AI Copilot Full-Workspace CRUD Parity

Ikuti daftar periksa 6 langkah ini **setiap kali menambah fitur baru atau memperluas modul guru** agar **Asisten Mengajar** selalu mampu melakukan CRUD penuh pada seluruh fitur tanpa melanggar pagar keamanan Class B maupun prinsip UX awam.

## Langkah 1: Petakan Tool & Klasifikasi Tier (Owner-Only)

Di `apps/api-worker/src/ai/copilot-crud-engine.ts`:

1. Tambahkan nama tool ke set tingkat keamanan yang sesuai:
   - `TIER_0_READ_TOOLS`: operasi baca/cari/ringkas (`list_<entitas>`).
   - `TIER_1_REVERSIBLE_TOOLS`: tambah/ubah/duplikasi draf atau entitas ringan (`create_<entitas>`, `update_<entitas>`, `duplicate_<entitas>`).
   - `TIER_2_CONFIRM_TOOLS`: publikasi/bagikan ke siswa/publik, consent UU PDP, hapus ke Tempat Sampah (`delete_<entitas>`), atau pulihkan dari Tempat Sampah.
   - `TIER_3_FORBIDDEN_TOOLS`: pastikan setiap operasi berisiko sistem (baca secret/kunci API, SQL mentah, ubah RBAC, baca log audit, hapus permanen/massal tanpa konfirmasi manual) tetap terblokir keras `403 AI_TIER3_FORBIDDEN`.
2. Daftarkan setiap tool baru di `COPILOT_TOOL_CATALOG` (dengan `name`, `tier`, `module`, `label` awam Bahasa Indonesia, dan `description`) agar langsung muncul pada `GET /api/v1/ai/tools` (khusus Owner, `403` untuk siswa).

## Langkah 2: Tambah Pengenalan Bahasa Alami (`resolveCopilotIntent`)

Di `apps/api-worker/src/ai/copilot-crud-engine.ts`:

1. Tambahkan pola pengenalan kata kerja + kata benda Bahasa Indonesia pada blok `isDelete`, `isPublish`, `isRestore`, `isCreate`, `isUpdate`, dan `isRead` di dalam `resolveCopilotIntent()`.
2. **Jebakan Urutan Entitas:** Periksa kata kunci entitas baru (`kurikulum`, `kuis`, `formulir`, `rpm`, `kalender`, `nilai`, atau fitur baru lainnya) **sebelum** cabang `kelas`, atau kecualikan entitas tersebut di cabang `kelas`. Dengan begitu kalimat seperti *"Buat kuis kelas 8A tentang Recount"* tidak salah masuk ke `create_class`.
3. Tetap dukung panggilan eksplisit lewat `requestedTool` dan `toolArgs` untuk tombol cepat UI maupun pengujian terstruktur.

## Langkah 3: Implementasikan Eksekusi Tier 0/1/2, Snapshot Undo, & Audit

1. **Tier 0 (`executeTier0Tool`):** Filter hanya data aktif (`deleted_at IS NULL`), batasi hasil agar ringkas, sanitasi keluaran lewat `sanitizeCopilotMarkdown()`, dan sertakan `actionRoute` tujuan.
2. **Tier 1 (`executeTier1Tool` + `undoCopilotMutation`):**
   - Jalankan mutasi ke `WorkspaceStore`, tulis audit log, dan panggil `store.createAiMutationSnapshot(...)` dengan `beforeState` lengkap (`createdByAi: true` jika baru dibuat, atau field sebelum diubah jika update).
   - Tambahkan cabang pemulihan di `undoCopilotMutation()` agar klik **Batalkan Perubahan** (`POST /api/v1/ai/mutations/:id/undo`) dapat membatalkan ciptaan AI (soft-delete/hapus draf) maupun memulihkan nilai lama dengan bersih.
3. **Tier 2 (`prepareTier2Workflow` + `executeTier2Tool`):**
   - Siapkan deskripsi dampak awam untuk kartu konfirmasi di `prepareTier2Workflow()`.
   - Jalankan aksi nyata di `executeTier2Tool()` setelah disetujui via `POST /api/v1/ai/workflows/:id/confirm` (status akhir workflow harus `'completed'`), tulis audit log, dan panggil `adapters.edgeCache.purge(...)` bila konten berubah dari `public` menjadi `class`/`private` atau dihapus.

## Langkah 4: Hubungkan UI Bahasa Awam & Live Refresh

1. Di `apps/web/src/components/AiCopilotDock.tsx`:
   - Tambahkan pemetaan judul ramah guru pada `getFriendlyActionTitle()`.
   - Tambahkan label tombol pintas pada `getRouteLinkLabel()` sesuai `actionRoute` fitur baru.
   - Tambahkan contoh perintah pada `ALL_MODULE_EXAMPLES` agar muncul di laci **Lihat Contoh Semua Fitur**, tanpa jargon pengembang maupun `snake_case`, dan tanpa karakter `U+2014` / `U+2013`.
   - Pastikan mutasi Tier 1, konfirmasi Tier 2, dan pembatalan (*Undo*) tetap memancarkan event `window.dispatchEvent(new CustomEvent('uussrir:workspace-mutated', ...))`.
2. Di `apps/web/src/App.tsx`, pertahankan listener `uussrir:workspace-mutated` yang menaikkan `workspaceRevision` pada pembungkus `<div key={\`ws-rev-\${workspaceRevision}\`}>` agar halaman fitur baru langsung memuat data terbaru tanpa reload manual.

## Langkah 5: Tulis Pengujian Vitest Lintas Modul

Buat atau perluas file test (ikuti pola `apps/api-worker/tests/phase30-ai-full-crud-copilot.test.ts`):

- Gunakan harness `parseEnv` dengan `AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `APP_BASE_URL`, `DATABASE_URL: 'memory://local'`, dan `AI_DAILY_DEFAULT_BUDGET_USD: '5'` (saat merangkai banyak panggilan AI dalam satu skenario), `AdapterRegistry` (`aiGateway`, `embeddings`, dll.), serta `await createSeededDemoStore(adapters.embeddings)`.
- Uji RBAC `GET /api/v1/ai/tools` (Owner `200`, Siswa `403`), perintah teks bebas Bahasa Indonesia untuk Read (Tier 0), Create/Update + 1-Click Undo (Tier 1), Confirm (Tier 2 dengan `workflow.status === 'completed'`), penolakan Tier 3 (`403 AI_TIER3_FORBIDDEN`), dan pengecekan statis `AiCopilotDock.tsx` + `App.tsx`.

## Langkah 6: Verifikasi Penuh Sebelum Selesai

Jalankan seluruh gerbang QA di Windows PowerShell 5.1 sandbox (`BypassSandbox: false`):

1. `powershell -ExecutionPolicy Bypass -File .\.agents\skills\anti-ai-slop-editorial\scripts\check_ai_slop.ps1` (wajib 0 pelanggaran).
2. `pnpm run build` (semua workspace package `Done`).
3. `pnpm run typecheck` (semua workspace package `Done`).
4. `pnpm run test` (seluruh test file Vitest lulus tanpa regresi pada Phase 4, Phase 7, Phase 29, Phase 30, maupun fase baru).
