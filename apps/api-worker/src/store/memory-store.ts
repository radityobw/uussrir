import { randomUUID } from 'node:crypto';
import type {
  FolderScope,
  RpmContent,
  RpmStandardType,
} from '@uussrir/validators';
import { createPhase4MemoryStore } from './phase4-memory.js';
import type {
  PurgeOutcome,
  RagChunkCandidate,
  RestoreOutcome,
  StoredAcademicCalendar,
  StoredAcademicYear,
  StoredAiProviderConfig,
  StoredAnnouncement,
  StoredAuditLog,
  StoredBackupRun,
  StoredClass,
  StoredConsent,
  StoredCurriculumItem,
  StoredDeletionRecord,
  StoredEnrollment,
  StoredFile,
  StoredFolder,
  StoredForm,
  StoredFormSubmission,
  StoredMaterial,
  StoredMaterialChunk,
  StoredRpmDocument,
  StoredRpmTemplate,
  StoredRpmVersion,
  StoredSession,
  StoredShareLink,
  StoredStudentProfile,
  StoredUser,
  WorkspaceStore,
} from './types.js';

export interface PersistableMemoryStore extends WorkspaceStore {
  exportSnapshot: () => Record<string, unknown>;
  hydrateSnapshot: (raw: Record<string, unknown>) => void;
}

