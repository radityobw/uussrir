# Panduan Rinci Menyambungkan Kunci API AI Pribadi (Asisten Mengajar, Koreksi Esai, Foto-ke-Teks, & Suara-ke-Teks)

Panduan ini menjelaskan langkah demi langkah cara membuat API Key AI pribadi dari penyedia pilihan Anda, lalu menyambungkannya ke portal **`https://app.uussrir.my.id`** melalui menu **Pengaturan Akun**.

Tanpa kunci AI pribadi, portal tetap dapat dipakai dalam **Mode Standar Sekolah** (pencarian data kelas dan respons terstruktur lokal). Namun setelah kunci AI pribadi tersambung, Anda mendapatkan bantuan model AI penuh untuk menyusun RPM/materi, tanya jawab cerdas dengan konteks dokumen kelas, koreksi esai otomatis, pembacaan tulisan tangan siswa (**Foto-ke-Teks**), serta transkripsi rekaman berbicara siswa (**Suara-ke-Teks**).

---

## 1. Perbandingan Penyedia AI yang Didukung Portal

Sesuai kode resmi di `packages/adapters/src/byok-ai-gateway.ts` dan `packages/adapters/src/multimodal.ts`, portal mendukung 4 layanan AI awan berikut:

| Layanan AI | Model Bawaan di Portal | Chat Asisten & Koreksi Esai | Foto-ke-Teks (Tulisan Tangan) | Suara-ke-Teks (Rekaman Speaking) | Biaya & Kuota |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Google Gemini** (Rekomendasi Utama) | `gemini-2.5-flash` (dengan deteksi otomatis model aktif bila versi lama dipensiunkan) | Penuh | Penuh | Penuh | Tersedia **tingkat gratis (Free Tier)** lewat Google AI Studio; cocok untuk pemakaian harian guru |
| **OpenAI** | `gpt-4o-mini` & `whisper-1` | Penuh | Penuh | Penuh | Prabayar (isi saldo minimum USD 5 di OpenAI Platform) |
| **Anthropic Claude** | `claude-3-5-haiku-latest` | Penuh | Penuh | Fallback lokal | Prabayar (isi saldo kredit di Anthropic Console) |
| **OpenRouter** | `openrouter/free` (router model gratis otomatis Rp 0) | Penuh | Tergantung rute model `:free` | Fallback lokal | Gratis (`openrouter/free`), cukup aktifkan izin *Free model publication* di `https://openrouter.ai/settings/privacy` jika muncul `404` |

**Kesimpulan pilihan paling praktis:** Pilih **Google Gemini** karena mudah dibuat dengan akun Google biasa, gratis untuk kuota dasar, dan langsung mengaktifkan keempat kemampuan penuh termasuk Foto-ke-Teks dan Suara-ke-Teks Bahasa Inggris.

---

## 2. Cara Mengambil Kunci Akses (API Key) dari Penyedia

Pilih **salah satu** penyedia di bawah ini (atau sambungkan lebih dari satu jika ingin punya cadangan).

### Opsi A: Google Gemini (Paling Disarankan & Ada Gratisnya)

1. Buka **`https://aistudio.google.com/apikey`** lewat browser lalu login memakai akun **Google / Gmail** Anda.
2. Jika baru pertama kali masuk, centang syarat persetujuan layanan Google AI Studio lalu klik **Continue**.
3. Klik tombol biru **`Create API key`** di pojok kanan atas.
4. Pada jendela yang muncul:
   - Jika diminta memilih Google Cloud project dan sudah ada proyek bawaan (*Generative Language Client* / proyek default), pilih proyek tersebut lalu klik **`Create API key in existing project`**.
   - Jika belum ada proyek, klik **`Create API key in new project`** (Google akan membuatkannya otomatis dalam beberapa detik).
5. Akan muncul string kunci yang berawalan **`AIza...`**. Klik tombol **Copy** dan simpan sementara.
6. **Catatan penting:** jangan bagikan kunci `AIza...` ke siapa pun atau memasukkannya ke grup chat.

