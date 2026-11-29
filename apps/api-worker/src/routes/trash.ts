import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import { LocalHashEmbeddingAdapter, type AdapterRegistry } from '@uussrir/adapters/worker';
import {
  createProblem,
  PermanentPurgeSchema,
  RestoreTrashSchema,
  TrashEntityTypeSchema,
  type AppEnv,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { executeJob } from '../workers/job-executor.js';
import { problemJson, requireOwnerRole, requireSession } from './http.js';

export function registerTrashRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  const embeddings = deps.adapters.embeddings ?? new LocalHashEmbeddingAdapter(deps.env.EMBEDDING_DIMS);

  app.get('/api/v1/trash', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const entityTypeRaw = c.req.query('entityType');
    const parsedType = entityTypeRaw ? TrashEntityTypeSchema.safeParse(entityTypeRaw) : null;
    if (parsedType && !parsedType.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Filter Entitas Trash Tidak Valid',
          detail: 'Gunakan material, folder, student, class, form, rpm, curriculum, atau assessment.',
        })
      );
    }

    const records = await deps.store.listTrashRecords(
      auth.user.workspaceId,
      parsedType?.success ? parsedType.data : undefined
    );
    const nowMs = Date.now();
    return c.json({
      items: records.map((r) => ({
        ...r,
        remainingDays: Math.max(0, Math.ceil((r.purgeAt.getTime() - nowMs) / (24 * 60 * 60 * 1000))),
      })),
    });
  });

  app.post('/api/v1/trash/:recordId/restore', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => ({}));
    const parsed = RestoreTrashSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Parameter Pemulihan Tidak Valid',
          detail: 'conflictResolution harus berupa fail, rename, atau cancel.',
        })
      );
    }

    const recordId = c.req.param('recordId');
    const outcome = await deps.store.restoreTrashRecord({
      workspaceId: auth.user.workspaceId,
      recordId,
      actorId: auth.user.id,
      conflictResolution: parsed.data.conflictResolution,
    });

    if (outcome.status === 'not_found' || outcome.status === 'already_resolved') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'TRASH_RECORD_NOT_FOUND',
          title: 'Item Trash Tidak Tersedia',
          detail: 'Item tidak ditemukan atau sudah dipulihkan/dihapus permanen.',
        })
      );
    }

    if (outcome.status === 'cancelled') {
      return c.json({ restored: false, cancelled: true });
    }

    if (outcome.status === 'conflict') {
      return problemJson(
        c,
        createProblem({
          status: 409,
          code: 'RESTORE_NAME_CONFLICT',
          title: 'Nama Item Bentrok dengan Item Aktif',
          detail: `"${outcome.currentName}" sudah dipakai item aktif lain. Gunakan conflictResolution="rename" untuk memulihkan sebagai "${outcome.suggestedName}".`,
          errors: [{ field: 'conflictResolution', message: outcome.suggestedName }],
        })
      );
    }

    if (outcome.entityType === 'material') {
      await deps.adapters.queue.enqueue({
        jobId: randomUUID(),
        type: 'rag_index',
        payload: { workspaceId: auth.user.workspaceId, materialId: outcome.entityId },
      });
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'TRASH_RESTORED',
      resourceType: outcome.entityType,
      resourceId: outcome.entityId,
      metadata: { recordId, restoredName: outcome.restoredName },
    });

    return c.json({
      restored: true,
      entityType: outcome.entityType,
      entityId: outcome.entityId,
      restoredName: outcome.restoredName,
    });
  });

  app.delete('/api/v1/trash/:recordId/purge', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = PermanentPurgeSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'PURGE_CONFIRMATION_REQUIRED',
          title: 'Konfirmasi Hapus Permanen Diperlukan',
          detail: 'Ketik persis "HAPUS PERMANEN" pada confirmText untuk menghapus selamanya.',
        })
      );
    }

    const recordId = c.req.param('recordId');
    const outcome = await deps.store.purgeTrashRecord({
      workspaceId: auth.user.workspaceId,
      recordId,
      actorId: auth.user.id,
    });

    if (outcome.status !== 'purged') {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'TRASH_RECORD_NOT_FOUND',
          title: 'Item Trash Tidak Ditemukan',
          detail: 'Item tidak ditemukan atau sudah diproses.',
        })
      );
    }

    for (const key of outcome.deletedStorageKeys) {
      await deps.adapters.storage.deleteObject(key);
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'TRASH_PERMANENT_PURGED',
      resourceType: outcome.entityType,
      resourceId: outcome.entityId,
      metadata: { recordId, deletedStorageKeys: outcome.deletedStorageKeys },
    });

    return c.json({
      purged: true,
      entityType: outcome.entityType,
      entityId: outcome.entityId,
      deletedStorageKeys: outcome.deletedStorageKeys,
    });
  });

  app.post('/api/v1/trash/sweep', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const result = await executeJob(
      { jobId: randomUUID(), type: 'trash_purge_expired' },
      { store: deps.store, adapters: deps.adapters, embeddings }
    );
    return c.json(result.details);
  });

  app.get('/api/v1/audit-logs', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listAuditLogs(auth.user.workspaceId, 50);
    return c.json({ items });
  });
}
