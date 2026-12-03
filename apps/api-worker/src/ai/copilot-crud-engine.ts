import { randomInt, randomUUID } from 'node:crypto';
import type { AdapterRegistry, ByokMediaPart } from '@uussrir/adapters';
import {
  COMPACT_RPM_SECTION_BLOCKS,
  computePurgeAt,
  distributeQuestionPoints,
  distributeWeightedQuestionPoints,
  extractCalendarEventsFromText,
  generateAnnualEnglishSchedule,
  MaterialVisibilitySchema,
  parseAnswerKeyText,
  parseCsvTable,
  pseudonymizeStudentText,
  sanitizeCopilotMarkdown,
  sanitizeRichDocumentHtml,
  SMPN4_SERANG_2026_2027_EVENTS,
  type AiChatSessionMessageInput,
  type AiChatSessionRecord,
  type AppEnv,
  type AssessmentQuestion,
  type CalendarEvent,
  type CalendarWeekday,
  type FolderScope,
  type FormField,
  type FormPurpose,
  type FormSchemaDef,
  type MaterialVisibility,
  type RpmContent,
} from '@uussrir/validators';
import {
  extractAssessmentBlueprintFromText,
  extractClassRostersFromTables,
  resolveRosterDropdownFromSections,
  type ParsedAssessmentBlueprint,
  type ParsedClassRosterSection,
} from './copilot-attachment-reader.js';
import {
  generateAssessmentQuestionsWithAi,
  generateCustomFormFieldsWithAi,
  generateMaterialContentWithAi,
  generateRpmContentWithAi,
  generateWordDocumentHtmlWithAi,
} from './copilot-content-generator.js';
import type { StoredAiMutationSnapshot, StoredAiWorkflow, WorkspaceStore } from '../store/types.js';
import {
  createWorkspaceBackupSnapshot,
  MAINTENANCE_STATUS_SETTING_KEY,
  runScheduledMaintenanceSweep,
  verifyBackupRestoreDrill,
  type MaintenanceRunSummary,
} from '../workers/maintenance.js';

export interface CopilotToolMeta {
  name: string;
  tier: 0 | 1 | 2 | 3;
  module: string;
  label: string;
  description: string;
}

export const TIER_3_FORBIDDEN_TOOLS = new Set<string>([
  'read_byok_keys',
  'raw_sql',
  'read_audit_logs',
  'modify_rbac',
  'read_secrets',
  'delete_workspace',
  'purge_trash_permanently',
]);

export const TIER_2_CONFIRM_TOOLS = new Set<string>([
  'update_material_visibility',
  'publish_grades',
  'publish_form',
  'publish_assessment',
  'create_live_session',
  'control_live_session',
  'publish_lkm_material',
  'publish_word_document_material',
  'restore_rpm_version',
  'grant_parental_consent',
  'promote_student',
  'approve_form_submission',
  'reject_form_submission',
  'restore_trash_item',
  'run_maintenance_sweep',
  'create_workspace_backup_snapshot',
  'purge_public_cache',
  'delete_material',
  'delete_folder',
  'delete_academic_year',
  'delete_class',
  'delete_student',
  'delete_announcement',
  'delete_form',
  'delete_curriculum',
  'delete_rpm',
  'delete_academic_calendar',
  'delete_calendar_event',
  'delete_assessment',
  'delete_grade',
  'delete_ai_session',
  'bulk_delete',
  'permanent_delete',
]);

export const TIER_1_REVERSIBLE_TOOLS = new Set<string>([
  'create_material',
  'update_material_title',
  'update_material',
  'create_folder',
  'update_folder',
  'create_academic_year',
  'update_academic_year',
  'create_class',
  'update_class',
  'create_student',
  'update_student',
  'create_announcement',
  'update_announcement',
  'create_form',
  'update_form',
  'create_curriculum',
  'update_curriculum',
  'create_rpm',
  'update_rpm',
  'update_rpm_word_document',
  'create_word_document',
  'move_document_folder',
  'duplicate_rpm',
  'create_academic_calendar',
  'add_calendar_event',
  'update_calendar_slot',
  'reschedule_calendar_slot',
  'create_assessment',
  'update_assessment',
  'create_manual_grade',
  'update_grade',
  'create_ai_session',
  'rename_ai_session',
]);

export const TIER_0_READ_TOOLS = new Set<string>([
  'general_chat',
  'workspace_overview',
  'get_system_runtime_status',
  'get_maintenance_backup_status',
  'get_workspace_launch_readiness',
  'verify_backup_restore',
  'test_email_delivery',
  'test_storage_connection',
  'list_materials',
  'list_folders',
  'list_academic_years',
  'list_classes',
  'list_students',
  'list_announcements',
  'list_forms',
  'list_form_submissions',
  'list_curriculum',
  'list_rpm_templates',
  'list_rpms',
  'list_rpm_versions',
  'list_word_documents',
  'list_academic_calendars',
  'list_assessments',
  'list_live_sessions',
  'list_grades',
  'list_grading_jobs',
  'list_trash',
  'list_ai_sessions',
]);

export const COPILOT_TOOL_CATALOG: CopilotToolMeta[] = [
  { name: 'general_chat', tier: 0, module: 'dashboard', label: 'Percakapan & Konsultasi Mengajar', description: 'Menjawab sapaan, diskusi Bahasa Inggris, dan pertanyaan umum guru secara alami.' },
  { name: 'workspace_overview', tier: 0, module: 'dashboard', label: 'Ringkasan Ruang Kerja', description: 'Melihat ringkasan jumlah data aktif lintas semua menu.' },
  { name: 'list_materials', tier: 0, module: 'materials', label: 'Cari Bahan Ajar', description: 'Mencari dan meringkas file atau catatan materi pelajaran.' },
  { name: 'create_material', tier: 1, module: 'materials', label: 'Buat Bahan Ajar', description: 'Menambah materi pelajaran baru (privat) ke Bahan Ajar.' },
  { name: 'update_material_title', tier: 1, module: 'materials', label: 'Ubah Judul Bahan Ajar', description: 'Memperbarui judul bahan ajar dengan tombol batal cepat.' },
  { name: 'update_material', tier: 1, module: 'materials', label: 'Edit Isi Bahan Ajar', description: 'Memperbarui judul atau isi bahan ajar.' },
  { name: 'update_material_visibility', tier: 2, module: 'materials', label: 'Ubah Visibilitas Bahan Ajar', description: 'Membagikan atau menutup akses materi ke halaman umum/kelas.' },
  { name: 'delete_material', tier: 2, module: 'materials', label: 'Hapus Bahan Ajar', description: 'Memindahkan bahan ajar ke Tempat Sampah (tersimpan 30 hari).' },
  { name: 'list_folders', tier: 0, module: 'folders', label: 'Lihat Daftar Folder', description: 'Melihat susunan folder Bahan Ajar, Formulir, Kuis, dan RPM.' },
  { name: 'create_folder', tier: 1, module: 'folders', label: 'Buat Folder Baru', description: 'Membuat folder untuk merapikan file atau dokumen.' },
  { name: 'update_folder', tier: 1, module: 'folders', label: 'Ubah Nama Folder', description: 'Mengganti nama folder aktif.' },
  { name: 'delete_folder', tier: 2, module: 'folders', label: 'Hapus Folder', description: 'Memindahkan folder ke Tempat Sampah.' },
  { name: 'list_academic_years', tier: 0, module: 'students', label: 'Lihat Tahun Ajaran', description: 'Melihat daftar tahun ajaran aktif.' },
  { name: 'create_academic_year', tier: 1, module: 'students', label: 'Tambah Tahun Ajaran', description: 'Menambah tahun ajaran dan semester baru.' },
  { name: 'update_academic_year', tier: 1, module: 'students', label: 'Ubah Tahun Ajaran', description: 'Mengubah keterangan atau status aktif tahun ajaran.' },
  { name: 'delete_academic_year', tier: 2, module: 'students', label: 'Hapus Tahun Ajaran', description: 'Menghapus tahun ajaran yang belum memiliki kelas.' },
  { name: 'list_classes', tier: 0, module: 'students', label: 'Lihat Daftar Kelas', description: 'Melihat daftar rombel atau kelas SMP.' },
  { name: 'create_class', tier: 1, module: 'students', label: 'Buat Kelas Baru', description: 'Menambah kelas baru (misal 8C) di tahun ajaran aktif.' },
  { name: 'update_class', tier: 1, module: 'students', label: 'Ubah Data Kelas', description: 'Mengganti nama atau tingkat kelas.' },
  { name: 'delete_class', tier: 2, module: 'students', label: 'Hapus Kelas', description: 'Memindahkan kelas ke Tempat Sampah.' },
  { name: 'list_students', tier: 0, module: 'students', label: 'Lihat Daftar Siswa', description: 'Mencari data siswa beserta nomor induk (NIS).' },
  { name: 'create_student', tier: 1, module: 'students', label: 'Tambah Data Siswa', description: 'Mendaftarkan profil siswa baru dan wali murid.' },
  { name: 'update_student', tier: 1, module: 'students', label: 'Ubah Data Siswa', description: 'Memperbarui nama, NIS, atau wali murid siswa.' },
  { name: 'grant_parental_consent', tier: 2, module: 'students', label: 'Catat Izin Orang Tua', description: 'Mencatat persetujuan orang tua/wali murid.' },
  { name: 'promote_student', tier: 2, module: 'students', label: 'Naikkan / Pindahkan Kelas Siswa', description: 'Memindahkan atau menaikkan kelas siswa dengan tetap menyimpan riwayat kelas lama.' },
  { name: 'delete_student', tier: 2, module: 'students', label: 'Hapus Data Siswa', description: 'Memindahkan data siswa ke Tempat Sampah.' },
  { name: 'list_announcements', tier: 0, module: 'students', label: 'Lihat Pengumuman', description: 'Melihat daftar pengumuman kelas atau sekolah.' },
  { name: 'create_announcement', tier: 1, module: 'students', label: 'Buat Pengumuman', description: 'Menulis pengumuman untuk kelas atau semua siswa.' },
  { name: 'update_announcement', tier: 1, module: 'students', label: 'Ubah Pengumuman', description: 'Mengedit judul atau isi pengumuman.' },
  { name: 'delete_announcement', tier: 2, module: 'students', label: 'Hapus Pengumuman', description: 'Menghapus pengumuman aktif.' },
  { name: 'list_forms', tier: 0, module: 'forms', label: 'Lihat Daftar Formulir', description: 'Melihat formulir pendaftaran dan survei siswa.' },
  { name: 'list_form_submissions', tier: 0, module: 'forms', label: 'Lihat Tanggapan Formulir', description: 'Melihat kiriman tanggapan formulir beserta status persetujuan.' },
  { name: 'create_form', tier: 1, module: 'forms', label: 'Buat Formulir Baru', description: 'Membuat draf formulir online maupun Lembar Jawaban berbobot dengan kunci jawaban otomatis.' },
  { name: 'update_form', tier: 1, module: 'forms', label: 'Edit Formulir', description: 'Mengubah judul, jumlah soal, bobot nilai, daftar nama siswa, atau kunci jawaban formulir.' },
  { name: 'publish_form', tier: 2, module: 'forms', label: 'Terbitkan Formulir', description: 'Membuka formulir agar bisa diisi oleh siswa atau wali.' },
  { name: 'approve_form_submission', tier: 2, module: 'forms', label: 'Setujui Kiriman Formulir', description: 'Menyetujui kiriman formulir dan mendaftarkan siswa jika formulir pendaftaran.' },
  { name: 'reject_form_submission', tier: 2, module: 'forms', label: 'Tolak Kiriman Formulir', description: 'Menolak kiriman formulir yang masih menunggu pemeriksaan.' },
  { name: 'delete_form', tier: 2, module: 'forms', label: 'Hapus Formulir', description: 'Memindahkan formulir ke Tempat Sampah.' },
  { name: 'list_curriculum', tier: 0, module: 'rpm', label: 'Lihat Bank CP & TP', description: 'Melihat daftar Capaian dan Tujuan Pembelajaran.' },
  { name: 'create_curriculum', tier: 1, module: 'rpm', label: 'Tambah Topik Kurikulum', description: 'Menambahkan CP dan Tujuan Pembelajaran baru.' },
  { name: 'update_curriculum', tier: 1, module: 'rpm', label: 'Edit Topik Kurikulum', description: 'Mengubah topik, CP, atau daftar TP kurikulum.' },
  { name: 'delete_curriculum', tier: 2, module: 'rpm', label: 'Hapus Topik Kurikulum', description: 'Memindahkan item kurikulum ke Tempat Sampah.' },
  { name: 'list_rpm_templates', tier: 0, module: 'rpm', label: 'Lihat Template RPM', description: 'Melihat pilihan contoh format RPM resmi maupun kustom.' },
  { name: 'list_rpms', tier: 0, module: 'rpm', label: 'Lihat Daftar RPM & LKM', description: 'Melihat dokumen RPM serta LKM siap cetak.' },
  { name: 'list_rpm_versions', tier: 0, module: 'rpm', label: 'Lihat Riwayat Versi RPM', description: 'Melihat daftar salinan versi sebelumnya pada dokumen RPM.' },
  { name: 'restore_rpm_version', tier: 2, module: 'rpm', label: 'Pulihkan Versi RPM', description: 'Mengembalikan isi RPM ke salinan versi sebelumnya secara aman.' },
  { name: 'list_word_documents', tier: 0, module: 'word', label: 'Lihat Daftar Dokumen Word', description: 'Melihat surat, handout, soal cetak, notulen, dan RPM dalam mode pengolah kata.' },
  { name: 'create_rpm', tier: 1, module: 'rpm', label: 'Buat RPM & LKM Baru', description: 'Menyusun modul ajar RPM lengkap beserta LKM otomatis.' },
  { name: 'update_rpm', tier: 1, module: 'rpm', label: 'Perbarui Isi RPM', description: 'Memperbarui judul atau topik pada dokumen RPM.' },
  { name: 'update_rpm_word_document', tier: 1, module: 'rpm', label: 'Simpan Dokumen Mode Pengolah Kata', description: 'Mengisi naskah kaya, ukuran kertas (A4/F4/Letter), dan orientasi halaman pada editor dokumen RPM.' },
  { name: 'create_word_document', tier: 1, module: 'word', label: 'Buat Dokumen Word Umum', description: 'Membuat dokumen baru ber-kop sekolah seperti surat wali murid, handout, soal cetak, atau notulen.' },
  { name: 'move_document_folder', tier: 1, module: 'word', label: 'Pindahkan Dokumen ke Folder', description: 'Memindahkan surat, handout, RPM, atau dokumen Word lain ke folder pilihan dengan 1-Click Undo.' },
  { name: 'publish_word_document_material', tier: 2, module: 'word', label: 'Bagikan Dokumen Word ke Bahan Ajar', description: 'Menerbitkan surat, handout, atau naskah Dokumen Word menjadi bahan ajar kelas atau publik.' },
  { name: 'duplicate_rpm', tier: 1, module: 'rpm', label: 'Salin RPM ke Kelas Lain', description: 'Menggandakan RPM yang ada untuk rombel lain.' },
  { name: 'publish_lkm_material', tier: 2, module: 'materials', label: 'Terbitkan LKM ke Bahan Ajar', description: 'Menerbitkan Lembar Kerja Murid (LKM) dari RPM menjadi bahan ajar untuk kelas atau publik.' },
  { name: 'delete_rpm', tier: 2, module: 'rpm', label: 'Hapus Dokumen RPM', description: 'Memindahkan RPM ke Tempat Sampah.' },
  { name: 'list_academic_calendars', tier: 0, module: 'rpm', label: 'Lihat Kalender Akademik', description: 'Melihat jadwal mengajar 1 tahun dan agenda sekolah.' },
  { name: 'create_academic_calendar', tier: 1, module: 'rpm', label: 'Buat Kalender Akademik 1 Tahun', description: 'Membuat kalender akademik 2 semester (2x seminggu) dengan jadwal otomatis.' },
  { name: 'add_calendar_event', tier: 1, module: 'rpm', label: 'Tambah Agenda Kalender', description: 'Menambahkan hari libur atau kegiatan ke kalender akademik.' },
  { name: 'update_calendar_slot', tier: 1, module: 'rpm', label: 'Ubah Topik Pertemuan Kalender', description: 'Memperbarui topik atau cakupan pertemuan di kalender.' },
  { name: 'reschedule_calendar_slot', tier: 1, module: 'rpm', label: 'Geser Tanggal Pertemuan Kalender', description: 'Menggeser tanggal pertemuan mengajar pada kalender akademik dengan 1-Click Undo.' },
  { name: 'delete_calendar_event', tier: 2, module: 'rpm', label: 'Hapus Agenda Kalender', description: 'Menghapus hari libur atau agenda dari kalender akademik.' },
  { name: 'delete_academic_calendar', tier: 2, module: 'rpm', label: 'Hapus Kalender Akademik', description: 'Menghapus kalender akademik 1 tahun yang dipilih.' },
  { name: 'list_assessments', tier: 0, module: 'assessments', label: 'Lihat Daftar Kuis & Ujian', description: 'Melihat paket kuis atau soal ujian yang tersimpan.' },
  { name: 'create_assessment', tier: 1, module: 'assessments', label: 'Buat Draf Kuis Baru', description: 'Membuat paket soal kuis draf beserta pertanyaan awal.' },
  { name: 'update_assessment', tier: 1, module: 'assessments', label: 'Edit Kuis', description: 'Mengubah judul atau durasi kuis.' },
  { name: 'publish_assessment', tier: 2, module: 'assessments', label: 'Terbitkan Kuis', description: 'Mengaktifkan paket soal kuis agar bisa dikerjakan siswa.' },
  { name: 'list_live_sessions', tier: 0, module: 'assessments', label: 'Lihat Ruang Kuis Live', description: 'Melihat daftar sesi kuis live aktif beserta kode PIN dan status ruang.' },
  { name: 'create_live_session', tier: 2, module: 'assessments', label: 'Buka Ruang Kuis Live', description: 'Membuka ruang kuis live baru dengan kode PIN 6 digit untuk proyektor kelas.' },
  { name: 'control_live_session', tier: 2, module: 'assessments', label: 'Kendalikan Ruang Live', description: 'Menjeda, melanjutkan, mengunci, membuka kunci, atau menutup ruang kuis live.' },
  { name: 'delete_assessment', tier: 2, module: 'assessments', label: 'Hapus Kuis', description: 'Memindahkan paket soal kuis ke Tempat Sampah.' },
  { name: 'list_grades', tier: 0, module: 'grades', label: 'Lihat Daftar Nilai', description: 'Melihat nilai tugas/kuis siswa beserta statusnya.' },
  { name: 'list_grading_jobs', tier: 0, module: 'grades', label: 'Lihat Antrean Koreksi Foto & Suara', description: 'Melihat daftar tugas koreksi lembar foto dan rekaman suara siswa.' },
  { name: 'create_manual_grade', tier: 1, module: 'grades', label: 'Catat Nilai Manual', description: 'Mengisi nilai tugas atau kuis siswa secara langsung.' },
  { name: 'update_grade', tier: 1, module: 'grades', label: 'Ubah Nilai Siswa', description: 'Memperbarui skor nilai siswa dengan riwayat perubahan.' },
  { name: 'publish_grades', tier: 2, module: 'grades', label: 'Bagikan Nilai ke Siswa', description: 'Menampilkan nilai resmi ke Portal Siswa.' },
  { name: 'delete_grade', tier: 2, module: 'grades', label: 'Hapus Entri Nilai', description: 'Menghapus catatan nilai dari Daftar Nilai.' },
  { name: 'list_trash', tier: 0, module: 'trash', label: 'Lihat Tempat Sampah', description: 'Melihat item yang baru dihapus dan siap dipulihkan.' },
  { name: 'restore_trash_item', tier: 2, module: 'trash', label: 'Pulihkan dari Tempat Sampah', description: 'Mengembalikan data terhapus agar aktif lagi.' },
  { name: 'list_ai_sessions', tier: 0, module: 'ai_sessions', label: 'Lihat Daftar Sesi Obrolan', description: 'Melihat daftar ruang obrolan Asisten Mengajar yang tersimpan.' },
  { name: 'create_ai_session', tier: 1, module: 'ai_sessions', label: 'Buat Sesi Obrolan Baru', description: 'Membuka ruang obrolan baru untuk topik kerja berbeda.' },
  { name: 'rename_ai_session', tier: 1, module: 'ai_sessions', label: 'Ubah Nama Sesi Obrolan', description: 'Mengganti judul ruang obrolan Asisten Mengajar.' },
  { name: 'delete_ai_session', tier: 2, module: 'ai_sessions', label: 'Hapus Sesi Obrolan', description: 'Menghapus ruang obrolan Asisten Mengajar yang dipilih.' },
  { name: 'get_system_runtime_status', tier: 0, module: 'settings', label: 'Cek Status Penyimpanan & Sistem', description: 'Memeriksa status penyimpanan data kelas, berkas materi, dan layanan AI.' },
  { name: 'get_maintenance_backup_status', tier: 0, module: 'settings', label: 'Cek Jadwal Pembersihan & Cadangan Data', description: 'Melihat jadwal pembersihan berkas otomatis dan salinan cadangan data terakhir.' },
  { name: 'get_workspace_launch_readiness', tier: 0, module: 'settings', label: 'Cek Daftar Kesiapan Mengajar Harian', description: 'Memeriksa kelengkapan data kelas, materi publik, RPM, kuis, nilai, keamanan, dan cadangan.' },
  { name: 'test_storage_connection', tier: 0, module: 'settings', label: 'Uji Koneksi Penyimpanan Berkas', description: 'Menguji apakah ruang penyimpanan awan berkas merespons dengan benar.' },
  { name: 'verify_backup_restore', tier: 0, module: 'settings', label: 'Uji Pemulihan Cadangan Data', description: 'Memverifikasi integritas checksum dan dekripsi arsip cadangan terbaru.' },
  { name: 'test_email_delivery', tier: 0, module: 'settings', label: 'Uji Pengiriman Email', description: 'Mengirim email uji coba untuk memastikan notifikasi aktif.' },
  { name: 'run_maintenance_sweep', tier: 2, module: 'settings', label: 'Jalankan Pembersihan Berkas Otomatis', description: 'Menghapus permanen item Tempat Sampah lewat 30 hari dan berkas foto/suara lewat 180 hari sesuai aturan privasi.' },
  { name: 'create_workspace_backup_snapshot', tier: 2, module: 'settings', label: 'Buat Cadangan Data Sekarang', description: 'Menyimpan salinan cadangan terenkripsi seluruh data kelas ke penyimpanan awan.' },
  { name: 'purge_public_cache', tier: 2, module: 'settings', label: 'Segarkan Cache Halaman Publik', description: 'Membersihkan cache halaman publik portofolio dan daftar materi terbuka.' },
];

export const AI_CHAT_SESSION_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;
const AI_CHAT_SESSIONS_SETTING_KEY = 'ai_chat_sessions';

type AiSessionSettingStore = Pick<WorkspaceStore, 'getSystemSetting' | 'upsertSystemSetting'>;

function aiChatSessionsCacheKey(workspaceId: string): string {
  return `ai:chatrooms:${workspaceId}`;
}

