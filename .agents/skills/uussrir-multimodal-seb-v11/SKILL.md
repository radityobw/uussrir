---
name: uussrir-multimodal-seb-v11
description: >-
  Use this skill when implementing, testing, or debugging Phase 5 (v1.1) features: 14 advanced
  question types with server-enforced audio replay caps, Safe Exam Browser (SEB) SHA-256 request
  verification, Photo-to-Text OCR with UU PDP PII header crop/masking and sheet_group_id ordering,
  Voice-to-Text STT Speaking Bridge with consent gate, 180-day artifact retention sweeps, and
  Trivy + SIDIK/SIDIK-ML security scanning.
---

# Phase 5 Engineering Workflow: Multimodal OCR/STT, SEB & Security Scans (`v1.1`)

## 1. 14 Tipe Soal Lanjutan & Batas Pemutaran Audio

- Skema `QuestionTypeSchema` mencakup 11 tipe inti v1.0 dan 14 tipe v1.1 (`drag_and_drop`, `image_based`, `audio_based`, `video_based`, `listening_comprehension`, `reading_comprehension`, `sentence_construction`, `word_arrangement`, `categorization`, `hotspot`, `matrix`, `interactive_worksheet`, `speaking_response`).
- Soal Listening yang menyertakan `maxAudioReplays` mewajibkan endpoint `POST /api/v1/attempts/:id/questions/:questionId/media-url` menghitung jumlah putar di server (`incrementAudioReplayCount`) dan mengembalikan `429 MAX_AUDIO_REPLAYS_EXCEEDED` bila terlampaui.

## 2. Verifikasi Safe Exam Browser (`SEB`)

- Asesmen dengan `requireSeb: true` wajib memeriksa header `X-SafeExamBrowser-ConfigKeyHash` dan `X-SafeExamBrowser-RequestHash` via `verifySebHeaders` memakai perbandingan konstan waktu `timingSafeEqual` atas `sha256(requestUrl + configKeyHash)`.
- Kegagalan header SEB ditolak dengan `403 SEB_VERIFICATION_FAILED`.

## 3. Photo-to-Text OCR, Voice-to-Text STT & Retensi 180 Hari (`M06` v1.1)

- **UU PDP PII Header Masking (`POST /api/v1/grading/ocr/upload`)**: Saat `privacyMaskEnabled: true` (default), `applyOcrPiiHeaderMask` menyamarkan area header nama/NIS sebelum payload diteruskan ke `OCRAdapter`. Halaman majemuk dikelompokkan dengan `sheetGroupId` dan `pageOrder`.
- **Voice Speaking Bridge (`POST /api/v1/grading/stt/transcribe`)**: Memeriksa persetujuan `voice_assessment` siswa (`403 VOICE_CONSENT_REQUIRED`) sebelum memanggil `STTAdapter`.
- **Retensi 180 Hari (`grading_artifact_retention_sweep`)**: Saat nilai difinalisasi (`POST /api/v1/grading/jobs/:id/finalize`), masa retensi disetel 180 hari. Job retensi menghapus objek foto/audio mentah di storage S3 sementara catatan nilai di `grades` dan `grade_history` tetap utuh selamanya.

## 4. Lint, Anti-Slop, Trivy, & SIDIK / SIDIK-ML

- Jalankan `pnpm run lint:slop` untuk audit anti-AI-slop, privasi UU PDP, dan gerbang `[6/6]` Bahasa Awam.
- Jalankan `pnpm run security:scan` untuk mengeksekusi pemindaian secret/misconfig/SCA menggunakan Trivy dan SIDIK / SIDIK-ML (menghormati `.sidikignore`).

## 5. Asisten AI Multimodal (Lampiran File, Foto, Video, & Suara)

- Skema `AiChatAttachmentSchema` dan `AiCopilotChatSchema` di `packages/validators/src/assessments.ts` mendukung pesan teks dan/atau hingga 5 lampiran multimodal (`image`, `video`, `audio`, `document`).
- Route `POST /api/v1/ai/chat` di `apps/api-worker/src/routes/ai.ts` menolak file `.svg` / `image/svg+xml` (`422 VALIDATION_FAILED`), menerapkan `pseudonymizeStudentText` terhadap `extractedTextHint` (UU PDP Pasal 56), menyaring Markdown via `sanitizeCopilotMarkdown`, dan mengembalikan ringkasan `attachmentsReceived`.
- Komponen `apps/web/src/components/AiCopilotDock.tsx` menyediakan pemilih `Foto`, `Video`, `Suara`, `File`, rekam mikrofon langsung (`MediaRecorder`), drag-drop, tempel gambar, serta embed media aman (`<img>`, `<video controls>`, `<audio controls>`, kartu dokumen) yang patuh `max-w-full overflow-hidden`.
