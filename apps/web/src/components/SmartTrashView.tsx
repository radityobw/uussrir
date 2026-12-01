import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Search, Trash2 } from 'lucide-react';
import {
  ApiProblemError,
  listTrashApi,
  purgeTrashApi,
  restoreTrashApi,
  type TrashRecordItem,
} from '../lib/api';
import { useEscapeKey } from '../lib/useEscapeKey';
import { FadeContent } from './MotionMicro';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';
import { HoldButton } from './WorkspaceMicro';

const PREVIEW_TRASH: TrashRecordItem[] = [
  {
    id: 'prev-t1',
    entityType: 'material',
    entityId: 'prev-mat-old',
    entityTitleSnapshot: 'Latihan Narrative Text Kelas 8 (Draf Lama)',
    originalLocation: 'Kelas 8 Semester 1',
    deletionOrigin: 'MANUAL',
    deletedAt: '2026-11-26T09:00:00Z',
    purgeAt: '2026-12-26T09:00:00Z',
    remainingDays: 28,
  },
];

function getTrashTypeLabel(entityType: string): string {
  switch (entityType) {
    case 'material':
      return 'Bahan Ajar';
    case 'folder':
      return 'Folder';
    case 'rpm':
      return 'Rencana Ajar';
    case 'curriculum':
      return 'Bank Kurikulum';
    case 'form':
      return 'Formulir';
    case 'student':
      return 'Data Siswa';
    case 'class':
      return 'Kelas';
    case 'assessment':
      return 'Kuis & Ujian';
    default:
      return entityType;
  }
}

const TRASH_FILTER_OPTIONS = [
  { id: 'all', label: 'Semua' },
  { id: 'material', label: 'Bahan Ajar' },
  { id: 'folder', label: 'Folder' },
  { id: 'rpm', label: 'Rencana Ajar' },
  { id: 'curriculum', label: 'Bank Kurikulum' },
  { id: 'student', label: 'Data Siswa' },
  { id: 'class', label: 'Kelas' },
  { id: 'form', label: 'Formulir' },
  { id: 'assessment', label: 'Kuis & Ujian' },
] as const;

