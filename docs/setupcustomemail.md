# Panduan Lengkap Setup Email Kustom `uussrir.my.id` (Terima & Kirim di Gmail)

Dokumen ini menjelaskan langkah demi langkah secara lengkap tanpa loncatan untuk mengaktifkan penerimaan sekaligus pengiriman email menggunakan alamat kustom **`uus@uussrir.my.id`** (dan alamat lain seperti `noreply@uussrir.my.id`) secara gratis.

---

## Ringkasan Arsitektur & Prasyarat

1. **Email Masuk (Terima):** Ditangani oleh **Cloudflare Email Routing**. Setiap email yang dikirim orang lain ke `uus@uussrir.my.id` akan diteruskan otomatis ke kotak masuk Gmail pribadi Anda.
2. **Email Keluar (Kirim & Balas):** Ditangani oleh **Brevo SMTP** dan disambungkan ke **Gmail (*Send mail as*)** sehingga Anda bisa menulis maupun membalas email atas nama `uus@uussrir.my.id` langsung dari browser Gmail atau aplikasi Gmail di HP.
3. **Email Otomatis dari Portal (`app.uussrir.my.id`):** Dikirim lewat **Brevo HTTP API** menggunakan pengirim bawaan `Uus Teaching Workspace <noreply@uussrir.my.id>` yang dikonfigurasi di `apps/api-worker/wrangler.jsonc`.

**Prasyarat sebelum mulai:**
- Anda punya akses login ke **Cloudflare Dashboard** (`https://dash.cloudflare.com`) yang mengelola domain `uussrir.my.id`.
- Anda punya akses login ke **Brevo** (`https://app.brevo.com`).
- Anda punya akun **Gmail pribadi** aktif dan dapat membuka `https://mail.google.com` lewat browser PC/laptop.

---

## Tahap 1: Mengaktifkan Penerimaan Email di Cloudflare Email Routing (`uus@uussrir.my.id` -> Gmail)

Langkah ini membuat semua email yang masuk ke `uus@uussrir.my.id` diteruskan ke Gmail pribadi Anda.

1. Buka `https://dash.cloudflare.com` dan login ke akun Anda.
2. Pada halaman utama (**Account Home**), pilih domain **`uussrir.my.id`**.
3. Pada menu samping kiri, klik **Email Service** -> pilih **Email Routing**.
4. **Daftarkan Gmail tujuan (*Destination address*):**
   - Lihat pojok kanan atas area Email Routing (sejajar dengan tab *Overview*, *Activity log*, *Routing rules*, *Settings*), klik tombol **`Destination addresses`**.
   - Klik **`Add destination address`**.
   - Masukkan alamat **Gmail pribadi** Anda pada kolom yang tersedia, lalu klik **`Save`**.
   - Cloudflare akan menampilkan status *Pending verification* di samping alamat Gmail tersebut.
   - Buka tab baru di browser, masuk ke **Gmail pribadi** Anda, cari email masuk dari Cloudflare dengan subjek **`Verify Email Routing address`**, buka email tersebut, lalu klik tombol biru **`Verify email address`**.
   - Kembali ke tab Cloudflare Dashboard dan klik **Refresh** jika perlu, pastikan status Gmail Anda sudah berubah menjadi **`Verified`** (hijau).
5. **Aktifkan aturan penerima (*Custom address*):**
   - Masih di halaman **Email Routing > uussrir.my.id**, klik tab **`Routing rules`**.
   - Cari bagian **`Custom addresses`**, lalu klik tombol **`Create address`**.
   - Isi formulirnya seperti berikut:
     - **Custom address:** ketik `uus` (di depan `@uussrir.my.id`, sehingga menjadi `uus@uussrir.my.id`).
     - **Action:** pilih **`Send to an email`**.
     - **Destination:** klik dropdown lalu pilih alamat **Gmail pribadi** yang tadi sudah berstatus *Verified*.
   - Klik **`Save`**.
   - Pastikan tombol sakelar (*toggle*) di sebelah baris `uus@uussrir.my.id` dalam posisi **Active (hijau)**.
