---
trigger: always_on
---

# AI Copilot Full-Workspace CRUD Parity Rule (Fitur Lama & Fitur Baru)

Setiap modul dan entitas kerja guru yang sudah ada maupun **setiap fitur baru yang akan diimplementasikan di masa depan** pada Uus Teaching Workspace (`uussrir.my.id`) **wajib** memiliki paritas penuh CRUD (Baca/Cari, Tambah, Ubah, Duplikasi, Terbit/Bagikan, Hapus Aman ke Tempat Sampah, Pulihkan, dan Pembatalan Cepat) melalui panel **Asisten Mengajar** (`apps/api-worker/src/ai/copilot-crud-engine.ts`, `apps/api-worker/src/routes/ai.ts`, `apps/web/src/components/AiCopilotDock.tsx`, dan `apps/web/src/App.tsx`).

## 1. Kewajiban Paritas Setiap Fitur Baru & Fitur Eksisting

Saat menambah atau memperluas fitur kerja guru apa pun, implementasi belum dianggap selesai sebelum seluruh lapisan berikut tersambung ke Asisten Mengajar:

1. **Katalog Tool & Klasifikasi Tier (Owner-Only Class B):**
   - Daftarkan operasi **Baca/Cari/Ringkas** di `TIER_0_READ_TOOLS` (berjalan otomatis untuk Owner).
   - Daftarkan operasi **Tambah/Ubah/Duplikasi ringan** di `TIER_1_REVERSIBLE_TOOLS` (berjalan otomatis + mencatat snapshot 1-Click Undo).
   - Daftarkan operasi **Berdampak Luas** (bagikan ke publik/siswa, terbitkan formulir/kuis/nilai, catat persetujuan orang tua UU PDP, hapus ke Tempat Sampah, dan pulihkan dari Tempat Sampah) di `TIER_2_CONFIRM_TOOLS` (wajib melewati kartu persetujuan eksplisit Guru sebelum dieksekusi).
   - Daftarkan metadata seluruh tool baru ke `COPILOT_TOOL_CATALOG` agar terekspos melalui `GET /api/v1/ai/tools` (khusus Owner, wajib `403` bagi akun siswa).
   - Pertahankan blokir keras `403 AI_TIER3_FORBIDDEN` di `TIER_3_FORBIDDEN_TOOLS` (`read_byok_keys`, `raw_sql`, `read_audit_logs`, `modify_rbac`, `read_secrets`, `delete_workspace`, `purge_trash_permanently`) baik untuk panggilan tool eksplisit maupun perintah teks bebas.

2. **Parser Bahasa Indonesia Alami (`resolveCopilotIntent`):**
   - Tambahkan pengenalan kalimat perintah bahasa Indonesia sehari-hari pada `resolveCopilotIntent()` di `apps/api-worker/src/ai/copilot-crud-engine.ts` di samping dukungan parameter eksplisit `requestedTool` + `toolArgs`.
   - Selalu evaluasi entitas spesifik (seperti `kurikulum`, `kuis`, `ujian`, `formulir`, `rpm`, `lkm`, `kalender`, `nilai`, `siswa`, `folder`, `pengumuman`) terlebih dahulu sebelum memeriksa kata pengubah umum seperti `kelas` agar kalimat seperti *"Tambah kurikulum kelas 8..."* atau *"Buat kuis kelas 8A..."* tidak salah diarahkan ke `create_class` / `delete_class`.

3. **1-Click Undo, Konfirmasi Eksplisit, Audit Log, & Penjaga Privasi:**
   - Setiap aksi Tier 1 di `executeTier1Tool()` wajib menyimpan `beforeState` via `store.createAiMutationSnapshot(...)` dan menyediakan logika pemulihan penuh di `undoCopilotMutation()` (baik untuk menghapus entitas baru hasil AI maupun mengembalikan nilai sebelum diubah).
   - Setiap aksi Tier 2 wajib disiapkan melalui `prepareTier2Workflow()` dan dijalankan lewat `executeTier2Tool()` setelah disetujui Owner (`POST /api/v1/ai/workflows/:id/confirm`), mengembalikan status workflow `'completed'`, menulis audit log, menjaga filter `deleted_at IS NULL`, membersihkan edge cache saat visibilitas publik ditutup, serta menerapkan `sanitizeCopilotMarkdown()` dan `pseudonymizeStudentText()`.
   - AI Class A (`POST /api/v1/grading/ai-evaluate`) tetap strictly zero-write-tools dan tidak pernah ikut menjalankan tool CRUD.

4. **Antarmuka Bahasa Awam & Live Refresh UI:**
   - Tambahkan judul aksi ramah guru pada `getFriendlyActionTitle()`, tombol pintas halaman pada `getRouteLinkLabel()`, serta contoh perintah pada laci `ALL_MODULE_EXAMPLES` di `apps/web/src/components/AiCopilotDock.tsx` tanpa membocorkan istilah teknis (`Tier 0-3`, `RAG`, `DAG`, `SQL`, `BYOK`, `Smart Trash`, maupun enum `snake_case`).
   - Pastikan setiap eksekusi Tier 1, konfirmasi Tier 2, dan pembatalan (*Undo*) di `AiCopilotDock.tsx` memancarkan event `uussrir:workspace-mutated` sehingga `workspaceRevision` di `apps/web/src/App.tsx` langsung menyegarkan modul guru yang sedang dibuka.

5. **Gerbang Uji Vitest Wajib (Definition of Done):**
   - Setiap fitur baru wajib memiliki pengujian Vitest terintegrasi yang memverifikasi: visibilitas katalog tool khusus Owner (`Siswa 403`), perintah teks bebas bahasa Indonesia untuk Baca (Tier 0), Tambah/Ubah + 1-Click Undo (Tier 1), Konfirmasi Terbit/Hapus/Pulihkan (Tier 2), serta penolakan Tier 3 (`403 AI_TIER3_FORBIDDEN`). Untuk langkah teknis lengkap, ikuti skill `uussrir-ai-copilot-crud`.
