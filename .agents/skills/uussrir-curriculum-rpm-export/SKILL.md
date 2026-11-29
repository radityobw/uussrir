---
name: uussrir-curriculum-rpm-export
description: >-
  Use this skill when implementing, testing, or debugging Phase 3 features: Curriculum Repository
  (CP/TP Fase D), Standardized & Custom RPM Templates (M04), Immutable Version History & Restore,
  Cross-Class Duplication, Anti-SSRF asset validation (TM-10), and Branded PDF/DOCX/HTML exports
  with SMP Negeri 4 Kota Serang letterhead.
---

# Phase 3 Engineering Workflow: Curriculum & Branded RPM Engine (`M04`)

## 1. Skema Kurikulum & Validasi RPM Standar vs Kustom

- **Curriculum Repository (`curriculum_items`)**: Menyimpan Capaian Pembelajaran (CP), Tujuan Pembelajaran (TP), topik, fase (`Fase D`), tingkat kelas (`7`, `8`, `9`), dan semester (`1`, `2`), dengan soft delete (`deleted_at IS NULL`) yang terintegrasi ke Smart Trash (`entityType: 'curriculum'`).
- **Standardized RPM (`standardType: 'standardized'`)**: Wajib memenuhi kolom inti Kurikulum Merdeka / Pembelajaran Mendalam:
  - `cpText` minimal 5 karakter dan `tpList` minimal 1 butir.
  - Ketiga tahap pengalaman belajar (`opening`, `core`, `closing`) wajib memiliki minimal 1 aktivitas.
  - `assessmentPlan` minimal 5 karakter.
- **Custom RPM (`standardType: 'custom'`)**: Mengizinkan struktur fleksibel beserta `customSections` (`{ heading, body }`) untuk modul proyek P5 atau catatan kelas khusus.

## 2. Riwayat Versi Imutabel & Duplikasi Lintas Kelas

- Setiap pembuatan RPM (`POST /api/v1/rpms`) otomatis mencatat snapshot `v1` di tabel `rpm_versions`.
- Setiap pembaruan (`PATCH /api/v1/rpms/:id`) menambah `currentVersionNumber` dan membuat baris snapshot baru di `rpm_versions` (tidak menimpa versi lama).
- Pemulihan versi (`POST /api/v1/rpms/:id/versions/:versionNumber/restore`) selalu membuat versi kepala baru (`v(N+1)`) yang menyalin isi snapshot target agar jejak audit tetap utuh.
- Duplikasi lintas kelas (`POST /api/v1/rpms/:id/duplicate`) membuat dokumen RPM baru independen dimulai dari `v1`.

## 3. Proteksi Anti-SSRF pada Generator Ekspor (`TM-10`)

- Fungsi `validateSafeAssetUrl` dan `scanRpmContentForSsrf` wajib dijalankan saat menyimpan, memperbarui template/RPM, maupun sesaat sebelum merender ekspor PDF/DOCX/HTML.
- Blokir tegas (`422 SSRF_URL_BLOCKED`) untuk:
  - Skema non-HTTPS (`http://`, `file://`, `gopher://`, `ftp://`, `javascript:`, `data:`).
  - Host privat, loopback, link-local, metadata cloud (`169.254.169.254`, `127.0.0.1`, `localhost`, RFC1918 `10.*`/`172.16-31.*`/`192.168.*`, CGNAT, `[::1]`, `*.local`, `*.internal`), serta IP numerik/heksadesimal.
  - URL HTML/Markdown (`<img src="...">`, `<iframe src="...">`, `url(...)`, `![alt](url)`) yang tersisip di kolom teks.
- Hanya mengizinkan path relatif aman `/assets/...` (tanpa traversal) atau origin HTTPS resmi (`https://files.uussrir.my.id` dan origin `ASSET_PUBLIC_BASE_URL` bila HTTPS non-privat).

## 4. Ekspor Branded PDF/DOCX/HTML & RBAC Guru-Only

- Generator PDF (`%PDF-1.4`) dan DOCX (`PK\x03\x04` OOXML ZIP) berjalan murni di Node.js tanpa browser headless eksternal dan terverifikasi lewat `verifyMagicBytes`.
- Kop resmi opsional (`letterhead=1` atau `includeLetterhead: true`) hanya menggunakan fakta terverifikasi (`SMP Negeri 4 Kota Serang`, `Uus Sri Rahayuningsih, S.Pd.`, Navy `#0D3B66`, Gold `#C79A3A`), tanpa pernah mencantumkan NIP maupun tanggal lahir lengkap.
- Seluruh endpoint `/api/v1/curriculum*`, `/api/v1/rpm-templates*`, dan `/api/v1/rpms*` bersifat Owner-only (`401` bila belum login, `403 FORBIDDEN` untuk akun siswa).
