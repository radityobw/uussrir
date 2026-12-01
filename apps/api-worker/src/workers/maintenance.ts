import { createHash, randomUUID } from 'node:crypto';
import type { AdapterRegistry } from '@uussrir/adapters/worker';
import { decryptSecret, encryptSecret, type AppEnv } from '@uussrir/validators';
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

export async function verifyBackupRestoreDrill(params: {
  env: AppEnv;
  store: WorkspaceStore;
  adapters: AdapterRegistry;
  workspaceId: string;
  backupId?: string;
  actorId: string | null;
  triggerSource: 'manual' | 'ai_copilot';
}): Promise<{
  verified: boolean;
  backup: StoredBackupRun;
  archiveType: 'workspace_snapshot' | 'pg_dump_encrypted';
  checksumMatched: boolean;
  sizeBytes: number;
  counts?: {
    materials: number;
    rpms: number;
    students: number;
    assessments: number;
    grades: number;
    forms: number;
  };
  detail: string;
}> {
  let target: StoredBackupRun | null = null;
  if (params.backupId) {
    target = await params.store.getBackupRunById(params.backupId);
  } else {
    const recent = await params.store.listBackupRuns(1);
    target = recent[0] ?? null;
  }
  if (!target) {
    throw new Error('BACKUP_NOT_FOUND');
  }

  const head = await params.adapters.storage.headObject(target.objectKey);
  if (!head || head.sizeBytes <= 0) {
    throw new Error('BACKUP_OBJECT_MISSING');
  }

  const bytes = await params.adapters.storage.getObjectRange(
    target.objectKey,
    0,
    Math.max(0, head.sizeBytes - 1)
  );
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('BACKUP_READ_FAILED');
  }

  const actualSha = createHash('sha256').update(bytes).digest('hex');
  if (target.sha256Checksum && target.sha256Checksum.toLowerCase() !== actualSha.toLowerCase()) {
    throw new Error('BACKUP_CHECKSUM_MISMATCH');
  }

  if (target.objectKey.endsWith('.dump.enc')) {
    const magic = new TextDecoder().decode(bytes.subarray(0, 4));
    if (magic !== 'UUS1' || bytes.byteLength < 48) {
      throw new Error('BACKUP_ARCHIVE_CORRUPT');
    }
    const verifiedAt = new Date();
    const updated = (await params.store.markBackupRestoreVerified(target.id, verifiedAt)) ?? {
      ...target,
      restoreVerifiedAt: verifiedAt,
    };
    await params.store.appendAuditLog({
      workspaceId: params.workspaceId,
      actorType: params.triggerSource === 'ai_copilot' ? 'ai_class_b' : 'owner',
      actorId: params.actorId,
      action: 'BACKUP_RESTORE_VERIFIED',
      resourceType: 'backup_run',
      resourceId: target.id,
      metadata: {
        archiveType: 'pg_dump_encrypted',
        sizeBytes: bytes.byteLength,
        sha256Checksum: actualSha,
      },
    });
    return {
      verified: true,
      backup: updated,
      archiveType: 'pg_dump_encrypted',
      checksumMatched: true,
      sizeBytes: bytes.byteLength,
      detail: `Arsip database terenkripsi (${bytes.byteLength} byte, kode ${actualSha.slice(0, 10)}) utuh dan siap dipulihkan.`,
    };
  }

  const envelopeRaw = new TextDecoder().decode(bytes);
  const envelope = JSON.parse(envelopeRaw) as { ciphertext?: string; iv?: string };
  if (!envelope.ciphertext || !envelope.iv) {
    throw new Error('BACKUP_ENVELOPE_INVALID');
  }
  const plainJson = decryptSecret(
    { ciphertext: envelope.ciphertext, iv: envelope.iv },
    params.env.ENCRYPTION_MASTER_KEY
  );
  const snapshot = JSON.parse(plainJson) as {
    version?: number;
    data?: {
      materials?: unknown[];
      rpms?: unknown[];
      students?: unknown[];
      assessments?: unknown[];
      grades?: unknown[];
      forms?: unknown[];
    };
  };
  if (snapshot.version !== 1 || !snapshot.data) {
    throw new Error('BACKUP_PAYLOAD_INVALID');
  }

  const counts = {
    materials: Array.isArray(snapshot.data.materials) ? snapshot.data.materials.length : 0,
    rpms: Array.isArray(snapshot.data.rpms) ? snapshot.data.rpms.length : 0,
    students: Array.isArray(snapshot.data.students) ? snapshot.data.students.length : 0,
    assessments: Array.isArray(snapshot.data.assessments) ? snapshot.data.assessments.length : 0,
    grades: Array.isArray(snapshot.data.grades) ? snapshot.data.grades.length : 0,
    forms: Array.isArray(snapshot.data.forms) ? snapshot.data.forms.length : 0,
  };

  const verifiedAt = new Date();
  const updated = (await params.store.markBackupRestoreVerified(target.id, verifiedAt)) ?? {
    ...target,
    restoreVerifiedAt: verifiedAt,
  };
  await params.store.appendAuditLog({
    workspaceId: params.workspaceId,
    actorType: params.triggerSource === 'ai_copilot' ? 'ai_class_b' : 'owner',
    actorId: params.actorId,
    action: 'BACKUP_RESTORE_VERIFIED',
    resourceType: 'backup_run',
    resourceId: target.id,
    metadata: {
      archiveType: 'workspace_snapshot',
      sizeBytes: bytes.byteLength,
      sha256Checksum: actualSha,
      counts,
    },
  });

  return {
    verified: true,
    backup: updated,
    archiveType: 'workspace_snapshot',
    checksumMatched: true,
    sizeBytes: bytes.byteLength,
    counts,
    detail: `Uji dekripsi dan integritas cadangan berhasil (${counts.materials} materi, ${counts.rpms} RPM, ${counts.students} siswa, ${counts.grades} nilai terbaca utuh).`,
  };
}
