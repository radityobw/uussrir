import { useEffect, useRef, useState, type ReactNode } from 'react';
import { openPromptDialog, showToast } from '../lib/workspace-feedback';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  GripVertical,
  Link2,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  completeUploadApi,
  createFolderApi,
  createMaterialApi,
  createShareLinkApi,
  getSignedUrlApi,
  initUploadApi,
  listAcademicYearsApi,
  listClassesApi,
  listFoldersApi,
  listMaterialsApi,
  searchRagApi,
  softDeleteFolderApi,
  softDeleteMaterialApi,
  toLocalClickableUrl,
  updateFolderApi,
  updateMaterialApi,
  uploadFileToPresignedUrl,
  type AcademicYearItem,
  type ClassItem,
  type FolderItem,
  type MaterialItem,
  type MaterialVisibility,
  type RagCitationItem,
} from '../lib/api';
import { useEscapeKey } from '../lib/useEscapeKey';
import { OfflineReconnectBanner } from './OfflineReconnectBanner';

const VISIBILITY_META: Record<MaterialVisibility, { label: string; badgeClass: string }> = {
  private: { label: 'Hanya Ibu Uus', badgeClass: 'bg-[#F2EDE4] text-[#4B586B] border-[#E2D9C8]' },
  class: { label: 'Khusus Kelas', badgeClass: 'bg-[#EBF3FA] text-[#0D3B66] border-[#BBD4EA]' },
  link: { label: 'Lewat Tautan', badgeClass: 'bg-[#FEF6E2] text-[#7A5A12] border-[#E4C986]' },
  public: { label: 'Halaman Umum', badgeClass: 'bg-[#EAF4EE] text-[#2B593F] border-[#A7D3B8]' },
};

const SEED_PREVIEW_CLASSES: ClassItem[] = [
  { id: '8a', academicYearId: 'prev-ay1', name: '8A', gradeLevel: '8' },
  { id: '8b', academicYearId: 'prev-ay1', name: '8B', gradeLevel: '8' },
];

const SEED_PREVIEW_FOLDERS: FolderItem[] = [
  { id: 'prev-f1', name: 'Kelas 8 Semester 1', parentId: null, createdAt: '2026-11-20T08:00:00Z' },
  { id: 'prev-f1-sub', name: 'Teks Deskriptif Banten', parentId: 'prev-f1', createdAt: '2026-11-21T08:00:00Z' },
  { id: 'prev-f2', name: 'Kurikulum Merdeka Modul Ajar', parentId: null, createdAt: '2026-11-22T09:00:00Z' },
];

function getDescendantFolderIds(rootId: string, allFolders: FolderItem[]): Set<string> {
  const result = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const f of allFolders) {
      if (f.parentId === current && !result.has(f.id)) {
        result.add(f.id);
        queue.push(f.id);
      }
    }
  }
  return result;
}

function getFolderBreadcrumb(folderId: string | null, allFolders: FolderItem[]): FolderItem[] {
  if (!folderId) return [];
  const byId = new Map(allFolders.map((f) => [f.id, f]));
  const chain: FolderItem[] = [];
  const visited = new Set<string>();
  let curr: string | null = folderId;
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    const folder = byId.get(curr);
    if (!folder) break;
    chain.unshift(folder);
    curr = folder.parentId ?? null;
  }
  return chain;
}