6. **Pastikan DNS Email Routing sudah aktif:**
   - Klik tab **`Settings`** di halaman **Email Routing** tersebut.
   - Jika muncul tombol atau pemberitahuan **"Enable Email Routing"** atau **"DNS records missing"**, klik **`Configure DNS`** / **`Add records and enable`** agar Cloudflare otomatis memasang record **MX** (`route1.mx.cloudflare.net`, `route2.mx.cloudflare.net`, `route3.mx.cloudflare.net`).
   - Pastikan status routing di bagian atas berbunyi **Email Routing is enabled / DNS records configured**.

*(Opsional)* Jika Anda juga ingin menerima balasan jika ada orang membalas email dari `noreply@uussrir.my.id` atau alamat lain seperti `admin@uussrir.my.id`, ulangi langkah 5 dengan nama kustom tersebut, atau aktifkan **Catch-all address** pada tab **Routing rules** -> **Send to an email** -> Gmail Anda.

---

## Tahap 2: Verifikasi Domain `uussrir.my.id` di Brevo & Ambil Kredensial SMTP

Langkah ini diperlukan supaya Brevo diizinkan mengirim email resmi memakai domain `@uussrir.my.id`, tidak masuk folder Spam, dan memberi Anda username + kunci SMTP untuk dipasang di Gmail.

1. Buka `https://app.brevo.com` dan login ke akun Brevo Anda.
2. Klik **nama profil / akun** Anda di pojok kanan atas -> klik **`Senders, Domains & Dedicated IPs`**.
3. **Tambahkan dan verifikasi domain `uussrir.my.id`:**
   - Klik tab **`Domains`** -> klik tombol **`Add a domain`**.
   - Masukkan **`uussrir.my.id`** lalu klik **`Add a domain`** / **`Save`**.
   - Pilih opsi verifikasi DNS (jika muncul pilihan *Authenticate automatically with Cloudflare*, Anda bisa ikuti; atau pilih manual agar kita memasang record-nya satu per satu dengan rapi).
   - Biarkan tab Brevo terbuka: di layar akan tampil **2 atau 3 record DNS** yang harus dipasang (biasanya **Brevo code / TXT**, **DKIM record TXT/CNAME** bernama `mail._domainkey` / `brevo1._domainkey` / `brevo2._domainkey`, dan kadang **DMARC TXT** `_dmarc`).
4. **Pasang record verifikasi Brevo di Cloudflare DNS:**
   - Buka tab Cloudflare Dashboard -> pilih domain **`uussrir.my.id`** -> menu kiri **`DNS`** -> **`Records`**.
   - Untuk setiap record yang diberikan Brevo (selain SPF, karena SPF akan kita gabungkan di Tahap 3):
     - Klik **`Add record`**.
     - Pilih **Type** (`TXT` atau `CNAME`) persis sesuai instruksi Brevo.
     - Isi kolom **Name** (jika Brevo menuliskan `@` atau `uussrir.my.id`, isi `@`; jika menuliskan `mail._domainkey.uussrir.my.id`, cukup isi `mail._domainkey`).
     - Isi kolom **Content / Target** dengan salinan nilai persis dari Brevo tanpa spasi berlebih.
     - Jika Type adalah **CNAME**, matikan awan oranye (**Proxy status: DNS only / awan abu-abu**).
     - Klik **`Save`**.
   - Kembali ke tab **Brevo -> Domains**, lalu klik **`Authenticate this domain`** (atau **`Verify`**). Tunggu sekitar 30 detik hingga 5 menit jika perlu lalu klik verify ulang sampai semua centang hijau dan status domain berubah menjadi **`Authenticated`**.
5. **Tambahkan Sender (`uus@uussrir.my.id` & `noreply@uussrir.my.id`):**
   - Masih di **Senders, Domains & Dedicated IPs**, pindah ke tab **`Senders`**.
   - Klik **`Add a sender`**:
     - **From Name:** `Uus Sri Rahayuningsih, S.Pd.`
     - **From Email:** `uus@uussrir.my.id`
     - Klik **Save**. (Jika Brevo mengirim email verifikasi ke `uus@uussrir.my.id`, buka kotak masuk Gmail Anda karena Email Routing dari Tahap 1 sudah aktif, lalu klik link konfirmasinya).
   - Klik **`Add a sender`** sekali lagi untuk alamat portal otomatis:
     - **From Name:** `Uus Teaching Workspace`
     - **From Email:** `noreply@uussrir.my.id`
     - Klik **Save** (atau cukup mengandalkan domain `uussrir.my.id` yang sudah *Authenticated*).
