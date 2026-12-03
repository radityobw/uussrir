import { useCallback, useEffect, useRef, useState } from 'react';
import { showToast } from '../lib/workspace-feedback';
import {
  Check,
  ChevronDown,
  Copy,
  FileAudio,
  FileText,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  ApiProblemError,
  chatAiCopilotApi,
  completeUploadApi,
  confirmAiWorkflowApi,
  createAiChatSessionApi,
  deleteAiChatSessionApi,
  initUploadApi,
  listAiChatSessionsApi,
  undoAiMutationApi,
  updateAiChatSessionApi,
  uploadFileToPresignedUrl,
  type AiChatAttachmentInput,
  type AiChatSessionDto,
  type AiChatSessionMessageDto,
} from '../lib/api';
import { TabTransition } from './MotionMicro';
import {
  CallChip,
  PromptBar,
  RefineFrame,
  StatusLine,
  ThoughtLine,
  VoicePill,
  type PromptBarCommand,
  type PromptBarModel,
  type PromptBarSource,
} from './AiCopilotMicro';
import { PeekRating, SlideCommit, WarmTooltip } from './WorkspaceMicro';

const PROMPT_BAR_COMMANDS: PromptBarCommand[] = [
  { key: 'ringkas', name: '/ringkas', description: 'Ringkas agenda & data ruang kerja hari ini', prompt: 'Ringkas ruang kerja semua fitur hari ini' },
  { key: 'rpm', name: '/rpm', description: 'Susun draf Rencana Ajar (RPM) Kelas 8', prompt: 'Buat RPM kelas 8 tentang Invitation Letter' },
  { key: 'surat', name: '/surat', description: 'Buat draf surat resmi atau wali murid', prompt: 'Buat surat wali murid undangan pertemuan kelas 8A' },
  { key: 'kuis', name: '/kuis', description: 'Buat draf soal kuis atau buka sesi live', prompt: 'Buat kuis Narrative Text' },
  { key: 'nilai', name: '/nilai', description: 'Lihat atau catat nilai tugas siswa', prompt: 'Lihat daftar nilai siswa yang perlu diperiksa' },
  { key: 'kalender', name: '/kalender', description: 'Atur kalender akademik & pertemuan', prompt: 'Lihat jadwal kalender akademik semester aktif' },
  { key: 'siswa', name: '/siswa', description: 'Cek daftar kelas, siswa, & izin orang tua', prompt: 'Lihat daftar siswa aktif' },
  { key: 'sampah', name: '/sampah', description: 'Periksa berkas yang baru dihapus', prompt: 'Lihat tempat sampah' },
];

const PROMPT_BAR_SOURCES: PromptBarSource[] = [
  { key: 'materials', name: 'Bahan Ajar', description: 'Materi PDF, modul, & handout aktif', kind: 'context' },
  { key: 'rpm', name: 'Rencana Ajar (RPM)', description: 'Dokumen RPM & LKM Kelas 7-9', kind: 'context' },
  { key: 'grades', name: 'Daftar Nilai', description: 'Rekap nilai kuis & tugas siswa', kind: 'context' },
  { key: 'students', name: 'Siswa & Kelas', description: 'Daftar kelas & izin orang tua', kind: 'context' },
  { key: 'calendar', name: 'Kalender Akademik', description: 'Jadwal pertemuan & hari libur', kind: 'context' },
  { key: 'attach-image', name: 'Foto Lembar Kertas', description: 'Unggah PNG, JPG, atau WebP', attach: true, kind: 'image' },
  { key: 'attach-video', name: 'Video Pembelajaran', description: 'Unggah MP4, WebM, atau MOV', attach: true, kind: 'video' },
  { key: 'attach-audio', name: 'Rekaman Suara', description: 'Unggah MP3, WAV, atau M4A', attach: true, kind: 'audio' },
  { key: 'attach-doc', name: 'Dokumen PDF / Word', description: 'Unggah PDF, DOCX, PPTX, XLSX', attach: true, kind: 'document' },
];

const PROMPT_BAR_MODELS: PromptBarModel[] = [
  { key: 'ringkas', name: 'Ringkas', tag: 'Harian' },
  { key: 'detail', name: 'Detail', tag: 'Lengkap' },
  { key: 'bilingual', name: 'Inggris', tag: 'Bilingual' },
];

const PROMPT_BAR_EFFORTS = ['Singkat', 'Seimbang', 'Mendalam'];

type RoutePath =
  | '/login'
  | '/join'
  | '/s/:token'
  | '/exam/:attemptId'
  | '/teacher/dashboard'
  | '/teacher/materials'
  | '/teacher/forms'
  | '/teacher/assessments'
  | '/teacher/rpm'
  | '/teacher/word'
  | '/teacher/students'
  | '/teacher/grades'
  | '/teacher/trash'
  | '/teacher/settings'
  | '/student/activate/:token'
  | '/student/dashboard'
  | '/student/materials';

export type MediaKind = 'image' | 'video' | 'audio' | 'document';

interface ChatAttachment {
  id: string;
  kind: MediaKind;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl?: string;
  file?: File;
  fileId?: string;
  extractedTextHint?: string;
  stage?: 'queued' | 'uploading' | 'refining' | 'complete';
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tierBadge?: string;
  attachments?: ChatAttachment[];
  citations?: Array<{ label: string; route: RoutePath }>;
  thoughtTrace?: { durationSec: number; steps: string[] };
  callChip?: { label: string; status: 'success' | 'pending' | 'error'; durationSec: number };
  rating?: number;
}