export function createInMemoryWorkspaceStore(initialUsers: StoredUser[] = []): PersistableMemoryStore {
  const usersMap = new Map(initialUsers.map((u) => [u.id, { ...u }]));
  const sessionsMap = new Map<string, StoredSession>();
  const recoveryCodesMap = new Map<string, Set<string>>();
  const executedJobs = new Set<string>();

  const foldersMap = new Map<string, StoredFolder>();
  const filesMap = new Map<string, StoredFile>();
  const materialsMap = new Map<string, StoredMaterial>();
  const chunksByMaterial = new Map<string, StoredMaterialChunk[]>();
  const shareLinksMap = new Map<string, StoredShareLink>();
  const trashMap = new Map<string, StoredDeletionRecord>();
  const auditLogs: StoredAuditLog[] = [];

  const academicYearsMap = new Map<string, StoredAcademicYear>();
  const classesMap = new Map<string, StoredClass>();
  const studentsMap = new Map<string, StoredStudentProfile>();
  const enrollmentsMap = new Map<string, StoredEnrollment>();
  const consentsMap = new Map<string, StoredConsent>();
  const announcementsMap = new Map<string, StoredAnnouncement>();
  const formsMap = new Map<string, StoredForm>();
  const formSubmissionsMap = new Map<string, StoredFormSubmission>();
  const curriculumMap = new Map<string, StoredCurriculumItem>();
  const rpmTemplatesMap = new Map<string, StoredRpmTemplate>();
  const rpmsMap = new Map<string, StoredRpmDocument>();
  const rpmVersionsMap = new Map<string, StoredRpmVersion>();
  const academicCalendarsMap = new Map<string, StoredAcademicCalendar>();
  const aiProvidersMap = new Map<string, StoredAiProviderConfig>();
  const systemSettingsMap = new Map<string, { workspaceId: string; key: string; valueJson: unknown; updatedAt: Date }>();
  const backupRunsMap = new Map<string, StoredBackupRun>();
  const phase4 = createPhase4MemoryStore({ trashMap });

  function cloneCalendar(cal: StoredAcademicCalendar): StoredAcademicCalendar {
    return {
      ...cal,
      meetingDays: [...cal.meetingDays],
      events: cal.events.map((e) => ({ ...e })),
      scheduleEntries: cal.scheduleEntries.map((s) => ({ ...s })),
    };
  }

  function cloneRpmContent(content: RpmContent): RpmContent {
    return structuredClone(content);
  }

  function cloneRpmDoc(doc: StoredRpmDocument): StoredRpmDocument {
    return {
      ...doc,
      content: cloneRpmContent(doc.content),
    };
  }

  function cloneRpmVersion(ver: StoredRpmVersion): StoredRpmVersion {
    return {
      ...ver,
      content: cloneRpmContent(ver.content),
    };
  }

  function resolveUserWithClasses(u: StoredUser): StoredUser {
    const classSet = new Set(u.enrolledClassIds ?? []);
    if (u.role === 'student') {
      const profile = Array.from(studentsMap.values()).find(
        (s) => s.workspaceId === u.workspaceId && s.userId === u.id && s.deletedAt === null
      );
      if (profile) {
        for (const enr of enrollmentsMap.values()) {
          if (enr.studentId === profile.id && enr.status === 'active' && enr.deletedAt === null) {
            classSet.add(enr.classId);
          }
        }
      }
    }
    return { ...u, enrolledClassIds: Array.from(classSet) };
  }

  function canAccess(
    mat: StoredMaterial,
    params: { role: 'owner' | 'student'; enrolledClassIds: string[] }
  ): boolean {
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
      for (const u of usersMap.values()) {
        if (u.username.toLowerCase() === lower || u.email?.toLowerCase() === lower) {
          return resolveUserWithClasses(u);
        }
      }
      return null;
    },

    async findUserById(id) {
      const u = usersMap.get(id);
      return u ? resolveUserWithClasses(u) : null;
    },

    async updateUserMfa(userId, params) {
      const u = usersMap.get(userId);
      if (u) {
        u.mfaSecretEnc = params.secretEnc;
        u.mfaSecretIv = params.secretIv;
        u.mfaEnabled = params.enabled;
      }
    },

    async updateUserPassword(userId, passwordHash) {
      const u = usersMap.get(userId);
      if (u) {
        u.passwordHash = passwordHash;
      }
    },

    async saveRecoveryCodes(userId, hashes) {
      recoveryCodesMap.set(userId, new Set(hashes));
    },

    async consumeRecoveryCode(userId, codeHash) {
      const set = recoveryCodesMap.get(userId);
      if (!set || !set.has(codeHash)) return false;
      set.delete(codeHash);
      return true;
    },

    async createSession(session) {
      const created: StoredSession = { ...session, id: randomUUID() };
      sessionsMap.set(created.tokenHash, created);
      return created;
    },

    async findSessionByTokenHash(tokenHash) {
      return sessionsMap.get(tokenHash) ?? null;
    },

    async deleteSessionByTokenHash(tokenHash) {
      sessionsMap.delete(tokenHash);
    },

    async deleteSessionsForUser(userId, keepTokenHash) {
      for (const [tokenHash, sess] of sessionsMap.entries()) {
        if (sess.userId === userId && (!keepTokenHash || tokenHash !== keepTokenHash)) {
          sessionsMap.delete(tokenHash);
        }
      }
    },

    async markJobExecuted(jobId) {
      if (executedJobs.has(jobId)) return false;
      executedJobs.add(jobId);
      return true;
    },

    async listActiveFolders(workspaceId, scope) {
      const targetScope: FolderScope = scope ?? 'materials';
      return Array.from(foldersMap.values())
        .filter((f) => f.workspaceId === workspaceId && f.scope === targetScope && f.deletedAt === null)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async getActiveFolder(workspaceId, folderId) {
      const f = foldersMap.get(folderId);
      if (!f || f.workspaceId !== workspaceId || f.deletedAt !== null) return null;
      return f;
    },

    async findActiveFolderByName(workspaceId, parentId, name, scope) {
      const targetScope: FolderScope = scope ?? 'materials';
      const lower = name.trim().toLowerCase();
      for (const f of foldersMap.values()) {
        if (
          f.workspaceId === workspaceId &&
          f.scope === targetScope &&
          f.parentId === parentId &&
          f.deletedAt === null &&
          f.name.trim().toLowerCase() === lower
        ) {
          return f;
        }
      }
      return null;
    },

    async createFolder(params) {
      const folder: StoredFolder = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        scope: params.scope ?? 'materials',
        parentId: params.parentId,
        name: params.name.trim(),
        deletedAt: null,
        purgeAt: null,
        createdAt: new Date(),
      };
      foldersMap.set(folder.id, folder);
      return folder;
    },

    async updateFolder(workspaceId, folderId, patch) {
      const f = foldersMap.get(folderId);
      if (!f || f.workspaceId !== workspaceId || f.deletedAt !== null) return null;
      if (patch.name !== undefined) f.name = patch.name.trim();
      if (patch.parentId !== undefined) f.parentId = patch.parentId;
      return f;
    },

    async softDeleteFolder(params) {
      const f = foldersMap.get(params.folderId);
      if (!f || f.workspaceId !== params.workspaceId || f.deletedAt !== null) return null;
      const now = new Date();
      f.deletedAt = now;
      f.purgeAt = params.purgeAt;
      for (const m of materialsMap.values()) {
        if (m.workspaceId === params.workspaceId && m.deletedAt === null && m.folderId === f.id) {
          m.folderId = null;
          m.updatedAt = now;
        }
      }
      for (const form of formsMap.values()) {
        if (form.workspaceId === params.workspaceId && form.deletedAt === null && form.folderId === f.id) {
          form.folderId = null;
          form.updatedAt = now;
        }
      }
      for (const rpm of rpmsMap.values()) {
        if (rpm.workspaceId === params.workspaceId && rpm.deletedAt === null && rpm.folderId === f.id) {
          rpm.folderId = null;
          rpm.updatedAt = now;
        }
      }
      for (const ass of await phase4.listActiveAssessments(params.workspaceId)) {
        if (ass.folderId === f.id) {
          await phase4.updateAssessment({
            workspaceId: params.workspaceId,
            assessmentId: ass.id,
            folderId: null,
          });
        }
      }
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'folder',
        entityId: f.id,
        entityTitleSnapshot: f.name,
        originalLocation: f.parentId ? `Folder:${f.parentId}` : 'Root Vault',
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return { folder: f, record };
    },

    async createPendingFile(params) {
      const file: StoredFile = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        storageKey: params.storageKey,
        bucket: params.bucket,
        originalName: params.originalName,
        mimeType: params.mimeType,
        sizeBytes: params.sizeBytes,
        sha256Hash: null,
        scanStatus: 'pending_upload',
        exifStripped: false,
        extractedText: null,
        createdAt: new Date(),
      };
      filesMap.set(file.id, file);
      return file;
    },

    async findFileById(workspaceId, fileId) {
      const file = filesMap.get(fileId);
      if (!file || file.workspaceId !== workspaceId) return null;
      return file;
    },

    async findFileByObjectKey(objectKey) {
      for (const file of filesMap.values()) {
        if (file.storageKey === objectKey) return file;
      }
      return null;
    },

    async markFileReady(fileId, params) {
      const file = filesMap.get(fileId);
      if (!file) return null;
      file.scanStatus = 'ready';
      file.sha256Hash = params.sha256Hash;
      file.sizeBytes = params.sizeBytes;
      file.exifStripped = params.exifStripped;
      if (params.extractedText !== undefined) {
        file.extractedText = params.extractedText;
      }
      return file;
    },

    async markFileRejected(fileId) {
      const file = filesMap.get(fileId);
      if (!file) return null;
      file.scanStatus = 'rejected';
      return file;
    },

    async listAccessibleMaterials(params) {
      const q = params.search?.trim().toLowerCase();
      return Array.from(materialsMap.values())
        .filter((mat) => {
          if (mat.workspaceId !== params.workspaceId) return false;
          if (!canAccess(mat, params)) return false;
          if (params.folderId && mat.folderId !== params.folderId) return false;
          if (params.visibility && mat.visibility !== params.visibility) return false;
          if (q) {
            const hay = `${mat.title} ${mat.subject} ${mat.description}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map((m) => ({ ...m, classIds: [...m.classIds] }));
    },

    async getActiveMaterialById(workspaceId, materialId) {
      const mat = materialsMap.get(materialId);
      if (!mat || mat.workspaceId !== workspaceId || mat.deletedAt !== null) return null;
      return { ...mat, classIds: [...mat.classIds] };
    },

    canAccessMaterial(material, params) {
      return canAccess(material, params);
    },

    async createMaterial(params) {
      const now = new Date();
      const mat: StoredMaterial = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        folderId: params.folderId,
        title: params.title.trim(),
        subject: params.subject.trim(),
        description: params.description.trim(),
        contentText: params.contentText,
        visibility: params.visibility,
        currentFileId: params.currentFileId,
        classIds: [...params.classIds],
        ragStatus: params.contentText.trim() ? 'queued' : 'idle',
        ragIndexedAt: null,
        deletedAt: null,
        deletedBy: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      materialsMap.set(mat.id, mat);
      return { ...mat, classIds: [...mat.classIds] };
    },

    async updateMaterial(workspaceId, materialId, patch) {
      const mat = materialsMap.get(materialId);
      if (!mat || mat.workspaceId !== workspaceId || mat.deletedAt !== null) return null;
      if (patch.title !== undefined) mat.title = patch.title.trim();
      if (patch.subject !== undefined) mat.subject = patch.subject.trim();
      if (patch.description !== undefined) mat.description = patch.description.trim();
      if (patch.contentText !== undefined) mat.contentText = patch.contentText;
      if (patch.folderId !== undefined) mat.folderId = patch.folderId;
      if (patch.visibility !== undefined) mat.visibility = patch.visibility;
      if (patch.classIds !== undefined) mat.classIds = [...patch.classIds];
      if (patch.ragStatus !== undefined) mat.ragStatus = patch.ragStatus;
      if (patch.ragIndexedAt !== undefined) mat.ragIndexedAt = patch.ragIndexedAt;
      mat.updatedAt = new Date();
      return { ...mat, classIds: [...mat.classIds] };
    },

    async softDeleteMaterial(params) {
      const mat = materialsMap.get(params.materialId);
      if (!mat || mat.workspaceId !== params.workspaceId || mat.deletedAt !== null) return null;
      const now = new Date();
      mat.deletedAt = now;
      mat.deletedBy = params.deletedBy;
      mat.purgeAt = params.purgeAt;
      mat.updatedAt = now;

      const folderName = mat.folderId ? foldersMap.get(mat.folderId)?.name ?? 'Folder' : 'Root Vault';
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'material',
        entityId: mat.id,
        entityTitleSnapshot: mat.title,
        originalLocation: folderName,
        deletionOrigin: params.origin ?? 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return { material: { ...mat, classIds: [...mat.classIds] }, record: { ...record } };
    },

    async replaceMaterialChunks(workspaceId, materialId, chunks) {
      const now = new Date();
      const created: StoredMaterialChunk[] = chunks.map((ch) => ({
        id: randomUUID(),
        workspaceId,
        materialId,
        chunkIndex: ch.chunkIndex,
        pageNumber: ch.pageNumber,
        content: ch.content,
        embeddingJson: ch.embeddingJson,
        createdAt: now,
      }));
      chunksByMaterial.set(materialId, created);
      return created;
    },

    async listAccessibleChunksForRag(params) {
      const results: RagChunkCandidate[] = [];
      for (const mat of materialsMap.values()) {
        if (mat.workspaceId !== params.workspaceId) continue;
        if (!canAccess(mat, params)) continue;
        if (params.subject && mat.subject.toLowerCase() !== params.subject.toLowerCase()) continue;
        if (params.folderId && mat.folderId !== params.folderId) continue;

        const chunks = chunksByMaterial.get(mat.id) ?? [];
        for (const chunk of chunks) {
          results.push({ chunk, material: mat });
        }
      }
      return results;
    },

    async createShareLink(params) {
      const link: StoredShareLink = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        tokenHash: params.tokenHash,
        accessCodeHash: params.accessCodeHash,
        maxAttempts: params.maxAttempts,
        expiresAt: params.expiresAt,
        revokedAt: null,
        createdAt: new Date(),
      };
      shareLinksMap.set(link.tokenHash, link);
      return link;
    },

    async findShareLinkByTokenHash(tokenHash) {
      return shareLinksMap.get(tokenHash) ?? null;
    },

    async listTrashRecords(workspaceId, entityType) {
      return Array.from(trashMap.values())
        .filter(
          (r) =>
            r.workspaceId === workspaceId &&
            r.restoredAt === null &&
            r.purgedAt === null &&
            (!entityType || r.entityType === entityType)
        )
        .sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime());
    },

    async findTrashRecord(workspaceId, recordId) {
      const r = trashMap.get(recordId);
      if (!r || r.workspaceId !== workspaceId) return null;
      return r;
    },

    async restoreTrashRecord(params): Promise<RestoreOutcome> {
      const rec = trashMap.get(params.recordId);
      if (!rec || rec.workspaceId !== params.workspaceId) return { status: 'not_found' };
      if (rec.restoredAt !== null || rec.purgedAt !== null) return { status: 'already_resolved' };
      if (params.conflictResolution === 'cancel') return { status: 'cancelled' };

      if (rec.entityType === 'folder') {
        const folder = foldersMap.get(rec.entityId);
        if (!folder) return { status: 'not_found' };

        const conflict = Array.from(foldersMap.values()).find(
          (f) =>
            f.workspaceId === params.workspaceId &&
            f.id !== folder.id &&
            f.parentId === folder.parentId &&
            f.deletedAt === null &&
            f.name.trim().toLowerCase() === folder.name.trim().toLowerCase()
        );

        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'folder',
            currentName: folder.name,
            suggestedName: `${folder.name} (Restored)`,
          };
        }

        if (conflict && params.conflictResolution === 'rename') {
          folder.name = `${folder.name} (Restored)`;
        }
        folder.deletedAt = null;
        folder.purgeAt = null;
        rec.restoredAt = new Date();
        return {
          status: 'restored',
          entityType: 'folder',
          entityId: folder.id,
          restoredName: folder.name,
        };
      }

      if (rec.entityType === 'material') {
        const mat = materialsMap.get(rec.entityId);
        if (!mat) return { status: 'not_found' };

        const targetFolder = mat.folderId ? foldersMap.get(mat.folderId) : null;
        if (targetFolder && targetFolder.deletedAt !== null) {
          mat.folderId = null;
        }

        const conflict = Array.from(materialsMap.values()).find(
          (m) =>
            m.workspaceId === params.workspaceId &&
            m.id !== mat.id &&
            m.folderId === mat.folderId &&
            m.deletedAt === null &&
            m.title.trim().toLowerCase() === mat.title.trim().toLowerCase()
        );

        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'material',
            currentName: mat.title,
            suggestedName: `${mat.title} (Restored)`,
          };
        }

        if (conflict && params.conflictResolution === 'rename') {
          mat.title = `${mat.title} (Restored)`;
        }

        mat.deletedAt = null;
        mat.deletedBy = null;
        mat.purgeAt = null;
        mat.updatedAt = new Date();
        rec.restoredAt = new Date();
        return {
          status: 'restored',
          entityType: 'material',
          entityId: mat.id,
          restoredName: mat.title,
        };
      }

      if (rec.entityType === 'student') {
        const student = studentsMap.get(rec.entityId);
        if (!student) return { status: 'not_found' };

        const conflict = Array.from(studentsMap.values()).find(
          (s) =>
            s.workspaceId === params.workspaceId &&
            s.id !== student.id &&
            s.deletedAt === null &&
            s.studentCode.trim().toLowerCase() === student.studentCode.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'student',
            currentName: student.studentCode,
            suggestedName: `${student.studentCode}-RESTORED`,
          };
        }
        if (conflict && params.conflictResolution === 'rename') {
          student.studentCode = `${student.studentCode}-RESTORED`;
        }
        student.deletedAt = null;
        student.deletedBy = null;
        student.purgeAt = null;
        student.updatedAt = new Date();
        rec.restoredAt = new Date();
        return {
          status: 'restored',
          entityType: 'student',
          entityId: student.id,
          restoredName: student.studentCode,
        };
      }

      if (rec.entityType === 'class') {
        const cls = classesMap.get(rec.entityId);
        if (!cls) return { status: 'not_found' };
        const conflict = Array.from(classesMap.values()).find(
          (c) =>
            c.workspaceId === params.workspaceId &&
            c.id !== cls.id &&
            c.academicYearId === cls.academicYearId &&
            c.deletedAt === null &&
            c.name.trim().toLowerCase() === cls.name.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'class',
            currentName: cls.name,
            suggestedName: `${cls.name} (Restored)`,
          };
        }
        if (conflict && params.conflictResolution === 'rename') {
          cls.name = `${cls.name} (Restored)`;
        }
        cls.deletedAt = null;
        cls.purgeAt = null;
        cls.updatedAt = new Date();
        rec.restoredAt = new Date();
        return { status: 'restored', entityType: 'class', entityId: cls.id, restoredName: cls.name };
      }

      if (rec.entityType === 'form') {
        const form = formsMap.get(rec.entityId);
        if (!form) return { status: 'not_found' };
        form.deletedAt = null;
        form.purgeAt = null;
        form.updatedAt = new Date();
        rec.restoredAt = new Date();
        return { status: 'restored', entityType: 'form', entityId: form.id, restoredName: form.title };
      }

      if (rec.entityType === 'rpm') {
        const rpm = rpmsMap.get(rec.entityId);
        if (!rpm) return { status: 'not_found' };
        const conflict = Array.from(rpmsMap.values()).find(
          (r) =>
            r.workspaceId === params.workspaceId &&
            r.id !== rpm.id &&
            r.deletedAt === null &&
            r.title.trim().toLowerCase() === rpm.title.trim().toLowerCase()
        );
        if (conflict && params.conflictResolution === 'fail') {
          return {
            status: 'conflict',
            entityType: 'rpm',
            currentName: rpm.title,
            suggestedName: `${rpm.title} (Restored)`,
          };
        }
        if (conflict && params.conflictResolution === 'rename') {
          rpm.title = `${rpm.title} (Restored)`;
        }
        rpm.deletedAt = null;
        rpm.purgeAt = null;
        rpm.updatedAt = new Date();
        rec.restoredAt = new Date();
        return { status: 'restored', entityType: 'rpm', entityId: rpm.id, restoredName: rpm.title };
      }

      if (rec.entityType === 'curriculum') {
        const cur = curriculumMap.get(rec.entityId);
        if (!cur) return { status: 'not_found' };
        cur.deletedAt = null;
        cur.purgeAt = null;
        cur.updatedAt = new Date();
        rec.restoredAt = new Date();
        return { status: 'restored', entityType: 'curriculum', entityId: cur.id, restoredName: cur.topic };
      }

      if (rec.entityType === 'assessment') {
        const res = phase4.restoreAssessmentRecord(params.workspaceId, rec.entityId, params.conflictResolution);
        if (res.status === 'not_found') return { status: 'not_found' };
        if (res.status === 'conflict') {
          return {
            status: 'conflict',
            entityType: 'assessment',
            currentName: res.currentName ?? 'Assessment',
            suggestedName: res.suggestedName ?? 'Assessment (Restored)',
          };
        }
        rec.restoredAt = new Date();
        return {
          status: 'restored',
          entityType: 'assessment',
          entityId: rec.entityId,
          restoredName: res.restoredName ?? 'Assessment',
        };
      }

      return { status: 'not_found' };
    },

    async purgeTrashRecord(params): Promise<PurgeOutcome> {
      const rec = trashMap.get(params.recordId);
      if (!rec || rec.workspaceId !== params.workspaceId) return { status: 'not_found' };
      if (rec.restoredAt !== null || rec.purgedAt !== null) return { status: 'already_resolved' };

      const deletedStorageKeys: string[] = [];
      if (rec.entityType === 'material') {
        const mat = materialsMap.get(rec.entityId);
        if (mat?.currentFileId) {
          const file = filesMap.get(mat.currentFileId);
          if (file) {
            deletedStorageKeys.push(file.storageKey);
            filesMap.delete(file.id);
          }
        }
        chunksByMaterial.delete(rec.entityId);
        materialsMap.delete(rec.entityId);
      } else if (rec.entityType === 'folder') {
        for (const mat of materialsMap.values()) {
          if (mat.folderId === rec.entityId) {
            mat.folderId = null;
          }
        }
        foldersMap.delete(rec.entityId);
      } else if (rec.entityType === 'student') {
        studentsMap.delete(rec.entityId);
      } else if (rec.entityType === 'class') {
        classesMap.delete(rec.entityId);
      } else if (rec.entityType === 'form') {
        formsMap.delete(rec.entityId);
      } else if (rec.entityType === 'rpm') {
        for (const [verId, ver] of rpmVersionsMap.entries()) {
          if (ver.rpmDocumentId === rec.entityId) {
            rpmVersionsMap.delete(verId);
          }
        }
        rpmsMap.delete(rec.entityId);
      } else if (rec.entityType === 'curriculum') {
        curriculumMap.delete(rec.entityId);
      } else if (rec.entityType === 'assessment') {
        phase4.purgeAssessmentRecord(rec.entityId);
      }

      rec.purgedAt = new Date();
      return {
        status: 'purged',
        entityType: rec.entityType,
        entityId: rec.entityId,
        deletedStorageKeys,
      };
    },

    async listExpiredTrashRecords(now) {
      return Array.from(trashMap.values()).filter(
        (r) => r.restoredAt === null && r.purgedAt === null && r.purgeAt.getTime() <= now.getTime()
      );
    },

    async appendAuditLog(entry) {
      const log: StoredAuditLog = {
        ...entry,
        id: randomUUID(),
        createdAt: new Date(),
      };
      auditLogs.unshift(log);
      return log;
    },

    async listAuditLogs(workspaceId, limit = 50) {
      return auditLogs.filter((l) => l.workspaceId === workspaceId).slice(0, limit);
    },

    // Phase 2: Academic years, classes, students, consents, announcements, & forms
    async listAcademicYears(workspaceId) {
      return Array.from(academicYearsMap.values())
        .filter((ay) => ay.workspaceId === workspaceId)
        .map((ay) => ({ ...ay }));
    },

    async createAcademicYear(params) {
      const ay: StoredAcademicYear = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        label: params.label.trim(),
        semester: params.semester,
        isActive: params.isActive,
        createdAt: new Date(),
      };
      academicYearsMap.set(ay.id, ay);
      return { ...ay };
    },

    async updateAcademicYear(workspaceId, academicYearId, patch) {
      const ay = academicYearsMap.get(academicYearId);
      if (!ay || ay.workspaceId !== workspaceId) return null;
      if (patch.label !== undefined) ay.label = patch.label.trim();
      if (patch.semester !== undefined) ay.semester = patch.semester;
      if (patch.isActive !== undefined) ay.isActive = patch.isActive;
      return { ...ay };
    },

    async deleteAcademicYear(workspaceId, academicYearId) {
      const ay = academicYearsMap.get(academicYearId);
      if (!ay || ay.workspaceId !== workspaceId) {
        return { deleted: false, reason: 'not_found' };
      }
      for (const cls of classesMap.values()) {
        if (cls.workspaceId === workspaceId && cls.academicYearId === academicYearId && cls.deletedAt === null) {
          return { deleted: false, reason: 'has_classes' };
        }
      }
      academicYearsMap.delete(academicYearId);
      return { deleted: true };
    },

    async listActiveClasses(workspaceId) {
      return Array.from(classesMap.values())
        .filter((c) => c.workspaceId === workspaceId && c.deletedAt === null)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ ...c }));
    },

    async getActiveClassById(workspaceId, classId) {
      const c = classesMap.get(classId);
      if (!c || c.workspaceId !== workspaceId || c.deletedAt !== null) return null;
      return { ...c };
    },

    async findActiveClassByName(workspaceId, academicYearId, name) {
      const lower = name.trim().toLowerCase();
      for (const c of classesMap.values()) {
        if (
          c.workspaceId === workspaceId &&
          c.academicYearId === academicYearId &&
          c.deletedAt === null &&
          c.name.trim().toLowerCase() === lower
        ) {
          return { ...c };
        }
      }
      return null;
    },

    async createClass(params) {
      const now = new Date();
      const cls: StoredClass = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        academicYearId: params.academicYearId,
        name: params.name.trim(),
        gradeLevel: params.gradeLevel.trim(),
        deletedAt: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      classesMap.set(cls.id, cls);
      return { ...cls };
    },

    async updateClass(workspaceId, classId, patch) {
      const cls = classesMap.get(classId);
      if (!cls || cls.workspaceId !== workspaceId || cls.deletedAt !== null) return null;
      if (patch.name !== undefined) cls.name = patch.name.trim();
      if (patch.gradeLevel !== undefined) cls.gradeLevel = patch.gradeLevel.trim();
      if (patch.academicYearId !== undefined) {
        cls.academicYearId = patch.academicYearId;
        for (const enr of enrollmentsMap.values()) {
          if (enr.workspaceId === workspaceId && enr.classId === cls.id && enr.status === 'active' && enr.deletedAt === null) {
            enr.academicYearId = patch.academicYearId;
          }
        }
      }
      cls.updatedAt = new Date();
      return { ...cls };
    },

    async softDeleteClass(params) {
      const cls = classesMap.get(params.classId);
      if (!cls || cls.workspaceId !== params.workspaceId || cls.deletedAt !== null) return null;
      const now = new Date();
      cls.deletedAt = now;
      cls.purgeAt = params.purgeAt;
      cls.updatedAt = now;
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'class',
        entityId: cls.id,
        entityTitleSnapshot: cls.name,
        originalLocation: `Tahun Ajaran ${academicYearsMap.get(cls.academicYearId)?.label ?? ''}`.trim(),
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return { cls: { ...cls }, record: { ...record } };
    },

    async listClassRoster(workspaceId, classId) {
      const result: Array<{ student: StoredStudentProfile; enrollment: StoredEnrollment }> = [];
      for (const enr of enrollmentsMap.values()) {
        if (enr.workspaceId !== workspaceId || enr.classId !== classId || enr.deletedAt !== null || enr.status !== 'active') {
          continue;
        }
        const st = studentsMap.get(enr.studentId);
        if (st && st.deletedAt === null) {
          result.push({ student: { ...st }, enrollment: { ...enr } });
        }
      }
      return result.sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));
    },

    async listActiveStudents(workspaceId) {
      return Array.from(studentsMap.values())
        .filter((s) => s.workspaceId === workspaceId && s.deletedAt === null)
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .map((s) => ({ ...s }));
    },

    async getActiveStudentById(workspaceId, studentId) {
      const s = studentsMap.get(studentId);
      if (!s || s.workspaceId !== workspaceId || s.deletedAt !== null) return null;
      return { ...s };
    },

    async getActiveStudentByUserId(workspaceId, userId) {
      for (const s of studentsMap.values()) {
        if (s.workspaceId === workspaceId && s.userId === userId && s.deletedAt === null) {
          return { ...s };
        }
      }
      return null;
    },

    async findActiveStudentByCode(workspaceId, studentCode) {
      const lower = studentCode.trim().toLowerCase();
      for (const s of studentsMap.values()) {
        if (s.workspaceId === workspaceId && s.deletedAt === null && s.studentCode.trim().toLowerCase() === lower) {
          return { ...s };
        }
      }
      return null;
    },

    async createStudentProfile(params) {
      const now = new Date();
      const isMinor = params.isMinor ?? true;
      const st: StoredStudentProfile = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        userId: null,
        studentCode: params.studentCode.trim(),
        fullName: params.fullName.trim(),
        email: params.email ?? null,
        guardianName: params.guardianName ?? null,
        guardianContact: params.guardianContact ?? null,
        isMinor,
        accountStatus: isMinor ? 'pending_consent' : 'ready_for_activation',
        activationTokenHash: null,
        activationExpiresAt: null,
        deletedAt: null,
        deletedBy: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      studentsMap.set(st.id, st);
      return { ...st };
    },

    async updateStudentProfile(workspaceId, studentId, patch) {
      const st = studentsMap.get(studentId);
      if (!st || st.workspaceId !== workspaceId || st.deletedAt !== null) return null;
      if (patch.studentCode !== undefined) st.studentCode = patch.studentCode.trim();
      if (patch.fullName !== undefined) st.fullName = patch.fullName.trim();
      if (patch.email !== undefined) st.email = patch.email;
      if (patch.guardianName !== undefined) st.guardianName = patch.guardianName ? patch.guardianName.trim() : null;
      if (patch.guardianContact !== undefined) st.guardianContact = patch.guardianContact ? patch.guardianContact.trim() : null;
      if (patch.isMinor !== undefined) st.isMinor = patch.isMinor;
      st.updatedAt = new Date();

      if (st.userId) {
        const user = usersMap.get(st.userId);
        if (user) {
          if (patch.studentCode !== undefined) user.username = st.studentCode.toLowerCase();
          if (patch.fullName !== undefined) user.displayName = st.fullName;
          if (patch.email !== undefined) user.email = st.email;
        }
      }
      return { ...st };
    },

    async softDeleteStudentProfile(params) {
      const st = studentsMap.get(params.studentId);
      if (!st || st.workspaceId !== params.workspaceId || st.deletedAt !== null) return null;
      const now = new Date();
      st.deletedAt = now;
      st.deletedBy = params.deletedBy;
      st.purgeAt = params.purgeAt;
      st.updatedAt = now;
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'student',
        entityId: st.id,
        entityTitleSnapshot: `${st.fullName} (${st.studentCode})`,
        originalLocation: 'Daftar Siswa',
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return { student: { ...st }, record: { ...record } };
    },

    async listStudentEnrollments(workspaceId, studentId) {
      return Array.from(enrollmentsMap.values())
        .filter((e) => e.workspaceId === workspaceId && e.studentId === studentId && e.deletedAt === null)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((e) => {
          const cls = classesMap.get(e.classId);
          const ay = academicYearsMap.get(e.academicYearId);
          return {
            ...e,
            className: cls?.name,
            academicYearLabel: ay?.label,
            semester: ay?.semester,
          };
        });
    },

    async enrollStudent(params) {
      for (const existing of enrollmentsMap.values()) {
        if (
          existing.studentId === params.studentId &&
          existing.classId === params.classId &&
          existing.academicYearId === params.academicYearId &&
          existing.deletedAt === null
        ) {
          return { ...existing };
        }
      }
      const enr: StoredEnrollment = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        studentId: params.studentId,
        classId: params.classId,
        academicYearId: params.academicYearId,
        status: 'active',
        deletedAt: null,
        createdAt: new Date(),
      };
      enrollmentsMap.set(enr.id, enr);
      return { ...enr };
    },

    async promoteStudent(params) {
      for (const existing of enrollmentsMap.values()) {
        if (
          existing.workspaceId === params.workspaceId &&
          existing.studentId === params.studentId &&
          existing.status === 'active' &&
          existing.deletedAt === null
        ) {
          existing.status = 'promoted';
        }
      }
      return this.enrollStudent({
        workspaceId: params.workspaceId,
        studentId: params.studentId,
        classId: params.targetClassId,
        academicYearId: params.targetAcademicYearId,
      });
    },

    async listStudentConsents(workspaceId, studentId) {
      return Array.from(consentsMap.values())
        .filter((c) => c.workspaceId === workspaceId && c.studentId === studentId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((c) => ({ ...c }));
    },

    async grantConsent(params) {
      const now = new Date();
      const consent: StoredConsent = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        studentId: params.studentId,
        consentType: params.consentType,
        policyVersion: params.policyVersion,
        guardianName: params.guardianName,
        guardianRelation: params.guardianRelation,
        status: 'granted',
        grantedAt: now,
        revokedAt: null,
        evidenceMeta: params.evidenceMeta ?? null,
        createdAt: now,
      };
      consentsMap.set(consent.id, consent);

      const st = studentsMap.get(params.studentId);
      if (st && st.accountStatus === 'pending_consent') {
        st.accountStatus = 'ready_for_activation';
        st.guardianName = params.guardianName;
        st.updatedAt = now;
      }
      return { ...consent };
    },

    async revokeConsent(workspaceId, consentId) {
      const c = consentsMap.get(consentId);
      if (!c || c.workspaceId !== workspaceId) return null;
      const now = new Date();
      c.status = 'revoked';
      c.revokedAt = now;

      const stillGranted = await this.hasGrantedConsent(workspaceId, c.studentId, 'account_activation');
      if (!stillGranted) {
        const st = studentsMap.get(c.studentId);
        if (st && st.accountStatus !== 'active') {
          st.accountStatus = 'revoked';
          st.updatedAt = now;
        }
      }
      return { ...c };
    },

    async hasGrantedConsent(workspaceId, studentId, consentType) {
      for (const c of consentsMap.values()) {
        if (
          c.workspaceId === workspaceId &&
          c.studentId === studentId &&
          c.consentType === consentType &&
          c.status === 'granted' &&
          c.revokedAt === null
        ) {
          return true;
        }
      }
      return false;
    },

    async setStudentActivationToken(workspaceId, studentId, tokenHash, expiresAt) {
      const st = studentsMap.get(studentId);
      if (!st || st.workspaceId !== workspaceId || st.deletedAt !== null) return null;
      st.activationTokenHash = tokenHash;
      st.activationExpiresAt = expiresAt;
      st.updatedAt = new Date();
      return { ...st };
    },

    async findStudentByActivationTokenHash(tokenHash) {
      for (const st of studentsMap.values()) {
        if (st.deletedAt === null && st.activationTokenHash === tokenHash) {
          return { ...st };
        }
      }
      return null;
    },

    async activateStudentUserAccount(params) {
      const st = studentsMap.get(params.studentId);
      if (!st || st.workspaceId !== params.workspaceId) {
        throw new Error('Student not found for activation');
      }
      const user: StoredUser = {
        id: st.userId ?? randomUUID(),
        workspaceId: params.workspaceId,
        role: 'student',
        username: st.studentCode,
        email: params.email ?? st.email ?? null,
        displayName: st.fullName,
        passwordHash: params.passwordHash,
        mfaEnabled: false,
        mfaSecretEnc: null,
        mfaSecretIv: null,
      };
      usersMap.set(user.id, user);
      st.userId = user.id;
      st.accountStatus = 'active';
      st.activationTokenHash = null;
      st.activationExpiresAt = null;
      if (params.email !== undefined) st.email = params.email;
      st.updatedAt = new Date();
      return { user: resolveUserWithClasses(user), student: { ...st } };
    },

    async listAccessibleAnnouncements(params) {
      const enrolledSet = new Set(params.enrolledClassIds);
      return Array.from(announcementsMap.values())
        .filter((a) => {
          if (a.workspaceId !== params.workspaceId || a.deletedAt !== null) return false;
          if (params.classId && a.classId !== params.classId) return false;
          if (params.role === 'owner') return true;
          return a.classId === null || enrolledSet.has(a.classId);
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((a) => ({ ...a }));
    },

    async createAnnouncement(params) {
      const a: StoredAnnouncement = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        classId: params.classId,
        title: params.title.trim(),
        body: params.body.trim(),
        deletedAt: null,
        createdAt: new Date(),
      };
      announcementsMap.set(a.id, a);
      return { ...a };
    },

    async updateAnnouncement(workspaceId, announcementId, patch) {
      const a = announcementsMap.get(announcementId);
      if (!a || a.workspaceId !== workspaceId || a.deletedAt !== null) return null;
      if (patch.classId !== undefined) a.classId = patch.classId;
      if (patch.title !== undefined) a.title = patch.title.trim();
      if (patch.body !== undefined) a.body = patch.body.trim();
      return { ...a };
    },

    async softDeleteAnnouncement(workspaceId, announcementId) {
      const a = announcementsMap.get(announcementId);
      if (!a || a.workspaceId !== workspaceId || a.deletedAt !== null) return false;
      a.deletedAt = new Date();
      return true;
    },

    async listActiveForms(workspaceId) {
      return Array.from(formsMap.values())
        .filter((f) => f.workspaceId === workspaceId && f.deletedAt === null)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map((f) => ({ ...f }));
    },

    async getActiveFormById(workspaceId, formId) {
      const f = formsMap.get(formId);
      if (!f || f.workspaceId !== workspaceId || f.deletedAt !== null) return null;
      return { ...f };
    },

    async createForm(params) {
      const now = new Date();
      const form: StoredForm = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        folderId: params.folderId ?? null,
        title: params.title.trim(),
        purpose: params.purpose,
        status: params.status,
        maxSubmissions: params.maxSubmissions,
        schemaJson: params.schemaJson,
        deletedAt: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      formsMap.set(form.id, form);
      return { ...form };
    },

    async updateForm(workspaceId, formId, patch) {
      const f = formsMap.get(formId);
      if (!f || f.workspaceId !== workspaceId || f.deletedAt !== null) return null;
      if (patch.folderId !== undefined) f.folderId = patch.folderId;
      if (patch.title !== undefined) f.title = patch.title.trim();
      if (patch.purpose !== undefined) f.purpose = patch.purpose;
      if (patch.status !== undefined) f.status = patch.status;
      if (patch.maxSubmissions !== undefined) f.maxSubmissions = patch.maxSubmissions;
      if (patch.schemaJson !== undefined) f.schemaJson = patch.schemaJson;
      f.updatedAt = new Date();
      return { ...f };
    },

    async softDeleteForm(params) {
      const f = formsMap.get(params.formId);
      if (!f || f.workspaceId !== params.workspaceId || f.deletedAt !== null) return null;
      const now = new Date();
      f.deletedAt = now;
      f.purgeAt = params.purgeAt;
      f.updatedAt = now;
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'form',
        entityId: f.id,
        entityTitleSnapshot: f.title,
        originalLocation: 'Formulir',
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return { form: { ...f }, record: { ...record } };
    },

    async listFormSubmissions(workspaceId, formId) {
      return Array.from(formSubmissionsMap.values())
        .filter((s) => s.workspaceId === workspaceId && s.formId === formId && s.deletedAt === null)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((s) => ({ ...s, answersJson: { ...s.answersJson } }));
    },

    async countFormSubmissions(workspaceId, formId) {
      let count = 0;
      for (const s of formSubmissionsMap.values()) {
        if (s.workspaceId === workspaceId && s.formId === formId && s.deletedAt === null) count++;
      }
      return count;
    },

    async createFormSubmission(params) {
      const sub: StoredFormSubmission = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        formId: params.formId,
        answersJson: { ...params.answersJson },
        consentMeta: params.consentMeta ? { ...params.consentMeta } : null,
        provisionedStudentId: null,
        approvalStatus: 'pending',
        deletedAt: null,
        createdAt: new Date(),
      };
      formSubmissionsMap.set(sub.id, sub);
      return { ...sub };
    },

    async getFormSubmissionById(workspaceId, formId, subId) {
      const sub = formSubmissionsMap.get(subId);
      if (!sub || sub.workspaceId !== workspaceId || sub.formId !== formId || sub.deletedAt !== null) return null;
      return { ...sub, answersJson: { ...sub.answersJson } };
    },

    async updateFormSubmissionStatus(workspaceId, subId, params) {
      const sub = formSubmissionsMap.get(subId);
      if (!sub || sub.workspaceId !== workspaceId || sub.deletedAt !== null) return null;
      sub.approvalStatus = params.approvalStatus;
      if (params.provisionedStudentId !== undefined) sub.provisionedStudentId = params.provisionedStudentId;
      return { ...sub };
    },

    // === Phase 3: Curriculum, Templates & Branded RPM Engine ===

    async listActiveCurriculum(workspaceId, filters) {
      return Array.from(curriculumMap.values())
        .filter((c) => {
          if (c.workspaceId !== workspaceId || c.deletedAt !== null) return false;
          if (filters?.gradeLevel && c.gradeLevel !== filters.gradeLevel) return false;
          if (filters?.semester && c.semester !== filters.semester) return false;
          if (filters?.subject && c.subject.toLowerCase() !== filters.subject.toLowerCase()) return false;
          return true;
        })
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map((c) => ({ ...c, tpList: [...c.tpList], linkedMaterialIds: [...c.linkedMaterialIds] }));
    },

    async getActiveCurriculumById(workspaceId, itemId) {
      const c = curriculumMap.get(itemId);
      if (!c || c.workspaceId !== workspaceId || c.deletedAt !== null) return null;
      return { ...c, tpList: [...c.tpList], linkedMaterialIds: [...c.linkedMaterialIds] };
    },

    async createCurriculumItem(params) {
      const now = new Date();
      const item: StoredCurriculumItem = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        subject: params.subject.trim(),
        phase: params.phase.trim(),
        gradeLevel: params.gradeLevel,
        semester: params.semester,
        topic: params.topic.trim(),
        cpText: params.cpText.trim(),
        tpList: [...params.tpList],
        linkedMaterialIds: [...params.linkedMaterialIds],
        deletedAt: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      curriculumMap.set(item.id, item);
      return { ...item, tpList: [...item.tpList], linkedMaterialIds: [...item.linkedMaterialIds] };
    },

    async updateCurriculumItem(workspaceId, itemId, patch) {
      const item = curriculumMap.get(itemId);
      if (!item || item.workspaceId !== workspaceId || item.deletedAt !== null) return null;
      if (patch.subject !== undefined) item.subject = patch.subject.trim();
      if (patch.phase !== undefined) item.phase = patch.phase.trim();
      if (patch.gradeLevel !== undefined) item.gradeLevel = patch.gradeLevel;
      if (patch.semester !== undefined) item.semester = patch.semester;
      if (patch.topic !== undefined) item.topic = patch.topic.trim();
      if (patch.cpText !== undefined) item.cpText = patch.cpText.trim();
      if (patch.tpList !== undefined) item.tpList = [...patch.tpList];
      if (patch.linkedMaterialIds !== undefined) item.linkedMaterialIds = [...patch.linkedMaterialIds];
      item.updatedAt = new Date();
      return { ...item, tpList: [...item.tpList], linkedMaterialIds: [...item.linkedMaterialIds] };
    },

    async softDeleteCurriculumItem(params) {
      const item = curriculumMap.get(params.itemId);
      if (!item || item.workspaceId !== params.workspaceId || item.deletedAt !== null) return null;
      const now = new Date();
      item.deletedAt = now;
      item.purgeAt = params.purgeAt;
      item.updatedAt = now;
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'curriculum',
        entityId: item.id,
        entityTitleSnapshot: `${item.topic} (Kelas ${item.gradeLevel})`,
        originalLocation: `Kurikulum ${item.phase}`,
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return {
        item: { ...item, tpList: [...item.tpList], linkedMaterialIds: [...item.linkedMaterialIds] },
        record: { ...record },
      };
    },

    async listRpmTemplates(workspaceId) {
      return Array.from(rpmTemplatesMap.values())
        .filter((t) => t.workspaceId === workspaceId)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map((t) => ({ ...t, defaultContent: cloneRpmContent(t.defaultContent) }));
    },

    async createRpmTemplate(params) {
      const now = new Date();
      const tpl: StoredRpmTemplate = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        name: params.name.trim(),
        standardType: params.standardType,
        description: params.description.trim(),
        defaultContent: cloneRpmContent(params.defaultContent),
        createdAt: now,
        updatedAt: now,
      };
      rpmTemplatesMap.set(tpl.id, tpl);
      return { ...tpl, defaultContent: cloneRpmContent(tpl.defaultContent) };
    },

    async updateRpmTemplate(workspaceId, templateId, patch) {
      const tpl = rpmTemplatesMap.get(templateId);
      if (!tpl || tpl.workspaceId !== workspaceId) return null;
      if (patch.name !== undefined) tpl.name = patch.name.trim();
      if (patch.standardType !== undefined) tpl.standardType = patch.standardType;
      if (patch.description !== undefined) tpl.description = patch.description.trim();
      if (patch.defaultContent !== undefined) tpl.defaultContent = cloneRpmContent(patch.defaultContent);
      tpl.updatedAt = new Date();
      return { ...tpl, defaultContent: cloneRpmContent(tpl.defaultContent) };
    },

    async deleteRpmTemplate(workspaceId, templateId) {
      const tpl = rpmTemplatesMap.get(templateId);
      if (!tpl || tpl.workspaceId !== workspaceId) return false;
      rpmTemplatesMap.delete(templateId);
      return true;
    },

    async listActiveRpms(workspaceId, filters) {
      const needle = filters?.q?.trim().toLowerCase() ?? '';
      return Array.from(rpmsMap.values())
        .filter((r) => {
          if (r.workspaceId !== workspaceId || r.deletedAt !== null) return false;
          if (filters?.gradeLevel && r.gradeLevel !== filters.gradeLevel) return false;
          if (filters?.semester && r.semester !== filters.semester) return false;
          if (filters?.standardType && r.standardType !== filters.standardType) return false;
          if (needle) {
            const hay = `${r.title} ${r.subject} ${r.content.topic ?? ''} ${r.content.cpText ?? ''}`.toLowerCase();
            if (!hay.includes(needle)) return false;
          }
          return true;
        })
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map(cloneRpmDoc);
    },

    async getActiveRpmById(workspaceId, rpmId) {
      const r = rpmsMap.get(rpmId);
      if (!r || r.workspaceId !== workspaceId || r.deletedAt !== null) return null;
      return cloneRpmDoc(r);
    },

    async createRpmDocument(params) {
      const now = new Date();
      const rpm: StoredRpmDocument = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        folderId: params.folderId ?? null,
        title: params.title.trim(),
        subject: params.subject.trim(),
        gradeLevel: params.gradeLevel,
        semester: params.semester,
        standardType: params.standardType,
        currentVersionNumber: 1,
        content: cloneRpmContent(params.content),
        deletedAt: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      rpmsMap.set(rpm.id, rpm);

      const version: StoredRpmVersion = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        rpmDocumentId: rpm.id,
        versionNumber: 1,
        titleSnapshot: rpm.title,
        content: cloneRpmContent(rpm.content),
        changeSummary: params.changeSummary,
        createdBy: params.createdBy,
        createdAt: now,
      };
      rpmVersionsMap.set(version.id, version);
      return { rpm: cloneRpmDoc(rpm), version: cloneRpmVersion(version) };
    },

    async updateRpmDocument(params) {
      const rpm = rpmsMap.get(params.rpmId);
      if (!rpm || rpm.workspaceId !== params.workspaceId || rpm.deletedAt !== null) return null;

      const now = new Date();
      if (params.folderId !== undefined) rpm.folderId = params.folderId;
      if (params.title !== undefined) rpm.title = params.title.trim();
      if (params.subject !== undefined) rpm.subject = params.subject.trim();
      if (params.gradeLevel !== undefined) rpm.gradeLevel = params.gradeLevel;
      if (params.semester !== undefined) rpm.semester = params.semester;
      if (params.standardType !== undefined) rpm.standardType = params.standardType;
      if (params.content !== undefined) rpm.content = cloneRpmContent(params.content);
      rpm.currentVersionNumber += 1;
      rpm.updatedAt = now;

      const version: StoredRpmVersion = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        rpmDocumentId: rpm.id,
        versionNumber: rpm.currentVersionNumber,
        titleSnapshot: rpm.title,
        content: cloneRpmContent(rpm.content),
        changeSummary: params.changeSummary,
        createdBy: params.updatedBy,
        createdAt: now,
      };
      rpmVersionsMap.set(version.id, version);
      return { rpm: cloneRpmDoc(rpm), version: cloneRpmVersion(version) };
    },

    async moveRpmDocument(workspaceId, rpmId, folderId) {
      const rpm = rpmsMap.get(rpmId);
      if (!rpm || rpm.workspaceId !== workspaceId || rpm.deletedAt !== null) return null;
      rpm.folderId = folderId;
      rpm.updatedAt = new Date();
      return cloneRpmDoc(rpm);
    },

    async duplicateRpmDocument(params) {
      const source = rpmsMap.get(params.sourceRpmId);
      if (!source || source.workspaceId !== params.workspaceId || source.deletedAt !== null) return null;

      const nextGrade = params.gradeLevel ?? source.gradeLevel;
      const nextSemester = params.semester ?? source.semester;
      const nextContent = cloneRpmContent(source.content);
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
        standardType: source.standardType as RpmStandardType,
        content: nextContent,
        changeSummary: `Duplikasi dari RPM v${source.currentVersionNumber}`,
        createdBy: params.createdBy,
      });
    },

    async softDeleteRpmDocument(params) {
      const rpm = rpmsMap.get(params.rpmId);
      if (!rpm || rpm.workspaceId !== params.workspaceId || rpm.deletedAt !== null) return null;
      const now = new Date();
      rpm.deletedAt = now;
      rpm.purgeAt = params.purgeAt;
      rpm.updatedAt = now;

      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'rpm',
        entityId: rpm.id,
        entityTitleSnapshot: rpm.title,
        originalLocation: `Kurikulum & RPM (Kelas ${rpm.gradeLevel})`,
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      trashMap.set(record.id, record);
      return { rpm: cloneRpmDoc(rpm), record: { ...record } };
    },

    async listRpmVersions(workspaceId, rpmId) {
      return Array.from(rpmVersionsMap.values())
        .filter((v) => v.workspaceId === workspaceId && v.rpmDocumentId === rpmId)
        .sort((a, b) => b.versionNumber - a.versionNumber)
        .map(cloneRpmVersion);
    },

    async restoreRpmVersion(params) {
      const rpm = rpmsMap.get(params.rpmId);
      if (!rpm || rpm.workspaceId !== params.workspaceId || rpm.deletedAt !== null) return null;
      const targetVer = Array.from(rpmVersionsMap.values()).find(
        (v) => v.workspaceId === params.workspaceId && v.rpmDocumentId === params.rpmId && v.versionNumber === params.versionNumber
      );
      if (!targetVer) return null;

      return this.updateRpmDocument({
        workspaceId: params.workspaceId,
        rpmId: rpm.id,
        title: targetVer.titleSnapshot,
        content: cloneRpmContent(targetVer.content),
        changeSummary: `Dipulihkan dari versi v${targetVer.versionNumber}`,
        updatedBy: params.actorId,
      });
    },

    async listAcademicCalendars(workspaceId) {
      return Array.from(academicCalendarsMap.values())
        .filter((c) => c.workspaceId === workspaceId)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map(cloneCalendar);
    },

    async getAcademicCalendarById(workspaceId, calendarId) {
      const cal = academicCalendarsMap.get(calendarId);
      if (!cal || cal.workspaceId !== workspaceId) return null;
      return cloneCalendar(cal);
    },

    async createAcademicCalendar(params) {
      const now = new Date();
      const cal: StoredAcademicCalendar = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        academicYearId: params.academicYearId,
        title: params.title.trim(),
        schoolName: params.schoolName.trim(),
        subject: params.subject.trim(),
        gradeLevel: params.gradeLevel,
        meetingsPerWeek: params.meetingsPerWeek,
        meetingDays: [...params.meetingDays],
        semester1Start: params.semester1Start,
        semester1End: params.semester1End,
        semester2Start: params.semester2Start,
        semester2End: params.semester2End,
        referenceFileId: params.referenceFileId,
        referenceFileName: params.referenceFileName,
        referenceFileMime: params.referenceFileMime,
        referenceExcerpt: params.referenceExcerpt,
        events: params.events.map((e) => ({ ...e })),
        scheduleEntries: params.scheduleEntries.map((s) => ({ ...s })),
        createdAt: now,
        updatedAt: now,
      };
      academicCalendarsMap.set(cal.id, cal);
      return cloneCalendar(cal);
    },

    async updateAcademicCalendar(workspaceId, calendarId, patch) {
      const cal = academicCalendarsMap.get(calendarId);
      if (!cal || cal.workspaceId !== workspaceId) return null;
      if (patch.academicYearId !== undefined) cal.academicYearId = patch.academicYearId;
      if (patch.title !== undefined) cal.title = patch.title.trim();
      if (patch.schoolName !== undefined) cal.schoolName = patch.schoolName.trim();
      if (patch.subject !== undefined) cal.subject = patch.subject.trim();
      if (patch.gradeLevel !== undefined) cal.gradeLevel = patch.gradeLevel;
      if (patch.meetingsPerWeek !== undefined) cal.meetingsPerWeek = patch.meetingsPerWeek;
      if (patch.meetingDays !== undefined) cal.meetingDays = [...patch.meetingDays];
      if (patch.semester1Start !== undefined) cal.semester1Start = patch.semester1Start;
      if (patch.semester1End !== undefined) cal.semester1End = patch.semester1End;
      if (patch.semester2Start !== undefined) cal.semester2Start = patch.semester2Start;
      if (patch.semester2End !== undefined) cal.semester2End = patch.semester2End;
      if (patch.referenceFileId !== undefined) cal.referenceFileId = patch.referenceFileId;
      if (patch.referenceFileName !== undefined) cal.referenceFileName = patch.referenceFileName;
      if (patch.referenceFileMime !== undefined) cal.referenceFileMime = patch.referenceFileMime;
      if (patch.referenceExcerpt !== undefined) cal.referenceExcerpt = patch.referenceExcerpt;
      if (patch.events !== undefined) cal.events = patch.events.map((e) => ({ ...e }));
      if (patch.scheduleEntries !== undefined) cal.scheduleEntries = patch.scheduleEntries.map((s) => ({ ...s }));
      cal.updatedAt = new Date();
      return cloneCalendar(cal);
    },

    async deleteAcademicCalendar(workspaceId, calendarId) {
      const cal = academicCalendarsMap.get(calendarId);
      if (!cal || cal.workspaceId !== workspaceId) return false;
      academicCalendarsMap.delete(calendarId);
      return true;
    },

    exportSnapshot() {
      return {
        users: Array.from(usersMap.entries()),
        sessions: Array.from(sessionsMap.entries()),
        recoveryCodes: Array.from(recoveryCodesMap.entries()).map(([k, set]) => [k, Array.from(set)]),
        executedJobs: Array.from(executedJobs),
        folders: Array.from(foldersMap.entries()),
        files: Array.from(filesMap.entries()),
        materials: Array.from(materialsMap.entries()),
        chunksByMaterial: Array.from(chunksByMaterial.entries()),
        shareLinks: Array.from(shareLinksMap.entries()),
        trash: Array.from(trashMap.entries()),
        auditLogs: [...auditLogs],
        academicYears: Array.from(academicYearsMap.entries()),
        classes: Array.from(classesMap.entries()),
        students: Array.from(studentsMap.entries()),
        enrollments: Array.from(enrollmentsMap.entries()),
        consents: Array.from(consentsMap.entries()),
        announcements: Array.from(announcementsMap.entries()),
        forms: Array.from(formsMap.entries()),
        formSubmissions: Array.from(formSubmissionsMap.entries()),
        curriculum: Array.from(curriculumMap.entries()),
        rpmTemplates: Array.from(rpmTemplatesMap.entries()),
        rpms: Array.from(rpmsMap.entries()),
        rpmVersions: Array.from(rpmVersionsMap.entries()),
        academicCalendars: Array.from(academicCalendarsMap.entries()),
        aiProviders: Array.from(aiProvidersMap.entries()),
        systemSettings: Array.from(systemSettingsMap.entries()),
        backupRuns: Array.from(backupRunsMap.entries()),
        phase4: phase4.exportPhase4Snapshot(),
      };
    },

    hydrateSnapshot(raw: Record<string, unknown>) {
      const loadMap = <V>(key: string, target: Map<string, V>) => {
        target.clear();
        const rows = raw[key];
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          if (Array.isArray(row) && row.length === 2 && typeof row[0] === 'string') {
            target.set(row[0], row[1] as V);
          }
        }
      };

      loadMap('users', usersMap);
      loadMap('sessions', sessionsMap);

      recoveryCodesMap.clear();
      if (Array.isArray(raw.recoveryCodes)) {
        for (const row of raw.recoveryCodes) {
          if (Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' && Array.isArray(row[1])) {
            recoveryCodesMap.set(
              row[0],
              new Set(row[1].filter((item): item is string => typeof item === 'string'))
            );
          }
        }
      }

      executedJobs.clear();
      if (Array.isArray(raw.executedJobs)) {
        for (const j of raw.executedJobs) {
          if (typeof j === 'string') executedJobs.add(j);
        }
      }

      loadMap('folders', foldersMap);
      loadMap('files', filesMap);
      loadMap('materials', materialsMap);
      loadMap('chunksByMaterial', chunksByMaterial);
      loadMap('shareLinks', shareLinksMap);
      loadMap('trash', trashMap);

      auditLogs.splice(0, auditLogs.length);
      if (Array.isArray(raw.auditLogs)) {
        for (const entry of raw.auditLogs) {
          auditLogs.push(entry as StoredAuditLog);
        }
      }

      loadMap('academicYears', academicYearsMap);
      loadMap('classes', classesMap);
      loadMap('students', studentsMap);
      loadMap('enrollments', enrollmentsMap);
      loadMap('consents', consentsMap);
      loadMap('announcements', announcementsMap);
      loadMap('forms', formsMap);
      loadMap('formSubmissions', formSubmissionsMap);
      loadMap('curriculum', curriculumMap);
      loadMap('rpmTemplates', rpmTemplatesMap);
      loadMap('rpms', rpmsMap);
      loadMap('rpmVersions', rpmVersionsMap);
      loadMap('academicCalendars', academicCalendarsMap);
      loadMap('aiProviders', aiProvidersMap);
      loadMap('systemSettings', systemSettingsMap);
      loadMap('backupRuns', backupRunsMap);

      if (raw.phase4 && typeof raw.phase4 === 'object' && !Array.isArray(raw.phase4)) {
        phase4.hydratePhase4Snapshot(raw.phase4 as Record<string, unknown>);
      }
    },

    ...phase4,

    async listAiProviderConfigs(workspaceId) {
      return Array.from(aiProvidersMap.values())
        .filter((p) => p.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((p) => ({ ...p }));
    },

    async upsertAiProviderConfig(params) {
      const existing = Array.from(aiProvidersMap.values()).find(
        (p) => p.workspaceId === params.workspaceId && p.provider === params.provider
      );
      const entry: StoredAiProviderConfig = {
        id: existing?.id ?? randomUUID(),
        workspaceId: params.workspaceId,
        provider: params.provider,
        apiKeyCiphertext: params.apiKeyCiphertext,
        apiKeyIv: params.apiKeyIv,
        apiKeyLast4: params.apiKeyLast4,
        dailyBudgetUsd: params.dailyBudgetUsd,
        monthlyBudgetUsd: params.monthlyBudgetUsd,
        createdAt: new Date(),
      };
      aiProvidersMap.set(entry.id, entry);
      return { ...entry };
    },

    async deleteAiProviderConfig(workspaceId, providerId) {
      const target = aiProvidersMap.get(providerId);
      if (!target || target.workspaceId !== workspaceId) return false;
      aiProvidersMap.delete(providerId);
      return true;
    },

    async getSystemSetting<T = unknown>(workspaceId: string, key: string): Promise<T | null> {
      const entry = systemSettingsMap.get(`${workspaceId}::${key}`);
      if (!entry) return null;
      return structuredClone(entry.valueJson) as T;
    },

    async upsertSystemSetting(workspaceId, key, valueJson) {
      systemSettingsMap.set(`${workspaceId}::${key}`, {
        workspaceId,
        key,
        valueJson: structuredClone(valueJson),
        updatedAt: new Date(),
      });
    },

    async listWorkspaceIds() {
      const ids = new Set<string>();
      for (const u of usersMap.values()) {
        if (u.workspaceId) {
          ids.add(u.workspaceId);
        }
      }
      return ids.size > 0 ? Array.from(ids) : ['ws-default'];
    },

    async listBackupRuns(limit = 20) {
      return Array.from(backupRunsMap.values())
        .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
        .slice(0, limit)
        .map((r) => ({ ...r }));
    },

    async getBackupRunById(backupId) {
      const found = backupRunsMap.get(backupId);
      return found ? { ...found } : null;
    },

    async markBackupRestoreVerified(backupId, verifiedAt) {
      const existing = backupRunsMap.get(backupId);
      if (!existing) return null;
      existing.restoreVerifiedAt = verifiedAt;
      return { ...existing };
    },

    async recordBackupRun(params) {
      const now = new Date();
      const entry: StoredBackupRun = {
        id: randomUUID(),
        startedAt: now,
        completedAt: params.completedAt ?? now,
        targetBucket: params.targetBucket,
        objectKey: params.objectKey,
        sha256Checksum: params.sha256Checksum,
        sizeBytes: params.sizeBytes,
        status: params.status,
        restoreVerifiedAt: params.restoreVerifiedAt ?? null,
      };
      backupRunsMap.set(entry.id, entry);
      return { ...entry };
    },
  };
}