6. **Ambil kredensial SMTP Brevo:**
   - Klik **nama profil / akun** di pojok kanan atas Brevo -> pilih **`SMTP & API`**.
   - Pastikan Anda berada di tab **`SMTP`** (di sebelah kiri tab *API Keys*).
   - Catat 3 nilai yang sudah tampil di kotak **SMTP Settings**:
     - **SMTP Server:** `smtp-relay.brevo.com`
     - **Port:** `587`
     - **Login (Username):** alamat login SMTP yang tampil di layar (biasanya format `xxxxxx@smtp-brevo.com`).
   - Klik tombol **`Generate a new SMTP key`**:
     - Beri nama, misalnya `gmail-uus-send-as`.
     - Klik **`Generate`**.
     - **Langsung salin SMTP Key** yang muncul di layar ke tempat catatan sementara sebelum menutup jendela pop-up tersebut (kunci ini hanya tampil satu kali).

---

## Tahap 3: Merapikan DNS Cloudflare (Agar Tidak Ada SPF Ganda)

Menurut standar DNS email, satu domain **tidak boleh** memiliki dua record TXT `v=spf1` terpisah karena dapat membuat server penerima (Gmail/Yahoo/Outlook) menandai email sebagai Spam atau menolak SPF.

1. Buka Cloudflare Dashboard -> domain **`uussrir.my.id`** -> **`DNS`** -> **`Records`**.
2. Cari semua baris bertipe **`TXT`** pada nama root (**`uussrir.my.id`** atau **`@`**) yang isinya diawali **`v=spf1`**.
3. Pastikan hasil akhirnya hanya ada **1 baris** record **`TXT`** untuk `v=spf1` dengan isi gabungan Cloudflare + Brevo sebagai berikut:
   - **Type:** `TXT`
   - **Name:** `@`
   - **Content:**
     ```text
     v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all
     ```
   - Jika sebelumnya ada 2 baris `v=spf1` (satu dari Cloudflare dan satu dari Brevo), edit baris pertama menjadi nilai gabungan di atas, lalu **hapus** baris `v=spf1` yang kedua.
4. Pastikan juga record **DMARC** sudah ada 1 baris (tidak boleh ganda):
   - **Type:** `TXT`
   - **Name:** `_dmarc`
   - **Content:**
     ```text
     v=DMARC1; p=none;
     ```
     *(Jika Brevo sudah membuatkan record `_dmarc` dengan `rua=...`, Anda cukup memakai record `_dmarc` buatan Brevo tersebut dan tidak perlu membuat baris kedua).*
5. Cek daftar final record DNS email di Cloudflare Anda harus kurang lebih berisi:
   - **3 record `MX`** milik Cloudflare Email Routing (`route1.mx.cloudflare.net`, `route2.mx.cloudflare.net`, `route3.mx.cloudflare.net`).
   - **1 record `TXT` (`@`)** untuk **SPF gabungan** (`v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all`).
   - **1 record `TXT` (`@`)** untuk kode verifikasi Brevo (`brevo-code:...`).
   - **1 atau 2 record `TXT`/`CNAME`** (`_domainkey`) untuk **DKIM** Brevo (Proxy: DNS only).
   - **1 record `TXT` (`_dmarc`)** untuk **DMARC**.

---

## Tahap 4: Menyambungkan Pengirim `uus@uussrir.my.id` ke Gmail (*Send mail as*)

Pengaturan ini **harus dilakukan lewat browser PC/laptop** (tidak tersedia di aplikasi HP), namun setelah selesai dipasang, otomatis ikut aktif di aplikasi Gmail HP juga.

