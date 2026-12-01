import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  MoreVertical,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  createFolderApi,
  createMaterialApi,
  createRpmApi,
  duplicateRpmApi,
  listClassesApi,
  listFoldersApi,
  listRpmsApi,
  softDeleteFolderApi,
  softDeleteRpmApi,
  updateFolderApi,
  updateRpmApi,
  type ClassItem,
  type FolderItem,
  type MaterialVisibility,
  type RpmContentDto,
  type RpmDocumentItem,
} from '../lib/api';
import {
  EXPLORER_DRAG_MIME,
  ExplorerBreadcrumbBar,
  ExplorerFolderSidebar,
  ExplorerMoveModal,
  getDescendantFolderIds,
  getFolderPathLabel,
  type ExplorerDragPayload,
} from './FileExplorerKit';
import { WordProcessorEditor } from './WordProcessorEditor';
import { FadeContent } from './MotionMicro';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';
import { useEscapeKey } from '../lib/useEscapeKey';

type WordDocCategory = 'rpm' | 'lkm' | 'handout' | 'letter' | 'exam_sheet' | 'general';

interface WordStarterPreset {
  id: string;
  label: string;
  category: WordDocCategory;
  defaultTitle: string;
  description: string;
  html: string;
}

const CATEGORY_OPTIONS: Array<{ id: 'all' | WordDocCategory; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'letter', label: 'Surat & Resmi' },
  { id: 'handout', label: 'Handout Bahan Ajar' },
  { id: 'exam_sheet', label: 'Soal & Rubrik' },
  { id: 'general', label: 'Notulen & Umum' },
  { id: 'rpm', label: 'RPM & LKM' },
];

const WORD_STARTER_PRESETS: WordStarterPreset[] = [
  {
    id: 'letter-parent',
    label: 'Surat Wali Murid',
    category: 'letter',
    defaultTitle: 'Surat Pemberitahuan Orang Tua / Wali Murid',
    description: 'Surat resmi sekolah lengkap dengan nomor surat dan kolom tanda tangan.',
    html: '<h2>Pemberitahuan kepada Orang Tua / Wali Murid</h2><p>Nomor: ____ /SMPN4-SRG/2026<br />Lampiran: 1 Berkas<br />Hal: Undangan Pertemuan &amp; Informasi Kegiatan Belajar</p><p>Yth. Bapak/Ibu Orang Tua/Wali Murid<br />SMP Negeri 4 Kota Serang<br />di Tempat</p><p>Dengan hormat, sehubungan dengan agenda pembelajaran Bahasa Inggris semester ini, kami mengundang Bapak/Ibu atau menginformasikan hal berikut:</p><ul><li>Hari / Tanggal: ____________________________________</li><li>Waktu: ____________________________________</li><li>Agenda: ____________________________________</li></ul><p>Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.</p>',
  },
  {
    id: 'handout-english',
    label: 'Handout Bahan Ajar',
    category: 'handout',
    defaultTitle: 'Handout Bahasa Inggris - Ringkasan Materi & Latihan',
    description: 'Lembar ringkasan topik pelajaran, kosakata penting, dan latihan siswa.',
    html: '<h1>Handout Bahasa Inggris (Fase D)</h1><p><strong>Penyusun:</strong> Uus Sri Rahayuningsih, S.Pd. | SMP Negeri 4 Kota Serang</p><h2>1. Ringkasan Materi</h2><p>Tuliskan penjelasan singkat, fungsi sosial, dan pola kalimat utama di sini.</p><h2>2. Kosakata Kunci (Vocabulary Bank)</h2><table style="width: 100%; border-collapse: collapse; margin: 10px 0;"><tbody><tr><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Kosakata</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Kelas Kata</th><th style="background-color: #0D3B66; color: #FFFFFF; padding: 6px 8px; border: 1px solid #C4B7A0;">Arti &amp; Contoh Kalimat</th></tr><tr><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Describe</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Verb</td><td style="padding: 6px 8px; border: 1px solid #C4B7A0;">Menggambarkan - She describes her favorite place clearly.</td></tr></tbody></table><h2>3. Latihan Singkat</h2><ol><li>Buatlah 3 kalimat sederhana menggunakan kosakata di atas.</li></ol>',
  },
  {
    id: 'exam-sheet',
    label: 'Soal & Rubrik Penilaian',
    category: 'exam_sheet',
    defaultTitle: 'Naskah Soal Latihan / Ulangan Bahasa Inggris',
    description: 'Lembar soal pilihan ganda, uraian, dan rubrik penilaian siap cetak.',
    html: '<h1>Naskah Latihan &amp; Penilaian Bahasa Inggris</h1><p>Nama: ______________________ | Kelas: ______ | Tanggal: ____________</p><h2>Bagian A: Pilihan Ganda</h2><ol><li>What is the main purpose of the text?<br />a. To describe something clearly &nbsp; b. To tell a past event &nbsp; c. To invite someone &nbsp; d. To explain a rule</li></ol><h2>Bagian B: Uraian</h2><ol><li>Write 4 sentences describing SMP Negeri 4 Kota Serang in good English.</li></ol>',
  },
  {
    id: 'meeting-minutes',
    label: 'Notulen Rapat & Catatan',
    category: 'general',
    defaultTitle: 'Notulen Rapat MGMP / Wali Kelas',
    description: 'Catatan agenda, daftar hadir, keputusan, dan tindak lanjut.',
    html: '<h1>Notulen Rapat &amp; Koordinasi</h1><p><strong>Hari / Tanggal:</strong> ____________________<br /><strong>Tempat:</strong> SMP Negeri 4 Kota Serang<br /><strong>Pimpinan Rapat:</strong> ____________________</p><h2>Agenda Pembahasan</h2><ol><li>Evaluasi kegiatan belajar mengajar Bahasa Inggris Fase D.</li><li>Penyelarasan jadwal proyek dan penilaian siswa.</li></ol><h2>Keputusan &amp; Tindak Lanjut</h2><p>Tuliskan poin kesepakatan dan penanggung jawabnya di sini.</p>',
  },
  {
    id: 'blank-doc',
    label: 'Dokumen Kosong Bebas',
    category: 'general',
    defaultTitle: 'Dokumen Baru Tanpa Judul',
    description: 'Halaman bersih untuk menulis catatan, surat, atau dokumen apa saja.',
    html: '<h2>Judul Dokumen</h2><p>Mulai mengetik dokumen Ibu di sini...</p>',
  },
  {
    id: 'rpm-lkm',
    label: 'RPM & LKM',
    category: 'rpm',
    defaultTitle: 'RPM & LKM Bahasa Inggris - Pertemuan Kelas',
    description: 'Format terstruktur Rencana Pembelajaran Mendalam beserta Lembar Kerja Murid.',
    html: '<h1>Rencana Pembelajaran Mendalam (RPM)</h1><p><strong>Guru:</strong> Uus Sri Rahayuningsih, S.Pd. | SMP Negeri 4 Kota Serang</p><h2>A. Tujuan Pembelajaran</h2><ol><li>Siswa mampu memahami dan menyusun teks bahasa Inggris sesuai konteks.</li></ol><h2>B. Kegiatan Pembelajaran</h2><p>Tuliskan skenario pembuka, inti, dan penutup di sini.</p><h2>C. Lembar Kerja Murid (LKM)</h2><p>Tuliskan petunjuk latihan murid dan refleksi.</p>',
  },
];