const MAX_ATTACHMENTS = 5;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const ROUTE_CONTEXT_LABEL: Record<string, string> = {
  '/teacher/dashboard': 'Beranda',
  '/teacher/materials': 'Bahan Ajar',
  '/teacher/assessments': 'Kuis & Ujian Live',
  '/teacher/forms': 'Formulir Siswa',
  '/teacher/rpm': 'Rencana Ajar (RPM)',
  '/teacher/word': 'Dokumen Word',
  '/teacher/students': 'Siswa & Kelas',
  '/teacher/grades': 'Daftar Nilai',
  '/teacher/trash': 'Tempat Sampah',
  '/teacher/settings': 'Keamanan & Sinkronisasi',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function inferMimeTypeFromFile(file: File, kind: MediaKind): string {
  const raw = (file.type || '').split(';')[0].trim().toLowerCase();
  if (raw && raw !== 'application/octet-stream') {
    return raw;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'pdf':
      return 'application/pdf';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'csv':
      return 'text/csv';
    case 'txt':
      return 'text/plain';
    case 'md':
      return 'text/markdown';
    case 'json':
      return 'application/json';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'm4a':
      return 'audio/mp4';
    case 'ogg':
      return kind === 'video' ? 'video/ogg' : 'audio/ogg';
    case 'webm':
      return kind === 'video' ? 'video/webm' : 'audio/webm';
    case 'mp4':
      return kind === 'audio' ? 'audio/mp4' : 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    default:
      if (kind === 'image') return 'image/png';
      if (kind === 'audio') return 'audio/mpeg';
      if (kind === 'video') return 'video/mp4';
      return 'application/pdf';
  }
}

function detectMediaKind(file: File): MediaKind {
  const raw = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (raw.startsWith('image/') || ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || ext === 'gif') {
    return 'image';
  }
  if (raw.startsWith('video/') || ext === 'mp4' || ext === 'mov') return 'video';
  if (raw.startsWith('audio/') || ext === 'mp3' || ext === 'wav' || ext === 'm4a' || ext === 'ogg' || ext === 'webm') {
    return 'audio';
  }
  return 'document';
}

function toUploadCategory(
  file: File,
  kind: MediaKind
): 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx' | 'image' | 'txt' | 'zip' | 'audio' | 'video' {
  if (kind === 'image') return 'image';
  if (kind === 'video') return 'video';
  if (kind === 'audio') return 'audio';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'pdf';
  if (ext === 'docx' || ext === 'xlsx' || ext === 'csv' || ext === 'pptx' || ext === 'txt' || ext === 'zip') {
    return ext;
  }
  if (ext === 'md' || ext === 'json') {
    return 'txt';
  }
  return 'pdf';
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function extractClientTextHintIfPlain(file: File, mimeType: string): Promise<string | undefined> {
  if (file.size > 512 * 1024) return undefined;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isPlain =
    mimeType === 'text/plain' ||
    mimeType === 'text/csv' ||
    mimeType === 'text/markdown' ||
    mimeType === 'application/json' ||
    ext === 'txt' ||
    ext === 'csv' ||
    ext === 'md' ||
    ext === 'json';
  if (!isPlain) return undefined;
  try {
    const txt = (await file.text()).trim();
    return txt ? txt.slice(0, 14000) : undefined;
  } catch (err) {
    void err;
    return undefined;
  }
}

function getFriendlyActionTitle(toolName: string): string {
  switch (toolName) {
    case 'general_chat':
      return 'Percakapan Asisten';
    case 'workspace_overview':
      return 'Ringkasan Ruang Kerja';
    case 'list_materials':
      return 'Pencarian Bahan Ajar';
    case 'list_classes':
      return 'Daftar Kelas Aktif';
    case 'list_students':
      return 'Daftar Data Siswa';
    case 'list_rpms':
    case 'list_rpm_templates':
    case 'list_rpm_versions':
      return 'Rencana Ajar (RPM)';
    case 'list_word_documents':
      return 'Dokumen Word';
    case 'list_assessments':
    case 'list_live_sessions':
      return 'Kuis & Ujian Live';
    case 'list_forms':
    case 'list_form_submissions':
      return 'Formulir Siswa';
    case 'list_grades':
    case 'list_grading_jobs':
      return 'Daftar Nilai';
    case 'list_academic_calendars':
      return 'Kalender Akademik';
    case 'list_trash':
      return 'Tempat Sampah';
    case 'update_material_visibility':
      return 'Bagikan atau tutup akses bahan ajar';
    case 'publish_grades':
      return 'Tampilkan nilai ke Portal Siswa';
    case 'publish_form':
      return 'Terbitkan formulir untuk diisi';
    case 'approve_form_submission':
      return 'Setujui tanggapan atau pendaftaran formulir';
    case 'reject_form_submission':
      return 'Tolak tanggapan formulir';
    case 'publish_assessment':
      return 'Terbitkan paket kuis ke kelas';
    case 'create_live_session':
      return 'Buka ruang kuis live kelas';
    case 'control_live_session':
      return 'Atur status ruang kuis live';
    case 'grant_parental_consent':
      return 'Catat izin orang tua/wali murid';
    case 'promote_student':
      return 'Pindahkan atau naikkan kelas siswa';
    case 'restore_rpm_version':
      return 'Pulihkan salinan versi RPM sebelumnya';
    case 'restore_trash_item':
      return 'Pulihkan data dari Tempat Sampah';
    case 'update_material_title':
      return 'Perbarui judul bahan ajar';
    case 'delete_material':
      return 'Pindahkan bahan ajar ke Tempat Sampah';
    case 'delete_folder':
      return 'Pindahkan folder ke Tempat Sampah';
    case 'delete_academic_year':
      return 'Hapus tahun ajaran';
    case 'delete_class':
      return 'Pindahkan kelas ke Tempat Sampah';
    case 'delete_student':
      return 'Pindahkan data siswa ke Tempat Sampah';
    case 'delete_announcement':
      return 'Hapus pengumuman aktif';
    case 'delete_form':
      return 'Pindahkan formulir ke Tempat Sampah';
    case 'delete_curriculum':
      return 'Pindahkan topik kurikulum ke Tempat Sampah';
    case 'delete_rpm':
      return 'Pindahkan dokumen RPM ke Tempat Sampah';
    case 'publish_lkm_material':
      return 'Terbitkan LKM ke Bahan Ajar siswa';
    case 'publish_word_document_material':
      return 'Bagikan dokumen Word ke Bahan Ajar';
    case 'move_document_folder':
      return 'Pindahkan dokumen ke folder';
    case 'delete_calendar_event':
      return 'Hapus agenda dari kalender akademik';
    case 'delete_academic_calendar':
      return 'Hapus kalender akademik 1 tahun';
    case 'delete_assessment':
      return 'Pindahkan paket kuis ke Tempat Sampah';
    case 'delete_grade':
      return 'Hapus entri nilai';
    case 'list_ai_sessions':
      return 'Lihat daftar sesi obrolan';
    case 'create_ai_session':
      return 'Buat sesi obrolan baru';
    case 'rename_ai_session':
      return 'Ubah nama sesi obrolan';
    case 'delete_ai_session':
      return 'Hapus sesi obrolan';
    case 'get_system_runtime_status':
      return 'Cek status penyimpanan dan sistem';
    case 'get_maintenance_backup_status':
      return 'Cek jadwal pembersihan dan cadangan data';
    case 'get_workspace_launch_readiness':
      return 'Cek daftar kesiapan mengajar harian';
    case 'test_storage_connection':
      return 'Uji koneksi penyimpanan berkas';
    case 'verify_backup_restore':
      return 'Uji pemulihan cadangan data';
    case 'test_email_delivery':
      return 'Uji pengiriman notifikasi email';
    case 'run_maintenance_sweep':
      return 'Jalankan pembersihan berkas otomatis';
    case 'create_workspace_backup_snapshot':
      return 'Buat cadangan data terenkripsi';
    case 'purge_public_cache':
      return 'Segarkan cache halaman publik';
    case 'create_form':
      return 'Buat formulir & lembar jawaban';
    case 'update_form':
      return 'Perbarui isi formulir siswa';
    case 'create_assessment':
      return 'Buat paket kuis atau ujian';
    case 'update_assessment':
      return 'Perbarui paket kuis atau ujian';
    case 'create_rpm':
      return 'Susun draf Rencana Ajar (RPM)';
    case 'update_rpm':
      return 'Perbarui isi Rencana Ajar (RPM)';
    case 'create_word_document':
      return 'Buat Dokumen Word baru';
    case 'update_rpm_word_document':
      return 'Perbarui isi Dokumen Word';
    case 'create_material':
      return 'Tambahkan bahan ajar baru';
    case 'create_class':
      return 'Tambahkan data kelas baru';
    case 'create_student':
      return 'Tambahkan data siswa baru';
    case 'create_folder':
      return 'Buat folder bahan ajar';
    case 'create_announcement':
      return 'Buat pengumuman kelas';
    case 'create_academic_calendar':
      return 'Buat kalender akademik tahunan';
    case 'add_calendar_event':
      return 'Tambahkan agenda kalender';
    case 'create_manual_grade':
      return 'Catat nilai manual siswa';
    case 'bulk_delete':
      return 'Pindahkan beberapa item ke Tempat Sampah';
    default:
      return 'Perubahan data penting';
  }
}

function getRouteLinkLabel(route: RoutePath): string {
  switch (route) {
    case '/teacher/materials':
      return 'Buka Bahan Ajar';
    case '/teacher/rpm':
      return 'Buka Kalender & RPM';
    case '/teacher/word':
      return 'Buka Dokumen Word';
    case '/teacher/students':
      return 'Buka Siswa & Kelas';
    case '/teacher/forms':
      return 'Buka Formulir Siswa';
    case '/teacher/assessments':
      return 'Buka Kuis & Ujian';
    case '/teacher/grades':
      return 'Buka Daftar Nilai';
    case '/teacher/trash':
      return 'Buka Tempat Sampah';
    case '/teacher/settings':
      return 'Buka Pengaturan Akun';
    default:
      return 'Buka Beranda';
  }
}

const ALL_MODULE_EXAMPLES: Array<{ group: string; items: Array<{ label: string; prompt: string }> }> = [
  {
    group: 'Ringkasan & Pencarian',
    items: [
      { label: 'Ringkas ruang kerja', prompt: 'Ringkas ruang kerja semua fitur hari ini' },
      { label: 'Cek status sistem', prompt: 'Cek status penyimpanan sistem saat ini' },
      { label: 'Lihat daftar kelas', prompt: 'Lihat daftar kelas aktif' },
      { label: 'Cek isi tempat sampah', prompt: 'Lihat tempat sampah' },
    ],
  },
  {
    group: 'Kalender, RPM, LKM & Dokumen Word',
    items: [
      { label: 'Buat surat wali murid', prompt: 'Buat surat wali murid undangan pertemuan kelas 8A' },
      { label: 'Buat handout Bahasa Inggris', prompt: 'Buat handout Bahasa Inggris Descriptive Text Kelas 8' },
      { label: 'Buat soal ulangan cetak', prompt: 'Buatkan soal ulangan cetak Descriptive Text kelas 8' },
      { label: 'Pindahkan dokumen ke folder', prompt: 'Pindahkan surat Undangan Pertemuan ke folder Surat Resmi' },
      { label: 'Bagikan handout ke Bahan Ajar', prompt: 'Bagikan handout Bahasa Inggris ke kelas 8A' },
      { label: 'Buat kalender 1 tahun', prompt: 'Buat kalender akademik Bahasa Inggris Kelas 8 1 tahun' },
      { label: 'Tambah libur kalender', prompt: 'Tambah libur kalender 2026-10-15 Rapat MGMP Bahasa Inggris' },
      { label: 'Geser pertemuan kalender', prompt: 'Geser pertemuan kalender dari 2026-07-14 ke 2026-07-21' },
      { label: 'Buat RPM + LKM baru', prompt: 'Buat RPM kelas 8 tentang Invitation Letter' },
      { label: 'Atur mode Pengolah Kata F4', prompt: 'Aktifkan mode pengolah kata RPM kertas F4 lanskap' },
      { label: 'Terbitkan LKM ke siswa', prompt: 'Terbitkan LKM Invitation Letter ke kelas 8A' },
      { label: 'Salin RPM ke 8B', prompt: 'Salin RPM Descriptive Text ke kelas 8B' },
      { label: 'Lihat riwayat versi RPM', prompt: 'Lihat versi RPM Descriptive Text' },
      { label: 'Lihat template format RPM', prompt: 'Lihat template RPM yang tersedia' },
      { label: 'Tambah topik kurikulum', prompt: 'Tambah kurikulum kelas 8 Expressing Appreciation' },
    ],
  },
  {
    group: 'Bahan Ajar & Folder',
    items: [
      { label: 'Susun bahan ajar lengkap', prompt: 'Buatkan bahan ajar lengkap tentang Passive Voice kelas 9' },
      { label: 'Buat bahan ajar baru', prompt: 'Buat bahan ajar Greeting Cards Kelas 8' },
      { label: 'Buat folder baru', prompt: 'Buat folder bahan ajar Latihan Kosakata' },
      { label: 'Bagikan materi ke umum', prompt: 'Bagikan materi Descriptive Text ke publik' },
    ],
  },
  {
    group: 'Kelas, Siswa & Pengumuman',
    items: [
      { label: 'Tambah kelas 8C', prompt: 'Buat kelas 8C' },
      { label: 'Tambah siswa baru', prompt: 'Tambah siswa Rina Putri NIS 20260899' },
      { label: 'Naikkan kelas siswa', prompt: 'Naikkan siswa Siti Aminah ke kelas 8B' },
      { label: 'Buat pengumuman kelas', prompt: 'Buat pengumuman untuk kelas 8A: Bawa kamus Bahasa Inggris besok' },
    ],
  },
  {
    group: 'Kuis, Formulir & Nilai',
    items: [
      { label: 'Buat 10 soal kuis otomatis', prompt: 'Buatkan 10 soal kuis Simple Past Tense kelas 8' },
      { label: 'Buat draf kuis baru', prompt: 'Buat kuis Narrative Text' },
      { label: 'Buka ruang kuis live', prompt: 'Buka ruang live untuk kuis Descriptive Text kelas 8A' },
      { label: 'Buat lembar jawaban berbobot', prompt: 'Buatkan formulir lembar jawaban Asesmen Sumatif Kelas 8 EFGH 40 soal' },
      { label: 'Buat formulir survei', prompt: 'Buat formulir Survei Minat Belajar Siswa' },
      { label: 'Cek tanggapan formulir', prompt: 'Lihat tanggapan formulir siswa' },
      { label: 'Setujui kiriman formulir', prompt: 'Setujui kiriman formulir yang menunggu' },
      { label: 'Catat nilai siswa', prompt: 'Input nilai Siti Aminah tugas Descriptive Text 92' },
      { label: 'Cek antrean koreksi foto & suara', prompt: 'Lihat antrean koreksi foto dan suara siswa' },
    ],
  },
  {
    group: 'Sesi Obrolan Asisten',
    items: [
      { label: 'Buat sesi obrolan baru', prompt: 'Buat sesi obrolan baru Persiapan PTS Kelas 8' },
      { label: 'Lihat daftar sesi obrolan', prompt: 'Lihat daftar sesi obrolan' },
      { label: 'Ubah nama sesi obrolan', prompt: 'Ubah nama sesi obrolan jadi Catatan Mengajar Semester Genap' },
    ],
  },
  {
    group: 'Pengaturan & Sistem',
    items: [
      { label: 'Cek kesiapan mengajar harian', prompt: 'Cek daftar kesiapan mengajar harian' },
      { label: 'Cek jadwal pembersihan & cadangan', prompt: 'Cek jadwal pembersihan dan status cadangan data' },
      { label: 'Uji penyimpanan berkas awan', prompt: 'Uji koneksi penyimpanan berkas' },
      { label: 'Buat cadangan data sekarang', prompt: 'Cadangkan data sekarang' },
      { label: 'Uji pemulihan cadangan', prompt: 'Uji pemulihan cadangan data' },
      { label: 'Segarkan halaman publik', prompt: 'Segarkan cache halaman publik' },
    ],
  },
];

const CHATROOMS_STORAGE_KEY = 'uussrir_ai_chatrooms_v1';

interface ChatRoomSession {
  id: string;
  title: string;
  pinned: boolean;
  updatedAt: string;
  messages: ChatMessage[];
}

const DEFAULT_WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome-1',
  role: 'assistant',
  tierBadge: 'Siap Membantu',
  text: 'Halo Ibu Uus. Saya siap membantu mengelola semua menu di sini: Kalender Akademik, RPM & LKM, Kurikulum, Bahan Ajar, Folder, Kelas, Siswa, Pengumuman, Formulir, Kuis, Daftar Nilai, maupun Sesi Obrolan. Perubahan ringan bisa dibatalkan dengan 1 klik, dan tindakan penting selalu meminta izin Ibu terlebih dahulu.',
};

