---
trigger: model_decision
description: >-
  Enforces intentional UI design taste, verified WCAG AA brand tokens from uussrir.png,
  all 6 interactive states, layout rhythm diversity, and anti-SaaS-slop visual guardrails
  across apps/web and apps/portfolio.
---

# Uus Workspace Design Taste & UI Craft Rule

Terapkan aturan ini saat membuat atau mengubah komponen UI di `apps/web/**`, `apps/portfolio/**`, CSS, dan halaman cetak RPM:

1. **Palet Terkunci (Bebas Gradien Ungu/Cyan AI)**:
   - Primer: `#0D3B66` (`hover #092B4C`), Latar hangat: `#FAF8F5` / `#F6E8D2`, Permukaan: `#FFFFFF`, Border: `#E2D9C8` / `#C4B7A0`.
   - Aksen fungsional: Gold `#C79A3A` (teks gelap `#7A5A12`), Rose `#D65A71` (teks `#A6344B`), Sage `#5F8F72` (teks `#2B593F`).
   - Dilarang gradien `from-indigo-*`, `from-purple-*`, `to-cyan-*`, neon glow `blur-3xl`, atau animasi `animate-ping`.

2. **Kontras & Target Sentuh WCAG 2.1 AA**:
   - Rasio kontras teks normal minimal `4.5:1`, target sentuh mobile (terutama Exam Runner & `/join`) minimal `44x44 px`.
   - Font minimal `16px` pada wacana soal Exam Runner di layar ponsel agar nyaman dibaca tanpa zoom.

3. **6 State Komponen Interaktif Wajib**:
   Setiap komponen interaktif (tombol, input, tabel, kartu aksi, modal) wajib menangani:
   - Default & Hover halus (`150ms`).
   - Focus-Visible (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]`).
   - Disabled (`disabled:opacity-55` dan kursor tepat).
   - Loading / Skeleton (mencegah pergeseran layout).
   - Empty State nyata dengan 1 tombol aksi primer yang spesifik (bukan placeholder "Data kosong").
   - Error / Retry State dengan pesan manusiawi dan langkah pemulihan jelas.

4. **Copy-First Specificity & Variasi Ritme Layout**:
   - Tulis salinan teks yang konkret dulu sebelum menyusun layout; tampilkan data nyata (tabel Tempat Sampah, hasil pencarian bahan ajar, pratinjau A4 kop surat) ketimbang 3 kartu ikon simetris dengan slogan generik.
   - Jangan gunakan ikon dekoratif berlebihan (`Sparkles` atau emoji) pada kontrol standar seperti Search, Filter, Simpan, atau Hapus (`Sparkles` hanya untuk tombol **Asisten AI**).

5. **Bahasa Awam & Ergonomi Guru Non-Teknis**:
   - Ikuti aturan `uussrir-layman-ux.md` dan skill `uussrir-layman-educator-ux`: bebas kode modul (`M01`-`M09`), bebas jargon dev (`RAG`, `RRF`, `DAG`, `Tier 0-3`), serta terjemahkan seluruh status mentah `snake_case`.
   - Sediakan panel navigasi kiri yang terkelompok (`text-sm`), header dinamis, drawer mobile, dan hanya satu tombol **Asisten AI** (`Ctrl+L`) di pojok kanan atas untuk membuka panel kanan.

6. **Responsif Lintas Perangkat & Zero Horizontal Overflow (Semua Layar)**:
   - Tata letak di dalam `<main>` pada layout 3-panel wajib menggunakan CSS Container Queries (`@container` pada `<main>` lalu `@xl:`, `@2xl:`, `@3xl:`, `@4xl:`) alih-alih media query viewport (`md:`/`lg:`) agar panel tidak saling menabrak ketika sidebar kiri dan panel AI kanan terbuka bersamaan.
   - Setiap anak flex/grid, `<select>`, dan `<input>` wajib memakai `min-w-0` (`w-full min-w-0 truncate` untuk dropdown berlabel panjang) dan kolom grid memakai `minmax(0, 1fr)`.
   - Gunakan `overflow-x: clip` pada `html, body` serta bungkus setiap tabel dengan `min-w-0 max-w-full overflow-x-auto`.
   - **Pill Badge Anti-Pecah**: Seluruh badge berkelas `rounded-full` wajib memakai `inline-flex items-center whitespace-nowrap` agar teks seperti `Sudah Diperiksa` tidak patah menjadi 2 baris dan merusak bentuk elips. Jangan pasang `flex` langsung pada elemen `<td>`; gunakan `<div className="flex flex-wrap items-center gap-1.5">` di dalam `<td>`.
   - **Navigasi Bawah Mobile (`md:hidden`)**: Layar ponsel wajib menyediakan bilah navigasi bawah tetap 5 item dari menu panel kiri (`Beranda`, `Bahan Ajar`, `RPM`, `Nilai`, `Lainnya` dengan tinggi tombol minimal `56px`) dan memberi ruang bawah `pb-24 md:pb-6` pada `<main>` agar konten tidak tertutup. Uji tata letak untuk lebar `360px` (ponsel), `768px` (tablet), `1280px` (desktop 3-panel), dan `1440px+`.
