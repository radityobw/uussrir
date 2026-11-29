---
trigger: model_decision
description: >-
  Enforces non-technical layman Indonesian copywriting, raw-enum translation, single right-dock AI UX,
  and senior-educator ergonomics across apps/web and apps/portfolio for Ibu Uus Sri Rahayuningsih, S.Pd.
---

# Layman's Terms & Educator-First Intuitive UX Rule

Terapkan aturan ini setiap kali merancang, menulis, atau mengubah UI, navigasi, label status, pesan error, maupun dialog konfirmasi di `apps/web/**` dan `apps/portfolio/**`.

1. **Persona Utama**:
   - Pengguna utama ruang kerja adalah **Ibu Uus Sri Rahayuningsih, S.Pd.**, guru Bahasa Inggris senior yang berfokus pada mengajar, bukan istilah rekayasa perangkat lunak.
   - Setiap judul, tombol, status, notifikasi, dan panduan singkat harus langsung dipahami dalam sekali baca oleh pengguna non-teknis.

2. **Zero Jargon Pengembang di Permukaan UI**:
   - Dilarang menampilkan kode modul internal (`M01` sampai `M09`, `Phase 5 Ready`, `v1.1`).
   - Dilarang menampilkan akronim arsitektur atau keamanan di UI (`Hybrid RAG`, `RRF`, `Conditional DAG`, `SEB SHA-256`, `ConfigKeyHash`, `Pre-Retrieval RBAC`, `Stored XSS`, `Edge Cache`, `Formula Injection`, `append-only`, `Tier 0-3`, `Class A/B`, `BYOK`, `SQL`, `before_state`, `Sandboxed Assets`, `Root Vault`, `Auto-Provision`, `Smart Trash`, `Command Palette`).
   - Dilarang menampilkan nilai enum mentah berformat `snake_case` (`pending_consent`, `ready_for_activation`, `in_progress`, `auto_draft`, `needs_review`). Selalu petakan ke label Bahasa Indonesia yang wajar sebelum dirender.

3. **Pemisahan Lapisan Teknis vs Lapisan UI**:
   - Pertahankan kontrak API, payload backend (`requestedTool`, `sebConfigKeyHash`), skema database, guard keamanan, dan frasa konfirmasi literal (`HAPUS PERMANEN`) pada lapisan API dan validator.
   - Di lapisan UI, bungkus istilah tersebut dengan judul serta penjelasan manusiawi.

4. **Ergonomi Navigasi & 1 Pintu Asisten AI**:
   - Kelompokkan menu kiri guru berdasarkan tugas harian (`Mengajar`, `Kelas & Nilai`, `Lainnya`) dengan ukuran huruf nyaman dibaca (`>= 14px` / `text-sm`), judul halaman dinamis pada header atas, dan drawer navigasi untuk layar ponsel.
   - Tombol **Asisten AI** (`Ctrl+L`) hanya tampil satu kali di pojok kanan atas untuk membuka atau menutup panel geser kanan (`Asisten Mengajar`). Dilarang menduplikasi tombol AI Copilot di sidebar kiri maupun kartu dashboard.
   - Pertahankan ukuran teks wacana soal Exam Runner minimal `16px` (`text-base`).

5. **Asisten AI Multimodal & Pratinjau Media Langsung**:
   - Panel **Asisten Mengajar** di sisi kanan wajib menyediakan tombol pemilihan media berbahasa sehari-hari (`Foto`, `Video`, `Suara`, `File`, dan `Rekam` suara mikrofon) serta mendukung seret-lepas (drag-drop) maupun tempel gambar.
   - Lampiran tampil langsung di gelembung chat secara aman (`<img>`, `<video controls>`, `<audio controls>`, dan kartu dokumen dengan ukuran file) tanpa melampaui lebar gelembung (`max-w-full overflow-hidden`).
   - Tolak format `.svg` / `image/svg+xml` serta file melebihi batas ukuran dengan pesan ramah, dan terapkan penyamaran identitas siswa sebelum teks lampiran diteruskan ke AI.

6. **Zero Overflow Lintas Perangkat & Konfirmasi yang Menenangkan**:
   - Gunakan `@container` pada area kerja utama serta `min-w-0` di seluruh kolom/dropdown/kartu agar tampilan selalu rapi tanpa tabrakan atau geser horizontal di ponsel, tablet, maupun desktop 3-panel.
   - Gunakan judul konfirmasi yang ramah (`Perlu Persetujuan Ibu`, `Batalkan Perubahan`, `Hapus Permanen?`) dan jelaskan dampak tindakan dalam satu kalimat jelas.
   - Untuk detail kamus terjemahan dan langkah audit, ikuti skill `uussrir-layman-educator-ux`.

7. **Verifikasi Mekanis Wajib**:
   - Perubahan UI wajib lolos `pnpm run lint:slop` termasuk gerbang `[6/6]` (Zero Developer Jargon / Layman's Terms Gate).
