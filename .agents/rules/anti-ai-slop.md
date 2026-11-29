---
trigger: always_on
---

# Anti-AI-Slop Rule (Penulisan, Desain UI, Kode, & Privasi)

Seluruh keluaran teks, UI, dan kode di `uussrir.my.id` harus terasa ditulis manusia, berbasis fakta, dan bebas pola generik LLM.

## Pilar 1: Penulisan & Copywriting

1. **Karakter Terlarang**: Dilarang menulis karakter `U+2014` (em-dash), `U+2013` (en-dash), curly/smart quotes (`U+2018`, `U+2019`, `U+201C`, `U+201D`), maupun zero-width space (`U+200B`) di UI, komentar, tes, dokumen, atau balasan chat. Di regex/skrip, tulis sebagai escape `\u2014`, `\u2013`, dsb.
2. **Dilarang Struktur Retorika Klise AI**:
   - **Negative Parallelism**: "bukan sekadar X, melainkan Y", "not just X, it's Y".
   - **Rule of Three Palsu (Trikolon)**: menumpuk 3 kata sifat/frasa simetris tanpa kebutuhan nyata (misal "cepat, fleksibel, dan menyenangkan").
   - **Importance Inflation & Sycophancy**: pembukaan pujian berlebihan atau klaim hiperbolik ("tonggak bersejarah", "game-changer", "revolusioner").
3. **Daftar Kata/Frasa Dilarang**:
   - Inggris: `delve`, `tapestry`, `testament to`, `seamless experience`, `revolutionize`, `elevate your`, `holistic ecosystem`, `unlock the power`, `cutting-edge`.
   - Indonesia: `di era digital yang serba cepat`, `transformasi holistik`, `ekosistem sinergis`, `merevolusi lanskap`, `jembatan menuju masa depan`, `harmoni sempurna`.
4. **Fakta Terverifikasi**: Untuk profil **Uus Sri Rahayuningsih, S.Pd.**, hanya gunakan fakta terverifikasi di `docs/portofolio-uussrir.md` (UPI, SMP Negeri 4 Kota Serang, ASN sejak Desember 2000, Pembina IV/a, PKGBI 2024, TESOL Young Learners). Dilarang mengarang penghargaan atau metrik palsu.

## Pilar 2: Desain UI & Visual (`apps/web` & `apps/portfolio`)

1. **Kunci Palet Brand Resmi**: Gunakan token dari `uussrir.png` (`#0D3B66`, `#FAF8F5`, `#F6E8D2`, `#C79A3A`, `#D65A71`, `#5F8F72`). Dilarang memakai gradien generik ungu/indigo/violet/cyan khas template SaaS AI.
2. **Bebas Ornamen Palsu**: Dilarang memakai background glowing blob (`blur-3xl`), pill berkedip (`animate-ping`), emoji dekoratif di tombol/judul UI, maupun ikon `Sparkles` pada tombol kontrol biasa seperti Cari/Search.
3. **Anti-Cardocalypse**: Pecah ritme tata letak sesuai fungsi (tabel gradebook, split editor RPM, sidebar workspace), jangan selalu menumpuk grid 3 kartu identik berisi ikon lingkaran + subjudul klise.
4. **Tipografi Jelas**: Gunakan kontras `Lora` (judul/kop), `Inter` (UI/tabel), dan `JetBrains Mono` (PIN/kode/timer `tabular-nums`).

## Pilar 3: Kode & Arsitektur

1. Gunakan helper terpusat di `@uussrir/validators` dan `@uussrir/adapters`; jangan menduplikasi utilitas di dalam `apps/*`.
2. Komentar hanya menjelaskan alasan/invarian penting, bukan mengulang sintaks kode ("tutorial-style comment").
3. Dilarang `catch {}` kosong yang menelan error diam-diam dan dilarang tes kosmetik ("theater test").

## Pilar 4: Verifikasi Mekanis

Setiap perubahan UI, teks, aturan, atau kode domain wajib lulus:
`pnpm run lint:slop` (menjalankan `.agents/skills/anti-ai-slop-editorial/scripts/check_ai_slop.ps1`).
