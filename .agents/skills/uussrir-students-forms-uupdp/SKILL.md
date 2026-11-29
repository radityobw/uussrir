---
name: uussrir-students-forms-uupdp
description: >-
  Use this skill when implementing, testing, or debugging Phase 2 features: Students & Classes
  Management (M05) with multi-year enrollments, UU PDP Article 25 Parental Consent activation gate,
  Unified Data Collection Forms (M03) with Conditional DAG validation, Guest Share Links, and
  formula-safe CSV/Excel exports.
---

# Phase 2 Engineering Workflow: Students, Classes, UU PDP Consent & Forms

## 1. UU PDP Pasal 25 Parental Consent & Aktivasi NIS

- Aktivasi akun siswa di bawah 18 tahun (`isMinor: true`) **wajib** memiliki catatan persetujuan orang tua/wali aktif (`consents.status === 'granted'`, `consentType === 'account_activation'`).
- Baik `POST /api/v1/students/:id/issue-activation` maupun `POST /api/v1/student/activate/:token` wajib memverifikasi consent aktif dan mengembalikan RFC 7807 `403 PARENTAL_CONSENT_REQUIRED` bila consent belum diberikan atau sudah dicabut (`revoked`).
- Login siswa mendukung `studentCode` (NIS/NISN) + password tanpa mewajibkan alamat email pribadi (`ADR-004`).

## 2. Normalisasi Kelas & Tahun Ajaran (`enrollments`)

- Identitas siswa (`student_profiles`) dipisahkan dari keanggotaan kelas per semester (`enrollments`).
- Kenaikan kelas (`POST /api/v1/students/:id/promote`) mengubah status enrollment lama menjadi `'promoted'` dan menambah baris enrollment baru berstatus `'active'`, menjaga riwayat akademik tahun ajaran sebelumnya tetap utuh.
- Endpoint kelas, profil siswa, dan pengumuman menegakkan isolasi antarkelas/antarsiswa (anti-IDOR): siswa hanya dapat membaca profilnya sendiri, roster kelas yang diikutinya, dan pengumuman kelasnya.

## 3. Forms Builder: Conditional DAG & Ekspor Aman Formula

- Setiap skema form yang dibuat/diperbarui wajib lulus `validateFormDag(fields)`: menolak referensi `sourceFieldId` tidak valid dan mendeteksi siklus dependensi kondisi (error `422 FORM_CONDITIONAL_CYCLE`).
- Saat evaluasi `POST /api/v1/public/forms/:token/submit`:
  1. Verifikasi `CaptchaAdapter.verifyToken(...)` (`403 CAPTCHA_FAILED`).
  2. Terapkan rate limit per token & IP pada access code (`429 TOO_MANY_ACCESS_ATTEMPTS`).
  3. Abaikan flag `required` pada field yang tersembunyi oleh kondisi `visibleWhen`, serta buang nilai field tersembunyi dari payload tervalidasi (`sanitizedAnswers`).
- Ekspor CSV & SpreadsheetML Excel wajib memanggil `sanitizeSpreadsheetCell()` agar nilai berawalan `=`, `+`, `-`, `@`, `\t`, `\r` diawali kutip tunggal `'` dan bertipe string aman (`ADR-008`).