function sortChatSessions(sessions: AiChatSessionRecord[]): AiChatSessionRecord[] {
  return [...sessions].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function listAiChatSessions(
  cache: AdapterRegistry['cache'] | undefined,
  workspaceId: string,
  store?: AiSessionSettingStore
): Promise<AiChatSessionRecord[]> {
  const fromStore = store
    ? await store.getSystemSetting<AiChatSessionRecord[]>(workspaceId, AI_CHAT_SESSIONS_SETTING_KEY)
    : null;
  if (Array.isArray(fromStore)) {
    return sortChatSessions(fromStore);
  }
  if (!cache) return [];
  const items = (await cache.get<AiChatSessionRecord[]>(aiChatSessionsCacheKey(workspaceId))) ?? [];
  return sortChatSessions(items);
}

export async function createAiChatSessionRecord(
  cache: AdapterRegistry['cache'] | undefined,
  workspaceId: string,
  input: {
    title?: string;
    pinned?: boolean;
    activeRouteHint?: string;
    messages?: AiChatSessionMessageInput[];
  },
  store?: AiSessionSettingStore
): Promise<AiChatSessionRecord> {
  const existing = await listAiChatSessions(cache, workspaceId, store);
  const now = new Date().toISOString();
  const title = (input.title ?? '').trim().slice(0, 120) || 'Obrolan Baru';
  const created: AiChatSessionRecord = {
    id: `chat-${randomUUID().slice(0, 12)}`,
    workspaceId,
    title,
    pinned: Boolean(input.pinned),
    activeRouteHint: input.activeRouteHint,
    messages: (input.messages ?? []).slice(-120),
    createdAt: now,
    updatedAt: now,
  };
  const next = sortChatSessions([created, ...existing]).slice(0, 50);
  if (store) {
    await store.upsertSystemSetting(workspaceId, AI_CHAT_SESSIONS_SETTING_KEY, next);
  }
  if (cache) {
    await cache.set(aiChatSessionsCacheKey(workspaceId), next, AI_CHAT_SESSION_CACHE_TTL_SECONDS);
  }
  return created;
}

export async function updateAiChatSessionRecord(
  cache: AdapterRegistry['cache'] | undefined,
  workspaceId: string,
  sessionId: string,
  patch: {
    title?: string;
    pinned?: boolean;
    activeRouteHint?: string;
    messages?: AiChatSessionMessageInput[];
  },
  store?: AiSessionSettingStore
): Promise<{ previous: AiChatSessionRecord; updated: AiChatSessionRecord } | null> {
  const existing = await listAiChatSessions(cache, workspaceId, store);
  const target = existing.find((s) => s.id === sessionId);
  if (!target) return null;
  const updated: AiChatSessionRecord = {
    ...target,
    title: patch.title !== undefined ? patch.title.trim().slice(0, 120) || target.title : target.title,
    pinned: patch.pinned !== undefined ? Boolean(patch.pinned) : target.pinned,
    activeRouteHint: patch.activeRouteHint !== undefined ? patch.activeRouteHint : target.activeRouteHint,
    messages: patch.messages !== undefined ? patch.messages.slice(-120) : target.messages,
    updatedAt: new Date().toISOString(),
  };
  const next = sortChatSessions(existing.map((s) => (s.id === sessionId ? updated : s))).slice(0, 50);
  if (store) {
    await store.upsertSystemSetting(workspaceId, AI_CHAT_SESSIONS_SETTING_KEY, next);
  }
  if (cache) {
    await cache.set(aiChatSessionsCacheKey(workspaceId), next, AI_CHAT_SESSION_CACHE_TTL_SECONDS);
  }
  return { previous: target, updated };
}

export async function deleteAiChatSessionRecord(
  cache: AdapterRegistry['cache'] | undefined,
  workspaceId: string,
  sessionId: string,
  store?: AiSessionSettingStore
): Promise<AiChatSessionRecord | null> {
  const existing = await listAiChatSessions(cache, workspaceId, store);
  const target = existing.find((s) => s.id === sessionId);
  if (!target) return null;
  const next = existing.filter((s) => s.id !== sessionId);
  if (store) {
    await store.upsertSystemSetting(workspaceId, AI_CHAT_SESSIONS_SETTING_KEY, next);
  }
  if (cache) {
    await cache.set(aiChatSessionsCacheKey(workspaceId), next, AI_CHAT_SESSION_CACHE_TTL_SECONDS);
  }
  return target;
}

export interface ResolvedIntent {
  tool: string;
  args: Record<string, unknown>;
}

export interface TierExecutionOutcome {
  ok: boolean;
  statusCode?: number;
  errorCode?: string;
  errorTitle?: string;
  errorDetail?: string;
  reply: string;
  actionRoute: string;
  mutatedModule: string;
  providerUsed?: string;
  providerModel?: string;
  mutationSnapshot?: StoredAiMutationSnapshot;
  data?: Record<string, unknown>;
}

export interface Tier0Outcome {
  toolName: string;
  reply: string;
  actionRoute?: string;
  materialsCount: number;
  data?: Record<string, unknown>;
}

function normalizeMatch(val: string): string {
  return val.trim().toLowerCase();
}

function findBestByNameOrId<T>(
  items: T[],
  targetId: unknown,
  query: unknown,
  getId: (item: T) => string,
  getLabel: (item: T) => string
): T | null {
  if (typeof targetId === 'string' && targetId.trim()) {
    const exact = items.find((it) => getId(it) === targetId.trim());
    if (exact) return exact;
  }
  if (typeof query === 'string' && query.trim()) {
    const q = normalizeMatch(query);
    const exactLabel = items.find((it) => normalizeMatch(getLabel(it)) === q);
    if (exactLabel) return exactLabel;
    const partial = items.find((it) => normalizeMatch(getLabel(it)).includes(q));
    if (partial) return partial;
  }
  return null;
}

function extractSubmissionRespondentLabel(answers: Record<string, unknown>, id: string): string {
  const candidate =
    answers.fullName ??
    answers.full_name ??
    answers.nama ??
    answers.name ??
    answers.respondentName ??
    answers.studentCode ??
    answers.nis ??
    '';
  const text = String(candidate).trim();
  return text || `Responden (${id.slice(0, 6)})`;
}

async function resolveTargetPendingSubmission(params: {
  store: WorkspaceStore;
  workspaceId: string;
  args: Record<string, unknown>;
}) {
  const { store, workspaceId, args } = params;
  const forms = await store.listActiveForms(workspaceId);
  if (typeof args.formId === 'string' && typeof args.submissionId === 'string') {
    const form = forms.find((f) => f.id === args.formId) ?? null;
    const sub = form ? await store.getFormSubmissionById(workspaceId, form.id, args.submissionId) : null;
    if (form && sub && sub.approvalStatus === 'pending') {
      return { form, submission: sub };
    }
  }
  const pendingItems: Array<{
    form: (typeof forms)[number];
    submission: Awaited<ReturnType<WorkspaceStore['listFormSubmissions']>>[number];
    searchText: string;
  }> = [];
  for (const form of forms) {
    const subs = await store.listFormSubmissions(workspaceId, form.id);
    for (const sub of subs) {
      if (sub.approvalStatus !== 'pending') continue;
      const label = extractSubmissionRespondentLabel(sub.answersJson, sub.id);
      const code = String(sub.answersJson.studentCode ?? sub.answersJson.student_code ?? sub.answersJson.nis ?? '');
      pendingItems.push({
        form,
        submission: sub,
        searchText: `${form.title} ${label} ${code} ${sub.id}`,
      });
    }
  }
  if (pendingItems.length === 0) return null;
  const rawQuery = typeof args.query === 'string' ? args.query.trim() : '';
  const isGeneric = /^(?:yang\s+menunggu|menunggu|masuk|terbaru|siswa|formulir|form)?$/i.test(rawQuery);
  const matched = isGeneric
    ? pendingItems[0]
    : findBestByNameOrId(
      pendingItems,
      args.submissionId,
      rawQuery,
      (it) => it.submission.id,
      (it) => it.searchText
    ) ?? pendingItems[0];
  return matched ? { form: matched.form, submission: matched.submission } : null;
}

function cleanQuotedOrTrailingText(raw: string): string {
  return raw.replace(/^["':\s-]+|["'\s.]+$/g, '').trim();
}

function inferFolderScope(textLower: string): FolderScope {
  if (
    textLower.includes('rpm') ||
    textLower.includes('rencana') ||
    textLower.includes('lkm') ||
    textLower.includes('dokumen word') ||
    textLower.includes('surat') ||
    textLower.includes('handout') ||
    textLower.includes('notulen') ||
    textLower.includes('soal cetak')
  ) {
    return 'rpms';
  }
  if (textLower.includes('formulir') || textLower.includes('form')) return 'forms';
  if (textLower.includes('kuis') || textLower.includes('ujian') || textLower.includes('soal')) return 'assessments';
  return 'materials';
}

function inferGradeLevel(text: string): '7' | '8' | '9' {
  const m = text.match(/\bkelas\s*([789])\b/i);
  if (m && (m[1] === '7' || m[1] === '8' || m[1] === '9')) return m[1];
  if (/\b9[a-z]?\b/i.test(text)) return '9';
  if (/\b7[a-z]?\b/i.test(text)) return '7';
  return '8';
}

function buildStarterRpmContent(params: {
  topic: string;
  className: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
}): RpmContent {
  const { topic, className, semester } = params;
  return {
    schoolName: 'SMP Negeri 4 Kota Serang',
    teacherName: 'Uus Sri Rahayuningsih, S.Pd.',
    academicYear: '2026/2027',
    phase: 'Fase D',
    semester,
    className,
    durationMinutes: 80,
    meetingCount: 1,
    topic,
    studentCharacteristics: `Peserta didik kelas ${className} belajar melalui teks kontekstual, kosakata bertahap, dan kerja berpasangan.`,
    cpText: `Pada akhir Fase D, peserta didik memahami serta memproduksi teks lisan, tulisan, dan visual berbahasa Inggris mengenai ${topic}.`,
    tpList: [
      `Mengidentifikasi fungsi sosial, struktur teks, dan kosakata kunci tentang ${topic}.`,
      `Menyusun kalimat serta paragraf singkat bertema ${topic} melalui LKM secara mandiri maupun berpasangan.`,
    ],
    learningMaterials: `Konsep inti, ungkapan utama, struktur teks, dan kosakata Bahasa Inggris untuk materi ${topic}.`,
    graduateProfileDimensions: ['Penalaran Kritis', 'Kolaborasi', 'Komunikasi'],
    pedagogicalPractice: 'Genre-Based Approach dan pembelajaran kolaboratif.',
    learningPartnership: 'Diskusi berpasangan di kelas.',
    learningEnvironment: `Ruang kelas ${className} SMP Negeri 4 Kota Serang.`,
    digitalTechnology: 'Kamus digital dan papan kuis kelas.',
    learningExperience: {
      opening: {
        durationMinutes: 10,
        activities: [`Salam pembuka berbahasa Inggris, apersepsi topik ${topic}, dan penyampaian tujuan belajar.`],
      },
      core: {
        durationMinutes: 60,
        activities: [
          `Siswa mengamati teks model bertema ${topic} dan mencatat kosakata kunci.`,
          `Siswa mengerjakan latihan terstruktur dan menyusun karya singkat pada LKM.`,
        ],
      },
      closing: {
        durationMinutes: 10,
        activities: ['Refleksi bersama kosakata baru hari ini dan penguatan materi berikutnya.'],
      },
    },
    assessmentPlan: `Penilaian formatif LKM dan observasi keaktifan siswa materi ${topic}.`,
    reflection: 'Berikan daftar kosakata bantu bagi siswa yang memerlukan pendampingan.',
    resources: ['Buku Bahasa Inggris SMP Kemendikdasmen', `LKM ${topic}`],
    linkedMaterialIds: [],
    embeddedImageUrls: [],
    customSections: [],
    includeLetterhead: true,
    layoutPreset: 'compact_lesson_plan',
    sectionBlocks: COMPACT_RPM_SECTION_BLOCKS.map((b) => ({ ...b })),
    worksheet: {
      title: `LKM - ${topic}`,
      subtitle: `Bahasa Inggris | Kelas ${params.gradeLevel} (${className}) | Semester ${semester}`,
      studentIdentityFields: ['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal'],
      learningObjectives: [`Memahami kosakata kunci dan menyusun kalimat bertema ${topic}.`],
      materialSummary: `Rangkuman materi inti dan contoh ungkapan tentang ${topic}.`,
      instructions: 'Baca materi singkat bersama teman sebangku, lalu lengkapi latihan dan refleksi di bawah ini.',
      activities: [
        {
          id: `lkm-ai-${Date.now()}`,
          title: `Latihan Inti: ${topic}`,
          activityType: 'exercise',
          instruction: 'Jawablah pertanyaan berikut sesuai contoh dari guru.',
          prompts: [
            '1. Tuliskan 5 kosakata penting beserta artinya: ________________________________________',
            `2. Buatlah 3 kalimat bahasa Inggris tentang ${topic}: ________________________________`,
          ],
        },
      ],
      reflectionPrompts: ['Hal baru apa yang kamu kuasai dari materi hari ini?'],
      assessmentRubricNote: 'Dinilai berdasarkan ketepatan kosakata dan kelengkapan jawaban.',
    },
  };
}

const POLITE_LEAD_IN_RX =
  /^(?:tolong|mohon|silakan|silahkan|coba|yuk|ayo|bisa(?:kah)?|boleh(?:kah)?|minta(?:\s+tolong)?|bantu(?:\s+saya|\s+ibu)?|saya\s+(?:mau|ingin|perlu|butuh)|aku\s+(?:mau|ingin)|mau|ingin|maukah|sudikah)(?:\s+(?:kamu|anda|asisten|dong|ya|deh|lah|nih|saya|ibu|bantu|tolong))*\s+/i;

function stripPoliteLeadIn(raw: string): string {
  let out = raw
    .trim()
    .replace(
      /^(?:halo|hallo|hai|hi|hello|assalamualaikum|selamat\s+(?:pagi|siang|sore|malam))(?:\s+(?:bu|ibu|asisten|kak|min))?[,!.\s]+/i,
      ''
    )
    .trim();
  for (let i = 0; i < 4; i++) {
    const next = out.replace(POLITE_LEAD_IN_RX, '').trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

export function parseTargetClassesFromText(text: string): string[] {
  const result: string[] = [];
  const pushUnique = (code: string) => {
    const norm = code.trim().toUpperCase();
    if (/^[789][A-Z]$/.test(norm) && !result.includes(norm)) {
      result.push(norm);
    }
  };

  // Range: kelas 8E-8H or 8E sampai 8H
  for (const m of text.matchAll(
    /\b(?:kelas\s*)?([789])\s*([A-Ja-j])\s*(?:-|sampai|s\.?d\.?|hingga)\s*(?:kelas\s*)?\1?\s*([A-Ja-j])\b/gi
  )) {
    const grade = m[1];
    const start = m[2].toUpperCase().charCodeAt(0);
    const end = m[3].toUpperCase().charCodeAt(0);
    if (end >= start && end - start <= 10) {
      for (let c = start; c <= end; c++) {
        pushUnique(`${grade}${String.fromCharCode(c)}`);
      }
    }
  }

  // Grouped: kelas 8 EFGH or 8EFGH or kelas 8 E, F, G, H
  for (const m of text.matchAll(/\b(?:kelas\s+)?([789])\s*([A-Ja-j]{2,8})\b/g)) {
    const grade = m[1];
    const letters = m[2].toUpperCase();
    for (const ch of letters) {
      pushUnique(`${grade}${ch}`);
    }
  }

  for (const m of text.matchAll(/\bkelas\s*([789])\s+([A-Ja-j](?:\s*(?:,|dan|&|\s)\s*[A-Ja-j])+)\b/gi)) {
    const grade = m[1];
    for (const ch of m[2].replace(/[^A-Za-z]/g, '').toUpperCase()) {
      pushUnique(`${grade}${ch}`);
    }
  }

  // Explicit tokens: 8E, 8F, 8G, 8H
  for (const m of text.matchAll(/\b([789][A-Ja-j])\b/g)) {
    pushUnique(m[1]);
  }

  return result;
}

function formatFormTitleText(raw: string): string {
  const normalizedYears = raw.replace(/\b(20\d{2})\s+(20\d{2})\b/g, '$1/$2');
  const cleaned = cleanQuotedOrTrailingText(normalizedYears);
  if (!cleaned) return '';
  if (/^[A-Z]/.test(cleaned)) {
    return cleaned.slice(0, 180);
  }
  const keepUpper = new Set(['EFGH', 'ABCD', 'PTS', 'PAS', 'STS', 'SAS', 'UAS', 'UTS', 'RPM', 'LKM', 'LJK', 'SMPN']);
  return cleaned
    .split(/\s+/)
    .map((word) => {
      const upper = word.toUpperCase();
      if (
        keepUpper.has(upper) ||
        /^20\d{2}\/20\d{2}$/.test(word) ||
        /^[789][A-Za-z]$/.test(word) ||
        (word === upper && word.length >= 2 && /[A-Z]/.test(word))
      ) {
        return upper;
      }
      if (/^[a-z]+$/.test(word) && word.length <= 2) {
        return word === 'di' || word === 'ke' ? word : word.charAt(0).toUpperCase() + word.slice(1);
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .slice(0, 180);
}

/**
 * Resolves explicit tool calls or natural-language Indonesian commands across all 12 modules.
 */
export function isPureConversationalGreeting(message: string): boolean {
  const clean = message.trim().toLowerCase().replace(/[!?.,]+$/g, '').trim();
  if (!clean || clean.length > 36) return false;
  return /^(?:halo|hallo|hai|hi|hello|assalamualaikum|selamat\s+(?:pagi|siang|sore|malam)|pagi|siang|sore|malam|permisi|apa\s+kabar|terima\s+kasih|makasih|makasi|thanks|thank\s+you|oke|ok|baik|sip|siap|mantap|noted)(?:\s+(?:bu|ibu|asisten|admin))?$/i.test(
    clean
  );
}

export function resolveCopilotIntent(params: {
  message: string;
  requestedTool?: string;
  toolArgs?: Record<string, unknown>;
  activeRoute?: string;
  hasAttachments: boolean;
}): ResolvedIntent {
  const { message, requestedTool, toolArgs, hasAttachments } = params;
  if (requestedTool && requestedTool.trim()) {
    return { tool: requestedTool.trim(), args: toolArgs ?? {} };
  }

  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();

  // Tier 3 security keywords in free text
  if (
    /\b(byok|api\s*key|secret|rahasia|raw\s*sql|drop\s*table|audit\s*log|kata\s*sandi|password|rbac)\b/i.test(lower) ||
    /hapus\s+(?:semua|seluruh)\s+(?:workspace|database)/i.test(lower)
  ) {
    return { tool: 'read_secrets', args: {} };
  }

  const strippedActionTrimmed = stripPoliteLeadIn(trimmed) || trimmed;
  const strippedActionLower = strippedActionTrimmed.toLowerCase();
  const isHowToQuestion =
    /^(?:(?:halo|hallo|hai|hi|permisi|bu|ibu)[,!\s]+)?(?:bagaimana|gimana|kenapa|mengapa|apa\s+(?:itu|bedanya|fungsi|manfaat|maksud)|jelaskan|ceritakan|terangkan|bantu\s+(?:jelaskan|terangkan|ceritakan))\b/i.test(
      lower
    ) ||
    /^(?:bagaimana|gimana|kenapa|mengapa|apa\s+(?:itu|bedanya|fungsi|manfaat|maksud)|jelaskan|ceritakan|terangkan)\b/i.test(
      strippedActionLower
    );

  const hasNeedAuthoringPrefix =
    !isHowToQuestion &&
    /^(?:(?:halo|hallo|hai|hi|hello|assalamualaikum|permisi)[,!\s]+)?(?:(?:saya|ibu|aku|kita)\s+)?(?:butuh|perlu|minta(?:\s+tolong)?|ingin|mau)\s+/i.test(
      lower
    ) &&
    !/^(?:ubah|mengubah|ganti|edit|perbarui|revisi|hapus|buang|lihat|tampilkan|cek|periksa|cari|terbitkan|bagikan|pulihkan|kembalikan)\b/i.test(
      strippedActionLower
    ) &&
    !/\b(?:ubah|edit|perbarui|hapus|lihat|tampilkan|cek|mengecek|melihat|terbitkan|bagikan|pulihkan)\b/i.test(lower) &&
    /\b(?:dokumen|word|docs|surat|handout|notulen|berita\s+acara|naskah|kuis|ujian|asesmen|soal|formulir|forms?|survei|lembar\s+jawaban|ljk|rpm|lkm|modul\s+ajar|materi|bahan\s+ajar|pengumuman|kalender)\b/i.test(
      lower
    );

  const isAddToExistingTarget =
    !isHowToQuestion &&
    /^(?:tambah|tambahkan|menambahkan|sisipkan)\b/i.test(strippedActionLower) &&
    /\b(?:ke|pada)\s+(?:kuis|ujian|asesmen|formulir|forms?|dokumen(?:\s+word)?|surat|handout|notulen|rpm)\b/i.test(
      lower
    );

  const isCreate =
    !isHowToQuestion &&
    !isAddToExistingTarget &&
    (/^(?:buat|buatkan|membuat|membuatkan|bikin|bikinkan|membikin|tambah|tambahkan|menambahkan|susun|susunkan|menyusun|siapkan|menyiapkan|input|catat|tulis|tuliskan|daftarkan)\b/i.test(
      strippedActionLower
    ) ||
      hasNeedAuthoringPrefix);
  const isUpdate =
    !isHowToQuestion &&
    (isAddToExistingTarget ||
      /^(?:ubah|mengubah|ganti|mengganti|edit|mengedit|perbarui|memperbarui|revisi|naikkan|duplikat|duplikasi|salin|geser|pindah|pindahkan|jadwalkan\s+ulang|aktifkan|isi(?:\s+kunci)?|atur(?:\s+kunci)?|sinkron(?:kan)?)\b/i.test(
        strippedActionLower
      ));
  const isDelete =
    !isHowToQuestion && /^(?:hapus|menghapus|buang|keluarkan)\b/i.test(strippedActionLower);
  const isPublish = !isHowToQuestion && /\b(?:terbitkan|publikasikan|bagikan|buka\s+akses)\b/i.test(lower);
  const isRestore = !isHowToQuestion && /\b(?:pulihkan|kembalikan)\b/i.test(lower);
  const isRead =
    !isHowToQuestion &&
    (/^(?:lihat|tampilkan|daftar|cek|periksa|ringkas|rangkum|cari|carikan)\b/i.test(strippedActionLower) ||
      lower.includes('apa saja') ||
      lower.includes('berapa jumlah'));

  if (isHowToQuestion && !hasAttachments) {
    return { tool: 'general_chat', args: {} };
  }

  // If attachments exist without an explicit write verb, answer directly about attached files via general_chat
  // unless the teacher explicitly asks to search saved materials.
  if (hasAttachments && !isCreate && !isUpdate && !isDelete && !isPublish && !isRestore) {
    if (/\b(?:cari|carikan|lihat\s+daftar)\s+(?:di\s+)?(?:bahan\s+ajar|materi\s+aktif)\b/i.test(lower)) {
      return { tool: 'list_materials', args: { search: trimmed.slice(0, 80) } };
    }
    return { tool: 'general_chat', args: {} };
  }

  // Restore RPM version (Tier 2 - check BEFORE trash restore)
  if (isRestore && (lower.includes('rpm') || lower.includes('dokumen')) && /versi\s*v?(\d+)/i.test(lower)) {
    const verMatch = trimmed.match(/versi\s*v?(\d+)/i);
    const qMatch = trimmed.match(/(?:rpm|dokumen)\s+(?!ke\s+versi)(.+?)\s+(?:ke\s+)?versi/i);
    return {
      tool: 'restore_rpm_version',
      args: {
        query: cleanQuotedOrTrailingText(qMatch?.[1] ?? ''),
        versionNumber: Number(verMatch?.[1] ?? '1'),
      },
    };
  }

  // Restore from trash (Tier 2)
  if (isRestore && (lower.includes('sampah') || lower.includes('hapus'))) {
    const m = trimmed.match(/(?:pulihkan|kembalikan)\s+(?:data|item|file|kelas|materi|rpm|formulir|kuis|siswa)?\s*(.+?)(?:\s+dari\s+(?:tempat\s+)?sampah)?$/i);
    return {
      tool: 'restore_trash_item',
      args: { query: cleanQuotedOrTrailingText(m?.[1] ?? trimmed) },
    };
  }

  // AI Chatroom Sessions (CRUD parity) - evaluate before generic "kelas" rules
  if (/\b(?:sesi\s+obrolan|chatroom|ruang\s+obrolan|riwayat\s+obrolan|obrolan\s+baru)\b/i.test(lower)) {
    if (isDelete) {
      const m = trimmed.match(/(?:hapus|buang)\s+(?:sesi\s+obrolan|chatroom|ruang\s+obrolan|obrolan)\s*(.+)?$/i);
      return {
        tool: 'delete_ai_session',
        args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') },
      };
    }
    if (isUpdate || /\b(?:ubah\s+nama|ganti\s+nama|rename)\b/i.test(lower)) {
      const pairMatch = trimmed.match(
        /(?:sesi\s+obrolan|chatroom|ruang\s+obrolan|obrolan)\s+(.+?)\s+(?:menjadi|jadi|ke)\s+(.+)$/i
      );
      if (pairMatch) {
        return {
          tool: 'rename_ai_session',
          args: {
            query: cleanQuotedOrTrailingText(pairMatch[1]),
            newTitle: cleanQuotedOrTrailingText(pairMatch[2]),
          },
        };
      }
      const singleMatch = trimmed.match(/(?:menjadi|jadi|ke)\s+(.+)$/i);
      return {
        tool: 'rename_ai_session',
        args: { newTitle: cleanQuotedOrTrailingText(singleMatch?.[1] ?? trimmed) },
      };
    }
    if (isCreate || /\bobrolan\s+baru\b/i.test(lower)) {
      const titleMatch = trimmed.match(
        /(?:sesi\s+obrolan(?:\s+baru)?|chatroom(?:\s+baru)?|ruang\s+obrolan(?:\s+baru)?|obrolan\s+baru)\s*(?:berjudul|bernama|tentang|:)?\s*(.+)?$/i
      );
      const extracted = cleanQuotedOrTrailingText(titleMatch?.[1] ?? '');
      return {
        tool: 'create_ai_session',
        args: { title: extracted.length >= 2 ? extracted : 'Obrolan Baru' },
      };
    }
    return { tool: 'list_ai_sessions', args: {} };
  }

  // Promote / move student to another class (Tier 2)
  if (
    /(?:naikkan|pindah(?:kan)?|daftarkan)\s+(?:data\s+)?siswa\b/i.test(lower) &&
    /ke\s+kelas\s+([789][a-zA-Z0-9]{0,5})/i.test(lower)
  ) {
    const stuMatch = trimmed.match(/siswa\s+(.+?)\s+ke\s+kelas/i);
    const clsMatch = trimmed.match(/ke\s+kelas\s+([789][a-zA-Z0-9]{0,5})/i);
    return {
      tool: 'promote_student',
      args: {
        studentQuery: cleanQuotedOrTrailingText(stuMatch?.[1] ?? ''),
        className: clsMatch?.[1]?.toUpperCase() ?? '8B',
      },
    };
  }

  // Open new live classroom session (Tier 2)
  if (/(?:buka|mulai|buat|buatkan|aktifkan)\s+(?:ruang|sesi|kuis|ujian)\s+live\b/i.test(lower)) {
    const clsMatch = trimmed.match(/kelas\s+([789][a-zA-Z0-9]{0,5})/i);
    const qMatch = trimmed.match(/(?:untuk|kuis|ujian)\s+(.+?)(?:\s+kelas\s+[789][a-zA-Z0-9]{0,5}.*)?$/i);
    const rawQuery = (qMatch?.[1] ?? '').replace(/^(?:kuis|ujian)\s+/i, '').trim();
    return {
      tool: 'create_live_session',
      args: {
        query: cleanQuotedOrTrailingText(rawQuery),
        className: clsMatch?.[1]?.toUpperCase(),
      },
    };
  }

  // Control active live classroom session (Tier 2)
  if (
    (lower.includes('ruang live') || lower.includes('sesi live') || lower.includes('kuis live')) &&
    /(?:kunci|buka\s+kunci|jeda|pause|lanjutkan|resume|tutup|akhiri|hentikan)/i.test(lower)
  ) {
    const action = /buka\s+kunci/i.test(lower)
      ? 'unlock'
      : /\bkunci\b/i.test(lower)
        ? 'lock'
        : /jeda|pause/i.test(lower)
          ? 'pause'
          : /lanjutkan|resume/i.test(lower)
            ? 'resume'
            : 'end';
    const pinMatch = trimmed.match(/\b(\d{6})\b/);
    return {
      tool: 'control_live_session',
      args: {
        action,
        roomPin: pinMatch?.[1],
      },
    };
  }

  // Maintenance sweep & Workspace backup snapshot (Tier 2 confirmation)
  if (
    /(?:jalankan|mulai|lakukan|eksekusi)\s+(?:pembersihan|sapu|sweep|retensi)\s+(?:otomatis|berkas|sampah|data)/i.test(
      lower
    ) ||
    /(?:bersihkan\s+berkas\s+lama|pembersihan\s+otomatis\s+sekarang)/i.test(lower)
  ) {
    return { tool: 'run_maintenance_sweep', args: {} };
  }
  if (
    /(?:buat(?:kan)?|simpan|ambil|lakukan|cadangkan)\s+(?:data\s+sekarang|cadangan(?:\s+data)?|backup(?:\s+data)?)/i.test(
      lower
    )
  ) {
    return { tool: 'create_workspace_backup_snapshot', args: {} };
  }
  if (/(?:segarkan|bersihkan)\s+(?:cache\s+(?:halaman\s+)?publik|halaman\s+publik|cache\s+cdn|cdn)/i.test(lower)) {
    return { tool: 'purge_public_cache', args: {} };
  }

  // Parental consent (Tier 2)
  if ((lower.includes('izin') || lower.includes('persetujuan')) && (lower.includes('orang tua') || lower.includes('wali'))) {
    const m = trimmed.match(/(?:siswa|untuk)\s+([a-z0-9 .'-]+?)(?:\s+(?:wali|orang\s*tua)\s+([a-z0-9 .'-]+))?$/i);
    return {
      tool: 'grant_parental_consent',
      args: {
        studentQuery: cleanQuotedOrTrailingText(m?.[1] ?? trimmed),
        guardianName: cleanQuotedOrTrailingText(m?.[2] ?? 'Orang Tua / Wali Murid'),
      },
    };
  }

  // Approve / Reject form submission (Tier 2)
  if (
    /\b(?:setujui|terima|acc)\b/i.test(lower) &&
    /(?:kiriman|tanggapan|jawaban\s+formulir|pendaftar(?:an)?|pengajuan)/i.test(lower)
  ) {
    const m = trimmed.match(/(?:kiriman|tanggapan|jawaban\s+formulir|pendaftar(?:an)?|pengajuan)\s*(?:formulir|form|siswa)?\s*(.*)$/i);
    const qClean = cleanQuotedOrTrailingText((m?.[1] ?? '').replace(/^(?:yang\s+menunggu|menunggu|masuk|atas\s+nama|dari)\s+/i, ''));
    return { tool: 'approve_form_submission', args: { query: qClean } };
  }
  if (
    /\btolak\b/i.test(lower) &&
    /(?:kiriman|tanggapan|jawaban\s+formulir|pendaftar(?:an)?|pengajuan)/i.test(lower)
  ) {
    const m = trimmed.match(/(?:kiriman|tanggapan|jawaban\s+formulir|pendaftar(?:an)?|pengajuan)\s*(?:formulir|form|siswa)?\s*(.*)$/i);
    const qClean = cleanQuotedOrTrailingText((m?.[1] ?? '').replace(/^(?:yang\s+menunggu|menunggu|masuk|atas\s+nama|dari)\s+/i, ''));
    return { tool: 'reject_form_submission', args: { query: qClean } };
  }

  // Publish actions (Tier 2)
  if (isPublish) {
    if (lower.includes('nilai')) {
      const m = trimmed.match(/nilai\s+(.+)$/i);
      return { tool: 'publish_grades', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('kuis') || lower.includes('ujian')) {
      const m = trimmed.match(/(?:kuis|ujian)\s+(.+)$/i);
      return { tool: 'publish_assessment', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('formulir') || lower.includes('form')) {
      const m = trimmed.match(/(?:formulir|form)\s+(.+)$/i);
      return { tool: 'publish_form', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('lkm') || lower.includes('lembar kerja')) {
      const clsMatch = trimmed.match(/kelas\s+([789][a-zA-Z0-9]{0,5})/i);
      const vis: MaterialVisibility = lower.includes('privat')
        ? 'private'
        : lower.includes('publik') || lower.includes('umum')
          ? 'public'
          : 'class';
      const m = trimmed.match(/(?:lkm|lembar\s+kerja(?:\s+murid)?)\s+(.+?)(?:\s+(?:ke\s+kelas|untuk\s+kelas|menjadi|sebagai)\s+.+)?$/i);
      return {
        tool: 'publish_lkm_material',
        args: {
          query: cleanQuotedOrTrailingText(m?.[1] ?? ''),
          className: clsMatch?.[1]?.toUpperCase() ?? undefined,
          visibility: vis,
        },
      };
    }
    if (
      lower.includes('dokumen word') ||
      lower.includes('surat') ||
      lower.includes('handout') ||
      lower.includes('notulen') ||
      lower.includes('soal cetak')
    ) {
      const clsMatch = trimmed.match(/kelas\s+([789][a-zA-Z0-9]{0,5})/i);
      const vis: MaterialVisibility = lower.includes('privat')
        ? 'private'
        : lower.includes('publik') || lower.includes('umum')
          ? 'public'
          : 'class';
      const m = trimmed.match(/(?:dokumen(?:\s+word)?|surat(?:\s+wali(?:\s+murid)?)?|handout|notulen|soal\s+cetak)\s+(.+?)(?:\s+(?:ke\s+kelas|untuk\s+kelas|ke\s+bahan\s+ajar|ke\s+publik|ke\s+umum|menjadi|sebagai)\s+.+)?$/i);
      return {
        tool: 'publish_word_document_material',
        args: {
          query: cleanQuotedOrTrailingText(m?.[1] ?? ''),
          className: clsMatch?.[1]?.toUpperCase() ?? undefined,
          visibility: vis,
        },
      };
    }
    if (lower.includes('materi') || lower.includes('bahan ajar')) {
      const vis: MaterialVisibility = lower.includes('privat')
        ? 'private'
        : lower.includes('kelas')
          ? 'class'
          : 'public';
      const m = trimmed.match(/(?:materi|bahan\s+ajar)\s+(.+?)(?:\s+ke\s+.+)?$/i);
      return {
        tool: 'update_material_visibility',
        args: { query: cleanQuotedOrTrailingText(m?.[1] ?? ''), visibility: vis },
      };
    }
  }

  // Explicit "jadikan materi ... privat/publik"
  if (lower.includes('materi') && (lower.includes('privat') || lower.includes('publik'))) {
    const vis: MaterialVisibility = lower.includes('privat') ? 'private' : 'public';
    return { tool: 'update_material_visibility', args: { query: trimmed, visibility: vis } };
  }

  // Delete commands across all 12 modules (Tier 2)
  if (isDelete) {
    if (
      lower.includes('kalender akademik') ||
      (lower.includes('kalender') &&
        !lower.includes('agenda') &&
        !lower.includes('libur') &&
        !lower.includes('acara') &&
        !lower.includes('event') &&
        !/\b20\d{2}-\d{2}-\d{2}\b/.test(lower))
    ) {
      const m = trimmed.match(/kalender(?:\s+akademik)?\s*(.*)$/i);
      return { tool: 'delete_academic_calendar', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('kalender') || lower.includes('agenda') || lower.includes('libur')) {
      const m = trimmed.match(/(?:kalender|agenda|libur)\s+(.+)$/i);
      return { tool: 'delete_calendar_event', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? trimmed) } };
    }
    if (lower.includes('tahun ajaran')) {
      const m = trimmed.match(/tahun\s+ajaran\s+(.+)$/i);
      return { tool: 'delete_academic_year', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (
      lower.includes('kelas') &&
      !lower.includes('kurikulum') &&
      !lower.includes('capaian') &&
      !lower.includes('tujuan pembelajaran') &&
      !lower.includes('formulir') &&
      !lower.includes('form') &&
      !lower.includes('lembar jawaban') &&
      !lower.includes('ljk') &&
      !lower.includes('kuis') &&
      !lower.includes('ujian') &&
      !lower.includes('asesmen') &&
      !lower.includes('nilai') &&
      !lower.includes('siswa') &&
      !lower.includes('rpm') &&
      !lower.includes('lkm') &&
      !lower.includes('materi') &&
      !lower.includes('bahan ajar') &&
      !lower.includes('pengumuman') &&
      !lower.includes('dokumen word') &&
      !lower.includes('surat') &&
      !lower.includes('handout') &&
      !lower.includes('notulen')
    ) {
      const m = strippedActionTrimmed.match(/kelas\s+(.+)$/i);
      return { tool: 'delete_class', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('folder')) {
      const m = strippedActionTrimmed.match(/folder\s+(.+)$/i);
      return { tool: 'delete_folder', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (
      lower.includes('siswa') &&
      !lower.includes('formulir') &&
      !lower.includes('form') &&
      !lower.includes('lembar jawaban') &&
      !lower.includes('ljk') &&
      !lower.includes('kuis') &&
      !lower.includes('ujian') &&
      !lower.includes('asesmen')
    ) {
      const m = strippedActionTrimmed.match(/siswa\s+(.+)$/i);
      return { tool: 'delete_student', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('pengumuman')) {
      const m = trimmed.match(/pengumuman\s+(.+)$/i);
      return { tool: 'delete_announcement', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('formulir') || lower.includes('form')) {
      const m = trimmed.match(/(?:formulir|form)\s+(.+)$/i);
      return { tool: 'delete_form', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('kurikulum') || lower.includes('cp') || lower.includes('tujuan pembelajaran')) {
      const m = trimmed.match(/(?:kurikulum|topik|cp)\s+(.+)$/i);
      return { tool: 'delete_curriculum', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (
      lower.includes('rpm') ||
      lower.includes('lkm') ||
      lower.includes('dokumen word') ||
      lower.includes('surat') ||
      lower.includes('handout') ||
      lower.includes('notulen')
    ) {
      const m = trimmed.match(/(?:rpm|lkm|dokumen(?:\s+word)?|surat(?:\s+wali(?:\s+murid)?)?|handout|notulen)\s+(.+)$/i);
      return { tool: 'delete_rpm', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('kuis') || lower.includes('ujian')) {
      const m = trimmed.match(/(?:kuis|ujian)\s+(.+)$/i);
      return { tool: 'delete_assessment', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('nilai')) {
      const m = trimmed.match(/nilai\s+(.+)$/i);
      return { tool: 'delete_grade', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('materi') || lower.includes('bahan ajar')) {
      const m = trimmed.match(/(?:materi|bahan\s+ajar)\s+(.+)$/i);
      return { tool: 'delete_material', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
  }

  // Create commands across all 12 modules (Tier 1)
  if (isCreate) {
    if (lower.includes('tahun ajaran')) {
      const yrMatch = trimmed.match(/(20\d{2}\s*\/\s*20\d{2})/);
      const semMatch = trimmed.match(/semester\s*(1|2)/i);
      return {
        tool: 'create_academic_year',
        args: {
          label: yrMatch ? yrMatch[1].replace(/\s+/g, '') : '2027/2028',
          semester: semMatch?.[1] === '2' ? '2' : '1',
          isActive: false,
        },
      };
    }
    if (lower.includes('folder')) {
      const scope = inferFolderScope(lower);
      const nameMatch = trimmed.match(/folder(?:\s+(?:bahan\s+ajar|materi|dokumen\s+word|dokumen|rpm|formulir|form|kuis|ujian))?\s+(?:bernama\s+)?(.+)$/i);
      return {
        tool: 'create_folder',
        args: {
          scope,
          name: cleanQuotedOrTrailingText(nameMatch?.[1] ?? 'Folder Baru'),
        },
      };
    }
    if (
      lower.includes('kalender akademik') ||
      (lower.includes('kalender') &&
        (lower.includes('1 tahun') || lower.includes('satu tahun') || lower.includes('semester') || lower.includes('pertemuan') || lower.includes('tahunan')) &&
        !/\b20\d{2}-\d{2}-\d{2}\b/.test(lower))
    ) {
      const titleClean = cleanQuotedOrTrailingText(
        strippedActionTrimmed.replace(/^(?:buat|buatkan|membuat|membuatkan|bikin|bikinkan|membikin|tambah|tambahkan|menambahkan|susun|susunkan|siapkan)\s+(?:kalender\s+akademik|kalender)\s*/i, '')
      );
      return {
        tool: 'create_academic_calendar',
        args: {
          title: titleClean ? `Kalender Akademik ${titleClean}`.slice(0, 160) : 'Kalender Akademik Bahasa Inggris 1 Tahun',
          gradeLevel: inferGradeLevel(trimmed),
          meetingDaysText: trimmed,
        },
      };
    }
    if (lower.includes('kalender') || /\blibur\b/i.test(lower) || /\bagenda\b/i.test(lower)) {
      const extracted = extractCalendarEventsFromText(trimmed);
      const isoMatch = trimmed.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
      const date = extracted[0]?.date ?? isoMatch?.[1] ?? '2026-10-15';
      const endDate = extracted[0]?.endDate ?? null;
      const cleanedTitle =
        extracted[0]?.title ||
        cleanQuotedOrTrailingText(
          strippedActionTrimmed
            .replace(/^(?:buat|buatkan|membuat|bikin|tambah|tambahkan|catat|tuliskan?)\s+(?:agenda|jadwal|hari\s+libur|libur)?(?:\s+(?:di\s+)?kalender)?\s*/i, '')
            .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, '')
        ) ||
        'Agenda Sekolah Baru';
      return {
        tool: 'add_calendar_event',
        args: {
          date,
          endDate,
          title: cleanedTitle.slice(0, 160),
          category: lower.includes('ujian') || lower.includes('sts') || lower.includes('sas') ? 'exam' : 'holiday',
          blocksTeaching: !lower.includes('tetap mengajar'),
        },
      };
    }
    if (
      lower.includes('kelas') &&
      !lower.includes('rpm') &&
      !lower.includes('lkm') &&
      !lower.includes('modul ajar') &&
      !lower.includes('materi') &&
      !lower.includes('bahan ajar') &&
      !lower.includes('pengumuman') &&
      !lower.includes('kurikulum') &&
      !lower.includes('capaian') &&
      !lower.includes('tujuan pembelajaran') &&
      !lower.includes('formulir') &&
      !lower.includes('form') &&
      !lower.includes('survei') &&
      !lower.includes('lembar jawaban') &&
      !lower.includes('ljk') &&
      !lower.includes('kuis') &&
      !lower.includes('ujian') &&
      !lower.includes('asesmen') &&
      !lower.includes('soal') &&
      !lower.includes('nilai') &&
      !lower.includes('siswa') &&
      !lower.includes('dokumen word') &&
      !lower.includes('surat') &&
      !lower.includes('notulen') &&
      !lower.includes('berita acara') &&
      !lower.includes('handout')
    ) {
      const clsMatch = strippedActionTrimmed.match(/kelas\s+([789][a-zA-Z0-9-]{0,12})/i);
      const name = cleanQuotedOrTrailingText(clsMatch?.[1] ?? '8C').toUpperCase();
      return {
        tool: 'create_class',
        args: {
          name,
          gradeLevel: name.charAt(0) === '7' || name.charAt(0) === '9' ? name.charAt(0) : inferGradeLevel(trimmed),
        },
      };
    }
    if (
      lower.includes('siswa') &&
      !lower.includes('formulir') &&
      !lower.includes('form') &&
      !lower.includes('survei') &&
      !lower.includes('lembar jawaban') &&
      !lower.includes('ljk') &&
      !lower.includes('kuis') &&
      !lower.includes('ujian') &&
      !lower.includes('asesmen') &&
      !lower.includes('nilai') &&
      !lower.includes('pengumuman') &&
      !lower.includes('rpm') &&
      !lower.includes('lkm')
    ) {
      const nisMatch = trimmed.match(/(?:nis|kode)\s*[:=]?\s*([0-9]{4,20})/i);
      const waliMatch = trimmed.match(/(?:wali|orang\s*tua)\s*[:=]?\s*(.+)$/i);
      const namePart = strippedActionTrimmed
        .replace(/^(?:tambah|tambahkan|menambahkan|buat|buatkan|daftarkan)\s+(?:data\s+|akun\s+)?siswa\s+(?:baru\s+)?(?:bernama\s+)?/i, '')
        .replace(/\b(?:nis|kode)\s*[:=]?\s*[0-9]{4,20}.*$/i, '')
        .replace(/\b(?:wali|orang\s*tua)\s*[:=]?\s*.*$/i, '');
      return {
        tool: 'create_student',
        args: {
          fullName: cleanQuotedOrTrailingText(namePart) || 'Siswa Baru',
          studentCode: nisMatch?.[1] ?? String(20260000 + Math.floor(Math.random() * 8999 + 1000)),
          guardianName: waliMatch ? cleanQuotedOrTrailingText(waliMatch[1]) : 'Orang Tua / Wali Murid',
        },
      };
    }
    if (lower.includes('pengumuman')) {
      const colonIdx = strippedActionTrimmed.indexOf(':');
      const bodyRaw =
        colonIdx >= 0
          ? strippedActionTrimmed.slice(colonIdx + 1)
          : strippedActionTrimmed.replace(/^(?:buat|buatkan|membuat|tulis|tuliskan|tambah|tambahkan)\s+pengumuman(?:\s+untuk\s+kelas\s+[a-z0-9]+)?\s*/i, '');
      const clsMatch = trimmed.match(/kelas\s+([789][a-zA-Z0-9]{0,5})/i);
      const cleanBody = cleanQuotedOrTrailingText(bodyRaw) || 'Harap membawa kamus Bahasa Inggris pada pertemuan berikutnya.';
      return {
        tool: 'create_announcement',
        args: {
          title: cleanBody.slice(0, 72),
          body: cleanBody,
          className: clsMatch?.[1]?.toUpperCase(),
        },
      };
    }
    if (
      (lower.includes('dokumen word') ||
        lower.includes('surat') ||
        lower.includes('notulen') ||
        lower.includes('berita acara') ||
        lower.includes('handout') ||
        lower.includes('soal cetak') ||
        lower.includes('soal ulangan') ||
        lower.includes('naskah soal') ||
        /\bdocs\b/i.test(lower) ||
        (lower.includes('dokumen') && !lower.includes('rpm'))) &&
      !lower.includes('formulir') &&
      !lower.includes('forms') &&
      !/\bform\b/i.test(lower)
    ) {
      const category =
        lower.includes('surat')
          ? 'letter'
          : lower.includes('handout')
            ? 'handout'
            : lower.includes('soal')
              ? 'exam_sheet'
              : 'general';
      const cleanedTitle = cleanQuotedOrTrailingText(
        strippedActionTrimmed.replace(
          /^(?:buat|buatkan|membuat|membuatkan|bikin|bikinkan|tambah|tambahkan|tulis|tuliskan|susun|susunkan|siapkan)\s+(?:sebuah\s+)?(?:dokumen\s+word\s*|docs\s*)?/i,
          ''
        )
      );
      const paperSize = /\bf4\b/i.test(lower)
        ? 'F4'
        : /(?:kertas|ukuran(?:\s+kertas)?)\s+letter\b/i.test(lower)
          ? 'Letter'
          : 'A4';
      const orientation = /\b(landscape|lanskap|mendatar)\b/i.test(lower) ? 'landscape' : 'portrait';
      return {
        tool: 'create_word_document',
        args: {
          title: cleanedTitle || 'Dokumen Word Bahasa Inggris',
          documentCategory: category,
          paperSize,
          orientation,
        },
      };
    }
    if (lower.includes('kurikulum') || lower.includes('capaian') || lower.includes('tujuan pembelajaran')) {
      const topicMatch = strippedActionTrimmed.match(/(?:tentang|topik|kurikulum|materi)\s+(.+)$/i);
      return {
        tool: 'create_curriculum',
        args: {
          gradeLevel: inferGradeLevel(trimmed),
          topic: cleanQuotedOrTrailingText(topicMatch?.[1] ?? strippedActionTrimmed) || 'Expressing Opinion & Agreement',
        },
      };
    }
    if (lower.includes('rpm') || lower.includes('rencana') || lower.includes('lkm') || lower.includes('modul ajar')) {
      const topicMatch = strippedActionTrimmed.match(/(?:tentang|topik|judul|materi)\s+(.+)$/i);
      const fallback = strippedActionTrimmed
        .replace(/^(?:buat|buatkan|membuat|membuatkan|bikin|susun|susunkan|siapkan)\s+(?:rpm|lkm|rencana(?:\s+ajar)?|modul(?:\s+ajar)?)(?:\s+kelas\s+[789][a-z]?)?\s*/i, '')
        .trim();
      const topic = cleanQuotedOrTrailingText(topicMatch?.[1] ?? fallback) || 'Descriptive Text in Daily Life';
      const clsMatch = trimmed.match(/kelas\s+([789][a-zA-Z])/i);
      const gl = inferGradeLevel(trimmed);
      return {
        tool: 'create_rpm',
        args: {
          topic,
          gradeLevel: gl,
          className: clsMatch?.[1]?.toUpperCase() ?? `${gl}A`,
        },
      };
    }
    if (
      lower.includes('formulir') ||
      lower.includes('forms') ||
      /\bform\b/i.test(lower) ||
      lower.includes('survei') ||
      lower.includes('lembar jawaban') ||
      /\bljk\b/i.test(lower)
    ) {
      const isAnswerSheet =
        /(?:tanpa\s+soal|hanya\s+kunci(?:\s+jawaban)?|kunci\s+jawaban(?:nya)?\s+saja|lembar\s+jawaban|\bljk\b)/i.test(
          lower
        );
      const isQuizPrompt =
        isAnswerSheet ||
        /(?:asesmen|sumatif|formatif|ulangan|ujian|kuis|\bpts\b|\bpas\b|\bsts\b|\bsas\b|\buas\b|\buts\b|pembobotan|bobot\s+nilai|kunci\s+jawaban)/i.test(
          lower
        );
      const purpose: FormPurpose = lower.includes('pendaftaran')
        ? 'registration'
        : lower.includes('absen') || lower.includes('hadir')
          ? 'attendance'
          : lower.includes('umpan balik')
            ? 'feedback'
            : isQuizPrompt
              ? 'quiz'
              : lower.includes('survei')
                ? 'survey'
                : 'general';

      const firstLineOrClause = strippedActionTrimmed
        .split(/\r?\n/)[0]
        .replace(
          /^(?:buat|buatkan|membuat|membuatkan|bikin|bikinkan|membikin|tambah|tambahkan|menambahkan|susun|susunkan|siapkan|menyiapkan)\s+(?:sebuah\s+)?(?:(?:formulir|forms?|survei|lembar\s+jawaban|\bljk\b)\s*)+(?:baru\s*)?(?:untuk\s+|tentang\s+|berjudul\s+)?/i,
          ''
        )
        .replace(
          /\s+(?:yang\s+(?:berisikan?|berisi|memuat|ada)|dengan\s+(?:opsi|pilihan|kunci|pembobotan|bobot)|tanpa\s+soal|hanya\s+kunci|pastikan\s+|kunci\s+jawaban\b|jumlah\s+soal\b|\d+\s*(?:soal|nomor|butir)\b).*$/i,
          ''
        );
      const cleanedTitle = formatFormTitleText(firstLineOrClause);
      const fallbackTitle =
        purpose === 'quiz' ? 'Lembar Jawaban Asesmen Bahasa Inggris' : 'Formulir Kelas Bahasa Inggris';

      if (purpose !== 'quiz' && !isAnswerSheet) {
        return {
          tool: 'create_form',
          args: {
            title: cleanedTitle || fallbackTitle,
            purpose,
          },
        };
      }

      const promptDirectiveSlice =
        trimmed.split(/\b(?:DAFTAR\s+HADIR|DATA\s+SISWA|KUNCI\s+JAWABAN|PEDOMAN\s+PENILAIAN)\b/i)[0] || trimmed;
      const targetClasses = parseTargetClassesFromText(promptDirectiveSlice);
      const yrMatch = promptDirectiveSlice.match(/(20\d{2})\s*[-/\s]\s*(20\d{2})/);
      const academicYearHint =
        yrMatch && Number(yrMatch[2]) === Number(yrMatch[1]) + 1 ? `${yrMatch[1]}-${yrMatch[2]}` : undefined;
      const choiceCount = /(?:a\s*(?:-|sampai|s\.?d\.?|hingga)\s*e|5\s*pilihan|lima\s*pilihan|\bpilihan\s+e\b)/i.test(
        lower
      )
        ? 5
        : 4;
      const allowedChoices = choiceCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
      const keySectionMatch = trimmed.match(/(?:kunci(?:\s+jawaban)?(?:\s*[:=]|nya\s*:?))\s*([\s\S]+)$/i);
      const parsedKeys =
        keySectionMatch && /\b\d{1,3}\s*[.):=\-|\t]\s*[A-Ea-e]\b/.test(keySectionMatch[1])
          ? parseAnswerKeyText(keySectionMatch[1], allowedChoices)
          : {};
      const maxKeyNum = Object.keys(parsedKeys).reduce((max, k) => Math.max(max, Number(k) || 0), 0);
      const countMatch = promptDirectiveSlice.match(
        /\b(\d{1,3})\s*(?:soal|nomor|butir|pertanyaan|pg|pilihan\s+ganda)\b/i
      );
      const questionCountExplicit = Boolean(countMatch || maxKeyNum > 0);
      const rawCount = countMatch ? Number(countMatch[1]) : maxKeyNum > 0 ? maxKeyNum : 40;
      const questionCount = Math.min(100, Math.max(1, rawCount));
      const totalPointsMatch = trimmed.match(/total\s*(?:nilai|skor|bobot|poin)\s*[:=]?\s*(\d{1,4})/i);
      const totalPointsTarget = totalPointsMatch ? Math.min(1000, Math.max(10, Number(totalPointsMatch[1]))) : 100;
      const includeStudentNameDropdown =
        /(?:pilih(?:an)?\s+nama|memilih\s+nama|daftar\s+nama|opsi\s+awal.*nama|\b[789][a-z]01\b)/i.test(lower) ||
        isAnswerSheet ||
        targetClasses.length > 0;

      return {
        tool: 'create_form',
        args: {
          title: cleanedTitle || fallbackTitle,
          purpose: 'quiz',
          answerSheetMode: isAnswerSheet,
          questionCount,
          questionCountExplicit,
          choiceCount,
          totalPointsTarget,
          targetClasses,
          ...(academicYearHint ? { academicYearHint } : {}),
          includeStudentNameDropdown,
          answerKeys: Object.keys(parsedKeys).length > 0 ? parsedKeys : undefined,
        },
      };
    }
    if (lower.includes('kuis') || lower.includes('ujian') || lower.includes('soal') || lower.includes('asesmen')) {
      const qCountMatch = trimmed.match(/\b(\d{1,2})\s*(?:soal|nomor|butir|pertanyaan)\b/i);
      const durMatch = trimmed.match(/\b(\d{1,3})\s*menit\b/i);
      const titlePart = strippedActionTrimmed
        .replace(
          /^(?:buat|buatkan|membuat|membuatkan|bikin|bikinkan|tambah|tambahkan|susun|siapkan)\s+(?:draf\s+)?(?:\d{1,2}\s*(?:soal|nomor|butir|pertanyaan)\s+)?(?:kuis|ujian|asesmen|soal)\s*(?:tentang\s+|mengenai\s+)?/i,
          ''
        )
        .replace(/^\d{1,2}\s*(?:soal|nomor|butir|pertanyaan)\s+(?:kuis|ujian|asesmen)?\s*(?:tentang\s+|mengenai\s+)?/i, '');
      const category = /(?:ujian|sumatif|\bpts\b|\bpas\b|\bsts\b|\bsas\b|\buas\b|\buts\b)/i.test(lower)
        ? 'formal_exam'
        : /(?:ulangan|harian)/i.test(lower)
          ? 'standard_quiz'
          : 'practice';
      return {
        tool: 'create_assessment',
        args: {
          title: cleanQuotedOrTrailingText(titlePart) || 'Kuis Latihan Bahasa Inggris',
          category,
          gradeLevel: inferGradeLevel(trimmed),
          ...(qCountMatch ? { questionCount: Math.min(30, Math.max(1, Number(qCountMatch[1]))) } : {}),
          ...(durMatch ? { durationMinutes: Math.min(360, Math.max(5, Number(durMatch[1]))) } : {}),
          ...(/tanpa\s+soal|hanya\s+kunci/i.test(lower) ? { answerSheetMode: true } : {}),
        },
      };
    }
    if (lower.includes('nilai')) {
      const scoreMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*$/);
      const score = scoreMatch ? Math.min(100, Math.max(0, Number(scoreMatch[1]))) : 85;
      const middle = strippedActionTrimmed
        .replace(/^(?:input|catat|tambah|tambahkan|buat|beri)\s+nilai\s+/i, '')
        .replace(/\s+\d+(?:\.\d+)?\s*$/, '')
        .trim();
      const parts = middle.split(/\s+(?:untuk|tugas|kuis|:|-)\s+/i);
      return {
        tool: 'create_manual_grade',
        args: {
          studentQuery: cleanQuotedOrTrailingText(parts[0] ?? middle),
          assessmentTitle: cleanQuotedOrTrailingText(parts[1] ?? 'Tugas Harian Bahasa Inggris'),
          score,
        },
      };
    }
    if (lower.includes('materi') || lower.includes('bahan ajar')) {
      const titlePart = strippedActionTrimmed.replace(
        /^(?:buat|buatkan|membuat|bikin|tambah|tambahkan|simpan|susun)\s+(?:materi|bahan\s+ajar)\s*(?:berjudul\s+|tentang\s+)?/i,
        ''
      );
      return {
        tool: 'create_material',
        args: {
          title: cleanQuotedOrTrailingText(titlePart) || 'Materi Pembelajaran Bahasa Inggris',
        },
      };
    }
  }

  // Word processor RPM update even with "simpan dokumen ..." phrasing (Tier 1)
  if (
    !lower.includes('duplikat') &&
    !lower.includes('salin') &&
    (isUpdate || /^(?:tolong\s+|coba\s+)?simpan\b/i.test(lower)) &&
    (lower.includes('mode word') ||
      lower.includes('pengolah kata') ||
      lower.includes('word processor') ||
      ((lower.includes('rpm') || lower.includes('dokumen') || lower.includes('lkm')) &&
        /\b(?:f4|a4|landscape|portrait|lanskap|potret)\b|(?:kertas|ukuran(?:\s+kertas)?)\s+letter\b/i.test(lower)))
  ) {
    const paperSize = /\bf4\b/i.test(lower)
      ? 'F4'
      : /(?:kertas|ukuran(?:\s+kertas)?)\s+letter\b/i.test(lower)
        ? 'Letter'
        : 'A4';
    const orientation = /\b(landscape|lanskap|mendatar)\b/i.test(lower) ? 'landscape' : 'portrait';
    const rpmMatch = trimmed.match(/(?:rpm|dokumen)\s+(.+?)(?:\s+(?:ke\s+mode|dengan\s+kertas|ukuran\s+kertas|kertas|isi\s+naskah|menjadi)\s+.+)?$/i);
    const htmlMatch = trimmed.match(/(?:isi\s+naskah|naskah|html|konten)\s*[:=]?\s*(.+)$/i);
    return {
      tool: 'update_rpm_word_document',
      args: {
        query: cleanQuotedOrTrailingText(rpmMatch?.[1] ?? ''),
        paperSize,
        orientation,
        richDocumentHtml: htmlMatch ? cleanQuotedOrTrailingText(htmlMatch[1]) : undefined,
      },
    };
  }

  // Update & duplicate commands (Tier 1)
  if (isUpdate) {
    if (
      (lower.includes('pindah') || lower.includes('masukkan')) &&
      (lower.includes('dokumen') ||
        lower.includes('surat') ||
        lower.includes('handout') ||
        lower.includes('notulen') ||
        lower.includes('rpm') ||
        lower.includes('lkm')) &&
      (lower.includes('folder') || lower.includes('utama'))
    ) {
      const folderMatch = trimmed.match(
        /(?:dokumen(?:\s+word)?|surat(?:\s+wali(?:\s+murid)?)?|handout|notulen|rpm|lkm)\s+(.+?)\s+ke\s+(?:dalam\s+)?folder\s+(.+)$/i
      );
      const rootMatch = trimmed.match(
        /(?:dokumen(?:\s+word)?|surat(?:\s+wali(?:\s+murid)?)?|handout|notulen|rpm|lkm)\s+(.+?)\s+ke\s+(?:folder\s+utama|luar\s+folder|root)/i
      );
      if (rootMatch) {
        return {
          tool: 'move_document_folder',
          args: {
            query: cleanQuotedOrTrailingText(rootMatch[1]),
            toRoot: true,
          },
        };
      }
      return {
        tool: 'move_document_folder',
        args: {
          query: cleanQuotedOrTrailingText(folderMatch?.[1] ?? ''),
          folderQuery: cleanQuotedOrTrailingText(folderMatch?.[2] ?? ''),
        },
      };
    }
    if (
      (lower.includes('geser') || lower.includes('pindah') || lower.includes('jadwalkan ulang')) &&
      (lower.includes('pertemuan') || lower.includes('jadwal') || lower.includes('kalender'))
    ) {
      const dates = [...trimmed.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((m) => m[1]);
      const topicMatch = trimmed.match(/(?:topik|materi)\s+(.+)$/i);
      return {
        tool: 'reschedule_calendar_slot',
        args: {
          fromDate: dates[0],
          toDate: dates[1],
          query: dates[0] ?? trimmed,
          topic: topicMatch ? cleanQuotedOrTrailingText(topicMatch[1]) : undefined,
        },
      };
    }
    if ((lower.includes('duplikat') || lower.includes('salin')) && lower.includes('rpm')) {
      const clsMatch = trimmed.match(/ke\s+kelas\s+([789][a-zA-Z0-9]{0,5})/i);
      const qMatch = trimmed.match(/rpm\s+(.+?)(?:\s+ke\s+kelas.+)?$/i);
      return {
        tool: 'duplicate_rpm',
        args: {
          query: cleanQuotedOrTrailingText(qMatch?.[1] ?? ''),
          className: clsMatch?.[1]?.toUpperCase() ?? '8B',
        },
      };
    }
    if (
      lower.includes('formulir') ||
      lower.includes('forms') ||
      /\bform\b/i.test(lower) ||
      lower.includes('lembar jawaban') ||
      /\bljk\b/i.test(lower)
    ) {
      const colonIdx = strippedActionTrimmed.indexOf(':');
      const afterColon = colonIdx >= 0 ? strippedActionTrimmed.slice(colonIdx + 1).trim() : '';
      const keySrcMatch = strippedActionTrimmed.match(/kunci(?:\s+jawaban)?(?:\s*[:=]|nya\s*:?)\s*([\s\S]+)$/i);
      const keyRaw = afterColon || keySrcMatch?.[1] || '';
      const parsedKeys = keyRaw ? parseAnswerKeyText(keyRaw) : {};
      const hasAnswerKeys = Object.keys(parsedKeys).length > 0;

      const countMatch = strippedActionTrimmed.match(/(?:menjadi|jadi|ke|=)\s*(\d{1,3})(?:\s*(?:soal|nomor|butir))?\b/i);
      const explicitSoalMatch = strippedActionTrimmed.match(/\b(\d{1,3})\s*(?:soal|nomor|butir)\b/i);
      const hasQuestionResize =
        (lower.includes('jumlah soal') || lower.includes('jumlah nomor') || /\bsoal\b/i.test(lower)) &&
        Boolean(countMatch || explicitSoalMatch);
      const questionCount = hasQuestionResize
        ? Math.min(100, Math.max(1, Number((countMatch ?? explicitSoalMatch)![1])))
        : undefined;

      const syncStudentRoster = /(?:sinkron|perbarui|muat|isi).*(?:nama|daftar\s+siswa|siswa)/i.test(lower);
      const targetClasses = parseTargetClassesFromText(trimmed);

      const titlePairMatch =
        !hasAnswerKeys && !hasQuestionResize && !syncStudentRoster
          ? strippedActionTrimmed.match(
            /(?:judul\s+)?(?:formulir|forms?|lembar\s+jawaban)\s+(.+?)\s+(?:menjadi|jadi)\s+(.+)$/i
          )
          : null;

      let rawQuery = '';
      if (titlePairMatch) {
        rawQuery = titlePairMatch[1];
      } else {
        const beforeColon = colonIdx >= 0 ? strippedActionTrimmed.slice(0, colonIdx) : strippedActionTrimmed;
        const formSliceMatch = beforeColon.match(/(?:formulir|forms?|lembar\s+jawaban|\bljk\b)\s+([\s\S]+)$/i);
        rawQuery = (formSliceMatch?.[1] ?? '')
          .replace(/\s+(?:menjadi|jadi|ke)\s+[\s\S]*$/i, '')
          .replace(/\s+kelas\s+[789][\s\S]*$/i, '')
          .replace(/^(?:jumlah\s+soal|kunci\s+jawaban|daftar\s+nama(?:\s+siswa)?|untuk)\s+/i, '');
      }

      return {
        tool: 'update_form',
        args: {
          query: cleanQuotedOrTrailingText(rawQuery),
          ...(titlePairMatch ? { title: cleanQuotedOrTrailingText(titlePairMatch[2]) } : {}),
          ...(questionCount !== undefined ? { questionCount } : {}),
          ...(hasAnswerKeys ? { answerKeys: parsedKeys } : {}),
          ...(syncStudentRoster ? { syncStudentRoster: true } : {}),
          ...(targetClasses.length > 0 ? { targetClasses } : {}),
        },
      };
    }
    if (
      (lower.includes('dokumen word') ||
        lower.includes('surat') ||
        lower.includes('handout') ||
        lower.includes('notulen') ||
        lower.includes('soal cetak')) &&
      !lower.includes('formulir') &&
      !lower.includes('forms') &&
      !/\bform\b/i.test(lower)
    ) {
      const htmlMatch = trimmed.match(/(?:isi\s+naskah|naskah|html|konten)\s*[:=]?\s*(.+)$/i);
      const docMatch = strippedActionTrimmed.match(
        /(?:dokumen(?:\s+word)?|surat(?:\s+wali(?:\s+murid)?)?|handout|notulen|soal\s+cetak)\s+(.+?)(?:\s+(?:tambahkan|ubah|ganti|isi|dengan|catatan|menjadi)\s+[\s\S]*)?$/i
      );
      const paperSize = /\bf4\b/i.test(lower)
        ? 'F4'
        : /(?:kertas|ukuran(?:\s+kertas)?)\s+letter\b/i.test(lower)
          ? 'Letter'
          : undefined;
      const orientation = /\b(landscape|lanskap|mendatar)\b/i.test(lower)
        ? 'landscape'
        : /\b(portrait|potret)\b/i.test(lower)
          ? 'portrait'
          : undefined;
      return {
        tool: 'update_rpm_word_document',
        args: {
          query: cleanQuotedOrTrailingText(docMatch?.[1] ?? ''),
          ...(paperSize ? { paperSize } : {}),
          ...(orientation ? { orientation } : {}),
          ...(htmlMatch ? { richDocumentHtml: cleanQuotedOrTrailingText(htmlMatch[1]) } : { reviseWithAi: true }),
        },
      };
    }
    if (
      (lower.includes('kuis') || lower.includes('ujian') || lower.includes('asesmen')) &&
      !lower.includes('formulir') &&
      !lower.includes('forms') &&
      !/\bform\b/i.test(lower)
    ) {
      const addMatch = strippedActionTrimmed.match(/(?:tambah(?:kan)?|sisipkan)\s+(\d{1,2})\s*(?:soal|nomor|butir)/i);
      const replaceMatch = strippedActionTrimmed.match(
        /(?:ganti|buatkan\s+ulang|ubah\s+jumlah\s+soal)\s+(?:menjadi\s+)?(\d{1,2})\s*(?:soal|nomor|butir)/i
      );
      const durMatch = strippedActionTrimmed.match(/(?:durasi|waktu)\s*(?:menjadi|jadi|ke)?\s*(\d{1,3})\s*menit/i);
      const titlePair =
        !addMatch && !replaceMatch && !durMatch
          ? strippedActionTrimmed.match(/(?:judul\s+)?(?:kuis|ujian|asesmen)\s+(.+?)\s+(?:menjadi|jadi)\s+(.+)$/i)
          : null;
      const targetAfterPrep = strippedActionTrimmed.match(/(?:ke|pada|untuk)\s+(?:kuis|ujian|asesmen)\s+(.+)$/i);
      const targetInline = strippedActionTrimmed.match(
        /(?:kuis|ujian|asesmen)\s+(.+?)(?:\s+(?:tambahkan|menjadi|durasi|waktu|dengan)\s+[\s\S]*)?$/i
      );
      const rawQuery = titlePair?.[1] ?? targetAfterPrep?.[1] ?? targetInline?.[1] ?? '';
      return {
        tool: 'update_assessment',
        args: {
          query: cleanQuotedOrTrailingText(rawQuery),
          ...(titlePair ? { title: cleanQuotedOrTrailingText(titlePair[2]) } : {}),
          ...(durMatch ? { durationMinutes: Math.min(360, Math.max(5, Number(durMatch[1]))) } : {}),
          ...(addMatch ? { addQuestionCount: Math.min(20, Math.max(1, Number(addMatch[1]))) } : {}),
          ...(replaceMatch ? { replaceQuestionCount: Math.min(30, Math.max(1, Number(replaceMatch[1]))) } : {}),
          gradeLevel: inferGradeLevel(trimmed),
        },
      };
    }
    if (lower.includes('nilai')) {
      const m = trimmed.match(/nilai\s+(.+?)\s+(?:menjadi|ke)\s+(\d+(?:\.\d+)?)/i);
      return {
        tool: 'update_grade',
        args: {
          query: cleanQuotedOrTrailingText(m?.[1] ?? trimmed),
          score: m ? Number(m[2]) : 88,
        },
      };
    }
    if (lower.includes('kelas')) {
      const m = trimmed.match(/kelas\s+(.+?)\s+(?:menjadi|ke)\s+([789][a-zA-Z0-9-]{0,12})/i);
      return {
        tool: 'update_class',
        args: {
          query: cleanQuotedOrTrailingText(m?.[1] ?? ''),
          name: cleanQuotedOrTrailingText(m?.[2] ?? '8C').toUpperCase(),
        },
      };
    }
    if (lower.includes('folder')) {
      const m = trimmed.match(/folder\s+(.+?)\s+(?:menjadi|ke)\s+(.+)$/i);
      return {
        tool: 'update_folder',
        args: {
          query: cleanQuotedOrTrailingText(m?.[1] ?? ''),
          name: cleanQuotedOrTrailingText(m?.[2] ?? 'Folder Baru'),
        },
      };
    }
    if (lower.includes('materi') || lower.includes('judul')) {
      const m = trimmed.match(/(?:judul\s+)?(?:materi|bahan\s+ajar)\s+(.+?)\s+(?:menjadi|ke)\s+(.+)$/i);
      if (m) {
        return {
          tool: 'update_material_title',
          args: {
            query: cleanQuotedOrTrailingText(m[1]),
            newTitle: cleanQuotedOrTrailingText(m[2]),
          },
        };
      }
      const fallback = trimmed.replace(/^(?:ubah|ganti|perbarui|rapikan)\s+(?:judul\s+)?(?:subjudul\s+)?(?:materi\s+)?/i, '');
      return {
        tool: 'update_material_title',
        args: {
          newTitle: cleanQuotedOrTrailingText(fallback) || trimmed.slice(0, 80),
        },
      };
    }
  }

  // Read / Overview commands (Tier 0)
  if (
    /(?:uji|tes|test|cek)\s+(?:pemulihan|restore)\s*(?:cadangan|backup)?/i.test(lower)
  ) {
    return { tool: 'verify_backup_restore', args: {} };
  }
  if (
    /(?:uji|tes|test|cek)\s+(?:kirim\s+|pengiriman\s+)?email/i.test(lower)
  ) {
    const emailMatch = trimmed.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    return { tool: 'test_email_delivery', args: emailMatch ? { recipientEmail: emailMatch[1] } : {} };
  }
  if (
    /(?:uji|tes|test|cek)\s+(?:koneksi\s+)?(?:penyimpanan|unggah\s+berkas|storage)/i.test(lower)
  ) {
    return { tool: 'test_storage_connection', args: {} };
  }
  if (
    /(?:kesiapan\s+harian|daftar\s+kesiapan|kesiapan\s+mengajar|siap\s+mengajar)/i.test(lower)
  ) {
    return { tool: 'get_workspace_launch_readiness', args: {} };
  }
  if (
    /(?:jadwal\s+pembersihan|status\s+pembersihan|status\s+cadangan|status\s+backup|cek\s+cadangan|cek\s+backup|lihat\s+cadangan|lihat\s+backup)/i.test(
      lower
    )
  ) {
    return { tool: 'get_maintenance_backup_status', args: {} };
  }
  if (
    /(?:status\s+penyimpanan|penyimpanan\s+permanen|status\s+sistem|kesiapan\s+sistem|kesiapan\s+ruang\s+kerja|mode\s+pratinjau)/i.test(
      lower
    )
  ) {
    return { tool: 'get_system_runtime_status', args: {} };
  }
  if (lower.includes('ringkas ruang kerja') || lower.includes('status ruang kerja') || lower.includes('semua fitur')) {
    return { tool: 'workspace_overview', args: {} };
  }
  if (isRead) {
    if (lower.includes('ruang live') || lower.includes('sesi live') || lower.includes('pin live') || lower.includes('pin kuis')) {
      return { tool: 'list_live_sessions', args: {} };
    }
    if (
      (lower.includes('tanggapan') || lower.includes('kiriman') || lower.includes('pendaftar') || lower.includes('responden')) &&
      (lower.includes('formulir') || lower.includes('form') || lower.includes('pendaftaran') || lower.includes('survei'))
    ) {
      const m = trimmed.match(/(?:formulir|form)\s+(.+)$/i);
      const qClean = cleanQuotedOrTrailingText((m?.[1] ?? '').replace(/^(?:masuk|siswa|terbaru|aktif)\b/i, ''));
      return { tool: 'list_form_submissions', args: { query: qClean } };
    }
    if (
      lower.includes('koreksi foto') ||
      lower.includes('koreksi suara') ||
      lower.includes('antrean koreksi') ||
      lower.includes('transkrip suara') ||
      lower.includes('lembar foto') ||
      /\b(?:ocr|stt)\b/i.test(lower)
    ) {
      const wantsVoice = lower.includes('suara') || /\bstt\b/i.test(lower);
      const wantsPhoto = lower.includes('foto') || /\bocr\b/i.test(lower);
      return {
        tool: 'list_grading_jobs',
        args: {
          jobType: wantsVoice && !wantsPhoto ? 'stt_voice' : wantsPhoto && !wantsVoice ? 'ocr_photo' : undefined,
        },
      };
    }
    if (
      (lower.includes('template') || lower.includes('contoh format') || lower.includes('referensi format')) &&
      (lower.includes('rpm') || lower.includes('rencana ajar') || lower.includes('modul ajar'))
    ) {
      return { tool: 'list_rpm_templates', args: {} };
    }
    if ((lower.includes('versi') || lower.includes('riwayat') || lower.includes('salinan')) && (lower.includes('rpm') || lower.includes('rencana ajar'))) {
      const m = trimmed.match(/(?:rpm|rencana\s+ajar)\s+(.+)$/i);
      return { tool: 'list_rpm_versions', args: { query: cleanQuotedOrTrailingText(m?.[1] ?? '') } };
    }
    if (lower.includes('kalender') || lower.includes('jadwal') || lower.includes('kaldik') || lower.includes('libur')) {
      return { tool: 'list_academic_calendars', args: {} };
    }
    if (
      lower.includes('dokumen word') ||
      lower.includes('surat') ||
      lower.includes('notulen') ||
      lower.includes('handout')
    ) {
      return { tool: 'list_word_documents', args: { search: trimmed } };
    }
    if (lower.includes('tahun ajaran')) return { tool: 'list_academic_years', args: {} };
    if (lower.includes('kelas')) return { tool: 'list_classes', args: {} };
    if (lower.includes('siswa') || lower.includes('murid')) return { tool: 'list_students', args: { search: trimmed } };
    if (lower.includes('pengumuman')) return { tool: 'list_announcements', args: {} };
    if (lower.includes('formulir') || lower.includes('form')) return { tool: 'list_forms', args: {} };
    if (lower.includes('kurikulum') || lower.includes('cp')) return { tool: 'list_curriculum', args: {} };
    if (lower.includes('rpm') || lower.includes('lkm')) return { tool: 'list_rpms', args: { search: trimmed } };
    if (lower.includes('kuis') || lower.includes('ujian')) return { tool: 'list_assessments', args: {} };
    if (lower.includes('nilai')) return { tool: 'list_grades', args: {} };
    if (lower.includes('sampah')) return { tool: 'list_trash', args: {} };
    if (lower.includes('folder')) return { tool: 'list_folders', args: {} };
  }

  if (
    hasAttachments ||
    /\b(?:materi|bahan\s+ajar|modul|file|berkas|dokumen|pdf|ppt|slide|cari|carikan|temukan|ringkas|ringkasan|daftar|lihat|tampilkan|perpustakaan|reading|worksheet)\b/i.test(
      lower
    )
  ) {
    return { tool: 'list_materials', args: { search: trimmed } };
  }

  return { tool: 'general_chat', args: {} };
}

export async function executeTier0Tool(params: {
  store: WorkspaceStore;
  cache?: AdapterRegistry['cache'];
  storage?: AdapterRegistry['storage'];
  email?: AdapterRegistry['email'];
  env?: AppEnv;
  workspaceId: string;
  actorId?: string | null;
  toolName: string;
  args: Record<string, unknown>;
  message: string;
  attachmentSummary: string;
  attachmentContext?: string;
  attachmentMediaCount?: number;
}): Promise<Tier0Outcome> {
  const {
    store,
    cache,
    storage,
    email,
    env,
    workspaceId,
    actorId,
    toolName,
    args,
    message,
    attachmentSummary,
    attachmentContext,
    attachmentMediaCount,
  } = params;

  switch (toolName) {
    case 'workspace_overview': {
      const [mats, rpms, forms, asses, students, classes, cals, grades, trash] = await Promise.all([
        store.listAccessibleMaterials({ workspaceId, role: 'owner', enrolledClassIds: [] }),
        store.listActiveRpms(workspaceId),
        store.listActiveForms(workspaceId),
        store.listActiveAssessments(workspaceId),
        store.listActiveStudents(workspaceId),
        store.listActiveClasses(workspaceId),
        store.listAcademicCalendars(workspaceId),
        store.listGrades(workspaceId),
        store.listTrashRecords(workspaceId),
      ]);
      const pendingGrades = grades.filter((g) => g.status === 'auto_draft' || g.status === 'ai_draft' || g.status === 'needs_review').length;
      return {
        toolName,
        materialsCount: mats.length,
        actionRoute: '/teacher/dashboard',
        reply: sanitizeCopilotMarkdown(
          `Ringkasan Ruang Kerja Ibu Uus: ${classes.length} kelas aktif, ${students.length} siswa, ${mats.length} bahan ajar, ${rpms.length} RPM, ${cals.length} kalender akademik, ${forms.length} formulir, ${asses.length} kuis/ujian, ${pendingGrades} nilai menunggu tinjauan, serta ${trash.length} item di Tempat Sampah.${attachmentSummary}`
        ),
      };
    }
    case 'list_classes': {
      const classes = await store.listActiveClasses(workspaceId);
      const list = classes.map((c) => `${c.name} (Tingkat ${c.gradeLevel})`).join(', ');
      return {
        toolName,
        materialsCount: classes.length,
        actionRoute: '/teacher/students',
        reply: sanitizeCopilotMarkdown(
          classes.length > 0 ? `Daftar Kelas Aktif (${classes.length}): ${list}.` : 'Belum ada kelas aktif saat ini.'
        ),
      };
    }
    case 'list_academic_years': {
      const years = await store.listAcademicYears(workspaceId);
      const list = years.map((y) => `${y.label} Semester ${y.semester}${y.isActive ? ' (Aktif)' : ''}`).join(', ');
      return {
        toolName,
        materialsCount: years.length,
        actionRoute: '/teacher/students',
        reply: sanitizeCopilotMarkdown(years.length > 0 ? `Tahun Ajaran: ${list}.` : 'Belum ada tahun ajaran.'),
      };
    }
    case 'list_students': {
      const students = await store.listActiveStudents(workspaceId);
      const sample = students.slice(0, 8).map((s) => `${s.fullName} (NIS ${s.studentCode})`).join(', ');
      return {
        toolName,
        materialsCount: students.length,
        actionRoute: '/teacher/students',
        reply: sanitizeCopilotMarkdown(
          students.length > 0
            ? `Terdapat ${students.length} siswa aktif, antara lain: ${sample}.`
            : 'Belum ada siswa terdaftar.'
        ),
      };
    }
    case 'list_announcements': {
      const anns = await store.listAccessibleAnnouncements({ workspaceId, role: 'owner', enrolledClassIds: [] });
      const sample = anns.slice(0, 5).map((a) => `"${a.title}"`).join(', ');
      return {
        toolName,
        materialsCount: anns.length,
        actionRoute: '/teacher/students',
        reply: sanitizeCopilotMarkdown(anns.length > 0 ? `Pengumuman Aktif (${anns.length}): ${sample}.` : 'Belum ada pengumuman aktif.'),
      };
    }
    case 'list_folders': {
      const folders = await store.listActiveFolders(workspaceId);
      const sample = folders.slice(0, 8).map((f) => `${f.name} (${f.scope})`).join(', ');
      return {
        toolName,
        materialsCount: folders.length,
        actionRoute: '/teacher/materials',
        reply: sanitizeCopilotMarkdown(folders.length > 0 ? `Folder Aktif (${folders.length}): ${sample}.` : 'Belum ada folder.'),
      };
    }
    case 'list_forms': {
      const forms = await store.listActiveForms(workspaceId);
      const sample = forms.slice(0, 6).map((f) => `"${f.title}"`).join(', ');
      return {
        toolName,
        materialsCount: forms.length,
        actionRoute: '/teacher/forms',
        reply: sanitizeCopilotMarkdown(forms.length > 0 ? `Formulir Aktif (${forms.length}): ${sample}.` : 'Belum ada formulir.'),
      };
    }
    case 'list_form_submissions': {
      const forms = await store.listActiveForms(workspaceId);
      const matchedForm =
        typeof args.formId === 'string' || (typeof args.query === 'string' && args.query.trim())
          ? findBestByNameOrId(forms, args.formId, args.query, (f) => f.id, (f) => f.title)
          : null;
      const targetForms = matchedForm ? [matchedForm] : forms;
      const submissions: Array<{
        id: string;
        formId: string;
        formTitle: string;
        respondent: string;
        approvalStatus: string;
        submittedAt: string;
      }> = [];
      for (const form of targetForms) {
        const subs = await store.listFormSubmissions(workspaceId, form.id);
        for (const sub of subs) {
          submissions.push({
            id: sub.id,
            formId: form.id,
            formTitle: form.title,
            respondent: extractSubmissionRespondentLabel(sub.answersJson, sub.id),
            approvalStatus: sub.approvalStatus,
            submittedAt: sub.createdAt.toISOString(),
          });
        }
      }
      const pendingCount = submissions.filter((s) => s.approvalStatus === 'pending').length;
      const approvedCount = submissions.filter((s) => s.approvalStatus === 'approved').length;
      const rejectedCount = submissions.filter((s) => s.approvalStatus === 'rejected').length;
      const statusLabel = (status: string) =>
        status === 'approved' ? 'Disetujui' : status === 'rejected' ? 'Ditolak' : 'Menunggu';
      const sample = submissions
        .slice(0, 5)
        .map((s) => `"${s.formTitle}" dari ${s.respondent} (${statusLabel(s.approvalStatus)})`)
        .join('; ');
      return {
        toolName,
        materialsCount: submissions.length,
        actionRoute: '/teacher/forms',
        data: { submissions },
        reply: sanitizeCopilotMarkdown(
          submissions.length > 0
            ? `Tanggapan Formulir (${submissions.length} kiriman: ${pendingCount} menunggu, ${approvedCount} disetujui, ${rejectedCount} ditolak): ${sample}.`
            : 'Belum ada tanggapan formulir yang masuk.'
        ),
      };
    }
    case 'list_curriculum': {
      const cur = await store.listActiveCurriculum(workspaceId);
      const sample = cur.slice(0, 5).map((c) => `${c.topic} (Kelas ${c.gradeLevel})`).join(', ');
      return {
        toolName,
        materialsCount: cur.length,
        actionRoute: '/teacher/rpm',
        reply: sanitizeCopilotMarkdown(cur.length > 0 ? `Bank CP & TP (${cur.length} topik): ${sample}.` : 'Belum ada topik kurikulum.'),
      };
    }
    case 'list_rpm_templates': {
      const templates = await store.listRpmTemplates(workspaceId);
      const sample = templates.slice(0, 6).map((t) => `"${t.name}"`).join(', ');
      return {
        toolName,
        materialsCount: templates.length,
        actionRoute: '/teacher/rpm',
        data: { templates },
        reply: sanitizeCopilotMarkdown(
          templates.length > 0
            ? `Pilihan Format Template RPM (${templates.length}): ${sample}.`
            : 'Belum ada template RPM tersimpan.'
        ),
      };
    }
    case 'list_rpms': {
      const rpms = await store.listActiveRpms(workspaceId);
      const sample = rpms.slice(0, 6).map((r) => `"${r.title}"`).join(', ');
      return {
        toolName,
        materialsCount: rpms.length,
        actionRoute: '/teacher/rpm',
        reply: sanitizeCopilotMarkdown(rpms.length > 0 ? `Dokumen RPM Tersimpan (${rpms.length}): ${sample}.` : 'Belum ada dokumen RPM.'),
      };
    }
    case 'list_rpm_versions': {
      const rpms = await store.listActiveRpms(workspaceId);
      const target = findBestByNameOrId(rpms, args.rpmId, args.query ?? args.search, (r) => r.id, (r) => r.title) ?? rpms[0] ?? null;
      if (!target) {
        return {
          toolName,
          materialsCount: 0,
          actionRoute: '/teacher/rpm',
          reply: 'Belum ada dokumen RPM aktif yang memiliki riwayat versi.',
        };
      }
      const versions = await store.listRpmVersions(workspaceId, target.id);
      const sample = versions
        .slice(0, 5)
        .map((v) => `v${v.versionNumber} (${v.changeSummary || v.titleSnapshot})`)
        .join('; ');
      return {
        toolName,
        materialsCount: versions.length,
        actionRoute: '/teacher/rpm',
        data: { rpmId: target.id, versions },
        reply: sanitizeCopilotMarkdown(
          versions.length > 0
            ? `Riwayat versi RPM "${target.title}" (${versions.length} salinan): ${sample}.`
            : `RPM "${target.title}" belum memiliki salinan versi tambahan.`
        ),
      };
    }
    case 'list_word_documents': {
      const allDocs = await store.listActiveRpms(workspaceId);
      const wordDocs = allDocs.filter(
        (d) =>
          d.content.editorMode === 'word_processor' ||
          (d.content.richDocumentMeta?.documentCategory && d.content.richDocumentMeta.documentCategory !== 'rpm')
      );
      const listToShow = wordDocs.length > 0 ? wordDocs : allDocs;
      const sample = listToShow.slice(0, 6).map((d) => `"${d.title}"`).join(', ');
      return {
        toolName,
        materialsCount: wordDocs.length,
        actionRoute: '/teacher/word',
        reply: sanitizeCopilotMarkdown(
          wordDocs.length > 0
            ? `Terdapat ${wordDocs.length} dokumen dalam Mode Pengolah Kata: ${sample}.`
            : `Belum ada dokumen khusus Mode Word; terdapat ${allDocs.length} dokumen RPM yang bisa dibuka di menu Dokumen Word.`
        ),
      };
    }
    case 'list_academic_calendars': {
      const cals = await store.listAcademicCalendars(workspaceId);
      const first = cals[0];
      return {
        toolName,
        materialsCount: cals.length,
        actionRoute: '/teacher/rpm',
        reply: sanitizeCopilotMarkdown(
          first
            ? `Kalender Akademik aktif: "${first.title}" dengan ${first.scheduleEntries.length} jadwal pertemuan (2x/minggu) dan ${first.events.length} agenda/hari libur.`
            : 'Belum ada kalender akademik tersimpan.'
        ),
      };
    }
    case 'list_assessments': {
      const list = await store.listActiveAssessments(workspaceId);
      const sample = list.slice(0, 6).map((a) => `"${a.title}"`).join(', ');
      return {
        toolName,
        materialsCount: list.length,
        actionRoute: '/teacher/assessments',
        reply: sanitizeCopilotMarkdown(list.length > 0 ? `Paket Kuis & Ujian (${list.length}): ${sample}.` : 'Belum ada kuis atau ujian.'),
      };
    }
    case 'list_live_sessions': {
      const sessions = await store.listLiveSessions(workspaceId);
      const statusLabel = (s: string, locked: boolean) => {
        const base = s === 'active' ? 'Aktif' : s === 'paused' ? 'Dijeda' : s === 'ended' ? 'Selesai' : 'Menunggu';
        return locked ? `${base}, Terkunci` : base;
      };
      const sample = sessions
        .slice(0, 5)
        .map((s) => `PIN ${s.roomPin} (${statusLabel(s.status, s.isLocked)})`)
        .join(', ');
      return {
        toolName,
        materialsCount: sessions.length,
        actionRoute: '/teacher/assessments',
        data: { sessions },
        reply: sanitizeCopilotMarkdown(
          sessions.length > 0
            ? `Terdapat ${sessions.length} ruang kuis live: ${sample}.`
            : 'Belum ada ruang kuis live yang dibuat.'
        ),
      };
    }
    case 'list_grades': {
      const grades = await store.listGrades(workspaceId);
      const pending = grades.filter((g) => g.status === 'auto_draft' || g.status === 'ai_draft' || g.status === 'needs_review');
      return {
        toolName,
        materialsCount: grades.length,
        actionRoute: '/teacher/grades',
        reply: sanitizeCopilotMarkdown(
          `Daftar Nilai memuat ${grades.length} entri nilai (${pending.length} nilai menunggu pemeriksaan Ibu).`
        ),
      };
    }
    case 'list_grading_jobs': {
      const jobType = args.jobType === 'ocr_photo' || args.jobType === 'stt_voice' ? args.jobType : undefined;
      const jobs = await store.listGradingJobs(workspaceId, jobType);
      const photoCount = jobs.filter((j) => j.jobType === 'ocr_photo').length;
      const voiceCount = jobs.filter((j) => j.jobType === 'stt_voice').length;
      const finalizedCount = jobs.filter((j) => j.finalizedAt !== null || j.status === 'finalized').length;
      const waitingCount = jobs.length - finalizedCount;
      return {
        toolName,
        materialsCount: jobs.length,
        actionRoute: '/teacher/grades',
        data: { jobs },
        reply: sanitizeCopilotMarkdown(
          jobs.length > 0
            ? `Antrean Koreksi Foto & Suara memuat ${jobs.length} tugas (${photoCount} koreksi foto jawaban, ${voiceCount} koreksi rekaman suara; ${waitingCount} menunggu pemeriksaan, ${finalizedCount} selesai).`
            : 'Belum ada antrean koreksi foto jawaban maupun rekaman suara siswa.'
        ),
      };
    }
    case 'list_trash': {
      const trash = await store.listTrashRecords(workspaceId);
      const sample = trash.slice(0, 5).map((t) => t.entityTitleSnapshot || t.entityId).join(', ');
      return {
        toolName,
        materialsCount: trash.length,
        actionRoute: '/teacher/trash',
        reply: sanitizeCopilotMarkdown(
          trash.length > 0 ? `Tempat Sampah berisi ${trash.length} item: ${sample}.` : 'Tempat Sampah saat ini kosong.'
        ),
      };
    }
    case 'list_ai_sessions': {
      const sessions = await listAiChatSessions(cache, workspaceId, store);
      const sample = sessions.slice(0, 8).map((s) => `${s.title} (${s.messages.length} pesan)`).join(', ');
      return {
        toolName,
        materialsCount: sessions.length,
        actionRoute: '/teacher/dashboard',
        reply: sanitizeCopilotMarkdown(
          sessions.length > 0
            ? `Terdapat ${sessions.length} sesi obrolan tersimpan: ${sample}.${attachmentSummary}`
            : `Belum ada sesi obrolan tambahan tersimpan di server.${attachmentSummary}`
        ),
        data: { sessions },
      };
    }
    case 'get_system_runtime_status': {
      const providers = await store.listAiProviderConfigs(workspaceId);
      const databasePersistent = env?.STORE_DRIVER === 'postgres';
      const storageCloud = env?.STORAGE_DRIVER === 's3';
      const dbLabel = databasePersistent ? 'Tersimpan Permanen' : 'Mode Pratinjau (Data Sementara)';
      const fileLabel = storageCloud ? 'Penyimpanan Awan Aktif' : 'Penyimpanan Sementara';
      const aiLabel =
        providers.length > 0
          ? `Terhubung ke ${providers[0].provider} (${providers.length} layanan pribadi)`
          : 'Mode Standar Sekolah';
      return {
        toolName,
        materialsCount: providers.length,
        actionRoute: '/teacher/settings',
        reply: sanitizeCopilotMarkdown(
          `Status sistem ruang kerja saat ini: Penyimpanan Data Kelas: ${dbLabel}. Penyimpanan Berkas Materi: ${fileLabel}. Layanan Asisten AI: ${aiLabel}.${attachmentSummary}`
        ),
        data: {
          databaseMode: databasePersistent ? 'persistent' : 'preview_memory',
          fileStorageMode: storageCloud ? 'cloud_s3' : 'preview_memory',
          aiMode: providers.length > 0 ? 'personal_connected' : 'school_default',
          aiProviderCount: providers.length,
        },
      };
    }
    case 'get_maintenance_backup_status': {
      const [lastMaintenance, backups] = await Promise.all([
        store.getSystemSetting<MaintenanceRunSummary>(workspaceId, MAINTENANCE_STATUS_SETTING_KEY),
        store.listBackupRuns(5),
      ]);
      const maintDesc = lastMaintenance
        ? `Pembersihan otomatis terakhir (${lastMaintenance.ranAt}) membersihkan ${lastMaintenance.trashedPurgedCount} item Tempat Sampah kedaluwarsa dan ${lastMaintenance.artifactsPurgedCount} berkas foto/suara lama.`
        : 'Jadwal pembersihan otomatis berjalan setiap hari pukul 02.00 WIB (belum ada catatan eksekusi terbaru).';
      const latestBackup = backups[0];
      const backupDesc = latestBackup
        ? `Cadangan terakhir tersimpan pada ${latestBackup.startedAt.toISOString()} (${latestBackup.sizeBytes ?? 0} byte, status ${latestBackup.status}).`
        : 'Belum ada salinan cadangan manual yang tercatat.';
      return {
        toolName,
        materialsCount: backups.length,
        actionRoute: '/teacher/settings',
        reply: sanitizeCopilotMarkdown(`${maintDesc} ${backupDesc}${attachmentSummary}`),
        data: { lastMaintenance, latestBackup, backupCount: backups.length },
      };
    }
    case 'get_workspace_launch_readiness': {
      const [years, classes, students, materials, rpms, assessments, grades, providers, backups, lastMaintenance] =
        await Promise.all([
          store.listAcademicYears(workspaceId),
          store.listActiveClasses(workspaceId),
          store.listActiveStudents(workspaceId),
          store.listAccessibleMaterials({ workspaceId, role: 'owner', enrolledClassIds: [] }),
          store.listActiveRpms(workspaceId),
          store.listActiveAssessments(workspaceId),
          store.listGrades(workspaceId),
          store.listAiProviderConfigs(workspaceId),
          store.listBackupRuns(3),
          store.getSystemSetting<MaintenanceRunSummary>(workspaceId, MAINTENANCE_STATUS_SETTING_KEY),
        ]);
      const checks = [
        years.some((y) => y.isActive) && classes.length > 0,
        students.some((s) => s.accountStatus === 'active'),
        materials.some((m) => m.visibility === 'public'),
        rpms.length > 0,
        assessments.some((a) => a.status === 'published'),
        grades.length > 0,
        providers.length > 0,
        backups.length > 0 || Boolean(lastMaintenance),
      ];
      const doneCount = checks.filter(Boolean).length;
      return {
        toolName,
        materialsCount: doneCount,
        actionRoute: '/teacher/settings',
        reply: sanitizeCopilotMarkdown(
          `Daftar Kesiapan Mengajar Harian: ${doneCount} dari ${checks.length} pos utama sudah siap (${classes.length} kelas aktif, ${students.length} siswa, ${materials.filter((m) => m.visibility === 'public').length} materi publik, ${rpms.length} RPM, ${grades.length} nilai).${attachmentSummary}`
        ),
        data: { doneCount, totalCount: checks.length, classesCount: classes.length, studentsCount: students.length },
      };
    }
    case 'test_storage_connection': {
      const probe = (await storage?.checkStorageHealth?.()) ?? {
        ok: true,
        statusCode: 200,
        detail: 'Penyimpanan berkas aktif.',
      };
      return {
        toolName,
        materialsCount: probe.ok ? 1 : 0,
        actionRoute: '/teacher/settings',
        reply: sanitizeCopilotMarkdown(
          probe.ok
            ? `Hasil uji koneksi penyimpanan berkas: Terhubung lancar (${probe.detail}).${attachmentSummary}`
            : `Hasil uji koneksi penyimpanan berkas: Belum tersambung (${probe.detail}).${attachmentSummary}`
        ),
        data: { probe },
      };
    }
    case 'verify_backup_restore': {
      if (!env || !storage) {
        return {
          toolName,
          materialsCount: 0,
          actionRoute: '/teacher/settings',
          reply: 'Uji pemulihan memerlukan koneksi penyimpanan aktif.',
        };
      }
      try {
        const res = await verifyBackupRestoreDrill({
          env,
          store,
          adapters: { storage } as AdapterRegistry,
          workspaceId,
          backupId: typeof args.backupId === 'string' ? args.backupId : undefined,
          actorId: actorId ?? null,
          triggerSource: 'ai_copilot',
        });
        return {
          toolName,
          materialsCount: res.verified ? 1 : 0,
          actionRoute: '/teacher/settings',
          reply: sanitizeCopilotMarkdown(`${res.detail}${attachmentSummary}`),
          data: { ...res },
        };
      } catch (err) {
        return {
          toolName,
          materialsCount: 0,
          actionRoute: '/teacher/settings',
          reply: sanitizeCopilotMarkdown(
            `Uji pemulihan cadangan belum berhasil (${err instanceof Error ? err.message : 'BACKUP_NOT_FOUND'}). Pastikan sudah ada minimal 1 cadangan tersimpan.`
          ),
        };
      }
    }
    case 'test_email_delivery': {
      const ownerUser = actorId ? await store.findUserById(actorId) : null;
      const requestedRecipient =
        typeof args.recipientEmail === 'string' &&
          args.recipientEmail.trim().length <= 160 &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.recipientEmail.trim())
          ? args.recipientEmail.trim()
          : '';
      const recipient = requestedRecipient || ownerUser?.email || 'uus@uussrir.my.id';
      try {
        const sent = email
          ? await email.send({
            to: recipient,
            subject: 'Uji Pengiriman Email - Uus Teaching Workspace',
            text: 'Pengiriman notifikasi email dari Uus Teaching Workspace berfungsi normal.',
            html: '<p>Pengiriman notifikasi email dari <strong>Uus Teaching Workspace</strong> berfungsi normal.</p>',
          })
          : { messageId: 'preview-local' };
        return {
          toolName,
          materialsCount: 1,
          actionRoute: '/teacher/settings',
          reply: sanitizeCopilotMarkdown(
            `Uji pengiriman email selesai (${env?.EMAIL_DRIVER === 'memory' ? `mode pratinjau ke ${recipient}` : `terkirim ke ${recipient}`}, ID: ${sent.messageId}).${attachmentSummary}`
          ),
          data: { ok: true, recipient, messageId: sent.messageId },
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'email_failed';
        return {
          toolName,
          materialsCount: 0,
          actionRoute: '/teacher/settings',
          reply: sanitizeCopilotMarkdown(
            `Uji pengiriman email ke ${recipient} belum berhasil. Pastikan alamat pengirim sudah terverifikasi pada layanan email sekolah.${attachmentSummary}`
          ),
          data: { ok: false, recipient, error: reason },
        };
      }
    }
    case 'general_chat': {
      const cleaned = sanitizeCopilotMarkdown(message).trim();
      const lowerMsg = cleaned.toLowerCase();
      const cleanAttText = attachmentContext ? sanitizeCopilotMarkdown(attachmentContext).trim() : '';
      let naturalReply: string;

      if (cleanAttText) {
        const excerpt = cleanAttText.length > 900 ? `${cleanAttText.slice(0, 900)}...` : cleanAttText;
        naturalReply =
          `Lampiran sudah terbaca oleh sistem.${attachmentSummary}\n\n` +
          `Cuplikan isi berkas (data identitas siswa otomatis disamarkan):\n${excerpt}\n\n` +
          'Ibu bisa langsung menulis perintah lanjutan dari file ini, misalnya "Buatkan 5 soal kuis dari lampiran ini", "Buatkan RPM dari file ini", atau aktifkan kunci AI pribadi di Pengaturan Akun untuk tanya-jawab lebih mendalam.';
      } else if ((attachmentMediaCount ?? 0) > 0) {
        naturalReply =
          `Lampiran media sudah diterima dengan aman.${attachmentSummary}\n\n` +
          'Saat ini mode standar sekolah belum memiliki pembaca visual/audio langsung. Agar Asisten bisa membaca isi foto, PDF hasil pindai, atau audio secara utuh, pastikan kunci layanan AI pribadi Ibu (misalnya Gemini) aktif di Pengaturan Akun.';
      } else if (
        cleaned.length <= 40 &&
        /\b(?:halo|hallo|hai|hi|hello|assalamualaikum|selamat\s+(?:pagi|siang|sore|malam)|pagi|siang|sore|malam|permisi|apa\s+kabar)\b/i.test(
          lowerMsg
        )
      ) {
        naturalReply =
          'Halo Ibu Uus! Kabar baik semoga ya Bu. Ada yang ingin disiapkan hari ini, misalnya materi Bahasa Inggris, draf RPM, soal kuis, atau sekadar mengecek kelas dan jadwal? Silakan tulis saja seperti biasa.';
      } else if (
        /^(?:terima\s+kasih|makasih|makasi|thanks|thank\s+you|oke|ok|baik|sip|siap|mantap|noted)[!.\s]*$/i.test(
          lowerMsg
        )
      ) {
        naturalReply =
          'Sama-sama, Ibu Uus! Kalau ada bahan ajar, soal kuis, atau jadwal kelas yang ingin disiapkan lagi, tinggal tulis di sini ya.';
      } else if (
        /(?:bisa\s+bantu\s+apa|apa\s+saja|fitur\s+apa|cara\s+pakai|kamu\s+siapa|siapa\s+kamu)/i.test(
          lowerMsg
        )
      ) {
        naturalReply =
          'Saya Asisten Mengajar pribadi Ibu Uus. Saya bisa membantu mencari atau membuat bahan ajar, menyusun draf RPM dan Dokumen Word, menyiapkan kuis live, mengecek kelas, siswa, formulir, nilai, jadwal kalender, serta berdiskusi materi Bahasa Inggris SMP. Ibu mau mulai dari mana?';
      } else {
        naturalReply =
          `Siap, Ibu Uus. Untuk membahas "${cleaned.slice(0, 80)}" secara bebas atau berdiskusi materi Bahasa Inggris, pastikan salah satu kunci layanan AI pribadi Ibu di Pengaturan Akun sudah berstatus aktif (Uji Koneksi berhasil).\n\n` +
          'Sementara ini dalam mode standar sekolah, saya tetap bisa langsung membantu pekerjaan di ruang kerja Ibu, misalnya mencari bahan ajar, mengecek daftar siswa dan nilai, menyusun draf RPM, atau membuka ruang kuis kelas.';
      }

      return {
        toolName: 'general_chat',
        materialsCount: 0,
        actionRoute: undefined,
        reply: sanitizeCopilotMarkdown(naturalReply),
      };
    }
    case 'list_materials':
    default: {
      const searchSeed = String(args.search ?? message ?? '').trim().slice(0, 80) || 'materi';
      const mats = await store.listAccessibleMaterials({
        workspaceId,
        role: 'owner',
        enrolledClassIds: [],
        search: searchSeed,
      });
      const sanitizedQuery = sanitizeCopilotMarkdown(message || searchSeed || 'lampiran');
      return {
        toolName: 'list_materials',
        materialsCount: mats.length,
        actionRoute: '/teacher/materials',
        reply: `Ringkasan Asisten Mengajar: ditemukan ${mats.length} materi aktif terkait "${sanitizedQuery}".${attachmentSummary}`,
      };
    }
  }
}

async function buildStudentDropdownOptions(
  store: WorkspaceStore,
  workspaceId: string,
  targetClasses: string[]
): Promise<{
  options: string[];
  populatedClasses: string[];
  placeholderClasses: string[];
  realStudentCount: number;
}> {
  const allClasses = await store.listActiveClasses(workspaceId);
  const normalizeCode = (raw: string) => raw.replace(/^kelas\s+/i, '').trim().toUpperCase();
  const options: string[] = [];
  const populatedClasses: string[] = [];
  const placeholderClasses: string[] = [];
  let realStudentCount = 0;

  if (targetClasses.length > 0) {
    for (const clsCode of targetClasses) {
      const code = normalizeCode(clsCode);
      const clsMatch = allClasses.find((c) => normalizeCode(c.name) === code);
      if (clsMatch) {
        const roster = (await store.listClassRoster(workspaceId, clsMatch.id))
          .filter((r) => !r.student.deletedAt && r.enrollment.status === 'active')
          .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName, 'id'));
        if (roster.length > 0) {
          populatedClasses.push(code);
          roster.forEach((entry, idx) => {
            const serial = `${code}${String(idx + 1).padStart(2, '0')}`;
            options.push(`${serial} ${entry.student.fullName.trim().toUpperCase()}`);
          });
          realStudentCount += roster.length;
          continue;
        }
      }
      placeholderClasses.push(code);
      options.push(`${code}01 NAMA PANJANG`);
      options.push(`${code}02 NAMA PANJANG`);
    }
    return {
      options: options.slice(0, 500),
      populatedClasses,
      placeholderClasses,
      realStudentCount,
    };
  }

  const sortedClasses = [...allClasses].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  for (const cls of sortedClasses) {
    const code = normalizeCode(cls.name);
    const roster = (await store.listClassRoster(workspaceId, cls.id))
      .filter((r) => !r.student.deletedAt && r.enrollment.status === 'active')
      .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName, 'id'));
    if (roster.length > 0) {
      populatedClasses.push(code);
      roster.forEach((entry, idx) => {
        const serial = `${code}${String(idx + 1).padStart(2, '0')}`;
        options.push(`${serial} ${entry.student.fullName.trim().toUpperCase()}`);
      });
      realStudentCount += roster.length;
    }
  }

  if (options.length === 0) {
    placeholderClasses.push('8A');
    options.push('8A01 NAMA PANJANG');
    options.push('8A02 NAMA PANJANG');
  }

  return {
    options: options.slice(0, 500),
    populatedClasses,
    placeholderClasses,
    realStudentCount,
  };
}

function normalizeAnswerKeyMap(rawKeys: unknown): Map<number, string> {
  const keyMap = new Map<number, string>();
  if (typeof rawKeys === 'string') {
    const parsed = parseAnswerKeyText(rawKeys);
    for (const [k, v] of Object.entries(parsed)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx > 0 && v) keyMap.set(idx, v);
    }
    return keyMap;
  }
  if (rawKeys && typeof rawKeys === 'object') {
    for (const [k, v] of Object.entries(rawKeys as Record<string, unknown>)) {
      const idx = Number(k);
      const val = String(v ?? '').trim().toUpperCase();
      if (Number.isInteger(idx) && idx > 0 && val) {
        keyMap.set(idx, val);
      }
    }
  }
  return keyMap;
}

export async function executeTier1Tool(params: {
  store: WorkspaceStore;
  cache?: AdapterRegistry['cache'];
  adapters?: AdapterRegistry;
  env?: AppEnv;
  workspaceId: string;
  actorId: string;
  toolName: string;
  args: Record<string, unknown>;
  userMessage?: string;
  isExplicitToolCall?: boolean;
  attachmentContext?: string;
  attachmentMediaParts?: ByokMediaPart[];
  attachmentFileIds?: string[];
  attachmentRosters?: ParsedClassRosterSection[];
  attachmentBlueprint?: ParsedAssessmentBlueprint | null;
}): Promise<TierExecutionOutcome> {
  const {
    store,
    cache,
    adapters,
    env,
    workspaceId,
    actorId,
    toolName,
    args,
    userMessage,
    isExplicitToolCall,
    attachmentContext,
    attachmentMediaParts,
    attachmentFileIds,
    attachmentRosters,
    attachmentBlueprint,
  } = params;

  const logMutationAudit = async (action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) => {
    await store.appendAuditLog({
      workspaceId,
      actorType: 'ai_class_b',
      actorId,
      action,
      resourceType,
      resourceId,
      metadata,
    });
  };

  if (toolName === 'create_material') {
    const title = String(args.title ?? 'Materi Bahasa Inggris Baru').trim().slice(0, 180);
    const subject = String(args.subject ?? 'Bahasa Inggris');
    let description = String(args.description ?? 'Disusun melalui Asisten Mengajar.');
    let contentText = String(args.contentText ?? `Ringkasan materi pembelajaran untuk topik ${title}.`);
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    if (!args.contentText && !isExplicitToolCall && adapters && env) {
      const aiMat = await generateMaterialContentWithAi({
        store,
        adapters,
        env,
        workspaceId,
        title: title.length >= 2 ? title : 'Materi Bahasa Inggris Baru',
        subject,
        userMessage: userMessage || title,
        attachmentContext,
        mediaParts: attachmentMediaParts,
      });
      if (aiMat) {
        description = aiMat.description;
        contentText = aiMat.contentText;
        providerUsed = aiMat.provider;
        providerModel = aiMat.model;
      }
    }

    if (!args.contentText && !providerUsed && attachmentContext?.trim()) {
      contentText = attachmentContext.trim().slice(0, 48_000);
      description = 'Disusun langsung dari lampiran guru melalui Asisten Mengajar.';
    }

    const created = await store.createMaterial({
      workspaceId,
      folderId: typeof args.folderId === 'string' ? args.folderId : null,
      title: title.length >= 2 ? title : 'Materi Bahasa Inggris Baru',
      subject,
      description,
      contentText,
      visibility: 'private',
      classIds: [],
      currentFileId: attachmentFileIds?.[0] ?? null,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'materials',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.title },
    });
    await logMutationAudit('AI_MATERIAL_CREATED', 'material', created.id, { title: created.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        providerUsed
          ? `Bahan ajar "${created.title}" berhasil disusun lengkap (${providerUsed}) dan disimpan di Bahan Ajar. Klik Batalkan Perubahan bila ingin menghapusnya kembali.`
          : `Bahan ajar "${created.title}" berhasil dibuat. Klik Batalkan Perubahan bila ingin menghapusnya kembali.`
      ),
      actionRoute: '/teacher/materials',
      mutatedModule: 'materials',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: { material: created },
    };
  }

  if (toolName === 'update_material_title' || toolName === 'update_material') {
    const explicitId = typeof args.materialId === 'string' ? args.materialId.trim() : '';
    const newTitle = String(args.newTitle ?? args.title ?? '').trim();
    const mats = await store.listAccessibleMaterials({ workspaceId, role: 'owner', enrolledClassIds: [] });
    const mat = explicitId
      ? mats.find((m) => m.id === explicitId) ?? null
      : findBestByNameOrId(mats, undefined, args.query, (m) => m.id, (m) => m.title) ?? mats[0] ?? null;

    if ((explicitId && !mat) || !mat || newTitle.length < 2) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'MATERIAL_NOT_FOUND',
        errorTitle: 'Materi Tidak Ditemukan',
        errorDetail: 'Target materi tidak valid untuk pembaruan.',
        reply: 'Maaf, materi yang dimaksud tidak ditemukan atau judul baru terlalu singkat.',
        actionRoute: '/teacher/materials',
        mutatedModule: 'materials',
      };
    }

    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'materials',
      targetId: mat.id,
      operation: 'update',
      beforeState: { title: mat.title, description: mat.description, contentText: mat.contentText },
    });
    const updatedMat = await store.updateMaterial(workspaceId, mat.id, {
      title: newTitle,
      ...(typeof args.description === 'string' ? { description: args.description } : {}),
      ...(typeof args.contentText === 'string' ? { contentText: args.contentText } : {}),
    });
    await logMutationAudit('AI_MATERIAL_UPDATED', 'material', mat.id, { oldTitle: mat.title, newTitle });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Judul materi diperbarui menjadi "${newTitle}". Anda dapat membatalkannya lewat 1-Click Undo.`),
      actionRoute: '/teacher/materials',
      mutatedModule: 'materials',
      mutationSnapshot: snap,
      data: { material: updatedMat },
    };
  }

  if (toolName === 'create_folder') {
    const name = String(args.name ?? 'Folder Baru').trim().slice(0, 120);
    const scope = (args.scope === 'forms' || args.scope === 'assessments' || args.scope === 'rpms' ? args.scope : 'materials') as FolderScope;
    const folder = await store.createFolder({
      workspaceId,
      scope,
      parentId: typeof args.parentId === 'string' ? args.parentId : null,
      name: name || 'Folder Baru',
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'folders',
      targetId: folder.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, name: folder.name, scope },
    });
    await logMutationAudit('AI_FOLDER_CREATED', 'folder', folder.id, { name: folder.name, scope });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Folder "${folder.name}" berhasil dibuat pada kategori ${scope}.`),
      actionRoute: scope === 'rpms' ? '/teacher/rpm' : scope === 'forms' ? '/teacher/forms' : scope === 'assessments' ? '/teacher/assessments' : '/teacher/materials',
      mutatedModule: 'folders',
      mutationSnapshot: snap,
      data: { folder },
    };
  }

  if (toolName === 'update_folder') {
    const folders = await store.listActiveFolders(workspaceId);
    const target = findBestByNameOrId(folders, args.folderId, args.query, (f) => f.id, (f) => f.name) ?? folders[0] ?? null;
    const nextName = String(args.name ?? '').trim();
    if (!target || nextName.length < 1) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'FOLDER_NOT_FOUND',
        errorTitle: 'Folder Tidak Ditemukan',
        errorDetail: 'Folder tujuan tidak ditemukan.',
        reply: 'Folder tujuan tidak ditemukan.',
        actionRoute: '/teacher/materials',
        mutatedModule: 'folders',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'folders',
      targetId: target.id,
      operation: 'update',
      beforeState: { name: target.name, parentId: target.parentId },
    });
    const updated = await store.updateFolder(workspaceId, target.id, { name: nextName });
    await logMutationAudit('AI_FOLDER_UPDATED', 'folder', target.id, { oldName: target.name, newName: nextName });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Nama folder "${target.name}" diubah menjadi "${nextName}".`),
      actionRoute: '/teacher/materials',
      mutatedModule: 'folders',
      mutationSnapshot: snap,
      data: { folder: updated },
    };
  }

  if (toolName === 'create_academic_year') {
    const label = String(args.label ?? '2027/2028').trim();
    const semester = args.semester === '2' ? '2' : '1';
    const created = await store.createAcademicYear({
      workspaceId,
      label,
      semester,
      isActive: Boolean(args.isActive),
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'academic_years',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, label: created.label },
    });
    await logMutationAudit('AI_ACADEMIC_YEAR_CREATED', 'academic_year', created.id, { label: created.label, semester });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Tahun Ajaran ${created.label} Semester ${created.semester} berhasil ditambahkan.`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { academicYear: created },
    };
  }

  if (toolName === 'update_academic_year') {
    const years = await store.listAcademicYears(workspaceId);
    const target = findBestByNameOrId(years, args.academicYearId, args.query, (y) => y.id, (y) => y.label) ?? years[0] ?? null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'ACADEMIC_YEAR_NOT_FOUND',
        errorTitle: 'Tahun Ajaran Tidak Ditemukan',
        errorDetail: 'Tahun ajaran tidak ditemukan.',
        reply: 'Tahun ajaran tidak ditemukan.',
        actionRoute: '/teacher/students',
        mutatedModule: 'students',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'academic_years',
      targetId: target.id,
      operation: 'update',
      beforeState: { label: target.label, semester: target.semester, isActive: target.isActive },
    });
    const updated = await store.updateAcademicYear(workspaceId, target.id, {
      label: typeof args.label === 'string' ? args.label : undefined,
      semester: args.semester === '1' || args.semester === '2' ? args.semester : undefined,
      isActive: typeof args.isActive === 'boolean' ? args.isActive : undefined,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Tahun ajaran "${updated?.label ?? target.label}" berhasil diperbarui.`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { academicYear: updated },
    };
  }

  if (toolName === 'create_class') {
    const years = await store.listAcademicYears(workspaceId);
    const activeYr = years.find((y) => y.isActive) ?? years[0];
    if (!activeYr) {
      return {
        ok: false,
        statusCode: 422,
        errorCode: 'ACADEMIC_YEAR_REQUIRED',
        errorTitle: 'Tahun Ajaran Belum Tersedia',
        errorDetail: 'Buat tahun ajaran terlebih dahulu.',
        reply: 'Tahun ajaran aktif belum tersedia.',
        actionRoute: '/teacher/students',
        mutatedModule: 'students',
      };
    }
    const name = String(args.name ?? '8C').trim().slice(0, 40);
    const gradeLevel = String(args.gradeLevel ?? (name.match(/^[789]/)?.[0] || '8'));
    const created = await store.createClass({
      workspaceId,
      academicYearId: typeof args.academicYearId === 'string' ? args.academicYearId : activeYr.id,
      name,
      gradeLevel,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'classes',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, name: created.name },
    });
    await logMutationAudit('AI_CLASS_CREATED', 'class', created.id, { name: created.name, gradeLevel });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Kelas ${created.name} (Tingkat ${created.gradeLevel}) berhasil dibuat pada ${activeYr.label}.`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { classItem: created },
    };
  }

  if (toolName === 'update_class') {
    const classes = await store.listActiveClasses(workspaceId);
    const target = findBestByNameOrId(classes, args.classId, args.query, (c) => c.id, (c) => c.name);
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'CLASS_NOT_FOUND',
        errorTitle: 'Kelas Tidak Ditemukan',
        errorDetail: 'Kelas tujuan tidak ditemukan.',
        reply: 'Kelas tujuan tidak ditemukan.',
        actionRoute: '/teacher/students',
        mutatedModule: 'students',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'classes',
      targetId: target.id,
      operation: 'update',
      beforeState: { name: target.name, gradeLevel: target.gradeLevel },
    });
    const nextName = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : target.name;
    const updated = await store.updateClass(workspaceId, target.id, {
      name: nextName,
      gradeLevel: typeof args.gradeLevel === 'string' ? args.gradeLevel : undefined,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Kelas "${target.name}" berhasil diperbarui menjadi "${updated?.name ?? nextName}".`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { classItem: updated },
    };
  }

  if (toolName === 'create_student') {
    const fullName = String(args.fullName ?? 'Siswa Baru').trim();
    const studentCode = String(args.studentCode ?? String(20260000 + Math.floor(Math.random() * 8999 + 1000))).trim();
    const created = await store.createStudentProfile({
      workspaceId,
      studentCode,
      fullName,
      email: null,
      guardianName: String(args.guardianName ?? 'Orang Tua / Wali Murid'),
      guardianContact: null,
      isMinor: true,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'students',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, fullName: created.fullName, studentCode: created.studentCode },
    });
    await logMutationAudit('AI_STUDENT_CREATED', 'student', created.id, { fullName: created.fullName, studentCode });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Profil siswa "${created.fullName}" (NIS ${created.studentCode}) berhasil ditambahkan. Ibu dapat mencatat izin orang tua jika akun ingin diaktifkan.`
      ),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { student: created },
    };
  }

  if (toolName === 'update_student') {
    const students = await store.listActiveStudents(workspaceId);
    const target = findBestByNameOrId(students, args.studentId, args.query, (s) => s.id, (s) => `${s.fullName} ${s.studentCode}`);
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'STUDENT_NOT_FOUND',
        errorTitle: 'Siswa Tidak Ditemukan',
        errorDetail: 'Siswa tujuan tidak ditemukan.',
        reply: 'Data siswa yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/students',
        mutatedModule: 'students',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'students',
      targetId: target.id,
      operation: 'update',
      beforeState: { fullName: target.fullName, studentCode: target.studentCode, guardianName: target.guardianName },
    });
    const updated = await store.updateStudentProfile(workspaceId, target.id, {
      fullName: typeof args.fullName === 'string' ? args.fullName : undefined,
      studentCode: typeof args.studentCode === 'string' ? args.studentCode : undefined,
      guardianName: typeof args.guardianName === 'string' ? args.guardianName : undefined,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Data siswa "${updated?.fullName ?? target.fullName}" berhasil diperbarui.`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { student: updated },
    };
  }

  if (toolName === 'create_announcement') {
    const classes = await store.listActiveClasses(workspaceId);
    const targetClass = args.className
      ? findBestByNameOrId(classes, undefined, String(args.className), (c) => c.id, (c) => c.name)
      : null;
    const title = String(args.title ?? 'Pengumuman Kelas').trim().slice(0, 140);
    const body = String(args.body ?? title).trim();
    const created = await store.createAnnouncement({
      workspaceId,
      classId: targetClass?.id ?? (typeof args.classId === 'string' ? args.classId : null),
      title,
      body,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'announcements',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.title },
    });
    await logMutationAudit('AI_ANNOUNCEMENT_CREATED', 'announcement', created.id, { title: created.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Pengumuman "${created.title}" berhasil dibuat${targetClass ? ` untuk Kelas ${targetClass.name}` : ' untuk semua kelas'}.`
      ),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { announcement: created },
    };
  }

  if (toolName === 'update_announcement') {
    const list = await store.listAccessibleAnnouncements({ workspaceId, role: 'owner', enrolledClassIds: [] });
    const target = findBestByNameOrId(list, args.announcementId, args.query, (a) => a.id, (a) => a.title) ?? list[0] ?? null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'ANNOUNCEMENT_NOT_FOUND',
        errorTitle: 'Pengumuman Tidak Ditemukan',
        errorDetail: 'Pengumuman tujuan tidak ditemukan.',
        reply: 'Pengumuman tujuan tidak ditemukan.',
        actionRoute: '/teacher/students',
        mutatedModule: 'students',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'announcements',
      targetId: target.id,
      operation: 'update',
      beforeState: { title: target.title, body: target.body },
    });
    const updated = await store.updateAnnouncement(workspaceId, target.id, {
      title: typeof args.title === 'string' ? args.title : undefined,
      body: typeof args.body === 'string' ? args.body : undefined,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Pengumuman "${updated?.title ?? target.title}" berhasil diperbarui.`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      mutationSnapshot: snap,
      data: { announcement: updated },
    };
  }

  if (toolName === 'create_form') {
    const title = String(args.title ?? 'Formulir Kelas Bahasa Inggris').trim();
    const isQuizSheet = args.purpose === 'quiz' || args.answerSheetMode === true;
    const purpose = (isQuizSheet
      ? 'quiz'
      : typeof args.purpose === 'string'
        ? args.purpose
        : 'general') as FormPurpose;

    if (isQuizSheet) {
      const combinedRosters: ParsedClassRosterSection[] = [...(attachmentRosters ?? [])];
      if (userMessage && /(?:\b[789]\s*[A-Za-z]\b|\bDAFTAR\s+HADIR\b|\bNAMA\s+SISWA\b)/i.test(userMessage)) {
        const inlineMatch = userMessage.search(
          /\b(?:DAFTAR\s+HADIR|DATA\s+SISWA|(?:KELAS\s+)?(?:VII|VIII|IX|[789])\s*[- ]?[A-Za-z])\b/i
        );
        const inlineSlice = inlineMatch >= 0 ? userMessage.slice(inlineMatch) : userMessage;
        const inlineRows = parseCsvTable(inlineSlice);
        if (inlineRows.length >= 2) {
          combinedRosters.push(
            ...extractClassRostersFromTables([{ label: 'Teks Pesan', rows: inlineRows }])
          );
        }
      }

      const textBlueprint = userMessage ? extractAssessmentBlueprintFromText(userMessage) : null;
      const contextBlueprint =
        !attachmentBlueprint && attachmentContext?.trim()
          ? extractAssessmentBlueprintFromText(attachmentContext)
          : null;
      const baseBlueprint = attachmentBlueprint ?? contextBlueprint;
      const mergedBlueprint: ParsedAssessmentBlueprint | null =
        baseBlueprint && textBlueprint
          ? {
              questionCount: Math.max(baseBlueprint.questionCount, textBlueprint.questionCount),
              answerKeys: { ...baseBlueprint.answerKeys, ...textBlueprint.answerKeys },
              sections: textBlueprint.sections.length > 0 ? textBlueprint.sections : baseBlueprint.sections,
              rawMaxScore:
                textBlueprint.sections.length > 0
                  ? textBlueprint.rawMaxScore
                  : baseBlueprint.rawMaxScore,
            }
          : baseBlueprint ?? textBlueprint;

      const countWasProvided =
        args.questionCountExplicit === true ||
        (isExplicitToolCall === true && typeof args.questionCount === 'number' && Number.isFinite(args.questionCount));
      const fallbackCount =
        typeof args.questionCount === 'number' && Number.isFinite(args.questionCount)
          ? Math.floor(args.questionCount)
          : 40;
      const resolvedCount =
        mergedBlueprint && mergedBlueprint.questionCount > 0 && !countWasProvided
          ? mergedBlueprint.questionCount
          : fallbackCount;
      const questionCount = Math.min(100, Math.max(1, resolvedCount));
      const choiceCount = args.choiceCount === 5 ? 5 : 4;
      const choiceLetters = choiceCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
      const totalPointsTarget =
        typeof args.totalPointsTarget === 'number' && Number.isFinite(args.totalPointsTarget)
          ? Math.min(1000, Math.max(10, args.totalPointsTarget))
          : 100;
      const includeStudentNameDropdown = args.includeStudentNameDropdown !== false;
      const targetClasses = Array.isArray(args.targetClasses)
        ? args.targetClasses.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
        : [];

      const rawKeyMap = normalizeAnswerKeyMap(args.answerKeys);
      const blueprintKeyMap = new Map<number, string | string[]>();
      if (mergedBlueprint) {
        for (const [kStr, val] of Object.entries(mergedBlueprint.answerKeys)) {
          const num = Number(kStr);
          if (!Number.isInteger(num) || num < 1) continue;
          if (Array.isArray(val) && val.length > 0) {
            blueprintKeyMap.set(num, val.map((v) => String(v).trim().toUpperCase()).filter(Boolean));
          } else if (typeof val === 'string' && val.trim()) {
            blueprintKeyMap.set(num, val.trim().toUpperCase());
          }
        }
      }
      const fallbackKeyMap =
        rawKeyMap.size > 0 || blueprintKeyMap.size > 0 || !attachmentContext?.trim()
          ? rawKeyMap
          : normalizeAnswerKeyMap(attachmentContext);

      const getAnswerKeyForQuestion = (qNum: number): string | string[] | undefined => {
        const fromRaw = rawKeyMap.get(qNum);
        const fromBlueprint = blueprintKeyMap.get(qNum);
        if (isExplicitToolCall && fromRaw) return fromRaw;
        if (fromBlueprint !== undefined) return fromBlueprint;
        if (fromRaw) return fromRaw;
        return fallbackKeyMap.get(qNum);
      };

      const preferredYear =
        typeof args.academicYearHint === 'string' && args.academicYearHint.trim()
          ? args.academicYearHint.trim()
          : userMessage ?? null;
      const fromAttachedRosters =
        includeStudentNameDropdown && combinedRosters.length > 0
          ? resolveRosterDropdownFromSections(combinedRosters, targetClasses, preferredYear)
          : null;

      let rosterInfo: {
        options: string[];
        populatedClasses: string[];
        placeholderClasses: string[];
        realStudentCount: number;
        rosterSource: 'lampiran' | 'database' | 'campuran' | 'kosong';
      };

      if (!includeStudentNameDropdown) {
        rosterInfo = {
          options: [],
          populatedClasses: [],
          placeholderClasses: [],
          realStudentCount: 0,
          rosterSource: 'kosong',
        };
      } else if (fromAttachedRosters && fromAttachedRosters.studentCount > 0) {
        const mergedOptions = [...fromAttachedRosters.options];
        const populatedClasses = [...fromAttachedRosters.populatedClasses];
        const placeholderClasses: string[] = [];
        let dbStudentCount = 0;

        if (fromAttachedRosters.missingClasses.length > 0) {
          const fallbackForMissing = await buildStudentDropdownOptions(
            store,
            workspaceId,
            fromAttachedRosters.missingClasses
          );
          for (const cls of fallbackForMissing.populatedClasses) {
            if (!populatedClasses.includes(cls)) populatedClasses.push(cls);
          }
          placeholderClasses.push(...fallbackForMissing.placeholderClasses);
          dbStudentCount += fallbackForMissing.realStudentCount;
          mergedOptions.push(...fallbackForMissing.options);
        }

        rosterInfo = {
          options: mergedOptions.slice(0, 500),
          populatedClasses,
          placeholderClasses,
          realStudentCount: fromAttachedRosters.studentCount + dbStudentCount,
          rosterSource: dbStudentCount > 0 ? 'campuran' : 'lampiran',
        };
      } else {
        const dbRoster = await buildStudentDropdownOptions(store, workspaceId, targetClasses);
        rosterInfo = {
          ...dbRoster,
          rosterSource: dbRoster.realStudentCount > 0 ? 'database' : 'kosong',
        };
      }

      let providerUsed: string | undefined;
      let providerModel: string | undefined;
      let aiQuizFields: FormField[] | null = null;
      let aiQuizDescription: string | undefined;

      const hasBlueprintStructure = Boolean(
        mergedBlueprint && (mergedBlueprint.questionCount > 0 || mergedBlueprint.sections.length > 0)
      );

      if (args.answerSheetMode !== true && !hasBlueprintStructure && !isExplicitToolCall && adapters && env) {
        const aiQuiz = await generateCustomFormFieldsWithAi({
          store,
          adapters,
          env,
          workspaceId,
          title,
          purpose: 'quiz',
          userMessage: userMessage || title,
          quizWithQuestions: true,
          questionCount,
          choiceCount,
          totalPointsTarget,
          attachmentContext,
          mediaParts: attachmentMediaParts,
        });
        if (aiQuiz && aiQuiz.fields.length > 0) {
          aiQuizFields = aiQuiz.fields;
          aiQuizDescription = aiQuiz.description;
          providerUsed = aiQuiz.provider;
          providerModel = aiQuiz.model;
        }
      }

      const rubricSections = !aiQuizFields && mergedBlueprint ? mergedBlueprint.sections : [];
      const findRubricSection = (qNum: number) =>
        rubricSections.find((sec) => qNum >= sec.startNum && qNum <= sec.endNum);

      const perQuestionRawWeights = !aiQuizFields
        ? Array.from({ length: questionCount }, (_, idx) => {
            const sec = findRubricSection(idx + 1);
            return sec && sec.rawScorePerItem > 0 ? sec.rawScorePerItem : 1;
          })
        : [];

      const actualQuestionCount = aiQuizFields ? aiQuizFields.length : questionCount;
      const weights = aiQuizFields
        ? aiQuizFields.map((f) => Number(f.points ?? 0))
        : rubricSections.length > 0
          ? distributeWeightedQuestionPoints(perQuestionRawWeights, totalPointsTarget)
          : distributeQuestionPoints(questionCount, totalPointsTarget);
      const uniqueWeights = Array.from(new Set(weights));
      const weightSummary =
        uniqueWeights.length === 1
          ? `${uniqueWeights[0]} poin per soal`
          : `${Math.min(...weights)}-${Math.max(...weights)} poin/soal sesuai pedoman (total persis ${totalPointsTarget})`;

      const fields: FormField[] = [
        {
          id: 'sec_identitas',
          label: 'Identitas Peserta',
          description: 'Pilih nama lengkap beserta kode kelas Anda sebelum mengisi lembar jawaban.',
          type: 'section',
          required: false,
        },
      ];

      if (includeStudentNameDropdown) {
        fields.push({
          id: 'f_nama_siswa',
          label: 'Pilih Nama Lengkap (Kode Kelas & Absen)',
          description: 'Contoh format: 8E01 NAMA PANJANG.',
          type: 'dropdown',
          required: true,
          options: rosterInfo.options,
        });
      }

      const resolveQuestionAnswerPayload = (
        qNum: number,
        qOptions: string[]
      ): { qType: FormField['type']; validKey: string | string[] | undefined } => {
        const rawAnswer = getAnswerKeyForQuestion(qNum);
        if (Array.isArray(rawAnswer)) {
          const matched = rawAnswer
            .map((a) => String(a).trim().toUpperCase())
            .filter((a) => qOptions.some((opt) => opt.toUpperCase() === a));
          if (matched.length > 1) {
            return { qType: 'checkbox', validKey: matched };
          }
          if (matched.length === 1) {
            const exactOpt = qOptions.find((opt) => opt.toUpperCase() === matched[0]) ?? matched[0];
            return { qType: 'radio', validKey: exactOpt };
          }
          return { qType: 'radio', validKey: undefined };
        }
        if (typeof rawAnswer === 'string' && rawAnswer.trim()) {
          const upper = rawAnswer.trim().toUpperCase();
          let exactOpt = qOptions.find((opt) => opt.toUpperCase() === upper);
          if (!exactOpt && qOptions.includes('Benar') && qOptions.includes('Salah')) {
            if (upper === 'B') exactOpt = 'Benar';
            else if (upper === 'S') exactOpt = 'Salah';
          }
          return { qType: 'radio', validKey: exactOpt };
        }
        return { qType: 'radio', validKey: undefined };
      };

      let filledKeysCount = 0;
      const sectionBreakdownSummaries: string[] = [];

      if (aiQuizFields) {
        fields.push({
          id: 'sec_jawaban',
          label: 'Soal Pilihan Ganda',
          description: `Formulir kuis berisi ${actualQuestionCount} soal beserta bobot total ${totalPointsTarget} poin (${weightSummary}).`,
          type: 'section',
          required: false,
        });
        for (const qField of aiQuizFields) {
          if (qField.answerKey) filledKeysCount += 1;
          fields.push(qField);
        }
      } else if (rubricSections.length > 0) {
        type SectionBlock = {
          title: string;
          options: string[];
          questionNumbers: number[];
        };
        const blocks: SectionBlock[] = [];
        for (let i = 1; i <= questionCount; i += 1) {
          const matched = findRubricSection(i);
          const blockTitle = matched ? matched.title : 'Pilihan Ganda';
          const blockOptions = matched ? matched.options : choiceLetters;
          const prev = blocks[blocks.length - 1];
          if (
            prev &&
            prev.title === blockTitle &&
            prev.options.join('|') === blockOptions.join('|')
          ) {
            prev.questionNumbers.push(i);
          } else {
            blocks.push({
              title: blockTitle,
              options: blockOptions,
              questionNumbers: [i],
            });
          }
        }

        blocks.forEach((blk, blkIdx) => {
          const startQ = blk.questionNumbers[0]!;
          const endQ = blk.questionNumbers[blk.questionNumbers.length - 1]!;
          const blkWeights = blk.questionNumbers.map((qNum) => weights[qNum - 1] ?? 0);
          const subtotal = Math.round(blkWeights.reduce((sum, w) => sum + w, 0) * 100) / 100;
          const uniqBlkWeights = Array.from(new Set(blkWeights));
          const perItemTxt =
            uniqBlkWeights.length === 1
              ? `${uniqBlkWeights[0]} poin/soal`
              : `${Math.min(...uniqBlkWeights)}-${Math.max(...uniqBlkWeights)} poin/soal`;

          fields.push({
            id: `sec_bagian_${blkIdx + 1}`,
            label: `Bagian ${blkIdx + 1}: ${blk.title}`,
            description: `Nomor ${startQ}-${endQ} (${blk.questionNumbers.length} soal, ${perItemTxt}, total ${subtotal} poin).`,
            type: 'section',
            required: false,
          });
          sectionBreakdownSummaries.push(
            `${blk.title} No. ${startQ}-${endQ} (${blk.questionNumbers.length} x ${uniqBlkWeights[0] ?? perItemTxt} = ${subtotal} poin)`
          );

          for (const qNum of blk.questionNumbers) {
            const { qType, validKey } = resolveQuestionAnswerPayload(qNum, blk.options);
            if (validKey !== undefined) filledKeysCount += 1;
            fields.push({
              id: `q_${qNum}`,
              label: `Nomor ${qNum}`,
              type: qType,
              required: true,
              options: [...blk.options],
              points: weights[qNum - 1],
              ...(validKey !== undefined ? { answerKey: validKey } : {}),
            });
          }
        });
      } else {
        fields.push({
          id: 'sec_jawaban',
          label: 'Lembar Jawaban Pilihan Ganda',
          description: `Lembar jawaban khusus nomor soal (tanpa teks soal). Total ${questionCount} nomor dengan bobot total ${totalPointsTarget} poin (${weightSummary}).`,
          type: 'section',
          required: false,
        });
        for (let i = 1; i <= questionCount; i++) {
          const { qType, validKey } = resolveQuestionAnswerPayload(i, choiceLetters);
          if (validKey !== undefined) filledKeysCount += 1;
          fields.push({
            id: `q_${i}`,
            label: `Nomor ${i}`,
            type: qType,
            required: true,
            options: [...choiceLetters],
            points: weights[i - 1],
            ...(validKey !== undefined ? { answerKey: validKey } : {}),
          });
        }
      }

      const created = await store.createForm({
        workspaceId,
        folderId: typeof args.folderId === 'string' ? args.folderId : null,
        title,
        purpose: 'quiz',
        status: 'draft',
        maxSubmissions: null,
        schemaJson: {
          description:
            aiQuizDescription ??
            `Lembar Jawaban ${title} untuk SMP Negeri 4 Kota Serang (${actualQuestionCount} nomor, total bobot ${totalPointsTarget} poin).`,
          confirmationMessage: 'Terima kasih, lembar jawaban asesmen Anda sudah tercatat.',
          requireParentalConsent: false,
          isQuiz: true,
          totalPointsTarget,
          showScoreAfterSubmit: false,
          fields,
        },
      });

      const snap = await store.createAiMutationSnapshot({
        workspaceId,
        targetTable: 'forms',
        targetId: created.id,
        operation: 'soft_delete',
        beforeState: { createdByAi: true, title: created.title },
      });
      await logMutationAudit('AI_FORM_CREATED', 'form', created.id, {
        title: created.title,
        purpose: 'quiz',
        questionCount: actualQuestionCount,
        totalPointsTarget,
        rosterSource: rosterInfo.rosterSource,
        filledKeysCount,
      });

      const classDetail =
        rosterInfo.rosterSource === 'lampiran'
          ? `${rosterInfo.realStudentCount} siswa dari berkas lampiran untuk kelas ${rosterInfo.populatedClasses.join(', ')}`
          : rosterInfo.rosterSource === 'campuran'
            ? rosterInfo.placeholderClasses.length > 0
              ? `${rosterInfo.realStudentCount} siswa (berkas lampiran & data kelas) untuk ${rosterInfo.populatedClasses.join(', ')}, ditambah contoh format untuk kelas ${rosterInfo.placeholderClasses.join(', ')}`
              : `${rosterInfo.realStudentCount} siswa (berkas lampiran & data kelas) untuk ${rosterInfo.populatedClasses.join(', ')}`
            : rosterInfo.populatedClasses.length > 0 && rosterInfo.placeholderClasses.length > 0
              ? `${rosterInfo.realStudentCount} siswa dari kelas ${rosterInfo.populatedClasses.join(', ')}, ditambah contoh format (8X01 NAMA PANJANG) untuk kelas ${rosterInfo.placeholderClasses.join(', ')} yang datanya belum diisi di menu Siswa & Kelas`
              : rosterInfo.populatedClasses.length > 0
                ? `${rosterInfo.realStudentCount} siswa aktif dari kelas ${rosterInfo.populatedClasses.join(', ')}`
                : `contoh daftar nama (${rosterInfo.options.slice(0, 2).join(', ')}) karena daftar siswa kelas ${rosterInfo.placeholderClasses.join(', ') || 'terkait'} belum terdaftar di Siswa & Kelas`;

      const keyDetail =
        filledKeysCount > 0
          ? `${filledKeysCount} dari ${actualQuestionCount} kunci jawaban sudah terisi.`
          : `Kunci jawaban masih kosong (0/${actualQuestionCount}) agar bisa Ibu lengkapi lewat Formulir Siswa atau perintah "Isi kunci jawaban formulir ${created.title}: 1.A 2.B ...".`;

      const rubricLine =
        sectionBreakdownSummaries.length > 0
          ? `- Rincian bagian & pembobotan: ${sectionBreakdownSummaries.join('; ')} (total persis ${totalPointsTarget} poin).\n`
          : `- Susunan: ${actualQuestionCount} nomor (${choiceLetters[0]}-${choiceLetters[choiceLetters.length - 1]})${aiQuizFields ? ' lengkap dengan teks soal' : ' tanpa teks soal'}, dengan pembobotan ${weightSummary} (total persis ${totalPointsTarget} poin).\n`;

      return {
        ok: true,
        reply: sanitizeCopilotMarkdown(
          `Draf ${aiQuizFields ? 'formulir kuis' : 'lembar jawaban'} "${created.title}" berhasil dibuat di menu Formulir Siswa${providerUsed ? ` (${providerUsed})` : ''}.\n\n` +
          `- Pilihan nama awal: ${classDetail}.\n` +
          rubricLine +
          `- Kunci jawaban: ${keyDetail}\n\n` +
          'Ibu juga bisa langsung menulis perintah lanjutan seperti mengubah jumlah soal atau menyuntingnya di menu Formulir Siswa.'
        ),
        actionRoute: '/teacher/forms',
        mutatedModule: 'forms',
        ...(providerUsed ? { providerUsed } : {}),
        ...(providerModel ? { providerModel } : {}),
        mutationSnapshot: snap,
        data: { form: created },
      };
    }

    let customDescription = `Formulir ${title} untuk SMP Negeri 4 Kota Serang.`;
    let customFields: FormField[] = [
      { id: 'f_nama', label: 'Nama Lengkap', type: 'short_text', required: true },
      { id: 'f_kelas', label: 'Kelas', type: 'dropdown', required: true, options: ['7A', '8A', '8B', '9A'] },
      { id: 'f_catatan', label: 'Tanggapan atau Catatan', type: 'long_text', required: false },
    ];
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    if (!isExplicitToolCall && adapters && env) {
      const aiCustom = await generateCustomFormFieldsWithAi({
        store,
        adapters,
        env,
        workspaceId,
        title,
        purpose,
        userMessage: userMessage || title,
        quizWithQuestions: false,
        attachmentContext,
        mediaParts: attachmentMediaParts,
      });
      if (aiCustom && aiCustom.fields.length > 0) {
        customFields = aiCustom.fields;
        if (aiCustom.description) customDescription = aiCustom.description;
        providerUsed = aiCustom.provider;
        providerModel = aiCustom.model;
      }
    }

    const created = await store.createForm({
      workspaceId,
      folderId: typeof args.folderId === 'string' ? args.folderId : null,
      title,
      purpose,
      status: 'draft',
      maxSubmissions: null,
      schemaJson: {
        description: customDescription,
        confirmationMessage: 'Terima kasih, isian formulir Anda sudah tercatat.',
        requireParentalConsent: purpose === 'registration',
        isQuiz: false,
        showScoreAfterSubmit: false,
        fields: customFields,
      },
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'forms',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.title },
    });
    await logMutationAudit('AI_FORM_CREATED', 'form', created.id, { title: created.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        providerUsed
          ? `Draf formulir "${created.title}" (${customFields.length} pertanyaan khusus) berhasil disusun via ${providerUsed}. Ibu bisa menyunting atau menerbitkannya di menu Formulir Siswa.`
          : `Draf formulir "${created.title}" berhasil dibuat. Ibu bisa menyunting pertanyaan di menu Formulir Siswa.`
      ),
      actionRoute: '/teacher/forms',
      mutatedModule: 'forms',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: { form: created },
    };
  }

  if (toolName === 'update_form') {
    const forms = await store.listActiveForms(workspaceId);
    const target = findBestByNameOrId(forms, args.formId, args.query, (f) => f.id, (f) => f.title) ?? forms[0] ?? null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'FORM_NOT_FOUND',
        errorTitle: 'Formulir Tidak Ditemukan',
        errorDetail: 'Formulir tidak ditemukan.',
        reply: 'Formulir yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/forms',
        mutatedModule: 'forms',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'forms',
      targetId: target.id,
      operation: 'update',
      beforeState: {
        title: target.title,
        purpose: target.purpose,
        schemaJson: target.schemaJson,
      },
    });

    const nextTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : target.title;
    let nextPurpose: FormPurpose = target.purpose;
    const nextSchema: FormSchemaDef = {
      ...target.schemaJson,
      fields: target.schemaJson.fields.map((f) => ({
        ...f,
        options: f.options ? [...f.options] : undefined,
        visibleWhen: f.visibleWhen ? { ...f.visibleWhen } : f.visibleWhen,
      })),
    };

    const isQuestionField = (f: FormField) =>
      f.type !== 'section' &&
      (f.id.startsWith('q_') || typeof f.points === 'number' || /^Nomor\s+\d+/i.test(f.label));

    const summaryNotes: string[] = [];
    if (nextTitle !== target.title) {
      summaryNotes.push(`judul diubah menjadi "${nextTitle}"`);
    }

    const totalPointsTarget =
      typeof args.totalPointsTarget === 'number' && Number.isFinite(args.totalPointsTarget)
        ? Math.min(1000, Math.max(10, args.totalPointsTarget))
        : nextSchema.totalPointsTarget ?? 100;

    if (typeof args.questionCount === 'number' && Number.isFinite(args.questionCount)) {
      const newCount = Math.min(100, Math.max(1, Math.floor(args.questionCount)));
      const headerFields = nextSchema.fields.filter((f) => !isQuestionField(f));
      const existingQuestions = nextSchema.fields.filter(isQuestionField);
      const templateOpts = existingQuestions[0]?.options && existingQuestions[0].options.length > 0
        ? existingQuestions[0].options
        : ['A', 'B', 'C', 'D'];
      const weights = distributeQuestionPoints(newCount, totalPointsTarget);
      const rebuiltQuestions: FormField[] = [];

      for (let i = 1; i <= newCount; i++) {
        const prev = existingQuestions[i - 1];
        rebuiltQuestions.push({
          id: prev?.id ?? `q_${i}`,
          label: prev?.label ?? `Nomor ${i}`,
          description: prev?.description,
          type: prev?.type === 'section' ? 'radio' : prev?.type ?? 'radio',
          required: prev?.required ?? true,
          options: prev?.options ? [...prev.options] : [...templateOpts],
          points: weights[i - 1],
          ...(prev?.answerKey !== undefined ? { answerKey: prev.answerKey } : {}),
        });
      }

      nextSchema.fields = [...headerFields, ...rebuiltQuestions];
      nextSchema.isQuiz = true;
      nextSchema.totalPointsTarget = totalPointsTarget;
      nextPurpose = 'quiz';
      summaryNotes.push(
        `jumlah soal diatur menjadi ${newCount} nomor dengan total bobot persis ${totalPointsTarget} poin`
      );
    }

    const keyMap = normalizeAnswerKeyMap(args.answerKeys);
    if (keyMap.size > 0) {
      const scoredFields = nextSchema.fields.filter((f) => f.type !== 'section' && isQuestionField(f));
      const fallbackTargets = scoredFields.length > 0 ? scoredFields : nextSchema.fields.filter((f) => f.type !== 'section');
      const weightsNeeded = fallbackTargets.some((f) => typeof f.points !== 'number' || f.points <= 0);
      const fallbackWeights = weightsNeeded ? distributeQuestionPoints(fallbackTargets.length, totalPointsTarget) : [];
      let appliedKeys = 0;

      fallbackTargets.forEach((field, idx) => {
        const byOrder = keyMap.get(idx + 1);
        const numMatch = field.id.match(/^q_(\d+)$/) ?? field.label.match(/(\d+)/);
        const byNum = numMatch ? keyMap.get(Number(numMatch[1])) : undefined;
        const resolvedKey = byNum ?? byOrder;
        if (resolvedKey) {
          field.answerKey = resolvedKey;
          appliedKeys += 1;
        }
        if (weightsNeeded && fallbackWeights[idx] !== undefined) {
          field.points = fallbackWeights[idx];
        }
      });

      nextSchema.isQuiz = true;
      nextSchema.totalPointsTarget = totalPointsTarget;
      nextPurpose = 'quiz';
      summaryNotes.push(`${appliedKeys} kunci jawaban diterapkan ke formulir`);
    }

    if (args.syncStudentRoster === true) {
      const targetClasses = Array.isArray(args.targetClasses)
        ? args.targetClasses.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
        : [];
      const rosterInfo = await buildStudentDropdownOptions(store, workspaceId, targetClasses);
      const nameField = nextSchema.fields.find(
        (f) => f.id === 'f_nama_siswa' || (f.type === 'dropdown' && /nama/i.test(f.label))
      );
      if (nameField) {
        nameField.options = rosterInfo.options;
      } else {
        nextSchema.fields.unshift({
          id: 'f_nama_siswa',
          label: 'Pilih Nama Lengkap (Kode Kelas & Absen)',
          type: 'dropdown',
          required: true,
          options: rosterInfo.options,
        });
      }
      summaryNotes.push(`daftar pilihan nama diperbarui (${rosterInfo.options.length} entri)`);
    }

    const updated = await store.updateForm(workspaceId, target.id, {
      title: nextTitle,
      purpose: nextPurpose,
      schemaJson: nextSchema,
    });
    await logMutationAudit('AI_FORM_UPDATED', 'form', target.id, {
      title: updated?.title ?? nextTitle,
      notes: summaryNotes,
    });
    const detailText = summaryNotes.length > 0 ? ` (${summaryNotes.join('; ')})` : '';
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Formulir "${updated?.title ?? nextTitle}" berhasil diperbarui${detailText}.`),
      actionRoute: '/teacher/forms',
      mutatedModule: 'forms',
      mutationSnapshot: snap,
      data: { form: updated },
    };
  }

  if (toolName === 'create_curriculum') {
    const topic = String(args.topic ?? 'Expressing Opinion & Agreement').trim();
    const gradeLevel = (args.gradeLevel === '7' || args.gradeLevel === '9' ? args.gradeLevel : '8') as '7' | '8' | '9';
    const created = await store.createCurriculumItem({
      workspaceId,
      subject: 'Bahasa Inggris',
      phase: 'Fase D',
      gradeLevel,
      semester: args.semester === '2' ? '2' : '1',
      topic,
      cpText: String(args.cpText ?? `Peserta didik memahami dan menggunakan ungkapan berbahasa Inggris tentang ${topic}.`),
      tpList: Array.isArray(args.tpList) && args.tpList.length > 0
        ? (args.tpList as string[])
        : [`Mengidentifikasi ungkapan dan kosakata terkait ${topic}.`],
      linkedMaterialIds: [],
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'curriculum',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, topic: created.topic },
    });
    await logMutationAudit('AI_CURRICULUM_CREATED', 'curriculum', created.id, { topic: created.topic });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Topik kurikulum "${created.topic}" (Kelas ${created.gradeLevel}) ditambahkan ke Bank CP & TP.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'rpm',
      mutationSnapshot: snap,
      data: { item: created },
    };
  }

  if (toolName === 'update_curriculum') {
    const list = await store.listActiveCurriculum(workspaceId);
    const target = findBestByNameOrId(list, args.itemId, args.query, (c) => c.id, (c) => c.topic) ?? list[0] ?? null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'CURRICULUM_NOT_FOUND',
        errorTitle: 'Topik Kurikulum Tidak Ditemukan',
        errorDetail: 'Item kurikulum tidak ditemukan.',
        reply: 'Topik kurikulum yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'curriculum',
      targetId: target.id,
      operation: 'update',
      beforeState: { topic: target.topic, cpText: target.cpText, tpList: target.tpList },
    });
    const updated = await store.updateCurriculumItem(workspaceId, target.id, {
      topic: typeof args.topic === 'string' ? args.topic : undefined,
      cpText: typeof args.cpText === 'string' ? args.cpText : undefined,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Topik kurikulum "${updated?.topic ?? target.topic}" berhasil diperbarui.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'rpm',
      mutationSnapshot: snap,
      data: { item: updated },
    };
  }

  if (toolName === 'create_rpm') {
    const topic = String(args.topic ?? 'Descriptive Text Bahasa Inggris').trim();
    const gradeLevel = (args.gradeLevel === '7' || args.gradeLevel === '9' ? args.gradeLevel : '8') as '7' | '8' | '9';
    const semester = (args.semester === '2' ? '2' : '1') as '1' | '2';
    const className = String(args.className ?? `${gradeLevel}A`).trim();
    const starter = buildStarterRpmContent({ topic, className, gradeLevel, semester });
    let content = starter;
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    if (!isExplicitToolCall && adapters && env) {
      const aiRpm = await generateRpmContentWithAi({
        store,
        adapters,
        env,
        workspaceId,
        topic,
        className,
        gradeLevel,
        semester,
        userMessage: userMessage || topic,
        starter,
        attachmentContext,
        mediaParts: attachmentMediaParts,
      });
      if (aiRpm) {
        content = aiRpm.content;
        providerUsed = aiRpm.provider;
        providerModel = aiRpm.model;
      }
    }

    const title = String(args.title ?? `RPM - ${topic} (Kelas ${className})`);
    const created = await store.createRpmDocument({
      workspaceId,
      folderId: null,
      title,
      subject: 'Bahasa Inggris',
      gradeLevel,
      semester,
      standardType: 'standardized',
      content,
      changeSummary: providerUsed
        ? `Disusun lengkap oleh Asisten Mengajar (${providerUsed})`
        : 'Disusun oleh Asisten Mengajar (lengkap dengan LKM)',
      createdBy: actorId,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'rpms',
      targetId: created.rpm.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.rpm.title },
    });
    await logMutationAudit('AI_RPM_CREATED', 'rpm', created.rpm.id, { title: created.rpm.title, topic });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        providerUsed
          ? `RPM "${created.rpm.title}" beserta LKM murid berhasil disusun lengkap (${providerUsed}) dan siap dicetak di menu Rencana Ajar (RPM).`
          : `RPM "${created.rpm.title}" beserta LKM murid otomatis berhasil disusun dan siap dicetak di menu Rencana Ajar (RPM).`
      ),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'rpm',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: { rpm: created.rpm },
    };
  }

  if (toolName === 'update_rpm') {
    const rpms = await store.listActiveRpms(workspaceId);
    const target = findBestByNameOrId(rpms, args.rpmId, args.query, (r) => r.id, (r) => r.title) ?? rpms[0] ?? null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'RPM_NOT_FOUND',
        errorTitle: 'RPM Tidak Ditemukan',
        errorDetail: 'Dokumen RPM tidak ditemukan.',
        reply: 'Dokumen RPM tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'rpms',
      targetId: target.id,
      operation: 'update',
      beforeState: { title: target.title, content: target.content },
    });
    const nextTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : target.title;
    const updated = await store.updateRpmDocument({
      workspaceId,
      rpmId: target.id,
      title: nextTitle,
      content: typeof args.topic === 'string' ? { ...target.content, topic: args.topic } : target.content,
      changeSummary: 'Diperbarui lewat Asisten Mengajar',
      updatedBy: actorId,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`RPM "${updated?.rpm.title ?? nextTitle}" diperbarui sebagai versi terbaru.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'rpm',
      mutationSnapshot: snap,
      data: { rpm: updated?.rpm },
    };
  }

  if (toolName === 'update_rpm_word_document') {
    const rpms = await store.listActiveRpms(workspaceId);
    const explicitId = typeof args.rpmId === 'string' && args.rpmId.trim() ? args.rpmId.trim() : undefined;
    const target =
      findBestByNameOrId(rpms, explicitId, args.query, (r) => r.id, (r) => `${r.title} ${r.content.topic ?? ''} ${r.content.className ?? ''}`) ??
      (explicitId ? null : rpms[0] ?? null);
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'RPM_NOT_FOUND',
        errorTitle: 'Dokumen RPM Tidak Ditemukan',
        errorDetail: 'Dokumen RPM yang dimaksud tidak ditemukan.',
        reply: 'Dokumen RPM yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'rpms',
      targetId: target.id,
      operation: 'update',
      beforeState: { title: target.title, content: target.content },
    });
    const prevMeta = target.content.richDocumentMeta;
    const rawPaper = String(args.paperSize ?? prevMeta?.paperSize ?? 'A4').toUpperCase();
    const paperSize: 'A4' | 'F4' | 'Letter' = rawPaper === 'F4' ? 'F4' : rawPaper === 'LETTER' ? 'Letter' : 'A4';
    const rawOrientation = String(args.orientation ?? prevMeta?.orientation ?? 'portrait').toLowerCase();
    const orientation: 'portrait' | 'landscape' = rawOrientation === 'landscape' ? 'landscape' : 'portrait';
    const rawMargin = String(args.marginPreset ?? prevMeta?.marginPreset ?? 'normal').toLowerCase();
    const marginPreset: 'normal' | 'narrow' | 'moderate' | 'wide' =
      rawMargin === 'narrow' || rawMargin === 'moderate' || rawMargin === 'wide' ? rawMargin : 'normal';
    const docCat = prevMeta?.documentCategory ?? 'rpm';
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    let safeHtml =
      typeof args.richDocumentHtml === 'string' && args.richDocumentHtml.trim()
        ? sanitizeRichDocumentHtml(args.richDocumentHtml)
        : target.content.richDocumentHtml ??
        sanitizeRichDocumentHtml(`<h2>${target.title}</h2><p>${target.content.learningMaterials || target.content.topic || ''}</p>`);

    if (!args.richDocumentHtml && (args.reviseWithAi === true || Boolean(attachmentContext?.trim())) && !isExplicitToolCall && adapters && env) {
      const aiDoc = await generateWordDocumentHtmlWithAi({
        store,
        adapters,
        env,
        workspaceId,
        title: target.title,
        documentCategory: docCat,
        userMessage: userMessage || target.title,
        existingHtml: safeHtml,
        attachmentContext,
        mediaParts: attachmentMediaParts,
      });
      if (aiDoc) {
        safeHtml = aiDoc.html;
        providerUsed = aiDoc.provider;
        providerModel = aiDoc.model;
      }
    }

    const nextTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : target.title;
    const nextContent: RpmContent = {
      ...target.content,
      editorMode: 'word_processor',
      richDocumentHtml: safeHtml,
      richDocumentMeta: {
        paperSize,
        orientation,
        marginPreset,
        headerText: typeof args.headerText === 'string' ? args.headerText : prevMeta?.headerText ?? 'SMP Negeri 4 Kota Serang | Bahasa Inggris',
        footerText: typeof args.footerText === 'string' ? args.footerText : prevMeta?.footerText ?? 'Uus Sri Rahayuningsih, S.Pd.',
        showPageNumbers: typeof args.showPageNumbers === 'boolean' ? args.showPageNumbers : prevMeta?.showPageNumbers ?? true,
        documentCategory: docCat,
      },
    };
    const updated = await store.updateRpmDocument({
      workspaceId,
      rpmId: target.id,
      title: nextTitle,
      content: nextContent,
      changeSummary: `Simpan mode Pengolah Kata (${paperSize} ${orientation}) lewat Asisten Mengajar`,
      updatedBy: actorId,
    });
    await logMutationAudit('AI_RPM_WORD_DOCUMENT_UPDATED', 'rpm', target.id, {
      paperSize,
      orientation,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        providerUsed
          ? `Dokumen "${updated?.rpm.title ?? nextTitle}" berhasil diperbarui otomatis (${providerUsed}) dalam mode Pengolah Kata (kertas ${paperSize} ${orientation === 'landscape' ? 'lanskap' : 'potret'}).`
          : `Dokumen "${updated?.rpm.title ?? nextTitle}" disimpan dalam mode Pengolah Kata (kertas ${paperSize} ${orientation === 'landscape' ? 'lanskap' : 'potret'}).`
      ),
      actionRoute: docCat !== 'rpm' ? '/teacher/word' : '/teacher/rpm',
      mutatedModule: 'rpm',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: { rpm: updated?.rpm },
    };
  }

  if (toolName === 'create_word_document') {
    const title = sanitizeCopilotMarkdown(String(args.title ?? 'Dokumen Word Baru').trim()) || 'Dokumen Word Baru';
    const rawCat = String(args.documentCategory ?? 'general');
    const documentCategory: 'rpm' | 'lkm' | 'handout' | 'letter' | 'exam_sheet' | 'general' =
      rawCat === 'letter' || rawCat === 'handout' || rawCat === 'exam_sheet' || rawCat === 'rpm' || rawCat === 'lkm'
        ? rawCat
        : 'general';
    const rawPaper = String(args.paperSize ?? 'A4').toUpperCase();
    const paperSize: 'A4' | 'F4' | 'Letter' = rawPaper === 'F4' ? 'F4' : rawPaper === 'LETTER' ? 'Letter' : 'A4';
    const orientation: 'portrait' | 'landscape' = String(args.orientation ?? 'portrait').toLowerCase() === 'landscape' ? 'landscape' : 'portrait';
    const starterHtml =
      typeof args.richDocumentHtml === 'string' && args.richDocumentHtml.trim()
        ? args.richDocumentHtml
        : documentCategory === 'letter'
          ? `<h2>${title}</h2><p>Nomor: ____ /SMPN4-SRG/2026<br />SMP Negeri 4 Kota Serang</p><p>Yth. Bapak/Ibu Orang Tua/Wali Murid di Tempat,</p><p>Dengan hormat, bersama ini kami sampaikan pemberitahuan mengenai ${title}.</p>`
          : documentCategory === 'handout'
            ? `<h1>${title}</h1><p><strong>Penyusun:</strong> Uus Sri Rahayuningsih, S.Pd. | SMP Negeri 4 Kota Serang</p><h2>1. Ringkasan Materi</h2><p>Pelajari materi inti dan kosakata kunci di bawah ini.</p><h2>2. Latihan Singkat</h2><ol><li>Tuliskan 3 kalimat Bahasa Inggris sesuai topik.</li></ol>`
            : documentCategory === 'exam_sheet'
              ? `<h1>${title}</h1><p>Nama: ______________________ | Kelas: ______</p><h2>Petunjuk Pengerjaan</h2><p>Jawablah pertanyaan berikut dengan jelas dan teliti.</p>`
              : `<h1>${title}</h1><p>Disusun di SMP Negeri 4 Kota Serang oleh Uus Sri Rahayuningsih, S.Pd.</p><p>Tuliskan isi dokumen atau catatan penting di sini.</p>`;
    let safeHtml = sanitizeRichDocumentHtml(starterHtml);
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    if (!args.richDocumentHtml && !isExplicitToolCall && adapters && env) {
      const aiDoc = await generateWordDocumentHtmlWithAi({
        store,
        adapters,
        env,
        workspaceId,
        title,
        documentCategory,
        userMessage: userMessage || title,
        attachmentContext,
        mediaParts: attachmentMediaParts,
      });
      if (aiDoc) {
        safeHtml = aiDoc.html;
        providerUsed = aiDoc.provider;
        providerModel = aiDoc.model;
      }
    }

    const starter = buildStarterRpmContent({ topic: title, className: '8A', gradeLevel: '8', semester: '1' });
    let targetFolderId: string | null = null;
    if (typeof args.folderId === 'string' && args.folderId.trim()) {
      targetFolderId = args.folderId.trim();
    } else if (typeof args.folderQuery === 'string' && args.folderQuery.trim()) {
      const folders = await store.listActiveFolders(workspaceId, 'rpms');
      const matchedFolder = findBestByNameOrId(folders, undefined, args.folderQuery, (f) => f.id, (f) => f.name);
      targetFolderId = matchedFolder?.id ?? null;
    }
    const created = await store.createRpmDocument({
      workspaceId,
      folderId: targetFolderId,
      title,
      subject: 'Bahasa Inggris',
      gradeLevel: '8',
      semester: '1',
      standardType: documentCategory === 'rpm' ? 'standardized' : 'custom',
      content: {
        ...starter,
        editorMode: 'word_processor',
        richDocumentHtml: safeHtml,
        richDocumentMeta: {
          paperSize,
          orientation,
          marginPreset: 'normal',
          headerText: 'SMP Negeri 4 Kota Serang',
          footerText: 'Uus Sri Rahayuningsih, S.Pd.',
          showPageNumbers: true,
          documentCategory,
        },
      },
      changeSummary: providerUsed
        ? `Naskah Dokumen Word (${documentCategory}) disusun lengkap oleh Asisten Mengajar (${providerUsed})`
        : `Dokumen Word (${documentCategory}) dibuat oleh Asisten Mengajar`,
      createdBy: actorId,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'rpms',
      targetId: created.rpm.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.rpm.title },
    });
    await logMutationAudit('AI_WORD_DOCUMENT_CREATED', 'rpm', created.rpm.id, {
      title: created.rpm.title,
      documentCategory,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        providerUsed
          ? `Dokumen Word "${created.rpm.title}" (${documentCategory}) berhasil disusun naskah lengkapnya (${providerUsed}) dan siap disunting atau dicetak di menu Dokumen Word.`
          : `Dokumen Word "${created.rpm.title}" (${documentCategory}) berhasil dibuat dan siap disunting atau dicetak di menu Dokumen Word.`
      ),
      actionRoute: '/teacher/word',
      mutatedModule: 'rpm',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: { document: created.rpm },
    };
  }

  if (toolName === 'move_document_folder') {
    const rpms = await store.listActiveRpms(workspaceId);
    const target =
      findBestByNameOrId(rpms, args.rpmId ?? args.documentId, args.query, (r) => r.id, (r) => r.title) ??
      rpms[0] ??
      null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'RPM_NOT_FOUND',
        errorTitle: 'Dokumen Tidak Ditemukan',
        errorDetail: 'Dokumen yang akan dipindahkan tidak ditemukan.',
        reply: 'Dokumen yang akan dipindahkan tidak ditemukan.',
        actionRoute: '/teacher/word',
        mutatedModule: 'rpm',
      };
    }

    const folderQuery = typeof args.folderQuery === 'string' ? args.folderQuery.trim() : '';
    const toRoot = args.toRoot === true || args.folderId === null || /^(utama|root|luar)$/i.test(folderQuery);
    let targetFolderId: string | null = null;
    let targetFolderName = 'Folder Utama';

    if (!toRoot) {
      const folders = await store.listActiveFolders(workspaceId, 'rpms');
      const matchedFolder = findBestByNameOrId(folders, args.folderId, folderQuery, (f) => f.id, (f) => f.name);
      if (!matchedFolder) {
        return {
          ok: false,
          statusCode: 404,
          errorCode: 'FOLDER_NOT_FOUND',
          errorTitle: 'Folder Dokumen Tidak Ditemukan',
          errorDetail: 'Folder tujuan tidak ditemukan pada Dokumen Word / RPM.',
          reply: `Folder tujuan${folderQuery ? ` "${folderQuery}"` : ''} belum tersedia di Dokumen Word. Buat foldernya dulu atau sebut nama folder yang tepat.`,
          actionRoute: '/teacher/word',
          mutatedModule: 'rpm',
        };
      }
      targetFolderId = matchedFolder.id;
      targetFolderName = matchedFolder.name;
    }

    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'rpms',
      targetId: target.id,
      operation: 'update',
      beforeState: { moveFolderOnly: true, folderId: target.folderId ?? null, title: target.title },
    });
    const moved = await store.moveRpmDocument(workspaceId, target.id, targetFolderId);
    await logMutationAudit('AI_DOCUMENT_FOLDER_MOVED', 'rpm', target.id, {
      title: target.title,
      fromFolderId: target.folderId ?? null,
      toFolderId: targetFolderId,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Dokumen "${moved?.title ?? target.title}" dipindahkan ke folder "${targetFolderName}".`
      ),
      actionRoute: '/teacher/word',
      mutatedModule: 'rpm',
      mutationSnapshot: snap,
      data: { document: moved, folderId: targetFolderId },
    };
  }

  if (toolName === 'duplicate_rpm') {
    const rpms = await store.listActiveRpms(workspaceId);
    const source = findBestByNameOrId(rpms, args.rpmId, args.query, (r) => r.id, (r) => r.title) ?? rpms[0] ?? null;
    if (!source) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'RPM_NOT_FOUND',
        errorTitle: 'RPM Sumber Tidak Ditemukan',
        errorDetail: 'Dokumen RPM sumber tidak tersedia.',
        reply: 'Dokumen RPM sumber tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    const targetClass = String(args.className ?? '8B').trim();
    const dup = await store.duplicateRpmDocument({
      workspaceId,
      sourceRpmId: source.id,
      className: targetClass,
      createdBy: actorId,
    });
    if (!dup) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'RPM_NOT_FOUND',
        errorTitle: 'Gagal Menyalin RPM',
        errorDetail: 'Tidak dapat menggandakan RPM.',
        reply: 'Gagal menyalin RPM.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'rpms',
      targetId: dup.rpm.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: dup.rpm.title },
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`RPM "${source.title}" berhasil disalin menjadi "${dup.rpm.title}" untuk Kelas ${targetClass}.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'rpm',
      mutationSnapshot: snap,
      data: { rpm: dup.rpm },
    };
  }

  if (toolName === 'create_academic_calendar') {
    const dayMap: Array<[RegExp, CalendarWeekday]> = [
      [/\bsenin\b|\bmon\b/i, 'mon'],
      [/\bselasa\b|\btue\b/i, 'tue'],
      [/\brabu\b|\bwed\b/i, 'wed'],
      [/\bkamis\b|\bthu\b/i, 'thu'],
      [/\bjumat\b|\bfri\b/i, 'fri'],
      [/\bsabtu\b|\bsat\b/i, 'sat'],
    ];
    let meetingDays: CalendarWeekday[] = Array.isArray(args.meetingDays)
      ? (args.meetingDays.filter((d): d is CalendarWeekday =>
        d === 'mon' || d === 'tue' || d === 'wed' || d === 'thu' || d === 'fri' || d === 'sat'
      ))
      : [];
    if (meetingDays.length === 0 && typeof args.meetingDaysText === 'string') {
      meetingDays = dayMap.filter(([rx]) => rx.test(String(args.meetingDaysText))).map(([, code]) => code);
    }
    if (meetingDays.length === 0) {
      meetingDays = ['tue', 'thu'];
    }
    const rawGrade = String(args.gradeLevel ?? '8');
    const gradeLevel: '7' | '8' | '9' = rawGrade === '7' || rawGrade === '9' ? rawGrade : '8';
    const semester1Start = typeof args.semester1Start === 'string' && args.semester1Start ? args.semester1Start : '2026-07-13';
    const semester1End = typeof args.semester1End === 'string' && args.semester1End ? args.semester1End : '2026-12-18';
    const semester2Start = typeof args.semester2Start === 'string' && args.semester2Start ? args.semester2Start : '2027-01-04';
    const semester2End = typeof args.semester2End === 'string' && args.semester2End ? args.semester2End : '2027-06-18';
    const baseEvents = Array.isArray(args.events) ? (args.events as CalendarEvent[]) : SMPN4_SERANG_2026_2027_EVENTS.map((e) => ({ ...e }));
    const schedule = generateAnnualEnglishSchedule({
      semester1Start,
      semester1End,
      semester2Start,
      semester2End,
      meetingDays,
      events: baseEvents,
    });
    const years = await store.listAcademicYears(workspaceId);
    const activeYear = years.find((y) => y.isActive) ?? years[0] ?? null;
    const title = String(args.title ?? `Kalender Akademik Bahasa Inggris Kelas ${gradeLevel} (1 Tahun)`).trim();
    const created = await store.createAcademicCalendar({
      workspaceId,
      academicYearId: activeYear?.id ?? null,
      title,
      schoolName: typeof args.schoolName === 'string' && args.schoolName.trim() ? args.schoolName.trim() : 'SMP Negeri 4 Kota Serang',
      subject: typeof args.subject === 'string' && args.subject.trim() ? args.subject.trim() : 'Bahasa Inggris',
      gradeLevel,
      meetingsPerWeek: meetingDays.length,
      meetingDays,
      semester1Start,
      semester1End,
      semester2Start,
      semester2End,
      referenceFileId: null,
      referenceFileName: null,
      referenceFileMime: null,
      referenceExcerpt: typeof args.referenceExcerpt === 'string' ? args.referenceExcerpt : '',
      events: baseEvents,
      scheduleEntries: schedule.entries,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'academic_calendars',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.title },
    });
    await logMutationAudit('AI_ACADEMIC_CALENDAR_CREATED', 'academic_calendar', created.id, {
      title: created.title,
      gradeLevel,
      totalMeetings: created.scheduleEntries.length,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Kalender akademik "${created.title}" (Kelas ${gradeLevel}, ${created.scheduleEntries.length} pertemuan efektif 1 tahun) berhasil dibuat.`
      ),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'calendar',
      mutationSnapshot: snap,
      data: { calendar: created, stats: schedule.stats },
    };
  }

  if (toolName === 'add_calendar_event') {
    const cals = await store.listAcademicCalendars(workspaceId);
    const cal = findBestByNameOrId(cals, args.calendarId, args.query, (c) => c.id, (c) => c.title) ?? cals[0] ?? null;
    if (!cal) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'ACADEMIC_CALENDAR_NOT_FOUND',
        errorTitle: 'Kalender Akademik Tidak Ditemukan',
        errorDetail: 'Belum ada kalender akademik aktif.',
        reply: 'Belum ada kalender akademik aktif.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'calendar',
      };
    }
    const date = String(args.date ?? '2026-10-15');
    const evTitle = String(args.title ?? 'Agenda Sekolah Baru').trim();
    const newEv: CalendarEvent = {
      id: `ai-ev-${randomUUID().slice(0, 8)}`,
      date,
      endDate: typeof args.endDate === 'string' ? args.endDate : null,
      title: evTitle,
      category: (args.category === 'exam' || args.category === 'school_event' || args.category === 'ramadan' || args.category === 'semester_break'
        ? args.category
        : 'holiday') as CalendarEvent['category'],
      blocksTeaching: args.blocksTeaching !== false,
      source: 'manual',
    };
    const nextEvents = [...cal.events, newEv];
    const regen = generateAnnualEnglishSchedule({
      semester1Start: cal.semester1Start,
      semester1End: cal.semester1End,
      semester2Start: cal.semester2Start,
      semester2End: cal.semester2End,
      meetingDays: cal.meetingDays,
      events: nextEvents,
      existingEntries: cal.scheduleEntries,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'academic_calendars',
      targetId: cal.id,
      operation: 'update',
      beforeState: { events: cal.events, scheduleEntries: cal.scheduleEntries },
    });
    const updated = await store.updateAcademicCalendar(workspaceId, cal.id, {
      events: nextEvents,
      scheduleEntries: regen.entries,
    });
    await logMutationAudit('AI_CALENDAR_EVENT_ADDED', 'academic_calendar', cal.id, { date: newEv.date, title: newEv.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Agenda "${newEv.title}" (${newEv.date}) ditambahkan ke kalender dan jadwal pertemuan 1 tahun otomatis disesuaikan.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'calendar',
      mutationSnapshot: snap,
      data: { calendar: updated, event: newEv },
    };
  }

  if (toolName === 'update_calendar_slot') {
    const cals = await store.listAcademicCalendars(workspaceId);
    const cal = findBestByNameOrId(cals, args.calendarId, undefined, (c) => c.id, (c) => c.title) ?? cals[0] ?? null;
    if (!cal || cal.scheduleEntries.length === 0) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'CALENDAR_SLOT_NOT_FOUND',
        errorTitle: 'Slot Jadwal Tidak Ditemukan',
        errorDetail: 'Kalender atau slot pertemuan tidak tersedia.',
        reply: 'Slot jadwal pertemuan pada kalender tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'calendar',
      };
    }
    const targetSlot =
      findBestByNameOrId(cal.scheduleEntries, args.slotId, args.query, (s) => s.id, (s) => `${s.date} ${s.topic}`) ??
      cal.scheduleEntries[0];
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'academic_calendars',
      targetId: cal.id,
      operation: 'update',
      beforeState: { events: cal.events, scheduleEntries: cal.scheduleEntries },
    });
    const nextSlots = cal.scheduleEntries.map((s) =>
      s.id === targetSlot.id
        ? {
          ...s,
          topic: typeof args.topic === 'string' && args.topic.trim() ? args.topic.trim() : s.topic,
          meetingSpan: typeof args.meetingSpan === 'number' ? args.meetingSpan : s.meetingSpan,
        }
        : s
    );
    const updated = await store.updateAcademicCalendar(workspaceId, cal.id, { scheduleEntries: nextSlots });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Topik pertemuan tanggal ${targetSlot.date} di kalender akademik berhasil diperbarui.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'calendar',
      mutationSnapshot: snap,
      data: { calendar: updated },
    };
  }

  if (toolName === 'reschedule_calendar_slot') {
    const cals = await store.listAcademicCalendars(workspaceId);
    const cal = findBestByNameOrId(cals, args.calendarId, args.calendarQuery, (c) => c.id, (c) => c.title) ?? cals[0] ?? null;
    if (!cal || cal.scheduleEntries.length === 0) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'CALENDAR_SLOT_NOT_FOUND',
        errorTitle: 'Slot Pertemuan Tidak Ditemukan',
        errorDetail: 'Kalender akademik atau slot pertemuan tidak tersedia.',
        reply: 'Kalender akademik atau jadwal pertemuan yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'calendar',
      };
    }
    const fromDateQuery = typeof args.fromDate === 'string' ? args.fromDate : undefined;
    const targetSlot =
      findBestByNameOrId(cal.scheduleEntries, args.slotId, fromDateQuery ?? args.query, (s) => s.id, (s) => `${s.date} ${s.topic}`) ??
      cal.scheduleEntries[0];
    let toDate = typeof args.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.toDate) ? args.toDate : '';
    if (!toDate) {
      const baseMs = Date.parse(`${targetSlot.date}T00:00:00.000Z`);
      toDate = Number.isFinite(baseMs) ? new Date(baseMs + 7 * 86400_000).toISOString().slice(0, 10) : targetSlot.date;
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'academic_calendars',
      targetId: cal.id,
      operation: 'update',
      beforeState: { events: cal.events, scheduleEntries: cal.scheduleEntries },
    });
    const nextSlots = cal.scheduleEntries
      .map((s) =>
        s.id === targetSlot.id
          ? {
            ...s,
            date: toDate,
            topic: typeof args.topic === 'string' && args.topic.trim() ? args.topic.trim() : s.topic,
          }
          : s
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    const updated = await store.updateAcademicCalendar(workspaceId, cal.id, { scheduleEntries: nextSlots });
    await logMutationAudit('AI_CALENDAR_SLOT_RESCHEDULED', 'academic_calendar', cal.id, {
      slotId: targetSlot.id,
      fromDate: targetSlot.date,
      toDate,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Jadwal pertemuan "${targetSlot.topic}" digeser dari ${targetSlot.date} ke ${toDate}.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'calendar',
      mutationSnapshot: snap,
      data: { calendar: updated, fromDate: targetSlot.date, toDate, slotId: targetSlot.id },
    };
  }

  if (toolName === 'create_assessment') {
    const title = String(args.title ?? 'Kuis Latihan Bahasa Inggris').trim();
    const category =
      args.category === 'formal_exam'
        ? 'formal_exam'
        : args.category === 'standard_quiz'
          ? 'standard_quiz'
          : 'practice';
    const rawGrade = String(args.gradeLevel ?? '8');
    const gradeLevel: '7' | '8' | '9' = rawGrade === '7' || rawGrade === '9' ? rawGrade : '8';
    const durationMinutes =
      typeof args.durationMinutes === 'number' && Number.isFinite(args.durationMinutes)
        ? Math.min(360, Math.max(5, Math.floor(args.durationMinutes)))
        : 30;
    const requestedCount =
      typeof args.questionCount === 'number' && Number.isFinite(args.questionCount)
        ? Math.min(30, Math.max(1, Math.floor(args.questionCount)))
        : undefined;

    let questions: AssessmentQuestion[] = [
      {
        id: 'q1',
        type: 'multiple_choice',
        prompt: `Choose the best expression related to ${title}.`,
        points: 100,
        options: [
          { id: 'A', label: 'Good morning, how are you today?' },
          { id: 'B', label: 'Yes, yesterday morning' },
          { id: 'C', label: 'Thank you very much' },
          { id: 'D', label: 'See you tomorrow afternoon' },
        ],
        answerKey: 'A',
        numericTolerance: 0,
      },
    ];
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    if (args.answerSheetMode === true) {
      const sheetCount = requestedCount ?? 10;
      const weights = distributeQuestionPoints(sheetCount, 100);
      questions = Array.from({ length: sheetCount }, (_, idx) => ({
        id: `q${idx + 1}`,
        type: 'multiple_choice' as const,
        prompt: `Nomor ${idx + 1}`,
        points: weights[idx] ?? 10,
        options: [
          { id: 'A', label: 'A' },
          { id: 'B', label: 'B' },
          { id: 'C', label: 'C' },
          { id: 'D', label: 'D' },
        ],
        answerKey: 'A',
        numericTolerance: 0,
      }));
    } else if (!isExplicitToolCall && adapters && env) {
      const aiQuiz = await generateAssessmentQuestionsWithAi({
        store,
        adapters,
        env,
        workspaceId,
        title,
        gradeLevel,
        category,
        questionCount: requestedCount ?? 5,
        startIndex: 1,
        totalPointsTarget: 100,
        userMessage: userMessage || title,
        attachmentContext,
        mediaParts: attachmentMediaParts,
      });
      if (aiQuiz && aiQuiz.questions.length > 0) {
        questions = aiQuiz.questions;
        providerUsed = aiQuiz.provider;
        providerModel = aiQuiz.model;
      }
    }

    const created = await store.createAssessment({
      workspaceId,
      folderId: typeof args.folderId === 'string' ? args.folderId : null,
      classId: null,
      academicYearId: null,
      title,
      category,
      mode: category === 'practice' ? 'practice' : 'standard',
      durationMinutes,
      startAt: null,
      endAt: null,
      maxAttempts: 2,
      requireSeb: false,
      sebConfigKeyHash: null,
      questions,
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'assessments',
      targetId: created.assessment.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.assessment.title },
    });
    await logMutationAudit('AI_ASSESSMENT_CREATED', 'assessment', created.assessment.id, {
      title: created.assessment.title,
      questionCount: questions.length,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        providerUsed
          ? `Draf kuis "${created.assessment.title}" berhasil dibuat dengan ${questions.length} soal (${providerUsed}, total bobot 100 poin). Ibu bisa langsung meninjau atau menerbitkannya di Kuis & Ujian Live.`
          : `Draf kuis "${created.assessment.title}" berhasil dibuat dengan ${questions.length} soal. Ibu dapat menambah soal interaktif lalu menerbitkannya kapan saja.`
      ),
      actionRoute: '/teacher/assessments',
      mutatedModule: 'assessments',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: { assessment: created.assessment, version: created.version, questions },
    };
  }

  if (toolName === 'update_assessment') {
    const list = await store.listActiveAssessments(workspaceId);
    const target = findBestByNameOrId(list, args.assessmentId, args.query, (a) => a.id, (a) => a.title) ?? list[0] ?? null;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'ASSESSMENT_NOT_FOUND',
        errorTitle: 'Kuis Tidak Ditemukan',
        errorDetail: 'Paket kuis tidak ditemukan.',
        reply: 'Paket kuis yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/assessments',
        mutatedModule: 'assessments',
      };
    }
    const latestVer = await store.getLatestAssessmentVersion(workspaceId, target.id);
    const existingQuestions = Array.isArray(latestVer?.questionsSnapshot) ? latestVer.questionsSnapshot : [];
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'assessments',
      targetId: target.id,
      operation: 'update',
      beforeState: {
        title: target.title,
        durationMinutes: target.durationMinutes,
        ...(existingQuestions.length > 0 ? { questions: existingQuestions } : {}),
      },
    });

    const nextTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : target.title;
    const rawGrade = String(args.gradeLevel ?? '8');
    const gradeLevel: '7' | '8' | '9' = rawGrade === '7' || rawGrade === '9' ? rawGrade : '8';
    const addCount =
      typeof args.addQuestionCount === 'number' && Number.isFinite(args.addQuestionCount)
        ? Math.min(20, Math.max(1, Math.floor(args.addQuestionCount)))
        : 0;
    const replaceCount =
      typeof args.replaceQuestionCount === 'number' && Number.isFinite(args.replaceQuestionCount)
        ? Math.min(30, Math.max(1, Math.floor(args.replaceQuestionCount)))
        : 0;

    let nextQuestions: AssessmentQuestion[] | undefined;
    let providerUsed: string | undefined;
    let providerModel: string | undefined;

    if (replaceCount > 0 || addCount > 0) {
      const genCount = replaceCount > 0 ? replaceCount : addCount;
      const startIndex = replaceCount > 0 ? 1 : existingQuestions.length + 1;
      let newItems: AssessmentQuestion[] | null = null;
      if (!isExplicitToolCall && adapters && env) {
        const aiAdded = await generateAssessmentQuestionsWithAi({
          store,
          adapters,
          env,
          workspaceId,
          title: nextTitle,
          gradeLevel,
          category: target.category,
          questionCount: genCount,
          startIndex,
          totalPointsTarget: 100,
          userMessage: userMessage || nextTitle,
          attachmentContext,
          mediaParts: attachmentMediaParts,
        });
        if (aiAdded && aiAdded.questions.length > 0) {
          newItems = aiAdded.questions;
          providerUsed = aiAdded.provider;
          providerModel = aiAdded.model;
        }
      }
      if (!newItems) {
        newItems = Array.from({ length: genCount }, (_, idx) => ({
          id: `q${startIndex + idx}`,
          type: 'multiple_choice' as const,
          prompt: `Question ${startIndex + idx} for ${nextTitle}.`,
          points: 10,
          options: [
            { id: 'A', label: 'Option A' },
            { id: 'B', label: 'Option B' },
            { id: 'C', label: 'Option C' },
            { id: 'D', label: 'Option D' },
          ],
          answerKey: 'A',
          numericTolerance: 0,
        }));
      }

      const combined = replaceCount > 0 ? newItems : [...existingQuestions, ...newItems];
      const balancedWeights = distributeQuestionPoints(combined.length, 100);
      nextQuestions = combined.map((q, idx) => ({
        ...q,
        points: balancedWeights[idx] ?? q.points,
      }));
    }

    const updated = await store.updateAssessment({
      workspaceId,
      assessmentId: target.id,
      title: nextTitle,
      durationMinutes: typeof args.durationMinutes === 'number' ? args.durationMinutes : undefined,
      ...(nextQuestions ? { questions: nextQuestions } : {}),
    });
    await logMutationAudit('AI_ASSESSMENT_UPDATED', 'assessment', target.id, {
      title: updated?.assessment.title ?? nextTitle,
      totalQuestions: nextQuestions?.length ?? existingQuestions.length,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        nextQuestions
          ? `Kuis "${updated?.assessment.title ?? target.title}" diperbarui menjadi ${nextQuestions.length} soal${providerUsed ? ` (${providerUsed})` : ''} dengan total bobot persis 100 poin.`
          : `Kuis "${updated?.assessment.title ?? target.title}" berhasil diperbarui.`
      ),
      actionRoute: '/teacher/assessments',
      mutatedModule: 'assessments',
      ...(providerUsed ? { providerUsed } : {}),
      ...(providerModel ? { providerModel } : {}),
      mutationSnapshot: snap,
      data: {
        assessment: updated?.assessment,
        ...(updated?.version ? { version: updated.version } : {}),
        ...(nextQuestions ? { questions: nextQuestions } : {}),
      },
    };
  }

  if (toolName === 'create_manual_grade') {
    const students = await store.listActiveStudents(workspaceId);
    const matchedStudent = findBestByNameOrId(
      students,
      args.studentId,
      args.studentQuery ?? args.studentName,
      (s) => s.id,
      (s) => `${s.fullName} ${s.studentCode}`
    );
    const studentName = matchedStudent?.fullName ?? String(args.studentName ?? args.studentQuery ?? 'Siswa Kelas 8A').trim();
    const assessmentTitle = String(args.assessmentTitle ?? 'Tugas Bahasa Inggris').trim();
    const score = typeof args.score === 'number' ? args.score : 85;
    const res = await store.createManualGrade({
      workspaceId,
      studentId: matchedStudent?.id ?? null,
      studentNameSnapshot: studentName,
      classNameSnapshot: String(args.className ?? '8A'),
      assessmentTitleSnapshot: assessmentTitle,
      score,
      status: 'confirmed',
      actorId,
      reason: 'Dicatat lewat Asisten Mengajar',
    });
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'grades',
      targetId: res.grade.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, studentName, score },
    });
    await logMutationAudit('AI_GRADE_CREATED', 'grade', res.grade.id, { studentName, score });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Nilai ${res.grade.score} untuk ${res.grade.studentNameSnapshot} (${res.grade.assessmentTitleSnapshot}) berhasil dicatat di Daftar Nilai.`),
      actionRoute: '/teacher/grades',
      mutatedModule: 'grades',
      mutationSnapshot: snap,
      data: { grade: res.grade },
    };
  }

  if (toolName === 'update_grade') {
    const grades = await store.listGrades(workspaceId);
    const target = findBestByNameOrId(
      grades,
      args.gradeId,
      args.query,
      (g) => g.id,
      (g) => `${g.studentNameSnapshot} ${g.assessmentTitleSnapshot}`
    );
    const nextScore = typeof args.score === 'number' ? args.score : 88;
    if (!target) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'GRADE_NOT_FOUND',
        errorTitle: 'Nilai Tidak Ditemukan',
        errorDetail: 'Entri nilai yang dimaksud tidak ditemukan.',
        reply: 'Catatan nilai siswa yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/grades',
        mutatedModule: 'grades',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'grades',
      targetId: target.id,
      operation: 'update',
      beforeState: { score: target.score, status: target.status },
    });
    const res = await store.confirmOrPublishGrade({
      workspaceId,
      gradeId: target.id,
      score: nextScore,
      status: target.status === 'published' ? 'published' : 'confirmed',
      actorId,
      reason: 'Diperbarui lewat Asisten Mengajar',
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Nilai ${target.studentNameSnapshot} (${target.assessmentTitleSnapshot}) diubah dari ${target.score} menjadi ${nextScore}.`),
      actionRoute: '/teacher/grades',
      mutatedModule: 'grades',
      mutationSnapshot: snap,
      data: { grade: res?.grade },
    };
  }

  if (toolName === 'create_ai_session') {
    const rawTitle = String(args.title ?? 'Obrolan Baru').trim().slice(0, 120);
    const created = await createAiChatSessionRecord(
      cache,
      workspaceId,
      {
        title: rawTitle.length >= 2 ? rawTitle : 'Obrolan Baru',
        pinned: args.pinned === true,
        activeRouteHint: typeof args.activeRouteHint === 'string' ? args.activeRouteHint : undefined,
      },
      store
    );
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'ai_chat_sessions',
      targetId: created.id,
      operation: 'soft_delete',
      beforeState: { createdByAi: true, title: created.title },
    });
    await logMutationAudit('AI_SESSION_CREATED', 'ai_chat_session', created.id, { title: created.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Sesi obrolan baru "${created.title}" berhasil dibuat. Klik Batalkan Perubahan bila ingin menghapusnya kembali.`
      ),
      actionRoute: '/teacher/dashboard',
      mutatedModule: 'ai_sessions',
      mutationSnapshot: snap,
      data: { session: created },
    };
  }

  if (toolName === 'rename_ai_session') {
    const sessions = await listAiChatSessions(cache, workspaceId, store);
    const explicitId = typeof args.sessionId === 'string' ? args.sessionId.trim() : '';
    const newTitle = String(args.newTitle ?? args.title ?? '').trim().slice(0, 120);
    const target = explicitId
      ? sessions.find((s) => s.id === explicitId) ?? null
      : findBestByNameOrId(sessions, undefined, args.query, (s) => s.id, (s) => s.title) ?? sessions[0] ?? null;
    if (!target || newTitle.length < 2) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'AI_SESSION_NOT_FOUND',
        errorTitle: 'Sesi Obrolan Tidak Ditemukan',
        errorDetail: 'Pilih sesi obrolan yang tersedia dan masukkan nama baru minimal 2 karakter.',
        reply: 'Sesi obrolan tidak ditemukan atau judul baru terlalu singkat.',
        actionRoute: '/teacher/dashboard',
        mutatedModule: 'ai_sessions',
      };
    }
    const snap = await store.createAiMutationSnapshot({
      workspaceId,
      targetTable: 'ai_chat_sessions',
      targetId: target.id,
      operation: 'update',
      beforeState: { title: target.title, pinned: target.pinned },
    });
    const res = await updateAiChatSessionRecord(cache, workspaceId, target.id, { title: newTitle }, store);
    await logMutationAudit('AI_SESSION_RENAMED', 'ai_chat_session', target.id, {
      oldTitle: target.title,
      newTitle,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Judul sesi obrolan diubah dari "${target.title}" menjadi "${newTitle}".`),
      actionRoute: '/teacher/dashboard',
      mutatedModule: 'ai_sessions',
      mutationSnapshot: snap,
      data: { session: res?.updated ?? target },
    };
  }

  return {
    ok: false,
    statusCode: 422,
    errorCode: 'UNSUPPORTED_TOOL',
    errorTitle: 'Perintah Belum Dikenali',
    errorDetail: `Aksi ${toolName} tidak dikenali.`,
    reply: 'Maaf, perintah tersebut belum dikenali.',
    actionRoute: '/teacher/dashboard',
    mutatedModule: 'dashboard',
  };
}