function buildFlatIndentedFolders(
  allFolders: FolderItem[],
  parentId: string | null = null,
  depth = 0,
  pathPrefix = ''
): Array<{ folder: FolderItem; depth: number; pathLabel: string }> {
  const children = allFolders
    .filter((f) => (f.parentId ?? null) === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const out: Array<{ folder: FolderItem; depth: number; pathLabel: string }> = [];
  for (const child of children) {
    const pathLabel = pathPrefix ? `${pathPrefix} / ${child.name}` : child.name;
    out.push({ folder: child, depth, pathLabel });
    out.push(...buildFlatIndentedFolders(allFolders, child.id, depth + 1, pathLabel));
  }
  return out;
}

function getFolderPathLabel(folderId: string | null, allFolders: FolderItem[]): string {
  if (!folderId) return 'Folder Utama';
  const chain = getFolderBreadcrumb(folderId, allFolders);
  return chain.length > 0 ? chain.map((f) => f.name).join(' / ') : 'Folder Utama';
}

const SEED_PREVIEW_MATERIALS: MaterialItem[] = [
  {
    id: 'prev-m1',
    folderId: 'prev-f1',
    title: 'Descriptive Text: People, Places & School',
    subject: 'Bahasa Inggris',
    description: 'Penjelasan struktur identification dan description disertai contoh kalimat Simple Present Tense.',
    contentText:
      'Descriptive text describes a specific person, place, or thing using identification and description paragraphs with Simple Present Tense verbs and sensory adjectives.',
    visibility: 'class',
    currentFileId: null,
    classIds: ['8a'],
    ragStatus: 'indexed',
    updatedAt: '2026-11-28T07:30:00Z',
  },
  {
    id: 'prev-m2',
    folderId: 'prev-f2',
    title: 'Recount Text Vocabulary & Irregular Verbs',
    subject: 'Bahasa Inggris',
    description: 'Daftar kata kerja lampau (V2) dan latihan kronologi peristiwa untuk siswa kelas 8.',
    contentText:
      'Recount text retells past experiences in chronological order: orientation, events, and reorientation using regular and irregular past tense verbs.',
    visibility: 'public',
    currentFileId: null,
    classIds: [],
    ragStatus: 'indexed',
    updatedAt: '2026-11-27T11:00:00Z',
  },
];

export function MaterialsVault({
  onOpenWordStudio,
}: {
  onOpenWordStudio?: () => void;
} = {}) {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [visFilter, setVisFilter] = useState<'all' | MaterialVisibility>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [ragResults, setRagResults] = useState<RagCitationItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParentId, setNewFolderParentId] = useState<string>('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const newFolderInputRef = useRef<HTMLInputElement>(null);

  // File Explorer interactive states (context menu, drag & drop, inline rename, move modal)
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    kind: 'folder' | 'material';
    targetId: string;
  } | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [moveMaterialTarget, setMoveMaterialTarget] = useState<MaterialItem | null>(null);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>('');
  const [dragPayload, setDragPayload] = useState<{ kind: 'material' | 'folder'; id: string } | null>(null);
  const [dropHoverFolderId, setDropHoverFolderId] = useState<string | 'root' | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Bahasa Inggris');
  const [description, setDescription] = useState('');
  const [contentText, setContentText] = useState('');
  const [visibility, setVisibility] = useState<MaterialVisibility>('private');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [shareOutput, setShareOutput] = useState<{ title: string; shortUrl: string; hasCode: boolean } | null>(null);
  const [previewMaterial, setPreviewMaterial] = useState<MaterialItem | null>(null);
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);

  useEscapeKey(Boolean(previewMaterial || editingMaterial || moveMaterialTarget), () => {
    setPreviewMaterial(null);
    setEditingMaterial(null);
    setMoveMaterialTarget(null);
  });
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('Bahasa Inggris');
  const [editDescription, setEditDescription] = useState('');
  const [editContentText, setEditContentText] = useState('');
  const [editVisibility, setEditVisibility] = useState<MaterialVisibility>('private');
  const [editClassIds, setEditClassIds] = useState<string[]>([]);
  const [editFolderId, setEditFolderId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [fList, mList, clsList, yrList] = await Promise.all([
        listFoldersApi('materials'),
        listMaterialsApi(),
        listClassesApi().catch(() => []),
        listAcademicYearsApi().catch(() => []),
      ]);
      setFolders(fList);
      setMaterials(mList);
      setClasses(clsList);
      setAcademicYears(yrList);
      setOfflineMode(false);
    } catch {
      setFolders(SEED_PREVIEW_FOLDERS);
      setMaterials(SEED_PREVIEW_MATERIALS);
      setClasses(SEED_PREVIEW_CLASSES);
      setAcademicYears([{ id: 'prev-ay1', label: '2026/2027', semester: '1', isActive: true }]);
      setOfflineMode(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const selectedFolderScope = selectedFolderId ? getDescendantFolderIds(selectedFolderId, folders) : null;
  const visibleMaterials = materials.filter((m) => {
    if (selectedFolderScope && (!m.folderId || !selectedFolderScope.has(m.folderId))) return false;
    if (visFilter !== 'all' && m.visibility !== visFilter) return false;
    return true;
  });
  const folderBreadcrumb = getFolderBreadcrumb(selectedFolderId, folders);
  const flatIndentedFolders = buildFlatIndentedFolders(folders);

  const selectFolder = (folderId: string | null) => {
    setSelectedFolderId(folderId);
    setNewFolderParentId(folderId ?? '');
  };

  const openContextMenu = (
    e: React.MouseEvent,
    kind: 'folder' | 'material',
    targetId: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const maxX = typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 230) : e.clientX;
    const maxY = typeof window !== 'undefined' ? Math.max(16, window.innerHeight - 220) : e.clientY;
    setContextMenu({
      x: Math.min(e.clientX, maxX),
      y: Math.min(e.clientY, maxY),
      kind,
      targetId,
    });
  };

  const handleMoveMaterial = async (materialId: string, nextFolderId: string | null) => {
    setErrorMsg(null);
    const mat = materials.find((m) => m.id === materialId);
    if (!mat || (mat.folderId ?? null) === nextFolderId) return;
    const targetPath = getFolderPathLabel(nextFolderId, folders);

    if (offlineMode) {
      setMaterials((prev) => prev.map((m) => (m.id === materialId ? { ...m, folderId: nextFolderId } : m)));
      setNotice(`"${mat.title}" dipindahkan ke ${targetPath}.`);
      return;
    }

    try {
      const updated = await updateMaterialApi(materialId, { folderId: nextFolderId });
      setMaterials((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      if (nextFolderId) setExpandedFolders((prev) => ({ ...prev, [nextFolderId]: true }));
      setNotice(`"${mat.title}" dipindahkan ke ${targetPath}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan bahan ajar.');
    }
  };

  const handleMoveFolder = async (folderId: string, nextParentId: string | null) => {
    setErrorMsg(null);
    const src = folders.find((f) => f.id === folderId);
    if (!src || (src.parentId ?? null) === nextParentId) return;
    const descendants = getDescendantFolderIds(folderId, folders);
    if (nextParentId && descendants.has(nextParentId)) {
      setErrorMsg('Folder tidak dapat dipindahkan ke dalam dirinya sendiri atau sub-foldernya.');
      return;
    }
    const targetLabel = nextParentId ? getFolderPathLabel(nextParentId, folders) : 'Folder Utama';

    if (offlineMode) {
      setFolders((prev) =>
        prev
          .map((f) => (f.id === folderId ? { ...f, parentId: nextParentId } : f))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      if (nextParentId) setExpandedFolders((prev) => ({ ...prev, [nextParentId]: true }));
      setNotice(`Folder "${src.name}" dipindahkan ke ${targetLabel}.`);
      return;
    }

    try {
      const updated = await updateFolderApi(folderId, { parentId: nextParentId });
      setFolders((prev) =>
        prev
          .map((f) => (f.id === updated.id ? updated : f))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      if (nextParentId) setExpandedFolders((prev) => ({ ...prev, [nextParentId]: true }));
      setNotice(`Folder "${src.name}" dipindahkan ke ${targetLabel}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memindahkan folder.');
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    const clean = renameDraft.trim();
    setRenamingFolderId(null);
    if (!clean) return;
    const target = folders.find((f) => f.id === folderId);
    if (!target || target.name === clean) return;
    setErrorMsg(null);

    if (offlineMode) {
      setFolders((prev) =>
        prev
          .map((f) => (f.id === folderId ? { ...f, name: clean } : f))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setNotice(`Nama folder diubah menjadi "${clean}".`);
      return;
    }

    try {
      const updated = await updateFolderApi(folderId, { name: clean });
      setFolders((prev) =>
        prev
          .map((f) => (f.id === updated.id ? updated : f))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setNotice(`Nama folder diubah menjadi "${updated.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah nama folder.');
    }
  };

  const handleDropIntoTarget = (e: React.DragEvent, targetFolder: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverFolderId(null);
    let payload = dragPayload;
    if (!payload) {
      const raw = e.dataTransfer.getData('application/x-uussrir-drag');
      if (raw) {
        try {
          payload = JSON.parse(raw) as { kind: 'material' | 'folder'; id: string };
        } catch {
          payload = null;
        }
      }
    }
    setDragPayload(null);
    if (!payload) return;
    if (payload.kind === 'material') {
      void handleMoveMaterial(payload.id, targetFolder);
    } else {
      void handleMoveFolder(payload.id, targetFolder);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    setErrorMsg(null);
    const parentId = newFolderParentId || null;

    if (offlineMode) {
      if (folders.some((f) => (f.parentId ?? null) === parentId && f.name.toLowerCase() === clean.toLowerCase())) {
        setErrorMsg(`Folder aktif "${clean}" sudah ada di lokasi ini.`);
        return;
      }
      setFolders((prev) => [
        ...prev,
        { id: `prev-f-${Date.now()}`, name: clean, parentId, createdAt: new Date().toISOString() },
      ]);
      if (parentId) {
        setExpandedFolders((prev) => ({ ...prev, [parentId]: true }));
      }
      setNewFolderName('');
      setNotice(`Folder "${clean}" ditambahkan (Mode Preview Lokal).`);
      return;
    }

    try {
      const created = await createFolderApi(clean, parentId);
      setFolders((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      if (parentId) {
        setExpandedFolders((prev) => ({ ...prev, [parentId]: true }));
      }
      setNewFolderName('');
      setNotice(`Folder "${created.name}" berhasil dibuat.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat folder.');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    setErrorMsg(null);
      if (offlineMode) {
        setFolders((prev) => prev.filter((f) => f.id !== folder.id));
        if (selectedFolderId === folder.id) setSelectedFolderId(null);
        setNotice(`Folder "${folder.name}" dipindahkan ke Tempat Sampah.`);
        return;
      }
      try {
        await softDeleteFolderApi(folder.id);
        setFolders((prev) => prev.filter((f) => f.id !== folder.id));
        if (selectedFolderId === folder.id) setSelectedFolderId(null);
        setNotice(`Folder "${folder.name}" dipindahkan ke Tempat Sampah (tersimpan 30 hari).`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus folder.');
      }
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      let uploadedFileId: string | null = null;
      if (selectedFile) {
        if (selectedFile.name.toLowerCase().endsWith('.svg') || selectedFile.type === 'image/svg+xml') {
          throw new Error('Format gambar SVG tidak didukung demi keamanan. Gunakan PNG, JPG, atau PDF.');
        }
        if (!offlineMode) {
          const ext = selectedFile.name.split('.').pop()?.toLowerCase() ?? 'pdf';
          const cat =
            ext === 'docx' || ext === 'xlsx' || ext === 'csv' || ext === 'pptx' || ext === 'txt' || ext === 'zip'
              ? ext
              : selectedFile.type.startsWith('image/')
                ? 'image'
                : selectedFile.type.startsWith('audio/')
                  ? 'audio'
                  : selectedFile.type.startsWith('video/')
                    ? 'video'
                    : 'pdf';

          const init = await initUploadApi({
            filename: selectedFile.name,
            mimeType: selectedFile.type || 'application/pdf',
            sizeBytes: Math.max(1, selectedFile.size),
            category: cat,
          });
          await uploadFileToPresignedUrl(
            init.putUrl,
            selectedFile,
            selectedFile.type || 'application/pdf',
            init.fileId
          );

          const headerSlice = new Uint8Array(await selectedFile.slice(0, 4096).arrayBuffer());
          const sampleBase64 = btoa(String.fromCharCode(...headerSlice));
          await completeUploadApi({
            fileId: init.fileId,
            objectKey: init.objectKey,
            sampleBase64,
            extractedText: contentText,
          });
          uploadedFileId = init.fileId;
        }
      }

      const targetClassIds = visibility === 'class' ? selectedClassIds : [];
      const chosenFolderId = targetFolderId || null;

      if (offlineMode) {
        const localItem: MaterialItem = {
          id: `prev-m-${Date.now()}`,
          folderId: chosenFolderId,
          title: title.trim(),
          subject: subject.trim() || 'Bahasa Inggris',
          description: description.trim(),
          contentText: contentText.trim(),
          visibility,
          currentFileId: null,
          classIds: targetClassIds,
          ragStatus: contentText.trim() ? 'indexed' : 'idle',
          updatedAt: new Date().toISOString(),
        };
        setMaterials((prev) => [localItem, ...prev]);
        setNotice(`Bahan ajar "${localItem.title}" berhasil ditambahkan.`);
      } else {
        const created = await createMaterialApi({
          title: title.trim(),
          subject: subject.trim() || 'Bahasa Inggris',
          description: description.trim(),
          folderId: chosenFolderId,
          visibility,
          classIds: targetClassIds,
          contentText: contentText.trim(),
          fileId: uploadedFileId,
        });
        setMaterials((prev) => [created, ...prev]);
        setNotice(`Bahan ajar "${created.title}" berhasil disimpan dan siap dicari.`);
      }

      setShowCreateModal(false);
      setTitle('');
      setDescription('');
      setContentText('');
      setSelectedFile(null);
      setVisibility('private');
      setSelectedClassIds([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan bahan ajar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePrivacy = async (mat: MaterialItem) => {
    const nextVis: MaterialVisibility = mat.visibility === 'public' ? 'private' : 'public';
    setErrorMsg(null);
    if (offlineMode) {
      setMaterials((prev) => prev.map((m) => (m.id === mat.id ? { ...m, visibility: nextVis } : m)));
      setNotice(
        nextVis === 'private'
          ? `"${mat.title}" disembunyikan dari halaman umum (hanya untuk Ibu Uus).`
          : `"${mat.title}" kini tampil di halaman umum.`
      );
      return;
    }

    try {
      const updated = await updateMaterialApi(mat.id, { visibility: nextVis });
      setMaterials((prev) => prev.map((m) => (m.id === mat.id ? updated : m)));
      setNotice(
        nextVis === 'private'
          ? `"${updated.title}" langsung disembunyikan dari halaman umum.`
          : `"${updated.title}" berhasil ditampilkan di halaman umum.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah pengaturan akses materi.');
    }
  };

  const handleSoftDelete = async (mat: MaterialItem) => {
    setErrorMsg(null);
    if (offlineMode) {
      setMaterials((prev) => prev.filter((m) => m.id !== mat.id));
      setNotice(`"${mat.title}" dipindahkan ke Tempat Sampah (tersimpan 30 hari).`);
      return;
    }
    try {
      await softDeleteMaterialApi(mat.id);
      setMaterials((prev) => prev.filter((m) => m.id !== mat.id));
      setNotice(`"${mat.title}" dipindahkan ke Tempat Sampah (tersimpan 30 hari).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus bahan ajar.');
    }
  };

  const handleShareLink = async (mat: MaterialItem) => {
    if (offlineMode) {
      setShareOutput({
        title: mat.title,
        shortUrl: `https://uussrir.my.id/s/${mat.id.slice(-8)}`,
        hasCode: true,
      });
      showToast({ tone: 'info', message: `Tautan berbagi untuk "${mat.title}" disiapkan (Mode Contoh).` });
      return;
    }
    try {
      const code = await openPromptDialog({
        title: 'Buat Tautan Bagikan Bahan Ajar',
        message: `Opsional: masukkan kode sandi untuk "${mat.title}". Kosongkan jika tautan dapat dibuka langsung tanpa kode.`,
        inputLabel: 'Kode Sandi Tautan (Opsional)',
        inputHint: 'Kosongkan jika tanpa kode sandi',
        confirmLabel: 'Buat Tautan',
        cancelLabel: 'Batal',
        allowEmpty: true,
      });
      if (code === null) return;
      const res = await createShareLinkApi(mat.id, code.trim() || undefined);
      setShareOutput({
        title: mat.title,
        shortUrl: res.token ? toLocalClickableUrl(`/s/${res.token}`, res.shortUrl) : res.shortUrl,
        hasCode: res.requiresAccessCode,
      });
      showToast({ tone: 'success', message: `Tautan berbagi "${mat.title}" siap digunakan.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat tautan berbagi.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    }
  };

  const handlePreviewSignedFile = async (mat: MaterialItem) => {
    if (offlineMode || !mat.currentFileId) {
      setNotice(`Isi "${mat.title}": ${mat.contentText.slice(0, 140)}...`);
      return;
    }
    try {
      const res = await getSignedUrlApi(mat.id);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File belum siap dibuka.');
    }
  };

  const openEditMaterial = (mat: MaterialItem) => {
    setEditingMaterial(mat);
    setEditTitle(mat.title);
    setEditSubject(mat.subject || 'Bahasa Inggris');
    setEditDescription(mat.description || '');
    setEditContentText(mat.contentText || '');
    setEditVisibility(mat.visibility);
    setEditClassIds([...mat.classIds]);
    setEditFolderId(mat.folderId ?? '');
  };

  const handleSaveEditMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial || !editTitle.trim()) return;
    setErrorMsg(null);
    setSavingEdit(true);
    const chosenFolder = editFolderId || null;
    const chosenClassIds = editVisibility === 'class' ? editClassIds : [];

    if (offlineMode) {
      setMaterials((prev) =>
        prev.map((m) =>
          m.id === editingMaterial.id
            ? {
                ...m,
                title: editTitle.trim(),
                subject: editSubject.trim() || 'Bahasa Inggris',
                description: editDescription.trim(),
                contentText: editContentText.trim(),
                visibility: editVisibility,
                classIds: chosenClassIds,
                folderId: chosenFolder,
                updatedAt: new Date().toISOString(),
              }
            : m
        )
      );
      setEditingMaterial(null);
      setSavingEdit(false);
      setNotice(`Perubahan bahan ajar "${editTitle.trim()}" disimpan (Mode Contoh).`);
      return;
    }

    try {
      const updated = await updateMaterialApi(editingMaterial.id, {
        title: editTitle.trim(),
        subject: editSubject.trim() || 'Bahasa Inggris',
        description: editDescription.trim(),
        contentText: editContentText.trim(),
        visibility: editVisibility,
        classIds: chosenClassIds,
        folderId: chosenFolder,
      });
      setMaterials((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingMaterial(null);
      setNotice(`Perubahan bahan ajar "${updated.title}" berhasil disimpan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui bahan ajar.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRagResults(null);
      return;
    }
    setErrorMsg(null);

    if (offlineMode) {
      const lower = q.toLowerCase();
      const hits: RagCitationItem[] = materials
        .filter((m) => `${m.title} ${m.description} ${m.contentText}`.toLowerCase().includes(lower))
        .map((m, idx) => ({
          chunkId: `local-${m.id}`,
          materialId: m.id,
          title: m.title,
          subject: m.subject,
          visibility: m.visibility,
          folderId: m.folderId,
          chunkIndex: 0,
          pageNumber: 1,
          snippet: m.contentText || m.description,
          rrfScore: Number((0.032 - idx * 0.004).toFixed(4)),
          lexicalRank: idx + 1,
          vectorRank: idx + 1,
        }));
      setRagResults(hits);
      return;
    }

    try {
      const citations = await searchRagApi(q, 6);
      setRagResults(citations);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pencarian bahan ajar belum berhasil.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0D3B66]">Bahan Ajar &amp; Modul</h1>
          <p className="mt-1 text-sm text-[#4B586B]">
            Simpan file PDF, Word, gambar, atau catatan pelajaran dalam folder agar mudah dicari dan dibagikan ke siswa.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {offlineMode && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#C79A3A]/50 bg-[#FEF6E2] px-3 py-1 text-xs font-semibold text-[#7A5A12]">
              Mode Contoh
            </span>
          )}
          {onOpenWordStudio && (
            <button
              type="button"
              onClick={onOpenWordStudio}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3 py-2 text-xs font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Tulis di Dokumen Word</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTargetFolderId(selectedFolderId ?? '');
              setShowCreateModal(true);
            }}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Bahan Ajar</span>
          </button>
        </div>
      </div>

      {offlineMode && <OfflineReconnectBanner onRetry={() => void loadData()} />}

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

      {shareOutput && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-4 py-3 text-xs text-[#7A5A12]">
          <div className="min-w-0">
            <strong>Tautan Berbagi ({shareOutput.title}):</strong>{' '}
            <code className="font-mono-code break-all rounded bg-white px-2 py-0.5 text-[#0D3B66]">{shareOutput.shortUrl}</code>{' '}
            {shareOutput.hasCode ? '(Memakai Kode Akses)' : '(Terbuka lewat Tautan)'}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(shareOutput.shortUrl);
                setNotice('Tautan materi disalin.');
              }}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold underline"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Tautan</span>
            </button>
            <a
              href={shareOutput.shortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#0D3B66] underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Buka Tautan</span>
            </a>
            <button
              type="button"
              onClick={() => setShareOutput(null)}
              className="cursor-pointer font-semibold underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-5 @3xl:grid-cols-[280px_minmax(0,1fr)]">
        {/* Left Explorer Folder Tree (Drag & Drop + Right-Click Context Menu) */}
        <aside className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#6E7A8A]">Penjelajah Folder</div>
            <span className="text-[10px] text-[#6E7A8A]">Seret / Klik kanan</span>
          </div>

          <div className="mt-3 space-y-1">
            <button
              type="button"
              onClick={() => selectFolder(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                selectFolder(null);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDropHoverFolderId('root');
              }}
              onDragLeave={() => setDropHoverFolderId((cur) => (cur === 'root' ? null : cur))}
              onDrop={(e) => handleDropIntoTarget(e, null)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                dropHoverFolderId === 'root'
                  ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                  : selectedFolderId === null
                    ? 'border-transparent bg-[#0D3B66] text-white'
                    : 'border-transparent text-[#1A2433] hover:bg-[#F2EDE4]'
              }`}
            >
              <span className="flex items-center gap-2">
                <FolderOpen className="h-4 w-4 shrink-0" />
                <span>Semua Bahan Ajar</span>
              </span>
              <span className="font-mono-code text-[11px] opacity-80">{materials.length}</span>
            </button>

            {(() => {
              const renderFolderBranch = (parentId: string | null, depth: number): ReactNode => {
                const branchFolders = folders
                  .filter((f) => (f.parentId ?? null) === parentId)
                  .sort((a, b) => a.name.localeCompare(b.name));
                return branchFolders.map((folder) => {
                  const childFolders = folders.filter((f) => f.parentId === folder.id);
                  const hasChildren = childFolders.length > 0;
                  const isExpanded = expandedFolders[folder.id] ?? true;
                  const subtreeIds = getDescendantFolderIds(folder.id, folders);
                  const subtreeCount = materials.filter((m) => m.folderId && subtreeIds.has(m.folderId)).length;
                  const isSelected = selectedFolderId === folder.id;
                  const isDropHovered = dropHoverFolderId === folder.id;
                  const isRenaming = renamingFolderId === folder.id;

                  return (
                    <div key={folder.id}>
                      <div
                        draggable={!isRenaming}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          const payload = { kind: 'folder' as const, id: folder.id };
                          setDragPayload(payload);
                          e.dataTransfer.setData('application/x-uussrir-drag', JSON.stringify(payload));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDragPayload(null);
                          setDropHoverFolderId(null);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDropHoverFolderId(folder.id);
                        }}
                        onDragLeave={(e) => {
                          e.stopPropagation();
                          setDropHoverFolderId((cur) => (cur === folder.id ? null : cur));
                        }}
                        onDrop={(e) => handleDropIntoTarget(e, folder.id)}
                        onContextMenu={(e) => openContextMenu(e, 'folder', folder.id)}
                        className={`group flex items-center gap-0.5 rounded-xl border transition-colors ${
                          isDropHovered
                            ? 'border-[#C79A3A] bg-[#FEF6E2]'
                            : 'border-transparent'
                        }`}
                      >
                        {isRenaming ? (
                          <form
                            onSubmit={(ev) => {
                              ev.preventDefault();
                              void handleRenameFolder(folder.id);
                            }}
                            style={{ paddingLeft: `${depth * 14 + 8}px` }}
                            className="flex min-w-0 flex-1 items-center gap-1 py-1 pr-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onChange={(ev) => setRenameDraft(ev.target.value)}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Escape') setRenamingFolderId(null);
                              }}
                              onBlur={() => void handleRenameFolder(folder.id)}
                              className="min-w-0 flex-1 rounded-lg border border-[#0D3B66] bg-white px-2 py-1 text-xs font-medium text-[#0D3B66]"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => selectFolder(folder.id)}
                            style={{ paddingLeft: `${depth * 14 + 8}px` }}
                            className={`flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 rounded-xl py-2 pr-2 text-left text-xs font-medium ${
                              isSelected ? 'bg-[#0D3B66] text-white' : 'text-[#4B586B] hover:bg-[#F2EDE4]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {hasChildren ? (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  aria-label={isExpanded ? `Tutup ${folder.name}` : `Buka ${folder.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedFolders((prev) => ({ ...prev, [folder.id]: !isExpanded }));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setExpandedFolders((prev) => ({ ...prev, [folder.id]: !isExpanded }));
                                    }
                                  }}
                                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-black/10"
                                >
                                  {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                </span>
                              ) : (
                                <span className="inline-block w-4 shrink-0" />
                              )}
                              {isSelected ? <FolderOpen className="h-3.5 w-3.5 shrink-0" /> : <Folder className="h-3.5 w-3.5 shrink-0" />}
                              <span className="truncate">{folder.name}</span>
                            </span>
                            <span className="font-mono-code shrink-0 text-[10px] opacity-75">{subtreeCount}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => openContextMenu(e, 'folder', folder.id)}
                          aria-label={`Menu folder ${folder.name}`}
                          className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[#6E7A8A] opacity-75 hover:bg-[#F2EDE4] hover:text-[#0D3B66] group-hover:opacity-100"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {hasChildren && isExpanded && renderFolderBranch(folder.id, depth + 1)}
                    </div>
                  );
                });
              };
              return renderFolderBranch(null, 0);
            })()}
          </div>

          <form onSubmit={handleCreateFolder} className="mt-4 space-y-2 border-t border-[#E2D9C8] pt-3">
            <label htmlFor="new-folder-parent" className="block text-[11px] font-semibold text-[#4B586B]">
              Buat Folder atau Sub-folder
            </label>
            <select
              id="new-folder-parent"
              value={newFolderParentId}
              onChange={(e) => setNewFolderParentId(e.target.value)}
              className="w-full min-w-0 truncate rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#0D3B66]"
            >
              <option value="">Lokasi: Utama (Paling Atas)</option>
              {flatIndentedFolders.map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {'-- '.repeat(depth)}Di dalam: {folder.name}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                ref={newFolderInputRef}
                id="new-folder"
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={newFolderParentId ? 'Nama sub-folder...' : 'Nama folder baru...'}
                className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] px-2.5 py-1.5 text-xs focus:border-[#0D3B66] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Tambah Folder"
                className="cursor-pointer rounded-lg bg-[#F2EDE4] p-2 text-[#0D3B66] hover:bg-[#E2D9C8]"
              >
                <FolderPlus className="h-4 w-4" />
              </button>
            </div>
          </form>
        </aside>

        {/* Main Content: Search & Material Cards */}
        <section className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-4">
            <form onSubmit={handleRagSearch} className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-1 basis-[180px]">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6E7A8A]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari judul, topik, atau isi bahan ajar..."
                  className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-2 pr-3 pl-9 text-xs text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Cari</span>
              </button>
              {ragResults && (
                <button
                  type="button"
                  onClick={() => {
                    setRagResults(null);
                    setSearchQuery('');
                  }}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-3 py-2 text-xs font-medium text-[#4B586B]"
                >
                  Atur Ulang
                </button>
              )}
            </form>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {(['all', 'private', 'class', 'link', 'public'] as const).map((vis) => (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setVisFilter(vis)}
                  className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    visFilter === vis
                      ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                      : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B] hover:border-[#C4B7A0]'
                  }`}
                >
                  {vis === 'all' ? 'Semua' : VISIBILITY_META[vis].label}
                </button>
              ))}
            </div>
          </div>

          {ragResults && (
            <div className="rounded-2xl border border-[#0D3B66]/25 bg-[#EBF3FA] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-[#0D3B66]">
                  Hasil Pencarian ({ragResults.length} bagian cocok)
                </h2>
              </div>
              {ragResults.length === 0 ? (
                <p className="mt-2 text-xs text-[#4B586B]">Tidak ada bahan ajar aktif yang cocok dengan kata pencarian tersebut.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {ragResults.map((cit) => (
                    <div key={cit.chunkId} className="rounded-xl border border-[#E2D9C8] bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-[#0D3B66]">{cit.title}</span>
                        <span className="rounded bg-[#F2EDE4] px-2 py-0.5 text-[#4B586B]">
                          Halaman {cit.pageNumber}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#1A2433]">{cit.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {folderBreadcrumb.length > 0 && (
            <nav aria-label="Lokasi folder saat ini" className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E2D9C8] bg-white px-4 py-2.5 text-xs">
              <button
                type="button"
                onClick={() => selectFolder(null)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropHoverFolderId('root');
                }}
                onDragLeave={() => setDropHoverFolderId((cur) => (cur === 'root' ? null : cur))}
                onDrop={(e) => handleDropIntoTarget(e, null)}
                className={`cursor-pointer rounded px-1.5 py-0.5 font-semibold ${
                  dropHoverFolderId === 'root'
                    ? 'bg-[#FEF6E2] text-[#7A5A12]'
                    : 'text-[#4B586B] hover:text-[#0D3B66] hover:underline'
                }`}
              >
                Semua Bahan Ajar
              </button>
              {folderBreadcrumb.map((bc, idx) => (
                <span key={bc.id} className="inline-flex items-center gap-1.5">
                  <span className="text-[#6E7A8A]">/</span>
                  <button
                    type="button"
                    onClick={() => selectFolder(bc.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropHoverFolderId(bc.id);
                    }}
                    onDragLeave={() => setDropHoverFolderId((cur) => (cur === bc.id ? null : cur))}
                    onDrop={(e) => handleDropIntoTarget(e, bc.id)}
                    className={`cursor-pointer rounded px-1.5 py-0.5 ${
                      dropHoverFolderId === bc.id
                        ? 'bg-[#FEF6E2] font-bold text-[#7A5A12]'
                        : idx === folderBreadcrumb.length - 1
                          ? 'font-bold text-[#0D3B66]'
                          : 'font-semibold text-[#4B586B] hover:text-[#0D3B66] hover:underline'
                    }`}
                  >
                    {bc.name}
                  </button>
                </span>
              ))}
            </nav>
          )}

          {(() => {
            const directSubfolders = folders
              .filter((f) => (f.parentId ?? null) === selectedFolderId)
              .sort((a, b) => a.name.localeCompare(b.name));
            if (directSubfolders.length === 0) return null;
            return (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">
                  Sub-folder di Lokasi Ini ({directSubfolders.length})
                </div>
                <div className="grid gap-2 @xl:grid-cols-3">
                  {directSubfolders.map((sub) => {
                    const count = materials.filter((m) => m.folderId && getDescendantFolderIds(sub.id, folders).has(m.folderId)).length;
                    const hovered = dropHoverFolderId === sub.id;
                    return (
                      <div
                        key={sub.id}
                        draggable
                        onDragStart={(e) => {
                          const payload = { kind: 'folder' as const, id: sub.id };
                          setDragPayload(payload);
                          e.dataTransfer.setData('application/x-uussrir-drag', JSON.stringify(payload));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDropHoverFolderId(sub.id);
                        }}
                        onDragLeave={() => setDropHoverFolderId((cur) => (cur === sub.id ? null : cur))}
                        onDrop={(e) => handleDropIntoTarget(e, sub.id)}
                        onContextMenu={(e) => openContextMenu(e, 'folder', sub.id)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                          hovered
                            ? 'border-[#C79A3A] bg-[#FEF6E2]'
                            : 'border-[#E2D9C8] bg-white hover:border-[#0D3B66]/40 hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => selectFolder(sub.id)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-semibold text-[#0D3B66]"
                        >
                          <Folder className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                          <span className="truncate">{sub.name}</span>
                        </button>
                        <span className="font-mono-code shrink-0 text-[10px] text-[#6E7A8A]">{count} file</span>
                        <button
                          type="button"
                          onClick={(e) => openContextMenu(e, 'folder', sub.id)}
                          aria-label={`Opsi folder ${sub.name}`}
                          className="cursor-pointer rounded p-1 text-[#6E7A8A] hover:bg-[#F2EDE4]"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {loading ? (
            <div className="rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-8 text-center text-xs text-[#6E7A8A]">
              Memuat daftar bahan ajar...
            </div>
          ) : visibleMaterials.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#C4B7A0] bg-[#FFFFFF] p-8 text-center">
              <FileText className="mx-auto h-8 w-8 text-[#6E7A8A]" />
              <div className="mt-2 text-sm font-semibold text-[#0D3B66]">Belum ada bahan ajar di folder ini</div>
              <p className="mt-1 text-xs text-[#4B586B]">
                Unggah file PDF, Word, atau seret materi dari folder lain ke folder ini.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTargetFolderId(selectedFolderId ?? '');
                  setShowCreateModal(true);
                }}
                className="mt-4 cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white"
              >
                Tambah Bahan Ajar Pertama
              </button>
            </div>
          ) : (
            <div className="grid gap-3 @2xl:grid-cols-2">
              {visibleMaterials.map((mat) => {
                const visMeta = VISIBILITY_META[mat.visibility];
                const folderPath = getFolderPathLabel(mat.folderId, folders);
                return (
                  <article
                    key={mat.id}
                    draggable
                    onDragStart={(e) => {
                      const payload = { kind: 'material' as const, id: mat.id };
                      setDragPayload(payload);
                      e.dataTransfer.setData('application/x-uussrir-drag', JSON.stringify(payload));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDragPayload(null);
                      setDropHoverFolderId(null);
                    }}
                    onContextMenu={(e) => openContextMenu(e, 'material', mat.id)}
                    className="flex min-w-0 break-words flex-col justify-between rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-4 shadow-xs transition-colors hover:border-[#0D3B66]/35"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex cursor-grab items-center text-[#6E7A8A]" title="Seret ke folder di sebelah kiri">
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                          <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${visMeta.badgeClass}`}>
                            {mat.visibility === 'public' ? (
                              <Globe className="h-3 w-3" />
                            ) : mat.visibility === 'class' ? (
                              <Users className="h-3 w-3" />
                            ) : mat.visibility === 'link' ? (
                              <Link2 className="h-3 w-3" />
                            ) : (
                              <Lock className="h-3 w-3" />
                            )}
                            <span>{visMeta.label}</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="rounded bg-[#FAF8F5] px-2 py-0.5 text-[11px] text-[#6E7A8A]">
                            {mat.ragStatus === 'indexed' ? 'Siap dicari' : 'Tersimpan'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => openContextMenu(e, 'material', mat.id)}
                            aria-label={`Menu opsi ${mat.title}`}
                            className="cursor-pointer rounded-lg p-1 text-[#6E7A8A] hover:bg-[#F2EDE4] hover:text-[#0D3B66]"
                          >
                            <MoreVertical className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <h3 className="mt-2.5 font-display text-base font-bold text-[#0D3B66]">{mat.title}</h3>
                      <button
                        type="button"
                        onClick={() => selectFolder(mat.folderId ?? null)}
                        title="Klik untuk membuka folder lokasi file ini"
                        className="mt-1.5 inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-medium text-[#4B586B] hover:border-[#0D3B66]/40 hover:text-[#0D3B66]"
                      >
                        <Folder className="h-3 w-3 shrink-0 text-[#C79A3A]" />
                        <span className="truncate">Lokasi: {folderPath}</span>
                      </button>

                      <p className="mt-2 text-xs text-[#4B586B]">
                        {mat.description || mat.contentText.slice(0, 110) || 'Tanpa ringkasan tambahan.'}
                      </p>
                      {mat.visibility === 'class' && mat.classIds.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {mat.classIds.map((cid) => {
                            const clsObj = classes.find((c) => c.id === cid);
                            const yrObj = clsObj ? academicYears.find((y) => y.id === clsObj.academicYearId) : null;
                            const label = clsObj
                              ? yrObj
                                ? `Kelas ${clsObj.name} (${yrObj.label})`
                                : `Kelas ${clsObj.name}`
                              : cid;
                            return (
                              <span
                                key={cid}
                                className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[10px] font-semibold text-[#0D3B66]"
                              >
                                {label}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#E2D9C8] pt-3 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPreviewMaterial(mat)}
                        className="cursor-pointer rounded-lg bg-[#F2EDE4] px-2.5 py-1.5 font-semibold text-[#0D3B66] hover:bg-[#E2D9C8]"
                      >
                        Lihat Isi
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditMaterial(mat)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoveMaterialTarget(mat);
                          setMoveTargetFolderId(mat.folderId ?? '');
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] px-2.5 py-1.5 font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                      >
                        <FolderInput className="h-3 w-3" />
                        <span>Pindah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareLink(mat)}
                        className="cursor-pointer rounded-lg border border-[#E2D9C8] px-2.5 py-1.5 font-semibold text-[#7A5A12] hover:bg-[#FEF6E2]"
                      >
                        Bagikan
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSoftDelete(mat)}
                        className="ml-auto cursor-pointer rounded-lg p-1.5 text-[#A61D2F] hover:bg-[#FDECEE]"
                        aria-label={`Pindahkan ${mat.title} ke Tempat Sampah`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Add Material Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-[#0D3B66]">Tambah Bahan Ajar Baru</h2>
            <p className="mt-1 text-xs text-[#4B586B]">
              Pilih file PDF, Word, PowerPoint, gambar, atau audio. File diperiksa otomatis demi keamanan (format SVG tidak didukung).
            </p>

            <form onSubmit={handleCreateMaterial} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="mat-title">
                  Judul Bahan Ajar
                </label>
                <input
                  id="mat-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Procedure Text: Recipes & Manuals"
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs focus:border-[#0D3B66] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="mat-folder">
                    Simpan di Folder
                  </label>
                  <select
                    id="mat-folder"
                    value={targetFolderId}
                    onChange={(e) => setTargetFolderId(e.target.value)}
                    className="mt-1 w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Folder Utama (Tanpa Sub-folder)</option>
                    {flatIndentedFolders.map(({ folder, pathLabel }) => (
                      <option key={folder.id} value={folder.id}>
                        {pathLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="mat-subject">
                    Mata Pelajaran
                  </label>
                  <input
                    id="mat-subject"
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="mat-vis">
                    Siapa yang Boleh Melihat
                  </label>
                  <select
                    id="mat-vis"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as MaterialVisibility)}
                    className="mt-1 w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs"
                  >
                    <option value="private">Hanya Ibu Uus</option>
                    <option value="class">Siswa di Kelas Terdaftar</option>
                    <option value="link">Siapa Saja yang Punya Tautan</option>
                    <option value="public">Semua Pengunjung (Halaman Umum)</option>
                  </select>
                </div>
              </div>

              {visibility === 'class' && (
                <div className="rounded-xl border border-[#BBD4EA] bg-[#EBF3FA]/60 p-3">
                  <div className="text-xs font-semibold text-[#0D3B66]">Pilih Kelas yang Boleh Melihat</div>
                  {classes.length === 0 ? (
                    <p className="mt-1 text-[11px] text-[#4B586B]">
                      Belum ada kelas aktif. Tambahkan kelas terlebih dahulu di menu Siswa &amp; Kelas.
                    </p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {classes.map((cls) => {
                        const checked = selectedClassIds.includes(cls.id);
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() =>
                              setSelectedClassIds((prev) =>
                                prev.includes(cls.id) ? prev.filter((id) => id !== cls.id) : [...prev, cls.id]
                              )
                            }
                            className={`inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold ${
                              checked
                                ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                                : 'border-[#C4B7A0] bg-white text-[#0D3B66]'
                            }`}
                          >
                            Kelas {cls.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="mat-desc">
                  Ringkasan Singkat
                </label>
                <input
                  id="mat-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ringkasan topik dan tujuan belajar..."
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor="mat-content">
                  Catatan atau Isi Materi (Agar Mudah Dicari)
                </label>
                <textarea
                  id="mat-content"
                  rows={4}
                  value={contentText}
                  onChange={(e) => setContentText(e.target.value)}
                  placeholder="Tempel ringkasan teks atau catatan materi ajar di sini..."
                  className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2.5 text-xs text-[#4B586B]">
                  <Upload className="h-4 w-4 text-[#0D3B66]" />
                  <span>{selectedFile ? selectedFile.name : 'Pilih file lampiran (PDF, Word, gambar, audio)'}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp,.mp3,.mp4"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white disabled:opacity-55"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Bahan Ajar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewMaterial.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewMaterial(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2D9C8] pb-3">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      VISIBILITY_META[previewMaterial.visibility].badgeClass
                    }`}
                  >
                    {VISIBILITY_META[previewMaterial.visibility].label}
                  </span>
                  {previewMaterial.classIds.map((cid) => (
                    <span
                      key={cid}
                      className="inline-flex items-center whitespace-nowrap rounded-full bg-[#EBF3FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D3B66]"
                    >
                      Kelas {classes.find((c) => c.id === cid)?.name ?? cid}
                    </span>
                  ))}
                </div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">{previewMaterial.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                aria-label="Tutup pratinjau bahan ajar"
                className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewMaterial.description && (
              <p className="mt-3 text-xs font-medium text-[#4B586B]">{previewMaterial.description}</p>
            )}

            <div className="mt-4 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4 text-sm leading-relaxed whitespace-pre-line text-[#1A2433]">
              {previewMaterial.contentText || 'Tidak ada catatan teks tambahan pada bahan ajar ini.'}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {previewMaterial.currentFileId && (
                <button
                  type="button"
                  onClick={() => void handlePreviewSignedFile(previewMaterial)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#092B4C]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka File Lampiran</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 text-xs font-semibold text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {editingMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ubah ${editingMaterial.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingMaterial(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0D3B66]">Ubah Bahan Ajar</h2>
                <p className="text-xs text-[#4B586B]">Perbarui judul, folder, ringkasan, atau siapa yang bisa melihat materi.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMaterial(null)}
                aria-label="Tutup dialog ubah bahan ajar"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditMaterial} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Judul Bahan Ajar</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Mata Pelajaran</label>
                  <input
                    type="text"
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                    className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#0D3B66]">Folder Penyimpanan</label>
                  <select
                    value={editFolderId}
                    onChange={(e) => setEditFolderId(e.target.value)}
                    className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2 text-[#0D3B66]"
                  >
                    <option value="">Folder Utama (Tanpa Sub-folder)</option>
                    {flatIndentedFolders.map(({ folder, pathLabel }) => (
                      <option key={folder.id} value={folder.id}>
                        {pathLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Siapa yang Dapat Melihat</label>
                <select
                  value={editVisibility}
                  onChange={(e) => setEditVisibility(e.target.value as MaterialVisibility)}
                  className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-[#0D3B66]"
                >
                  <option value="private">Hanya Ibu Uus (Pribadi)</option>
                  <option value="class">Khusus Kelas Tertentu</option>
                  <option value="link">Siapa Saja yang Punya Tautan</option>
                  <option value="public">Tampilkan di Halaman Umum</option>
                </select>
              </div>
              {editVisibility === 'class' && classes.length > 0 && (
                <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3">
                  <div className="mb-1.5 font-semibold text-[#0D3B66]">Pilih Kelas Tujuan:</div>
                  <div className="flex flex-wrap gap-2">
                    {classes.map((cls) => {
                      const checked = editClassIds.includes(cls.id);
                      return (
                        <label key={cls.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2D9C8] bg-white px-2.5 py-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setEditClassIds((prev) =>
                                e.target.checked ? [...prev, cls.id] : prev.filter((id) => id !== cls.id)
                              );
                            }}
                          />
                          <span>Kelas {cls.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Ringkasan Singkat</label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#0D3B66]">Catatan / Isi Teks Materi</label>
                <textarea
                  rows={4}
                  value={editContentText}
                  onChange={(e) => setEditContentText(e.target.value)}
                  className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMaterial(null)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white disabled:opacity-55"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {moveMaterialTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pindahkan ${moveMaterialTarget.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoveMaterialTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E2D9C8] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#0D3B66]">Pindahkan ke Folder Lain</h2>
                <p className="text-xs text-[#4B586B]">{moveMaterialTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setMoveMaterialTarget(null)}
                aria-label="Tutup dialog pindah folder"
                className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label htmlFor="move-mat-dest" className="block font-semibold text-[#0D3B66]">
                Pilih Folder Tujuan
              </label>
              <select
                id="move-mat-dest"
                value={moveTargetFolderId}
                onChange={(e) => setMoveTargetFolderId(e.target.value)}
                className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2.5 text-xs text-[#0D3B66]"
              >
                <option value="">Folder Utama (Tanpa Sub-folder)</option>
                {flatIndentedFolders.map(({ folder, pathLabel }) => (
                  <option key={folder.id} value={folder.id}>
                    {pathLabel}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMoveMaterialTarget(null)}
                  className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 font-semibold text-[#4B586B]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const matId = moveMaterialTarget.id;
                    const dest = moveTargetFolderId || null;
                    setMoveMaterialTarget(null);
                    void handleMoveMaterial(matId, dest);
                  }}
                  className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white"
                >
                  Pindahkan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {contextMenu && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          className="fixed z-50 w-52 rounded-xl border border-[#C4B7A0] bg-white p-1.5 text-xs shadow-lg"
        >
          {contextMenu.kind === 'folder' ? (() => {
            const targetFolder = folders.find((f) => f.id === contextMenu.targetId);
            if (!targetFolder) return null;
            return (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    selectFolder(targetFolder.id);
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Buka Folder</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNewFolderParentId(targetFolder.id);
                    setExpandedFolders((prev) => ({ ...prev, [targetFolder.id]: true }));
                    setContextMenu(null);
                    setTimeout(() => newFolderInputRef.current?.focus(), 20);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>Buat Sub-folder di Sini</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRenamingFolderId(targetFolder.id);
                    setRenameDraft(targetFolder.name);
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Ubah Nama Folder</span>
                </button>
                {targetFolder.parentId && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setContextMenu(null);
                      void handleMoveFolder(targetFolder.id, null);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#4B586B] hover:bg-[#FAF8F5]"
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                    <span>Pindah ke Folder Utama</span>
                  </button>
                )}
                <div className="my-1 border-t border-[#E2D9C8]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    void handleDeleteFolder(targetFolder);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Folder</span>
                </button>
              </>
            );
          })() : (() => {
            const targetMat = materials.find((m) => m.id === contextMenu.targetId);
            if (!targetMat) return null;
            return (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setPreviewMaterial(targetMat);
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Lihat Isi Materi</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    openEditMaterial(targetMat);
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Ubah Bahan Ajar</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoveMaterialTarget(targetMat);
                    setMoveTargetFolderId(targetMat.folderId ?? '');
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                  <span>Pindahkan ke Folder...</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    void handleShareLink(targetMat);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#7A5A12] hover:bg-[#FEF6E2]"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Bagikan Tautan</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    void handleTogglePrivacy(targetMat);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#4B586B] hover:bg-[#FAF8F5]"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>{targetMat.visibility === 'public' ? 'Sembunyikan dari Umum' : 'Tampilkan ke Umum'}</span>
                </button>
                <div className="my-1 border-t border-[#E2D9C8]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    void handleSoftDelete(targetMat);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Pindah ke Tempat Sampah</span>
                </button>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
