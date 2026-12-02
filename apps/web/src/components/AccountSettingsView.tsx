import { useEffect, useState } from 'react';
import {
  CloudUpload,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { TabTransition } from './MotionMicro';
import {
  changePasswordApi,
  createBackupSnapshotApi,
  deleteAiProviderApi,
  getAuthMeApi,
  getSyncStatusApi,
  getSystemRuntimeStatusApi,
  getWorkspaceReadinessApi,
  listAiProvidersApi,
  listAuditLogsApi,
  listSystemBackupsApi,
  logoutOtherSessionsApi,
  purgePublicCacheApi,
  pushOfflineSyncApi,
  runSystemMaintenanceApi,
  setupMfaApi,
  testAiProviderApi,
  testEmailDeliveryApi,
  testStorageConnectionApi,
  upsertAiProviderApi,
  verifyBackupRestoreApi,
  verifyMfaApi,
  type AiProviderConfigDto,
  type AuditLogItemDto,
  type SyncConflictDto,
  type SyncRecordSnapshotDto,
  type SystemBackupRunDto,
  type SystemRuntimeStatusDto,
  type WorkspaceReadinessDto,
} from '../lib/api';
import {
  listOfflineDrafts,
  removeOfflineDraft,
  saveOfflineDraft,
  wipeOfflineDraftsOnLogout,
  type OfflineDraftItem,
} from '../lib/offline-drafts';
import { generateQrMatrix } from '../lib/qr-svg';
import { detectRuntimeShell, getRuntimeShellLabel } from '../lib/secure-storage';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';

export function translateAuditAction(action: string): string {
  switch (action) {
    case 'PASSWORD_CHANGED':
      return 'Mengubah kata sandi akun';
    case 'STUDENT_PASSWORD_RESET':
      return 'Mengatur ulang kata sandi sementara siswa';
    case 'MFA_ENABLED':
      return 'Mengaktifkan keamanan masuk 2 langkah';
    case 'MFA_RECOVERY_CODE_USED':
      return 'Masuk menggunakan kode pemulihan darurat';
    case 'OTHER_SESSIONS_REVOKED':
      return 'Mengeluarkan akun dari perangkat lain';
    case 'UUPDP_PARENTAL_CONSENT_GRANTED':
      return 'Mencatat persetujuan orang tua/wali';
    case 'UUPDP_PARENTAL_CONSENT_REVOKED':
      return 'Mencabut persetujuan orang tua/wali';
    case 'STUDENT_ACCOUNT_ACTIVATED':
      return 'Aktivasi akun siswa selesai';
    case 'CLASS_UPDATED':
      return 'Memperbarui data kelas atau tahun ajaran';
    case 'STUDENT_CREATED':
      return 'Menambahkan data siswa baru';
    case 'STUDENT_UPDATED':
      return 'Memperbarui data siswa';
    case 'STUDENTS_BULK_IMPORTED':
      return 'Membuat banyak akun siswa dari tabel CSV atau Excel';
    case 'TRASH_RESTORED':
      return 'Memulihkan item dari Tempat Sampah';
    case 'TRASH_PERMANENT_PURGED':
      return 'Menghapus item secara permanen';
    case 'TRASH_RETENTION_PURGED':
      return 'Membersihkan otomatis item Tempat Sampah melewati 30 hari';
    case 'AI_PROVIDER_CONFIGURED':
      return 'Menyimpan pengaturan layanan AI pribadi';
    case 'ASSESSMENT_CREATED':
      return 'Membuat paket kuis atau ujian baru';
    case 'CURRICULUM_CREATED':
      return 'Menambahkan data bank kurikulum baru';
    case 'CURRICULUM_UPDATED':
      return 'Memperbarui data bank kurikulum';
    case 'CURRICULUM_SOFT_DELETED':
      return 'Memindahkan data kurikulum ke Tempat Sampah';
    case 'FOLDER_SOFT_DELETED':
      return 'Memindahkan folder bahan ajar ke Tempat Sampah';
    case 'FORM_SUBMISSION_APPROVED':
      return 'Menyetujui isian formulir menjadi data siswa';
    case 'GRADE_CONFIRMED':
      return 'Mengesahkan atau memperbarui nilai siswa';
    case 'GRADE_MANUAL_CREATED':
      return 'Mencatat nilai tugas atau praktik secara manual';
    case 'GRADE_DELETED':
      return 'Menghapus entri nilai dari Daftar Nilai';
    case 'GRADING_ARTIFACT_RETENTION_PURGED':
      return 'Menghapus otomatis berkas koreksi lama (180 hari)';
    case 'MATERIAL_CREATED':
      return 'Menambahkan bahan ajar baru';
    case 'MATERIAL_RAG_INDEXED':
      return 'Menyiapkan pencarian cepat bahan ajar';
    case 'MATERIAL_SOFT_DELETED':
      return 'Memindahkan bahan ajar ke Tempat Sampah';
    case 'MATERIAL_VISIBILITY_REVOKED_EDGE_PURGED':
      return 'Menarik bahan ajar dari tampilan umum';
    case 'RPM_AI_DRAFT_GENERATED':
      return 'Menyusun draf RPM otomatis dari bahan ajar';
    case 'RPM_CREATED':
      return 'Membuat dokumen RPM baru';
    case 'ACADEMIC_CALENDAR_CREATED':
      return 'Membuat kalender akademik pelajaran baru';
    case 'ACADEMIC_CALENDAR_UPDATED':
      return 'Memperbarui kalender akademik atau jadwal pertemuan';
    case 'ACADEMIC_CALENDAR_DELETED':
      return 'Menghapus kalender akademik';
    case 'RPM_LKM_PUBLISHED':
      return 'Membagikan LKM (Lembar Kerja Murid) ke Bahan Ajar';
    case 'RPM_TEMPLATE_UPDATED':
      return 'Memperbarui contoh atau template RPM';
    case 'RPM_TEMPLATE_DELETED':
      return 'Menghapus contoh atau template RPM';
    case 'RPM_DUPLICATED':
      return 'Menyalin dokumen RPM ke kelas lain';
    case 'RPM_EXPORTED':
      return 'Mengunduh dokumen RPM siap cetak';
    case 'RPM_SOFT_DELETED':
      return 'Memindahkan dokumen RPM ke Tempat Sampah';
    case 'RPM_UPDATED':
      return 'Memperbarui isi dokumen RPM';
    case 'RPM_VERSION_RESTORED':
      return 'Mengembalikan versi sebelumnya dari dokumen RPM';
    case 'UPLOAD_REJECTED_ARCHIVE_BOMB':
      return 'Menolak berkas arsip yang terlalu besar saat dibuka';
    case 'UPLOAD_REJECTED_MAGIC_BYTES':
      return 'Menolak berkas yang format isinya tidak sesuai';
    case 'AI_MATERIAL_CREATED':
      return 'Asisten AI menambahkan bahan ajar baru';
    case 'AI_MATERIAL_UPDATED':
      return 'Asisten AI memperbarui bahan ajar';
    case 'AI_FOLDER_CREATED':
      return 'Asisten AI membuat folder baru';
    case 'AI_FOLDER_UPDATED':
      return 'Asisten AI mengubah nama atau lokasi folder';
    case 'AI_ACADEMIC_YEAR_CREATED':
      return 'Asisten AI membuat tahun ajaran baru';
    case 'AI_CLASS_CREATED':
      return 'Asisten AI menambahkan kelas baru';
    case 'AI_STUDENT_CREATED':
      return 'Asisten AI mendaftarkan data siswa baru';
    case 'AI_ANNOUNCEMENT_CREATED':
      return 'Asisten AI membuat pengumuman kelas baru';
    case 'AI_FORM_CREATED':
      return 'Asisten AI membuat draf formulir baru';
    case 'AI_FORM_UPDATED':
      return 'Asisten AI memperbarui isi, bobot, atau kunci formulir';
    case 'AI_CURRICULUM_CREATED':
      return 'Asisten AI menambahkan topik bank kurikulum';
    case 'AI_RPM_CREATED':
      return 'Asisten AI menyusun draf rencana ajar (RPM)';
    case 'AI_RPM_WORD_DOCUMENT_UPDATED':
      return 'Asisten AI memperbarui dokumen Word rencana ajar';
    case 'AI_WORD_DOCUMENT_CREATED':
      return 'Asisten AI membuat dokumen Word baru';
    case 'AI_DOCUMENT_FOLDER_MOVED':
      return 'Asisten AI memindahkan dokumen ke folder lain';
    case 'AI_ACADEMIC_CALENDAR_CREATED':
      return 'Asisten AI menyusun kalender akademik pelajaran';
    case 'AI_CALENDAR_EVENT_ADDED':
      return 'Asisten AI menambahkan agenda pada kalender akademik';
    case 'AI_CALENDAR_SLOT_RESCHEDULED':
      return 'Asisten AI menjadwal ulang pertemuan pada kalender akademik';
    case 'AI_ASSESSMENT_CREATED':
      return 'Asisten AI membuat draf paket kuis atau ujian';
    case 'AI_ASSESSMENT_UPDATED':
      return 'Asisten AI memperbarui judul, durasi, atau daftar soal kuis';
    case 'AI_GRADE_CREATED':
      return 'Asisten AI mencatat entri nilai siswa';
    case 'AI_SESSION_CREATED':
      return 'Membuat sesi obrolan Asisten Mengajar baru';
    case 'AI_SESSION_RENAMED':
      return 'Mengubah nama sesi obrolan Asisten Mengajar';
    case 'AI_SESSION_UPDATED':
      return 'Memperbarui catatan sesi obrolan Asisten Mengajar';
    case 'AI_SESSION_DELETED':
      return 'Menghapus sesi obrolan Asisten Mengajar';
    case 'AI_LKM_MATERIAL_PUBLISHED':
      return 'Asisten AI menerbitkan LKM ke Bahan Ajar';
    case 'AI_WORD_DOCUMENT_PUBLISHED_MATERIAL':
      return 'Asisten AI membagikan dokumen Word ke Bahan Ajar';
    case 'AI_MATERIAL_VISIBILITY_UPDATED':
      return 'Asisten AI mengubah jangkauan tampilan bahan ajar';
    case 'AI_FORM_PUBLISHED':
      return 'Asisten AI menerbitkan formulir agar dapat diisi';
    case 'AI_FORM_SUBMISSION_APPROVED':
      return 'Asisten AI menyetujui isian formulir menjadi data siswa';
    case 'AI_FORM_SUBMISSION_REJECTED':
      return 'Asisten AI menolak isian formulir masuk';
    case 'AI_ASSESSMENT_PUBLISHED':
      return 'Asisten AI menerbitkan paket kuis atau ujian';
    case 'AI_PARENTAL_CONSENT_GRANTED':
      return 'Asisten AI mencatat persetujuan orang tua/wali';
    case 'AI_LIVE_SESSION_CREATED':
      return 'Asisten AI membuka ruang kuis live kelas';
    case 'AI_LIVE_SESSION_CONTROLLED':
      return 'Asisten AI mengatur status ruang kuis live';
    case 'AI_RPM_VERSION_RESTORED':
      return 'Asisten AI mengembalikan versi sebelumnya dari RPM';
    case 'AI_STUDENT_PROMOTED':
      return 'Asisten AI memindahkan siswa ke kelas baru';
    case 'AI_ACADEMIC_CALENDAR_DELETED':
      return 'Asisten AI menghapus kalender akademik';
    case 'AI_PROVIDER_TESTED':
      return 'Menguji koneksi layanan AI pribadi';
    case 'STORAGE_CONNECTION_TESTED':
      return 'Menguji koneksi penyimpanan berkas awan';
    case 'MAINTENANCE_RETENTION_SWEEP_RUN':
      return 'Menjalankan pembersihan berkas kedaluwarsa sesuai privasi';
    case 'WORKSPACE_BACKUP_CREATED':
      return 'Menyimpan salinan cadangan data ruang kerja';
    case 'BACKUP_RESTORE_VERIFIED':
      return 'Memverifikasi integritas dan pemulihan cadangan data';
    case 'EDGE_CACHE_PURGED_MANUAL':
      return 'Menyegarkan cache halaman publik sekolah';
    case 'EMAIL_DELIVERY_TESTED':
      return 'Menguji pengiriman notifikasi email';
    case 'EMAIL_DELIVERY_TEST_FAILED':
      return 'Pengiriman email uji coba belum berhasil';
    default:
      return 'Aktivitas keamanan ruang kerja';
  }
}

function getDraftTypeLabel(entityType: OfflineDraftItem['entityType']): string {
  switch (entityType) {
    case 'rpm':
      return 'Rencana Ajar (RPM)';
    case 'material':
      return 'Bahan Ajar';
    case 'grade_note':
      return 'Catatan Nilai';
    default:
      return entityType;
  }
}

export function AccountSettingsView() {
  const [drafts, setDrafts] = useState<OfflineDraftItem[]>([]);
  const [serverRecords, setServerRecords] = useState<SyncRecordSnapshotDto[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflictDto[]>([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [serverRevision, setServerRevision] = useState(0);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftType, setDraftType] = useState<OfflineDraftItem['entityType']>('rpm');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [aiProviders, setAiProviders] = useState<AiProviderConfigDto[]>([]);
  const [providerKind, setProviderKind] = useState<AiProviderConfigDto['provider']>('gemini');
  const [providerKeyInput, setProviderKeyInput] = useState('');
  const [dailyBudgetUsd, setDailyBudgetUsd] = useState(2);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [twoStepEnabled, setTwoStepEnabled] = useState(false);
  const [setupQrUri, setSetupQrUri] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [verifyDigits, setVerifyDigits] = useState('');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [revokingOtherSessions, setRevokingOtherSessions] = useState(false);
  const [activeTab, setActiveTab] = useState<'security' | 'offline' | 'ai_logs'>('security');
  const [auditLogs, setAuditLogs] = useState<AuditLogItemDto[]>([]);
  const [runtimeStatus, setRuntimeStatus] = useState<SystemRuntimeStatusDto | null>(null);
  const [readiness, setReadiness] = useState<WorkspaceReadinessDto | null>(null);
  const [backups, setBackups] = useState<SystemBackupRunDto[]>([]);
  const [testingStorage, setTestingStorage] = useState(false);
  const [runningMaintenance, setRunningMaintenance] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [verifyingBackupId, setVerifyingBackupId] = useState<string | null>(null);
  const [purgingCache, setPurgingCache] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const runtimeLabel = getRuntimeShellLabel(detectRuntimeShell());

  const refreshState = async () => {
    const local = await listOfflineDrafts();
    setDrafts(local);
    try {
      const [status, providers, me, logs, sysStatus, sysReadiness, sysBackups] = await Promise.all([
        getSyncStatusApi(),
        listAiProvidersApi().catch(() => []),
        getAuthMeApi().catch(() => null),
        listAuditLogsApi().catch(() => []),
        getSystemRuntimeStatusApi().catch(() => null),
        getWorkspaceReadinessApi().catch(() => null),
        listSystemBackupsApi().catch(() => []),
      ]);
      setServerRecords(status.records);
      setServerRevision(status.serverRevision);
      setAiProviders(providers);
      if (me?.user) setTwoStepEnabled(me.user.mfaEnabled);
      setAuditLogs(logs);
      setRuntimeStatus(sysStatus);
      setReadiness(sysReadiness);
      setBackups(sysBackups);
      setOfflineMode(false);
    } catch {
      setAuditLogs([
        {
          id: 'prev-log-1',
          actorType: 'owner',
          action: 'UUPDP_PARENTAL_CONSENT_GRANTED',
          resourceType: 'consent',
          resourceId: null,
          createdAt: '2026-11-28T08:15:00Z',
        },
        {
          id: 'prev-log-2',
          actorType: 'owner',
          action: 'RPM_AI_DRAFT_GENERATED',
          resourceType: 'rpm',
          resourceId: null,
          createdAt: '2026-11-28T07:45:00Z',
        },
      ]);
      setOfflineMode(true);
    }
  };

  const handleStartTwoStep = async () => {
    setErrorMsg(null);
    if (offlineMode) {
      setSetupQrUri('otpauth://totp/Uus%20Teaching%20Workspace:uussrir?secret=JBSWY3DPEHPK3PXP&issuer=Uus%20Teaching%20Workspace');
      setRecoveryCodes([
        'UUS-2910-A1',
        'UUS-4832-B4',
        'UUS-7719-C8',
        'UUS-6024-D2',
        'UUS-9153-E7',
        'UUS-1180-F5',
      ]);
      setNotice('Kode QR siap dipindai dengan aplikasi autentikator (Mode Contoh).');
      return;
    }
    try {
      const res = await setupMfaApi();
      setSetupQrUri(res.otpauthUri);
      setRecoveryCodes(res.recoveryCodes);
      setNotice('Pindai gambar QR menggunakan aplikasi autentikator, lalu masukkan 6 angka konfirmasi.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyiapkan keamanan 2 langkah.');
    }
  };

  const handleConfirmTwoStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const clean = verifyDigits.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setErrorMsg('Masukkan tepat 6 angka dari aplikasi autentikator.');
      return;
    }
    if (offlineMode) {
      setTwoStepEnabled(true);
      setSetupQrUri(null);
      setVerifyDigits('');
      setNotice('Keamanan masuk 2 langkah diaktifkan (Mode Contoh).');
      return;
    }
    try {
      await verifyMfaApi(clean);
      setTwoStepEnabled(true);
      setSetupQrUri(null);
      setVerifyDigits('');
      setNotice('Keamanan masuk 2 langkah berhasil diaktifkan.');
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kode keamanan 6 angka tidak cocok.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPwd.length < 8) {
      setErrorMsg('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setErrorMsg('Konfirmasi kata sandi baru belum sama.');
      return;
    }
    if (offlineMode) {
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setNotice('Kata sandi diperbarui (Mode Contoh).');
      return;
    }
    try {
      await changePasswordApi({ currentPassword: currentPwd, newPassword: newPwd });
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setNotice('Kata sandi berhasil diperbarui. Perangkat lain yang masih masuk otomatis dikeluarkan demi keamanan.');
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah kata sandi.');
    }
  };

  const handleLogoutOtherSessions = async () => {
    setErrorMsg(null);
    if (offlineMode) {
      setNotice('Semua perangkat lain dikeluarkan, sesi aktif saat ini tetap terjaga (Mode Contoh).');
      return;
    }
    setRevokingOtherSessions(true);
    try {
      await logoutOtherSessionsApi();
      setNotice('Semua perangkat lain sudah dikeluarkan. Perangkat yang sedang Ibu pakai tetap aktif.');
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengeluarkan perangkat lain.');
    } finally {
      setRevokingOtherSessions(false);
    }
  };

  const handleSaveAiProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = providerKeyInput.trim();
    if (trimmed.length < 8) {
      setErrorMsg('Kunci layanan AI minimal 8 karakter.');
      return;
    }
    if (offlineMode) {
      const maskedKey = `****${trimmed.slice(-4)}`;
      const mockItem: AiProviderConfigDto = {
        id: `prev-ai-${Date.now()}`,
        provider: providerKind,
        maskedKey,
        dailyBudgetUsd,
        monthlyBudgetUsd: Number((dailyBudgetUsd * 15).toFixed(2)),
        createdAt: new Date().toISOString(),
      };
      setAiProviders((prev) => [mockItem, ...prev.filter((p) => p.provider !== providerKind)]);
      setProviderKeyInput('');
      setNotice(`Layanan AI "${providerKind}" tersimpan aman (${maskedKey}) dalam Mode Contoh.`);
      return;
    }
    try {
      const saved = await upsertAiProviderApi({
        provider: providerKind,
        apiKey: trimmed,
        dailyBudgetUsd,
        monthlyBudgetUsd: Number((dailyBudgetUsd * 15).toFixed(2)),
      });
      setAiProviders((prev) => [saved, ...prev.filter((p) => p.provider !== saved.provider)]);
      setProviderKeyInput('');
      setNotice(`Kunci layanan AI "${saved.provider}" tersimpan terenkripsi (${saved.maskedKey}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan layanan AI.');
    }
  };

  const handleDeleteAiProvider = async (id: string) => {
    setErrorMsg(null);
    if (offlineMode) {
      setAiProviders((prev) => prev.filter((p) => p.id !== id));
      return;
    }
    try {
      await deleteAiProviderApi(id);
      setAiProviders((prev) => prev.filter((p) => p.id !== id));
      setNotice('Pengaturan layanan AI dihapus.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus pengaturan layanan AI.');
    }
  };

  const handleTestAiProvider = async (id: string) => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Pengujian koneksi layanan AI memerlukan koneksi ke server.');
      return;
    }
    setTestingProviderId(id);
    try {
      const res = await testAiProviderApi(id);
      if (res.reachable) {
        setNotice(res.detail);
      } else {
        setErrorMsg(res.detail);
      }
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menguji koneksi layanan AI.');
    } finally {
      setTestingProviderId(null);
    }
  };

  const handleTestStorageConnection = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Pengujian koneksi penyimpanan berkas memerlukan koneksi ke server.');
      return;
    }
    setTestingStorage(true);
    try {
      const res = await testStorageConnectionApi();
      if (res.reachable) {
        setNotice(res.detail);
      } else {
        setErrorMsg(res.detail);
      }
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menguji koneksi penyimpanan berkas.');
    } finally {
      setTestingStorage(false);
    }
  };

  const handleRunMaintenance = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Pembersihan berkas otomatis memerlukan koneksi ke server.');
      return;
    }
    setRunningMaintenance(true);
    try {
      const res = await runSystemMaintenanceApi();
      setNotice(
        `Pembersihan selesai: ${res.summary.trashedPurgedCount} item Tempat Sampah kedaluwarsa dan ${res.summary.artifactsPurgedCount} berkas foto/suara lama dibersihkan.`
      );
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan pembersihan berkas otomatis.');
    } finally {
      setRunningMaintenance(false);
    }
  };

  const handleCreateBackup = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Pembuatan cadangan data memerlukan koneksi ke server.');
      return;
    }
    setCreatingBackup(true);
    try {
      const res = await createBackupSnapshotApi();
      const checksumShort = res.backup.sha256Checksum ? res.backup.sha256Checksum.slice(0, 10) : '-';
      setNotice(
        `Cadangan data berhasil disimpan aman (${res.summary.materials} materi, ${res.summary.rpms} RPM, ${res.summary.students} siswa, kode periksa ${checksumShort}).`
      );
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan salinan cadangan data.');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleVerifyBackupRestore = async (backupId: string) => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Uji pemulihan cadangan memerlukan koneksi ke server.');
      return;
    }
    setVerifyingBackupId(backupId);
    try {
      const res = await verifyBackupRestoreApi(backupId);
      setNotice(res.detail);
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memverifikasi arsip cadangan.');
    } finally {
      setVerifyingBackupId(null);
    }
  };

  const handlePurgePublicCache = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Penyegaran halaman publik memerlukan koneksi ke server.');
      return;
    }
    setPurgingCache(true);
    try {
      const res = await purgePublicCacheApi();
      setNotice(res.detail);
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyegarkan halaman publik.');
    } finally {
      setPurgingCache(false);
    }
  };

  const handleTestEmailDelivery = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (offlineMode) {
      setNotice('Uji kirim email memerlukan koneksi ke server.');
      return;
    }
    const trimmedRecipient = testEmailRecipient.trim();
    if (trimmedRecipient && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedRecipient)) {
      setErrorMsg('Format alamat email tujuan uji coba tidak valid (contoh: nama@gmail.com).');
      return;
    }
    setTestingEmail(true);
    try {
      const res = await testEmailDeliveryApi(trimmedRecipient || undefined);
      setNotice(res.detail);
      void refreshState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menguji pengiriman email.');
    } finally {
      setTestingEmail(false);
    }
  };

  useEffect(() => {
    void refreshState();
  }, []);

  const handleAddDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!draftTitle.trim()) return;
    const item: OfflineDraftItem = {
      id: `draft-${Date.now()}`,
      entityType: draftType,
      entityId: `${draftType}-${Date.now()}`,
      baseVersion: 0,
      title: draftTitle.trim(),
      contentSummary: draftSummary.trim(),
      updatedAt: new Date().toISOString(),
    };
    const updated = await saveOfflineDraft(item);
    setDrafts(updated);
    setDraftTitle('');
    setDraftSummary('');
    setNotice(`Draf "${item.title}" tersimpan terenkripsi di perangkat ini.`);
  };

  const handleSyncNow = async () => {
    if (drafts.length === 0) {
      setNotice('Tidak ada draf yang perlu disinkronkan.');
      return;
    }
    setSyncing(true);
    setErrorMsg(null);

    if (offlineMode) {
      setTimeout(() => {
        setServerRevision((r) => r + drafts.length);
        setServerRecords((prev) => [
          ...drafts.map((d) => ({
            entityType: d.entityType,
            entityId: d.entityId,
            version: d.baseVersion + 1,
            title: d.title,
            contentSummary: d.contentSummary,
            updatedAt: new Date().toISOString(),
          })),
          ...prev,
        ]);
        setNotice(`${drafts.length} draf berhasil disimulasikan tersinkron ke server.`);
        setSyncing(false);
      }, 250);
      return;
    }

    try {
      const res = await pushOfflineSyncApi(
        drafts.map((d) => ({
          entityType: d.entityType,
          entityId: d.entityId,
          baseVersion: d.baseVersion,
          resolution: 'fail_on_conflict',
          title: d.title,
          contentSummary: d.contentSummary,
          clientUpdatedAt: d.updatedAt,
        }))
      );
      setServerRevision(res.serverRevision);
      setConflicts(res.conflicts);
      for (const appItem of res.applied) {
        const hit = drafts.find((d) => d.entityType === appItem.entityType && d.entityId === appItem.entityId);
        if (hit) await removeOfflineDraft(hit.id);
      }
      await refreshState();
      setNotice(
        res.conflicts.length > 0
          ? `${res.applied.length} draf terkirim, namun ada ${res.conflicts.length} perbedaan versi yang perlu Ibu pilih.`
          : `${res.applied.length} draf berhasil disinkronkan ke server.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyinkronkan draf.');
    } finally {
      setSyncing(false);
    }
  };

  const handleResolveConflict = async (conflict: SyncConflictDto, choice: 'client_wins' | 'server_wins') => {
    setErrorMsg(null);
    if (offlineMode) {
      setConflicts((prev) => prev.filter((c) => c.entityId !== conflict.entityId));
      setNotice(
        choice === 'client_wins'
          ? `Perubahan dari perangkat ini dipilih untuk "${conflict.clientPayload.title}".`
          : `Versi terbaru di server dipertahankan untuk "${conflict.serverSnapshot.title}".`
      );
      return;
    }

    try {
      const matchingDraft = drafts.find(
        (d) => d.entityType === conflict.entityType && d.entityId === conflict.entityId
      );
      const res = await pushOfflineSyncApi([
        {
          entityType: conflict.entityType,
          entityId: conflict.entityId,
          baseVersion: conflict.baseVersion,
          resolution: choice,
          title: conflict.clientPayload.title,
          contentSummary: conflict.clientPayload.contentSummary,
        },
      ]);
      if (matchingDraft) {
        await removeOfflineDraft(matchingDraft.id);
      }
      setConflicts((prev) => prev.filter((c) => c.entityId !== conflict.entityId));
      setServerRevision(res.serverRevision);
      await refreshState();
      setNotice('Perbedaan versi sudah diselesaikan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyelesaikan perbedaan versi draf.');
    }
  };

  const handleWipeDrafts = () => {
    wipeOfflineDraftsOnLogout();
    setDrafts([]);
    setConflicts([]);
    setNotice('Seluruh draf lokal di perangkat ini sudah dibersihkan demi privasi.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0D3B66]">Pengaturan Akun &amp; Keamanan</h1>
          <p className="mt-1 text-sm text-[#4B586B]">
            Atur kata sandi, keamanan masuk 2 langkah, catatan offline, dan riwayat aktivitas akun Ibu Uus.
          </p>
        </div>

        {offlineMode && (
          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-1 text-xs font-semibold text-[#7A5A12]">
            Mode Contoh
          </span>
        )}
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void refreshState()} />}

      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-[#E2D9C8] pb-3 text-sm font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('security')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 transition-colors ${
            activeTab === 'security' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
          }`}
        >
          <KeyRound className="h-4 w-4 shrink-0" />
          <span>Keamanan &amp; Sandi</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('offline')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 transition-colors ${
            activeTab === 'offline' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
          }`}
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>Catatan Offline ({drafts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai_logs')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 transition-colors ${
            activeTab === 'ai_logs' ? 'bg-[#0D3B66] text-white' : 'bg-white text-[#4B586B] hover:bg-[#F2EDE4]'
          }`}
        >
          <History className="h-4 w-4 shrink-0" />
          <span>Asisten AI &amp; Riwayat</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#5F8F72]/40 bg-[#EAF4EE] px-4 py-3 text-sm font-medium text-[#2B593F]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-3 text-sm font-medium text-[#A61D2F]">
          {errorMsg}
        </div>
      )}

      <TabTransition activeKey={activeTab}>
      {activeTab === 'security' && (
        <div className="space-y-5">
      {/* Ubah Kata Sandi Akun */}
      <form onSubmit={handleChangePassword} className="space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 shrink-0 text-[#0D3B66]" />
            <h2 className="font-display text-lg font-bold text-[#0D3B66]">Ubah Kata Sandi</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
          >
            {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            <span>{showPasswords ? 'Sembunyikan sandi' : 'Tampilkan sandi'}</span>
          </button>
        </div>
        <p className="text-sm text-[#4B586B]">
          Ganti kata sandi secara berkala untuk menjaga akun tetap aman. Minimal 8 karakter.
        </p>
        <div className="grid gap-3 @2xl:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="pwd-current" className="mb-1.5 block text-xs font-semibold text-[#0D3B66]">
              Kata Sandi Saat Ini
            </label>
            <input
              id="pwd-current"
              name="currentPassword"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              className="min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="pwd-new" className="mb-1.5 block text-xs font-semibold text-[#0D3B66]">
              Kata Sandi Baru
            </label>
            <input
              id="pwd-new"
              name="newPassword"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={8}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="pwd-confirm" className="mb-1.5 block text-xs font-semibold text-[#0D3B66]">
              Ulangi Kata Sandi Baru
            </label>
            <input
              id="pwd-confirm"
              name="confirmPassword"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              className="min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            className="min-h-[44px] cursor-pointer rounded-xl bg-[#0D3B66] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
          >
            Simpan Kata Sandi Baru
          </button>
          <button
            type="button"
            disabled={revokingOtherSessions}
            onClick={() => void handleLogoutOtherSessions()}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#D65A71]/45 bg-[#FDECEE]/60 px-4 py-2.5 text-sm font-semibold text-[#A61D2F] hover:bg-[#FDECEE] disabled:opacity-55"
          >
            <LogOut className="h-4 w-4" />
            <span>{revokingOtherSessions ? 'Memproses...' : 'Keluar dari Perangkat Lain'}</span>
          </button>
        </div>
      </form>

      {/* Keamanan Masuk 2 Langkah (Pemilik Akun) */}
      <div className="space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#5F8F72]" />
              <h2 className="font-display text-lg font-bold text-[#0D3B66]">Keamanan Masuk 2 Langkah</h2>
            </div>
            <p className="mt-1 text-sm text-[#4B586B]">
              Tambahkan lapisan kode 6 angka dari aplikasi autentikator saat Ibu masuk dari perangkat baru.
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${
              twoStepEnabled ? 'bg-[#EAF4EE] text-[#2B593F]' : 'bg-[#FEF6E2] text-[#7A5A12]'
            }`}
          >
            {twoStepEnabled ? 'Sudah Aktif' : 'Belum Diaktifkan'}
          </span>
        </div>

        {!twoStepEnabled && !setupQrUri && (
          <button
            type="button"
            onClick={() => void handleStartTwoStep()}
            className="min-h-[44px] cursor-pointer rounded-xl bg-[#0D3B66] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C]"
          >
            Aktifkan Kode Keamanan 6 Angka
          </button>
        )}

        {setupQrUri && (
          <div className="grid gap-4 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 sm:grid-cols-12">
            <div className="flex flex-col items-center justify-center sm:col-span-4">
              {(() => {
                const qr = generateQrMatrix(setupQrUri);
                return (
                  <svg
                    viewBox={`-2 -2 ${qr.length + 4} ${qr.length + 4}`}
                    shapeRendering="crispEdges"
                    aria-label="Kode QR aplikasi autentikator"
                    className="h-36 w-36 rounded-xl border border-[#E2D9C8] bg-white p-1.5"
                  >
                    <rect x={-2} y={-2} width={qr.length + 4} height={qr.length + 4} fill="#FFFFFF" />
                    {qr.map((row, rIdx) =>
                      row.map((cell, cIdx) =>
                        cell ? <rect key={`${rIdx}-${cIdx}`} x={cIdx} y={rIdx} width={1} height={1} fill="#0D3B66" /> : null
                      )
                    )}
                  </svg>
                );
              })()}
              <span className="mt-2 text-center text-[11px] text-[#4B586B]">
                Pindai dengan aplikasi autentikator di HP
              </span>
            </div>

            <div className="min-w-0 space-y-3 sm:col-span-8">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0D3B66]">Kode Pemulihan Darurat (Simpan Baik-Baik)</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(recoveryCodes.join('\n'));
                      setNotice('Kode pemulihan darurat disalin.');
                    }}
                    className="cursor-pointer text-[11px] font-semibold text-[#0D3B66] underline"
                  >
                    Salin Semua
                  </button>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {recoveryCodes.map((rc) => (
                    <div
                      key={rc}
                      className="font-mono-code rounded-lg border border-[#E2D9C8] bg-white px-2 py-1 text-center text-[11px] text-[#0D3B66]"
                    >
                      {rc}
                    </div>
                  ))}
                </div>
              </div>

              <form onSubmit={handleConfirmTwoStep} className="flex flex-wrap items-center gap-2">
                <input
                  id="mfa-verify-code"
                  name="mfaVerifyCode"
                  type="text"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  value={verifyDigits}
                  onChange={(e) => setVerifyDigits(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 angka konfirmasi"
                  className="font-mono-code min-h-[44px] w-48 rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-center text-base tracking-widest sm:text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[44px] cursor-pointer rounded-xl bg-[#5F8F72] px-4 py-2 text-sm font-semibold text-white"
                >
                  Verifikasi &amp; Aktifkan
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
        </div>
      )}

      {activeTab === 'offline' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2D9C8] bg-white px-5 py-3.5 text-xs">
            <span className="font-medium text-[#4B586B]">
              Catatan offline disimpan teracak di browser dan otomatis dihapus saat Ibu menekan tombol Keluar.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1 font-semibold text-[#0D3B66]">
                Perangkat: {runtimeLabel}
              </span>
              <span
                className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-1 font-semibold ${
                  offlineMode
                    ? 'border-[#C79A3A]/50 bg-[#FEF6E2] text-[#7A5A12]'
                    : 'border-[#5F8F72]/50 bg-[#EAF4EE] text-[#2B593F]'
                }`}
              >
                {offlineMode ? 'Mode Offline / Contoh' : `Tersambung (Revisi ${serverRevision})`}
              </span>
            </div>
          </div>

      {conflicts.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-[#C79A3A] bg-[#FEF6E2] p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#7A5A12]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Perlu Pilihan Ibu: Ditemukan Perbedaan Versi</span>
          </div>
          {conflicts.map((conf) => (
            <div key={conf.entityId} className="space-y-2 rounded-xl border border-[#E2D9C8] bg-white p-4 text-xs">
              <div className="font-bold text-[#0D3B66]">{conf.clientPayload.title}</div>
              <p className="text-[#4B586B]">
                Di server sudah ada perubahan lebih baru ({conf.serverSnapshot.title}). Mana yang ingin Ibu simpan?
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleResolveConflict(conf, 'client_wins')}
                  className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 font-semibold text-white"
                >
                  Gunakan Versi Perangkat Ini
                </button>
                <button
                  type="button"
                  onClick={() => void handleResolveConflict(conf, 'server_wins')}
                  className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-1.5 font-semibold text-[#0D3B66]"
                >
                  Pertahankan Versi Server
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-5 @4xl:grid-cols-12">
        <form onSubmit={handleAddDraft} className="min-w-0 space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-5 @4xl:col-span-5">
          <h2 className="font-display text-base font-bold text-[#0D3B66]">Simpan Catatan Draf Offline</h2>
          <div>
            <label htmlFor="draft-kind" className="mb-1 block text-xs font-semibold text-[#0D3B66]">
              Jenis Catatan
            </label>
            <select
              id="draft-kind"
              value={draftType}
              onChange={(e) => setDraftType(e.target.value as OfflineDraftItem['entityType'])}
              className="min-h-[44px] w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-base sm:text-xs"
            >
              <option value="rpm">Rencana Ajar (RPM)</option>
              <option value="material">Bahan Ajar</option>
              <option value="grade_note">Catatan Nilai</option>
            </select>
          </div>
          <div>
            <label htmlFor="draft-title" className="mb-1 block text-xs font-semibold text-[#0D3B66]">
              Judul Draf
            </label>
            <input
              id="draft-title"
              required
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Mis. Revisi Soal Narrative Text 8B"
              className="min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-base sm:text-xs"
            />
          </div>
          <div>
            <label htmlFor="draft-body" className="mb-1 block text-xs font-semibold text-[#0D3B66]">
              Ringkasan Isi
            </label>
            <textarea
              id="draft-body"
              rows={3}
              value={draftSummary}
              onChange={(e) => setDraftSummary(e.target.value)}
              placeholder="Tulis catatan atau perubahan sementara..."
              className="w-full min-w-0 rounded-xl border border-[#C4B7A0] p-2.5 text-base sm:text-xs"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] w-full cursor-pointer rounded-xl bg-[#0D3B66] py-2.5 text-xs font-semibold text-white"
          >
            Simpan di Perangkat Ini
          </button>
        </form>

        <div className="min-w-0 space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-5 @4xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
            <h2 className="font-display text-base font-bold text-[#0D3B66]">
              Antrean Sinkronisasi ({drafts.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSyncNow()}
                disabled={syncing}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#5F8F72] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-55"
              >
                {syncing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
                <span>Sinkronkan Sekarang</span>
              </button>
              <button
                type="button"
                onClick={handleWipeDrafts}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-xl border border-[#D65A71]/40 px-3 py-2 text-xs font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan Draf</span>
              </button>
            </div>
          </div>

          {drafts.length === 0 ? (
            <p className="text-xs text-[#6E7A8A]">
              Belum ada draf tersimpan di perangkat ini. Draf baru aman dipakai saat koneksi tidak stabil.
            </p>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((d) => (
                <div key={d.id} className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F6E8D2] px-2.5 py-0.5 text-[11px] font-bold text-[#0D3B66]">
                      {getDraftTypeLabel(d.entityType)}
                    </span>
                    <span className="text-[11px] text-[#6E7A8A]">
                      {new Date(d.updatedAt).toLocaleTimeString('id-ID')}
                    </span>
                  </div>
                  <div className="mt-1.5 font-semibold text-[#0D3B66]">{d.title}</div>
                  {d.contentSummary && <p className="mt-1 text-[#4B586B]">{d.contentSummary}</p>}
                </div>
              ))}
            </div>
          )}

          {serverRecords.length > 0 && (
            <div className="border-t border-[#E2D9C8] pt-3">
              <div className="text-xs font-bold text-[#0D3B66]">Sudah Tersinkron ({serverRecords.length})</div>
              <div className="mt-2 space-y-1.5 text-xs">
                {serverRecords.map((rec) => (
                  <div key={`${rec.entityType}-${rec.entityId}`} className="flex items-center justify-between gap-2 rounded-lg bg-[#EAF4EE] px-3 py-2 text-[#2B593F]">
                    <span className="truncate font-medium">{rec.title}</span>
                    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-bold">
                      Salinan {rec.version}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
        </div>
      )}

      {activeTab === 'ai_logs' && (
        <div className="space-y-5">
      <div className="rounded-2xl border border-[#E2D9C8] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#5F8F72]" />
            <h2 className="font-display text-base font-bold text-[#0D3B66]">
              Status Penyimpanan &amp; Kesiapan Ruang Kerja
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[#6E7A8A]">
              {runtimeStatus
                ? `Diperiksa ${new Date(runtimeStatus.checkedAt).toLocaleTimeString('id-ID')}`
                : 'Menunggu koneksi server'}
            </span>
            <button
              type="button"
              disabled={testingStorage}
              onClick={() => void handleTestStorageConnection()}
              className="cursor-pointer rounded-lg border border-[#0D3B66]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#EBF3FA] disabled:opacity-55"
            >
              {testingStorage ? 'Menguji...' : 'Uji Penyimpanan'}
            </button>
            <button
              type="button"
              disabled={runningMaintenance}
              onClick={() => void handleRunMaintenance()}
              className="cursor-pointer rounded-lg border border-[#5F8F72]/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2B593F] hover:bg-[#EAF4EE] disabled:opacity-55"
            >
              {runningMaintenance ? 'Membersihkan...' : 'Jalankan Pembersihan'}
            </button>
            <button
              type="button"
              disabled={creatingBackup}
              onClick={() => void handleCreateBackup()}
              className="cursor-pointer rounded-lg bg-[#0D3B66] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#092B4C] disabled:opacity-55"
            >
              {creatingBackup ? 'Menyimpan...' : 'Cadangkan Data Sekarang'}
            </button>
            <button
              type="button"
              disabled={purgingCache}
              onClick={() => void handlePurgePublicCache()}
              className="cursor-pointer rounded-lg border border-[#0D3B66]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#EBF3FA] disabled:opacity-55"
            >
              {purgingCache ? 'Menyegarkan...' : 'Segarkan Halaman Publik'}
            </button>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <input
                type="email"
                value={testEmailRecipient}
                onChange={(e) => setTestEmailRecipient(e.target.value)}
                placeholder="Email tujuan uji (opsional)"
                aria-label="Email tujuan uji coba"
                className="min-w-0 w-44 max-w-full rounded-lg border border-[#D4CBB8] bg-white px-2.5 py-1 text-[11px] text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
              />
              <button
                type="button"
                disabled={testingEmail}
                onClick={() => void handleTestEmailDelivery()}
                className="cursor-pointer rounded-lg border border-[#0D3B66]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#EBF3FA] disabled:opacity-55"
              >
                {testingEmail ? 'Mengirim...' : 'Uji Kirim Email'}
              </button>
            </div>
          </div>
        </div>
        <div className="mt-3 grid gap-3 @xl:grid-cols-3">
          <div className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
            <div className="text-[11px] font-semibold text-[#6E7A8A]">Penyimpanan Data Kelas</div>
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  runtimeStatus?.databaseMode === 'persistent'
                    ? 'bg-[#EAF4EE] text-[#2B593F]'
                    : 'bg-[#FEF6E2] text-[#7A5A12]'
                }`}
              >
                {runtimeStatus?.databaseMode === 'persistent'
                  ? 'Tersimpan Permanen'
                  : 'Mode Pratinjau (Sementara)'}
              </span>
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
            <div className="text-[11px] font-semibold text-[#6E7A8A]">Penyimpanan Berkas Materi</div>
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  runtimeStatus?.fileStorageMode === 'cloud_s3'
                    ? 'bg-[#EAF4EE] text-[#2B593F]'
                    : 'bg-[#FEF6E2] text-[#7A5A12]'
                }`}
              >
                {runtimeStatus?.assetDomainMode === 'isolated_domain'
                  ? 'Domain Unduhan Aman (files.uussrir.my.id)'
                  : runtimeStatus?.fileStorageMode === 'cloud_s3'
                    ? 'Penyimpanan Awan Aktif'
                    : 'Sementara (Pratinjau)'}
              </span>
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
            <div className="text-[11px] font-semibold text-[#6E7A8A]">Asisten AI &amp; Pindai Foto/Suara</div>
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  runtimeStatus?.aiMode === 'personal_connected' || aiProviders.length > 0
                    ? 'bg-[#EAF4EE] text-[#2B593F]'
                    : 'bg-[#EBF3FA] text-[#0D3B66]'
                }`}
              >
                {runtimeStatus?.aiMode === 'personal_connected' || aiProviders.length > 0
                  ? `Terhubung (${Math.max(runtimeStatus?.aiProviderCount ?? 0, aiProviders.length)} layanan)`
                  : 'Mode Standar Sekolah'}
              </span>
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
            <div className="text-[11px] font-semibold text-[#6E7A8A]">Proteksi Formulir &amp; Ruang Live</div>
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  runtimeStatus?.captchaDriver && runtimeStatus.captchaDriver !== 'disabled'
                    ? 'bg-[#EAF4EE] text-[#2B593F]'
                    : 'bg-[#FEF6E2] text-[#7A5A12]'
                }`}
              >
                {runtimeStatus?.captchaDriver && runtimeStatus.captchaDriver !== 'disabled'
                  ? 'Verifikasi Keamanan Aktif'
                  : 'Belum Diaktifkan'}
              </span>
            </div>
          </div>
          <div className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
            <div className="text-[11px] font-semibold text-[#6E7A8A]">Pembersihan Otomatis (Privasi)</div>
            <div className="mt-1">
              <span className="inline-flex items-center rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-xs font-bold text-[#2B593F]">
                {runtimeStatus?.maintenance?.cronLabel ?? 'Setiap hari pukul 02.00 WIB'}
              </span>
            </div>
            {runtimeStatus?.maintenance?.lastRun && (
              <p className="mt-1 text-[11px] text-[#4B586B]">
                Terakhir: {new Date(runtimeStatus.maintenance.lastRun.ranAt).toLocaleString('id-ID')}
              </p>
            )}
          </div>
          <div className="min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
            <div className="text-[11px] font-semibold text-[#6E7A8A]">Cadangan Data Terakhir</div>
            <div className="mt-1">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  backups.length > 0 || runtimeStatus?.latestBackup
                    ? 'bg-[#EAF4EE] text-[#2B593F]'
                    : 'bg-[#FEF6E2] text-[#7A5A12]'
                }`}
              >
                {backups[0] || runtimeStatus?.latestBackup
                  ? 'Tersimpan Aman'
                  : 'Belum Ada Cadangan'}
              </span>
            </div>
            {(backups[0] || runtimeStatus?.latestBackup) && (
              <p className="mt-1 text-[11px] text-[#4B586B]">
                {new Date((backups[0] ?? runtimeStatus!.latestBackup!).startedAt).toLocaleString('id-ID')}
              </p>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-[#4B586B]">
          Mode pratinjau aman dipakai untuk latihan dan uji coba. Saat data kelas dan berkas siap disimpan jangka panjang, pengelola cukup menyambungkan ruang penyimpanan permanen dan layanan awan sekolah di pengaturan server.
        </p>

        {backups.length > 0 && (
          <div className="mt-4 border-t border-[#E2D9C8] pt-3">
            <div className="text-xs font-bold text-[#0D3B66]">Riwayat Cadangan Data ({backups.length})</div>
            <div className="mt-2 divide-y divide-[#F2EDE4] rounded-xl border border-[#E2D9C8] bg-[#FAF8F5]">
              {backups.slice(0, 5).map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#0D3B66]">{b.objectKey}</div>
                    <div className="font-mono-code text-[11px] text-[#6E7A8A]">
                      {b.sizeBytes ?? 0} byte | Kode: {b.sha256Checksum ? b.sha256Checksum.slice(0, 12) : '-'}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {b.restoreVerifiedAt && (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]">
                        Teruji
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={verifyingBackupId === b.id}
                      onClick={() => void handleVerifyBackupRestore(b.id)}
                      className="cursor-pointer rounded-lg border border-[#0D3B66]/30 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#EBF3FA] disabled:opacity-55"
                    >
                      {verifyingBackupId === b.id ? 'Menguji...' : 'Uji Pemulihan'}
                    </button>
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#2B593F]">
                      {b.status === 'completed' ? 'Tersimpan' : b.status === 'failed' ? 'Gagal' : 'Proses'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {readiness && (
        <div className="rounded-2xl border border-[#E2D9C8] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0D3B66]">
                Daftar Kesiapan Mengajar Harian
              </h2>
              <p className="mt-0.5 text-xs text-[#4B586B]">
                Panduan singkat agar kelas, materi publik, rencana ajar, dan nilai siswa siap dipakai setiap hari.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#EBF3FA] px-3 py-1 text-xs font-bold text-[#0D3B66]">
              {readiness.completedCount} / {readiness.totalCount} Siap ({readiness.readinessPct}%)
            </span>
          </div>
          <div className="mt-3 grid gap-2.5 @2xl:grid-cols-3">
            {readiness.items.map((item) => (
              <div
                key={item.id}
                className={`min-w-0 rounded-xl border p-3 ${
                  item.done ? 'border-[#5F8F72]/35 bg-[#EAF4EE]/60' : 'border-[#E2D9C8] bg-[#FAF8F5]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-[#0D3B66]">{item.title}</span>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.done ? 'bg-[#5F8F72] text-white' : 'bg-[#FEF6E2] text-[#7A5A12]'
                    }`}
                  >
                    {item.done ? 'Siap' : 'Perlu Dilengkapi'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#4B586B]">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-5 rounded-2xl border border-[#E2D9C8] bg-white p-6 @4xl:grid-cols-12">
        <form onSubmit={handleSaveAiProvider} className="min-w-0 space-y-3 @4xl:col-span-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 shrink-0 text-[#C79A3A]" />
            <h2 className="font-display text-base font-bold text-[#0D3B66]">
              Pengaturan Layanan Asisten AI (Opsional)
            </h2>
          </div>
          <p className="text-xs text-[#4B586B]">
            Sambungkan kunci layanan AI pribadi Ibu jika ingin menambah kuota bantuan Asisten Mengajar. Kunci disimpan acak dengan pengaman server.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="ai-provider-select" className="mb-1 block text-xs font-semibold text-[#0D3B66]">
                Layanan AI
              </label>
              <select
                id="ai-provider-select"
                value={providerKind}
                onChange={(e) => setProviderKind(e.target.value as AiProviderConfigDto['provider'])}
                className="min-h-[44px] w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-base sm:text-xs"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="openrouter">OpenRouter</option>
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="ai-daily-budget" className="mb-1 block text-xs font-semibold text-[#0D3B66]">
                Batas Harian (USD)
              </label>
              <input
                id="ai-daily-budget"
                type="number"
                step="0.5"
                min={0.5}
                max={100}
                value={dailyBudgetUsd}
                onChange={(e) => setDailyBudgetUsd(Number(e.target.value) || 2)}
                className="font-mono-code min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-base sm:text-xs"
              />
            </div>
          </div>
          <div>
            <label htmlFor="ai-api-key" className="mb-1 block text-xs font-semibold text-[#0D3B66]">
              Kunci Akses
            </label>
            <input
              id="ai-api-key"
              name="aiApiKey"
              type="password"
              autoComplete="off"
              value={providerKeyInput}
              onChange={(e) => setProviderKeyInput(e.target.value)}
              placeholder="Tempel kunci layanan AI di sini..."
              className="font-mono-code min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3 py-2 text-base sm:text-xs"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
          >
            Simpan Layanan AI
          </button>
        </form>

        <div className="min-w-0 space-y-2.5 @4xl:col-span-7">
          <div className="text-xs font-bold text-[#0D3B66]">Layanan AI Terhubung ({aiProviders.length})</div>
          {aiProviders.length === 0 ? (
            <p className="text-xs text-[#6E7A8A]">
              Belum ada kunci layanan AI pribadi yang ditambahkan. Asisten Mengajar tetap dapat memakai mode standar sekolah.
            </p>
          ) : (
            <div className="space-y-2">
              {aiProviders.map((prov) => (
                <div key={prov.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-[#0D3B66] uppercase">{prov.provider}</div>
                    <div className="font-mono-code text-[11px] text-[#4B586B]">
                      Kunci: {prov.maskedKey} | Batas harian: ${prov.dailyBudgetUsd} USD
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={testingProviderId === prov.id}
                      onClick={() => void handleTestAiProvider(prov.id)}
                      className="cursor-pointer rounded-lg border border-[#0D3B66]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#EBF3FA] disabled:opacity-55"
                    >
                      {testingProviderId === prov.id ? 'Menguji...' : 'Uji Koneksi'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAiProvider(prov.id)}
                      className="cursor-pointer rounded-lg border border-[#D65A71]/40 px-2.5 py-1 text-[11px] font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Riwayat Aktivitas Keamanan Akun */}
      <div className="space-y-3 rounded-2xl border border-[#E2D9C8] bg-white p-5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 shrink-0 text-[#0D3B66]" />
          <h2 className="font-display text-base font-bold text-[#0D3B66]">Riwayat Aktivitas Akun</h2>
        </div>
        <p className="text-xs text-[#4B586B]">
          Catatan perubahan penting di ruang kerja Ibu Uus untuk menjaga transparansi dan keamanan akun.
        </p>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-[#6E7A8A]">Belum ada catatan aktivitas terbaru.</p>
        ) : (
          <div className="divide-y divide-[#F2EDE4] rounded-xl border border-[#E2D9C8]">
            {auditLogs.slice(0, 12).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-[#1A2433]">{translateAuditAction(log.action)}</span>
                <span className="font-mono-code text-[11px] text-[#6E7A8A]">
                  {new Date(log.createdAt).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
        </div>
      )}
      </TabTransition>
    </div>
  );
}
