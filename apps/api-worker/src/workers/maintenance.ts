import { createHash, randomUUID } from 'node:crypto';
import type { AdapterRegistry } from '@uussrir/adapters/worker';
import { encryptSecret, type AppEnv } from '@uussrir/validators';
import type { StoredBackupRun, WorkspaceStore } from '../store/types.js';
import { executeJob } from './job-executor.js';

export const MAINTENANCE_STATUS_SETTING_KEY = 'maintenance_retention_status';

export interface MaintenanceRunSummary {
  ranAt: string;
  cron: string;
  triggerSource: 'cron' | 'manual' | 'ai_copilot';
  trashedPurgedCount: number;
  artifactsPurgedCount: number;
  status: 'completed';
}

export async function runScheduledMaintenanceSweep(params: {
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  cron?: string;
  triggerSource: 'cron' | 'manual' | 'ai_copilot';
  workspaceId?: string;
  actorId?: string | null;
  nowIso?: string;
}): Promise<MaintenanceRunSummary> {
  const trashResult = await executeJob(
    { jobId: randomUUID(), type: 'trash_purge_expired' },
    { store: params.store, adapters: params.adapters }
  );

  const artifactResult = await executeJob(
    {
      jobId: randomUUID(),
      type: 'grading_artifact_retention_sweep',
      payload: params.nowIso ? { nowIso: params.nowIso } : {},
    },
    { store: params.store, adapters: params.adapters }
  );

  const trashedPurgedCount = Number(trashResult.details.purgedCount ?? 0);
  const artifactsPurgedCount = Number(artifactResult.details.purgedArtifactCount ?? 0);

  const summary: MaintenanceRunSummary = {
    ranAt: new Date().toISOString(),
    cron: params.cron ?? '0 19 * * *',
    triggerSource: params.triggerSource,
    trashedPurgedCount,
    artifactsPurgedCount,
    status: 'completed',
  };

  const targetWorkspaces = params.workspaceId ? [params.workspaceId] : await params.store.listWorkspaceIds();
  const actorType =
    params.triggerSource === 'cron'
      ? 'system'
      : params.triggerSource === 'ai_copilot'
        ? 'ai_class_b'
        : 'owner';

  for (const wsId of targetWorkspaces) {
    await params.store.upsertSystemSetting(wsId, MAINTENANCE_STATUS_SETTING_KEY, summary);
    await params.store.appendAuditLog({
      workspaceId: wsId,
      actorType,
      actorId: params.actorId ?? null,
      action: 'MAINTENANCE_RETENTION_SWEEP_RUN',
      resourceType: 'maintenance',
      resourceId: null,
      metadata: { ...summary },
    });
  }

  return summary;
}

export async function createWorkspaceBackupSnapshot(params: {
  env: AppEnv;
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  workspaceId: string;
  actorId: string | null;
  triggerSource: 'manual' | 'ai_copilot';
}): Promise<{
  backup: StoredBackupRun;
  summary: {
    materials: number;
    rpms: number;
    students: number;
    assessments: number;
    grades: number;
    forms: number;
  };
}> {
  const [
    academicYears,
    classes,
    rawStudents,
    materials,
    rpms,
    forms,
    assessments,
    grades,
    gradingJobs,
  ] = await Promise.all([
    params.store.listAcademicYears(params.workspaceId),
    params.store.listActiveClasses(params.workspaceId),
    params.store.listActiveStudents(params.workspaceId),
    params.store.listAccessibleMaterials({
      workspaceId: params.workspaceId,
      role: 'owner',
      enrolledClassIds: [],
    }),
    params.store.listActiveRpms(params.workspaceId),
    params.store.listActiveForms(params.workspaceId),
    params.store.listActiveAssessments(params.workspaceId),
    params.store.listGrades(params.workspaceId),
    params.store.listGradingJobs(params.workspaceId),
  ]);

  const students = rawStudents.map((s) => ({
    ...s,
    activationTokenHash: null,
  }));

  const createdAt = new Date().toISOString();
  const snapshotPayload = {
    version: 1,
    workspaceId: params.workspaceId,
    createdAt,
    triggerSource: params.triggerSource,
    data: {
      academicYears,
      classes,
      students,
      materials,
      rpms,
      forms,
      assessments,
      grades,
      gradingJobs,
    },
  };

  const jsonStr = JSON.stringify(snapshotPayload);
  const encrypted = encryptSecret(jsonStr, params.env.ENCRYPTION_MASTER_KEY);
  const encryptedJson = JSON.stringify(encrypted);
  const sha256Checksum = createHash('sha256').update(encryptedJson).digest('hex');
  const bytes = new TextEncoder().encode(encryptedJson);

  const stamp = createdAt.replace(/[:.]/g, '-');
  const objectKey = `backups/snapshots/${params.workspaceId}/snapshot-${stamp}.enc.json`;

  if (params.adapters.storage.putObject) {
    const putResult = await params.adapters.storage.putObject({
      key: objectKey,
      bytes,
      contentType: 'application/json',
    });
    if (!putResult.ok) {
      throw new Error(putResult.detail || `Backup storage upload failed (${putResult.statusCode})`);
    }
  } else {
    const putUrl = await params.adapters.storage.createPresignedPutUrl({
      key: objectKey,
      contentType: 'application/json',
      maxBytes: Math.max(bytes.byteLength, 1024),
      expiresInSec: 300,
    });
    const putRes = await fetch(putUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: bytes,
    });
    if (!putRes.ok) {
      throw new Error(`Backup presigned PUT failed (${putRes.status})`);
    }
  }

  const backup = await params.store.recordBackupRun({
    targetBucket: params.env.S3_BUCKET || 'uussrir-files',
    objectKey,
    sha256Checksum,
    sizeBytes: bytes.byteLength,
    status: 'completed',
    completedAt: new Date(),
  });

  await params.store.appendAuditLog({
    workspaceId: params.workspaceId,
    actorType: params.triggerSource === 'ai_copilot' ? 'ai_class_b' : 'owner',
    actorId: params.actorId,
    action: 'WORKSPACE_BACKUP_CREATED',
    resourceType: 'backup_run',
    resourceId: backup.id,
    metadata: {
      triggerSource: params.triggerSource,
      objectKey,
      sha256Checksum,
      sizeBytes: bytes.byteLength,
    },
  });

  return {
    backup,
    summary: {
      materials: materials.length,
      rpms: rpms.length,
      students: students.length,
      assessments: assessments.length,
      grades: grades.length,
      forms: forms.length,
    },
  };
}