function createWordStarterContent(category: WordDocCategory, html: string): RpmContentDto {
  return {
    schoolName: 'SMP Negeri 4 Kota Serang',
    teacherName: 'Uus Sri Rahayuningsih, S.Pd.',
    academicYear: '2026/2027',
    phase: 'Fase D',
    semester: '1',
    className: '8A',
    durationMinutes: 80,
    meetingCount: 1,
    topic: '',
    studentCharacteristics: '',
    cpText: '',
    tpList: [],
    learningMaterials: '',
    graduateProfileDimensions: [],
    pedagogicalPractice: '',
    learningPartnership: '',
    learningEnvironment: '',
    digitalTechnology: '',
    learningExperience: {
      opening: { durationMinutes: 10, activities: [] },
      core: { durationMinutes: 60, activities: [] },
      closing: { durationMinutes: 10, activities: [] },
    },
    assessmentPlan: '',
    reflection: '',
    resources: [],
    linkedMaterialIds: [],
    embeddedImageUrls: [],
    customSections: [],
    includeLetterhead: true,
    editorMode: 'word_processor',
    richDocumentHtml: html,
    richDocumentMeta: {
      paperSize: 'A4',
      orientation: 'portrait',
      marginPreset: 'normal',
      headerText: 'SMP Negeri 4 Kota Serang',
      footerText: 'Uus Sri Rahayuningsih, S.Pd.',
      showPageNumbers: true,
      documentCategory: category,
    },
  };
}

function getDocCategory(doc: RpmDocumentItem): WordDocCategory {
  const cat = doc.content.richDocumentMeta?.documentCategory;
  if (cat === 'letter' || cat === 'handout' || cat === 'exam_sheet' || cat === 'general' || cat === 'lkm' || cat === 'rpm') {
    return cat;
  }
  return 'rpm';
}

function getCategoryLabel(category: WordDocCategory): string {
  switch (category) {
    case 'letter':
      return 'Surat & Resmi';
    case 'handout':
      return 'Handout Bahan Ajar';
    case 'exam_sheet':
      return 'Soal & Rubrik';
    case 'lkm':
      return 'LKM';
    case 'rpm':
      return 'RPM & LKM';
    default:
      return 'Notulen & Umum';
  }
}

