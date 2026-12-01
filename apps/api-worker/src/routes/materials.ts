import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import { LocalHashEmbeddingAdapter, type AdapterRegistry } from '@uussrir/adapters/worker';
import {
  bm25LexicalScore,
  checkArchiveBombSafety,
  computePurgeAt,
  computeSha256Hex,
  cosineSimilarity,
  CreateFolderSchema,
  CreateMaterialSchema,
  createProblem,
  FolderScopeSchema,
  generateOpaqueToken,
  hashToken,
  MaterialVisibilitySchema,
  RagSearchSchema,
  reciprocalRankFusion,
  RenameFolderSchema,
  ShareLinkCreateSchema,
  tokenizeForSearch,
  UpdateMaterialSchema,
  UploadCompleteSchema,
  verifyMagicBytes,
  type AppEnv,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { extractClientIp, problemJson, requireOwnerRole, requireSession } from './http.js';

export function registerMaterialsRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  const embeddings = deps.adapters.embeddings ?? new LocalHashEmbeddingAdapter(deps.env.EMBEDDING_DIMS);

  // Step 3 of Direct-to-S3 Upload: Magic bytes, archive bomb guard, & SHA-256 checksum (ADR-003)
  app.post('/api/v1/uploads/complete', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const idempKey = c.req.header('idempotency-key');
    if (idempKey) {
      const cached = await deps.adapters.cache.get<Record<string, unknown>>(
        `idemp:upload-complete:${auth.user.id}:${idempKey}`
      );
      if (cached) return c.json(cached);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UploadCompleteSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Input Selesai Unggah Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa parameter objectKey.',
        })
      );
    }

    const { objectKey, fileId, declaredUncompressedBytes, sampleBase64, extractedText } = parsed.data;
    const file =
      (fileId ? await deps.store.findFileById(auth.user.workspaceId, fileId) : null) ??
      (await deps.store.findFileByObjectKey(objectKey));

    if (!file || file.workspaceId !== auth.user.workspaceId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_RECORD_NOT_FOUND',
          title: 'Metadata File Tidak Ditemukan',
          detail: 'Pastikan Anda telah memanggil /api/v1/uploads/init terlebih dahulu.',
        })
      );
    }

    const head = await deps.adapters.storage.headObject(file.storageKey);
    if (!head) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'OBJECT_NOT_FOUND_IN_STORAGE',
          title: 'Objek Belum Ada di Penyimpanan',
          detail: 'Berkas belum berhasil diterima penyimpanan awan. Pastikan koneksi stabil lalu coba unggah ulang.',
        })
      );
    }

    if (declaredUncompressedBytes !== undefined) {
      const bombCheck = checkArchiveBombSafety({
        compressedBytes: head.sizeBytes,
        uncompressedBytes: declaredUncompressedBytes,
      });
      if (!bombCheck.safe) {
        await deps.adapters.storage.deleteObject(file.storageKey);
        await deps.store.markFileRejected(file.id);
        await deps.store.appendAuditLog({
          workspaceId: auth.user.workspaceId,
          actorType: auth.user.role,
          actorId: auth.user.id,
          action: 'UPLOAD_REJECTED_ARCHIVE_BOMB',
          resourceType: 'file',
          resourceId: file.id,
          metadata: { objectKey: file.storageKey, ratio: bombCheck.ratio },
        });
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'ARCHIVE_BOMB_DETECTED',
            title: 'Arsip Berbahaya Ditolak',
            detail: bombCheck.reason ?? 'Rasio kompresi melampaui batas aman.',
          })
        );
      }
    }

    let headerBytes = await deps.adapters.storage.getObjectRange(file.storageKey, 0, 4095);
    if (!headerBytes && sampleBase64) {
      headerBytes = new Uint8Array(Buffer.from(sampleBase64, 'base64'));
    }

    if (!headerBytes || headerBytes.length === 0) {
      await deps.adapters.storage.deleteObject(file.storageKey);
      await deps.store.markFileRejected(file.id);
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_FILE_SIGNATURE',
          title: 'Signature File Tidak Dapat Diverifikasi',
          detail: 'Header biner file kosong atau gagal dibaca dari penyimpanan.',
        })
      );
    }

    const magic = verifyMagicBytes(file.mimeType, headerBytes);
    if (!magic.valid) {
      await deps.adapters.storage.deleteObject(file.storageKey);
      await deps.store.markFileRejected(file.id);
      await deps.store.appendAuditLog({
        workspaceId: auth.user.workspaceId,
        actorType: auth.user.role,
        actorId: auth.user.id,
        action: 'UPLOAD_REJECTED_MAGIC_BYTES',
        resourceType: 'file',
        resourceId: file.id,
        metadata: { declaredMime: file.mimeType, detected: magic.detected },
      });
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_FILE_SIGNATURE',
          title: 'Tipe File Tidak Cocok',
          detail: magic.reason ?? 'Header magic bytes file tidak sesuai tipe yang dideklarasikan.',
        })
      );
    }

    const sha256Hash = computeSha256Hex(headerBytes);
    const updated = await deps.store.markFileReady(file.id, {
      sha256Hash,
      sizeBytes: head.sizeBytes,
      exifStripped: file.mimeType.startsWith('image/'),
      extractedText: extractedText ?? null,
    });

    const responsePayload = { file: updated };
    if (idempKey) {
      await deps.adapters.cache.set(`idemp:upload-complete:${auth.user.id}:${idempKey}`, responsePayload, 300);
    }
    return c.json(responsePayload);
  });

  // Folders CRUD + Soft Delete (M02)
  app.get('/api/v1/folders', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rawScope = c.req.query('scope');
    const parsedScope = FolderScopeSchema.safeParse(rawScope || 'materials');
    if (!parsedScope.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Scope Folder Tidak Valid',
          detail: 'Scope folder harus berupa materials, forms, assessments, atau rpms.',
        })
      );
    }

    const items = await deps.store.listActiveFolders(auth.user.workspaceId, parsedScope.data);
    return c.json({ items });
  });

  app.post('/api/v1/folders', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateFolderSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Nama Folder Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa nama folder.',
        })
      );
    }

    const targetScope = parsed.data.scope ?? 'materials';
    const targetParentId = parsed.data.parentId ?? null;
    if (targetParentId) {
      const parentFolder = await deps.store.getActiveFolder(auth.user.workspaceId, targetParentId);
      if (!parentFolder) {
        return problemJson(
          c,
          createProblem({
            status: 404,
            code: 'FOLDER_NOT_FOUND',
            title: 'Folder Induk Tidak Ditemukan',
            detail: 'Folder induk yang dipilih tidak ditemukan atau berada di Tempat Sampah.',
          })
        );
      }
      if (parentFolder.scope !== targetScope) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_SCOPE_MISMATCH',
            title: 'Kategori Folder Tidak Cocok',
            detail: 'Folder induk harus berada dalam menu atau kategori yang sama.',
          })
        );
      }
    }

    const dup = await deps.store.findActiveFolderByName(
      auth.user.workspaceId,
      targetParentId,
      parsed.data.name,
      targetScope
    );
    if (dup) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'FOLDER_NAME_CONFLICT',
          title: 'Nama Folder Sudah Ada',
          detail: `Folder aktif "${parsed.data.name}" sudah ada di lokasi ini.`,
        })
      );
    }

    const folder = await deps.store.createFolder({
      workspaceId: auth.user.workspaceId,
      scope: targetScope,
      parentId: targetParentId,
      name: parsed.data.name,
    });
    return c.json({ folder }, 201);
  });

  app.patch('/api/v1/folders/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const folderId = c.req.param('id');
    const existing = await deps.store.getActiveFolder(auth.user.workspaceId, folderId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FOLDER_NOT_FOUND',
          title: 'Folder Tidak Ditemukan',
          detail: 'Folder aktif tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = RenameFolderSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Folder Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Input tidak valid.',
        })
      );
    }

    const nextName = parsed.data.name ?? existing.name;
    const nextParent = parsed.data.parentId !== undefined ? parsed.data.parentId : existing.parentId;
    if (nextParent) {
      if (nextParent === folderId) {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FOLDER_CYCLE_DETECTED',
            title: 'Lokasi Folder Tidak Valid',
            detail: 'Folder tidak dapat dipindahkan ke dalam dirinya sendiri.',
          })
        );
      }
      const allFolders = await deps.store.listActiveFolders(auth.user.workspaceId, existing.scope);
      const folderById = new Map(allFolders.map((f) => [f.id, f]));
      if (!folderById.has(nextParent)) {
        const otherScopeFolder = await deps.store.getActiveFolder(auth.user.workspaceId, nextParent);
        if (otherScopeFolder && otherScopeFolder.scope !== existing.scope) {
          return problemJson(
            c,
            createProblem({
              status: 422,
              code: 'FOLDER_SCOPE_MISMATCH',
              title: 'Kategori Folder Tidak Cocok',
              detail: 'Folder tidak dapat dipindahkan ke folder milik kategori lain.',
            })
          );
        }
        return problemJson(
          c,
          createProblem({
            status: 404,
            code: 'FOLDER_NOT_FOUND',
            title: 'Folder Tujuan Tidak Ditemukan',
            detail: 'Folder tujuan tidak tersedia.',
          })
        );
      }
      let cursor: string | null = nextParent;
      const visited = new Set<string>([folderId]);
      while (cursor) {
        if (visited.has(cursor)) {
          return problemJson(
            c,
            createProblem({
              status: 422,
              code: 'FOLDER_CYCLE_DETECTED',
              title: 'Struktur Folder Melingkar Ditolak',
              detail: 'Folder tidak dapat dipindahkan ke dalam sub-foldernya sendiri.',
            })
          );
        }
        visited.add(cursor);
        cursor = folderById.get(cursor)?.parentId ?? null;
      }
    }
    const conflict = await deps.store.findActiveFolderByName(
      auth.user.workspaceId,
      nextParent,
      nextName,
      existing.scope
    );
    if (conflict && conflict.id !== existing.id) {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'FOLDER_NAME_CONFLICT',
          title: 'Nama Folder Sudah Digunakan',
          detail: `Folder aktif "${nextName}" sudah ada di folder tujuan.`,
        })
      );
    }

    const folder = await deps.store.updateFolder(auth.user.workspaceId, folderId, parsed.data);
    return c.json({ folder });
  });

  app.delete('/api/v1/folders/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const folderId = c.req.param('id');
    const purgeAt = computePurgeAt(new Date(), 30);
    const deleted = await deps.store.softDeleteFolder({
      workspaceId: auth.user.workspaceId,
      folderId,
      deletedBy: auth.user.id,
      purgeAt,
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FOLDER_NOT_FOUND',
          title: 'Folder Tidak Ditemukan',
          detail: 'Folder tidak ada atau sudah dipindahkan ke Trash.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'FOLDER_SOFT_DELETED',
      resourceType: 'folder',
      resourceId: folderId,
      metadata: { recordId: deleted.record.id, purgeAt: purgeAt.toISOString() },
    });

    return c.json({ ok: true, trashRecord: deleted.record });
  });

  // Public read-only open materials feed for uussrir.my.id (no auth required)
  app.get('/api/v1/public/materials', async (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Cache-Control', 'public, max-age=60');

    const owner =
      (await deps.store.findUserByIdentifier('uussrir')) ??
      (await deps.store.findUserByIdentifier('uus@uussrir.my.id'));
    if (!owner) {
      return c.json({ items: [] });
    }

    const items = await deps.store.listAccessibleMaterials({
      workspaceId: owner.workspaceId,
      role: 'student',
      enrolledClassIds: [],
      visibility: 'public',
    });

    const publicItems = items
      .filter((m) => m.visibility === 'public' && m.deletedAt === null)
      .slice(0, 12);

    return c.json({
      items: publicItems.map((m) => ({
        id: m.id,
        title: m.title,
        subject: m.subject,
        description: m.description,
        contentText: m.contentText,
        updatedAt: m.updatedAt.toISOString(),
      })),
    });
  });

  // Materials CRUD, Edge Cache Purge, Signed Download, & Share Links (M02)
  app.get('/api/v1/materials', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const visibilityQuery = c.req.query('visibility');
    const parsedVis = visibilityQuery ? MaterialVisibilitySchema.safeParse(visibilityQuery) : null;
    if (parsedVis && !parsedVis.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Filter Visibilitas Tidak Valid',
          detail: 'Gunakan private, class, link, atau public.',
        })
      );
    }

    const items = await deps.store.listAccessibleMaterials({
      workspaceId: auth.user.workspaceId,
      role: auth.user.role,
      enrolledClassIds: auth.user.enrolledClassIds ?? [],
      folderId: c.req.query('folderId') || undefined,
      visibility: parsedVis?.success ? parsedVis.data : undefined,
      search: c.req.query('q') || undefined,
    });

    return c.json({ items });
  });

  app.post('/api/v1/materials', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateMaterialSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Input Materi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa data materi.',
        })
      );
    }

    const fileId = parsed.data.fileId ?? null;
    let fileText = '';
    if (fileId) {
      const f = await deps.store.findFileById(auth.user.workspaceId, fileId);
      if (!f || f.scanStatus !== 'ready') {
        return problemJson(
          c,
          createProblem({
            status: 422,
            code: 'FILE_NOT_READY',
            title: 'File Belum Terverifikasi',
            detail: 'Selesaikan /api/v1/uploads/complete sebelum menautkan file ke materi.',
          })
        );
      }
      fileText = f.extractedText ?? '';
    }

    const material = await deps.store.createMaterial({
      workspaceId: auth.user.workspaceId,
      folderId: parsed.data.folderId ?? null,
      title: parsed.data.title,
      subject: parsed.data.subject,
      description: parsed.data.description,
      contentText: parsed.data.contentText,
      visibility: parsed.data.visibility,
      classIds: parsed.data.classIds,
      currentFileId: fileId,
    });

    let ragJobId: string | null = null;
    if ((parsed.data.contentText + fileText).trim().length > 0) {
      ragJobId = randomUUID();
      await deps.adapters.queue.enqueue({
        jobId: ragJobId,
        type: 'rag_index',
        payload: {
          workspaceId: auth.user.workspaceId,
          materialId: material.id,
        },
      });
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'MATERIAL_CREATED',
      resourceType: 'material',
      resourceId: material.id,
      metadata: { visibility: material.visibility, ragJobId },
    });

    return c.json({ material, ragJobId }, 201);
  });

  app.get('/api/v1/materials/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const mat = await deps.store.getActiveMaterialById(auth.user.workspaceId, c.req.param('id'));
    if (!mat) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Materi tidak tersedia atau berada di Smart Trash.',
        })
      );
    }

    if (
      !deps.store.canAccessMaterial(mat, {
        role: auth.user.role,
        enrolledClassIds: auth.user.enrolledClassIds ?? [],
      })
    ) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Akses Materi Ditolak',
          detail: 'Anda tidak memiliki hak akses ke materi ini.',
        })
      );
    }

    return c.json({ material: mat });
  });

  app.patch('/api/v1/materials/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const materialId = c.req.param('id');
    const before = await deps.store.getActiveMaterialById(auth.user.workspaceId, materialId);
    if (!before) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Materi aktif tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateMaterialSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Pembaruan Materi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Input tidak valid.',
        })
      );
    }

    const updated = await deps.store.updateMaterial(auth.user.workspaceId, materialId, parsed.data);
    if (!updated) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Gagal memperbarui materi.',
        })
      );
    }

    // Purge public CDN edge cache immediately when public visibility is revoked (ADR-003 / ADR-013)
    if (before.visibility === 'public' && updated.visibility !== 'public') {
      try {
        await deps.adapters.edgeCache.purgeUrls([
          `${deps.env.PUBLIC_PORTFOLIO_URL}/materials/${materialId}`,
          `${deps.env.PUBLIC_PORTFOLIO_URL}/`,
          `${deps.env.APP_BASE_URL}/api/v1/public/materials`,
          `${deps.env.APP_BASE_URL}/api/v1/materials/${materialId}/signed-url`,
        ]);
      } catch (err) {
        void err;
      }
      await deps.store.appendAuditLog({
        workspaceId: auth.user.workspaceId,
        actorType: 'owner',
        actorId: auth.user.id,
        action: 'MATERIAL_VISIBILITY_REVOKED_EDGE_PURGED',
        resourceType: 'material',
        resourceId: materialId,
        metadata: { from: before.visibility, to: updated.visibility },
      });
    }

    if (parsed.data.contentText !== undefined || parsed.data.title !== undefined || parsed.data.description !== undefined) {
      await deps.adapters.queue.enqueue({
        jobId: randomUUID(),
        type: 'rag_index',
        payload: { workspaceId: auth.user.workspaceId, materialId },
      });
    }

    return c.json({ material: updated });
  });

  app.delete('/api/v1/materials/:id', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const materialId = c.req.param('id');
    const existing = await deps.store.getActiveMaterialById(auth.user.workspaceId, materialId);
    if (!existing) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Materi tidak tersedia atau sudah di Trash.',
        })
      );
    }

    const purgeAt = computePurgeAt(new Date(), 30);
    const deleted = await deps.store.softDeleteMaterial({
      workspaceId: auth.user.workspaceId,
      materialId,
      deletedBy: auth.user.id,
      purgeAt,
    });
    if (!deleted) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Gagal memindahkan materi ke Trash.',
        })
      );
    }

    if (existing.visibility === 'public') {
      try {
        await deps.adapters.edgeCache.purgeUrls([
          `${deps.env.PUBLIC_PORTFOLIO_URL}/materials/${materialId}`,
          `${deps.env.PUBLIC_PORTFOLIO_URL}/`,
          `${deps.env.APP_BASE_URL}/api/v1/public/materials`,
          `${deps.env.APP_BASE_URL}/api/v1/materials/${materialId}/signed-url`,
        ]);
      } catch (err) {
        void err;
      }
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'MATERIAL_SOFT_DELETED',
      resourceType: 'material',
      resourceId: materialId,
      metadata: { recordId: deleted.record.id, purgeAt: purgeAt.toISOString() },
    });

    return c.json({ ok: true, trashRecord: deleted.record });
  });

  app.get('/api/v1/materials/:id/signed-url', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const mat = await deps.store.getActiveMaterialById(auth.user.workspaceId, c.req.param('id'));
    if (!mat) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Materi tidak tersedia.',
        })
      );
    }

    if (
      !deps.store.canAccessMaterial(mat, {
        role: auth.user.role,
        enrolledClassIds: auth.user.enrolledClassIds ?? [],
      })
    ) {
      return problemJson(
        c,
        createProblem({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Akses Ditolak',
          detail: 'Anda tidak berhak mengunduh materi ini.',
        })
      );
    }

    if (!mat.currentFileId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_NOT_ATTACHED',
          title: 'Lampiran Tidak Tersedia',
          detail: 'Materi ini hanya berisi teks tanpa file biner.',
        })
      );
    }

    const file = await deps.store.findFileById(auth.user.workspaceId, mat.currentFileId);
    if (!file || file.scanStatus !== 'ready') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_NOT_READY',
          title: 'File Belum Siap',
          detail: 'File belum terverifikasi atau sudah dihapus.',
        })
      );
    }

    const disposition = c.req.query('download') === '1' ? 'attachment' : 'inline';
    const url = await deps.adapters.storage.createPresignedGetUrl({
      key: file.storageKey,
      filename: file.originalName,
      disposition,
      expiresInSec: 600,
    });

    return c.json({
      url,
      filename: file.originalName,
      mimeType: file.mimeType,
      expiresInSec: 600,
    });
  });

  app.post('/api/v1/materials/:id/share-links', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const materialId = c.req.param('id');
    const mat = await deps.store.getActiveMaterialById(auth.user.workspaceId, materialId);
    if (!mat) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Ditemukan',
          detail: 'Materi aktif tidak tersedia.',
        })
      );
    }

    const raw = await c.req.json().catch(() => ({}));
    const parsed = ShareLinkCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Konfigurasi Tautan Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa parameter tautan.',
        })
      );
    }

    const rawToken = generateOpaqueToken(16); // 128-bit random token
    const expiresAt = parsed.data.expiresInHours
      ? new Date(Date.now() + parsed.data.expiresInHours * 3600_000)
      : null;

    const link = await deps.store.createShareLink({
      workspaceId: auth.user.workspaceId,
      resourceType: 'material',
      resourceId: materialId,
      tokenHash: hashToken(rawToken),
      accessCodeHash: parsed.data.accessCode ? hashToken(parsed.data.accessCode) : null,
      maxAttempts: parsed.data.maxAttempts ?? null,
      expiresAt,
    });

    return c.json(
      {
        shareLinkId: link.id,
        token: rawToken,
        shortUrl: `${deps.env.PUBLIC_PORTFOLIO_URL}/s/${rawToken}`,
        appUrl: `${deps.env.APP_BASE_URL}/s/${rawToken}`,
        requiresAccessCode: Boolean(parsed.data.accessCode),
        expiresAt: link.expiresAt,
      },
      201
    );
  });

  app.get('/api/v1/public/share/:token', async (c) => {
    const token = c.req.param('token');
    const link = await deps.store.findShareLinkByTokenHash(hashToken(token));
    if (!link || link.revokedAt !== null || (link.expiresAt && link.expiresAt.getTime() < Date.now())) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'SHARE_LINK_INVALID',
          title: 'Tautan Tidak Berlaku',
          detail: 'Tautan materi sudah kedaluwarsa atau dicabut.',
        })
      );
    }

    if (link.accessCodeHash) {
      const clientIp = extractClientIp(c);
      const rl = await deps.adapters.cache.rateLimit(`rl:share-code:${link.id}:${clientIp}`, 5, 60);
      if (!rl.allowed) {
        return problemJson(
          c,
          createProblem({
            status: 429,
            code: 'TOO_MANY_ACCESS_ATTEMPTS',
            title: 'Terlalu Banyak Percobaan Kode Akses',
            detail: 'Tunggu 60 detik sebelum mencoba kembali.',
          })
        );
      }

      const providedCode = c.req.header('x-access-code') ?? c.req.query('code') ?? '';
      if (!providedCode || hashToken(providedCode.trim()) !== link.accessCodeHash) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'ACCESS_CODE_REQUIRED',
            title: 'Kode Akses Diperlukan',
            detail: 'Masukkan kode akses yang valid untuk membuka materi ini.',
          })
        );
      }
    }

    if (link.resourceType !== 'material') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'UNSUPPORTED_RESOURCE',
          title: 'Sumber Daya Tidak Didukung',
          detail: 'Endpoint ini khusus untuk pratinjau materi.',
        })
      );
    }

    const mat = await deps.store.getActiveMaterialById(link.workspaceId, link.resourceId);
    if (!mat) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'MATERIAL_NOT_FOUND',
          title: 'Materi Tidak Tersedia',
          detail: 'Materi sudah dihapus oleh pengajar.',
        })
      );
    }

    let signedFileUrl: string | null = null;
    if (mat.currentFileId) {
      const f = await deps.store.findFileById(link.workspaceId, mat.currentFileId);
      if (f && f.scanStatus === 'ready') {
        signedFileUrl = await deps.adapters.storage.createPresignedGetUrl({
          key: f.storageKey,
          filename: f.originalName,
          disposition: 'inline',
          expiresInSec: 600,
        });
      }
    }

    return c.json({
      material: {
        id: mat.id,
        title: mat.title,
        subject: mat.subject,
        description: mat.description,
        contentText: mat.contentText,
      },
      signedFileUrl,
    });
  });

  // Hybrid RAG Search with Pre-Retrieval RBAC Filtering & Reciprocal Rank Fusion (ADR-007)
  app.post('/api/v1/rag/search', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const raw = await c.req.json().catch(() => null);
    const parsed = RagSearchSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Kueri Pencarian Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Masukkan minimal 2 karakter.',
        })
      );
    }

    const { query, topK, subject, folderId } = parsed.data;
    const candidates = await deps.store.listAccessibleChunksForRag({
      workspaceId: auth.user.workspaceId,
      role: auth.user.role,
      enrolledClassIds: auth.user.enrolledClassIds ?? [],
      subject,
      folderId,
    });

    if (candidates.length === 0) {
      return c.json({ query, citations: [] });
    }

    const queryTokens = tokenizeForSearch(query);
    const queryEmbedding = await embeddings.embed(query);

    const scored = candidates.map((cand) => ({
      id: cand.chunk.id,
      cand,
      lexicalScore: bm25LexicalScore(queryTokens, cand.chunk.content),
      vectorScore: cosineSimilarity(queryEmbedding, cand.chunk.embeddingJson),
    }));

    const lexicalRanked = scored
      .filter((s) => s.lexicalScore > 0)
      .sort((a, b) => b.lexicalScore - a.lexicalScore)
      .slice(0, Math.max(topK * 3, 20));

    const vectorRanked = scored
      .slice()
      .sort((a, b) => b.vectorScore - a.vectorScore)
      .slice(0, Math.max(topK * 3, 20));

    const fused = reciprocalRankFusion(lexicalRanked, vectorRanked, 60)
      .filter((entry) => entry.item.lexicalScore > 0 || entry.item.vectorScore > 0.08)
      .slice(0, topK);

    return c.json({
      query,
      citations: fused.map((r) => ({
        chunkId: r.item.cand.chunk.id,
        materialId: r.item.cand.material.id,
        title: r.item.cand.material.title,
        subject: r.item.cand.material.subject,
        visibility: r.item.cand.material.visibility,
        folderId: r.item.cand.material.folderId,
        chunkIndex: r.item.cand.chunk.chunkIndex,
        pageNumber: r.item.cand.chunk.pageNumber,
        snippet: r.item.cand.chunk.content,
        rrfScore: Number(r.rrfScore.toFixed(6)),
        lexicalRank: r.lexicalRank,
        vectorRank: r.vectorRank,
      })),
    });
  });
}