### Opsi B: OpenAI (ChatGPT API + Whisper)

1. Buka **`https://platform.openai.com/api-keys`** lalu login (atau buat akun pengembang OpenAI).
2. Untuk mengaktifkan API (berbeda dari langganan ChatGPT Plus bulanan), buka menu **Settings -> Billing**, klik **Add payment details**, lalu isi saldo prabayar minimal sekitar **USD 5** dan aktifkan *Auto recharge* dalam kondisi **OFF** agar tagihan tidak pernah lewat batas.
3. Kembali ke menu **`API keys`**, klik **`Create new secret key`**.
4. Beri nama kunci, misalnya `uussrir-portal`, biarkan izin **All**, lalu klik **`Create secret key`**.
5. Langsung salin kunci yang berawalan **`sk-proj-...`** (atau `sk-...`) karena hanya tampil satu kali.

### Opsi C: Anthropic Claude

1. Buka **`https://console.anthropic.com/settings/keys`** lalu login.
2. Pastikan sudah mengisi kredit di menu **Billing** (kredit minimal USD 5).
3. Klik **`Create Key`**, beri nama `uussrir-portal`, lalu salin kunci yang berawalan **`sk-ant-...`**.

### Opsi D: OpenRouter (Multi-Model dalam Satu Saldo)

1. Buka **`https://openrouter.ai/keys`** lalu login (bisa memakai akun Google atau GitHub).
2. Jika ingin memakai model berbayar, klik **Credits** dan isi saldo prabayar secukupnya.
3. Klik **`Create Key`**, beri nama `uussrir-portal`, kosongkan batas atau isi batas aman (misal `5` USD), lalu salin kunci yang berawalan **`sk-or-...`**.

---

## 3. Cara Memasang & Menguji Kunci AI di Portal Guru (`app.uussrir.my.id`)

Setelah memegang salah satu kunci akses di atas, ikuti langkah berikut di portal:

1. Buka **`https://app.uussrir.my.id`** lalu masuk sebagai guru (**Ibu Uus**).
2. Pada menu samping kiri, klik **`Pengaturan Akun`**.
3. Tetap di tab pertama (**Keamanan & Profil**, atau gulir ke bawah ke bagian **Layanan AI Terhubung**).
4. Isi formulir kotak di sebelah kiri (**Sambungkan Layanan AI Pribadi**):
   - **Layanan AI:** klik dropdown lalu pilih penyedia sesuai kunci yang Anda buat (**Google Gemini**, **OpenAI**, **Anthropic Claude**, atau **OpenRouter**).
   - **Batas Harian (USD):** isi angka batas pengeluaran harian, bawaan aman adalah **`2`** (artinya paling tinggi USD 2 per hari per kunci sebagai rem pengaman biaya otomatis). Anda boleh ubah ke `0.5` atau `1` untuk uji coba awal.
   - **Kunci Akses:** tempel (*paste*) kunci yang tadi Anda salin (`AIza...`, `sk-proj-...`, `sk-ant-...`, atau `sk-or-...`) tanpa spasi di awal maupun akhir.
5. Klik tombol biru **`Simpan Layanan AI`**.
6. Lihat panel kanan (**Layanan AI Terhubung**):
   - Penyedia Anda akan langsung muncul bersama tampilan kunci tersamar (contoh: `AIza...89XY` dan `Batas harian: $2 USD`).
7. Klik tombol **`Uji Koneksi`** pada kartu penyedia tersebut:
   - Tunggu 1 sampai 5 detik.
   - Jika berhasil, akan tampil pesan pemberitahuan hijau bahwa **koneksi ke layanan AI berhasil** (portal melakukan ping langsung ke API penyedia tersebut dengan key Anda).
