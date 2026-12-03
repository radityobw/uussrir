import { createHash } from 'node:crypto';
import { z } from 'zod';

export const MaterialVisibilitySchema = z.enum(['private', 'class', 'link', 'public']);
export type MaterialVisibility = z.infer<typeof MaterialVisibilitySchema>;

export const FolderScopeSchema = z.enum(['materials', 'forms', 'assessments', 'rpms']);
export type FolderScope = z.infer<typeof FolderScopeSchema>;

export const TrashEntityTypeSchema = z.enum([
  'material',
  'folder',
  'student',
  'class',
  'form',
  'rpm',
  'curriculum',
  'assessment',
]);
export type TrashEntityType = z.infer<typeof TrashEntityTypeSchema>;

export const CreateFolderSchema = z.object({
  name: z.string().trim().min(1).max(120),
  parentId: z.string().uuid().nullable().optional().default(null),
  scope: FolderScopeSchema.optional().default('materials'),
});

export const RenameFolderSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  parentId: z.string().uuid().nullable().optional(),
});

export const CreateMaterialSchema = z.object({
  title: z.string().trim().min(2).max(200),
  subject: z.string().trim().min(2).max(80).default('Bahasa Inggris'),
  description: z.string().trim().max(2000).optional().default(''),
  folderId: z.string().uuid().nullable().optional().default(null),
  visibility: MaterialVisibilitySchema.default('private'),
  classIds: z.array(z.string().uuid()).max(30).optional().default([]),
  fileId: z.string().uuid().nullable().optional().default(null),
  contentText: z.string().max(500_000).optional().default(''),
});

export const UpdateMaterialSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  subject: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(2000).optional(),
  folderId: z.string().uuid().nullable().optional(),
  visibility: MaterialVisibilitySchema.optional(),
  classIds: z.array(z.string().uuid()).max(30).optional(),
  contentText: z.string().max(500_000).optional(),
});

export const UploadCompleteSchema = z.object({
  fileId: z.string().uuid().optional(),
  objectKey: z.string().trim().min(5).max(512),
  declaredUncompressedBytes: z.number().int().nonnegative().optional(),
  sampleBase64: z.string().max(65_536).optional(),
  extractedText: z.string().max(500_000).optional(),
});

export const ShareLinkCreateSchema = z.object({
  accessCode: z.string().trim().min(4).max(32).optional(),
  expiresInHours: z.number().int().min(1).max(24 * 365).optional(),
  maxAttempts: z.number().int().min(1).max(10_000).optional(),
});

export const RestoreTrashSchema = z.object({
  conflictResolution: z.enum(['fail', 'rename', 'cancel']).default('fail'),
});

export const PermanentPurgeSchema = z.object({
  confirmText: z.literal('HAPUS PERMANEN'),
});

export function computePurgeAt(deletedAt = new Date(), retentionDays = 30): Date {
  return new Date(deletedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000);
}

export function computeSha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function startsWithBytes(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

const ZIP_OFFICE_MIMES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const TEXT_MIMES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/csv',
  'application/json',
]);

/**
 * Validates actual object magic bytes against the declared MIME type (ADR-003).
 */