export async function prepareTier2Workflow(params: {
  store: WorkspaceStore;
  cache?: AdapterRegistry['cache'];
  workspaceId: string;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<{
  argsJson: Record<string, unknown>;
  impactSummary: string;
  actionRoute: string;
}> {
  const { store, cache, workspaceId, toolName, args } = params;
  const enriched = { ...args };
  let impactSummary = 'Perubahan ini mengubah data penting atau menghapus entri ke Tempat Sampah.';
  let actionRoute = '/teacher/dashboard';

  if (toolName === 'update_material_visibility') {
    actionRoute = '/teacher/materials';
    const vis = String(args.visibility ?? 'public');
    impactSummary =
      vis === 'public'
        ? 'Bahan ajar yang dipilih akan dapat dibuka oleh pengunjung halaman portofolio publik.'
        : vis === 'class'
          ? 'Bahan ajar hanya dapat dibuka oleh siswa pada kelas yang dituju.'
          : 'Bahan ajar akan dikembalikan menjadi arsip pribadi guru.';
  } else if (toolName === 'publish_grades') {
    actionRoute = '/teacher/grades';
    impactSummary = 'Nilai siswa akan langsung tampil di Portal Siswa masing-masing.';
  } else if (toolName === 'publish_assessment') {
    actionRoute = '/teacher/assessments';
    impactSummary = 'Paket kuis akan berstatus aktif dan siap digunakan oleh siswa maupun Ruang Live.';
  } else if (toolName === 'create_live_session') {
    actionRoute = '/teacher/assessments';
    const assessments = await store.listActiveAssessments(workspaceId);
    const match = findBestByNameOrId(assessments, args.assessmentId, args.query, (a) => a.id, (a) => a.title) ?? assessments[0];
    if (match) enriched.assessmentId = match.id;
    impactSummary = `Ruang kuis live baru dengan kode PIN 6 digit akan dibuka${match ? ` untuk "${match.title}"` : ''}.`;
  } else if (toolName === 'control_live_session') {
    actionRoute = '/teacher/assessments';
    const sessions = await store.listLiveSessions(workspaceId);
    const match =
      sessions.find((s) => s.id === args.sessionId || (typeof args.roomPin === 'string' && s.roomPin === args.roomPin)) ??
      sessions.find((s) => s.status !== 'ended') ??
      sessions[0];
    if (match) enriched.sessionId = match.id;
    const act = String(args.action ?? 'pause');
    const actText =
      act === 'lock'
        ? 'mengunci masuk peserta baru'
        : act === 'unlock'
          ? 'membuka kembali kunci masuk peserta'
          : act === 'resume'
            ? 'melanjutkan jalannya kuis'
            : act === 'end'
              ? 'menutup sesi ruang live secara penuh'
              : 'menjeda sementara waktu pengerjaan siswa';
    impactSummary = `Ruang live${match ? ` (PIN ${match.roomPin})` : ''} akan diubah untuk ${actText}.`;
  } else if (toolName === 'restore_rpm_version') {
    actionRoute = '/teacher/rpm';
    const rpms = await store.listActiveRpms(workspaceId);
    const match = findBestByNameOrId(rpms, args.rpmId, args.query, (r) => r.id, (r) => r.title) ?? rpms[0];
    if (match) enriched.rpmId = match.id;
    const ver = Number(args.versionNumber ?? 1);
    impactSummary = `Dokumen RPM${match ? ` "${match.title}"` : ''} akan dipulihkan ke salinan versi v${ver} sebagai versi baru.`;
  } else if (toolName === 'promote_student') {
    actionRoute = '/teacher/students';
    const students = await store.listActiveStudents(workspaceId);
    const stu = findBestByNameOrId(students, args.studentId, args.studentQuery ?? args.query, (s) => s.id, (s) => `${s.fullName} ${s.studentCode}`);
    const classes = await store.listActiveClasses(workspaceId);
    const cls = findBestByNameOrId(classes, args.classId, args.className, (c) => c.id, (c) => c.name);
    if (stu) enriched.studentId = stu.id;
    if (cls) enriched.classId = cls.id;
    impactSummary = `${stu ? stu.fullName : 'Siswa yang dipilih'} akan dipindahkan atau dinaikkan ke Kelas ${cls ? cls.name : String(args.className ?? 'tujuan')} dengan tetap menyimpan riwayat kelas sebelumnya.`;
  } else if (toolName === 'publish_lkm_material') {
    actionRoute = '/teacher/materials';
    const rpms = await store.listActiveRpms(workspaceId);
    const match = findBestByNameOrId(
      rpms,
      args.rpmId,
      args.query,
      (r) => r.id,
      (r) => `${r.title} ${r.content.worksheet?.title ?? ''} ${r.content.topic ?? ''}`
    ) ?? rpms[0];
    if (match) enriched.rpmId = match.id;
    const vis = String(args.visibility ?? 'class');
    const clsLabel = typeof args.className === 'string' && args.className ? ` Kelas ${args.className}` : '';
    impactSummary =
      vis === 'public'
        ? `Lembar Kerja Murid (LKM)${match ? ` dari "${match.title}"` : ''} akan diterbitkan sebagai Bahan Ajar yang dapat dilihat publik.`
        : `Lembar Kerja Murid (LKM)${match ? ` dari "${match.title}"` : ''} akan diterbitkan ke Bahan Ajar untuk siswa${clsLabel}.`;
  } else if (toolName === 'publish_word_document_material') {
    actionRoute = '/teacher/materials';
    const rpms = await store.listActiveRpms(workspaceId);
    const match = findBestByNameOrId(
      rpms,
      args.rpmId ?? args.documentId,
      args.query,
      (r) => r.id,
      (r) => `${r.title} ${r.content.richDocumentMeta?.documentCategory ?? ''}`
    ) ?? rpms[0];
    if (match) enriched.rpmId = match.id;
    const vis = String(args.visibility ?? 'class');
    const clsLabel = typeof args.className === 'string' && args.className ? ` Kelas ${args.className}` : '';
    impactSummary =
      vis === 'public'
        ? `Dokumen Word${match ? ` "${match.title}"` : ''} akan dibagikan ke Bahan Ajar dengan akses publik.`
        : vis === 'private'
          ? `Dokumen Word${match ? ` "${match.title}"` : ''} akan disimpan ke Bahan Ajar sebagai arsip pribadi guru.`
          : `Dokumen Word${match ? ` "${match.title}"` : ''} akan dibagikan ke Bahan Ajar untuk siswa${clsLabel}.`;
  } else if (toolName === 'publish_form') {
    actionRoute = '/teacher/forms';
    impactSummary = 'Formulir akan dibuka untuk menerima tanggapan baru.';
  } else if (toolName === 'approve_form_submission' || toolName === 'reject_form_submission') {
    actionRoute = '/teacher/forms';
    const resolved = await resolveTargetPendingSubmission({ store, workspaceId, args });
    if (resolved) {
      enriched.formId = resolved.form.id;
      enriched.submissionId = resolved.submission.id;
    }
    const respondent = resolved
      ? extractSubmissionRespondentLabel(resolved.submission.answersJson, resolved.submission.id)
      : 'responden menunggu';
    const formTitle = resolved ? ` "${resolved.form.title}"` : '';
    if (toolName === 'approve_form_submission') {
      const regNote =
        resolved?.form.purpose === 'registration'
          ? ' dan profil siswa beserta izin wali murid akan didaftarkan secara otomatis bila lengkap'
          : '';
      impactSummary = `Kiriman formulir${formTitle} dari ${respondent} akan ditandai Disetujui${regNote}.`;
    } else {
      impactSummary = `Kiriman formulir${formTitle} dari ${respondent} akan ditandai Ditolak.`;
    }
  } else if (toolName === 'grant_parental_consent') {
    actionRoute = '/teacher/students';
    impactSummary = 'Izin orang tua/wali akan dicatat agar akun siswa di bawah 18 tahun dapat diaktifkan.';
  } else if (toolName === 'restore_trash_item') {
    actionRoute = '/teacher/trash';
    const trash = await store.listTrashRecords(workspaceId);
    const match = findBestByNameOrId(trash, args.recordId, args.query, (t) => t.id, (t) => t.entityTitleSnapshot || t.entityId);
    if (match) enriched.recordId = match.id;
    impactSummary = `Data${match?.entityTitleSnapshot ? ` "${match.entityTitleSnapshot}"` : ''} akan dipulihkan dari Tempat Sampah.`;
  } else if (toolName === 'delete_ai_session') {
    actionRoute = '/teacher/dashboard';
    const sessions = await listAiChatSessions(cache, workspaceId, store);
    const match =
      findBestByNameOrId(sessions, args.sessionId, args.query, (s) => s.id, (s) => s.title) ?? sessions[0] ?? null;
    if (match) enriched.sessionId = match.id;
    impactSummary = `Sesi obrolan Asisten Mengajar${match ? ` "${match.title}"` : ''} beserta riwayat pesannya akan dihapus.`;
  } else if (toolName.startsWith('delete_') || toolName === 'bulk_delete') {
    actionRoute = toolName.includes('grade')
      ? '/teacher/grades'
      : toolName.includes('class') || toolName.includes('student') || toolName.includes('announcement') || toolName.includes('academic_year')
        ? '/teacher/students'
        : toolName.includes('form')
          ? '/teacher/forms'
          : toolName.includes('assessment')
            ? '/teacher/assessments'
            : toolName.includes('rpm') || toolName.includes('curriculum') || toolName.includes('calendar')
              ? '/teacher/rpm'
              : '/teacher/materials';
    impactSummary = 'Data target akan dihapus dari daftar aktif (sebagian besar modul masih tersimpan aman di Tempat Sampah selama 30 hari).';
  } else if (toolName === 'run_maintenance_sweep') {
    actionRoute = '/teacher/settings';
    impactSummary = 'Sistem akan membersihkan item Tempat Sampah yang melewati masa simpan 30 hari dan berkas koreksi foto/suara melewati 180 hari.';
  } else if (toolName === 'create_workspace_backup_snapshot') {
    actionRoute = '/teacher/settings';
    impactSummary = 'Sistem akan membuat salinan cadangan terenkripsi data ruang kerja ke penyimpanan awan.';
  } else if (toolName === 'purge_public_cache') {
    actionRoute = '/teacher/settings';
    impactSummary = 'Sistem akan menyegarkan tampilan halaman publik portofolio dan daftar materi terbuka di seluruh jaringan.';
  } else if (toolName === 'permanent_delete') {
    actionRoute = '/teacher/trash';
    impactSummary = 'Penghapusan permanen dilindungi verifikasi khusus pada halaman Tempat Sampah.';
  }

  enriched.__impactSummary = impactSummary;
  enriched.__actionRoute = actionRoute;
  return { argsJson: enriched, impactSummary, actionRoute };
}

export async function executeTier2Tool(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  actorId: string;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<TierExecutionOutcome> {
  const { store, adapters, env, workspaceId, actorId, toolName, args } = params;

  const logTier2 = async (action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) => {
    await store.appendAuditLog({
      workspaceId,
      actorType: 'ai_class_b',
      actorId,
      action,
      resourceType,
      resourceId,
      metadata,
    });
  };

  if (toolName === 'publish_lkm_material') {
    const rpms = await store.listActiveRpms(workspaceId);
    const explicitId = typeof args.rpmId === 'string' && args.rpmId.trim() ? args.rpmId.trim() : undefined;
    const rpm =
      findBestByNameOrId(
        rpms,
        explicitId,
        args.query,
        (r) => r.id,
        (r) => `${r.title} ${r.content.worksheet?.title ?? ''} ${r.content.topic ?? ''} ${r.content.className ?? ''}`
      ) ?? (explicitId ? null : rpms[0] ?? null);
    if (!rpm) {
      return {
        ok: false,
        reply: 'Dokumen RPM / LKM yang akan diterbitkan tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'materials',
      };
    }
    const visParsed = MaterialVisibilitySchema.safeParse(args.visibility ?? 'class');
    const visibility: MaterialVisibility = visParsed.success ? visParsed.data : 'class';
    const targetClassQuery =
      typeof args.className === 'string' && args.className.trim()
        ? args.className.trim()
        : rpm.content.className || `${rpm.gradeLevel}A`;
    const activeClasses = await store.listActiveClasses(workspaceId);
    const matchedClass =
      findBestByNameOrId(activeClasses, args.classId, targetClassQuery, (c) => c.id, (c) => c.name) ??
      activeClasses.find((c) => c.gradeLevel === rpm.gradeLevel) ??
      null;
    const classIds = visibility === 'class' && matchedClass ? [matchedClass.id] : [];
    const ws = rpm.content.worksheet;
    const lkmTitle =
      (typeof args.title === 'string' && args.title.trim()) ||
      ws?.title ||
      `LKM - ${rpm.content.topic || rpm.title}`;
    const activityLines = (ws?.activities ?? []).map(
      (a, idx) =>
        `${idx + 1}. ${a.title}\n   Petunjuk: ${a.instruction}\n${a.prompts.map((p) => `   - ${p}`).join('\n')}`
    );
    const contentText = pseudonymizeStudentText(
      [
        lkmTitle,
        ws?.subtitle || `Bahasa Inggris | Kelas ${rpm.gradeLevel} | Semester ${rpm.semester}`,
        ws?.materialSummary || rpm.content.learningMaterials || '',
        ws?.instructions ? `Petunjuk: ${ws.instructions}` : '',
        activityLines.join('\n\n'),
        ws?.reflectionPrompts?.length ? `Refleksi:\n- ${ws.reflectionPrompts.join('\n- ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      {}
    );
    const createdMat = await store.createMaterial({
      workspaceId,
      folderId: typeof args.folderId === 'string' ? args.folderId : null,
      title: lkmTitle,
      subject: rpm.subject || 'Bahasa Inggris',
      description: `Lembar Kerja Murid (LKM) dari ${rpm.title}`,
      contentText,
      visibility,
      classIds,
      currentFileId: null,
    });
    await logTier2('AI_LKM_MATERIAL_PUBLISHED', 'material', createdMat.id, {
      rpmId: rpm.id,
      visibility,
      classIds,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `LKM "${createdMat.title}" berhasil diterbitkan ke Bahan Ajar${matchedClass && visibility === 'class' ? ` untuk Kelas ${matchedClass.name}` : ` (${visibility})`}.`
      ),
      actionRoute: '/teacher/materials',
      mutatedModule: 'materials',
      data: { material: createdMat, rpmId: rpm.id },
    };
  }

  if (toolName === 'publish_word_document_material') {
    const rpms = await store.listActiveRpms(workspaceId);
    const explicitId = typeof (args.rpmId ?? args.documentId) === 'string' ? String(args.rpmId ?? args.documentId).trim() : '';
    const doc =
      findBestByNameOrId(
        rpms,
        explicitId || undefined,
        args.query,
        (r) => r.id,
        (r) => `${r.title} ${r.content.richDocumentMeta?.documentCategory ?? ''} ${r.content.topic ?? ''}`
      ) ?? (explicitId ? null : rpms[0] ?? null);
    if (!doc) {
      return {
        ok: false,
        reply: 'Dokumen Word yang akan dibagikan tidak ditemukan.',
        actionRoute: '/teacher/word',
        mutatedModule: 'materials',
      };
    }
    const visParsed = MaterialVisibilitySchema.safeParse(args.visibility ?? 'class');
    const visibility: MaterialVisibility = visParsed.success ? visParsed.data : 'class';
    const targetClassQuery =
      typeof args.className === 'string' && args.className.trim()
        ? args.className.trim()
        : doc.content.className || `${doc.gradeLevel}A`;
    const activeClasses = await store.listActiveClasses(workspaceId);
    const matchedClass =
      findBestByNameOrId(activeClasses, args.classId, targetClassQuery, (c) => c.id, (c) => c.name) ??
      activeClasses.find((c) => c.gradeLevel === doc.gradeLevel) ??
      null;
    const classIds = visibility === 'class' && matchedClass ? [matchedClass.id] : [];
    const matTitle = (typeof args.title === 'string' && args.title.trim()) || doc.title;
    const rawPlain = (doc.content.richDocumentHtml ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|h1|h2|h3|h4|li|tr|div)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const contentText = pseudonymizeStudentText(rawPlain || matTitle, {});
    const createdMat = await store.createMaterial({
      workspaceId,
      folderId: typeof args.folderId === 'string' ? args.folderId : null,
      title: matTitle,
      subject: doc.subject || 'Bahasa Inggris',
      description: `Dibagikan dari Dokumen Word: ${doc.title}`,
      contentText,
      visibility,
      classIds,
      currentFileId: null,
    });
    await logTier2('AI_WORD_DOCUMENT_PUBLISHED_MATERIAL', 'material', createdMat.id, {
      documentId: doc.id,
      visibility,
      classIds,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Dokumen "${createdMat.title}" berhasil dibagikan ke Bahan Ajar${matchedClass && visibility === 'class' ? ` untuk Kelas ${matchedClass.name}` : ` (${visibility})`}.`
      ),
      actionRoute: '/teacher/materials',
      mutatedModule: 'materials',
      data: { material: createdMat, documentId: doc.id },
    };
  }

  if (toolName === 'update_material_visibility') {
    const explicitId = typeof args.materialId === 'string' ? args.materialId.trim() : '';
    const visParsed = MaterialVisibilitySchema.safeParse(args.visibility ?? 'public');
    const mats = await store.listAccessibleMaterials({ workspaceId, role: 'owner', enrolledClassIds: [] });
    const before = explicitId
      ? mats.find((m) => m.id === explicitId) ?? null
      : findBestByNameOrId(mats, undefined, args.query, (m) => m.id, (m) => m.title);
    if (!before || !visParsed.success) {
      return {
        ok: false,
        reply: 'Target bahan ajar atau pilihan visibilitas tidak ditemukan.',
        actionRoute: '/teacher/materials',
        mutatedModule: 'materials',
      };
    }
    const updated = await store.updateMaterial(workspaceId, before.id, { visibility: visParsed.data });
    if (before.visibility === 'public' && visParsed.data !== 'public') {
      try {
        await adapters.edgeCache.purgeUrls([
          `${env.PUBLIC_PORTFOLIO_URL}/materials/${before.id}`,
          `${env.PUBLIC_PORTFOLIO_URL}/`,
          `${env.APP_BASE_URL}/api/v1/public/materials`,
          `${env.APP_BASE_URL}/api/v1/materials/${before.id}/signed-url`,
        ]);
      } catch (err) {
        void err;
      }
    }
    await logTier2('AI_MATERIAL_VISIBILITY_UPDATED', 'material', before.id, { visibility: visParsed.data });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Visibilitas bahan ajar "${before.title}" diubah menjadi ${visParsed.data}.`),
      actionRoute: '/teacher/materials',
      mutatedModule: 'materials',
      data: { materialId: before.id, visibility: updated?.visibility },
    };
  }

  if (toolName === 'publish_grades') {
    const grades = await store.listGrades(workspaceId);
    const target =
      findBestByNameOrId(
        grades,
        args.gradeId,
        args.query,
        (g) => g.id,
        (g) => `${g.studentNameSnapshot} ${g.assessmentTitleSnapshot}`
      ) ?? grades.find((g) => g.status !== 'published') ?? null;
    if (!target) {
      return {
        ok: false,
        reply: 'Belum ada entri nilai yang perlu diterbitkan ke Portal Siswa.',
        actionRoute: '/teacher/grades',
        mutatedModule: 'grades',
      };
    }
    const res = await store.confirmOrPublishGrade({
      workspaceId,
      gradeId: target.id,
      score: target.score,
      status: 'published',
      actorId,
      reason: 'Disetujui lewat Asisten Mengajar',
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Nilai ${target.studentNameSnapshot} (${target.assessmentTitleSnapshot}) berhasil ditampilkan ke Portal Siswa.`),
      actionRoute: '/teacher/grades',
      mutatedModule: 'grades',
      data: { gradeId: res?.grade.id, status: res?.grade.status },
    };
  }

  if (toolName === 'publish_form') {
    const forms = await store.listActiveForms(workspaceId);
    const target = findBestByNameOrId(forms, args.formId, args.query, (f) => f.id, (f) => f.title) ?? forms[0] ?? null;
    if (!target) {
      return { ok: false, reply: 'Formulir yang akan diterbitkan tidak ditemukan.', actionRoute: '/teacher/forms', mutatedModule: 'forms' };
    }
    const updated = await store.updateForm(workspaceId, target.id, { status: 'published' });
    await logTier2('AI_FORM_PUBLISHED', 'form', target.id, { title: target.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Formulir "${target.title}" sudah diterbitkan dan siap menerima tanggapan.`),
      actionRoute: '/teacher/forms',
      mutatedModule: 'forms',
      data: { form: updated },
    };
  }

  if (toolName === 'approve_form_submission') {
    const resolved = await resolveTargetPendingSubmission({ store, workspaceId, args });
    if (!resolved) {
      return {
        ok: false,
        reply: 'Tidak ada kiriman formulir berstatus menunggu yang cocok untuk disetujui.',
        actionRoute: '/teacher/forms',
        mutatedModule: 'forms',
      };
    }
    const { form, submission: sub } = resolved;
    let provisionedStudentId: string | null = null;
    if (form.purpose === 'registration') {
      const studentCode = String(
        sub.answersJson.studentCode ?? sub.answersJson.student_code ?? sub.answersJson.nis ?? ''
      ).trim();
      const fullName = String(
        sub.answersJson.fullName ?? sub.answersJson.full_name ?? sub.answersJson.nama ?? ''
      ).trim();
      if (studentCode && fullName) {
        const dup = await store.findActiveStudentByCode(workspaceId, studentCode);
        if (!dup) {
          const consentMeta = sub.consentMeta as { guardianName?: string; guardianRelation?: string; agreed?: boolean } | null;
          const student = await store.createStudentProfile({
            workspaceId,
            studentCode,
            fullName,
            email: typeof sub.answersJson.email === 'string' ? sub.answersJson.email : null,
            guardianName: consentMeta?.guardianName ?? null,
            guardianContact: typeof sub.answersJson.guardianContact === 'string' ? sub.answersJson.guardianContact : null,
            isMinor: true,
          });
          provisionedStudentId = student.id;
          if (consentMeta?.agreed && consentMeta.guardianName) {
            await store.grantConsent({
              workspaceId,
              studentId: student.id,
              consentType: 'account_activation',
              policyVersion: 'v1.0-uupdp',
              guardianName: consentMeta.guardianName,
              guardianRelation: consentMeta.guardianRelation ?? 'Orang Tua / Wali',
              evidenceMeta: { formSubmissionId: sub.id, approvedByUserId: actorId },
            });
          }
          const targetClassId = form.schemaJson.targetClassId;
          if (targetClassId) {
            const cls = await store.getActiveClassById(workspaceId, targetClassId);
            if (cls?.academicYearId) {
              await store.enrollStudent({
                workspaceId,
                studentId: student.id,
                classId: targetClassId,
                academicYearId: cls.academicYearId,
              });
            }
          }
        }
      }
    }
    const updated = await store.updateFormSubmissionStatus(workspaceId, sub.id, {
      approvalStatus: 'approved',
      provisionedStudentId,
    });
    await logTier2('AI_FORM_SUBMISSION_APPROVED', 'form_submission', sub.id, {
      formId: form.id,
      provisionedStudentId,
    });
    const respondent = extractSubmissionRespondentLabel(sub.answersJson, sub.id);
    const provisionNote = provisionedStudentId ? ' serta mendaftarkan profil siswa baru' : '';
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Kiriman formulir "${form.title}" dari ${respondent} berhasil disetujui${provisionNote}.`
      ),
      actionRoute: '/teacher/forms',
      mutatedModule: 'forms',
      data: { submission: updated, provisionedStudentId },
    };
  }

  if (toolName === 'reject_form_submission') {
    const resolved = await resolveTargetPendingSubmission({ store, workspaceId, args });
    if (!resolved) {
      return {
        ok: false,
        reply: 'Tidak ada kiriman formulir berstatus menunggu yang cocok untuk ditolak.',
        actionRoute: '/teacher/forms',
        mutatedModule: 'forms',
      };
    }
    const { form, submission: sub } = resolved;
    const updated = await store.updateFormSubmissionStatus(workspaceId, sub.id, {
      approvalStatus: 'rejected',
    });
    await logTier2('AI_FORM_SUBMISSION_REJECTED', 'form_submission', sub.id, {
      formId: form.id,
    });
    const respondent = extractSubmissionRespondentLabel(sub.answersJson, sub.id);
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Kiriman formulir "${form.title}" dari ${respondent} ditandai ditolak.`),
      actionRoute: '/teacher/forms',
      mutatedModule: 'forms',
      data: { submission: updated },
    };
  }

  if (toolName === 'publish_assessment') {
    const list = await store.listActiveAssessments(workspaceId);
    const target = findBestByNameOrId(list, args.assessmentId, args.query, (a) => a.id, (a) => a.title) ?? list[0] ?? null;
    if (!target) {
      return { ok: false, reply: 'Paket kuis tidak ditemukan.', actionRoute: '/teacher/assessments', mutatedModule: 'assessments' };
    }
    const published = await store.publishAssessment(workspaceId, target.id);
    await logTier2('AI_ASSESSMENT_PUBLISHED', 'assessment', target.id, { title: target.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Paket kuis "${target.title}" berhasil diterbitkan untuk kelas.`),
      actionRoute: '/teacher/assessments',
      mutatedModule: 'assessments',
      data: { assessment: published?.assessment },
    };
  }

  if (toolName === 'grant_parental_consent') {
    const students = await store.listActiveStudents(workspaceId);
    const target = findBestByNameOrId(
      students,
      args.studentId,
      args.studentQuery ?? args.query,
      (s) => s.id,
      (s) => `${s.fullName} ${s.studentCode}`
    );
    if (!target) {
      return { ok: false, reply: 'Data siswa tidak ditemukan.', actionRoute: '/teacher/students', mutatedModule: 'students' };
    }
    const consent = await store.grantConsent({
      workspaceId,
      studentId: target.id,
      consentType: 'account_activation',
      policyVersion: 'uupdp-2026-v1',
      guardianName: String(args.guardianName ?? target.guardianName ?? 'Orang Tua / Wali Murid'),
      guardianRelation: String(args.guardianRelation ?? 'Orang Tua/Wali'),
    });
    await logTier2('AI_PARENTAL_CONSENT_GRANTED', 'student', target.id, { guardianName: consent.guardianName });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Persetujuan orang tua/wali untuk ${target.fullName} berhasil dicatat.`),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      data: { consent },
    };
  }

  if (toolName === 'create_live_session') {
    const assessments = await store.listActiveAssessments(workspaceId);
    const target =
      findBestByNameOrId(assessments, args.assessmentId, args.query, (a) => a.id, (a) => a.title) ??
      assessments[0] ??
      null;
    if (!target) {
      return {
        ok: false,
        reply: 'Paket kuis untuk membuka ruang live tidak ditemukan.',
        actionRoute: '/teacher/assessments',
        mutatedModule: 'assessments',
      };
    }
    const published = await store.publishAssessment(workspaceId, target.id);
    if (!published) {
      return {
        ok: false,
        reply: 'Gagal menyiapkan versi soal kuis untuk ruang live.',
        actionRoute: '/teacher/assessments',
        mutatedModule: 'assessments',
      };
    }
    let roomPin = String(randomInt(100000, 999999));
    for (let i = 0; i < 6; i++) {
      const collision = await store.findActiveLiveSessionByPin(roomPin);
      if (!collision) break;
      roomPin = String(randomInt(100000, 999999));
    }
    const activeClasses = await store.listActiveClasses(workspaceId);
    const matchedClass =
      typeof args.className === 'string' && args.className.trim()
        ? findBestByNameOrId(activeClasses, args.classId, args.className, (c) => c.id, (c) => c.name)
        : null;
    const liveSession = await store.createLiveSession({
      workspaceId,
      assessmentVersionId: published.version.id,
      classId: matchedClass?.id ?? target.classId ?? null,
      academicYearId: matchedClass?.academicYearId ?? target.academicYearId ?? null,
      hostUserId: actorId,
      roomPin,
      pacingMode: 'student_paced',
      projectorPrivacyMode: 'aggregate_only',
      maxParticipants: 120,
    });
    await logTier2('AI_LIVE_SESSION_CREATED', 'live_session', liveSession.id, {
      roomPin: liveSession.roomPin,
      assessmentId: target.id,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Ruang kuis live untuk "${target.title}" berhasil dibuka. Kode PIN Ruang: **${liveSession.roomPin}**.`
      ),
      actionRoute: '/teacher/assessments',
      mutatedModule: 'assessments',
      data: { liveSession },
    };
  }

  if (toolName === 'control_live_session') {
    const sessions = await store.listLiveSessions(workspaceId);
    const target =
      sessions.find((s) => s.id === args.sessionId || (typeof args.roomPin === 'string' && s.roomPin === args.roomPin)) ??
      sessions.find((s) => s.status !== 'ended') ??
      sessions[0] ??
      null;
    if (!target) {
      return {
        ok: false,
        reply: 'Ruang kuis live yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/assessments',
        mutatedModule: 'assessments',
      };
    }
    const action = String(args.action ?? 'pause');
    const patch: Parameters<WorkspaceStore['updateLiveSession']>[2] =
      action === 'lock'
        ? { isLocked: true }
        : action === 'unlock'
          ? { isLocked: false }
          : action === 'resume'
            ? { status: 'active', pausedAt: null }
            : action === 'end'
              ? { status: 'ended', endedAt: new Date(), isLocked: true }
              : { status: 'paused', pausedAt: new Date() };
    const updated = await store.updateLiveSession(workspaceId, target.id, patch);
    await logTier2('AI_LIVE_SESSION_CONTROLLED', 'live_session', target.id, { action, roomPin: target.roomPin });
    const desc =
      action === 'lock'
        ? 'dikunci untuk peserta baru'
        : action === 'unlock'
          ? 'dibuka kembali kuncinya'
          : action === 'resume'
            ? 'dilanjutkan kembali'
            : action === 'end'
              ? 'ditutup'
              : 'dijeda sementara';
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Ruang live PIN ${target.roomPin} berhasil ${desc}.`),
      actionRoute: '/teacher/assessments',
      mutatedModule: 'assessments',
      data: { liveSession: updated },
    };
  }

  if (toolName === 'restore_rpm_version') {
    const rpms = await store.listActiveRpms(workspaceId);
    const target = findBestByNameOrId(rpms, args.rpmId, args.query, (r) => r.id, (r) => r.title) ?? rpms[0] ?? null;
    if (!target) {
      return {
        ok: false,
        reply: 'Dokumen RPM tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    const versionNumber = Math.max(1, Number(args.versionNumber ?? 1));
    const restored = await store.restoreRpmVersion({
      workspaceId,
      rpmId: target.id,
      versionNumber,
      actorId,
    });
    if (!restored) {
      return {
        ok: false,
        reply: `Salinan versi v${versionNumber} pada "${target.title}" tidak ditemukan.`,
        actionRoute: '/teacher/rpm',
        mutatedModule: 'rpm',
      };
    }
    await logTier2('AI_RPM_VERSION_RESTORED', 'rpm', target.id, {
      restoredFromVersion: versionNumber,
      newVersionNumber: restored.version.versionNumber,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Dokumen RPM "${restored.rpm.title}" berhasil dipulihkan dari salinan versi v${versionNumber} (tersimpan sebagai v${restored.version.versionNumber}).`
      ),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'rpm',
      data: { rpm: restored.rpm, version: restored.version },
    };
  }

  if (toolName === 'promote_student') {
    const students = await store.listActiveStudents(workspaceId);
    const student = findBestByNameOrId(
      students,
      args.studentId,
      args.studentQuery ?? args.query,
      (s) => s.id,
      (s) => `${s.fullName} ${s.studentCode}`
    );
    const classes = await store.listActiveClasses(workspaceId);
    const targetClass = findBestByNameOrId(classes, args.classId, args.className, (c) => c.id, (c) => c.name);
    if (!student || !targetClass) {
      return {
        ok: false,
        reply: 'Data siswa atau kelas tujuan tidak ditemukan.',
        actionRoute: '/teacher/students',
        mutatedModule: 'students',
      };
    }
    const enrollment = await store.promoteStudent({
      workspaceId,
      studentId: student.id,
      targetClassId: targetClass.id,
      targetAcademicYearId: targetClass.academicYearId,
    });
    await logTier2('AI_STUDENT_PROMOTED', 'student', student.id, {
      targetClassId: targetClass.id,
      className: targetClass.name,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `${student.fullName} berhasil didaftarkan ke Kelas ${targetClass.name} dengan riwayat kelas lama tetap tersimpan.`
      ),
      actionRoute: '/teacher/students',
      mutatedModule: 'students',
      data: { enrollment, studentId: student.id, classId: targetClass.id },
    };
  }

  if (toolName === 'restore_trash_item') {
    const trash = await store.listTrashRecords(workspaceId);
    const target = findBestByNameOrId(trash, args.recordId, args.query, (t) => t.id, (t) => t.entityTitleSnapshot || t.entityId) ?? trash[0] ?? null;
    if (!target) {
      return { ok: false, reply: 'Item di Tempat Sampah tidak ditemukan.', actionRoute: '/teacher/trash', mutatedModule: 'trash' };
    }
    const outcome = await store.restoreTrashRecord({
      workspaceId,
      recordId: target.id,
      actorId,
      conflictResolution: 'rename',
    });
    return {
      ok: outcome.status === 'restored',
      reply:
        outcome.status === 'restored'
          ? sanitizeCopilotMarkdown(`Data "${outcome.restoredName}" berhasil dipulihkan ke daftar aktif.`)
          : 'Data tidak dapat dipulihkan otomatis. Silakan periksa di halaman Tempat Sampah.',
      actionRoute: '/teacher/trash',
      mutatedModule: 'trash',
      data: { outcome },
    };
  }

  if (toolName === 'delete_material') {
    const list = await store.listAccessibleMaterials({ workspaceId, role: 'owner', enrolledClassIds: [] });
    const target = findBestByNameOrId(list, args.materialId, args.query, (m) => m.id, (m) => m.title);
    if (!target) return { ok: false, reply: 'Bahan ajar tidak ditemukan.', actionRoute: '/teacher/materials', mutatedModule: 'materials' };
    await store.softDeleteMaterial({ workspaceId, materialId: target.id, deletedBy: actorId, purgeAt: computePurgeAt(), origin: 'ai_copilot' });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Bahan ajar "${target.title}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/materials', mutatedModule: 'materials' };
  }

  if (toolName === 'delete_folder') {
    const list = await store.listActiveFolders(workspaceId);
    const target = findBestByNameOrId(list, args.folderId, args.query, (f) => f.id, (f) => f.name);
    if (!target) return { ok: false, reply: 'Folder tidak ditemukan.', actionRoute: '/teacher/materials', mutatedModule: 'folders' };
    await store.softDeleteFolder({ workspaceId, folderId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Folder "${target.name}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/materials', mutatedModule: 'folders' };
  }

  if (toolName === 'delete_academic_year') {
    const list = await store.listAcademicYears(workspaceId);
    const target = findBestByNameOrId(list, args.academicYearId, args.query, (y) => y.id, (y) => y.label);
    if (!target) return { ok: false, reply: 'Tahun ajaran tidak ditemukan.', actionRoute: '/teacher/students', mutatedModule: 'students' };
    const del = await store.deleteAcademicYear(workspaceId, target.id);
    if (!del.deleted) {
      return { ok: false, reply: 'Tahun ajaran tidak dapat dihapus karena masih memiliki kelas aktif.', actionRoute: '/teacher/students', mutatedModule: 'students' };
    }
    return { ok: true, reply: sanitizeCopilotMarkdown(`Tahun ajaran "${target.label}" berhasil dihapus.`), actionRoute: '/teacher/students', mutatedModule: 'students' };
  }

  if (toolName === 'delete_class') {
    const list = await store.listActiveClasses(workspaceId);
    const target = findBestByNameOrId(list, args.classId, args.query, (c) => c.id, (c) => c.name);
    if (!target) return { ok: false, reply: 'Kelas tidak ditemukan.', actionRoute: '/teacher/students', mutatedModule: 'students' };
    await store.softDeleteClass({ workspaceId, classId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Kelas "${target.name}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/students', mutatedModule: 'students' };
  }

  if (toolName === 'delete_student') {
    const list = await store.listActiveStudents(workspaceId);
    const target = findBestByNameOrId(list, args.studentId, args.query, (s) => s.id, (s) => `${s.fullName} ${s.studentCode}`);
    if (!target) return { ok: false, reply: 'Data siswa tidak ditemukan.', actionRoute: '/teacher/students', mutatedModule: 'students' };
    await store.softDeleteStudentProfile({ workspaceId, studentId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Data siswa "${target.fullName}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/students', mutatedModule: 'students' };
  }

  if (toolName === 'delete_announcement') {
    const list = await store.listAccessibleAnnouncements({ workspaceId, role: 'owner', enrolledClassIds: [] });
    const target = findBestByNameOrId(list, args.announcementId, args.query, (a) => a.id, (a) => a.title);
    if (!target) return { ok: false, reply: 'Pengumuman tidak ditemukan.', actionRoute: '/teacher/students', mutatedModule: 'students' };
    await store.softDeleteAnnouncement(workspaceId, target.id);
    return { ok: true, reply: sanitizeCopilotMarkdown(`Pengumuman "${target.title}" berhasil dihapus.`), actionRoute: '/teacher/students', mutatedModule: 'students' };
  }

  if (toolName === 'delete_form') {
    const list = await store.listActiveForms(workspaceId);
    const target = findBestByNameOrId(list, args.formId, args.query, (f) => f.id, (f) => f.title);
    if (!target) return { ok: false, reply: 'Formulir tidak ditemukan.', actionRoute: '/teacher/forms', mutatedModule: 'forms' };
    await store.softDeleteForm({ workspaceId, formId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Formulir "${target.title}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/forms', mutatedModule: 'forms' };
  }

  if (toolName === 'delete_curriculum') {
    const list = await store.listActiveCurriculum(workspaceId);
    const target = findBestByNameOrId(list, args.itemId, args.query, (c) => c.id, (c) => c.topic);
    if (!target) return { ok: false, reply: 'Topik kurikulum tidak ditemukan.', actionRoute: '/teacher/rpm', mutatedModule: 'rpm' };
    await store.softDeleteCurriculumItem({ workspaceId, itemId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Topik kurikulum "${target.topic}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/rpm', mutatedModule: 'rpm' };
  }

  if (toolName === 'delete_rpm') {
    const list = await store.listActiveRpms(workspaceId);
    const target = findBestByNameOrId(list, args.rpmId, args.query, (r) => r.id, (r) => r.title);
    if (!target) return { ok: false, reply: 'Dokumen RPM tidak ditemukan.', actionRoute: '/teacher/rpm', mutatedModule: 'rpm' };
    await store.softDeleteRpmDocument({ workspaceId, rpmId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Dokumen RPM "${target.title}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/rpm', mutatedModule: 'rpm' };
  }

  if (toolName === 'delete_academic_calendar') {
    const cals = await store.listAcademicCalendars(workspaceId);
    const explicitId = typeof args.calendarId === 'string' && args.calendarId.trim() ? args.calendarId.trim() : undefined;
    const cal =
      findBestByNameOrId(cals, explicitId, args.query, (c) => c.id, (c) => `${c.title} ${c.gradeLevel}`) ??
      (explicitId ? null : cals[0] ?? null);
    if (!cal) {
      return {
        ok: false,
        reply: 'Kalender akademik yang dimaksud tidak ditemukan.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'calendar',
      };
    }
    const deleted = await store.deleteAcademicCalendar(workspaceId, cal.id);
    if (!deleted) {
      return {
        ok: false,
        reply: 'Kalender akademik gagal dihapus karena sudah tidak tersedia.',
        actionRoute: '/teacher/rpm',
        mutatedModule: 'calendar',
      };
    }
    await logTier2('AI_ACADEMIC_CALENDAR_DELETED', 'academic_calendar', cal.id, { title: cal.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Kalender akademik "${cal.title}" berhasil dihapus.`),
      actionRoute: '/teacher/rpm',
      mutatedModule: 'calendar',
      data: { calendarId: cal.id },
    };
  }

  if (toolName === 'delete_calendar_event') {
    const cals = await store.listAcademicCalendars(workspaceId);
    const cal = findBestByNameOrId(cals, args.calendarId, undefined, (c) => c.id, (c) => c.title) ?? cals[0] ?? null;
    if (!cal) return { ok: false, reply: 'Kalender akademik tidak ditemukan.', actionRoute: '/teacher/rpm', mutatedModule: 'calendar' };
    const ev = findBestByNameOrId(cal.events, args.eventId, args.query, (e) => e.id, (e) => `${e.date} ${e.title}`);
    if (!ev) return { ok: false, reply: 'Agenda kalender yang dimaksud tidak ditemukan.', actionRoute: '/teacher/rpm', mutatedModule: 'calendar' };
    const nextEvents = cal.events.filter((e) => e.id !== ev.id);
    const regen = generateAnnualEnglishSchedule({
      semester1Start: cal.semester1Start,
      semester1End: cal.semester1End,
      semester2Start: cal.semester2Start,
      semester2End: cal.semester2End,
      meetingDays: cal.meetingDays,
      events: nextEvents,
      existingEntries: cal.scheduleEntries,
    });
    await store.updateAcademicCalendar(workspaceId, cal.id, { events: nextEvents, scheduleEntries: regen.entries });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Agenda "${ev.title}" dihapus dan jadwal pertemuan 1 tahun disesuaikan ulang.`), actionRoute: '/teacher/rpm', mutatedModule: 'calendar' };
  }

  if (toolName === 'delete_assessment') {
    const list = await store.listActiveAssessments(workspaceId);
    const target = findBestByNameOrId(list, args.assessmentId, args.query, (a) => a.id, (a) => a.title);
    if (!target) return { ok: false, reply: 'Paket kuis tidak ditemukan.', actionRoute: '/teacher/assessments', mutatedModule: 'assessments' };
    await store.softDeleteAssessment({ workspaceId, assessmentId: target.id, deletedBy: actorId, purgeAt: computePurgeAt() });
    return { ok: true, reply: sanitizeCopilotMarkdown(`Paket kuis "${target.title}" dipindahkan ke Tempat Sampah.`), actionRoute: '/teacher/assessments', mutatedModule: 'assessments' };
  }

  if (toolName === 'delete_grade') {
    const list = await store.listGrades(workspaceId);
    const target = findBestByNameOrId(
      list,
      args.gradeId,
      args.query,
      (g) => g.id,
      (g) => `${g.studentNameSnapshot} ${g.assessmentTitleSnapshot}`
    );
    if (!target) return { ok: false, reply: 'Entri nilai tidak ditemukan.', actionRoute: '/teacher/grades', mutatedModule: 'grades' };
    await store.deleteGradeEntry(workspaceId, target.id);
    return { ok: true, reply: sanitizeCopilotMarkdown(`Nilai ${target.studentNameSnapshot} (${target.assessmentTitleSnapshot}) berhasil dihapus.`), actionRoute: '/teacher/grades', mutatedModule: 'grades' };
  }

  if (toolName === 'delete_ai_session') {
    const sessions = await listAiChatSessions(adapters.cache, workspaceId, store);
    const target =
      findBestByNameOrId(sessions, args.sessionId, args.query, (s) => s.id, (s) => s.title) ?? sessions[0] ?? null;
    if (!target) {
      return {
        ok: false,
        reply: 'Sesi obrolan tidak ditemukan.',
        actionRoute: '/teacher/dashboard',
        mutatedModule: 'ai_sessions',
      };
    }
    await deleteAiChatSessionRecord(adapters.cache, workspaceId, target.id, store);
    await logTier2('AI_SESSION_DELETED', 'ai_chat_session', target.id, { title: target.title });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(`Sesi obrolan "${target.title}" berhasil dihapus.`),
      actionRoute: '/teacher/dashboard',
      mutatedModule: 'ai_sessions',
      data: { deletedSessionId: target.id },
    };
  }

  if (toolName === 'run_maintenance_sweep') {
    const summary = await runScheduledMaintenanceSweep({
      store,
      adapters,
      cron: 'ai_copilot',
      triggerSource: 'ai_copilot',
      workspaceId,
      actorId,
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Pembersihan otomatis selesai: ${summary.trashedPurgedCount} item Tempat Sampah kedaluwarsa dan ${summary.artifactsPurgedCount} berkas foto/suara lama dibersihkan.`
      ),
      actionRoute: '/teacher/settings',
      mutatedModule: 'trash',
      data: { ...summary },
    };
  }

  if (toolName === 'create_workspace_backup_snapshot') {
    const res = await createWorkspaceBackupSnapshot({
      env,
      store,
      adapters,
      workspaceId,
      actorId,
      triggerSource: 'ai_copilot',
    });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown(
        `Cadangan data terenkripsi berhasil disimpan (${res.backup.sizeBytes ?? 0} byte, kode periksa ${res.backup.sha256Checksum?.slice(0, 10) ?? '-'}).`
      ),
      actionRoute: '/teacher/settings',
      mutatedModule: 'settings',
      data: { backupId: res.backup.id, objectKey: res.backup.objectKey, summary: res.summary },
    };
  }

  if (toolName === 'purge_public_cache') {
    const urls = [
      `${env.PUBLIC_PORTFOLIO_URL}/`,
      `${env.APP_BASE_URL}/api/v1/public/materials`,
    ];
    try {
      await adapters.edgeCache.purgeUrls(urls);
    } catch (err) {
      void err;
    }
    await logTier2('EDGE_CACHE_PURGED_MANUAL', 'edge_cache', workspaceId, { urls });
    return {
      ok: true,
      reply: sanitizeCopilotMarkdown('Cache halaman publik portofolio dan daftar materi terbuka berhasil disegarkan.'),
      actionRoute: '/teacher/settings',
      mutatedModule: 'settings',
      data: { purgedUrls: urls },
    };
  }

  if (toolName === 'permanent_delete') {
    return {
      ok: false,
      reply: 'Penghapusan permanen hanya dapat dilakukan melalui halaman Tempat Sampah dengan mengetik frasa konfirmasi resmi.',
      actionRoute: '/teacher/trash',
      mutatedModule: 'trash',
    };
  }

  return {
    ok: false,
    reply: `Aksi persetujuan "${toolName}" belum dikenali.`,
    actionRoute: '/teacher/dashboard',
    mutatedModule: 'dashboard',
  };
}

export async function undoCopilotMutation(params: {
  store: WorkspaceStore;
  cache?: AdapterRegistry['cache'];
  workspaceId: string;
  actorId: string;
  snapshot: StoredAiMutationSnapshot;
}): Promise<void> {
  const { store, cache, workspaceId, actorId, snapshot } = params;
  const { targetTable, targetId, beforeState } = snapshot;
  const createdByAi = beforeState.createdByAi === true;
  const purgeAt = computePurgeAt();

  if (targetTable === 'materials') {
    if (createdByAi) {
      await store.softDeleteMaterial({ workspaceId, materialId: targetId, deletedBy: actorId, purgeAt, origin: 'ai_undo' });
    } else if (typeof beforeState.title === 'string') {
      await store.updateMaterial(workspaceId, targetId, { title: beforeState.title });
    }
    return;
  }
  if (targetTable === 'folders') {
    if (createdByAi) {
      await store.softDeleteFolder({ workspaceId, folderId: targetId, deletedBy: actorId, purgeAt });
    } else if (typeof beforeState.name === 'string') {
      await store.updateFolder(workspaceId, targetId, { name: beforeState.name });
    }
    return;
  }
  if (targetTable === 'academic_years') {
    if (createdByAi) {
      await store.deleteAcademicYear(workspaceId, targetId);
    } else {
      await store.updateAcademicYear(workspaceId, targetId, {
        label: typeof beforeState.label === 'string' ? beforeState.label : undefined,
        semester: beforeState.semester === '1' || beforeState.semester === '2' ? beforeState.semester : undefined,
        isActive: typeof beforeState.isActive === 'boolean' ? beforeState.isActive : undefined,
      });
    }
    return;
  }
  if (targetTable === 'classes') {
    if (createdByAi) {
      await store.softDeleteClass({ workspaceId, classId: targetId, deletedBy: actorId, purgeAt });
    } else {
      await store.updateClass(workspaceId, targetId, {
        name: typeof beforeState.name === 'string' ? beforeState.name : undefined,
        gradeLevel: typeof beforeState.gradeLevel === 'string' ? beforeState.gradeLevel : undefined,
      });
    }
    return;
  }
  if (targetTable === 'students') {
    if (createdByAi) {
      await store.softDeleteStudentProfile({ workspaceId, studentId: targetId, deletedBy: actorId, purgeAt });
    } else {
      await store.updateStudentProfile(workspaceId, targetId, {
        fullName: typeof beforeState.fullName === 'string' ? beforeState.fullName : undefined,
        studentCode: typeof beforeState.studentCode === 'string' ? beforeState.studentCode : undefined,
        guardianName: typeof beforeState.guardianName === 'string' ? beforeState.guardianName : undefined,
      });
    }
    return;
  }
  if (targetTable === 'announcements') {
    if (createdByAi) {
      await store.softDeleteAnnouncement(workspaceId, targetId);
    } else {
      await store.updateAnnouncement(workspaceId, targetId, {
        title: typeof beforeState.title === 'string' ? beforeState.title : undefined,
        body: typeof beforeState.body === 'string' ? beforeState.body : undefined,
      });
    }
    return;
  }
  if (targetTable === 'forms') {
    if (createdByAi) {
      await store.softDeleteForm({ workspaceId, formId: targetId, deletedBy: actorId, purgeAt });
    } else {
      await store.updateForm(workspaceId, targetId, {
        ...(typeof beforeState.title === 'string' ? { title: beforeState.title } : {}),
        ...(typeof beforeState.purpose === 'string' ? { purpose: beforeState.purpose as FormPurpose } : {}),
        ...(beforeState.schemaJson && typeof beforeState.schemaJson === 'object'
          ? { schemaJson: beforeState.schemaJson as FormSchemaDef }
          : {}),
      });
    }
    return;
  }
  if (targetTable === 'curriculum') {
    if (createdByAi) {
      await store.softDeleteCurriculumItem({ workspaceId, itemId: targetId, deletedBy: actorId, purgeAt });
    } else {
      await store.updateCurriculumItem(workspaceId, targetId, {
        topic: typeof beforeState.topic === 'string' ? beforeState.topic : undefined,
        cpText: typeof beforeState.cpText === 'string' ? beforeState.cpText : undefined,
      });
    }
    return;
  }
  if (targetTable === 'rpms') {
    if (createdByAi) {
      await store.softDeleteRpmDocument({ workspaceId, rpmId: targetId, deletedBy: actorId, purgeAt });
    } else if (beforeState.moveFolderOnly === true) {
      await store.moveRpmDocument(
        workspaceId,
        targetId,
        typeof beforeState.folderId === 'string' ? beforeState.folderId : null
      );
    } else if (typeof beforeState.title === 'string') {
      await store.updateRpmDocument({
        workspaceId,
        rpmId: targetId,
        title: beforeState.title,
        content: beforeState.content as RpmContent | undefined,
        changeSummary: 'Dikembalikan lewat 1-Click Undo Asisten',
        updatedBy: actorId,
      });
    }
    return;
  }
  if (targetTable === 'academic_calendars') {
    if (createdByAi) {
      await store.deleteAcademicCalendar(workspaceId, targetId);
    } else {
      await store.updateAcademicCalendar(workspaceId, targetId, {
        events: Array.isArray(beforeState.events) ? (beforeState.events as CalendarEvent[]) : undefined,
        scheduleEntries: Array.isArray(beforeState.scheduleEntries) ? (beforeState.scheduleEntries as never) : undefined,
      });
    }
    return;
  }
  if (targetTable === 'assessments') {
    if (createdByAi) {
      await store.softDeleteAssessment({ workspaceId, assessmentId: targetId, deletedBy: actorId, purgeAt });
    } else if (typeof beforeState.title === 'string') {
      await store.updateAssessment({
        workspaceId,
        assessmentId: targetId,
        title: beforeState.title,
        durationMinutes: typeof beforeState.durationMinutes === 'number' ? beforeState.durationMinutes : undefined,
        ...(Array.isArray(beforeState.questions)
          ? { questions: beforeState.questions as AssessmentQuestion[] }
          : {}),
      });
    }
    return;
  }
  if (targetTable === 'grades') {
    if (createdByAi) {
      await store.deleteGradeEntry(workspaceId, targetId);
    } else if (typeof beforeState.score === 'number') {
      await store.confirmOrPublishGrade({
        workspaceId,
        gradeId: targetId,
        score: beforeState.score,
        status: beforeState.status === 'published' ? 'published' : 'confirmed',
        actorId,
        reason: 'Dikembalikan lewat 1-Click Undo Asisten',
      });
    }
    return;
  }
  if (targetTable === 'ai_chat_sessions') {
    if (createdByAi) {
      await deleteAiChatSessionRecord(cache, workspaceId, targetId, store);
    } else if (typeof beforeState.title === 'string') {
      await updateAiChatSessionRecord(
        cache,
        workspaceId,
        targetId,
        {
          title: beforeState.title,
          pinned: typeof beforeState.pinned === 'boolean' ? beforeState.pinned : undefined,
        },
        store
      );
    }
  }
}

export async function executeBatchWorkflowItems(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  env: AppEnv;
  workspaceId: string;
  actorId: string;
  workflow: StoredAiWorkflow;
}): Promise<Record<string, unknown>> {
  const { store, adapters, env, workspaceId, actorId, workflow } = params;
  const rawItems = Array.isArray(workflow.argsJson.items)
    ? (workflow.argsJson.items as Array<{ toolName: string; args?: Record<string, unknown>; label?: string }>)
    : [];

  const results: Array<{
    index: number;
    toolName: string;
    status: 'completed' | 'failed';
    detail: string;
    mutationSnapshotId?: string;
  }> = [];

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    const toolName = item.toolName;
    const args = item.args ?? {};
    if (TIER_1_REVERSIBLE_TOOLS.has(toolName)) {
      const outcome = await executeTier1Tool({ store, cache: adapters.cache, workspaceId, actorId, toolName, args });
      results.push({
        index: i,
        toolName,
        status: outcome.ok ? 'completed' : 'failed',
        detail: outcome.reply,
        mutationSnapshotId: outcome.mutationSnapshot?.id,
      });
    } else if (TIER_2_CONFIRM_TOOLS.has(toolName)) {
      const outcome = await executeTier2Tool({ store, adapters, env, workspaceId, actorId, toolName, args });
      results.push({
        index: i,
        toolName,
        status: outcome.ok ? 'completed' : 'failed',
        detail: outcome.reply,
      });
    } else {
      results.push({ index: i, toolName, status: 'failed', detail: 'Aksi tidak dikenali.' });
    }
  }

  const succeeded = results.filter((r) => r.status === 'completed').length;
  const failed = results.length - succeeded;
  return {
    total: results.length,
    succeeded,
    failed,
    partialFailure: failed > 0 && succeeded > 0,
    results,
  };
}

export type CopilotContextSourceKey = 'materials' | 'rpm' | 'grades' | 'students' | 'calendar';

export async function collectWorkspaceContextSummary(params: {
  store: WorkspaceStore;
  workspaceId: string;
  contextSources: CopilotContextSourceKey[];
}): Promise<string> {
  const { store, workspaceId, contextSources } = params;
  if (!contextSources || contextSources.length === 0) return '';

  const chunks: string[] = [];
  for (const src of contextSources) {
    if (src === 'materials') {
      const mats = await store.listAccessibleMaterials({
        workspaceId,
        role: 'owner',
        enrolledClassIds: [],
      });
      const titles = mats.slice(0, 5).map((m) => m.title).join(', ');
      chunks.push(`Bahan Ajar (${mats.length} item${titles ? `: ${titles}` : ''})`);
    } else if (src === 'rpm') {
      const rpms = await store.listActiveRpms(workspaceId);
      const titles = rpms.slice(0, 4).map((r) => `${r.title} (Kelas ${r.gradeLevel})`).join(', ');
      chunks.push(`RPM aktif (${rpms.length} dokumen${titles ? `: ${titles}` : ''})`);
    } else if (src === 'grades') {
      const grades = await store.listGrades(workspaceId);
      const pending = grades.filter((g) => g.status !== 'published').length;
      chunks.push(`Daftar Nilai (${grades.length} entri, ${pending} menunggu konfirmasi/bagikan)`);
    } else if (src === 'students') {
      const [classes, students] = await Promise.all([
        store.listActiveClasses(workspaceId),
        store.listActiveStudents(workspaceId),
      ]);
      const classNames = classes.slice(0, 6).map((c) => c.name).join(', ');
      chunks.push(
        pseudonymizeStudentText(
          `Siswa & Kelas (${classes.length} rombel${classNames ? `: ${classNames}` : ''}, ${students.length} siswa aktif)`,
          {}
        )
      );
    } else if (src === 'calendar') {
      const cals = await store.listAcademicCalendars(workspaceId);
      const labels = cals.slice(0, 3).map((c) => `${c.subject} Kelas ${c.gradeLevel} (${c.events.length} agenda)`).join(', ');
      chunks.push(`Kalender Akademik (${cals.length} jadwal${labels ? `: ${labels}` : ''})`);
    }
  }

  return sanitizeCopilotMarkdown(chunks.join(' | ').replace(/[\u2013\u2014]/g, '-'));
}

export function formatStyleAndEffortReply(params: {
  baseReply: string;
  style?: 'ringkas' | 'detail' | 'bilingual';
  effort?: 'Singkat' | 'Seimbang' | 'Mendalam';
  contextSummary?: string;
  userMessage?: string;
  skipBoilerplate?: boolean;
}): string {
  const parts: string[] = [];
  let primary = params.baseReply.trim().replace(/[\u2013\u2014]/g, '-');
  if (params.effort === 'Singkat' && primary.length > 260) {
    const firstSentence = primary.split(/(?<=[.!?])\s+/)[0] ?? primary;
    primary = firstSentence.slice(0, 260);
  }
  parts.push(primary);

  if (params.contextSummary) {
    parts.push(`Konteks terlampir: ${params.contextSummary}.`);
  }

  if (!params.skipBoilerplate && (params.style === 'detail' || params.effort === 'Mendalam')) {
    const topicHint = params.userMessage ? ` untuk "${params.userMessage.slice(0, 60)}"` : '';
    parts.push(
      `Langkah lanjutan yang disarankan${topicHint}: periksa kesesuaian tujuan pembelajaran Fase D, pastikan kelas sasaran tepat, dan simpan atau ekspor bila sudah siap.`
    );
  }

  if (params.style === 'bilingual' && !params.skipBoilerplate) {
    parts.push(
      'English Note: This response combines your active workspace records (materials, RPM, and schedule) for Grade 7-9 English teaching preparation.'
    );
  }

  return sanitizeCopilotMarkdown(parts.join('\n\n'));
}

export { pseudonymizeStudentText };
