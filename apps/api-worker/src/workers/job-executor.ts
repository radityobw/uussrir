import type { AdapterRegistry, EmbeddingAdapter } from '@uussrir/adapters/worker';
import { LocalHashEmbeddingAdapter } from '@uussrir/adapters/worker';
import { chunkMaterialText } from '@uussrir/validators';
import type { Phase1Store, WorkspaceStore } from '../store/types.js';

export interface JobExecutionResult {
  handled: boolean;
  type: string;
  details: Record<string, unknown>;
}

export async function executeJob(
  job: {
    jobId: string;
    type: string;
    payload?: Record<string, unknown>;
  },
  deps: {
    store: Phase1Store | WorkspaceStore;
    adapters: AdapterRegistry;
    embeddings?: EmbeddingAdapter;
  }
): Promise<JobExecutionResult> {
  const embeddings = deps.embeddings ?? deps.adapters.embeddings ?? new LocalHashEmbeddingAdapter(128);

  if (job.type === 'rag_index') {
    const workspaceId = String(job.payload?.workspaceId ?? '');
    const materialId = String(job.payload?.materialId ?? '');
    if (!workspaceId || !materialId) {
      return { handled: false, type: job.type, details: { skipped: 'missing_identifiers' } };
    }

    const material = await deps.store.getActiveMaterialById(workspaceId, materialId);
    if (!material) {
      return { handled: true, type: job.type, details: { skipped: 'deleted_or_missing', materialId } };
    }

    let fileText = '';
    if (material.currentFileId) {
      const file = await deps.store.findFileById(workspaceId, material.currentFileId);
      if (file?.extractedText) {
        fileText = file.extractedText;
      }
    }

    const corpus = [material.title, material.subject, material.description, material.contentText, fileText]
      .filter((s) => s && s.trim().length > 0)
      .join('\n\n');

    const drafts = chunkMaterialText(corpus);
    if (drafts.length === 0) {
      await deps.store.replaceMaterialChunks(workspaceId, materialId, []);
      await deps.store.updateMaterial(workspaceId, materialId, {
        ragStatus: 'idle',
        ragIndexedAt: null,
      });
      return { handled: true, type: job.type, details: { materialId, chunkCount: 0 } };
    }

    const vectors = await embeddings.embedBatch(drafts.map((d) => d.content));
    const saved = await deps.store.replaceMaterialChunks(
      workspaceId,
      materialId,
      drafts.map((d, i) => ({
        chunkIndex: d.chunkIndex,
        pageNumber: d.pageNumber,
        content: d.content,
        embeddingJson: vectors[i] ?? [],
      }))
    );

    await deps.store.updateMaterial(workspaceId, materialId, {
      ragStatus: 'indexed',
      ragIndexedAt: new Date(),
    });

    await deps.store.appendAuditLog({
      workspaceId,
      actorType: 'system',
      actorId: null,
      action: 'MATERIAL_RAG_INDEXED',
      resourceType: 'material',
      resourceId: materialId,
      metadata: { chunkCount: saved.length, jobId: job.jobId },
    });

    return {
      handled: true,
      type: job.type,
      details: { materialId, chunkCount: saved.length },
    };
  }

  if (job.type === 'trash_purge_expired') {
    const now = new Date();
    const expired = await deps.store.listExpiredTrashRecords(now);
    let purgedCount = 0;

    for (const rec of expired) {
      const outcome = await deps.store.purgeTrashRecord({
        workspaceId: rec.workspaceId,
        recordId: rec.id,
        actorId: 'system',
      });
      if (outcome.status === 'purged') {
        for (const storageKey of outcome.deletedStorageKeys) {
          await deps.adapters.storage.deleteObject(storageKey);
        }
        await deps.store.appendAuditLog({
          workspaceId: rec.workspaceId,
          actorType: 'system',
          actorId: null,
          action: 'TRASH_RETENTION_PURGED',
          resourceType: rec.entityType,
          resourceId: rec.entityId,
          metadata: { recordId: rec.id, deletedStorageKeys: outcome.deletedStorageKeys },
        });
        purgedCount++;
      }
    }

    return {
      handled: true,
      type: job.type,
      details: { purgedCount },
    };
  }

  if (job.type === 'grading_artifact_retention_sweep') {
    const fullStore = deps.store as Partial<WorkspaceStore>;
    if (
      typeof fullStore.listExpiredGradingArtifacts !== 'function' ||
      typeof fullStore.markGradingArtifactDeleted !== 'function'
    ) {
      return { handled: false, type: job.type, details: { skipped: 'store_missing_multimodal' } };
    }
    const nowRaw = typeof job.payload?.nowIso === 'string' ? new Date(job.payload.nowIso) : new Date();
    const expired = await fullStore.listExpiredGradingArtifacts(nowRaw);
    const purgedJobIds: string[] = [];

    for (const gj of expired) {
      if (gj.artifactFileId) {
        const file = await deps.store.findFileById(gj.workspaceId, gj.artifactFileId);
        if (file) {
          await deps.adapters.storage.deleteObject(file.storageKey);
        }
      }
      await fullStore.markGradingArtifactDeleted(gj.id, nowRaw);
      await deps.store.appendAuditLog({
        workspaceId: gj.workspaceId,
        actorType: 'system',
        actorId: null,
        action: 'GRADING_ARTIFACT_RETENTION_PURGED',
        resourceType: 'grading_job',
        resourceId: gj.id,
        metadata: { jobType: gj.jobType, purgedAt: nowRaw.toISOString() },
      });
      purgedJobIds.push(gj.id);
    }

    return {
      handled: true,
      type: job.type,
      details: { purgedArtifactCount: purgedJobIds.length, jobIds: purgedJobIds },
    };
  }

  return { handled: false, type: job.type, details: { skipped: 'unhandled_job_type' } };
}
