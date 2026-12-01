import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Download, FileText, RefreshCw, Search, X } from 'lucide-react';
import {
  getSignedUrlApi,
  listMaterialsApi,
  searchRagApi,
  type MaterialItem,
  type RagCitationItem,
} from '../lib/api';
import { useEscapeKey } from '../lib/useEscapeKey';
import { FadeContent } from './MotionMicro';

const PREVIEW_STUDENT_MATERIALS: MaterialItem[] = [
  {
    id: 'stu-m1',
    folderId: null,
    title: 'Recount Text Vocabulary & Irregular Verbs',
    subject: 'Bahasa Inggris',
    description: 'Materi terbuka dan materi kelas Anda.',
    contentText: 'Recount text retells past experiences in chronological order using regular and irregular verbs.',
    visibility: 'public',
    currentFileId: null,
    classIds: [],
    ragStatus: 'indexed',
    updatedAt: '2026-11-28T07:00:00Z',
  },
];

export function StudentMaterialsView() {
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [query, setQuery] = useState('');
  const [citations, setCitations] = useState<RagCitationItem[] | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [activeMaterial, setActiveMaterial] = useState<MaterialItem | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);

  useEscapeKey(Boolean(activeMaterial), () => setActiveMaterial(null));

  const loadMaterials = useCallback(async () => {
    setRetrying(true);
    try {
      const items = await listMaterialsApi();
      setMaterials(items);
      setOfflineMode(false);
    } catch {
      setMaterials(PREVIEW_STUDENT_MATERIALS);
      setOfflineMode(true);
    } finally {
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    void loadMaterials();
  }, [loadMaterials]);

  const handleOpenAttachment = async (mat: MaterialItem) => {
    setReaderError(null);
    if (offlineMode || !mat.currentFileId) {
      setReaderError('Lampiran file hanya tersedia saat tersambung ke server.');
      return;
    }
    try {
      const res = await getSignedUrlApi(mat.id);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setReaderError(err instanceof Error ? err.message : 'Lampiran materi belum siap dibuka.');
    }
  };

  const openCitationMaterial = (cit: RagCitationItem) => {
    setReaderError(null);
    const found = materials.find((m) => m.id === cit.materialId);
    if (found) {
      setActiveMaterial(found);
      return;
    }
    setActiveMaterial({
      id: cit.materialId,
      folderId: cit.folderId,
      title: cit.title,
      subject: cit.subject,
      description: '',
      contentText: cit.snippet,
      visibility: cit.visibility,
      currentFileId: null,
      classIds: [],
      ragStatus: 'indexed',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setCitations(null);
      return;
    }
    if (offlineMode) {
      const hits = materials
        .filter((m) => `${m.title} ${m.contentText}`.toLowerCase().includes(q.toLowerCase()))
        .map((m, idx) => ({
          chunkId: m.id,
          materialId: m.id,
          title: m.title,
          subject: m.subject,
          visibility: m.visibility,
          folderId: m.folderId,
          chunkIndex: 0,
          pageNumber: 1,
          snippet: m.contentText,
          rrfScore: 0.032 - idx * 0.005,
          lexicalRank: idx + 1,
          vectorRank: idx + 1,
        }));
      setCitations(hits);
      return;
    }
    const res = await searchRagApi(q, 5).catch(() => []);
    setCitations(res);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E2D9C8] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <FadeContent
              as="h2"
              text="Materi Kelas & Pencarian Cepat"
              className="block font-display text-lg font-bold text-[#0D3B66]"
            />
            <p className="mt-1 text-xs text-[#4B586B]">
              Menampilkan bahan ajar khusus kelas Anda dan materi terbuka dari Ibu Uus.
            </p>
          </div>
          {offlineMode && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[#FEF6E2] px-3 py-1 text-[11px] font-semibold text-[#7A5A12]">
              Mode Contoh
            </span>
          )}
        </div>

        {offlineMode && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5A3] bg-[#FEF9EA] px-3.5 py-2.5 text-xs text-[#7A5A12]">
            <span>Menampilkan contoh materi karena sesi Portal Siswa belum tersambung ke server.</span>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/login"
                className="inline-flex items-center whitespace-nowrap rounded-lg bg-[#0D3B66] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0A2E50]"
              >
                Masuk ke Portal Siswa
              </a>
              <button
                type="button"
                onClick={() => void loadMaterials()}
                disabled={retrying}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[#C4B7A0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5] disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{retrying ? 'Menyambungkan...' : 'Coba Sambung Ulang'}</span>
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSearch} className="mt-4 flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1 basis-[180px]">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6E7A8A]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari topik Bahasa Inggris di materi kelas Anda..."
              className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-2 pr-3 pl-9 text-xs"
            />
          </div>
          <button
            type="submit"
            className="flex cursor-pointer items-center gap-1 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Cari</span>
          </button>
        </form>

        {citations && (
          <div className="mt-4 space-y-2 rounded-xl bg-[#EBF3FA] p-3">
            <div className="text-xs font-bold text-[#0D3B66]">Hasil Pencarian ({citations.length})</div>
            {citations.length === 0 ? (
              <p className="text-xs text-[#4B586B]">Belum ditemukan bagian materi yang cocok dengan pencarian Anda.</p>
            ) : (
              citations.map((c) => (
                <div key={c.chunkId} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-white p-2.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#0D3B66]">{c.title}</div>
                    <p className="mt-1 text-[#4B586B]">{c.snippet}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCitationMaterial(c)}
                    className="shrink-0 cursor-pointer rounded-lg bg-[#F2EDE4] px-2.5 py-1.5 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#E2D9C8]"
                  >
                    Baca Materi
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {materials.map((mat) => (
          <article
            key={mat.id}
            className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E2D9C8] bg-white p-4"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5F8F72]">
                  <BookOpen className="h-4 w-4 shrink-0" />
                  <span>{mat.subject}</span>
                </div>
                <span
                  className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    mat.visibility === 'class'
                      ? 'border-[#BBD4EA] bg-[#EBF3FA] text-[#0D3B66]'
                      : 'border-[#A7D3B8] bg-[#EAF4EE] text-[#2B593F]'
                  }`}
                >
                  {mat.visibility === 'class' ? 'Khusus Kelas Anda' : 'Materi Terbuka'}
                </span>
              </div>
              <h3 className="mt-2 font-display text-base font-bold text-[#0D3B66]">{mat.title}</h3>
              <p className="mt-1 text-xs text-[#4B586B]">
                {mat.description || mat.contentText.slice(0, 120) || 'Klik untuk membaca isi lengkap materi.'}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2D9C8] pt-3">
              <button
                type="button"
                onClick={() => {
                  setReaderError(null);
                  setActiveMaterial(mat);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Baca Materi Lengkap</span>
              </button>
              {mat.currentFileId && (
                <button
                  type="button"
                  onClick={() => void handleOpenAttachment(mat)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#F2EDE4]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Buka Lampiran</span>
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {activeMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeMaterial.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveMaterial(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2D9C8] pb-3">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#EAF4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#2B593F]">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{activeMaterial.subject}</span>
                  </span>
                  <span
                    className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      activeMaterial.visibility === 'class'
                        ? 'border-[#BBD4EA] bg-[#EBF3FA] text-[#0D3B66]'
                        : 'border-[#A7D3B8] bg-[#EAF4EE] text-[#2B593F]'
                    }`}
                  >
                    {activeMaterial.visibility === 'class' ? 'Khusus Kelas Anda' : 'Materi Terbuka'}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-[#0D3B66]">{activeMaterial.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveMaterial(null)}
                aria-label="Tutup pembaca materi"
                className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeMaterial.description && (
              <p className="mt-3 text-xs font-medium text-[#4B586B]">{activeMaterial.description}</p>
            )}

            <div className="mt-4 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-sm leading-relaxed whitespace-pre-line text-[#1A2433]">
              {activeMaterial.contentText || 'Tidak ada catatan teks tambahan pada materi ini.'}
            </div>

            {readerError && (
              <div className="mt-3 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-3 py-2 text-xs font-medium text-[#A61D2F]">
                {readerError}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {activeMaterial.currentFileId && (
                <button
                  type="button"
                  onClick={() => void handleOpenAttachment(activeMaterial)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh / Buka File Lampiran</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveMaterial(null)}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
