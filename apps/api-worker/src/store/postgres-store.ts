import {
  academicCalendars,
  academicYears,
  activeOnly,
  aiProviderConfigs,
  and,
  announcements,
  assessments,
  auditLogs,
  backupRuns,
  classes,
  consents,
  createDbClient,
  curriculumItems,
  deletionRecords,
  desc,
  enrollments,
  eq,
  files,
  folders,
  forms,
  formSubmissions,
  inArray,
  isNull,
  lte,
  materialChunks,
  materialClassAccess,
  materials,
  ne,
  or,
  recoveryCodes,
  rpmDocuments,
  rpmTemplates,
  rpmVersions,
  sessions,
  shareLinks,
  studentProfiles,
  systemSettings,
  users,
  workspaces,
} from '@uussrir/db';
import { createPhase4PostgresStore } from './phase4-postgres.js';
import type {
  CalendarEvent,
  CalendarMeetingSlot,
  CalendarWeekday,
  FolderScope,
  FormSchemaDef,
  MaterialVisibility,
  RpmContent,
  RpmStandardType,
  TrashEntityType,
} from '@uussrir/validators';
import type {
  PurgeOutcome,
  RagChunkCandidate,
  RestoreOutcome,
  StoredAcademicCalendar,
  StoredAiProviderConfig,
  StoredBackupRun,
  StoredConsent,
  StoredCurriculumItem,
  StoredEnrollment,
  StoredFile,
  StoredFolder,
  StoredForm,
  StoredFormSubmission,
  StoredMaterial,
  StoredRpmDocument,
  StoredRpmTemplate,
  StoredRpmVersion,
  StoredSession,
  StoredStudentProfile,
  StoredUser,
  WorkspaceStore,
} from './types.js';

function openStoreDb(databaseUrl: string, workerMode?: boolean) {
  if (workerMode) {
    return createDbClient(databaseUrl, { workerMode: true });
  }
  const { db, sqlClient } = createDbClient(databaseUrl);
  return { db, sqlClient };
}