1. Buka **`https://mail.google.com`** menggunakan akun **Gmail pribadi** yang sama dengan Gmail tujuan pada Tahap 1.
2. Klik ikon **Gerigi (Settings)** di pojok kanan atas -> klik tombol **`See all settings`** (*Lihat semua setelan*).
3. Pada deretan tab di bagian atas, klik **`Accounts and Import`** (*Akun dan Impor*).
4. Gulir ke bagian **`Send mail as:`** (*Kirim email sebagai:*), lalu klik tautan **`Add another email address`** (*Tambahkan alamat email lain*).
5. Akan terbuka jendela kecil pop-up langkah 1:
   - **Name:** `Uus Sri Rahayuningsih, S.Pd.`
   - **Email address:** `uus@uussrir.my.id`
   - Pastikan kotak **`Treat as an alias`** dalam keadaan **tercentang**.
   - Klik tombol **`Next Step`**.
6. Pada jendela pop-up langkah 2 (konfigurasi SMTP), isi persis data dari Brevo pada Tahap 2 langkah 6:
   - **SMTP Server:** `smtp-relay.brevo.com`
   - **Port:** pilih **`587`**
   - **Username:** tempel **Login SMTP** dari Brevo (format `...@smtp-brevo.com`), bukan alamat email Gmail dan bukan API key `xkeysib-...` bila menggunakan SMTP key terpisah.
   - **Password:** tempel **SMTP Key** yang Anda buat di Tahap 2 langkah 6.
   - Pilih radio button **`Secured connection using TLS`** (*recommended*).
   - Klik **`Add Account`**.
7. **Verifikasi kode konfirmasi Gmail:**
   - Gmail akan mengirim email berisi kode konfirmasi ke `uus@uussrir.my.id`.
   - Karena Email Routing sudah aktif (Tahap 1), email konfirmasi itu akan masuk ke kotak masuk **Gmail pribadi** Anda dalam 5 sampai 30 detik.
   - Buka kotak masuk Gmail, salin kode verifikasi angka tersebut (atau klik tautan konfirmasi di dalam email), lalu tempel ke kotak pop-up Gmail dan klik **`Verify`**.
8. **Atur perilaku balas otomatis:**
   - Kembali ke halaman **Gmail -> Settings -> Accounts and Import -> Send mail as:**.
   - Di bawah daftar alamat, pada bagian *"When replying to a message:"*, pilih **`Reply from the same address the message was sent to`** (*Balas dari alamat yang sama dengan alamat tujuan pesan*).
   - *(Opsional)* Jika Anda ingin saat klik tombol **Compose / Tulis** baru selalu langsung memakai `uus@uussrir.my.id`, klik **`make default`** (*jadikan default*) di sebelah baris `uus@uussrir.my.id`.

**Cara pakai setelah aktif:**
- **Di Gmail PC & Gmail HP:** klik **Compose / Tulis** -> klik alamat email Anda di baris **From / Dari** -> pilih **`uus@uussrir.my.id`** -> tulis pesan dan kirim.
- **Saat membalas:** ketika seseorang mengirim email ke `uus@uussrir.my.id`, saat Anda menekan **Reply**, pengirim otomatis terisi `uus@uussrir.my.id`.

---

## Tahap 5: Pengujian Menyeluruh (Terima, Kirim, & Portal Guru)

Lakukan 3 uji coba singkat ini untuk memastikan seluruh alur berjalan 100%:

1. **Uji Terima Email ke `uus@uussrir.my.id`:**
   - Gunakan akun email lain (misalnya Gmail cadangan atau email teman), kirim email uji ke **`uus@uussrir.my.id`**.
   - Cek kotak masuk Gmail pribadi Anda: email harus masuk dalam hitungan detik.
   - Anda juga dapat memeriksa status penerusan di **Cloudflare Dashboard -> Email Routing -> Activity log**.
2. **Uji Kirim & Balas dari Gmail sebagai `uus@uussrir.my.id`:**
   - Dari Gmail pribadi, klik **Compose / Tulis**, ganti baris **From** menjadi **`uus@uussrir.my.id`**, lalu kirim ke akun email cadangan Anda.
   - Buka akun email cadangan tersebut: pastikan pengirim tertulis `Uus Sri Rahayuningsih, S.Pd. <uus@uussrir.my.id>` dan masuk ke **Kotak Masuk Utama** (bukan Spam).
   - Cek di **Brevo Dashboard -> Transactional -> Logs**: akan tercatat status **`Delivered`**.
