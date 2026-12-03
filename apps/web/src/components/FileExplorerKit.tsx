import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MoreVertical,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { FolderItem } from '../lib/api';
import { useEscapeKey } from '../lib/useEscapeKey';

export const EXPLORER_DRAG_MIME = 'application/x-uussrir-explorer-drag';

export interface ExplorerDragPayload {
  kind: 'folder' | 'item';
  id: string;
}

export function getFolderPathParts(folderId: string | null | undefined, folders: FolderItem[]): FolderItem[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: FolderItem[] = [];
  const seen = new Set<string>();
  let cur: string | null = folderId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const found = byId.get(cur);
    if (!found) break;
    parts.unshift(found);
    cur = found.parentId;
  }
  return parts;
}

export function getFolderPathLabel(
  folderId: string | null | undefined,
  folders: FolderItem[],
  rootLabel = 'Folder Utama'
): string {
  const parts = getFolderPathParts(folderId, folders);
  return parts.length > 0 ? parts.map((p) => p.name).join(' / ') : rootLabel;
}

export function getDescendantFolderIds(rootFolderId: string, folders: FolderItem[]): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

export function flattenFoldersIndented(
  folders: FolderItem[],
  parentId: string | null = null,
  prefix = ''
): Array<{ folder: FolderItem; pathLabel: string }> {
  const out: Array<{ folder: FolderItem; pathLabel: string }> = [];
  const children = folders
    .filter((f) => (f.parentId ?? null) === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const ch of children) {
    const label = prefix ? `${prefix} / ${ch.name}` : ch.name;
    out.push({ folder: ch, pathLabel: label });
    out.push(...flattenFoldersIndented(folders, ch.id, label));
  }
  return out;
}

export function parseExplorerDrag(
  e: DragEvent,
  fallbackDrag: ExplorerDragPayload | null
): ExplorerDragPayload | null {
  try {
    const raw = e.dataTransfer.getData(EXPLORER_DRAG_MIME);
    if (raw) {
      return JSON.parse(raw) as ExplorerDragPayload;
    }
  } catch {
    return fallbackDrag;
  }
  return fallbackDrag;
}