export function verifyMagicBytes(
  declaredMime: string,
  bytes: Uint8Array
): { valid: boolean; detected: string; reason?: string } {
  const mime = declaredMime.split(';')[0].trim().toLowerCase();
  if (bytes.length === 0) {
    return { valid: false, detected: 'empty', reason: 'File kosong tidak diizinkan.' };
  }

  if (mime === 'application/pdf') {
    const ok = startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    return ok
      ? { valid: true, detected: 'application/pdf' }
      : { valid: false, detected: 'mismatch', reason: 'Header file bukan PDF yang valid (%PDF-).' };
  }

  if (mime === 'image/png') {
    const ok = startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return ok
      ? { valid: true, detected: 'image/png' }
      : { valid: false, detected: 'mismatch', reason: 'Header file bukan PNG yang valid.' };
  }

  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    const ok = startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    return ok
      ? { valid: true, detected: 'image/jpeg' }
      : { valid: false, detected: 'mismatch', reason: 'Header file bukan JPEG yang valid.' };
  }

  if (mime === 'image/gif') {
    const ok = startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38]); // GIF8
    return ok
      ? { valid: true, detected: 'image/gif' }
      : { valid: false, detected: 'mismatch', reason: 'Header file bukan GIF yang valid (GIF8).' };
  }

  if (mime === 'image/webp') {
    const ok =
      bytes.length >= 12 &&
      startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return ok
      ? { valid: true, detected: 'image/webp' }
      : { valid: false, detected: 'mismatch', reason: 'Header file bukan WebP yang valid.' };
  }

  if (ZIP_OFFICE_MIMES.has(mime)) {
    const ok =
      startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
      startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
      startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08]);
    return ok
      ? { valid: true, detected: 'application/zip' }
      : { valid: false, detected: 'mismatch', reason: 'Header file ZIP/Office tidak cocok (PK).' };
  }

  if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
    const isId3 = startsWithBytes(bytes, [0x49, 0x44, 0x33]);
    const isFrame = bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    return isId3 || isFrame
      ? { valid: true, detected: 'audio/mpeg' }
      : { valid: false, detected: 'mismatch', reason: 'Header audio MP3 tidak valid.' };
  }

  if (mime === 'audio/wav' || mime === 'audio/x-wav' || mime === 'audio/wave') {
    const ok =
      bytes.length >= 12 &&
      startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x41 &&
      bytes[10] === 0x56 &&
      bytes[11] === 0x45;
    return ok
      ? { valid: true, detected: 'audio/wav' }
      : { valid: false, detected: 'mismatch', reason: 'Header audio WAV tidak valid (RIFF/WAVE).' };
  }

  if (mime === 'audio/ogg' || mime === 'video/ogg') {
    const ok = startsWithBytes(bytes, [0x4f, 0x67, 0x67, 0x53]); // OggS
    return ok
      ? { valid: true, detected: mime }
      : { valid: false, detected: 'mismatch', reason: 'Header media OGG tidak valid (OggS).' };
  }

  if (mime === 'audio/webm' || mime === 'video/webm') {
    const ok = startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3]); // EBML
    return ok
      ? { valid: true, detected: mime }
      : { valid: false, detected: 'mismatch', reason: 'Header media WebM tidak valid (EBML).' };
  }

  if (mime === 'video/mp4' || mime === 'audio/mp4') {
    const isFtyp =
      bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70;
    return isFtyp
      ? { valid: true, detected: mime }
      : { valid: false, detected: 'mismatch', reason: 'Header container MP4 tidak valid (ftyp).' };
  }

  if (mime === 'video/quicktime' || mime === 'audio/x-m4a') {
    const atom =
      bytes.length >= 8
        ? String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7])
        : '';
    const isValidAtom = atom === 'ftyp' || atom === 'moov' || atom === 'mdat' || atom === 'wide' || atom === 'free';
    return isValidAtom
      ? { valid: true, detected: mime }
      : { valid: false, detected: 'mismatch', reason: 'Header container media Apple/MOV/M4A tidak valid.' };
  }

  if (TEXT_MIMES.has(mime)) {
    for (let i = 0; i < Math.min(bytes.length, 4096); i++) {
      if (bytes[i] === 0x00) {
        return { valid: false, detected: 'binary', reason: 'File teks mengandung byte biner NUL.' };
      }
    }
    const sample = Buffer.from(bytes.subarray(0, 1024)).toString('utf8').toLowerCase();
    if (sample.includes('<svg') || sample.includes('<script') || sample.includes('<!doctype html')) {
      return { valid: false, detected: 'active-markup', reason: 'Konten SVG/HTML/Script ditolak di file teks.' };
    }
    return { valid: true, detected: mime };
  }

  return { valid: false, detected: 'unsupported', reason: `Tipe MIME ${mime} tidak didukung.` };
}

export const MAX_ARCHIVE_RATIO = 100;
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

export function checkArchiveBombSafety(params: {
  compressedBytes: number;
  uncompressedBytes: number;
}): { safe: boolean; ratio: number; reason?: string } {
  const ratio =
    params.compressedBytes > 0
      ? params.uncompressedBytes / params.compressedBytes
      : params.uncompressedBytes > 0
        ? Infinity
        : 1;

  if (params.uncompressedBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
    return {
      safe: false,
      ratio,
      reason: `Ukuran ekstrak (${params.uncompressedBytes} byte) melampaui batas 50 MB.`,
    };
  }
  if (ratio > MAX_ARCHIVE_RATIO) {
    return {
      safe: false,
      ratio,
      reason: `Rasio kompresi (${ratio.toFixed(1)}:1) melampaui batas anti-bomb 100:1.`,
    };
  }
  return { safe: true, ratio };
}
