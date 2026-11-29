# Taksonomi AI Slop & Panduan Pencegahan Lengkap

Dokumen referensi ini merangkum pola "AI slop" lintas 4 bidang utama dari temuan komunitas Wikipedia (`Wikipedia:Signs of AI writing` / WikiProject AI Cleanup), kritik desain UI modern ("purple gradient SaaS slop"), serta rekayasa perangkat lunak modern, lengkap dengan langkah pencegahannya di `uussrir.my.id`.

---

## 1. AI Slop dalam Penulisan & Copywriting (`Wikipedia:Signs of AI writing`)

LLM cenderung berkonvergensi ke pola bahasa korporat yang terasa seragam meski tata bahasanya benar:

| Pola AI Slop | Ciri & Contoh Khas | Alternatif Alami (Grounding) |
| :--- | :--- | :--- |
| **Overuse Tanda Baca (`U+2014` / `U+2013` / Smart Quotes)** | Memakai em-dash berulang di tiap paragraf dan tanda kutip lengkung otomatis | Gunakan tanda koma, titik dua, tanda kurung, atau hyphen ASCII `-` + kutip lurus `'` / `"` |
| **Negative Parallelism (Antitesis Murahan)** | *"Ini bukan sekadar aplikasi, melainkan jembatan menuju..."* atau *"Not just a tool, it's a paradigm shift"* | Nyatakan langsung fungsi faktualnya: *"Aplikasi ini mengatur materi ajar, kuis kelas, dan rekap nilai dalam satu ruang kerja."* |
| **Rule of Three Palsu (Trikolon)** | Selalu memaksakan 3 kata sifat simetris (*"cepat, intuitif, dan transformatif"*) | Sebutkan detail konkret sesuai jumlah fakta sebenarnya (mis. fitur auto-save 15 detik + PIN 6 digit) |
| **Importance & Legacy Inflation** | *"Menciptakan momen bersejarah yang merevolusi lanskap pendidikan..."* | Gunakan fakta terukur: *"Guru Bahasa Inggris ASN sejak Desember 2000 di SMP Negeri 4 Kota Serang."* |
| **AI Buzzwords Densitas Tinggi** | EN: *delve, tapestry, testament to, underscore, showcase, pivotal, intricate, multifaceted, seamless, game-changer*. ID: *di era digital yang serba cepat, ekosistem sinergis, transformasi holistik, harmoni sempurna* | Pilih kata kerja sederhana dan kata benda spesifik (simpan, unggah, indeks, periksa, kelas, rubrik) |
| **Sycophancy & Nadanya Terlalu Manis** | Pujian berlebihan tanpa substansi, menghindari posisi tegas, atau menutup tiap bagian dengan *"Kesimpulannya, ..."* | Langsung masuk ke inti pesan; cukup tutup bagian bila memang ada keputusan atau langkah lanjutan |

---

## 2. AI Slop dalam Desain UI & Web ("Distributional Convergence")

Saat AI diminta mendesain web tanpa batasan token, model menghasilkan rata-rata statistik ribuan template generik:

1. **Purple-to-Cyan Gradient Slop**: Latar `from-indigo-500 to-cyan-400`, blob cahaya buram (`blur-3xl`), tombol neon ungu generik.
   - **Pencegahan**: Kunci token di CSS ke palet `uussrir.png` (`#0D3B66` Navy, `#FAF8F5` Cream, `#C79A3A` Gold, `#D65A71` Rose, `#5F8F72` Sage).
2. **The Cardocalypse (Grid 3 Kartu Identik)**: Ikon di dalam lingkaran/kotak tumpul + judul tebal + 2 baris kalimat samar + pill berkedip (`animate-ping`).
   - **Pencegahan**: Pecah ritme tata letak. Gunakan daftar materi fungsional, tabel Smart Trash dengan kolom sisa retensi, panel Hybrid RAG dengan skor RRF, dan split-screen Smartboard.
3. **Typography Monoculture**: Semuanya memakai sans-serif netral berukuran seragam tanpa hirarki.
   - **Pencegahan**: Pasangkan `Lora` serif untuk judul/kop resmi, `Inter` untuk kontrol UI/tabel padat, dan `JetBrains Mono` (`tabular-nums`) untuk PIN, skor RRF, dan timer ujian.
4. **Ornamen Kosmetik Kosong**: Menaruh emoji roket/kilau atau ikon `Sparkles` pada tombol Search biasa atau fitur non-AI.
   - **Pencegahan**: Gunakan ikon fungsional (`Search`, `Upload`, `RotateCcw`, `Trash2`, `ShieldCheck`).
5. **Copy Placeholder Mengambang**: Judul "Unlock Your Learning Potential" atau klaim fiktif "Trusted by 10,000+ schools".
   - **Pencegahan**: Tulis copy spesifik terlebih dahulu sesuai kebutuhan nyata kelas SMPN 4 Kota Serang.

---

## 3. AI Slop dalam Kode & Rekayasa Perangkat Lunak

Berbeda dari bug yang langsung crash, code slop tetap terkompilasi namun menggerogoti arsitektur secara diam-diam:

1. **Duplikasi Utilitas ("Reinventing 3 Folders Away")**: Agent membuat ulang helper hash/sanitasi baru padahal `@uussrir/validators` sudah memilikinya.
2. **Abstraksi Kosong Berlebihan**: Membuat interface/factory untuk 1 implementasi tunggal tanpa alasan portabilitas (pengecualian di workspace ini: 7 adapter di `@uussrir/adapters` memang kontrak portabilitas resmi `ADR-013`).
3. **Tutorial-Style Comments**: Komentar yang hanya menceritakan ulang sintaks dasar (mis. `// Loop through materials array`).
4. **Silent Error Swallowing**: Blok `catch {}` kosong atau fallback diam-diam pada validasi keamanan (mis. gagal baca header biner malah dianggap lolos).
5. **Theater Tests**: Tes yang sekadar mengecek mock mengembalikan nilai konstan alih-alih menguji skenario nyata (seperti tes RBAC Hybrid RAG atau penolakan spoofed magic bytes).

---

## 4. Contoh Before vs After di Workspace Ini

- **Before (AI Slop)**: *"Selamat datang di ekosistem pembelajaran holistik yang bukan sekadar portal, melainkan jembatan menuju masa depan gemilang bagi siswa." + tombol gradien ungu-cyan + ikon Sparkles.*
- **After (Ground truth Uus Workspace)**: *"Ruang digital ini mengumpulkan bahan ajar, rencana pelajaran, kuis kelas, dan umpan balik siswa di satu tempat yang rapi."* + palet Navy `#0D3B66` & Warm Cream `#FAF8F5` + CTA konkret `/join`.

---

## 5. Audit Checklist Sebelum Selesai

1. Jalankan `pnpm run lint:slop` untuk memastikan seluruh 5 gerbang mekanis lulus (`0 violations`).
2. Periksa manual apakah masih ada trikolon paksa, antitesis "bukan sekadar X melainkan Y", atau tata letak UI yang terasa seperti template generik.
3. Jalankan `pnpm run build`, `pnpm run typecheck`, dan `pnpm run test` via QA script `verify_phase.ps1`.