export function ExplorerFolderSidebar({
  folders,
  selectedFolderId,
  onSelectFolder,
  rootLabel,
  totalRootCount,
  countForFolder,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onMoveItem,
  onDeleteFolder,
  dragPayload,
  setDragPayload,
  dropHoverFolderId,
  setDropHoverFolderId,
  createPlaceholder = 'Buat folder utama baru...',
}: {
  folders: FolderItem[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  rootLabel: string;
  totalRootCount: number;
  countForFolder: (folderId: string) => number;
  onCreateFolder: (name: string, parentId: string | null) => Promise<void>;
  onRenameFolder: (folderId: string, nextName: string) => Promise<void>;
  onMoveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  onMoveItem: (itemId: string, targetFolderId: string | null) => Promise<void>;
  onDeleteFolder: (folder: FolderItem) => Promise<void>;
  dragPayload: ExplorerDragPayload | null;
  setDragPayload: (next: ExplorerDragPayload | null) => void;
  dropHoverFolderId: string | null;
  setDropHoverFolderId: (next: string | null | ((cur: string | null) => string | null)) => void;
  createPlaceholder?: string;
}) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingSubParentId, setCreatingSubParentId] = useState<string | null>(null);
  const [subFolderDraft, setSubFolderDraft] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [folderMenu, setFolderMenu] = useState<{ folderId: string; x: number; y: number } | null>(null);
  const folderMenuRef = useRef<HTMLDivElement | null>(null);

  useEscapeKey(Boolean(folderMenu), () => setFolderMenu(null));

  useEffect(() => {
    setExpandedIds((prev) => {
      if (prev.size > 0 || folders.length === 0) return prev;
      return new Set(folders.filter((f) => !f.parentId).map((f) => f.id));
    });
  }, [folders]);

  useEffect(() => {
    if (!folderMenu) return;
    const onMouseDown = (e: globalThis.MouseEvent) => {
      if (folderMenuRef.current && !folderMenuRef.current.contains(e.target as Node)) {
        setFolderMenu(null);
      }
    };
    const onScroll = () => setFolderMenu(null);
    window.addEventListener('mousedown', onMouseDown);
    const frame = window.requestAnimationFrame(() => {
      window.addEventListener('scroll', onScroll, true);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [folderMenu]);

  const handleSelect = (folderId: string | null) => {
    onSelectFolder(folderId);
    if (folderId) {
      const parts = getFolderPathParts(folderId, folders);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        for (const p of parts) next.add(p.id);
        return next;
      });
    }
  };

  const handleDrop = (e: DragEvent, targetFolderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverFolderId(null);
    const parsed = parseExplorerDrag(e, dragPayload);
    setDragPayload(null);
    if (!parsed) return;
    if (parsed.kind === 'folder') {
      void onMoveFolder(parsed.id, targetFolderId);
    } else {
      void onMoveItem(parsed.id, targetFolderId);
    }
  };

  const openFolderMenu = (e: MouseEvent, folderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setFolderMenu({
      folderId,
      x: Math.min(e.clientX, Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 900) - 230)),
      y: Math.min(e.clientY, Math.max(16, (typeof window !== 'undefined' ? window.innerHeight : 700) - 240)),
    });
  };

  const renderBranch = (parentId: string | null, depth: number): ReactNode => {
    const branchFolders = folders
      .filter((f) => (f.parentId ?? null) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));

    return branchFolders.map((folder) => {
      const children = folders.filter((f) => f.parentId === folder.id);
      const hasChildren = children.length > 0;
      const isExpanded = expandedIds.has(folder.id);
      const isSelected = selectedFolderId === folder.id;
      const isDropHover = dropHoverFolderId === folder.id;
      const count = countForFolder(folder.id);

      return (
        <div key={folder.id} className="space-y-1">
          {renamingFolderId === folder.id ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!renameDraft.trim()) return;
                const nextName = renameDraft.trim();
                setRenamingFolderId(null);
                void onRenameFolder(folder.id, nextName);
              }}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="flex items-center gap-1.5 py-1"
            >
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenamingFolderId(null);
                }}
                className="min-w-0 flex-1 rounded-lg border border-[#0D3B66] bg-white px-2 py-1 text-xs"
              />
              <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-2 py-1 text-[11px] font-semibold text-white">
                OK
              </button>
            </form>
          ) : (
            <div
              draggable
              onDragStart={(e) => {
                const payload: ExplorerDragPayload = { kind: 'folder', id: folder.id };
                setDragPayload(payload);
                e.dataTransfer.setData(EXPLORER_DRAG_MIME, JSON.stringify(payload));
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
              onDragLeave={() => setDropHoverFolderId((cur) => (cur === folder.id ? null : cur))}
              onDrop={(e) => handleDrop(e, folder.id)}
              onContextMenu={(e) => openFolderMenu(e, folder.id)}
              style={{ paddingLeft: `${depth * 14 + 6}px` }}
              className={`group flex items-center justify-between gap-1 rounded-xl border pr-1.5 py-1.5 text-xs transition-colors ${
                isDropHover
                  ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                  : isSelected
                    ? 'border-transparent bg-[#0D3B66] text-white'
                    : 'border-transparent text-[#1A2433] hover:bg-[#F2EDE4]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-1">
                {hasChildren ? (
                  <button
                    type="button"
                    aria-label={isExpanded ? `Tutup ${folder.name}` : `Buka ${folder.name}`}
                    onClick={() =>
                      setExpandedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(folder.id)) next.delete(folder.id);
                        else next.add(folder.id);
                        return next;
                      })
                    }
                    className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-black/10"
                  >
                    {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                ) : (
                  <span className="inline-block w-4 shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => handleSelect(folder.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left font-medium"
                >
                  <Folder className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'text-[#F6E8D2]' : 'text-[#C79A3A]'}`} />
                  <span className="truncate">{folder.name}</span>
                </button>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <span className="font-mono-code text-[11px] opacity-80">{count}</span>
                <button
                  type="button"
                  onClick={(e) => openFolderMenu(e, folder.id)}
                  aria-label={`Opsi folder ${folder.name}`}
                  className={`cursor-pointer rounded p-1 ${isSelected ? 'hover:bg-white/20' : 'text-[#6E7A8A] hover:bg-[#E2D9C8]/60'}`}
                >
                  <MoreVertical className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {creatingSubParentId === folder.id && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!subFolderDraft.trim()) return;
                const name = subFolderDraft.trim();
                setSubFolderDraft('');
                setCreatingSubParentId(null);
                setExpandedIds((prev) => new Set(prev).add(folder.id));
                void onCreateFolder(name, folder.id);
              }}
              style={{ paddingLeft: `${(depth + 1) * 14 + 8}px` }}
              className="flex items-center gap-1 pr-2 py-1"
            >
              <input
                type="text"
                autoFocus
                value={subFolderDraft}
                onChange={(e) => setSubFolderDraft(e.target.value)}
                placeholder="Nama sub-folder..."
                className="min-w-0 flex-1 rounded-lg border border-[#C4B7A0] bg-[#FAF8F5] px-2 py-1 text-xs"
              />
              <button type="submit" className="cursor-pointer rounded-lg bg-[#0D3B66] px-2 py-1 text-[11px] font-semibold text-white">
                Buat
              </button>
              <button
                type="button"
                onClick={() => setCreatingSubParentId(null)}
                className="cursor-pointer rounded-lg px-1.5 py-1 text-[11px] text-[#6E7A8A]"
              >
                Batal
              </button>
            </form>
          )}

          {hasChildren && isExpanded && <div className="space-y-1">{renderBranch(folder.id, depth + 1)}</div>}
        </div>
      );
    });
  };

  const targetMenuFolder = folderMenu ? folders.find((f) => f.id === folderMenu.folderId) : null;

  return (
    <aside className="min-w-0 rounded-2xl border border-[#E2D9C8] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wider text-[#6E7A8A]">Penjelajah Folder</div>
        <span className="text-[10px] text-[#6E7A8A]">Seret / Klik kanan</span>
      </div>

      <div className="mt-3 space-y-1">
        <button
          type="button"
          onClick={() => handleSelect(null)}
          onDragOver={(e) => {
            e.preventDefault();
            setDropHoverFolderId('root');
          }}
          onDragLeave={() => setDropHoverFolderId((cur) => (cur === 'root' ? null : cur))}
          onDrop={(e) => handleDrop(e, null)}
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
            <span>{rootLabel}</span>
          </span>
          <span className="font-mono-code text-[11px] opacity-80">{totalRootCount}</span>
        </button>

        <div className="space-y-1">{renderBranch(null, 0)}</div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!newFolderName.trim()) return;
          const clean = newFolderName.trim();
          setNewFolderName('');
          void onCreateFolder(clean, null);
        }}
        className="mt-4 border-t border-[#E2D9C8] pt-3"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={createPlaceholder}
            className="min-w-0 flex-1 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            title="Buat folder utama"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#F2EDE4] px-2.5 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#E2D9C8]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>
        {selectedFolderId && (
          <button
            type="button"
            onClick={() => {
              setCreatingSubParentId(selectedFolderId);
              setSubFolderDraft('');
              setExpandedIds((prev) => new Set(prev).add(selectedFolderId));
            }}
            className="mt-2 inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#0D3B66] hover:underline"
          >
            <FolderPlus className="h-3 w-3" />
            <span>+ Tambah sub-folder di folder aktif</span>
          </button>
        )}
      </form>

      {folderMenu && targetMenuFolder && typeof document !== 'undefined' && createPortal(
        <div
          ref={folderMenuRef}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ left: folderMenu.x, top: folderMenu.y }}
          className="fixed z-[90] w-52 rounded-xl border border-[#E2D9C8] bg-white p-1.5 text-xs shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              handleSelect(targetMenuFolder.id);
              setFolderMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Buka Folder Ini</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setCreatingSubParentId(targetMenuFolder.id);
              setSubFolderDraft('');
              setExpandedIds((prev) => new Set(prev).add(targetMenuFolder.id));
              setFolderMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Buat Sub-folder Baru</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setRenamingFolderId(targetMenuFolder.id);
              setRenameDraft(targetMenuFolder.name);
              setFolderMenu(null);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-medium text-[#0D3B66] hover:bg-[#FAF8F5]"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Ubah Nama Folder</span>
          </button>
          {targetMenuFolder.parentId && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setFolderMenu(null);
                void onMoveFolder(targetMenuFolder.id, null);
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
              setFolderMenu(null);
              void onDeleteFolder(targetMenuFolder);
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-[#A61D2F] hover:bg-[#FDECEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus Folder</span>
          </button>
        </div>,
        document.body
      )}
    </aside>
  );
}