export function SmartTrashView() {
  const [items, setItems] = useState<TrashRecordItem[]>([]);
  const [filterType, setFilterType] = useState<
    'all' | 'material' | 'folder' | 'rpm' | 'student' | 'form' | 'assessment' | 'class' | 'curriculum'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [conflictPrompt, setConflictPrompt] = useState<{
    recordId: string;
    currentName: string;
    suggestedName: string;
  } | null>(null);

  const [purgeTarget, setPurgeTarget] = useState<TrashRecordItem | null>(null);
  const [confirmInput, setConfirmInput] = useState('');

  useEscapeKey(Boolean(purgeTarget), () => {
    setPurgeTarget(null);
    setConfirmInput('');
  });

  const loadTrash = async () => {
    setLoading(true);
    try {
      const list = await listTrashApi(filterType === 'all' ? undefined : filterType);
      setItems(list);
      setOfflineMode(false);
    } catch {
      setItems(PREVIEW_TRASH);
      setOfflineMode(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTrash();
  }, [filterType]);

  const handleRestore = async (record: TrashRecordItem, conflictResolution: 'fail' | 'rename' = 'fail') => {
    setErrorMsg(null);
    if (offlineMode) {
      setItems((prev) => prev.filter((x) => x.id !== record.id));
      setNotice(`"${record.entityTitleSnapshot ?? record.entityId}" dipulihkan ke ${record.originalLocation}.`);
      return;
    }

    try {
      const res = await restoreTrashApi(record.id, conflictResolution);
      if (res.restored) {
        setConflictPrompt(null);
        setItems((prev) => prev.filter((x) => x.id !== record.id));
        setNotice(`Berhasil memulihkan "${res.restoredName ?? record.entityTitleSnapshot}".`);
      }
    } catch (err) {
      if (err instanceof ApiProblemError && err.status === 409 && err.code === 'RESTORE_NAME_CONFLICT') {
        const extra = Array.isArray(err.extra) ? (err.extra[0] as { message?: string } | undefined) : undefined;
        setConflictPrompt({
          recordId: record.id,
          currentName: record.entityTitleSnapshot ?? 'Item',
          suggestedName: extra?.message ?? `${record.entityTitleSnapshot ?? 'Item'} (Restored)`,
        });
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulihkan item.');
    }
  };

  const executePurge = async () => {
    if (!purgeTarget) return;
    if (confirmInput !== 'HAPUS PERMANEN') {
      setErrorMsg('Ketik persis "HAPUS PERMANEN" untuk melanjutkan.');
      return;
    }

    if (offlineMode) {
      setItems((prev) => prev.filter((x) => x.id !== purgeTarget.id));
      setNotice(`"${purgeTarget.entityTitleSnapshot}" dihapus permanen.`);
      setPurgeTarget(null);
      setConfirmInput('');
      return;
    }

    try {
      await purgeTrashApi(purgeTarget.id, confirmInput);
      setItems((prev) => prev.filter((x) => x.id !== purgeTarget.id));
      setNotice(`"${purgeTarget.entityTitleSnapshot}" dan lampirannya dihapus permanen.`);
      setPurgeTarget(null);
      setConfirmInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus permanen.');
    }
  };

  const handlePurgeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executePurge();
  };

  const filtered = items.filter((i) => {
    if (filterType !== 'all' && i.entityType !== filterType) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const hay = `${i.entityTitleSnapshot ?? ''} ${i.originalLocation} ${getTrashTypeLabel(i.entityType)}`.toLowerCase();
    return hay.includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <FadeContent
            as="h1"
            text="Tempat Sampah"
            className="block font-display text-2xl font-bold text-[#0D3B66]"
          />
          <p className="mt-1 text-sm text-[#4B586B]">
            File, folder, atau data yang dihapus disimpan sementara selama 30 hari agar mudah dikembalikan jika tidak sengaja terhapus.
          </p>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void loadTrash()} />}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2D9C8] bg-white p-3.5">
        <div className="relative min-w-0 flex-1 basis-[200px]">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6E7A8A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama file, kelas, atau lokasi asal..."
            className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-1.5 pr-3 pl-9 text-xs text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TRASH_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterType(opt.id)}
              className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${
                filterType === opt.id
                  ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                  : 'border-[#E2D9C8] bg-white text-[#4B586B]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#5F8F72]/40 bg-[#EAF4EE] px-4 py-2.5 text-xs font-medium text-[#2B593F]">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-2.5 text-xs font-medium text-[#A61D2F]">
          {errorMsg}
        </div>
      )}

      {conflictPrompt && (
        <div className="rounded-2xl border border-[#C79A3A] bg-[#FEF6E2] p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#7D5308]" />
            <div className="flex-1 text-xs text-[#7D5308]">
              <div className="font-bold">Nama yang Sama Sudah Dipakai</div>
              <p className="mt-1">
                Nama "{conflictPrompt.currentName}" sudah ada di daftar aktif. Kembalikan sebagai "
                {conflictPrompt.suggestedName}"?
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = items.find((i) => i.id === conflictPrompt.recordId);
                    if (target) void handleRestore(target, 'rename');
                  }}
                  className="cursor-pointer rounded-lg bg-[#0D3B66] px-3 py-1.5 font-semibold text-white"
                >
                  Pulihkan dengan Nama Baru
                </button>
                <button
                  type="button"
                  onClick={() => setConflictPrompt(null)}
                  className="cursor-pointer rounded-lg border border-[#C4B7A0] bg-white px-3 py-1.5 font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E2D9C8] bg-white p-8 text-center text-xs text-[#6E7A8A]">
          Memuat isi Tempat Sampah...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#C4B7A0] bg-white p-8 text-center">
          <Trash2 className="mx-auto h-8 w-8 text-[#6E7A8A]" />
          <div className="mt-2 text-sm font-semibold text-[#0D3B66]">Tempat Sampah Kosong</div>
          <p className="mt-1 text-xs text-[#4B586B]">Belum ada file atau folder yang dihapus.</p>
        </div>
      ) : (
        <div className="min-w-0 max-w-full overflow-x-auto rounded-2xl border border-[#E2D9C8] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2D9C8] bg-[#F2EDE4] text-[#4B586B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Nama Item</th>
                <th className="px-4 py-3 font-semibold">Jenis</th>
                <th className="px-4 py-3 font-semibold">Lokasi Awal</th>
                <th className="px-4 py-3 font-semibold">Dihapus Oleh</th>
                <th className="px-4 py-3 font-semibold">Sisa Waktu</th>
                <th className="px-4 py-3 text-right font-semibold">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2D9C8]">
              {filtered.map((rec) => (
                <tr key={rec.id} className="hover:bg-[#FAF8F5]">
                  <td className="px-4 py-3 font-semibold text-[#0D3B66]">
                    {rec.entityTitleSnapshot ?? rec.entityId}
                  </td>
                  <td className="px-4 py-3 text-[#4B586B]">{getTrashTypeLabel(rec.entityType)}</td>
                  <td className="px-4 py-3 text-[#4B586B]">{rec.originalLocation ?? 'Folder Utama'}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F2EDE4] px-2.5 py-0.5 text-[11px] font-medium text-[#4B586B]">
                      {rec.deletionOrigin === 'AI' ? 'Asisten AI' : 'Ibu Uus'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono-code text-[#7A5A12]">{rec.remainingDays} hari lagi</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRestore(rec, 'fail')}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#EAF4EE] px-2.5 py-1.5 font-semibold text-[#2B593F]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Pulihkan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPurgeTarget(rec);
                          setConfirmInput('');
                        }}
                        className="cursor-pointer rounded-lg bg-[#FDECEE] px-2.5 py-1.5 font-semibold text-[#A61D2F]"
                      >
                        Hapus Permanen
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {purgeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Hapus Permanen"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPurgeTarget(null);
              setConfirmInput('');
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <form onSubmit={handlePurgeSubmit} className="w-full max-w-md rounded-2xl border border-[#D65A71] bg-white p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-[#A61D2F]">Hapus Permanen?</h2>
            <p className="mt-2 text-xs text-[#4B586B]">
              Item "{purgeTarget.entityTitleSnapshot}" beserta lampirannya akan dihapus selamanya dan tidak bisa dikembalikan lagi. Ketik{' '}
              <code className="font-mono-code font-bold text-[#A61D2F]">HAPUS PERMANEN</code> untuk melanjutkan.
            </p>
            <input
              type="text"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder="HAPUS PERMANEN"
              className="font-mono-code mt-3 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
              >
                Batal
              </button>
              <HoldButton
                label="Tahan: Hapus Selamanya"
                holdingLabel="Menghapus permanen..."
                doneLabel="Terhapus"
                tone="danger"
                disabled={confirmInput !== 'HAPUS PERMANEN'}
                onComplete={executePurge}
              />
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
