---
name: uussrir-layman-educator-ux
description: >-
  Use this skill when designing, writing, or reviewing UI copy, navigation, status badges,
  error messages, confirmation dialogs, or page layouts in apps/web and apps/portfolio so
  everything uses clear layman Indonesian tailored for non-technical senior educator Ibu Uus.
---

# Layman's Terms & Educator-First UX Workflow

Gunakan kamus padanan istilah resmi di [references/layman-glossary.md](./references/layman-glossary.md) setiap kali menyusun atau merevisi antarmuka pengguna di `apps/web` maupun `apps/portfolio`.

## Prinsip Kerja

1. **Tulis dari Sudut Pandang Guru**: Sebelum memilih kata, tanyakan apakah seorang guru SMP non-teknis dapat langsung menebak hasil klik tombol tanpa harus mengenal istilah server, database, atau AI tiering.
2. **Jaga Keamanan Backend di Balik Layar**: Jangan pernah mengubah atau melonggarkan payload API, validasi Zod, `Pre-Retrieval RBAC`, `Class A/B`, `HAPUS PERMANEN`, atau kontrol `requestedTool` di backend hanya demi menyederhanakan tampilan.

## Prosedur 4 Langkah

### Langkah 1: Audit Struktur Navigasi & 1 Pintu AI
- Pastikan menu kiri guru terkelompok rapi (`Utama`: `Beranda` berdiri sendiri di atas; diikuti grup `Mengajar`, `Kelas & Nilai`, `Lainnya` termasuk `Keamanan & Sinkron` di `/teacher/settings`).
- Pastikan di layar ponsel (`< md`), tampil bilah navigasi bawah tetap 5 tab (`Beranda`, `Bahan Ajar`, `RPM`, `Nilai`, `Lainnya`) dengan target sentuh nyaman dan ruang bawah `pb-24 md:pb-6` pada `<main>`.
- Pastikan seluruh lencana `rounded-full` memakai `inline-flex items-center whitespace-nowrap` dan tombol aksi tabel diletakkan di dalam wrapper `<div>` di dalam `<td>`.
- Pastikan tombol **Asisten AI** (`Ctrl+L`) hanya ada satu di pojok kanan atas untuk membuka panel geser kanan (`Asisten Mengajar`). Jangan menambahkan kembali tautan AI di sidebar kiri.
- Pastikan header atas menampilkan judul halaman aktif secara dinamis serta tombol menu drawer untuk layar ponsel (`< md`).

### Langkah 2: Terjemahkan Jargon & Enum Mentah
- Ganti seluruh istilah teknis UI berdasarkan [references/layman-glossary.md](./references/layman-glossary.md).
- Pastikan seluruh enum status dari API (`accountStatus`, `grade.status`, `session.status`, `participant.status`, `approvalStatus`, `visibility`, `entityType`, `ragStatus`) dipetakan lewat fungsi helper label Indonesia sebelum ditampilkan ke layar.
- Pastikan setiap kotak konfirmasi AI menjelaskan aksi dalam bahasa manusia (`Bagikan materi ke halaman profil umum`, `Tampilkan nilai ke Portal Siswa`), bukan nama tool kode.

### Langkah 3: Cek Ergonomi Baca, Zero Overflow Lintas Perangkat & AI Multimodal
- Pakai ukuran huruf minimal `text-sm` (`14px`) untuk navigasi serta pesan chat utama, dan minimal `text-base` (`16px`) untuk soal ujian siswa.
- Pastikan Beranda Guru menampilkan langkah cepat tugas harian (`Mulai Kuis di Kelas`, `Unggah Bahan Ajar`, `Susun RPM Baru`) serta panel `Panduan Singkat` yang konkret.
- **Checklist Zero Overflow Lintas Perangkat**:
  - Pakai `@container` pada `<main>` serta `@xl:` / `@2xl:` / `@3xl:` / `@4xl:` pada grid di dalamnya agar saat panel kiri dan panel AI kanan terbuka bersamaan di desktop 1280px, kolom otomatis menumpuk rapi tanpa bertabrakan.
  - Pasang `min-w-0` di setiap anak grid/flex, `w-full min-w-0 truncate` di semua `<select>` berlabel panjang, `minmax(0, 1fr)` pada grid track, `break-all` untuk tautan URL/PIN panjang, dan `overflow-x-auto` untuk tabel.
- **Checklist Asisten AI Multimodal**:
  - Pastikan panel kanan **Asisten Mengajar** menyediakan unggah `Foto`, `Video`, `Suara`, `File`, `Rekam` suara mikrofon, seret-lepas, dan tempel gambar, merender pratinjau media inline yang tetap patuh `max-w-full overflow-hidden`, serta menolak SVG.

### Langkah 4: Verifikasi Otomatis
Jalankan audit lengkap termasuk gerbang jargon `[6/6]` dari root `d:\Downloads\uussrir`:

```powershell
pnpm run lint:slop
```

Pastikan seluruh 6 gerbang berstatus `[PASS]` (`0 violations`) sebelum menyelesaikan pekerjaan.