export function ExplorerBreadcrumbBar({
  folders,
  selectedFolderId,
  onSelectFolder,
  rootLabel,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  sortBy,
  onSortChange,
  dragPayload,
  setDragPayload,
  dropHoverFolderId,
  setDropHoverFolderId,
  onMoveFolder,
  onMoveItem,
  countDirectInFolder,
  unitLabel = 'item',
}: {
  folders: FolderItem[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  rootLabel: string;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder: string;
  sortBy: 'recent' | 'name';
  onSortChange: (val: 'recent' | 'name') => void;
  dragPayload: ExplorerDragPayload | null;
  setDragPayload: (next: ExplorerDragPayload | null) => void;
  dropHoverFolderId: string | null;
  setDropHoverFolderId: (next: string | null | ((cur: string | null) => string | null)) => void;
  onMoveFolder: (folderId: string, targetParentId: string | null) => Promise<void>;
  onMoveItem: (itemId: string, targetFolderId: string | null) => Promise<void>;
  countDirectInFolder: (folderId: string) => number;
  unitLabel?: string;
}) {
  const breadcrumb = getFolderPathParts(selectedFolderId, folders);
  const directSubfolders = folders
    .filter((f) => (f.parentId ?? null) === selectedFolderId)
    .sort((a, b) => a.name.localeCompare(b.name));

  const handleDrop = (e: DragEvent, targetFolderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverFolderId(null);
    const parsed = parseExplorerDrag(e, dragPayload);
    setDragPayload(null);
    if (!parsed) return;
    if (parsed.kind === 'folder') {
      void onMoveFolder(parsed.id, targetFolderId);
    } else {
      void onMoveItem(parsed.id, targetFolderId);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E2D9C8] bg-white p-3">
        <div className="relative min-w-0 flex-1 basis-[200px]">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6E7A8A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] py-2 pr-3 pl-9 text-xs text-[#1A2433] focus:border-[#0D3B66] focus:outline-none"
          />
        </div>
        <select
          aria-label="Urutkan daftar"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as 'recent' | 'name')}
          className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-xs text-[#0D3B66] sm:w-44"
        >
          <option value="recent">Urut: Terbaru</option>
          <option value="name">Urut: Nama A sampai Z</option>
        </select>
      </div>

      {breadcrumb.length > 0 && (
        <nav
          aria-label="Lokasi folder saat ini"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2D9C8] bg-white px-3.5 py-2 text-xs"
        >
          <button
            type="button"
            onClick={() => onSelectFolder(null)}
            onDragOver={(e) => {
              e.preventDefault();
              setDropHoverFolderId('root');
            }}
            onDragLeave={() => setDropHoverFolderId((cur) => (cur === 'root' ? null : cur))}
            onDrop={(e) => handleDrop(e, null)}
            className="cursor-pointer rounded px-1.5 py-0.5 font-semibold text-[#0D3B66] hover:bg-[#FAF8F5] hover:underline"
          >
            {rootLabel}
          </button>
          {breadcrumb.map((bc, idx) => (
            <span key={bc.id} className="inline-flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-[#6E7A8A]" />
              <button
                type="button"
                onClick={() => onSelectFolder(bc.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropHoverFolderId(bc.id);
                }}
                onDragLeave={() => setDropHoverFolderId((cur) => (cur === bc.id ? null : cur))}
                onDrop={(e) => handleDrop(e, bc.id)}
                className={`cursor-pointer rounded px-1.5 py-0.5 ${
                  dropHoverFolderId === bc.id
                    ? 'bg-[#FEF6E2] font-bold text-[#7A5A12]'
                    : idx === breadcrumb.length - 1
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

      {directSubfolders.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E7A8A]">
            Sub-folder di Lokasi Ini ({directSubfolders.length})
          </div>
          <div className="grid gap-2 @xl:grid-cols-3">
            {directSubfolders.map((sub) => {
              const hovered = dropHoverFolderId === sub.id;
              return (
                <div
                  key={sub.id}
                  draggable
                  onDragStart={(e) => {
                    const payload: ExplorerDragPayload = { kind: 'folder', id: sub.id };
                    setDragPayload(payload);
                    e.dataTransfer.setData(EXPLORER_DRAG_MIME, JSON.stringify(payload));
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropHoverFolderId(sub.id);
                  }}
                  onDragLeave={() => setDropHoverFolderId((cur) => (cur === sub.id ? null : cur))}
                  onDrop={(e) => handleDrop(e, sub.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                    hovered
                      ? 'border-[#C79A3A] bg-[#FEF6E2]'
                      : 'border-[#E2D9C8] bg-white hover:border-[#0D3B66]/40 hover:bg-[#FAF8F5]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFolder(sub.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-semibold text-[#0D3B66]"
                  >
                    <Folder className="h-4 w-4 shrink-0 text-[#C79A3A]" />
                    <span className="truncate">{sub.name}</span>
                  </button>
                  <span className="font-mono-code shrink-0 text-[10px] text-[#6E7A8A]">
                    {countDirectInFolder(sub.id)} {unitLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function ExplorerMoveModal({
  itemTitle,
  currentFolderId,
  folders,
  rootLabel,
  onClose,
  onConfirm,
}: {
  itemTitle: string;
  currentFolderId: string | null;
  folders: FolderItem[];
  rootLabel: string;
  onClose: () => void;
  onConfirm: (targetFolderId: string | null) => void;
}) {
  const [destId, setDestId] = useState(currentFolderId ?? '');
  const flatOptions = flattenFoldersIndented(folders);

  useEscapeKey(true, onClose);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pindahkan ${itemTitle}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E2D9C8] bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#0D3B66]">Pindahkan ke Folder Lain</h2>
            <p className="truncate text-xs text-[#4B586B]">{itemTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog pindah folder"
            className="cursor-pointer rounded-lg p-1 text-[#4B586B] hover:bg-[#F2EDE4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 space-y-3 text-xs">
          <label htmlFor="explorer-move-dest" className="block font-semibold text-[#0D3B66]">
            Pilih Folder Tujuan
          </label>
          <select
            id="explorer-move-dest"
            value={destId}
            onChange={(e) => setDestId(e.target.value)}
            className="w-full min-w-0 truncate rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3 py-2.5 text-xs text-[#0D3B66]"
          >
            <option value="">{rootLabel} (Tanpa Sub-folder)</option>
            {flatOptions.map(({ folder, pathLabel }) => (
              <option key={folder.id} value={folder.id}>
                {pathLabel}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-[#E2D9C8] px-4 py-2 font-semibold text-[#4B586B]"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => onConfirm(destId || null)}
              className="cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white"
            >
              Pindahkan
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