function htmlToPlainText(rawHtml: string): string {
  return rawHtml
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
}

export function WordWorkspaceView() {
  const [docs, setDocs] = useState<RpmDocumentItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | WordDocCategory>('all');
  const [activeCategory, setActiveCategory] = useState<WordDocCategory>('general');
  const [title, setTitle] = useState('Dokumen Baru Bahasa Inggris');
  const [content, setContent] = useState<RpmContentDto>(() =>
    createWordStarterContent('general', WORD_STARTER_PRESETS[0]!.html)
  );
  const [offlineMode, setOfflineMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  useEscapeKey(showNewModal || showShareModal, () => {
    setShowNewModal(false);
    setShowShareModal(false);
  });
  const [shareTitle, setShareTitle] = useState('');
  const [shareVisibility, setShareVisibility] = useState<MaterialVisibility>('class');
  const [shareClassId, setShareClassId] = useState('');
  const [sharing, setSharing] = useState(false);

  // File Explorer states
  const [showExplorer, setShowExplorer] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [explorerSearch, setExplorerSearch] = useState('');
  const [explorerSort, setExplorerSort] = useState<'recent' | 'name'>('recent');
  const [dragPayload, setDragPayload] = useState<ExplorerDragPayload | null>(null);
  const [dropHoverFolderId, setDropHoverFolderId] = useState<string | null>(null);
  const [moveDocTarget, setMoveDocTarget] = useState<RpmDocumentItem | null>(null);
  const [docContextMenu, setDocContextMenu] = useState<{ doc: RpmDocumentItem; x: number; y: number } | null>(null);

  const applyDocToStudio = (doc: RpmDocumentItem) => {
    setSelectedId(doc.id);
    setTitle(doc.title);
    const cat = getDocCategory(doc);
    setActiveCategory(cat);
    setContent({
      ...doc.content,
      editorMode: 'word_processor',
      richDocumentMeta: {
        paperSize: doc.content.richDocumentMeta?.paperSize ?? 'A4',
        orientation: doc.content.richDocumentMeta?.orientation ?? 'portrait',
        marginPreset: doc.content.richDocumentMeta?.marginPreset ?? 'normal',
        headerText: doc.content.richDocumentMeta?.headerText ?? 'SMP Negeri 4 Kota Serang',
        footerText: doc.content.richDocumentMeta?.footerText ?? 'Uus Sri Rahayuningsih, S.Pd.',
        showPageNumbers: doc.content.richDocumentMeta?.showPageNumbers ?? true,
        documentCategory: cat,
      },
    });
  };

  const reloadDocs = async (selectDefault = false) => {
    try {
      const [rpmList, clsList, folderList] = await Promise.all([
        listRpmsApi(),
        listClassesApi(),
        listFoldersApi('rpms').catch(() => []),
      ]);
      setOfflineMode(false);
      setDocs(rpmList);
      setClasses(clsList);
      setFolders(folderList);
      if (clsList[0] && !shareClassId) setShareClassId(clsList[0].id);

      const handoffRaw = window.sessionStorage.getItem('uussrir_word_handoff');
      if (handoffRaw) {
        window.sessionStorage.removeItem('uussrir_word_handoff');
        try {
          const handoff = JSON.parse(handoffRaw) as {
            rpmId?: string | null;
            title?: string;
            html?: string;
            category?: WordDocCategory;
          };
          const matchedDoc = handoff.rpmId ? rpmList.find((d) => d.id === handoff.rpmId) : null;
          if (matchedDoc && handoff.category !== 'lkm') {
            applyDocToStudio({
              ...matchedDoc,
              content: {
                ...matchedDoc.content,
                editorMode: 'word_processor',
                richDocumentHtml: matchedDoc.content.richDocumentHtml?.trim()
                  ? matchedDoc.content.richDocumentHtml
                  : handoff.html ?? '',
              },
            });
          } else {
            const cat: WordDocCategory = handoff.category === 'lkm' ? 'lkm' : 'rpm';
            setSelectedId(cat === 'lkm' ? null : (handoff.rpmId ?? null));
            setTitle(handoff.title || 'Dokumen Baru Bahasa Inggris');
            setActiveCategory(cat);
            setContent(createWordStarterContent(cat, handoff.html ?? ''));
          }
          setNotice('Naskah dimuat ke Dokumen Word dan siap diedit bebas.');
          return;
        } catch {
          // Ignore malformed handoff payload
        }
      }

      if (selectDefault || !selectedId) {
        const preferred =
          rpmList.find((d) => d.content.editorMode === 'word_processor' && getDocCategory(d) !== 'rpm') ??
          rpmList.find((d) => d.content.editorMode === 'word_processor') ??
          rpmList[0];
        if (preferred) applyDocToStudio(preferred);
      }
    } catch (err) {
      setOfflineMode(true);
      const handoffRaw = window.sessionStorage.getItem('uussrir_word_handoff');
      if (handoffRaw) {
        window.sessionStorage.removeItem('uussrir_word_handoff');
        try {
          const handoff = JSON.parse(handoffRaw) as {
            rpmId?: string | null;
            title?: string;
            html?: string;
            category?: WordDocCategory;
          };
          const cat: WordDocCategory = handoff.category === 'lkm' ? 'lkm' : 'rpm';
          setSelectedId(cat === 'lkm' ? null : (handoff.rpmId ?? null));
          setTitle(handoff.title || 'Dokumen Baru Bahasa Inggris');
          setActiveCategory(cat);
          setContent(createWordStarterContent(cat, handoff.html ?? ''));
        } catch {
          // Ignore malformed handoff payload
        }
      }
      setNotice(
        err instanceof Error
          ? `Mode contoh lokal aktif (${err.message}). Dokumen tetap dapat ditulis, diedit, dan dicetak.`
          : 'Mode contoh lokal aktif. Dokumen tetap dapat ditulis dan dicetak.'
      );
    }
  };

  useEffect(() => {
    void reloadDocs(true);
  }, []);

  useEffect(() => {
    if (!docContextMenu) return;
    const onClose = () => setDocContextMenu(null);
    window.addEventListener('click', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [docContextMenu]);

  const filteredDocs = useMemo(() => {
    if (categoryFilter === 'all') return docs;
    return docs.filter((d) => getDocCategory(d) === categoryFilter);
  }, [docs, categoryFilter]);

  const explorerDocs = useMemo(() => {
    const q = explorerSearch.trim().toLowerCase();
    const list = filteredDocs.filter((d) => {
      if (q) {
        return d.title.toLowerCase().includes(q) || getCategoryLabel(getDocCategory(d)).toLowerCase().includes(q);
      }
      if (selectedFolderId !== null) {
        return (d.folderId ?? null) === selectedFolderId;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      explorerSort === 'name'
        ? a.title.localeCompare(b.title)
        : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [filteredDocs, explorerSearch, selectedFolderId, explorerSort]);

  const selectedDoc = useMemo(
    () => docs.find((d) => d.id === selectedId) ?? null,
    [docs, selectedId]
  );

  const countDocsForFolder = (folderId: string): number => {
    const scope = getDescendantFolderIds(folderId, folders);
    return docs.filter((d) => d.folderId && scope.has(d.folderId)).length;
  };

  const countDirectDocsInFolder = (folderId: string): number =>
    docs.filter((d) => (d.folderId ?? null) === folderId).length;

  const handleCreateFolder = async (name: string, parentId: string | null) => {
    setErrorMsg(null);
    if (offlineMode) {
      const localFolder: FolderItem = {
        id: `word-folder-local-${Date.now()}`,
        name,
        parentId,
        scope: 'rpms',
        createdAt: new Date().toISOString(),
      };
      setFolders((prev) => [...prev, localFolder]);
      setNotice(`Folder "${name}" ditambahkan di sesi contoh.`);
      return;
    }
    try {
      const created = await createFolderApi(name, parentId, 'rpms');
      setFolders((prev) => [...prev, created]);
      setNotice(`Folder "${created.name}" berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat folder.');
    }
  };

  const handleRenameFolder = async (folderId: string, nextName: string) => {
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: nextName } : f)));
      setNotice(`Nama folder diubah menjadi "${nextName}".`);
      return;
    }
    try {
      const updated = await updateFolderApi(folderId, { name: nextName });
      setFolders((prev) => prev.map((f) => (f.id === folderId ? updated : f)));
      setNotice(`Nama folder diubah menjadi "${updated.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengganti nama folder.');
    }
  };

  const handleMoveFolder = async (folderId: string, targetParentId: string | null) => {
    const blocked = getDescendantFolderIds(folderId, folders);
    if (targetParentId && blocked.has(targetParentId)) {
      setErrorMsg('Folder tidak bisa dipindahkan ke dalam dirinya sendiri.');
      return;
    }
    setErrorMsg(null);
    if (offlineMode) {
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, parentId: targetParentId } : f)));
      setNotice('Letak folder diperbarui.');
      return;
    }
    try {
      const updated = await updateFolderApi(folderId, { parentId: targetParentId });
      setFolders((prev) => prev.map((f) => (f.id === folderId ? updated : f)));
      setNotice(`Folder "${updated.name}" berhasil dipindahkan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan folder.');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    setErrorMsg(null);
    if (!offlineMode) {
      try {
        await softDeleteFolderApi(folder.id);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus folder.');
        return;
      }
    }
    const removedIds = getDescendantFolderIds(folder.id, folders);
    setFolders((prev) => prev.filter((f) => !removedIds.has(f.id)));
    setDocs((prev) => prev.map((d) => (d.folderId && removedIds.has(d.folderId) ? { ...d, folderId: null } : d)));
    if (selectedFolderId && removedIds.has(selectedFolderId)) setSelectedFolderId(null);
    setNotice(`Folder "${folder.name}" dipindahkan ke Tempat Sampah.`);
  };

  const handleMoveDocument = async (docId: string, targetFolderId: string | null) => {
    setErrorMsg(null);
    if (offlineMode) {
      setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, folderId: targetFolderId } : d)));
      setNotice(`Dokumen dipindahkan ke "${getFolderPathLabel(targetFolderId, folders, 'Semua Dokumen Word')}".`);
      return;
    }
    try {
      const res = await updateRpmApi(docId, {
        folderId: targetFolderId,
        changeSummary: 'Memindahkan dokumen ke folder',
      });
      setDocs((prev) => prev.map((d) => (d.id === docId ? res.rpm : d)));
      setNotice(`"${res.rpm.title}" dipindahkan ke "${getFolderPathLabel(targetFolderId, folders, 'Semua Dokumen Word')}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan dokumen ke folder.');
    }
  };

  const handleDuplicateDoc = async (doc: RpmDocumentItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      const copy: RpmDocumentItem = {
        ...doc,
        id: `word-copy-${Date.now()}`,
        title: `${doc.title} (Salinan)`,
        updatedAt: new Date().toISOString(),
      };
      setDocs((prev) => [copy, ...prev]);
      applyDocToStudio(copy);
      setNotice(`Salinan "${copy.title}" siap disunting.`);
      return;
    }
    try {
      const res = await duplicateRpmApi(doc.id, { title: `${doc.title} (Salinan)` });
      setDocs((prev) => [res.rpm, ...prev]);
      applyDocToStudio(res.rpm);
      setNotice(`Dokumen "${res.rpm.title}" berhasil digandakan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyalin dokumen.');
    }
  };

  const handleDeleteDocById = async (docId: string) => {
    setErrorMsg(null);
    if (!offlineMode) {
      try {
        await softDeleteRpmApi(docId);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus dokumen.');
        return;
      }
    }
    const remaining = docs.filter((d) => d.id !== docId);
    setDocs(remaining);
    if (selectedId === docId) {
      if (remaining[0]) {
        applyDocToStudio(remaining[0]);
      } else {
        setSelectedId(null);
        setTitle('Dokumen Baru Tanpa Judul');
        setContent(createWordStarterContent('general', WORD_STARTER_PRESETS[4]!.html));
      }
    }
    setNotice('Dokumen dipindahkan ke Tempat Sampah (tersimpan aman 30 hari).');
  };

  const handleCreateFromPreset = async (preset: WordStarterPreset) => {
    setShowNewModal(false);
    setErrorMsg(null);
    const nextContent = createWordStarterContent(preset.category, preset.html);
    if (offlineMode) {
      const localDoc: RpmDocumentItem = {
        id: `word-local-${Date.now()}`,
        folderId: selectedFolderId,
        title: preset.defaultTitle,
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        content: nextContent,
        currentVersionNumber: 1,
        updatedAt: new Date().toISOString(),
      };
      setDocs((prev) => [localDoc, ...prev]);
      applyDocToStudio(localDoc);
      setNotice(`Dokumen "${preset.label}" siap ditulis.`);
      return;
    }
    try {
      const res = await createRpmApi({
        folderId: selectedFolderId,
        title: preset.defaultTitle,
        subject: 'Bahasa Inggris',
        gradeLevel: '8',
        semester: '1',
        standardType: 'custom',
        content: nextContent,
        changeSummary: `Membuat dokumen baru (${preset.label}) di Dokumen Word`,
      });
      setDocs((prev) => [res.rpm, ...prev]);
      applyDocToStudio(res.rpm);
      setNotice(`Dokumen "${res.rpm.title}" berhasil dibuat dan siap diedit.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat dokumen baru.');
    }
  };

  const handleSaveWordDocument = async (
    html: string,
    meta: NonNullable<RpmContentDto['richDocumentMeta']>
  ) => {
    setErrorMsg(null);
    const nextContent: RpmContentDto = {
      ...content,
      editorMode: 'word_processor',
      richDocumentHtml: html,
      richDocumentMeta: {
        ...meta,
        documentCategory: activeCategory,
      },
    };
    setContent(nextContent);

    if (offlineMode) {
      setNotice(`Dokumen "${title}" diperbarui di sesi contoh.`);
      return;
    }

    try {
      if (selectedId) {
        const res = await updateRpmApi(selectedId, {
          title: title.trim() || 'Dokumen Tanpa Judul',
          standardType: activeCategory === 'rpm' ? undefined : 'custom',
          content: nextContent,
          changeSummary: 'Menyimpan perubahan di Dokumen Word',
        });
        setDocs((prev) => prev.map((d) => (d.id === res.rpm.id ? res.rpm : d)));
        setNotice(
          `Dokumen "${res.rpm.title}" tersimpan (Salinan ${res.version?.versionNumber ?? res.rpm.currentVersionNumber}).`
        );
      } else {
        const res = await createRpmApi({
          folderId: selectedFolderId,
          title: title.trim() || 'Dokumen Tanpa Judul',
          subject: 'Bahasa Inggris',
          gradeLevel: '8',
          semester: '1',
          standardType: activeCategory === 'rpm' ? 'standardized' : 'custom',
          content: nextContent,
          changeSummary: 'Menyimpan dokumen baru di Dokumen Word',
        });
        setDocs((prev) => [res.rpm, ...prev]);
        setSelectedId(res.rpm.id);
        setNotice(`Dokumen "${res.rpm.title}" berhasil disimpan.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan dokumen.');
    }
  };

  const handleDeleteCurrent = async () => {
    if (!selectedId) return;
    if (offlineMode) {
      setDocs((prev) => prev.filter((d) => d.id !== selectedId));
      setSelectedId(null);
      setNotice('Dokumen dihapus dari daftar contoh.');
      return;
    }
    try {
      await softDeleteRpmApi(selectedId);
      const remaining = docs.filter((d) => d.id !== selectedId);
      setDocs(remaining);
      if (remaining[0]) {
        applyDocToStudio(remaining[0]);
      } else {
        setSelectedId(null);
        setTitle('Dokumen Baru Tanpa Judul');
        setContent(createWordStarterContent('general', WORD_STARTER_PRESETS[4]!.html));
      }
      setNotice('Dokumen dipindahkan ke Tempat Sampah (tersimpan aman 30 hari).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus dokumen.');
    }
  };

  const handlePublishToMaterials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTitle.trim()) return;
    setSharing(true);
    setErrorMsg(null);
    const plainBody = htmlToPlainText(content.richDocumentHtml ?? '') || shareTitle.trim();
    try {
      if (!offlineMode) {
        await createMaterialApi({
          title: shareTitle.trim(),
          subject: 'Bahasa Inggris',
          description: `Dibagikan dari Dokumen Word: ${title}`,
          contentText: plainBody,
          visibility: shareVisibility,
          classIds: shareVisibility === 'class' && shareClassId ? [shareClassId] : [],
          folderId: null,
        });
      }
      setShowShareModal(false);
      setNotice(`"${shareTitle.trim()}" berhasil dikirim ke menu Bahan Ajar.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membagikan dokumen ke Bahan Ajar.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Header + Category Tabs */}
      <div className="space-y-2 border-b border-[#E2D9C8] pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-5 w-5 shrink-0 text-[#0D3B66]" />
            <div className="min-w-0">
              <FadeContent
                as="h1"
                text="Dokumen Word"
                className="block font-display truncate text-xl font-bold text-[#0D3B66]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>+ Dokumen Baru</span>
            </button>
            <button
              type="button"
              onClick={() => setShowExplorer((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                showExplorer
                  ? 'border-[#0D3B66] bg-[#EBF3FA] text-[#0D3B66]'
                  : 'border-[#C4B7A0] bg-white text-[#0D3B66] hover:bg-[#FAF8F5]'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Folder &amp; Daftar ({docs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShareTitle(title || 'Bahan Ajar Bahasa Inggris');
                setShowShareModal(true);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#5F8F72] bg-[#EAF4EE] px-3 py-1.5 text-xs font-semibold text-[#2B593F] hover:bg-[#DDEEE4]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Bagikan ke Bahan Ajar</span>
            </button>
            {selectedId && (
              <button
                type="button"
                onClick={() => void handleDeleteCurrent()}
                title="Pindahkan dokumen ke Tempat Sampah"
                aria-label="Pindahkan dokumen ke Tempat Sampah"
                className="cursor-pointer rounded-lg border border-[#D65A71]/40 p-1.5 text-[#A61D2F] hover:bg-[#FDECEE]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  categoryFilter === opt.id
                    ? 'bg-[#0D3B66] text-white'
                    : 'bg-white text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <select
              id="word-saved-doc-select"
              name="savedWordDoc"
              aria-label="Pilih dokumen Word tersimpan"
              value={selectedId ?? '__draft__'}
              onChange={(e) => {
                const found = docs.find((d) => d.id === e.target.value);
                if (found) applyDocToStudio(found);
              }}
              className="w-full min-w-[200px] max-w-[320px] truncate rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1 text-xs font-semibold text-[#0D3B66]"
            >
              <option value="__draft__">-- Pilih Dokumen ({filteredDocs.length}) --</option>
              {filteredDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            {selectedDoc && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-0.5 font-medium text-[#4B586B]">
                  <Folder className="h-3 w-3 shrink-0 text-[#C79A3A]" />
                  <span>{getFolderPathLabel(selectedDoc.folderId, folders, 'Semua Dokumen Word')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMoveDocTarget(selectedDoc)}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#0D3B66] hover:underline"
                >
                  <FolderInput className="h-3 w-3" />
                  <span>Pindah Folder</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void reloadDocs(false)} />}

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#5F8F72]/40 bg-[#EFF7F1] px-4 py-2 text-xs font-medium text-[#2F5B40]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-[#5F8F72]/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-4 py-2 text-xs font-medium text-[#A61D2F]">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Tutup pesan kesalahan"
            className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-[#D65A71]/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showExplorer && (
        <section
          aria-label="Daftar dan Folder Dokumen Word"
          className="grid gap-4 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 @3xl:grid-cols-[240px_minmax(0,1fr)]"
        >
          <div className="min-w-0">
            <ExplorerFolderSidebar
              folders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              rootLabel="Semua Dokumen Word"
              totalRootCount={docs.length}
              countForFolder={countDocsForFolder}
              onCreateFolder={handleCreateFolder}
              onRenameFolder={handleRenameFolder}
              onMoveFolder={handleMoveFolder}
              onMoveItem={handleMoveDocument}
              onDeleteFolder={handleDeleteFolder}
              dragPayload={dragPayload}
              setDragPayload={setDragPayload}
              dropHoverFolderId={dropHoverFolderId}
              setDropHoverFolderId={setDropHoverFolderId}
              createPlaceholder="Buat folder dokumen baru..."
            />
          </div>

          <div className="min-w-0 space-y-3">
            <ExplorerBreadcrumbBar
              folders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              rootLabel="Semua Dokumen Word"
              searchQuery={explorerSearch}
              onSearchChange={setExplorerSearch}
              sortBy={explorerSort}
              onSortChange={setExplorerSort}
              searchPlaceholder="Cari judul surat, handout, soal, atau RPM..."
              countDirectInFolder={countDirectDocsInFolder}
              unitLabel="dokumen"
              onMoveFolder={handleMoveFolder}
              onMoveItem={handleMoveDocument}
              dragPayload={dragPayload}
              setDragPayload={setDragPayload}
              dropHoverFolderId={dropHoverFolderId}
              setDropHoverFolderId={setDropHoverFolderId}
            />

            {explorerDocs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#C4B7A0] bg-white p-6 text-center text-xs text-[#4B586B]">
                Belum ada dokumen Word di lokasi atau kategori ini. Klik <strong>+ Dokumen Baru</strong> untuk mulai menulis, atau seret dokumen ke folder ini.
              </div>
            ) : (
              <div className="grid gap-2.5 @xl:grid-cols-2">
                {explorerDocs.map((doc) => {
                  const active = doc.id === selectedId;
                  const catLabel = getCategoryLabel(getDocCategory(doc));
                  const folderPath = getFolderPathLabel(doc.folderId, folders, 'Folder Utama');
                  return (
                    <div
                      key={doc.id}
                      draggable
                      onDragStart={(e) => {
                        const payload: ExplorerDragPayload = { kind: 'item', id: doc.id };
                        setDragPayload(payload);
                        e.dataTransfer.setData(EXPLORER_DRAG_MIME, JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setDocContextMenu({ doc, x: e.clientX, y: e.clientY });
                      }}
                      className={`flex min-w-0 flex-col justify-between gap-2 rounded-xl border p-3 text-xs transition-colors ${
                        active
                          ? 'border-[#0D3B66] bg-[#EBF3FA]/60'
                          : 'border-[#E2D9C8] bg-white hover:border-[#0D3B66]/45'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => applyDocToStudio(doc)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="truncate font-semibold text-[#0D3B66]">{doc.title}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-0.5 text-[10px] font-semibold text-[#4B586B]">
                              {catLabel}
                            </span>
                            <span className="truncate text-[10px] text-[#6E7A8A]">
                              Folder: {folderPath}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDocContextMenu({ doc, x: e.clientX, y: e.clientY });
                          }}
                          aria-label={`Menu aksi untuk ${doc.title}`}
                          className="shrink-0 cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#FAF8F5] hover:text-[#0D3B66]"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-[#F2EDE4] pt-2">
                        <button
                          type="button"
                          onClick={() => applyDocToStudio(doc)}
                          className="cursor-pointer rounded-lg bg-[#0D3B66] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#092B4C]"
                        >
                          Buka di Editor
                        </button>
                        <button
                          type="button"
                          onClick={() => setMoveDocTarget(doc)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2 py-1 text-[11px] font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                        >
                          <FolderInput className="h-3 w-3" />
                          <span>Pindah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateDoc(doc)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-2 py-1 text-[11px] font-semibold text-[#4B586B] hover:bg-[#FAF8F5]"
                        >
                          <Copy className="h-3 w-3" />
                          <span>Salin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDocById(doc.id)}
                          aria-label={`Hapus ${doc.title}`}
                          className="ml-auto cursor-pointer rounded-lg p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      <WordProcessorEditor
        rpmId={selectedId}
        rpmTitle={title}
        subject="Bahasa Inggris"
        gradeLevel="8"
        semester="1"
        content={content}
        offlineMode={offlineMode}
        onChangeTitle={setTitle}
        onChangeRichDoc={(html, meta) =>
          setContent((p) => ({
            ...p,
            editorMode: 'word_processor',
            richDocumentHtml: html,
            richDocumentMeta: { ...meta, documentCategory: activeCategory },
          }))
        }
        onToggleLetterhead={(val) => setContent((p) => ({ ...p, includeLetterhead: val }))}
        onSaveWordDocument={handleSaveWordDocument}
        onNotice={(msg) => setNotice(msg)}
        onError={(msg) => setErrorMsg(msg)}
      />

      {/* New Document Starter Template Modal */}
      {showNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pilih Jenis Dokumen Baru"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNewModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/55 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#C4B7A0] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Pilih Jenis Dokumen Baru</h2>
                <p className="text-xs text-[#4B586B]">
                  Gunakan pengolah kata lengkap untuk surat sekolah, handout materi, soal cetak, notulen, maupun RPM.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Tutup pilihan dokumen baru"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#FAF8F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {WORD_STARTER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void handleCreateFromPreset(preset)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5 text-left transition-colors hover:border-[#0D3B66] hover:bg-white"
                >
                  <div className="font-display text-sm font-bold text-[#0D3B66]">{preset.label}</div>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B586B]">{preset.description}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bagikan ke Bahan Ajar Modal */}
      {showShareModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bagikan ke Bahan Ajar"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowShareModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/55 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handlePublishToMaterials}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#C4B7A0] bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2D9C8] pb-3">
              <h2 className="font-display text-lg font-bold text-[#0D3B66]">Bagikan ke Bahan Ajar</h2>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                aria-label="Tutup jendela bagikan"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#FAF8F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="word-share-title">
                Judul di Bahan Ajar
              </label>
              <input
                id="word-share-title"
                required
                value={shareTitle}
                onChange={(e) => setShareTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="word-share-vis">
                Siapa yang Dapat Membuka
              </label>
              <select
                id="word-share-vis"
                value={shareVisibility}
                onChange={(e) => setShareVisibility(e.target.value as MaterialVisibility)}
                className="mt-1 w-full rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#0D3B66]"
              >
                <option value="class">Khusus Kelas Tertentu</option>
                <option value="private">Arsip Pribadi Ibu Uus</option>
                <option value="public">Halaman Umum Portofolio</option>
              </select>
            </div>
            {shareVisibility === 'class' && classes.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="word-share-cls">
                  Pilih Kelas Tujuan
                </label>
                <select
                  id="word-share-cls"
                  value={shareClassId}
                  onChange={(e) => setShareClassId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-xs"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      Kelas {cls.name} (Tingkat {cls.gradeLevel})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-[#E2D9C8] pt-3">
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={sharing}
                className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white disabled:opacity-55"
              >
                {sharing ? 'Mengirim...' : 'Terbitkan ke Bahan Ajar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {moveDocTarget && (
        <ExplorerMoveModal
          itemTitle={moveDocTarget.title}
          currentFolderId={moveDocTarget.folderId ?? null}
          folders={folders}
          rootLabel="Semua Dokumen Word"
          onClose={() => setMoveDocTarget(null)}
          onConfirm={(targetFolderId) => {
            const id = moveDocTarget.id;
            setMoveDocTarget(null);
            void handleMoveDocument(id, targetFolderId);
          }}
        />
      )}

      {docContextMenu && (
        <div
          style={{ left: docContextMenu.x, top: docContextMenu.y }}
          className="fixed z-50 w-48 rounded-xl border border-[#C4B7A0] bg-white p-1.5 text-xs shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              applyDocToStudio(docContextMenu.doc);
              setDocContextMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Buka di Editor</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMoveDocTarget(docContextMenu.doc);
              setDocContextMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <FolderInput className="h-3.5 w-3.5" />
            <span>Pindah ke Folder...</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = docContextMenu.doc;
              setDocContextMenu(null);
              void handleDuplicateDoc(target);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-[#4B586B] hover:bg-[#FAF8F5]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Buat Salinan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const id = docContextMenu.doc.id;
              setDocContextMenu(null);
              void handleDeleteDocById(id);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus ke Sampah</span>
          </button>
        </div>
      )}
    </div>
  );
}