export function createPostgresWorkspaceStore(
  databaseUrl: string,
  options?: { workerMode?: boolean }
): WorkspaceStore {
  const { db, sqlClient } = openStoreDb(databaseUrl, options?.workerMode);
  const phase4 = createPhase4PostgresStore(db);
  const executedJobs = new Set<string>();

  async function resolveEnrolledClassIds(workspaceId: string, userId: string): Promise<string[]> {
    const [profile] = await db
      .select({ id: studentProfiles.id })
      .from(studentProfiles)
      .where(and(eq(studentProfiles.workspaceId, workspaceId), eq(studentProfiles.userId, userId), activeOnly(studentProfiles.deletedAt)))
      .limit(1);
    if (!profile) return [];

    const rows = await db
      .select({ classId: enrollments.classId })
      .from(enrollments)
      .where(and(eq(enrollments.studentId, profile.id), eq(enrollments.status, 'active'), activeOnly(enrollments.deletedAt)));
    return rows.map((r) => r.classId);
  }

  async function mapMaterialsWithClasses(rows: Array<typeof materials.$inferSelect>): Promise<StoredMaterial[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const accessRows = await db
      .select()
      .from(materialClassAccess)
      .where(inArray(materialClassAccess.materialId, ids));

    const classMap = new Map<string, string[]>();
    for (const row of accessRows) {
      const list = classMap.get(row.materialId) ?? [];
      list.push(row.classId);
      classMap.set(row.materialId, list);
    }

    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      folderId: r.folderId,
      title: r.title,
      subject: r.subject,
      description: r.description,
      contentText: r.contentText,
      visibility: r.visibility as MaterialVisibility,
      currentFileId: r.currentFileId,
      classIds: classMap.get(r.id) ?? [],
      ragStatus: r.ragStatus as StoredMaterial['ragStatus'],
      ragIndexedAt: r.ragIndexedAt,
      deletedAt: r.deletedAt,
      deletedBy: r.deletedBy,
      purgeAt: r.purgeAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  function mapFolder(r: typeof folders.$inferSelect): StoredFolder {
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      scope: (r.scope as FolderScope) || 'materials',
      parentId: r.parentId,
      name: r.name,
      deletedAt: r.deletedAt,
      purgeAt: r.purgeAt,
      createdAt: r.createdAt,
    };
  }

  function mapFile(r: typeof files.$inferSelect): StoredFile {
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      storageKey: r.storageKey,
      bucket: r.bucket,
      originalName: r.originalName,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      sha256Hash: r.sha256Hash,
      scanStatus: r.scanStatus as StoredFile['scanStatus'],
      exifStripped: r.exifStripped,
      extractedText: r.extractedText,
      createdAt: r.createdAt,
    };
  }

  function canAccess(mat: StoredMaterial, params: { role: 'owner' | 'student'; enrolledClassIds: string[] }): boolean {
    if (mat.deletedAt !== null) return false;
    if (params.role === 'owner') return true;
    if (mat.visibility === 'public') return true;
    if (mat.visibility === 'class') {
      return mat.classIds.some((cid) => params.enrolledClassIds.includes(cid));
    }
    return false;
  }

  return {
    async findUserByIdentifier(identifier) {
      const lower = identifier.trim().toLowerCase();
      const rows = await db
        .select()
        .from(users)
        .where(and(or(eq(users.username, lower), eq(users.email, lower)), activeOnly(users.deletedAt)))
        .limit(1);
      const u = rows[0];
      if (!u) return null;
      const enrolledClassIds = u.role === 'student' ? await resolveEnrolledClassIds(u.workspaceId, u.id) : [];
      return {
        id: u.id,
        workspaceId: u.workspaceId,
        role: u.role as StoredUser['role'],
        username: u.username,
        email: u.email,
        displayName: u.displayName,
        passwordHash: u.passwordHash,
        mfaEnabled: u.mfaEnabled,
        mfaSecretEnc: u.mfaSecretEnc,
        mfaSecretIv: u.mfaSecretIv,
        enrolledClassIds,
      };
    },

    async findUserById(id) {
      const [u] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, id), activeOnly(users.deletedAt)))
        .limit(1);
      if (!u) return null;
      const enrolledClassIds = u.role === 'student' ? await resolveEnrolledClassIds(u.workspaceId, u.id) : [];
      return {
        id: u.id,
        workspaceId: u.workspaceId,
        role: u.role as StoredUser['role'],
        username: u.username,
        email: u.email,
        displayName: u.displayName,
        passwordHash: u.passwordHash,
        mfaEnabled: u.mfaEnabled,
        mfaSecretEnc: u.mfaSecretEnc,
        mfaSecretIv: u.mfaSecretIv,
        enrolledClassIds,
      };
    },

    async updateUserMfa(userId, params) {
      await db
        .update(users)
        .set({
          mfaSecretEnc: params.secretEnc,
          mfaSecretIv: params.secretIv,
          mfaEnabled: params.enabled,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    },

    async updateUserPassword(userId, passwordHash) {
      await db
        .update(users)
        .set({
          passwordHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    },

    async saveRecoveryCodes(userId, hashes) {
      await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
      await db.insert(recoveryCodes).values(hashes.map((codeHash) => ({ userId, codeHash })));
    },

    async consumeRecoveryCode(userId, codeHash) {
      const updated = await db
        .update(recoveryCodes)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(recoveryCodes.userId, userId),
            eq(recoveryCodes.codeHash, codeHash),
            isNull(recoveryCodes.usedAt)
          )
        )
        .returning({ id: recoveryCodes.id });
      return updated.length > 0;
    },

    async createSession(session): Promise<StoredSession> {
      const [created] = await db.insert(sessions).values(session).returning();
      return {
        id: created.id,
        userId: created.userId,
        workspaceId: created.workspaceId,
        tokenHash: created.tokenHash,
        mfaVerified: created.mfaVerified,
        expiresAt: created.expiresAt,
      };
    },

    async findSessionByTokenHash(tokenHash) {
      const [s] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
      if (!s) return null;
      return {
        id: s.id,
        userId: s.userId,
        workspaceId: s.workspaceId,
        tokenHash: s.tokenHash,
        mfaVerified: s.mfaVerified,
        expiresAt: s.expiresAt,
      };
    },

    async deleteSessionByTokenHash(tokenHash) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    },

    async deleteSessionsForUser(userId, keepTokenHash) {
      if (keepTokenHash) {
        await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, keepTokenHash)));
      } else {
        await db.delete(sessions).where(eq(sessions.userId, userId));
      }
    },

    async markJobExecuted(jobId) {
      if (executedJobs.has(jobId)) return false;
      executedJobs.add(jobId);
      return true;
    },

    async listActiveFolders(workspaceId, scope) {
      const targetScope: FolderScope = scope ?? 'materials';
      const rows = await db
        .select()
        .from(folders)
        .where(and(eq(folders.workspaceId, workspaceId), eq(folders.scope, targetScope), activeOnly(folders.deletedAt)));
      return rows.map(mapFolder).sort((a, b) => a.name.localeCompare(b.name));
    },

    async getActiveFolder(workspaceId, folderId) {
      const [row] = await db
        .select()
        .from(folders)
        .where(and(eq(folders.workspaceId, workspaceId), eq(folders.id, folderId), activeOnly(folders.deletedAt)))
        .limit(1);
      return row ? mapFolder(row) : null;
    },

    async findActiveFolderByName(workspaceId, parentId, name, scope) {
      const targetScope: FolderScope = scope ?? 'materials';
      const rows = await db
        .select()
        .from(folders)
        .where(
          and(
            eq(folders.workspaceId, workspaceId),
            eq(folders.scope, targetScope),
            parentId ? eq(folders.parentId, parentId) : isNull(folders.parentId),
            activeOnly(folders.deletedAt)
          )
        );
      const match = rows.find((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase());
      return match ? mapFolder(match) : null;
    },

    async createFolder(params) {
      const [row] = await db
        .insert(folders)
        .values({
          workspaceId: params.workspaceId,
          scope: params.scope ?? 'materials',
          parentId: params.parentId,
          name: params.name.trim(),
        })
        .returning();
      return mapFolder(row);
    },

    async updateFolder(workspaceId, folderId, patch) {
      const [row] = await db
        .update(folders)
        .set({
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
        })
        .where(and(eq(folders.workspaceId, workspaceId), eq(folders.id, folderId), activeOnly(folders.deletedAt)))
        .returning();
      return row ? mapFolder(row) : null;
    },

    async softDeleteFolder(params) {
      const now = new Date();
      const [row] = await db
        .update(folders)
        .set({ deletedAt: now, purgeAt: params.purgeAt })
        .where(and(eq(folders.workspaceId, params.workspaceId), eq(folders.id, params.folderId), activeOnly(folders.deletedAt)))
        .returning();
      if (!row) return null;

      await Promise.all([
        db
          .update(materials)
          .set({ folderId: null, updatedAt: now })
          .where(and(eq(materials.workspaceId, params.workspaceId), eq(materials.folderId, row.id), activeOnly(materials.deletedAt))),
        db
          .update(forms)
          .set({ folderId: null, updatedAt: now })
          .where(and(eq(forms.workspaceId, params.workspaceId), eq(forms.folderId, row.id), activeOnly(forms.deletedAt))),
        db
          .update(assessments)
          .set({ folderId: null, updatedAt: now })
          .where(and(eq(assessments.workspaceId, params.workspaceId), eq(assessments.folderId, row.id), activeOnly(assessments.deletedAt))),
        db
          .update(rpmDocuments)
          .set({ folderId: null, updatedAt: now })
          .where(and(eq(rpmDocuments.workspaceId, params.workspaceId), eq(rpmDocuments.folderId, row.id), activeOnly(rpmDocuments.deletedAt))),
      ]);

      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'folder',
          entityId: row.id,
          entityTitleSnapshot: row.name,
          originalLocation: row.parentId ? `Folder:${row.parentId}` : 'Root Vault',
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();

      return {
        folder: mapFolder(row),
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'folder',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async createPendingFile(params) {
      const [row] = await db.insert(files).values(params).returning();
      return mapFile(row);
    },

    async findFileById(workspaceId, fileId) {
      const [row] = await db
        .select()
        .from(files)
        .where(and(eq(files.workspaceId, workspaceId), eq(files.id, fileId)))
        .limit(1);
      return row ? mapFile(row) : null;
    },

    async findFileByObjectKey(objectKey) {
      const [row] = await db.select().from(files).where(eq(files.storageKey, objectKey)).limit(1);
      return row ? mapFile(row) : null;
    },

    async markFileReady(fileId, params) {
      const [row] = await db
        .update(files)
        .set({
          scanStatus: 'ready',
          sha256Hash: params.sha256Hash,
          sizeBytes: params.sizeBytes,
          exifStripped: params.exifStripped,
          ...(params.extractedText !== undefined ? { extractedText: params.extractedText } : {}),
        })
        .where(eq(files.id, fileId))
        .returning();
      return row ? mapFile(row) : null;
    },

    async markFileRejected(fileId) {
      const [row] = await db.update(files).set({ scanStatus: 'rejected' }).where(eq(files.id, fileId)).returning();
      return row ? mapFile(row) : null;
    },

    async listAccessibleMaterials(params) {
      const rows = await db
        .select()
        .from(materials)
        .where(and(eq(materials.workspaceId, params.workspaceId), activeOnly(materials.deletedAt)))
        .orderBy(desc(materials.updatedAt));
      const mapped = await mapMaterialsWithClasses(rows);
      const q = params.search?.trim().toLowerCase();

      return mapped.filter((mat) => {
        if (!canAccess(mat, params)) return false;
        if (params.folderId && mat.folderId !== params.folderId) return false;
        if (params.visibility && mat.visibility !== params.visibility) return false;
        if (q) {
          const hay = `${mat.title} ${mat.subject} ${mat.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },

    async getActiveMaterialById(workspaceId, materialId) {
      const [row] = await db
        .select()
        .from(materials)
        .where(and(eq(materials.workspaceId, workspaceId), eq(materials.id, materialId), activeOnly(materials.deletedAt)))
        .limit(1);
      if (!row) return null;
      const [mapped] = await mapMaterialsWithClasses([row]);
      return mapped;
    },

    canAccessMaterial(material, params) {
      return canAccess(material, params);
    },

    async createMaterial(params) {
      const [row] = await db
        .insert(materials)
        .values({
          workspaceId: params.workspaceId,
          folderId: params.folderId,
          title: params.title.trim(),
          subject: params.subject.trim(),
          description: params.description.trim(),
          contentText: params.contentText,
          visibility: params.visibility,
          currentFileId: params.currentFileId,
          ragStatus: params.contentText.trim() ? 'queued' : 'idle',
        })
        .returning();

      if (params.classIds.length > 0) {
        await db.insert(materialClassAccess).values(
          params.classIds.map((classId) => ({
            workspaceId: params.workspaceId,
            materialId: row.id,
            classId,
          }))
        );
      }

      const [mapped] = await mapMaterialsWithClasses([row]);
      return mapped;
    },

    async updateMaterial(workspaceId, materialId, patch) {
      const [row] = await db
        .update(materials)
        .set({
          ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
          ...(patch.subject !== undefined ? { subject: patch.subject.trim() } : {}),
          ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
          ...(patch.contentText !== undefined ? { contentText: patch.contentText } : {}),
          ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
          ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
          ...(patch.ragStatus !== undefined ? { ragStatus: patch.ragStatus } : {}),
          ...(patch.ragIndexedAt !== undefined ? { ragIndexedAt: patch.ragIndexedAt } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(materials.workspaceId, workspaceId), eq(materials.id, materialId), activeOnly(materials.deletedAt)))
        .returning();
      if (!row) return null;

      if (patch.classIds !== undefined) {
        await db.delete(materialClassAccess).where(eq(materialClassAccess.materialId, row.id));
        if (patch.classIds.length > 0) {
          await db.insert(materialClassAccess).values(
            patch.classIds.map((classId) => ({
              workspaceId,
              materialId: row.id,
              classId,
            }))
          );
        }
      }

      const [mapped] = await mapMaterialsWithClasses([row]);
      return mapped;
    },

    async softDeleteMaterial(params) {
      const now = new Date();
      const [row] = await db
        .update(materials)
        .set({
          deletedAt: now,
          deletedBy: params.deletedBy,
          purgeAt: params.purgeAt,
          updatedAt: now,
        })
        .where(and(eq(materials.workspaceId, params.workspaceId), eq(materials.id, params.materialId), activeOnly(materials.deletedAt)))
        .returning();
      if (!row) return null;

      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'material',
          entityId: row.id,
          entityTitleSnapshot: row.title,
          originalLocation: row.folderId ? `Folder:${row.folderId}` : 'Root Vault',
          deletionOrigin: params.origin ?? 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();

      const [mapped] = await mapMaterialsWithClasses([row]);
      return {
        material: mapped,
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'material',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async replaceMaterialChunks(workspaceId, materialId, chunks) {
      await db.delete(materialChunks).where(eq(materialChunks.materialId, materialId));
      if (chunks.length === 0) return [];
      const inserted = await db
        .insert(materialChunks)
        .values(
          chunks.map((ch) => ({
            workspaceId,
            materialId,
            chunkIndex: ch.chunkIndex,
            pageNumber: ch.pageNumber,
            content: ch.content,
            embeddingJson: ch.embeddingJson,
          }))
        )
        .returning();
      return inserted.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        materialId: r.materialId,
        chunkIndex: r.chunkIndex,
        pageNumber: r.pageNumber,
        content: r.content,
        embeddingJson: r.embeddingJson,
        createdAt: r.createdAt,
      }));
    },

    async listAccessibleChunksForRag(params) {
      const matRows = await db
        .select()
        .from(materials)
        .where(and(eq(materials.workspaceId, params.workspaceId), activeOnly(materials.deletedAt)));
      const mats = await mapMaterialsWithClasses(matRows);
      const allowedMats = mats.filter((m) => {
        if (!canAccess(m, params)) return false;
        if (params.subject && m.subject.toLowerCase() !== params.subject.toLowerCase()) return false;
        if (params.folderId && m.folderId !== params.folderId) return false;
        return true;
      });
      if (allowedMats.length === 0) return [];

      const matMap = new Map(allowedMats.map((m) => [m.id, m]));
      const chunkRows = await db
        .select()
        .from(materialChunks)
        .where(inArray(materialChunks.materialId, allowedMats.map((m) => m.id)));

      const results: RagChunkCandidate[] = [];
      for (const ch of chunkRows) {
        const material = matMap.get(ch.materialId);
        if (!material) continue;
        results.push({
          chunk: {
            id: ch.id,
            workspaceId: ch.workspaceId,
            materialId: ch.materialId,
            chunkIndex: ch.chunkIndex,
            pageNumber: ch.pageNumber,
            content: ch.content,
            embeddingJson: ch.embeddingJson,
            createdAt: ch.createdAt,
          },
          material,
        });
      }
      return results;
    },

    async createShareLink(params) {
      const [row] = await db.insert(shareLinks).values(params).returning();
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        resourceType: row.resourceType as 'material' | 'form' | 'assessment',
        resourceId: row.resourceId,
        tokenHash: row.tokenHash,
        accessCodeHash: row.accessCodeHash,
        maxAttempts: row.maxAttempts,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
        createdAt: row.createdAt,
      };
    },

    async findShareLinkByTokenHash(tokenHash) {
      const [row] = await db.select().from(shareLinks).where(eq(shareLinks.tokenHash, tokenHash)).limit(1);
      if (!row) return null;
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        resourceType: row.resourceType as 'material' | 'form' | 'assessment',
        resourceId: row.resourceId,
        tokenHash: row.tokenHash,
        accessCodeHash: row.accessCodeHash,
        maxAttempts: row.maxAttempts,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
        createdAt: row.createdAt,
      };
    },

    async listTrashRecords(workspaceId, entityType) {
      const rows = await db
        .select()
        .from(deletionRecords)
        .where(
          and(
            eq(deletionRecords.workspaceId, workspaceId),
            isNull(deletionRecords.restoredAt),
            isNull(deletionRecords.purgedAt),
            ...(entityType ? [eq(deletionRecords.entityType, entityType)] : [])
          )
        )
        .orderBy(desc(deletionRecords.deletedAt));

      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        entityType: r.entityType as TrashEntityType,
        entityId: r.entityId,
        entityTitleSnapshot: r.entityTitleSnapshot,
        originalLocation: r.originalLocation,
        deletionOrigin: r.deletionOrigin,
        deletedBy: r.deletedBy,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        restoredAt: r.restoredAt,
        purgedAt: r.purgedAt,
      }));
    },

    async findTrashRecord(workspaceId, recordId) {
      const [r] = await db
        .select()
        .from(deletionRecords)
        .where(and(eq(deletionRecords.workspaceId, workspaceId), eq(deletionRecords.id, recordId)))
        .limit(1);
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        entityType: r.entityType as TrashEntityType,
        entityId: r.entityId,
        entityTitleSnapshot: r.entityTitleSnapshot,
        originalLocation: r.originalLocation,
        deletionOrigin: r.deletionOrigin,
        deletedBy: r.deletedBy,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        restoredAt: r.restoredAt,
        purgedAt: r.purgedAt,
      };
    },

    async restoreTrashRecord(params): Promise<RestoreOutcome> {
      const [rec] = await db
        .select()
        .from(deletionRecords)
        .where(and(eq(deletionRecords.workspaceId, params.workspaceId), eq(deletionRecords.id, params.recordId)))
        .limit(1);
      if (!rec) return { status: 'not_found' };
      if (rec.restoredAt !== null || rec.purgedAt !== null) return { status: 'already_resolved' };
      if (params.conflictResolution === 'cancel') return { status: 'cancelled' };

      if (rec.entityType === 'folder') {
        const [folder] = await db.select().from(folders).where(eq(folders.id, rec.entityId)).limit(1);
        if (!folder) return { status: 'not_found' };

        const siblings = await db
          .select()
          .from(folders)
          .where(
            and(
              eq(folders.workspaceId, params.workspaceId),
              folder.parentId ? eq(folders.parentId, folder.parentId) : isNull(folders.parentId),
              activeOnly(folders.deletedAt)
            )
          );
        const conflict = siblings.find(
          (f) => f.id !== folder.id && f.name.trim().toLowerCase() === folder.name.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'folder',
            currentName: folder.name,
            suggestedName: `${folder.name} (Restored)`,
          };
        }
        const finalName = conflict && params.conflictResolution === 'rename' ? `${folder.name} (Restored)` : folder.name;
        await db.update(folders).set({ name: finalName, deletedAt: null, purgeAt: null }).where(eq(folders.id, folder.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'folder', entityId: folder.id, restoredName: finalName };
      }

      if (rec.entityType === 'material') {
        const [mat] = await db.select().from(materials).where(eq(materials.id, rec.entityId)).limit(1);
        if (!mat) return { status: 'not_found' };

        let targetFolderId = mat.folderId;
        if (targetFolderId) {
          const activeParent = await this.getActiveFolder(params.workspaceId, targetFolderId);
          if (!activeParent) targetFolderId = null;
        }

        const siblings = await db
          .select()
          .from(materials)
          .where(
            and(
              eq(materials.workspaceId, params.workspaceId),
              targetFolderId ? eq(materials.folderId, targetFolderId) : isNull(materials.folderId),
              activeOnly(materials.deletedAt)
            )
          );
        const conflict = siblings.find(
          (m) => m.id !== mat.id && m.title.trim().toLowerCase() === mat.title.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'material',
            currentName: mat.title,
            suggestedName: `${mat.title} (Restored)`,
          };
        }
        const finalTitle = conflict && params.conflictResolution === 'rename' ? `${mat.title} (Restored)` : mat.title;
        await db
          .update(materials)
          .set({
            title: finalTitle,
            folderId: targetFolderId,
            deletedAt: null,
            deletedBy: null,
            purgeAt: null,
            updatedAt: new Date(),
          })
          .where(eq(materials.id, mat.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'material', entityId: mat.id, restoredName: finalTitle };
      }

      if (rec.entityType === 'student') {
        const [st] = await db.select().from(studentProfiles).where(eq(studentProfiles.id, rec.entityId)).limit(1);
        if (!st) return { status: 'not_found' };
        const siblings = await db
          .select()
          .from(studentProfiles)
          .where(and(eq(studentProfiles.workspaceId, params.workspaceId), activeOnly(studentProfiles.deletedAt)));
        const conflict = siblings.find(
          (s) => s.id !== st.id && s.studentCode.trim().toLowerCase() === st.studentCode.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'student',
            currentName: st.studentCode,
            suggestedName: `${st.studentCode}-RESTORED`,
          };
        }
        const nextCode = conflict && params.conflictResolution === 'rename' ? `${st.studentCode}-RESTORED` : st.studentCode;
        await db
          .update(studentProfiles)
          .set({ studentCode: nextCode, deletedAt: null, deletedBy: null, purgeAt: null, updatedAt: new Date() })
          .where(eq(studentProfiles.id, st.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'student', entityId: st.id, restoredName: nextCode };
      }

      if (rec.entityType === 'class') {
        const [cls] = await db.select().from(classes).where(eq(classes.id, rec.entityId)).limit(1);
        if (!cls) return { status: 'not_found' };
        await db
          .update(classes)
          .set({ deletedAt: null, purgeAt: null, updatedAt: new Date() })
          .where(eq(classes.id, cls.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'class', entityId: cls.id, restoredName: cls.name };
      }

      if (rec.entityType === 'form') {
        const [frm] = await db.select().from(forms).where(eq(forms.id, rec.entityId)).limit(1);
        if (!frm) return { status: 'not_found' };
        await db
          .update(forms)
          .set({ deletedAt: null, purgeAt: null, updatedAt: new Date() })
          .where(eq(forms.id, frm.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'form', entityId: frm.id, restoredName: frm.title };
      }

      if (rec.entityType === 'rpm') {
        const [rpm] = await db.select().from(rpmDocuments).where(eq(rpmDocuments.id, rec.entityId)).limit(1);
        if (!rpm) return { status: 'not_found' };
        const siblings = await db
          .select()
          .from(rpmDocuments)
          .where(and(eq(rpmDocuments.workspaceId, params.workspaceId), activeOnly(rpmDocuments.deletedAt)));
        const conflict = siblings.find(
          (r) => r.id !== rpm.id && r.title.trim().toLowerCase() === rpm.title.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'rpm',
            currentName: rpm.title,
            suggestedName: `${rpm.title} (Restored)`,
          };
        }
        const nextTitle = conflict && params.conflictResolution === 'rename' ? `${rpm.title} (Restored)` : rpm.title;
        await db
          .update(rpmDocuments)
          .set({ title: nextTitle, deletedAt: null, purgeAt: null, updatedAt: new Date() })
          .where(eq(rpmDocuments.id, rpm.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'rpm', entityId: rpm.id, restoredName: nextTitle };
      }

      if (rec.entityType === 'curriculum') {
        const [cur] = await db.select().from(curriculumItems).where(eq(curriculumItems.id, rec.entityId)).limit(1);
        if (!cur) return { status: 'not_found' };
        await db
          .update(curriculumItems)
          .set({ deletedAt: null, purgeAt: null, updatedAt: new Date() })
          .where(eq(curriculumItems.id, cur.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'curriculum', entityId: cur.id, restoredName: cur.topic };
      }

      if (rec.entityType === 'assessment') {
        const [ass] = await db.select().from(assessments).where(eq(assessments.id, rec.entityId)).limit(1);
        if (!ass) return { status: 'not_found' };
        const siblings = await db
          .select()
          .from(assessments)
          .where(and(eq(assessments.workspaceId, params.workspaceId), activeOnly(assessments.deletedAt)));
        const conflict = siblings.find(
          (a) => a.id !== ass.id && a.title.trim().toLowerCase() === ass.title.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'assessment',
            currentName: ass.title,
            suggestedName: `${ass.title} (Restored)`,
          };
        }
        const nextTitle = conflict && params.conflictResolution === 'rename' ? `${ass.title} (Restored)` : ass.title;
        await db
          .update(assessments)
          .set({ title: nextTitle, deletedAt: null, purgeAt: null, updatedAt: new Date() })
          .where(eq(assessments.id, ass.id));
        await db.update(deletionRecords).set({ restoredAt: new Date() }).where(eq(deletionRecords.id, rec.id));
        return { status: 'restored', entityType: 'assessment', entityId: ass.id, restoredName: nextTitle };
      }

      return { status: 'not_found' };
    },

    async purgeTrashRecord(params): Promise<PurgeOutcome> {
      const [rec] = await db
        .select()
        .from(deletionRecords)
        .where(and(eq(deletionRecords.workspaceId, params.workspaceId), eq(deletionRecords.id, params.recordId)))
        .limit(1);
      if (!rec) return { status: 'not_found' };
      if (rec.restoredAt !== null || rec.purgedAt !== null) return { status: 'already_resolved' };

      const deletedStorageKeys: string[] = [];
      if (rec.entityType === 'material') {
        const [mat] = await db.select().from(materials).where(eq(materials.id, rec.entityId)).limit(1);
        if (mat?.currentFileId) {
          const [f] = await db.select().from(files).where(eq(files.id, mat.currentFileId)).limit(1);
          if (f) {
            deletedStorageKeys.push(f.storageKey);
            await db.delete(files).where(eq(files.id, f.id));
          }
        }
        await db.delete(materialChunks).where(eq(materialChunks.materialId, rec.entityId));
        await db.delete(materials).where(eq(materials.id, rec.entityId));
      } else if (rec.entityType === 'folder') {
        await db.update(materials).set({ folderId: null }).where(eq(materials.folderId, rec.entityId));
        await db.delete(folders).where(eq(folders.id, rec.entityId));
      } else if (rec.entityType === 'student') {
        await db.delete(studentProfiles).where(eq(studentProfiles.id, rec.entityId));
      } else if (rec.entityType === 'class') {
        await db.delete(classes).where(eq(classes.id, rec.entityId));
      } else if (rec.entityType === 'form') {
        await db.delete(forms).where(eq(forms.id, rec.entityId));
      } else if (rec.entityType === 'rpm') {
        await db.delete(rpmDocuments).where(eq(rpmDocuments.id, rec.entityId));
      } else if (rec.entityType === 'curriculum') {
        await db.delete(curriculumItems).where(eq(curriculumItems.id, rec.entityId));
      } else if (rec.entityType === 'assessment') {
        await db.delete(assessments).where(eq(assessments.id, rec.entityId));
      }

      await db.update(deletionRecords).set({ purgedAt: new Date() }).where(eq(deletionRecords.id, rec.id));
      return {
        status: 'purged',
        entityType: rec.entityType as TrashEntityType,
        entityId: rec.entityId,
        deletedStorageKeys,
      };
    },

    async listExpiredTrashRecords(now) {
      const rows = await db
        .select()
        .from(deletionRecords)
        .where(and(isNull(deletionRecords.restoredAt), isNull(deletionRecords.purgedAt), lte(deletionRecords.purgeAt, now)));

      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        entityType: r.entityType as TrashEntityType,
        entityId: r.entityId,
        entityTitleSnapshot: r.entityTitleSnapshot,
        originalLocation: r.originalLocation,
        deletionOrigin: r.deletionOrigin,
        deletedBy: r.deletedBy,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        restoredAt: r.restoredAt,
        purgedAt: r.purgedAt,
      }));
    },

    async appendAuditLog(entry) {
      const [row] = await db
        .insert(auditLogs)
        .values({
          workspaceId: entry.workspaceId,
          actorType: entry.actorType,
          actorId: entry.actorId,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId,
          metadata: entry.metadata,
        })
        .returning();
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        actorType: row.actorType as StoredUser['role'] | 'guest' | 'ai_class_b' | 'system',
        actorId: row.actorId,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        metadata: (row.metadata ?? null) as Record<string, unknown> | null,
        createdAt: row.createdAt,
      };
    },

    async listAuditLogs(workspaceId, limit = 50) {
      const rows = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.workspaceId, workspaceId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit);
      return rows.map((row) => ({
        id: row.id,
        workspaceId: row.workspaceId,
        actorType: row.actorType as StoredUser['role'] | 'guest' | 'ai_class_b' | 'system',
        actorId: row.actorId,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        metadata: (row.metadata ?? null) as Record<string, unknown> | null,
        createdAt: row.createdAt,
      }));
    },

    // Phase 2: Academic years, classes, students, consents, announcements, & forms
    async listAcademicYears(workspaceId) {
      const rows = await db.select().from(academicYears).where(eq(academicYears.workspaceId, workspaceId));
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        label: r.label,
        semester: r.semester as '1' | '2',
        isActive: r.isActive,
        createdAt: r.createdAt,
      }));
    },

    async createAcademicYear(params) {
      const [r] = await db.insert(academicYears).values(params).returning();
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        label: r.label,
        semester: r.semester as '1' | '2',
        isActive: r.isActive,
        createdAt: r.createdAt,
      };
    },

    async updateAcademicYear(workspaceId, academicYearId, patch) {
      const [r] = await db
        .update(academicYears)
        .set({
          ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
          ...(patch.semester !== undefined ? { semester: patch.semester } : {}),
          ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        })
        .where(and(eq(academicYears.workspaceId, workspaceId), eq(academicYears.id, academicYearId)))
        .returning();
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        label: r.label,
        semester: r.semester as '1' | '2',
        isActive: r.isActive,
        createdAt: r.createdAt,
      };
    },

    async deleteAcademicYear(workspaceId, academicYearId) {
      const [existing] = await db
        .select()
        .from(academicYears)
        .where(and(eq(academicYears.workspaceId, workspaceId), eq(academicYears.id, academicYearId)))
        .limit(1);
      if (!existing) return { deleted: false, reason: 'not_found' };
      const activeCls = await db
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.workspaceId, workspaceId), eq(classes.academicYearId, academicYearId), activeOnly(classes.deletedAt)))
        .limit(1);
      if (activeCls.length > 0) return { deleted: false, reason: 'has_classes' };
      await db.delete(academicYears).where(and(eq(academicYears.workspaceId, workspaceId), eq(academicYears.id, academicYearId)));
      return { deleted: true };
    },

    async listActiveClasses(workspaceId) {
      const rows = await db
        .select()
        .from(classes)
        .where(and(eq(classes.workspaceId, workspaceId), activeOnly(classes.deletedAt)));
      return rows
        .map((r) => ({
          id: r.id,
          workspaceId: r.workspaceId,
          academicYearId: r.academicYearId,
          name: r.name,
          gradeLevel: r.gradeLevel,
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async getActiveClassById(workspaceId, classId) {
      const [r] = await db
        .select()
        .from(classes)
        .where(and(eq(classes.workspaceId, workspaceId), eq(classes.id, classId), activeOnly(classes.deletedAt)))
        .limit(1);
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId,
        name: r.name,
        gradeLevel: r.gradeLevel,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async findActiveClassByName(workspaceId, academicYearId, name) {
      const rows = await db
        .select()
        .from(classes)
        .where(and(eq(classes.workspaceId, workspaceId), eq(classes.academicYearId, academicYearId), activeOnly(classes.deletedAt)));
      const match = rows.find((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase());
      if (!match) return null;
      return {
        id: match.id,
        workspaceId: match.workspaceId,
        academicYearId: match.academicYearId,
        name: match.name,
        gradeLevel: match.gradeLevel,
        deletedAt: match.deletedAt,
        purgeAt: match.purgeAt,
        createdAt: match.createdAt,
        updatedAt: match.updatedAt,
      };
    },

    async createClass(params) {
      const [r] = await db.insert(classes).values(params).returning();
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId,
        name: r.name,
        gradeLevel: r.gradeLevel,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async updateClass(workspaceId, classId, patch) {
      const now = new Date();
      const [r] = await db
        .update(classes)
        .set({
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.gradeLevel !== undefined ? { gradeLevel: patch.gradeLevel.trim() } : {}),
          ...(patch.academicYearId !== undefined ? { academicYearId: patch.academicYearId } : {}),
          updatedAt: now,
        })
        .where(and(eq(classes.workspaceId, workspaceId), eq(classes.id, classId), activeOnly(classes.deletedAt)))
        .returning();
      if (!r) return null;
      if (patch.academicYearId !== undefined) {
        await db
          .update(enrollments)
          .set({ academicYearId: patch.academicYearId })
          .where(and(eq(enrollments.workspaceId, workspaceId), eq(enrollments.classId, r.id), eq(enrollments.status, 'active'), activeOnly(enrollments.deletedAt)));
      }
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId,
        name: r.name,
        gradeLevel: r.gradeLevel,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async softDeleteClass(params) {
      const now = new Date();
      const [r] = await db
        .update(classes)
        .set({ deletedAt: now, purgeAt: params.purgeAt, updatedAt: now })
        .where(and(eq(classes.workspaceId, params.workspaceId), eq(classes.id, params.classId), activeOnly(classes.deletedAt)))
        .returning();
      if (!r) return null;
      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'class',
          entityId: r.id,
          entityTitleSnapshot: r.name,
          originalLocation: 'Daftar Kelas',
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();
      return {
        cls: {
          id: r.id,
          workspaceId: r.workspaceId,
          academicYearId: r.academicYearId,
          name: r.name,
          gradeLevel: r.gradeLevel,
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        },
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'class',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async listClassRoster(workspaceId, classId) {
      const enrRows = await db
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.workspaceId, workspaceId),
            eq(enrollments.classId, classId),
            eq(enrollments.status, 'active'),
            activeOnly(enrollments.deletedAt)
          )
        );
      if (enrRows.length === 0) return [];
      const stRows = await db
        .select()
        .from(studentProfiles)
        .where(
          and(
            eq(studentProfiles.workspaceId, workspaceId),
            inArray(studentProfiles.id, enrRows.map((e) => e.studentId)),
            activeOnly(studentProfiles.deletedAt)
          )
        );
      const stMap = new Map(stRows.map((s) => [s.id, s]));
      const out: Array<{ student: StoredStudentProfile; enrollment: StoredEnrollment }> = [];
      for (const e of enrRows) {
        const s = stMap.get(e.studentId);
        if (!s) continue;
        out.push({
          student: {
            id: s.id,
            workspaceId: s.workspaceId,
            userId: s.userId,
            studentCode: s.studentCode,
            fullName: s.fullName,
            email: null,
            guardianName: s.guardianName,
            guardianContact: s.guardianContact,
            isMinor: s.isMinor,
            accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
            activationTokenHash: s.activationTokenHash,
            activationExpiresAt: s.activationExpiresAt,
            deletedAt: s.deletedAt,
            deletedBy: s.deletedBy,
            purgeAt: s.purgeAt,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          },
          enrollment: {
            id: e.id,
            workspaceId: e.workspaceId,
            studentId: e.studentId,
            classId: e.classId,
            academicYearId: e.academicYearId,
            status: e.status as StoredEnrollment['status'],
            deletedAt: e.deletedAt,
            createdAt: e.createdAt,
          },
        });
      }
      return out.sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));
    },

    async listActiveStudents(workspaceId) {
      const rows = await db
        .select()
        .from(studentProfiles)
        .where(and(eq(studentProfiles.workspaceId, workspaceId), activeOnly(studentProfiles.deletedAt)));
      return rows
        .map((s) => ({
          id: s.id,
          workspaceId: s.workspaceId,
          userId: s.userId,
          studentCode: s.studentCode,
          fullName: s.fullName,
          email: null,
          guardianName: s.guardianName,
          guardianContact: s.guardianContact,
          isMinor: s.isMinor,
          accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
          activationTokenHash: s.activationTokenHash,
          activationExpiresAt: s.activationExpiresAt,
          deletedAt: s.deletedAt,
          deletedBy: s.deletedBy,
          purgeAt: s.purgeAt,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
    },

    async getActiveStudentById(workspaceId, studentId) {
      const [s] = await db
        .select()
        .from(studentProfiles)
        .where(and(eq(studentProfiles.workspaceId, workspaceId), eq(studentProfiles.id, studentId), activeOnly(studentProfiles.deletedAt)))
        .limit(1);
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async getActiveStudentByUserId(workspaceId, userId) {
      const [s] = await db
        .select()
        .from(studentProfiles)
        .where(and(eq(studentProfiles.workspaceId, workspaceId), eq(studentProfiles.userId, userId), activeOnly(studentProfiles.deletedAt)))
        .limit(1);
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async findActiveStudentByCode(workspaceId, studentCode) {
      const rows = await db
        .select()
        .from(studentProfiles)
        .where(and(eq(studentProfiles.workspaceId, workspaceId), activeOnly(studentProfiles.deletedAt)));
      const s = rows.find((r) => r.studentCode.trim().toLowerCase() === studentCode.trim().toLowerCase());
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async createStudentProfile(params) {
      const isMinor = params.isMinor ?? true;
      const [s] = await db
        .insert(studentProfiles)
        .values({
          workspaceId: params.workspaceId,
          studentCode: params.studentCode.trim(),
          fullName: params.fullName.trim(),
          guardianName: params.guardianName ?? null,
          guardianContact: params.guardianContact ?? null,
          isMinor,
          accountStatus: isMinor ? 'pending_consent' : 'ready_for_activation',
        })
        .returning();
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: params.email ?? null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async updateStudentProfile(workspaceId, studentId, patch) {
      const now = new Date();
      const [s] = await db
        .update(studentProfiles)
        .set({
          ...(patch.studentCode !== undefined ? { studentCode: patch.studentCode.trim() } : {}),
          ...(patch.fullName !== undefined ? { fullName: patch.fullName.trim() } : {}),
          ...(patch.guardianName !== undefined ? { guardianName: patch.guardianName ? patch.guardianName.trim() : null } : {}),
          ...(patch.guardianContact !== undefined ? { guardianContact: patch.guardianContact ? patch.guardianContact.trim() : null } : {}),
          ...(patch.isMinor !== undefined ? { isMinor: patch.isMinor } : {}),
          updatedAt: now,
        })
        .where(and(eq(studentProfiles.workspaceId, workspaceId), eq(studentProfiles.id, studentId), activeOnly(studentProfiles.deletedAt)))
        .returning();
      if (!s) return null;
      if (s.userId && (patch.studentCode !== undefined || patch.fullName !== undefined || patch.email !== undefined)) {
        await db
          .update(users)
          .set({
            ...(patch.studentCode !== undefined ? { username: s.studentCode.toLowerCase() } : {}),
            ...(patch.fullName !== undefined ? { displayName: s.fullName } : {}),
            ...(patch.email !== undefined ? { email: patch.email } : {}),
            updatedAt: now,
          })
          .where(eq(users.id, s.userId));
      }
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: patch.email ?? null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async softDeleteStudentProfile(params) {
      const now = new Date();
      const [s] = await db
        .update(studentProfiles)
        .set({ deletedAt: now, deletedBy: params.deletedBy, purgeAt: params.purgeAt, updatedAt: now })
        .where(
          and(
            eq(studentProfiles.workspaceId, params.workspaceId),
            eq(studentProfiles.id, params.studentId),
            activeOnly(studentProfiles.deletedAt)
          )
        )
        .returning();
      if (!s) return null;
      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'student',
          entityId: s.id,
          entityTitleSnapshot: `${s.fullName} (${s.studentCode})`,
          originalLocation: 'Daftar Siswa',
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();
      return {
        student: {
          id: s.id,
          workspaceId: s.workspaceId,
          userId: s.userId,
          studentCode: s.studentCode,
          fullName: s.fullName,
          email: null,
          guardianName: s.guardianName,
          guardianContact: s.guardianContact,
          isMinor: s.isMinor,
          accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
          activationTokenHash: s.activationTokenHash,
          activationExpiresAt: s.activationExpiresAt,
          deletedAt: s.deletedAt,
          deletedBy: s.deletedBy,
          purgeAt: s.purgeAt,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        },
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'student',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async listStudentEnrollments(workspaceId, studentId) {
      const rows = await db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.workspaceId, workspaceId), eq(enrollments.studentId, studentId), activeOnly(enrollments.deletedAt)));
      const clsRows = await db.select().from(classes).where(eq(classes.workspaceId, workspaceId));
      const ayRows = await db.select().from(academicYears).where(eq(academicYears.workspaceId, workspaceId));
      const clsMap = new Map(clsRows.map((c) => [c.id, c]));
      const ayMap = new Map(ayRows.map((a) => [a.id, a]));
      return rows.map((e) => ({
        id: e.id,
        workspaceId: e.workspaceId,
        studentId: e.studentId,
        classId: e.classId,
        academicYearId: e.academicYearId,
        status: e.status as StoredEnrollment['status'],
        deletedAt: e.deletedAt,
        createdAt: e.createdAt,
        className: clsMap.get(e.classId)?.name,
        academicYearLabel: ayMap.get(e.academicYearId)?.label,
        semester: ayMap.get(e.academicYearId)?.semester,
      }));
    },

    async enrollStudent(params) {
      const [e] = await db
        .insert(enrollments)
        .values({
          workspaceId: params.workspaceId,
          studentId: params.studentId,
          classId: params.classId,
          academicYearId: params.academicYearId,
          status: 'active',
        })
        .returning();
      return {
        id: e.id,
        workspaceId: e.workspaceId,
        studentId: e.studentId,
        classId: e.classId,
        academicYearId: e.academicYearId,
        status: e.status as StoredEnrollment['status'],
        deletedAt: e.deletedAt,
        createdAt: e.createdAt,
      };
    },

    async promoteStudent(params) {
      await db
        .update(enrollments)
        .set({ status: 'promoted' })
        .where(
          and(
            eq(enrollments.workspaceId, params.workspaceId),
            eq(enrollments.studentId, params.studentId),
            eq(enrollments.status, 'active'),
            activeOnly(enrollments.deletedAt)
          )
        );
      return this.enrollStudent({
        workspaceId: params.workspaceId,
        studentId: params.studentId,
        classId: params.targetClassId,
        academicYearId: params.targetAcademicYearId,
      });
    },

    async listStudentConsents(workspaceId, studentId) {
      const rows = await db
        .select()
        .from(consents)
        .where(and(eq(consents.workspaceId, workspaceId), eq(consents.studentId, studentId)))
        .orderBy(desc(consents.createdAt));
      return rows.map((c) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        studentId: c.studentId,
        consentType: c.consentType as StoredConsent['consentType'],
        policyVersion: c.policyVersion,
        guardianName: c.guardianName,
        guardianRelation: c.guardianRelation,
        status: c.status as StoredConsent['status'],
        grantedAt: c.grantedAt,
        revokedAt: c.revokedAt,
        evidenceMeta: c.evidenceMeta ?? null,
        createdAt: c.createdAt,
      }));
    },

    async grantConsent(params) {
      const now = new Date();
      const [c] = await db
        .insert(consents)
        .values({
          workspaceId: params.workspaceId,
          studentId: params.studentId,
          consentType: params.consentType,
          policyVersion: params.policyVersion,
          guardianName: params.guardianName,
          guardianRelation: params.guardianRelation,
          status: 'granted',
          grantedAt: now,
          evidenceMeta: params.evidenceMeta ?? null,
        })
        .returning();
      await db
        .update(studentProfiles)
        .set({ accountStatus: 'ready_for_activation', guardianName: params.guardianName, updatedAt: now })
        .where(and(eq(studentProfiles.id, params.studentId), eq(studentProfiles.accountStatus, 'pending_consent')));
      return {
        id: c.id,
        workspaceId: c.workspaceId,
        studentId: c.studentId,
        consentType: c.consentType as StoredConsent['consentType'],
        policyVersion: c.policyVersion,
        guardianName: c.guardianName,
        guardianRelation: c.guardianRelation,
        status: c.status as StoredConsent['status'],
        grantedAt: c.grantedAt,
        revokedAt: c.revokedAt,
        evidenceMeta: c.evidenceMeta ?? null,
        createdAt: c.createdAt,
      };
    },

    async revokeConsent(workspaceId, consentId) {
      const now = new Date();
      const [c] = await db
        .update(consents)
        .set({ status: 'revoked', revokedAt: now })
        .where(and(eq(consents.workspaceId, workspaceId), eq(consents.id, consentId)))
        .returning();
      if (!c) return null;
      return {
        id: c.id,
        workspaceId: c.workspaceId,
        studentId: c.studentId,
        consentType: c.consentType as StoredConsent['consentType'],
        policyVersion: c.policyVersion,
        guardianName: c.guardianName,
        guardianRelation: c.guardianRelation,
        status: c.status as StoredConsent['status'],
        grantedAt: c.grantedAt,
        revokedAt: c.revokedAt,
        evidenceMeta: c.evidenceMeta ?? null,
        createdAt: c.createdAt,
      };
    },

    async hasGrantedConsent(workspaceId, studentId, consentType) {
      const [c] = await db
        .select({ id: consents.id })
        .from(consents)
        .where(
          and(
            eq(consents.workspaceId, workspaceId),
            eq(consents.studentId, studentId),
            eq(consents.consentType, consentType),
            eq(consents.status, 'granted'),
            isNull(consents.revokedAt)
          )
        )
        .limit(1);
      return Boolean(c);
    },

    async setStudentActivationToken(workspaceId, studentId, tokenHash, expiresAt) {
      const [s] = await db
        .update(studentProfiles)
        .set({ activationTokenHash: tokenHash, activationExpiresAt: expiresAt, updatedAt: new Date() })
        .where(and(eq(studentProfiles.workspaceId, workspaceId), eq(studentProfiles.id, studentId), activeOnly(studentProfiles.deletedAt)))
        .returning();
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async findStudentByActivationTokenHash(tokenHash) {
      const [s] = await db
        .select()
        .from(studentProfiles)
        .where(and(eq(studentProfiles.activationTokenHash, tokenHash), activeOnly(studentProfiles.deletedAt)))
        .limit(1);
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        userId: s.userId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: null,
        guardianName: s.guardianName,
        guardianContact: s.guardianContact,
        isMinor: s.isMinor,
        accountStatus: s.accountStatus as StoredStudentProfile['accountStatus'],
        activationTokenHash: s.activationTokenHash,
        activationExpiresAt: s.activationExpiresAt,
        deletedAt: s.deletedAt,
        deletedBy: s.deletedBy,
        purgeAt: s.purgeAt,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    },

    async activateStudentUserAccount(params) {
      const [st] = await db
        .select()
        .from(studentProfiles)
        .where(and(eq(studentProfiles.workspaceId, params.workspaceId), eq(studentProfiles.id, params.studentId)))
        .limit(1);
      if (!st) throw new Error('Student not found');

      const [u] = await db
        .insert(users)
        .values({
          workspaceId: params.workspaceId,
          role: 'student',
          username: st.studentCode,
          email: params.email ?? null,
          displayName: st.fullName,
          passwordHash: params.passwordHash,
          mfaEnabled: false,
          status: 'active',
        })
        .returning();

      const [updatedSt] = await db
        .update(studentProfiles)
        .set({
          userId: u.id,
          accountStatus: 'active',
          activationTokenHash: null,
          activationExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(studentProfiles.id, st.id))
        .returning();

      const enrolledClassIds = await resolveEnrolledClassIds(params.workspaceId, u.id);
      return {
        user: {
          id: u.id,
          workspaceId: u.workspaceId,
          role: 'student',
          username: u.username,
          email: u.email,
          displayName: u.displayName,
          passwordHash: u.passwordHash,
          mfaEnabled: u.mfaEnabled,
          mfaSecretEnc: u.mfaSecretEnc,
          mfaSecretIv: u.mfaSecretIv,
          enrolledClassIds,
        },
        student: {
          id: updatedSt.id,
          workspaceId: updatedSt.workspaceId,
          userId: updatedSt.userId,
          studentCode: updatedSt.studentCode,
          fullName: updatedSt.fullName,
          email: params.email ?? null,
          guardianName: updatedSt.guardianName,
          guardianContact: updatedSt.guardianContact,
          isMinor: updatedSt.isMinor,
          accountStatus: updatedSt.accountStatus as StoredStudentProfile['accountStatus'],
          activationTokenHash: updatedSt.activationTokenHash,
          activationExpiresAt: updatedSt.activationExpiresAt,
          deletedAt: updatedSt.deletedAt,
          deletedBy: updatedSt.deletedBy,
          purgeAt: updatedSt.purgeAt,
          createdAt: updatedSt.createdAt,
          updatedAt: updatedSt.updatedAt,
        },
      };
    },

    async listAccessibleAnnouncements(params) {
      const rows = await db
        .select()
        .from(announcements)
        .where(and(eq(announcements.workspaceId, params.workspaceId), activeOnly(announcements.deletedAt)))
        .orderBy(desc(announcements.createdAt));
      const enrolled = new Set(params.enrolledClassIds);
      return rows
        .filter((a) => {
          if (params.classId && a.classId !== params.classId) return false;
          if (params.role === 'owner') return true;
          return a.classId === null || enrolled.has(a.classId);
        })
        .map((a) => ({
          id: a.id,
          workspaceId: a.workspaceId,
          classId: a.classId,
          title: a.title,
          body: a.body,
          deletedAt: a.deletedAt,
          createdAt: a.createdAt,
        }));
    },

    async createAnnouncement(params) {
      const [a] = await db.insert(announcements).values(params).returning();
      return {
        id: a.id,
        workspaceId: a.workspaceId,
        classId: a.classId,
        title: a.title,
        body: a.body,
        deletedAt: a.deletedAt,
        createdAt: a.createdAt,
      };
    },

    async updateAnnouncement(workspaceId, announcementId, patch) {
      const [a] = await db
        .update(announcements)
        .set({
          ...(patch.classId !== undefined ? { classId: patch.classId } : {}),
          ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
          ...(patch.body !== undefined ? { body: patch.body.trim() } : {}),
        })
        .where(and(eq(announcements.workspaceId, workspaceId), eq(announcements.id, announcementId), activeOnly(announcements.deletedAt)))
        .returning();
      if (!a) return null;
      return {
        id: a.id,
        workspaceId: a.workspaceId,
        classId: a.classId,
        title: a.title,
        body: a.body,
        deletedAt: a.deletedAt,
        createdAt: a.createdAt,
      };
    },

    async softDeleteAnnouncement(workspaceId, announcementId) {
      const [a] = await db
        .update(announcements)
        .set({ deletedAt: new Date() })
        .where(and(eq(announcements.workspaceId, workspaceId), eq(announcements.id, announcementId), activeOnly(announcements.deletedAt)))
        .returning();
      return Boolean(a);
    },

    async listActiveForms(workspaceId) {
      const rows = await db
        .select()
        .from(forms)
        .where(and(eq(forms.workspaceId, workspaceId), activeOnly(forms.deletedAt)))
        .orderBy(desc(forms.updatedAt));
      return rows.map((f) => ({
        id: f.id,
        workspaceId: f.workspaceId,
        folderId: f.folderId ?? null,
        title: f.title,
        purpose: f.purpose as StoredForm['purpose'],
        schemaJson: f.schemaJson as FormSchemaDef,
        maxSubmissions: f.maxSubmissions,
        status: f.status as StoredForm['status'],
        deletedAt: f.deletedAt,
        purgeAt: f.purgeAt,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      }));
    },

    async getActiveFormById(workspaceId, formId) {
      const [f] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.workspaceId, workspaceId), eq(forms.id, formId), activeOnly(forms.deletedAt)))
        .limit(1);
      if (!f) return null;
      return {
        id: f.id,
        workspaceId: f.workspaceId,
        folderId: f.folderId ?? null,
        title: f.title,
        purpose: f.purpose as StoredForm['purpose'],
        schemaJson: f.schemaJson as FormSchemaDef,
        maxSubmissions: f.maxSubmissions,
        status: f.status as StoredForm['status'],
        deletedAt: f.deletedAt,
        purgeAt: f.purgeAt,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      };
    },

    async createForm(params) {
      const [f] = await db
        .insert(forms)
        .values({
          workspaceId: params.workspaceId,
          folderId: params.folderId ?? null,
          title: params.title,
          purpose: params.purpose,
          schemaJson: params.schemaJson,
          maxSubmissions: params.maxSubmissions,
          status: params.status,
        })
        .returning();
      return {
        id: f.id,
        workspaceId: f.workspaceId,
        folderId: f.folderId ?? null,
        title: f.title,
        purpose: f.purpose as StoredForm['purpose'],
        schemaJson: f.schemaJson as FormSchemaDef,
        maxSubmissions: f.maxSubmissions,
        status: f.status as StoredForm['status'],
        deletedAt: f.deletedAt,
        purgeAt: f.purgeAt,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      };
    },

    async updateForm(workspaceId, formId, patch) {
      const [f] = await db
        .update(forms)
        .set({
          ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.purpose !== undefined ? { purpose: patch.purpose } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.maxSubmissions !== undefined ? { maxSubmissions: patch.maxSubmissions } : {}),
          ...(patch.schemaJson !== undefined ? { schemaJson: patch.schemaJson } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(forms.workspaceId, workspaceId), eq(forms.id, formId), activeOnly(forms.deletedAt)))
        .returning();
      if (!f) return null;
      return {
        id: f.id,
        workspaceId: f.workspaceId,
        folderId: f.folderId ?? null,
        title: f.title,
        purpose: f.purpose as StoredForm['purpose'],
        schemaJson: f.schemaJson as FormSchemaDef,
        maxSubmissions: f.maxSubmissions,
        status: f.status as StoredForm['status'],
        deletedAt: f.deletedAt,
        purgeAt: f.purgeAt,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      };
    },

    async softDeleteForm(params) {
      const now = new Date();
      const [f] = await db
        .update(forms)
        .set({ deletedAt: now, purgeAt: params.purgeAt, updatedAt: now })
        .where(and(eq(forms.workspaceId, params.workspaceId), eq(forms.id, params.formId), activeOnly(forms.deletedAt)))
        .returning();
      if (!f) return null;
      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'form',
          entityId: f.id,
          entityTitleSnapshot: f.title,
          originalLocation: 'Formulir',
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();
      return {
        form: {
          id: f.id,
          workspaceId: f.workspaceId,
          folderId: f.folderId ?? null,
          title: f.title,
          purpose: f.purpose as StoredForm['purpose'],
          schemaJson: f.schemaJson as FormSchemaDef,
          maxSubmissions: f.maxSubmissions,
          status: f.status as StoredForm['status'],
          deletedAt: f.deletedAt,
          purgeAt: f.purgeAt,
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
        },
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'form',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async listFormSubmissions(workspaceId, formId) {
      const rows = await db
        .select()
        .from(formSubmissions)
        .where(
          and(
            eq(formSubmissions.workspaceId, workspaceId),
            eq(formSubmissions.formId, formId),
            activeOnly(formSubmissions.deletedAt)
          )
        )
        .orderBy(desc(formSubmissions.createdAt));
      return rows.map((s) => ({
        id: s.id,
        workspaceId: s.workspaceId,
        formId: s.formId,
        answersJson: s.answersJson as Record<string, unknown>,
        consentMeta: s.consentMeta ?? null,
        provisionedStudentId: s.provisionedStudentId,
        approvalStatus: s.approvalStatus as StoredFormSubmission['approvalStatus'],
        deletedAt: s.deletedAt,
        createdAt: s.createdAt,
      }));
    },

    async countFormSubmissions(workspaceId, formId) {
      const rows = await db
        .select({ id: formSubmissions.id })
        .from(formSubmissions)
        .where(
          and(
            eq(formSubmissions.workspaceId, workspaceId),
            eq(formSubmissions.formId, formId),
            activeOnly(formSubmissions.deletedAt)
          )
        );
      return rows.length;
    },

    async createFormSubmission(params) {
      const [s] = await db
        .insert(formSubmissions)
        .values({
          workspaceId: params.workspaceId,
          formId: params.formId,
          answersJson: params.answersJson,
          consentMeta: params.consentMeta,
        })
        .returning();
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        formId: s.formId,
        answersJson: s.answersJson as Record<string, unknown>,
        consentMeta: s.consentMeta ?? null,
        provisionedStudentId: s.provisionedStudentId,
        approvalStatus: s.approvalStatus as StoredFormSubmission['approvalStatus'],
        deletedAt: s.deletedAt,
        createdAt: s.createdAt,
      };
    },

    async getFormSubmissionById(workspaceId, formId, subId) {
      const [s] = await db
        .select()
        .from(formSubmissions)
        .where(
          and(
            eq(formSubmissions.workspaceId, workspaceId),
            eq(formSubmissions.formId, formId),
            eq(formSubmissions.id, subId),
            activeOnly(formSubmissions.deletedAt)
          )
        )
        .limit(1);
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        formId: s.formId,
        answersJson: s.answersJson as Record<string, unknown>,
        consentMeta: s.consentMeta ?? null,
        provisionedStudentId: s.provisionedStudentId,
        approvalStatus: s.approvalStatus as StoredFormSubmission['approvalStatus'],
        deletedAt: s.deletedAt,
        createdAt: s.createdAt,
      };
    },

    async updateFormSubmissionStatus(workspaceId, subId, params) {
      const [s] = await db
        .update(formSubmissions)
        .set({
          approvalStatus: params.approvalStatus,
          ...(params.provisionedStudentId !== undefined ? { provisionedStudentId: params.provisionedStudentId } : {}),
        })
        .where(and(eq(formSubmissions.workspaceId, workspaceId), eq(formSubmissions.id, subId)))
        .returning();
      if (!s) return null;
      return {
        id: s.id,
        workspaceId: s.workspaceId,
        formId: s.formId,
        answersJson: s.answersJson as Record<string, unknown>,
        consentMeta: s.consentMeta ?? null,
        provisionedStudentId: s.provisionedStudentId,
        approvalStatus: s.approvalStatus as StoredFormSubmission['approvalStatus'],
        deletedAt: s.deletedAt,
        createdAt: s.createdAt,
      };
    },

    // === Phase 3: Curriculum, Templates & Branded RPM Engine ===

    async listActiveCurriculum(workspaceId, filters) {
      const rows = await db
        .select()
        .from(curriculumItems)
        .where(and(eq(curriculumItems.workspaceId, workspaceId), activeOnly(curriculumItems.deletedAt)))
        .orderBy(desc(curriculumItems.updatedAt));

      return rows
        .filter((r) => {
          if (filters?.gradeLevel && r.gradeLevel !== filters.gradeLevel) return false;
          if (filters?.semester && r.semester !== filters.semester) return false;
          if (filters?.subject && r.subject.toLowerCase() !== filters.subject.toLowerCase()) return false;
          return true;
        })
        .map((r): StoredCurriculumItem => ({
          id: r.id,
          workspaceId: r.workspaceId,
          subject: r.subject,
          phase: r.phase,
          gradeLevel: r.gradeLevel as '7' | '8' | '9',
          semester: r.semester as '1' | '2',
          topic: r.topic,
          cpText: r.cpText,
          tpList: [...(r.tpListJson ?? [])],
          linkedMaterialIds: [...(r.linkedMaterialIdsJson ?? [])],
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }));
    },

    async getActiveCurriculumById(workspaceId, itemId) {
      const [r] = await db
        .select()
        .from(curriculumItems)
        .where(
          and(
            eq(curriculumItems.workspaceId, workspaceId),
            eq(curriculumItems.id, itemId),
            activeOnly(curriculumItems.deletedAt)
          )
        )
        .limit(1);
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        subject: r.subject,
        phase: r.phase,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        semester: r.semester as '1' | '2',
        topic: r.topic,
        cpText: r.cpText,
        tpList: [...(r.tpListJson ?? [])],
        linkedMaterialIds: [...(r.linkedMaterialIdsJson ?? [])],
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async createCurriculumItem(params) {
      const [r] = await db
        .insert(curriculumItems)
        .values({
          workspaceId: params.workspaceId,
          subject: params.subject,
          phase: params.phase,
          gradeLevel: params.gradeLevel,
          semester: params.semester,
          topic: params.topic,
          cpText: params.cpText,
          tpListJson: params.tpList,
          linkedMaterialIdsJson: params.linkedMaterialIds,
        })
        .returning();
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        subject: r.subject,
        phase: r.phase,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        semester: r.semester as '1' | '2',
        topic: r.topic,
        cpText: r.cpText,
        tpList: [...(r.tpListJson ?? [])],
        linkedMaterialIds: [...(r.linkedMaterialIdsJson ?? [])],
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async updateCurriculumItem(workspaceId, itemId, patch) {
      const existing = await this.getActiveCurriculumById(workspaceId, itemId);
      if (!existing) return null;
      const updateSet: Record<string, unknown> = { updatedAt: new Date() };
      if (patch.subject !== undefined) updateSet.subject = patch.subject.trim();
      if (patch.phase !== undefined) updateSet.phase = patch.phase.trim();
      if (patch.gradeLevel !== undefined) updateSet.gradeLevel = patch.gradeLevel;
      if (patch.semester !== undefined) updateSet.semester = patch.semester;
      if (patch.topic !== undefined) updateSet.topic = patch.topic.trim();
      if (patch.cpText !== undefined) updateSet.cpText = patch.cpText.trim();
      if (patch.tpList !== undefined) updateSet.tpListJson = patch.tpList;
      if (patch.linkedMaterialIds !== undefined) updateSet.linkedMaterialIdsJson = patch.linkedMaterialIds;

      const [r] = await db
        .update(curriculumItems)
        .set(updateSet)
        .where(
          and(
            eq(curriculumItems.workspaceId, workspaceId),
            eq(curriculumItems.id, itemId),
            activeOnly(curriculumItems.deletedAt)
          )
        )
        .returning();
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        subject: r.subject,
        phase: r.phase,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        semester: r.semester as '1' | '2',
        topic: r.topic,
        cpText: r.cpText,
        tpList: [...(r.tpListJson ?? [])],
        linkedMaterialIds: [...(r.linkedMaterialIdsJson ?? [])],
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },

    async softDeleteCurriculumItem(params) {
      const existing = await this.getActiveCurriculumById(params.workspaceId, params.itemId);
      if (!existing) return null;
      const now = new Date();
      const [row] = await db
        .update(curriculumItems)
        .set({ deletedAt: now, purgeAt: params.purgeAt, updatedAt: now })
        .where(eq(curriculumItems.id, params.itemId))
        .returning();
      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'curriculum',
          entityId: row.id,
          entityTitleSnapshot: `${row.topic} (Kelas ${row.gradeLevel})`,
          originalLocation: `Kurikulum ${row.phase}`,
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();
      return {
        item: {
          ...existing,
          deletedAt: row.deletedAt,
          purgeAt: row.purgeAt,
          updatedAt: row.updatedAt,
        },
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'curriculum',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async listRpmTemplates(workspaceId) {
      const rows = await db
        .select()
        .from(rpmTemplates)
        .where(eq(rpmTemplates.workspaceId, workspaceId))
        .orderBy(desc(rpmTemplates.updatedAt));
      return rows.map((r): StoredRpmTemplate => ({
        id: r.id,
        workspaceId: r.workspaceId,
        name: r.name,
        standardType: r.standardType as RpmStandardType,
        description: r.description,
        defaultContent: r.defaultContentJson as RpmContent,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    },

    async createRpmTemplate(params) {
      const [r] = await db
        .insert(rpmTemplates)
        .values({
          workspaceId: params.workspaceId,
          name: params.name,
          standardType: params.standardType,
          description: params.description,
          defaultContentJson: params.defaultContent,
        })
        .returning();
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        name: r.name,
        standardType: r.standardType as RpmStandardType,
        description: r.description,
        defaultContent: r.defaultContentJson as RpmContent,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },

    async updateRpmTemplate(workspaceId, templateId, patch) {
      const updateSet: Record<string, unknown> = { updatedAt: new Date() };
      if (patch.name !== undefined) updateSet.name = patch.name.trim();
      if (patch.standardType !== undefined) updateSet.standardType = patch.standardType;
      if (patch.description !== undefined) updateSet.description = patch.description.trim();
      if (patch.defaultContent !== undefined) updateSet.defaultContentJson = patch.defaultContent;

      const [r] = await db
        .update(rpmTemplates)
        .set(updateSet)
        .where(and(eq(rpmTemplates.workspaceId, workspaceId), eq(rpmTemplates.id, templateId)))
        .returning();
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        name: r.name,
        standardType: r.standardType as RpmStandardType,
        description: r.description,
        defaultContent: r.defaultContentJson as RpmContent,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },

    async deleteRpmTemplate(workspaceId, templateId) {
      const rows = await db
        .delete(rpmTemplates)
        .where(and(eq(rpmTemplates.workspaceId, workspaceId), eq(rpmTemplates.id, templateId)))
        .returning();
      return rows.length > 0;
    },


    async listActiveRpms(workspaceId, filters) {
      const rows = await db
        .select()
        .from(rpmDocuments)
        .where(and(eq(rpmDocuments.workspaceId, workspaceId), activeOnly(rpmDocuments.deletedAt)))
        .orderBy(desc(rpmDocuments.updatedAt));

      const needle = filters?.q?.trim().toLowerCase() ?? '';
      return rows
        .map((r): StoredRpmDocument => ({
          id: r.id,
          workspaceId: r.workspaceId,
          folderId: r.folderId ?? null,
          title: r.title,
          subject: r.subject,
          gradeLevel: r.gradeLevel as '7' | '8' | '9',
          semester: r.semester as '1' | '2',
          standardType: r.standardType as RpmStandardType,
          currentVersionNumber: r.currentVersionNumber,
          content: r.contentJson as RpmContent,
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        }))
        .filter((r) => {
          if (filters?.gradeLevel && r.gradeLevel !== filters.gradeLevel) return false;
          if (filters?.semester && r.semester !== filters.semester) return false;
          if (filters?.standardType && r.standardType !== filters.standardType) return false;
          if (needle) {
            const hay = `${r.title} ${r.subject} ${r.content.topic ?? ''} ${r.content.cpText ?? ''}`.toLowerCase();
            if (!hay.includes(needle)) return false;
          }
          return true;
        });
    },

    async getActiveRpmById(workspaceId, rpmId) {
      const [r] = await db
        .select()
        .from(rpmDocuments)
        .where(
          and(
            eq(rpmDocuments.workspaceId, workspaceId),
            eq(rpmDocuments.id, rpmId),
            activeOnly(rpmDocuments.deletedAt)
          )
        )
        .limit(1);
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        folderId: r.folderId ?? null,
        title: r.title,
        subject: r.subject,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        semester: r.semester as '1' | '2',
        standardType: r.standardType as RpmStandardType,
        currentVersionNumber: r.currentVersionNumber,
        content: r.contentJson as RpmContent,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async createRpmDocument(params) {
      const [r] = await db
        .insert(rpmDocuments)
        .values({
          workspaceId: params.workspaceId,
          folderId: params.folderId ?? null,
          title: params.title,
          subject: params.subject,
          gradeLevel: params.gradeLevel,
          semester: params.semester,
          standardType: params.standardType,
          currentVersionNumber: 1,
          contentJson: params.content,
        })
        .returning();

      const [v] = await db
        .insert(rpmVersions)
        .values({
          workspaceId: params.workspaceId,
          rpmDocumentId: r.id,
          versionNumber: 1,
          titleSnapshot: r.title,
          contentJson: r.contentJson,
          changeSummary: params.changeSummary,
          createdBy: params.createdBy,
        })
        .returning();

      return {
        rpm: {
          id: r.id,
          workspaceId: r.workspaceId,
          folderId: r.folderId ?? null,
          title: r.title,
          subject: r.subject,
          gradeLevel: r.gradeLevel as '7' | '8' | '9',
          semester: r.semester as '1' | '2',
          standardType: r.standardType as RpmStandardType,
          currentVersionNumber: r.currentVersionNumber,
          content: r.contentJson as RpmContent,
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        },
        version: {
          id: v.id,
          workspaceId: v.workspaceId,
          rpmDocumentId: v.rpmDocumentId,
          versionNumber: v.versionNumber,
          titleSnapshot: v.titleSnapshot,
          content: v.contentJson as RpmContent,
          changeSummary: v.changeSummary,
          createdBy: v.createdBy,
          createdAt: v.createdAt,
        },
      };
    },

    async updateRpmDocument(params) {
      const existing = await this.getActiveRpmById(params.workspaceId, params.rpmId);
      if (!existing) return null;

      const nextVer = existing.currentVersionNumber + 1;
      const now = new Date();
      const [r] = await db
        .update(rpmDocuments)
        .set({
          folderId: params.folderId !== undefined ? params.folderId : existing.folderId,
          title: params.title ?? existing.title,
          subject: params.subject ?? existing.subject,
          gradeLevel: params.gradeLevel ?? existing.gradeLevel,
          semester: params.semester ?? existing.semester,
          standardType: params.standardType ?? existing.standardType,
          currentVersionNumber: nextVer,
          contentJson: params.content ?? existing.content,
          updatedAt: now,
        })
        .where(eq(rpmDocuments.id, existing.id))
        .returning();

      const [v] = await db
        .insert(rpmVersions)
        .values({
          workspaceId: params.workspaceId,
          rpmDocumentId: r.id,
          versionNumber: nextVer,
          titleSnapshot: r.title,
          contentJson: r.contentJson,
          changeSummary: params.changeSummary,
          createdBy: params.updatedBy,
        })
        .returning();

      return {
        rpm: {
          id: r.id,
          workspaceId: r.workspaceId,
          folderId: r.folderId ?? null,
          title: r.title,
          subject: r.subject,
          gradeLevel: r.gradeLevel as '7' | '8' | '9',
          semester: r.semester as '1' | '2',
          standardType: r.standardType as RpmStandardType,
          currentVersionNumber: r.currentVersionNumber,
          content: r.contentJson as RpmContent,
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        },
        version: {
          id: v.id,
          workspaceId: v.workspaceId,
          rpmDocumentId: v.rpmDocumentId,
          versionNumber: v.versionNumber,
          titleSnapshot: v.titleSnapshot,
          content: v.contentJson as RpmContent,
          changeSummary: v.changeSummary,
          createdBy: v.createdBy,
          createdAt: v.createdAt,
        },
      };
    },

    async moveRpmDocument(workspaceId, rpmId, folderId) {
      const [r] = await db
        .update(rpmDocuments)
        .set({ folderId, updatedAt: new Date() })
        .where(and(eq(rpmDocuments.workspaceId, workspaceId), eq(rpmDocuments.id, rpmId), activeOnly(rpmDocuments.deletedAt)))
        .returning();
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        folderId: r.folderId ?? null,
        title: r.title,
        subject: r.subject,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        semester: r.semester as '1' | '2',
        standardType: r.standardType as RpmStandardType,
        currentVersionNumber: r.currentVersionNumber,
        content: r.contentJson as RpmContent,
        deletedAt: r.deletedAt,
        purgeAt: r.purgeAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },


    async duplicateRpmDocument(params) {
      const source = await this.getActiveRpmById(params.workspaceId, params.sourceRpmId);
      if (!source) return null;

      const nextGrade = params.gradeLevel ?? source.gradeLevel;
      const nextSemester = params.semester ?? source.semester;
      const nextContent: RpmContent = structuredClone(source.content);
      nextContent.semester = nextSemester;
      if (params.className) nextContent.className = params.className.trim();

      const nextTitle =
        params.title?.trim() ||
        `${source.title} (Salinan ${params.className?.trim() || `Kelas ${nextGrade}`})`;

      return this.createRpmDocument({
        workspaceId: params.workspaceId,
        title: nextTitle,
        subject: source.subject,
        gradeLevel: nextGrade,
        semester: nextSemester,
        standardType: source.standardType,
        content: nextContent,
        changeSummary: `Duplikasi dari RPM v${source.currentVersionNumber}`,
        createdBy: params.createdBy,
      });
    },

    async softDeleteRpmDocument(params) {
      const existing = await this.getActiveRpmById(params.workspaceId, params.rpmId);
      if (!existing) return null;
      const now = new Date();
      const [r] = await db
        .update(rpmDocuments)
        .set({ deletedAt: now, purgeAt: params.purgeAt, updatedAt: now })
        .where(eq(rpmDocuments.id, existing.id))
        .returning();
      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'rpm',
          entityId: r.id,
          entityTitleSnapshot: r.title,
          originalLocation: `Kurikulum & RPM (Kelas ${r.gradeLevel})`,
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();

      return {
        rpm: {
          ...existing,
          deletedAt: r.deletedAt,
          purgeAt: r.purgeAt,
          updatedAt: r.updatedAt,
        },
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'rpm',
          entityId: rec.entityId,
          entityTitleSnapshot: rec.entityTitleSnapshot,
          originalLocation: rec.originalLocation,
          deletionOrigin: rec.deletionOrigin,
          deletedBy: rec.deletedBy,
          deletedAt: rec.deletedAt,
          purgeAt: rec.purgeAt,
          restoredAt: rec.restoredAt,
          purgedAt: rec.purgedAt,
        },
      };
    },

    async listRpmVersions(workspaceId, rpmId) {
      const rows = await db
        .select()
        .from(rpmVersions)
        .where(and(eq(rpmVersions.workspaceId, workspaceId), eq(rpmVersions.rpmDocumentId, rpmId)))
        .orderBy(desc(rpmVersions.versionNumber));
      return rows.map((v): StoredRpmVersion => ({
        id: v.id,
        workspaceId: v.workspaceId,
        rpmDocumentId: v.rpmDocumentId,
        versionNumber: v.versionNumber,
        titleSnapshot: v.titleSnapshot,
        content: v.contentJson as RpmContent,
        changeSummary: v.changeSummary,
        createdBy: v.createdBy,
        createdAt: v.createdAt,
      }));
    },

    async restoreRpmVersion(params) {
      const versions = await this.listRpmVersions(params.workspaceId, params.rpmId);
      const targetVer = versions.find((v) => v.versionNumber === params.versionNumber);
      if (!targetVer) return null;

      return this.updateRpmDocument({
        workspaceId: params.workspaceId,
        rpmId: params.rpmId,
        title: targetVer.titleSnapshot,
        content: targetVer.content,
        changeSummary: `Dipulihkan dari versi v${targetVer.versionNumber}`,
        updatedBy: params.actorId,
      });
    },

    async listAcademicCalendars(workspaceId) {
      const rows = await db
        .select()
        .from(academicCalendars)
        .where(eq(academicCalendars.workspaceId, workspaceId))
        .orderBy(desc(academicCalendars.updatedAt));
      return rows.map((r): StoredAcademicCalendar => ({
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId ?? null,
        title: r.title,
        schoolName: r.schoolName,
        subject: r.subject,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        meetingsPerWeek: r.meetingsPerWeek,
        meetingDays: (r.meetingDaysJson ?? ['mon', 'thu']) as CalendarWeekday[],
        semester1Start: r.semester1Start,
        semester1End: r.semester1End,
        semester2Start: r.semester2Start,
        semester2End: r.semester2End,
        referenceFileId: r.referenceFileId ?? null,
        referenceFileName: r.referenceFileName ?? null,
        referenceFileMime: r.referenceFileMime ?? null,
        referenceExcerpt: r.referenceExcerpt ?? '',
        events: (r.eventsJson as CalendarEvent[]) ?? [],
        scheduleEntries: (r.scheduleEntriesJson as CalendarMeetingSlot[]) ?? [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    },

    async getAcademicCalendarById(workspaceId, calendarId) {
      const [r] = await db
        .select()
        .from(academicCalendars)
        .where(and(eq(academicCalendars.workspaceId, workspaceId), eq(academicCalendars.id, calendarId)))
        .limit(1);
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId ?? null,
        title: r.title,
        schoolName: r.schoolName,
        subject: r.subject,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        meetingsPerWeek: r.meetingsPerWeek,
        meetingDays: (r.meetingDaysJson ?? ['mon', 'thu']) as CalendarWeekday[],
        semester1Start: r.semester1Start,
        semester1End: r.semester1End,
        semester2Start: r.semester2Start,
        semester2End: r.semester2End,
        referenceFileId: r.referenceFileId ?? null,
        referenceFileName: r.referenceFileName ?? null,
        referenceFileMime: r.referenceFileMime ?? null,
        referenceExcerpt: r.referenceExcerpt ?? '',
        events: (r.eventsJson as CalendarEvent[]) ?? [],
        scheduleEntries: (r.scheduleEntriesJson as CalendarMeetingSlot[]) ?? [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },

    async createAcademicCalendar(params) {
      const [r] = await db
        .insert(academicCalendars)
        .values({
          workspaceId: params.workspaceId,
          academicYearId: params.academicYearId,
          title: params.title.trim(),
          schoolName: params.schoolName.trim(),
          subject: params.subject.trim(),
          gradeLevel: params.gradeLevel,
          meetingsPerWeek: params.meetingsPerWeek,
          meetingDaysJson: params.meetingDays,
          semester1Start: params.semester1Start,
          semester1End: params.semester1End,
          semester2Start: params.semester2Start,
          semester2End: params.semester2End,
          referenceFileId: params.referenceFileId,
          referenceFileName: params.referenceFileName,
          referenceFileMime: params.referenceFileMime,
          referenceExcerpt: params.referenceExcerpt,
          eventsJson: params.events,
          scheduleEntriesJson: params.scheduleEntries,
        })
        .returning();
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId ?? null,
        title: r.title,
        schoolName: r.schoolName,
        subject: r.subject,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        meetingsPerWeek: r.meetingsPerWeek,
        meetingDays: (r.meetingDaysJson ?? ['mon', 'thu']) as CalendarWeekday[],
        semester1Start: r.semester1Start,
        semester1End: r.semester1End,
        semester2Start: r.semester2Start,
        semester2End: r.semester2End,
        referenceFileId: r.referenceFileId ?? null,
        referenceFileName: r.referenceFileName ?? null,
        referenceFileMime: r.referenceFileMime ?? null,
        referenceExcerpt: r.referenceExcerpt ?? '',
        events: (r.eventsJson as CalendarEvent[]) ?? [],
        scheduleEntries: (r.scheduleEntriesJson as CalendarMeetingSlot[]) ?? [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },

    async updateAcademicCalendar(workspaceId, calendarId, patch) {
      const updateSet: Record<string, unknown> = { updatedAt: new Date() };
      if (patch.academicYearId !== undefined) updateSet.academicYearId = patch.academicYearId;
      if (patch.title !== undefined) updateSet.title = patch.title.trim();
      if (patch.schoolName !== undefined) updateSet.schoolName = patch.schoolName.trim();
      if (patch.subject !== undefined) updateSet.subject = patch.subject.trim();
      if (patch.gradeLevel !== undefined) updateSet.gradeLevel = patch.gradeLevel;
      if (patch.meetingsPerWeek !== undefined) updateSet.meetingsPerWeek = patch.meetingsPerWeek;
      if (patch.meetingDays !== undefined) updateSet.meetingDaysJson = patch.meetingDays;
      if (patch.semester1Start !== undefined) updateSet.semester1Start = patch.semester1Start;
      if (patch.semester1End !== undefined) updateSet.semester1End = patch.semester1End;
      if (patch.semester2Start !== undefined) updateSet.semester2Start = patch.semester2Start;
      if (patch.semester2End !== undefined) updateSet.semester2End = patch.semester2End;
      if (patch.referenceFileId !== undefined) updateSet.referenceFileId = patch.referenceFileId;
      if (patch.referenceFileName !== undefined) updateSet.referenceFileName = patch.referenceFileName;
      if (patch.referenceFileMime !== undefined) updateSet.referenceFileMime = patch.referenceFileMime;
      if (patch.referenceExcerpt !== undefined) updateSet.referenceExcerpt = patch.referenceExcerpt;
      if (patch.events !== undefined) updateSet.eventsJson = patch.events;
      if (patch.scheduleEntries !== undefined) updateSet.scheduleEntriesJson = patch.scheduleEntries;

      const [r] = await db
        .update(academicCalendars)
        .set(updateSet)
        .where(and(eq(academicCalendars.workspaceId, workspaceId), eq(academicCalendars.id, calendarId)))
        .returning();
      if (!r) return null;
      return {
        id: r.id,
        workspaceId: r.workspaceId,
        academicYearId: r.academicYearId ?? null,
        title: r.title,
        schoolName: r.schoolName,
        subject: r.subject,
        gradeLevel: r.gradeLevel as '7' | '8' | '9',
        meetingsPerWeek: r.meetingsPerWeek,
        meetingDays: (r.meetingDaysJson ?? ['mon', 'thu']) as CalendarWeekday[],
        semester1Start: r.semester1Start,
        semester1End: r.semester1End,
        semester2Start: r.semester2Start,
        semester2End: r.semester2End,
        referenceFileId: r.referenceFileId ?? null,
        referenceFileName: r.referenceFileName ?? null,
        referenceFileMime: r.referenceFileMime ?? null,
        referenceExcerpt: r.referenceExcerpt ?? '',
        events: (r.eventsJson as CalendarEvent[]) ?? [],
        scheduleEntries: (r.scheduleEntriesJson as CalendarMeetingSlot[]) ?? [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    },

    async deleteAcademicCalendar(workspaceId, calendarId) {
      const rows = await db
        .delete(academicCalendars)
        .where(and(eq(academicCalendars.workspaceId, workspaceId), eq(academicCalendars.id, calendarId)))
        .returning();
      return rows.length > 0;
    },

    async close() {
      await sqlClient.end({ timeout: 5 });
    },

    ...phase4,

    async listAiProviderConfigs(workspaceId) {
      const rows = await db
        .select()
        .from(aiProviderConfigs)
        .where(eq(aiProviderConfigs.workspaceId, workspaceId))
        .orderBy(desc(aiProviderConfigs.createdAt));
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        provider: r.provider as StoredAiProviderConfig['provider'],
        apiKeyCiphertext: r.apiKeyCiphertext,
        apiKeyIv: r.apiKeyIv,
        apiKeyLast4: r.apiKeyLast4,
        dailyBudgetUsd: Number(r.dailyBudgetUsd),
        monthlyBudgetUsd: Number(r.monthlyBudgetUsd),
        createdAt: r.createdAt,
      }));
    },

    async upsertAiProviderConfig(params) {
      const [existing] = await db
        .select()
        .from(aiProviderConfigs)
        .where(
          and(
            eq(aiProviderConfigs.workspaceId, params.workspaceId),
            eq(aiProviderConfigs.provider, params.provider)
          )
        )
        .limit(1);

      const now = new Date();
      if (existing) {
        const [updated] = await db
          .update(aiProviderConfigs)
          .set({
            apiKeyCiphertext: params.apiKeyCiphertext,
            apiKeyIv: params.apiKeyIv,
            apiKeyLast4: params.apiKeyLast4,
            dailyBudgetUsd: params.dailyBudgetUsd.toFixed(2),
            monthlyBudgetUsd: params.monthlyBudgetUsd.toFixed(2),
            createdAt: now,
          })
          .where(eq(aiProviderConfigs.id, existing.id))
          .returning();
        return {
          id: updated.id,
          workspaceId: updated.workspaceId,
          provider: updated.provider as StoredAiProviderConfig['provider'],
          apiKeyCiphertext: updated.apiKeyCiphertext,
          apiKeyIv: updated.apiKeyIv,
          apiKeyLast4: updated.apiKeyLast4,
          dailyBudgetUsd: Number(updated.dailyBudgetUsd),
          monthlyBudgetUsd: Number(updated.monthlyBudgetUsd),
          createdAt: updated.createdAt,
        };
      }

      const [inserted] = await db
        .insert(aiProviderConfigs)
        .values({
          workspaceId: params.workspaceId,
          provider: params.provider,
          apiKeyCiphertext: params.apiKeyCiphertext,
          apiKeyIv: params.apiKeyIv,
          apiKeyLast4: params.apiKeyLast4,
          dailyBudgetUsd: params.dailyBudgetUsd.toFixed(2),
          monthlyBudgetUsd: params.monthlyBudgetUsd.toFixed(2),
          createdAt: now,
        })
        .returning();
      return {
        id: inserted.id,
        workspaceId: inserted.workspaceId,
        provider: inserted.provider as StoredAiProviderConfig['provider'],
        apiKeyCiphertext: inserted.apiKeyCiphertext,
        apiKeyIv: inserted.apiKeyIv,
        apiKeyLast4: inserted.apiKeyLast4,
        dailyBudgetUsd: Number(inserted.dailyBudgetUsd),
        monthlyBudgetUsd: Number(inserted.monthlyBudgetUsd),
        createdAt: inserted.createdAt,
      };
    },

    async deleteAiProviderConfig(workspaceId, providerId) {
      const rows = await db
        .delete(aiProviderConfigs)
        .where(and(eq(aiProviderConfigs.workspaceId, workspaceId), eq(aiProviderConfigs.id, providerId)))
        .returning();
      return rows.length > 0;
    },

    async getSystemSetting<T = unknown>(workspaceId: string, key: string): Promise<T | null> {
      const [row] = await db
        .select()
        .from(systemSettings)
        .where(and(eq(systemSettings.workspaceId, workspaceId), eq(systemSettings.key, key)))
        .limit(1);
      return (row?.valueJson as T) ?? null;
    },

    async upsertSystemSetting(workspaceId, key, valueJson) {
      const [existing] = await db
        .select({ id: systemSettings.id })
        .from(systemSettings)
        .where(and(eq(systemSettings.workspaceId, workspaceId), eq(systemSettings.key, key)))
        .limit(1);
      if (existing) {
        await db
          .update(systemSettings)
          .set({ valueJson, updatedAt: new Date() })
          .where(eq(systemSettings.id, existing.id));
        return;
      }
      await db.insert(systemSettings).values({
        workspaceId,
        key,
        valueJson,
        updatedAt: new Date(),
      });
    },

    async listWorkspaceIds() {
      const rows = await db.select({ id: workspaces.id }).from(workspaces);
      return rows.map((r) => r.id);
    },

    async listBackupRuns(limit = 20) {
      const rows = await db
        .select()
        .from(backupRuns)
        .orderBy(desc(backupRuns.startedAt))
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
        targetBucket: r.targetBucket,
        objectKey: r.objectKey,
        sha256Checksum: r.sha256Checksum,
        sizeBytes: r.sizeBytes,
        status: r.status as StoredBackupRun['status'],
        restoreVerifiedAt: r.restoreVerifiedAt,
      }));
    },

    async recordBackupRun(params) {
      const now = new Date();
      const [inserted] = await db
        .insert(backupRuns)
        .values({
          startedAt: now,
          completedAt: params.completedAt ?? now,
          targetBucket: params.targetBucket,
          objectKey: params.objectKey,
          sha256Checksum: params.sha256Checksum,
          sizeBytes: params.sizeBytes,
          status: params.status,
          restoreVerifiedAt: params.restoreVerifiedAt ?? null,
        })
        .returning();
      return {
        id: inserted.id,
        startedAt: inserted.startedAt,
        completedAt: inserted.completedAt,
        targetBucket: inserted.targetBucket,
        objectKey: inserted.objectKey,
        sha256Checksum: inserted.sha256Checksum,
        sizeBytes: inserted.sizeBytes,
        status: inserted.status as StoredBackupRun['status'],
        restoreVerifiedAt: inserted.restoreVerifiedAt,
      };
    },

    async getBackupRunById(backupId) {
      const [row] = await db.select().from(backupRuns).where(eq(backupRuns.id, backupId)).limit(1);
      if (!row) return null;
      return {
        id: row.id,
        startedAt: row.startedAt,
        completedAt: row.completedAt,
        targetBucket: row.targetBucket,
        objectKey: row.objectKey,
        sha256Checksum: row.sha256Checksum,
        sizeBytes: row.sizeBytes,
        status: row.status as StoredBackupRun['status'],
        restoreVerifiedAt: row.restoreVerifiedAt,
      };
    },

    async markBackupRestoreVerified(backupId, verifiedAt) {
      const [updated] = await db
        .update(backupRuns)
        .set({ restoreVerifiedAt: verifiedAt })
        .where(eq(backupRuns.id, backupId))
        .returning();
      if (!updated) return null;
      return {
        id: updated.id,
        startedAt: updated.startedAt,
        completedAt: updated.completedAt,
        targetBucket: updated.targetBucket,
        objectKey: updated.objectKey,
        sha256Checksum: updated.sha256Checksum,
        sizeBytes: updated.sizeBytes,
        status: updated.status as StoredBackupRun['status'],
        restoreVerifiedAt: updated.restoreVerifiedAt,
      };
    },
  };
}