3. **Uji Pengiriman Otomatis dari Portal Guru (`app.uussrir.my.id`):**
   - Login ke `https://app.uussrir.my.id` sebagai guru -> buka **Pengaturan Akun**.
   - Klik langsung **Uji Kirim Email** (dengan kotak **Email tujuan uji** dibiarkan kosong): sekarang email ke `uus@uussrir.my.id` juga akan otomatis diteruskan Cloudflare ke Gmail pribadi Anda.
   - Anda juga bisa mengetik alamat Gmail lain di kotak **`Email tujuan uji (opsional)`** lalu klik **Uji Kirim Email**, atau memberi perintah di **Asisten Mengajar**: *"Uji kirim email ke nama@gmail.com"*.

---

## Tahap 6: Penanganan Masalah Umum & Alternatif Kotak Masuk Mandiri

### Masalah yang Sering Terjadi & Solusinya

1. **Error `Authentication failed` atau kode `535` saat menambahkan SMTP di pop-up Gmail:**
   - Penyebab paling sering: salah menempel **API Key** (`xkeysib-...`) padahal kolom **Password** meminta **SMTP Key**, atau kolom **Username** diisi `uus@uussrir.my.id` padahal Brevo mewajibkan **Login SMTP** (`...@smtp-brevo.com`).
   - Solusi: buka Brevo -> **SMTP & API -> tab SMTP**, salin persis kolom **Login** dan buat ulang 1 **SMTP key** baru.
2. **Email terkirim tapi masuk ke folder Spam penerima:**
   - Periksa **Brevo -> Senders, Domains & Dedicated IPs -> Domains**: pastikan `uussrir.my.id` berstatus **`Authenticated`** (DKIM aktif).
   - Periksa **Cloudflare DNS**: pastikan hanya ada **1 baris** TXT `v=spf1` yang mencakup `include:spf.brevo.com`.
3. **Email dari `uus@uussrir.my.id` ditolak Brevo (*Sender not verified*):**
   - Pastikan `uussrir.my.id` sudah *Authenticated* di Brevo **Domains**, atau alamat `uus@uussrir.my.id` sudah terdaftar *Verified* di tab **Senders**.
4. **Alamat pengirim portal otomatis (`noreply@uussrir.my.id`):**
   - Saat ini portal memakai `EMAIL_FROM="Uus Teaching Workspace <noreply@uussrir.my.id>"` pada `apps/api-worker/wrangler.jsonc`.
   - Jika Anda lebih suka email otomatis sistem (reset sandi, aktivasi siswa, uji email) juga memakai `uus@uussrir.my.id` agar terlihat akrab bagi siswa dan orang tua, cukup ubah variabel `EMAIL_FROM` tersebut menjadi `Uus Teaching Workspace <uus@uussrir.my.id>` lalu deploy ulang.

### Alternatif: Jika Ingin Kotak Masuk Terpisah Penuh (Tanpa Numpang di Gmail)

Jika di masa depan Anda menginginkan akun login dan ruang penyimpanan email khusus sekolah yang terpisah dari Gmail pribadi:
- **Zoho Mail Forever Free** (gratis untuk 1 domain hingga 5 alamat seperti `uus@uussrir.my.id`, kapasitas 5 GB per akun, tersedia aplikasi web & HP Zoho Mail).
- **Google Workspace** (berbayar per bulan, tampilan dan aplikasi identik Gmail langsung menggunakan akun `uus@uussrir.my.id`).

**Peringatan penting jika pindah ke Zoho Mail atau Google Workspace:**
Satu domain hanya dapat memiliki satu penyedia penerima email utama (**MX record**). Jika Anda pindah ke Zoho Mail atau Google Workspace, Anda wajib **mematikan Cloudflare Email Routing** dan mengganti record MX di Cloudflare dengan MX milik Zoho/Google.