function createLocalRoom(title = 'Obrolan Utama', id?: string): ChatRoomSession {
  return {
    id: id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    pinned: false,
    updatedAt: new Date().toISOString(),
    messages: [DEFAULT_WELCOME_MESSAGE],
  };
}

function fromApiSession(dto: AiChatSessionDto, existingLocal?: ChatRoomSession): ChatRoomSession {
  const mappedMessages: ChatMessage[] =
    dto.messages.length > 0
      ? dto.messages.map((m) => {
          const localMatch = existingLocal?.messages.find((lm) => lm.id === m.id);
          return {
            id: m.id,
            role: m.role === 'teacher' ? 'user' : 'assistant',
            text: m.text,
            tierBadge:
              m.statusBadge === 'butuh_izin'
                ? 'Menunggu Izin Ibu'
                : m.statusBadge === 'dibatalkan'
                  ? 'Dibatalkan'
                  : m.statusBadge === 'perlu_cek'
                    ? 'Dilindungi Keamanan'
                    : m.role === 'assistant'
                      ? localMatch?.tierBadge ?? 'Info Asisten'
                      : undefined,
            attachments:
              localMatch?.attachments ??
              m.attachments?.map((a, idx) => ({
                id: `srv-att-${m.id}-${idx}`,
                fileId: a.fileId,
                kind: a.kind,
                filename: a.filename,
                mimeType: a.mimeType,
                sizeBytes: a.sizeBytes,
                extractedTextHint: a.extractedTextHint,
                stage: 'complete' as const,
              })),
            citations:
              m.meta?.actionRoute
                ? [{ label: getRouteLinkLabel(m.meta.actionRoute as RoutePath), route: m.meta.actionRoute as RoutePath }]
                : localMatch?.citations,
            thoughtTrace: localMatch?.thoughtTrace,
            callChip: localMatch?.callChip,
            rating: localMatch?.rating,
          };
        })
      : [DEFAULT_WELCOME_MESSAGE];
  return {
    id: dto.id,
    title: dto.title,
    pinned: dto.pinned,
    updatedAt: dto.updatedAt,
    messages: mappedMessages,
  };
}

function toApiMessages(messages: ChatMessage[]): AiChatSessionMessageDto[] {
  return messages.slice(-80).map((m) => ({
    id: m.id,
    role: m.role === 'user' ? 'teacher' : 'assistant',
    text: m.text,
    time: '',
    statusBadge:
      m.tierBadge === 'Menunggu Izin Ibu'
        ? 'butuh_izin'
        : m.tierBadge === 'Dibatalkan'
          ? 'dibatalkan'
          : m.tierBadge === 'Dilindungi Keamanan'
            ? 'perlu_cek'
            : m.role === 'assistant'
              ? 'selesai'
              : undefined,
    attachments: m.attachments?.map((a) => ({
      fileId: a.fileId,
      filename: a.filename,
      mimeType: a.mimeType,
      kind: a.kind,
      sizeBytes: a.sizeBytes,
      extractedTextHint: a.extractedTextHint,
    })),
    meta: m.citations?.[0]?.route ? { actionRoute: m.citations[0].route } : undefined,
  }));
}

function loadStoredChatrooms(): { rooms: ChatRoomSession[]; activeRoomId: string } {
  const fallback = createLocalRoom('Obrolan Utama', 'local-default');
  if (typeof window === 'undefined') {
    return { rooms: [fallback], activeRoomId: fallback.id };
  }
  try {
    const raw = window.localStorage.getItem(CHATROOMS_STORAGE_KEY);
    if (!raw) return { rooms: [fallback], activeRoomId: fallback.id };
    const parsed = JSON.parse(raw) as { rooms?: ChatRoomSession[]; activeRoomId?: string };
    const validRooms = Array.isArray(parsed.rooms)
      ? parsed.rooms.filter((r) => r && typeof r.id === 'string' && Array.isArray(r.messages))
      : [];
    if (validRooms.length === 0) return { rooms: [fallback], activeRoomId: fallback.id };
    const active = validRooms.some((r) => r.id === parsed.activeRoomId)
      ? String(parsed.activeRoomId)
      : validRooms[0].id;
    return { rooms: validRooms, activeRoomId: active };
  } catch (err) {
    void err;
    return { rooms: [fallback], activeRoomId: fallback.id };
  }
}