8. Buka kartu **Status Ruang Kerja** di bagian atas halaman yang sama: pastikan indikator mode asisten sudah aktif dan gunakan panel **Asisten Mengajar** di pojok kanan atas untuk mengetes percakapan pertama (misalnya: *"Ringkaskan daftar kelas aktif dan jumlah siswa sekarang"*).

---

## 4. Bagaimana Keamanan Kunci & Privasi Siswa Dijaga?

Portal ini sudah menerapkan pengamanan berlapis sesuai standar **UU PDP**:
1. **Terenkripsi di Server (AES-256-GCM):** Begitu Anda menekan **Simpan Layanan AI**, kunci Anda diacak dengan algoritma AES-256-GCM menggunakan `ENCRYPTION_MASTER_KEY` server sebelum masuk ke database PostgreSQL. Portal tidak pernah mengirimkan kunci utuh kembali ke browser; hanya 4 karakter awal/akhir yang ditampilkan untuk identifikasi.
2. **Diblokir Keras dari Akses AI Copilot (`403`):** Asisten Mengajar memiliki aturan blokir permanen terhadap alat pembuka rahasia (`read_byok_keys`), sehingga perintah chat tidak akan pernah bisa membaca atau membocorkan kunci AI Anda.
3. **Khusus Pemilik (Owner-Only):** Akun siswa tidak dapat melihat, memakai kunci untuk ubah data guru, apalagi menambah/menghapus konfigurasi AI.
4. **Penyamaran Identitas Siswa:** Sebelum gambar jawaban esai atau transkrip dikirim ke AI untuk penilaian, sistem memotong/menyamarkan bagian header identitas siswa (nama, kelas, NIS) guna menjaga kerahasiaan data peserta didik.
5. **Rem Biaya Harian:** Setiap pemakaian mencatat estimasi pemakaian token harian terhadap angka **Batas Harian (USD)** yang Anda tentukan.

---

## 5. Penanganan Masalah Umum & Penggantian Kunci

1. **Saat klik "Uji Koneksi" muncul error `401` atau `403` (*API key tidak valid*):**
   - Pastikan dropdown **Layanan AI** persis sama dengan asal kunci (kunci `AIza...` wajib memakai **Google Gemini**, jangan tertukar memilih OpenAI).
   - Pastikan tidak ada spasi terbawa saat menyalin kunci.
   - Pada **Google Gemini**, cek ulang di Google AI Studio bahwa API Key belum dihapus atau dibatasi domain (*HTTP referrer restriction*). Karena permintaan dikirim dari **server Cloudflare Worker**, API key **tidak boleh** diberi pembatasan *HTTP referrer* browser.
2. **Muncul error `404` (*Model tidak tersedia*):**
   - Pada **Google Gemini**, portal otomatis menanyakan daftar model aktif (`/v1beta/models`) saat mendapat `404` dan beralih ke model Flash aktif terbaru. Jika masih `404`, pastikan API Key berasal dari proyek Google AI Studio yang aktif.
   - Pada **OpenRouter**, portal memakai router gratis `openrouter/free`. Buka **`https://openrouter.ai/settings/privacy`** lalu aktifkan izin publikasi/model gratis (*Free model publication*) agar jalur `:free` aktif, kemudian klik **Uji Koneksi** lagi.
3. **Muncul error `429` (*Kuota atau batas habis*):**
   - Untuk **Google Gemini Free Tier**, tunggu 1 menit lalu coba ulang jika terlalu banyak klik beruntun (rate limit per menit), atau pastikan kuota harian belum habis.
   - Untuk **OpenAI / Anthropic / OpenRouter**, cek apakah saldo *Billing / Credits* Anda sudah terisi atau tidak bersaldo negatif.
4. **Cara mengganti kunci lama atau memutus sambungan:**
   - Di daftar **Layanan AI Terhubung**, klik tombol merah **`Hapus`** pada kartu kunci lama untuk mencabutnya langsung, lalu simpan kunci yang baru. Jika seluruh kunci dihapus, Asisten Mengajar otomatis kembali berjalan aman menggunakan **Mode Standar Sekolah**.