function sortLocalRooms(rooms: ChatRoomSession[]): ChatRoomSession[] {
  return [...rooms].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function getFriendlyTierBadge(tier: number): string {
  switch (tier) {
    case 0:
      return 'Info Ruang Kerja';
    case 1:
      return 'Selesai (Bisa Dibatalkan)';
    case 2:
      return 'Menunggu Izin Ibu';
    case 3:
      return 'Dilindungi Keamanan';
    default:
      return 'Info Asisten';
  }
}

function buildMultimodalFallbackReply(attachments: ChatAttachment[], promptText: string): string {
  const kinds = new Set(attachments.map((a) => a.kind));
  const hints: string[] = [];
  if (kinds.has('image')) {
    hints.push('foto/gambar bisa dibaca tulisannya untuk dirangkum ke RPM atau dikoreksi (nama siswa disamarkan otomatis)');
  }
  if (kinds.has('audio')) {
    hints.push('rekaman suara bisa ditranskrip atau dijadikan bahan latihan mendengarkan (listening)');
  }
  if (kinds.has('video')) {
    hints.push('video pembelajaran dapat diringkas topiknya atau dibuatkan pertanyaan pemahaman');
  }
  if (kinds.has('document')) {
    hints.push('dokumen PDF/Word dapat diringkas menjadi Tujuan Pembelajaran dan daftar kosakata');
  }
  const names = attachments.map((a) => a.filename).join(', ');
  const prefix = promptText
    ? `Lampiran diterima (${names}) bersama permintaan: "${promptText}". `
    : `Lampiran diterima (${names}). `;
  return `${prefix}Berdasarkan berkas tersebut, ${hints.join('; ')}. Silakan beri tahu bagian mana yang ingin Ibu olah terlebih dahulu.`;
}

function getContextSuggestions(activeRoute: string): Array<{
  label: string;
  prompt: string;
  tier: 0 | 1 | 2 | 3;
  tool?: string;
}> {
  if (activeRoute === '/teacher/word') {
    return [
      {
        label: 'Buat surat pemberitahuan wali murid',
        prompt: 'Buat surat wali murid undangan pertemuan kelas 8A',
        tier: 1,
        tool: 'create_word_document',
      },
      {
        label: 'Rapikan dokumen ke folder',
        prompt: 'Pindahkan dokumen ke folder Arsip',
        tier: 1,
        tool: 'move_document_folder',
      },
      {
        label: 'Bagikan handout ke Bahan Ajar',
        prompt: 'Bagikan handout ke kelas 8A',
        tier: 2,
        tool: 'publish_word_document_material',
      },
    ];
  }
  if (activeRoute === '/teacher/rpm') {
    return [
      {
        label: 'Ringkas materi Descriptive Text Kelas 8',
        prompt: 'Ringkas Capaian dan Tujuan Pembelajaran Descriptive Text Kelas 8 dari bahan ajar aktif.',
        tier: 0,
      },
      {
        label: 'Rapikan judul modul ajar',
        prompt: 'Perbarui subjudul draf modul Descriptive Text',
        tier: 1,
        tool: 'update_material_title',
      },
    ];
  }
  if (activeRoute === '/teacher/materials') {
    return [
      {
        label: 'Cari bahan ajar Kelas 8',
        prompt: 'Cari bahan ajar Bahasa Inggris Kelas 8 beserta halamannya.',
        tier: 0,
      },
      {
        label: 'Bagikan ringkasan ke halaman umum',
        prompt: 'Bagikan ringkasan materi tenses ke halaman profil umum',
        tier: 2,
        tool: 'update_material_visibility',
      },
    ];
  }
  if (activeRoute === '/teacher/assessments') {
    return [
      {
        label: 'Cek ruang live & PIN aktif',
        prompt: 'Lihat daftar ruang live aktif',
        tier: 0,
      },
      {
        label: 'Buka ruang kuis live kelas 8A',
        prompt: 'Buka ruang live untuk kuis Descriptive Text kelas 8A',
        tier: 2,
        tool: 'create_live_session',
      },
      {
        label: 'Jeda ruang kuis live sementara',
        prompt: 'Jeda ruang live aktif',
        tier: 2,
        tool: 'control_live_session',
      },
    ];
  }
  if (activeRoute === '/teacher/students') {
    return [
      {
        label: 'Lihat daftar kelas & siswa',
        prompt: 'Lihat daftar siswa aktif',
        tier: 0,
      },
      {
        label: 'Pindahkan / naikkan kelas siswa',
        prompt: 'Naikkan siswa Siti Aminah ke kelas 8B',
        tier: 2,
        tool: 'promote_student',
      },
    ];
  }
  if (activeRoute === '/teacher/grades') {
    return [
      {
        label: 'Cek nilai yang perlu diperiksa',
        prompt: 'Ringkas nilai siswa yang masih perlu diperiksa di Daftar Nilai.',
        tier: 0,
      },
      {
        label: 'Tampilkan nilai ke siswa (perlu izin)',
        prompt: 'Tampilkan nilai hasil kuis yang sudah disahkan ke Portal Siswa',
        tier: 2,
        tool: 'publish_grades',
      },
    ];
  }
  if (activeRoute === '/teacher/forms') {
    return [
      {
        label: 'Lihat tanggapan formulir masuk',
        prompt: 'Lihat tanggapan formulir siswa',
        tier: 0,
      },
      {
        label: 'Setujui kiriman formulir menunggu',
        prompt: 'Setujui kiriman formulir yang menunggu',
        tier: 2,
        tool: 'approve_form_submission',
      },
      {
        label: 'Terbitkan draf formulir',
        prompt: 'Terbitkan formulir Survei Minat Belajar',
        tier: 2,
        tool: 'publish_form',
      },
    ];
  }
  if (activeRoute === '/teacher/trash') {
    return [
      {
        label: 'Lihat isi Tempat Sampah',
        prompt: 'Lihat tempat sampah',
        tier: 0,
      },
      {
        label: 'Pulihkan data dari Tempat Sampah',
        prompt: 'Pulihkan item dari tempat sampah',
        tier: 2,
        tool: 'restore_trash_item',
      },
    ];
  }
  if (activeRoute === '/teacher/settings') {
    return [
      {
        label: 'Ringkas ruang kerja hari ini',
        prompt: 'Ringkas ruang kerja semua fitur hari ini',
        tier: 0,
      },
      {
        label: 'Cek antrean koreksi foto & suara',
        prompt: 'Lihat antrean koreksi foto dan suara siswa',
        tier: 0,
      },
    ];
  }
  return [
    {
      label: 'Ringkas bahan ajar Kelas 8',
      prompt: 'Ringkas bahan ajar Bahasa Inggris Kelas 8 yang siap dipakai mengajar.',
      tier: 0,
    },
    {
      label: 'Rapikan judul materi Kelas 8A',
      prompt: 'Rapikan judul materi Descriptive Text Kelas 8A',
      tier: 1,
      tool: 'update_material_title',
    },
    {
      label: 'Bagikan materi ke halaman umum',
      prompt: 'Bagikan materi ini ke halaman profil umum agar bisa dibuka siswa',
      tier: 2,
      tool: 'update_material_visibility',
    },
  ];
}

export function AiCopilotDock({
  activeRoute,
  open,
  wide,
  onToggleWide,
  onClose,
  onNavigate,
}: {
  activeRoute: string;
  open: boolean;
  wide: boolean;
  onToggleWide: () => void;
  onClose: () => void;
  onNavigate: (next: RoutePath) => void;
}) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [stagedAttachments, setStagedAttachments] = useState<ChatAttachment[]>([]);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [draggingOver, setDraggingOver] = useState(false);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('ringkas');
  const [selectedEffort, setSelectedEffort] = useState<string>('Seimbang');
  const [activeTrace, setActiveTrace] = useState<{
    toolLabel: string;
    steps: string[];
    startedAt: number;
  } | null>(null);
  const [showAllCommands, setShowAllCommands] = useState(false);
  const [initialStore] = useState(() => loadStoredChatrooms());
  const [rooms, setRooms] = useState<ChatRoomSession[]>(initialStore.rooms);
  const [activeRoomId, setActiveRoomId] = useState<string>(initialStore.activeRoomId);
  const [sessionDrawerOpen, setSessionDrawerOpen] = useState(false);
  const [sessionSearch, setSessionSearch] = useState('');
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editingRoomTitle, setEditingRoomTitle] = useState('');
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [pendingWorkflow, setPendingWorkflow] = useState<{
    id: string;
    toolName: string;
    impact: string;
    localOnly?: boolean;
  } | null>(null);
  const [undoItem, setUndoItem] = useState<{ id: string; summary: string; localOnly?: boolean } | null>(null);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0];
  const messages = activeRoom.messages;
  const syncTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const serverSyncedRef = useRef(false);

  const persistRoomsLocal = useCallback((nextRooms: ChatRoomSession[], nextActiveId: string) => {
    if (typeof window === 'undefined') return;
    try {
      const compactRooms = nextRooms.slice(0, 30).map((r) => ({
        ...r,
        messages: r.messages.slice(-80).map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({ ...a, file: undefined })),
        })),
      }));
      window.localStorage.setItem(
        CHATROOMS_STORAGE_KEY,
        JSON.stringify({ rooms: compactRooms, activeRoomId: nextActiveId })
      );
    } catch (err) {
      void err;
    }
  }, []);

  const syncRoomsFromServer = useCallback(async () => {
    try {
      const serverRooms = await listAiChatSessionsApi();
      if (serverRooms.length === 0) return;
      setRooms((prev) => {
        const mergedFromServer = serverRooms.map((srv) => {
          const existing = prev.find((l) => l.id === srv.id);
          return fromApiSession(srv, existing);
        });
        const unsyncedLocal = prev.filter(
          (l) => !l.id.startsWith('chat-') && l.messages.length > 1 && !mergedFromServer.some((m) => m.id === l.id)
        );
        const sorted = sortLocalRooms([...mergedFromServer, ...unsyncedLocal]);
        const nextActive = sorted.some((s) => s.id === activeRoomId) ? activeRoomId : sorted[0].id;
        persistRoomsLocal(sorted, nextActive);
        setActiveRoomId(nextActive);
        return sorted;
      });
    } catch (err) {
      void err;
    }
  }, [activeRoomId, persistRoomsLocal]);

  useEffect(() => {
    if (!open || serverSyncedRef.current) return;
    serverSyncedRef.current = true;
    void syncRoomsFromServer();
  }, [open, syncRoomsFromServer]);

  useEffect(() => {
    persistRoomsLocal(rooms, activeRoomId);
  }, [rooms, activeRoomId, persistRoomsLocal]);

  const scheduleSessionSync = useCallback(
    (roomId: string, nextMessages: ChatMessage[], title: string) => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        if (!roomId.startsWith('chat-')) return;
        void updateAiChatSessionApi(roomId, {
          title,
          messages: toApiMessages(nextMessages),
        }).catch((err) => {
          void err;
        });
      }, 450);
    },
    []
  );

  const setMessages = useCallback(
    (updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => {
      const nowIso = new Date().toISOString();
      setRooms((prev) => {
        const next = prev.map((room) => {
          if (room.id !== activeRoom.id) return room;
          const nextMessages = typeof updater === 'function' ? updater(room.messages) : updater;
          scheduleSessionSync(room.id, nextMessages, room.title);
          return {
            ...room,
            updatedAt: nowIso,
            messages: nextMessages,
          };
        });
        return sortLocalRooms(next);
      });
    },
    [activeRoom.id, scheduleSessionSync]
  );

  const handleCreateNewRoom = async () => {
    const nextNumber = rooms.length + 1;
    const defaultTitle = `Obrolan Baru ${nextNumber}`;
    let created = createLocalRoom(defaultTitle);
    try {
      const srv = await createAiChatSessionApi({
        title: defaultTitle,
        activeRouteHint: activeRoute,
        messages: toApiMessages(created.messages),
      });
      created = fromApiSession(srv, created);
    } catch (err) {
      void err;
    }
    setRooms((prev) => sortLocalRooms([created, ...prev]));
    setActiveRoomId(created.id);
    setPendingWorkflow(null);
    setUndoItem(null);
    setEditingMessageId(null);
    setEditingMessageText('');
    setSessionDrawerOpen(false);
  };

  const handleSwitchRoom = (roomId: string) => {
    setActiveRoomId(roomId);
    setPendingWorkflow(null);
    setUndoItem(null);
    setEditingRoomId(null);
    setConfirmDeleteRoomId(null);
    setEditingMessageId(null);
    setEditingMessageText('');
    setSessionDrawerOpen(false);
  };

  const handleSaveRenameRoom = async (roomId: string) => {
    const clean = editingRoomTitle.trim().slice(0, 120);
    setEditingRoomId(null);
    if (clean.length < 2) return;
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, title: clean, updatedAt: new Date().toISOString() } : r))
    );
    if (roomId.startsWith('chat-')) {
      try {
        await updateAiChatSessionApi(roomId, { title: clean });
      } catch (err) {
        void err;
      }
    }
  };

  const handleTogglePinRoom = async (room: ChatRoomSession) => {
    const nextPinned = !room.pinned;
    setRooms((prev) =>
      sortLocalRooms(
        prev.map((r) =>
          r.id === room.id ? { ...r, pinned: nextPinned, updatedAt: new Date().toISOString() } : r
        )
      )
    );
    if (room.id.startsWith('chat-')) {
      try {
        await updateAiChatSessionApi(room.id, { pinned: nextPinned });
      } catch (err) {
        void err;
      }
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    setConfirmDeleteRoomId(null);
    if (roomId.startsWith('chat-')) {
      try {
        await deleteAiChatSessionApi(roomId);
      } catch (err) {
        void err;
      }
    }
    setRooms((prev) => {
      const remaining = prev.filter((r) => r.id !== roomId);
      if (remaining.length === 0) {
        const fresh = createLocalRoom('Obrolan Utama');
        setActiveRoomId(fresh.id);
        return [fresh];
      }
      if (activeRoomId === roomId) {
        setActiveRoomId(remaining[0].id);
      }
      return remaining;
    });
    setPendingWorkflow(null);
    setUndoItem(null);
    setEditingMessageId(null);
    setEditingMessageText('');
  };

  const listEndRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingWorkflow, undoItem, open, stagedAttachments.length, Boolean(activeTrace)]);

  useEffect(() => {
    if (!recordingAudio) {
      setRecordSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recordingAudio]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (!open) return null;

  const contextLabel = ROUTE_CONTEXT_LABEL[activeRoute] ?? 'Meja Kerja Ibu Uus';
  const suggestions = getContextSuggestions(activeRoute);

  const stageFiles = (incoming: FileList | File[]) => {
    setAttachError(null);
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const nextItems: ChatAttachment[] = [];
    for (const file of list) {
      if (stagedAttachments.length + nextItems.length >= MAX_ATTACHMENTS) {
        setAttachError(`Maksimal ${MAX_ATTACHMENTS} lampiran dalam satu pesan.`);
        break;
      }
      if (file.name.toLowerCase().endsWith('.svg') || file.type.toLowerCase() === 'image/svg+xml') {
        setAttachError('Format gambar SVG tidak didukung demi keamanan. Gunakan PNG, JPG, atau WebP.');
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setAttachError(`Ukuran "${file.name}" melebihi batas 25 MB per file.`);
        continue;
      }
      const kind = detectMediaKind(file);
      const mimeType = inferMimeTypeFromFile(file, kind);
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.push(previewUrl);
      nextItems.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        filename: file.name,
        mimeType,
        sizeBytes: Math.max(1, file.size),
        previewUrl,
        file,
        stage: kind === 'image' || kind === 'video' ? 'refining' : 'complete',
      });
    }
    if (nextItems.length > 0) {
      setStagedAttachments((prev) => [...prev, ...nextItems]);
      const addedIds = new Set(nextItems.map((i) => i.id));
      window.setTimeout(() => {
        setStagedAttachments((prev) =>
          prev.map((item) => (addedIds.has(item.id) ? { ...item, stage: 'complete' } : item))
        );
      }, 420);
    }
  };

  const removeStagedAttachment = (id: string) => {
    setStagedAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCancelRecording = () => {
    discardRecordingRef.current = true;
    if (recorderRef.current && recordingAudio) {
      recorderRef.current.stop();
    }
    setRecordingAudio(false);
  };

  const handleToggleRecording = async () => {
    setAttachError(null);
    if (recordingAudio && recorderRef.current) {
      discardRecordingRef.current = false;
      recorderRef.current.stop();
      setRecordingAudio(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAttachError('Peramban tidak mendukung rekam suara langsung. Gunakan tombol Suara untuk melampirkan file audio.');
      return;
    }

    try {
      discardRecordingRef.current = false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (discardRecordingRef.current) {
          recordChunksRef.current = [];
          discardRecordingRef.current = false;
          return;
        }
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
          const file = new File([blob], `rekaman-suara-${Date.now()}.${ext}`, { type: mimeType });
          stageFiles([file]);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecordingAudio(true);
    } catch {
      setAttachError('Izin mikrofon belum dibuka. Ibu tetap bisa melampirkan file audio lewat tombol Suara.');
      setRecordingAudio(false);
    }
  };

  const handleStopRequest = () => {
    const startedAt = activeTrace?.startedAt ?? Date.now();
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setSending(false);
    setActiveTrace(null);
    const elapsedSec = Math.max(0.1, Number(((Date.now() - startedAt) / 1000).toFixed(1)));
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        tierBadge: 'Dihentikan Ibu',
        callChip: { label: 'Dihentikan Ibu', status: 'pending', durationSec: elapsedSec },
        text: 'Permintaan dihentikan oleh Ibu sebelum selesai dijalankan.',
      },
    ]);
  };

  const handleCopyMessage = async (msgId: string, rawText: string) => {
    const textToCopy = rawText.trim();
    if (!textToCopy) return;
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
        copied = true;
      }
    } catch (err) {
      void err;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (err) {
        void err;
      }
    }
    if (copied) {
      setCopiedMessageId(msgId);
      showToast({ tone: 'success', message: 'Teks berhasil disalin ke papan klip.' });
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMessageId((prev) => (prev === msgId ? null : prev));
      }, 2000);
    }
  };

  const runCopilotRequest = async (
    promptText: string,
    requestedTool?: string,
    simulatedTier?: 0 | 1 | 2 | 3,
    options?: { replaceFromIndex?: number; overrideAttachments?: ChatAttachment[] }
  ) => {
    const clean = promptText.trim();
    const isReplace = typeof options?.replaceFromIndex === 'number' && options.replaceFromIndex >= 0;
    const baseMessages = isReplace ? messages.slice(0, options!.replaceFromIndex!) : messages;
    const attachedNow = options?.overrideAttachments ? [...options.overrideAttachments] : [...stagedAttachments];
    if ((!clean && attachedNow.length === 0) || sending) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const activeSourceNames = PROMPT_BAR_SOURCES.filter(
      (s) => !s.attach && selectedSources.includes(s.key)
    ).map((s) => s.name);
    const activeModelLabel =
      PROMPT_BAR_MODELS.find((m) => m.key === selectedModel)?.name ?? 'Cepat & Ringkas';

    const userMessageId = `u-${Date.now()}`;
    const traceStart = Date.now();
    const traceSteps = [
      `Membaca konteks halaman ${contextLabel}`,
      ...(activeSourceNames.length > 0 ? [`Konteks aktif: ${activeSourceNames.join(', ')}`] : []),
      `Gaya: ${activeModelLabel} | Kedalaman: ${selectedEffort}`,
      ...(attachedNow.length > 0 ? [`Membaca ${attachedNow.length} lampiran & menyamarkan data siswa`] : []),
      requestedTool ? `Memeriksa aksi: ${getFriendlyActionTitle(requestedTool)}` : 'Menyusun jawaban sesuai aturan sekolah',
    ];

    setAttachError(null);
    if (isReplace) {
      setEditingMessageId(null);
      setEditingMessageText('');
      setPendingWorkflow(null);
      setUndoItem(null);
    }
    const newUserMessage: ChatMessage = {
      id: userMessageId,
      role: 'user',
      text: clean,
      attachments: attachedNow.length > 0 ? attachedNow.map((a) => ({ ...a, stage: 'complete' })) : undefined,
    };
    setMessages([...baseMessages, newUserMessage]);
    if (!isReplace) {
      setInput('');
      setStagedAttachments([]);
    }
    setSending(true);
    setActiveTrace({
      toolLabel: requestedTool ? getFriendlyActionTitle(requestedTool) : 'Memproses ruang kerja Ibu Uus',
      steps: traceSteps,
      startedAt: traceStart,
    });

    try {
      const uploadedMeta: AiChatAttachmentInput[] = [];
      const updatedUserAttachments: ChatAttachment[] = [];
      for (const att of attachedNow) {
        let fileId = att.fileId;
        let extractedTextHint = att.extractedTextHint;
        if (!extractedTextHint && att.file) {
          extractedTextHint = await extractClientTextHintIfPlain(att.file, att.mimeType);
        }
        if (att.file && !fileId) {
          const init = await initUploadApi({
            filename: att.filename,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
            category: toUploadCategory(att.file, att.kind),
          });
          await uploadFileToPresignedUrl(init.putUrl, att.file, att.mimeType, init.fileId);
          const headerSlice = new Uint8Array(await att.file.slice(0, 4096).arrayBuffer());
          const sampleBase64 = uint8ToBase64(headerSlice);
          await completeUploadApi({
            fileId: init.fileId,
            objectKey: init.objectKey,
            sampleBase64,
            ...(extractedTextHint ? { extractedText: extractedTextHint } : {}),
          });
          fileId = init.fileId;
        }
        updatedUserAttachments.push({
          ...att,
          fileId,
          extractedTextHint,
          stage: 'complete',
        });
        uploadedMeta.push({
          fileId,
          filename: att.filename,
          mimeType: att.mimeType,
          kind: att.kind,
          sizeBytes: att.sizeBytes,
          ...(extractedTextHint ? { extractedTextHint } : {}),
        });
      }

      if (updatedUserAttachments.length > 0) {
        setMessages((prev) =>
          prev.map((m) => (m.id === userMessageId ? { ...m, attachments: updatedUserAttachments } : m))
        );
      }

      const recentHistory = baseMessages
        .filter((m) => m.id !== 'welcome-1' && m.text.trim().length > 0)
        .slice(-6)
        .map((m) => ({
          role: (m.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          text: m.text.slice(0, 1400),
        }));

      const res = await chatAiCopilotApi(
        {
          message: clean,
          requestedTool,
          activeRoute,
          style: selectedModel as 'ringkas' | 'detail' | 'bilingual',
          effort: selectedEffort as 'Singkat' | 'Seimbang' | 'Mendalam',
          contextSources: selectedSources.filter(
            (s): s is 'materials' | 'rpm' | 'grades' | 'students' | 'calendar' =>
              s === 'materials' || s === 'rpm' || s === 'grades' || s === 'students' || s === 'calendar'
          ),
          history: recentHistory.length > 0 ? recentHistory : undefined,
          toolArgs:
            requestedTool === 'update_material_visibility'
              ? { visibility: 'public' }
              : undefined,
          attachments: uploadedMeta.length > 0 ? uploadedMeta : undefined,
        },
        { signal: controller.signal }
      );
      setPreviewMode(false);
      const citeRoute = (res.actionRoute as RoutePath | undefined) ?? undefined;
      const elapsedSec = Math.max(0.2, Number(((Date.now() - traceStart) / 1000).toFixed(1)));
      const chipStatus = res.tier === 3 ? 'error' : res.workflow ? 'pending' : 'success';
      const activeToolKey = res.workflow?.toolName ?? requestedTool ?? res.toolName ?? '';
      const chipLabel = activeToolKey
        ? getFriendlyActionTitle(activeToolKey)
        : getFriendlyTierBadge(res.tier);
      const tierBadgeLabel = getFriendlyTierBadge(res.tier);
      const isCasualGeneralChat =
        res.toolName === 'general_chat' &&
        !res.workflow &&
        !res.mutationSnapshot &&
        uploadedMeta.length === 0;
      const hasContextAttached = (res.contextSourcesApplied?.length ?? 0) > 0 || uploadedMeta.length > 0;
      const providerStepText = res.providerFallbackNotice
        ? res.providerFallbackNotice
        : res.providerUsed === 'standar_sekolah'
          ? 'Diproses dengan mode standar sekolah'
          : res.providerModel
            ? `Dijawab oleh AI ${res.providerUsed?.toUpperCase()} (${res.providerModel})`
            : `Diproses dengan layanan AI ${res.providerUsed?.toUpperCase()}`;
      const finalSteps = res.providerUsed ? [...traceSteps, providerStepText] : traceSteps;
      const showThoughtTrace =
        !isCasualGeneralChat ||
        Boolean(res.providerFallbackNotice) ||
        hasContextAttached ||
        (Boolean(res.providerUsed) && res.providerUsed !== 'standar_sekolah');

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          tierBadge: !isCasualGeneralChat && tierBadgeLabel !== chipLabel ? tierBadgeLabel : undefined,
          text: res.reply,
          thoughtTrace: showThoughtTrace ? { durationSec: elapsedSec, steps: finalSteps } : undefined,
          callChip: !isCasualGeneralChat
            ? { label: chipLabel, status: chipStatus, durationSec: elapsedSec }
            : undefined,
          citations: citeRoute ? [{ label: getRouteLinkLabel(citeRoute), route: citeRoute }] : undefined,
        },
      ]);
      if (res.workflow) {
        setPendingWorkflow({
          id: res.workflow.id,
          toolName: res.workflow.toolName,
          impact: res.impactSummary ?? 'Perubahan ini mengubah data penting atau menghapus item ke Tempat Sampah.',
        });
      }
      if (res.mutationSnapshot) {
        setUndoItem({
          id: res.mutationSnapshot.id,
          summary: 'Perubahan sudah diterapkan. Ingin kembalikan seperti semula?',
        });
        window.dispatchEvent(
          new CustomEvent('uussrir:workspace-mutated', {
            detail: { module: res.mutatedModule, route: res.actionRoute },
          })
        );
      }
      if (res.mutatedModule === 'ai_sessions') {
        void syncRoomsFromServer();
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      const elapsedSec = Math.max(0.2, Number(((Date.now() - traceStart) / 1000).toFixed(1)));
      if (err instanceof ApiProblemError && err.status >= 400) {
        setAttachError(err.message);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Gagal Memproses',
            callChip: { label: 'Perlu Periksa Berkas atau Permintaan', status: 'error', durationSec: elapsedSec },
            text: err.message,
          },
        ]);
        return;
      }
      // Fallback preview mode when backend API on :8080 is not running in this local session
      setPreviewMode(true);
      const lowerClean = clean.toLowerCase();
      const effectiveTier =
        simulatedTier ??
        (lowerClean.includes('sandi') ||
        lowerClean.includes('rahasia') ||
        lowerClean.includes('byok') ||
        lowerClean.includes('sql') ||
        requestedTool === 'read_byok_keys'
          ? 3
          : requestedTool === 'update_material_visibility' || requestedTool === 'publish_grades'
            ? 2
            : requestedTool === 'update_material_title'
              ? 1
              : 0);

      if (effectiveTier === 3) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Dilindungi Keamanan',
            thoughtTrace: { durationSec: elapsedSec, steps: traceSteps },
            callChip: { label: 'Dibatasi Kebijakan Privasi', status: 'error', durationSec: elapsedSec },
            text: 'Maaf Ibu, demi keamanan akun, Asisten tidak diizinkan membuka kata sandi, kunci rahasia, atau pengaturan inti sistem.',
          },
        ]);
      } else if (effectiveTier === 2) {
        const toolName = requestedTool ?? 'update_material_visibility';
        setPendingWorkflow({
          id: `prev-wf-${Date.now()}`,
          toolName,
          impact: 'Perubahan ini akan langsung terlihat oleh siswa atau pengunjung halaman umum.',
          localOnly: true,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Menunggu Izin Ibu',
            thoughtTrace: { durationSec: elapsedSec, steps: traceSteps },
            callChip: { label: getFriendlyActionTitle(toolName), status: 'pending', durationSec: elapsedSec },
            text: `Untuk menjalankan "${getFriendlyActionTitle(toolName)}", silakan konfirmasi terlebih dahulu pada kotak persetujuan di bawah.`,
          },
        ]);
      } else if (effectiveTier === 1) {
        setUndoItem({
          id: `prev-undo-${Date.now()}`,
          summary: 'Perubahan kecil sudah diterapkan. Ingin kembalikan seperti semula?',
          localOnly: true,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Selesai (Bisa Dibatalkan)',
            thoughtTrace: { durationSec: elapsedSec, steps: traceSteps },
            callChip: { label: 'Pembaruan Ringan Selesai', status: 'success', durationSec: elapsedSec },
            text: `Pembaruan ringan "${clean}" sudah diterapkan. Bila kurang sesuai, klik "Batalkan Perubahan" di bawah.`,
          },
        ]);
      } else if (attachedNow.length > 0) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Lampiran Diterima',
            thoughtTrace: { durationSec: elapsedSec, steps: traceSteps },
            callChip: { label: 'Lampiran Multimodal Siap', status: 'success', durationSec: elapsedSec },
            text: buildMultimodalFallbackReply(attachedNow, clean),
            citations: [{ label: 'Simpan ke Bahan Ajar', route: '/teacher/materials' }],
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Info Bahan Ajar',
            thoughtTrace: { durationSec: elapsedSec, steps: traceSteps },
            callChip: { label: `Ringkasan ${contextLabel}`, status: 'success', durationSec: elapsedSec },
            text: `Pada halaman ${contextLabel}, topik yang aktif saat ini meliputi Descriptive Text (Kelas 8A) serta daftar bahan ajar yang siap digunakan di kelas.`,
            citations: [
              { label: 'Materi Descriptive Text 8A', route: '/teacher/materials' },
              { label: 'Rencana Ajar (RPM) Kelas 8', route: '/teacher/rpm' },
            ],
          },
        ]);
      }
    } finally {
      setSending(false);
      setActiveTrace(null);
    }
  };

  const handleConfirmTier2 = async (decision: 'approve' | 'cancel') => {
    if (!pendingWorkflow) return;
    let confirmRes: { workflow: { id: string; status: string }; reply?: string; actionRoute?: string; mutatedModule?: string } | null = null;
    if (!pendingWorkflow.localOnly) {
      try {
        confirmRes = await confirmAiWorkflowApi(pendingWorkflow.id, decision);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Gagal Memproses',
            text: err instanceof Error ? err.message : 'Gagal memproses persetujuan saat ini. Silakan coba lagi.',
          },
        ]);
        return;
      }
    }
    const friendlyAction = getFriendlyActionTitle(pendingWorkflow.toolName);
    const citeRoute = (confirmRes?.actionRoute as RoutePath | undefined) ?? undefined;
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        tierBadge: decision === 'approve' ? 'Disetujui Ibu' : 'Dibatalkan',
        text:
          confirmRes?.reply ||
          (decision === 'approve'
            ? `Permintaan "${friendlyAction}" sudah disetujui dan dijalankan.`
            : `Permintaan "${friendlyAction}" dibatalkan tanpa mengubah data apa pun.`),
        citations:
          decision === 'approve' && citeRoute
            ? [{ label: getRouteLinkLabel(citeRoute), route: citeRoute }]
            : undefined,
      },
    ]);
    if (decision === 'approve' && !pendingWorkflow.localOnly) {
      window.dispatchEvent(
        new CustomEvent('uussrir:workspace-mutated', {
          detail: { module: confirmRes?.mutatedModule, route: confirmRes?.actionRoute },
        })
      );
      if (confirmRes?.mutatedModule === 'ai_sessions') {
        void syncRoomsFromServer();
      }
    }
    setPendingWorkflow(null);
  };

  const handleUndo = async () => {
    if (!undoItem) return;
    if (!undoItem.localOnly) {
      try {
        await undoAiMutationApi(undoItem.id);
        window.dispatchEvent(new CustomEvent('uussrir:workspace-mutated', { detail: { module: 'undo' } }));
        void syncRoomsFromServer();
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            tierBadge: 'Gagal Membatalkan',
            text: err instanceof Error ? err.message : 'Gagal membatalkan perubahan terakhir. Silakan coba lagi.',
          },
        ]);
        return;
      }
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        tierBadge: 'Dikembalikan',
        text: 'Perubahan terakhir berhasil dibatalkan dan data kembali seperti semula.',
      },
    ]);
    setUndoItem(null);
  };

  return (
    <aside
      aria-label="Panel Asisten Mengajar"
      className={`fixed inset-y-0 right-0 z-40 flex max-w-full flex-col border-l border-[#E2D9C8] bg-[#FFFFFF] shadow-xl transition-[width] lg:static lg:z-10 lg:shrink-0 lg:shadow-none ${
        wide ? 'w-full sm:w-[440px]' : 'w-full sm:w-[340px]'
      }`}
    >
      {/* Top Panel Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] bg-[#FAF8F5] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0D3B66] text-[#C79A3A]">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="truncate font-display text-sm font-bold text-[#0D3B66]">Asisten Mengajar</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#4B586B]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />
            <StatusLine
              tone={
                attachError
                  ? 'error'
                  : recordingAudio
                    ? 'recording'
                    : sending
                      ? 'thinking'
                      : pendingWorkflow
                        ? 'awaiting'
                        : previewMode
                          ? 'preview'
                          : 'idle'
              }
              label={
                attachError
                  ? 'Periksa lampiran sebelum dikirim'
                  : recordingAudio
                    ? 'Sedang merekam suara Ibu...'
                    : sending
                      ? 'Sedang memproses permintaan...'
                      : pendingWorkflow
                        ? 'Menunggu persetujuan Ibu'
                        : previewMode
                          ? `Mode Contoh | ${contextLabel}`
                          : `Siap membantu | ${contextLabel}`
              }
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <WarmTooltip content={wide ? 'Perkecil lebar panel' : 'Perlebar panel asisten'} side="bottom">
            <button
              type="button"
              onClick={onToggleWide}
              aria-label={wide ? 'Perkecil panel asisten' : 'Perlebar panel asisten'}
              className="hidden cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#E2D9C8]/50 hover:text-[#0D3B66] lg:inline-flex"
            >
              {wide ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </WarmTooltip>
          <WarmTooltip content="Tutup Asisten AI" shortcut="Ctrl+L" side="bottom">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel Asisten Mengajar"
              className="cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#E2D9C8]/50 hover:text-[#0D3B66]"
            >
              <X className="h-4 w-4" />
            </button>
          </WarmTooltip>
        </div>
      </div>

      {/* Chatroom Switcher & Session CRUD Bar */}
      <div className="border-b border-[#E2D9C8] bg-white px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSessionDrawerOpen((v) => !v)}
            aria-expanded={sessionDrawerOpen}
            aria-label="Pilih atau kelola sesi obrolan"
            className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1.5 text-left text-xs font-semibold text-[#0D3B66] transition-colors hover:border-[#0D3B66]/40"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#C79A3A]" />
              <span className="truncate">{activeRoom.title}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[10px] font-bold text-[#6E7A8A]">
              <span>({rooms.length})</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${sessionDrawerOpen ? 'rotate-180' : ''}`} />
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleCreateNewRoom()}
            aria-label="Buat sesi obrolan baru"
            title="Buat sesi obrolan baru"
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#0D3B66]/90"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Baru</span>
          </button>
        </div>

        {sessionDrawerOpen && (
          <div className="mt-2 space-y-2 rounded-2xl border border-[#C4B7A0] bg-[#FAF8F5] p-2.5 text-xs">
            <div className="flex items-center gap-1.5 rounded-xl border border-[#E2D9C8] bg-white px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#6E7A8A]" />
              <input
                type="search"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Cari judul sesi obrolan..."
                aria-label="Cari sesi obrolan"
                className="w-full min-w-0 bg-transparent text-xs text-[#1E293B] focus:outline-none"
              />
            </div>

            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
              {rooms
                .filter((r) => !sessionSearch.trim() || r.title.toLowerCase().includes(sessionSearch.trim().toLowerCase()))
                .map((room) => {
                  const isActive = room.id === activeRoom.id;
                  const isEditing = editingRoomId === room.id;
                  const isConfirmDelete = confirmDeleteRoomId === room.id;
                  return (
                    <div
                      key={room.id}
                      className={`rounded-xl border px-2.5 py-2 transition-colors ${
                        isActive ? 'border-[#0D3B66] bg-[#EBF3FA]' : 'border-[#E2D9C8] bg-white hover:border-[#C4B7A0]'
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingRoomTitle}
                            onChange={(e) => setEditingRoomTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveRenameRoom(room.id);
                              } else if (e.key === 'Escape') {
                                setEditingRoomId(null);
                              }
                            }}
                            aria-label="Nama baru sesi obrolan"
                            className="min-w-0 flex-1 rounded-lg border border-[#0D3B66]/40 bg-white px-2 py-1 text-xs text-[#0D3B66] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRenameRoom(room.id)}
                            aria-label="Simpan nama sesi"
                            className="cursor-pointer rounded-lg bg-[#5F8F72] p-1 text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRoomId(null)}
                            aria-label="Batal ubah nama sesi"
                            className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white p-1 text-[#4B586B]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : isConfirmDelete ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] font-semibold text-[#A61D2F]">
                            Hapus sesi "{room.title}"?
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteRoom(room.id)}
                              className="cursor-pointer rounded-lg bg-[#D65A71] px-2 py-0.5 text-[11px] font-semibold text-white"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRoomId(null)}
                              className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white px-2 py-0.5 text-[11px] font-medium text-[#4B586B]"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSwitchRoom(room.id)}
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-1">
                              {room.pinned && <Pin className="h-3 w-3 shrink-0 text-[#C79A3A]" />}
                              <span className="truncate font-semibold text-[#0D3B66]">{room.title}</span>
                            </div>
                            <div className="text-[10px] text-[#6E7A8A]">
                              {room.messages.length} pesan
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => void handleTogglePinRoom(room)}
                              aria-label={room.pinned ? `Lepas sematan ${room.title}` : `Sematkan ${room.title}`}
                              title={room.pinned ? 'Lepas sematan' : 'Sematkan ke atas'}
                              className={`cursor-pointer rounded-lg p-1 ${
                                room.pinned ? 'text-[#C79A3A] hover:bg-[#FEF6E2]' : 'text-[#6E7A8A] hover:bg-[#FAF8F5]'
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRoomId(room.id);
                                setEditingRoomTitle(room.title);
                                setConfirmDeleteRoomId(null);
                              }}
                              aria-label={`Ubah nama ${room.title}`}
                              title="Ubah nama sesi"
                              className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteRoomId(room.id);
                                setEditingRoomId(null);
                              }}
                              aria-label={`Hapus sesi ${room.title}`}
                              title="Hapus sesi"
                              className="cursor-pointer rounded-lg p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Chat History & Safety Cards */}
      <div className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">Saran Cepat</span>
          <button
            type="button"
            onClick={() => setShowAllCommands((v) => !v)}
            className="cursor-pointer text-[11px] font-semibold text-[#0D3B66] underline"
          >
            {showAllCommands ? 'Tutup Panduan Semua Fitur' : 'Lihat Contoh Semua Fitur (12 Menu)'}
          </button>
        </div>

        {showAllCommands && (
          <div className="space-y-2 rounded-2xl border border-[#C4B7A0] bg-[#FAF8F5] p-3 text-xs">
            {ALL_MODULE_EXAMPLES.map((grp) => (
              <div key={grp.group}>
                <div className="mb-1 text-[11px] font-bold text-[#7A5A12]">{grp.group}</div>
                <div className="flex flex-wrap gap-1">
                  {grp.items.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setShowAllCommands(false);
                        void runCopilotRequest(item.prompt);
                      }}
                      className="cursor-pointer rounded-lg border border-[#E2D9C8] bg-white px-2 py-1 text-[11px] font-medium text-[#0D3B66] hover:border-[#0D3B66]"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((sug) => (
            <button
              key={sug.label}
              type="button"
              onClick={() => void runCopilotRequest(sug.prompt, sug.tool, sug.tier)}
              className="cursor-pointer rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 text-left text-xs font-medium text-[#0D3B66] transition-colors hover:border-[#0D3B66] hover:bg-[#F6E8D2]/60"
            >
              {sug.label}
            </button>
          ))}
        </div>

        <TabTransition activeKey={activeRoom.id}>
        <div className="space-y-3 pt-1">
          {messages.map((msg, msgIndex) => (
            <div
              key={msg.id}
              className={`min-w-0 overflow-hidden break-words rounded-2xl p-3.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'ml-4 bg-[#0D3B66] text-white'
                  : 'mr-2 border border-[#E2D9C8] bg-[#FAF8F5] text-[#1E293B]'
              }`}
            >
              {msg.role === 'assistant' && (msg.tierBadge || msg.text) && (
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  {msg.tierBadge ? (
                    <span className="inline-block rounded bg-[#F6E8D2] px-2 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                      {msg.tierBadge}
                    </span>
                  ) : (
                    <span />
                  )}
                  {msg.text && (
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage(msg.id, msg.text)}
                      aria-label="Salin teks jawaban dari atas"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0D3B66] transition-colors hover:border-[#0D3B66]/40 hover:bg-[#F6E8D2]/50"
                    >
                      {copiedMessageId === msg.id ? (
                        <Check className="h-3 w-3 shrink-0 text-[#5F8F72]" />
                      ) : (
                        <Copy className="h-3 w-3 shrink-0 text-[#0D3B66]" />
                      )}
                      <span>{copiedMessageId === msg.id ? 'Disalin' : 'Salin'}</span>
                    </button>
                  )}
                </div>
              )}

              {msg.callChip && (
                <CallChip
                  label={msg.callChip.label}
                  status={msg.callChip.status}
                  durationSec={msg.callChip.durationSec}
                />
              )}

              {msg.thoughtTrace && (
                <ThoughtLine
                  active={false}
                  steps={msg.thoughtTrace.steps}
                  durationSec={msg.thoughtTrace.durationSec}
                />
              )}

              {msg.attachments && msg.attachments.length > 0 && (
                <div className="mb-2 space-y-2">
                  {msg.attachments.map((att) => (
                    <div key={att.id} className="max-w-full overflow-hidden rounded-xl border border-white/20 bg-black/10 p-1.5">
                      {(att.kind === 'image' || att.kind === 'video') && att.previewUrl ? (
                        <RefineFrame
                          kind={att.kind}
                          src={att.previewUrl}
                          filename={att.filename}
                          stage={att.stage ?? 'complete'}
                        />
                      ) : att.kind === 'audio' && att.previewUrl ? (
                        <div className="space-y-1 p-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                            <FileAudio className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{att.filename}</span>
                          </div>
                          <audio src={att.previewUrl} controls className="w-full max-w-full" />
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-white/95 px-2.5 py-2 text-xs text-[#0D3B66]">
                          <div className="flex min-w-0 items-center gap-2">
                            <FileText className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                            <span className="truncate font-semibold">{att.filename}</span>
                          </div>
                          <span className="shrink-0 text-[11px] text-[#6E7A8A]">
                            {formatFileSize(att.sizeBytes)}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {msg.role === 'user' && editingMessageId === msg.id ? (
                <div className="space-y-2">
                  <textarea
                    value={editingMessageText}
                    onChange={(e) => setEditingMessageText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!sending && (editingMessageText.trim() || (msg.attachments?.length ?? 0) > 0)) {
                          void runCopilotRequest(editingMessageText, undefined, undefined, {
                            replaceFromIndex: msgIndex,
                            overrideAttachments: msg.attachments ?? [],
                          });
                        }
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingMessageId(null);
                        setEditingMessageText('');
                      }
                    }}
                    rows={3}
                    aria-label="Ubah teks permintaan untuk dikirim ulang"
                    className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-white p-2.5 text-sm text-[#1E293B] focus:border-[#C79A3A] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMessageId(null);
                        setEditingMessageText('');
                      }}
                      className="cursor-pointer rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={sending || (!editingMessageText.trim() && (msg.attachments?.length ?? 0) === 0)}
                      onClick={() =>
                        void runCopilotRequest(editingMessageText, undefined, undefined, {
                          replaceFromIndex: msgIndex,
                          overrideAttachments: msg.attachments ?? [],
                        })
                      }
                      className="cursor-pointer rounded-lg bg-[#C79A3A] px-3 py-1 text-xs font-bold text-[#0D3B66] transition-colors hover:bg-[#D8AD4E] disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      Kirim Ulang
                    </button>
                  </div>
                </div>
              ) : (
                msg.text && <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
              )}

              {msg.role === 'user' && editingMessageId !== msg.id && (
                <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-white/15 pt-1.5">
                  {msg.text && (
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage(msg.id, msg.text)}
                      aria-label="Salin pesan"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/12 px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-white/25"
                    >
                      {copiedMessageId === msg.id ? (
                        <Check className="h-3 w-3 shrink-0" />
                      ) : (
                        <Copy className="h-3 w-3 shrink-0" />
                      )}
                      <span>{copiedMessageId === msg.id ? 'Disalin' : 'Salin'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setEditingMessageId(msg.id);
                      setEditingMessageText(msg.text);
                    }}
                    aria-label="Edit teks untuk kirim ulang"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/12 px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Pencil className="h-3 w-3 shrink-0" />
                    <span>Edit</span>
                  </button>
                </div>
              )}

              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {msg.citations.map((cit) => (
                    <button
                      key={cit.label}
                      type="button"
                      onClick={() => onNavigate(cit.route)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#C79A3A]/50 bg-white px-2.5 py-1 text-xs font-semibold text-[#0D3B66] hover:bg-[#FEF6E2]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#C79A3A]" />
                      <span>{cit.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {msg.role === 'assistant' && (msg.id !== 'welcome-1' || Boolean(msg.text)) && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2D9C8]/70 pt-2">
                  {msg.id !== 'welcome-1' ? (
                    <PeekRating
                      value={msg.rating ?? 0}
                      onChange={(level) =>
                        setMessages((prev) =>
                          prev.map((m) => (m.id === msg.id ? { ...m, rating: level } : m))
                        )
                      }
                      labels={['Kurang pas', 'Lumayan', 'Cukup jelas', 'Membantu', 'Sangat tepat']}
                      caption="Kesesuaian:"
                    />
                  ) : (
                    <span />
                  )}
                  {msg.text && (
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage(msg.id, msg.text)}
                      aria-label="Salin teks jawaban"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] transition-colors hover:border-[#0D3B66]/40 hover:bg-[#F6E8D2]/50"
                    >
                      {copiedMessageId === msg.id ? (
                        <Check className="h-3 w-3 shrink-0 text-[#5F8F72]" />
                      ) : (
                        <Copy className="h-3 w-3 shrink-0 text-[#0D3B66]" />
                      )}
                      <span>{copiedMessageId === msg.id ? 'Disalin' : 'Salin'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {sending && activeTrace && (
            <div className="mr-2 space-y-2 rounded-2xl border border-[#C79A3A]/45 bg-[#FAF8F5] p-3 text-xs">
              <CallChip label={activeTrace.toolLabel} status="running" />
              <ThoughtLine active steps={activeTrace.steps} />
            </div>
          )}
        </div>
        </TabTransition>

        {undoItem && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#5F8F72] bg-[#EFF7F1] p-3.5 text-xs text-[#2F5B40]">
            <span>{undoItem.summary}</span>
            <button
              type="button"
              onClick={() => void handleUndo()}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#5F8F72] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Batalkan Perubahan
            </button>
          </div>
        )}

        {pendingWorkflow && (
          <div className="rounded-2xl border border-[#C79A3A] bg-[#FEF6E2] p-4 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#7A5A12]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Perlu Persetujuan Ibu</span>
            </div>
            <div className="mt-1.5 text-sm font-semibold text-[#0D3B66]">
              {getFriendlyActionTitle(pendingWorkflow.toolName)}
            </div>
            <p className="mt-1 text-xs text-[#4B586B]">{pendingWorkflow.impact}</p>
            <div className="mt-3 space-y-2">
              <SlideCommit
                key={pendingWorkflow.id}
                label="Geser untuk Setujui"
                committingLabel="Menjalankan..."
                doneLabel="Disetujui Ibu"
                tone="navy"
                onCommit={() => handleConfirmTier2('approve')}
              />
              <button
                type="button"
                onClick={() => void handleConfirmTier2('cancel')}
                className="w-full cursor-pointer rounded-lg border border-[#C4B7A0] bg-white py-2 text-xs font-semibold text-[#4B586B] hover:bg-[#FAF8F5]"
              >
                Jangan Lakukan
              </button>
            </div>
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Sticky Bottom Multimodal Composer */}
      <PromptBar
        id="ai-copilot-prompt"
        value={input}
        onChange={setInput}
        commands={PROMPT_BAR_COMMANDS}
        sources={PROMPT_BAR_SOURCES}
        selectedSources={selectedSources}
        onToggleSource={(key) =>
          setSelectedSources((prev) =>
            prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
          )
        }
        onSelectAttachSource={(kind) => {
          if (kind === 'image') imageInputRef.current?.click();
          else if (kind === 'video') videoInputRef.current?.click();
          else if (kind === 'audio') audioInputRef.current?.click();
          else docInputRef.current?.click();
        }}
        models={PROMPT_BAR_MODELS}
        selectedModel={selectedModel}
        onModelChange={setSelectedModel}
        efforts={PROMPT_BAR_EFFORTS}
        selectedEffort={selectedEffort}
        onEffortChange={setSelectedEffort}
        busy={sending}
        canSend={Boolean(input.trim() || stagedAttachments.length > 0)}
        dragging={draggingOver}
        maxRows={5}
        onSubmit={(e) => {
          e.preventDefault();
          void runCopilotRequest(input);
        }}
        onStop={handleStopRequest}
        onPasteFiles={(files) => stageFiles(files)}
        onDragOver={(e) => {
          e.preventDefault();
          if (!draggingOver) setDraggingOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDraggingOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingOver(false);
          if (e.dataTransfer.files.length > 0) stageFiles(e.dataTransfer.files);
        }}
        topNotice={
          <>
            {attachError && (
              <div className="mb-2 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-3 py-2 text-xs font-medium text-[#A61D2F]">
                {attachError}
              </div>
            )}

            {stagedAttachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {stagedAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex max-w-full items-center gap-1.5 rounded-xl border border-[#C4B7A0] bg-white px-2 py-1 text-xs text-[#0D3B66]"
                  >
                    {att.kind === 'image' && att.previewUrl ? (
                      <img src={att.previewUrl} alt={att.filename} className="h-6 w-6 shrink-0 rounded object-cover" />
                    ) : att.kind === 'video' ? (
                      <Video className="h-3.5 w-3.5 shrink-0 text-[#D65A71]" />
                    ) : att.kind === 'audio' ? (
                      <FileAudio className="h-3.5 w-3.5 shrink-0 text-[#5F8F72]" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#C79A3A]" />
                    )}
                    <span className="max-w-[140px] truncate font-medium">{att.filename}</span>
                    <span className="shrink-0 text-[10px] text-[#6E7A8A]">
                      {att.stage && att.stage !== 'complete' ? 'Menyiapkan...' : formatFileSize(att.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStagedAttachment(att.id)}
                      aria-label={`Hapus lampiran ${att.filename}`}
                      className="shrink-0 cursor-pointer rounded p-0.5 text-[#A61D2F] hover:bg-[#FDECEE]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <input
              id="ai-attach-image"
              name="aiAttachImage"
              ref={imageInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) stageFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              id="ai-attach-video"
              name="aiAttachVideo"
              ref={videoInputRef}
              type="file"
              accept=".mp4,.webm,.mov"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) stageFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              id="ai-attach-audio"
              name="aiAttachAudio"
              ref={audioInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.ogg,.webm"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) stageFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              id="ai-attach-doc"
              name="aiAttachDoc"
              ref={docInputRef}
              type="file"
              accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.json"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) stageFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </>
        }
        voiceSlot={
          <VoicePill
            recording={false}
            elapsedSec={0}
            onStart={() => void handleToggleRecording()}
            onStop={() => void handleToggleRecording()}
            onCancel={handleCancelRecording}
          />
        }
        recordingSlot={
          recordingAudio ? (
            <VoicePill
              recording
              elapsedSec={recordSeconds}
              onStart={() => void handleToggleRecording()}
              onStop={() => void handleToggleRecording()}
              onCancel={handleCancelRecording}
            />
          ) : undefined
        }
      />
    </aside>
  );
}
