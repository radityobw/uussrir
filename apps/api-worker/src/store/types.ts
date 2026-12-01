import type {
  AssessmentCategory,
  AssessmentMode,
  AssessmentQuestion,
  AssessmentStatus,
  CalendarEvent,
  CalendarMeetingSlot,
  CalendarWeekday,
  FolderScope,
  FormPurpose,
  FormSchemaDef,
  IntegritySeverity,
  MaterialVisibility,
  PacingMode,
  ProjectorPrivacyMode,
  RpmContent,
  RpmStandardType,
  TrashEntityType,
} from '@uussrir/validators';

export interface StoredUser {
  id: string;
  workspaceId: string;
  role: 'owner' | 'student';
  username: string;
  email: string | null;
  displayName: string;
  passwordHash: string;
  mfaEnabled: boolean;
  mfaSecretEnc: string | null;
  mfaSecretIv: string | null;
  enrolledClassIds?: string[];
}

export interface StoredSession {
  id: string;
  userId: string;
  workspaceId: string;
  tokenHash: string;
  mfaVerified: boolean;
  expiresAt: Date;
}

export interface AuthStore {
  findUserByIdentifier(identifier: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  updateUserMfa(userId: string, params: { secretEnc: string; secretIv: string; enabled: boolean }): Promise<void>;
  updateUserPassword?(userId: string, passwordHash: string): Promise<void>;
  saveRecoveryCodes(userId: string, hashes: string[]): Promise<void>;
  consumeRecoveryCode?(userId: string, codeHash: string): Promise<boolean>;
  createSession(session: Omit<StoredSession, 'id'>): Promise<StoredSession>;
  findSessionByTokenHash(tokenHash: string): Promise<StoredSession | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  deleteSessionsForUser?(userId: string, keepTokenHash?: string): Promise<void>;
  markJobExecuted(jobId: string): Promise<boolean>;
}

export interface StoredFolder {
  id: string;
  workspaceId: string;
  scope: FolderScope;
  parentId: string | null;
  name: string;
  deletedAt: Date | null;
  purgeAt: Date | null;
  createdAt: Date;
}

export interface StoredFile {
  id: string;
  workspaceId: string;
  storageKey: string;
  bucket: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string | null;
  scanStatus: 'pending_upload' | 'processing' | 'ready' | 'rejected';
  exifStripped: boolean;
  extractedText: string | null;
  createdAt: Date;
}

export interface StoredMaterial {
  id: string;
  workspaceId: string;
  folderId: string | null;
  title: string;
  subject: string;
  description: string;
  contentText: string;
  visibility: MaterialVisibility;
  currentFileId: string | null;
  classIds: string[];
  ragStatus: 'idle' | 'queued' | 'indexed' | 'failed';
  ragIndexedAt: Date | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredMaterialChunk {
  id: string;
  workspaceId: string;
  materialId: string;
  chunkIndex: number;
  pageNumber: number;
  content: string;
  embeddingJson: number[];
  createdAt: Date;
}

export interface RagChunkCandidate {
  chunk: StoredMaterialChunk;
  material: StoredMaterial;
}

export interface StoredShareLink {
  id: string;
  workspaceId: string;
  resourceType: 'material' | 'form' | 'assessment';
  resourceId: string;
  tokenHash: string;
  accessCodeHash: string | null;
  maxAttempts: number | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface StoredDeletionRecord {
  id: string;
  workspaceId: string;
  entityType: TrashEntityType;
  entityId: string;
  entityTitleSnapshot: string | null;
  originalLocation: string | null;
  deletionOrigin: string;
  deletedBy: string | null;
  deletedAt: Date;
  purgeAt: Date;
  restoredAt: Date | null;
  purgedAt: Date | null;
}

export interface StoredAuditLog {
  id: string;
  workspaceId: string;
  actorType: 'owner' | 'student' | 'guest' | 'ai_class_b' | 'system';
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export type RestoreOutcome =
  | { status: 'not_found' }
  | { status: 'already_resolved' }
  | { status: 'cancelled' }
  | { status: 'conflict'; entityType: TrashEntityType; currentName: string; suggestedName: string }
  | { status: 'restored'; entityType: TrashEntityType; entityId: string; restoredName: string };

export type PurgeOutcome =
  | { status: 'not_found' }
  | { status: 'already_resolved' }
  | { status: 'purged'; entityType: TrashEntityType; entityId: string; deletedStorageKeys: string[] };

export interface Phase1Store {
  // Folders
  listActiveFolders(workspaceId: string, scope?: FolderScope): Promise<StoredFolder[]>;
  getActiveFolder(workspaceId: string, folderId: string): Promise<StoredFolder | null>;
  findActiveFolderByName(
    workspaceId: string,
    parentId: string | null,
    name: string,
    scope?: FolderScope
  ): Promise<StoredFolder | null>;
  createFolder(params: {
    workspaceId: string;
    scope?: FolderScope;
    parentId: string | null;
    name: string;
  }): Promise<StoredFolder>;
  updateFolder(
    workspaceId: string,
    folderId: string,
    patch: { name?: string; parentId?: string | null }
  ): Promise<StoredFolder | null>;
  softDeleteFolder(params: {
    workspaceId: string;
    folderId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ folder: StoredFolder; record: StoredDeletionRecord } | null>;

  // Files
  createPendingFile(params: {
    workspaceId: string;
    storageKey: string;
    bucket: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<StoredFile>;
  findFileById(workspaceId: string, fileId: string): Promise<StoredFile | null>;
  findFileByObjectKey(objectKey: string): Promise<StoredFile | null>;
  markFileReady(
    fileId: string,
    params: { sha256Hash: string; sizeBytes: number; exifStripped: boolean; extractedText?: string | null }
  ): Promise<StoredFile | null>;
  markFileRejected(fileId: string): Promise<StoredFile | null>;

  // Materials
  listAccessibleMaterials(params: {
    workspaceId: string;
    role: 'owner' | 'student';
    enrolledClassIds: string[];
    folderId?: string;
    visibility?: MaterialVisibility;
    search?: string;
  }): Promise<StoredMaterial[]>;
  getActiveMaterialById(workspaceId: string, materialId: string): Promise<StoredMaterial | null>;
  canAccessMaterial(material: StoredMaterial, params: { role: 'owner' | 'student'; enrolledClassIds: string[] }): boolean;
  createMaterial(params: {
    workspaceId: string;
    folderId: string | null;
    title: string;
    subject: string;
    description: string;
    contentText: string;
    visibility: MaterialVisibility;
    classIds: string[];
    currentFileId: string | null;
  }): Promise<StoredMaterial>;
  updateMaterial(
    workspaceId: string,
    materialId: string,
    patch: {
      title?: string;
      subject?: string;
      description?: string;
      contentText?: string;
      folderId?: string | null;
      visibility?: MaterialVisibility;
      classIds?: string[];
      ragStatus?: StoredMaterial['ragStatus'];
      ragIndexedAt?: Date | null;
    }
  ): Promise<StoredMaterial | null>;
  softDeleteMaterial(params: {
    workspaceId: string;
    materialId: string;
    deletedBy: string;
    purgeAt: Date;
    origin?: string;
  }): Promise<{ material: StoredMaterial; record: StoredDeletionRecord } | null>;

  // Hybrid RAG chunks
  replaceMaterialChunks(
    workspaceId: string,
    materialId: string,
    chunks: Array<{ chunkIndex: number; pageNumber: number; content: string; embeddingJson: number[] }>
  ): Promise<StoredMaterialChunk[]>;
  listAccessibleChunksForRag(params: {
    workspaceId: string;
    role: 'owner' | 'student';
    enrolledClassIds: string[];
    subject?: string;
    folderId?: string;
  }): Promise<RagChunkCandidate[]>;

  // Share links
  createShareLink(params: {
    workspaceId: string;
    resourceType: 'material' | 'form' | 'assessment';
    resourceId: string;
    tokenHash: string;
    accessCodeHash: string | null;
    maxAttempts: number | null;
    expiresAt: Date | null;
  }): Promise<StoredShareLink>;
  findShareLinkByTokenHash(tokenHash: string): Promise<StoredShareLink | null>;

  // Smart Trash
  listTrashRecords(workspaceId: string, entityType?: TrashEntityType): Promise<StoredDeletionRecord[]>;
  findTrashRecord(workspaceId: string, recordId: string): Promise<StoredDeletionRecord | null>;
  restoreTrashRecord(params: {
    workspaceId: string;
    recordId: string;
    actorId: string;
    conflictResolution: 'fail' | 'rename' | 'cancel';
  }): Promise<RestoreOutcome>;
  purgeTrashRecord(params: {
    workspaceId: string;
    recordId: string;
    actorId: string;
  }): Promise<PurgeOutcome>;
  listExpiredTrashRecords(now: Date): Promise<StoredDeletionRecord[]>;

  // Audit logs
  appendAuditLog(entry: Omit<StoredAuditLog, 'id' | 'createdAt'>): Promise<StoredAuditLog>;
  listAuditLogs(workspaceId: string, limit?: number): Promise<StoredAuditLog[]>;
}

export interface StoredAcademicYear {
  id: string;
  workspaceId: string;
  label: string;
  semester: '1' | '2';
  isActive: boolean;
  createdAt: Date;
}

export interface StoredClass {
  id: string;
  workspaceId: string;
  academicYearId: string;
  name: string;
  gradeLevel: string;
  deletedAt: Date | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredStudentProfile {
  id: string;
  workspaceId: string;
  userId: string | null;
  studentCode: string;
  fullName: string;
  email: string | null;
  guardianName: string | null;
  guardianContact: string | null;
  isMinor: boolean;
  accountStatus: 'pending_consent' | 'ready_for_activation' | 'active' | 'revoked';
  activationTokenHash: string | null;
  activationExpiresAt: Date | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredEnrollment {
  id: string;
  workspaceId: string;
  studentId: string;
  classId: string;
  academicYearId: string;
  status: 'active' | 'promoted' | 'graduated' | 'transferred';
  deletedAt: Date | null;
  createdAt: Date;
}

export interface StoredConsent {
  id: string;
  workspaceId: string;
  studentId: string;
  consentType: 'account_activation' | 'voice_assessment' | 'cross_border_ai';
  policyVersion: string;
  guardianName: string;
  guardianRelation: string;
  status: 'pending' | 'granted' | 'revoked';
  grantedAt: Date | null;
  revokedAt: Date | null;
  evidenceMeta: Record<string, unknown> | null;
  createdAt: Date;
}

export interface StoredAnnouncement {
  id: string;
  workspaceId: string;
  classId: string | null;
  title: string;
  body: string;
  deletedAt: Date | null;
  createdAt: Date;
}

export interface StoredForm {
  id: string;
  workspaceId: string;
  folderId: string | null;
  title: string;
  purpose: FormPurpose;
  schemaJson: FormSchemaDef;
  maxSubmissions: number | null;
  status: 'draft' | 'published' | 'closed';
  deletedAt: Date | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredFormSubmission {
  id: string;
  workspaceId: string;
  formId: string;
  answersJson: Record<string, unknown>;
  consentMeta: Record<string, unknown> | null;
  provisionedStudentId: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  deletedAt: Date | null;
  createdAt: Date;
}

export interface Phase2Store {
  // Academic years & classes
  listAcademicYears(workspaceId: string): Promise<StoredAcademicYear[]>;
  createAcademicYear(params: {
    workspaceId: string;
    label: string;
    semester: '1' | '2';
    isActive: boolean;
  }): Promise<StoredAcademicYear>;
  updateAcademicYear(
    workspaceId: string,
    academicYearId: string,
    patch: { label?: string; semester?: '1' | '2'; isActive?: boolean }
  ): Promise<StoredAcademicYear | null>;
  deleteAcademicYear(
    workspaceId: string,
    academicYearId: string
  ): Promise<{ deleted: boolean; reason?: 'has_classes' | 'not_found' }>;
  listActiveClasses(workspaceId: string): Promise<StoredClass[]>;
  getActiveClassById(workspaceId: string, classId: string): Promise<StoredClass | null>;
  findActiveClassByName(workspaceId: string, academicYearId: string, name: string): Promise<StoredClass | null>;
  createClass(params: {
    workspaceId: string;
    academicYearId: string;
    name: string;
    gradeLevel: string;
  }): Promise<StoredClass>;
  updateClass(
    workspaceId: string,
    classId: string,
    patch: { name?: string; gradeLevel?: string; academicYearId?: string }
  ): Promise<StoredClass | null>;
  softDeleteClass(params: {
    workspaceId: string;
    classId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ cls: StoredClass; record: StoredDeletionRecord } | null>;
  listClassRoster(
    workspaceId: string,
    classId: string
  ): Promise<Array<{ student: StoredStudentProfile; enrollment: StoredEnrollment }>>;

  // Students & multi-year enrollments
  listActiveStudents(workspaceId: string): Promise<StoredStudentProfile[]>;
  getActiveStudentById(workspaceId: string, studentId: string): Promise<StoredStudentProfile | null>;
  getActiveStudentByUserId(workspaceId: string, userId: string): Promise<StoredStudentProfile | null>;
  findActiveStudentByCode(workspaceId: string, studentCode: string): Promise<StoredStudentProfile | null>;
  createStudentProfile(params: {
    workspaceId: string;
    studentCode: string;
    fullName: string;
    email?: string | null;
    guardianName?: string | null;
    guardianContact?: string | null;
    isMinor?: boolean;
  }): Promise<StoredStudentProfile>;
  updateStudentProfile(
    workspaceId: string,
    studentId: string,
    patch: {
      studentCode?: string;
      fullName?: string;
      email?: string | null;
      guardianName?: string | null;
      guardianContact?: string | null;
      isMinor?: boolean;
    }
  ): Promise<StoredStudentProfile | null>;
  softDeleteStudentProfile(params: {
    workspaceId: string;
    studentId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ student: StoredStudentProfile; record: StoredDeletionRecord } | null>;
  listStudentEnrollments(
    workspaceId: string,
    studentId: string
  ): Promise<Array<StoredEnrollment & { className?: string; academicYearLabel?: string; semester?: string }>>;
  enrollStudent(params: {
    workspaceId: string;
    studentId: string;
    classId: string;
    academicYearId: string;
  }): Promise<StoredEnrollment>;
  promoteStudent(params: {
    workspaceId: string;
    studentId: string;
    targetClassId: string;
    targetAcademicYearId: string;
  }): Promise<StoredEnrollment>;

  // UU PDP consents & single-use activation
  listStudentConsents(workspaceId: string, studentId: string): Promise<StoredConsent[]>;
  grantConsent(params: {
    workspaceId: string;
    studentId: string;
    consentType: 'account_activation' | 'voice_assessment' | 'cross_border_ai';
    policyVersion: string;
    guardianName: string;
    guardianRelation: string;
    evidenceMeta?: Record<string, unknown>;
  }): Promise<StoredConsent>;
  revokeConsent(workspaceId: string, consentId: string): Promise<StoredConsent | null>;
  hasGrantedConsent(
    workspaceId: string,
    studentId: string,
    consentType: 'account_activation' | 'voice_assessment' | 'cross_border_ai'
  ): Promise<boolean>;
  setStudentActivationToken(
    workspaceId: string,
    studentId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<StoredStudentProfile | null>;
  findStudentByActivationTokenHash(tokenHash: string): Promise<StoredStudentProfile | null>;
  activateStudentUserAccount(params: {
    workspaceId: string;
    studentId: string;
    passwordHash: string;
    email?: string | null;
  }): Promise<{ user: StoredUser; student: StoredStudentProfile }>;

  // Announcements
  listAccessibleAnnouncements(params: {
    workspaceId: string;
    role: 'owner' | 'student';
    enrolledClassIds: string[];
    classId?: string;
  }): Promise<StoredAnnouncement[]>;
  createAnnouncement(params: {
    workspaceId: string;
    classId: string | null;
    title: string;
    body: string;
  }): Promise<StoredAnnouncement>;
  updateAnnouncement(
    workspaceId: string,
    announcementId: string,
    patch: { classId?: string | null; title?: string; body?: string }
  ): Promise<StoredAnnouncement | null>;
  softDeleteAnnouncement(workspaceId: string, announcementId: string): Promise<boolean>;

  // Forms & submissions
  listActiveForms(workspaceId: string): Promise<StoredForm[]>;
  getActiveFormById(workspaceId: string, formId: string): Promise<StoredForm | null>;
  createForm(params: {
    workspaceId: string;
    folderId?: string | null;
    title: string;
    purpose: FormPurpose;
    status: 'draft' | 'published' | 'closed';
    maxSubmissions: number | null;
    schemaJson: FormSchemaDef;
  }): Promise<StoredForm>;
  updateForm(
    workspaceId: string,
    formId: string,
    patch: {
      folderId?: string | null;
      title?: string;
      purpose?: FormPurpose;
      status?: 'draft' | 'published' | 'closed';
      maxSubmissions?: number | null;
      schemaJson?: FormSchemaDef;
    }
  ): Promise<StoredForm | null>;
  softDeleteForm(params: {
    workspaceId: string;
    formId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ form: StoredForm; record: StoredDeletionRecord } | null>;
  listFormSubmissions(workspaceId: string, formId: string): Promise<StoredFormSubmission[]>;
  countFormSubmissions(workspaceId: string, formId: string): Promise<number>;
  createFormSubmission(params: {
    workspaceId: string;
    formId: string;
    answersJson: Record<string, unknown>;
    consentMeta: Record<string, unknown> | null;
  }): Promise<StoredFormSubmission>;
  getFormSubmissionById(workspaceId: string, formId: string, subId: string): Promise<StoredFormSubmission | null>;
  updateFormSubmissionStatus(
    workspaceId: string,
    subId: string,
    params: { approvalStatus: 'approved' | 'rejected'; provisionedStudentId?: string | null }
  ): Promise<StoredFormSubmission | null>;
}

export interface StoredCurriculumItem {
  id: string;
  workspaceId: string;
  subject: string;
  phase: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  topic: string;
  cpText: string;
  tpList: string[];
  linkedMaterialIds: string[];
  deletedAt: Date | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredRpmTemplate {
  id: string;
  workspaceId: string;
  name: string;
  standardType: RpmStandardType;
  description: string;
  defaultContent: RpmContent;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredRpmDocument {
  id: string;
  workspaceId: string;
  folderId: string | null;
  title: string;
  subject: string;
  gradeLevel: '7' | '8' | '9';
  semester: '1' | '2';
  standardType: RpmStandardType;
  currentVersionNumber: number;
  content: RpmContent;
  deletedAt: Date | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredRpmVersion {
  id: string;
  workspaceId: string;
  rpmDocumentId: string;
  versionNumber: number;
  titleSnapshot: string;
  content: RpmContent;
  changeSummary: string;
  createdBy: string | null;
  createdAt: Date;
}

export interface Phase3Store {
  // Curriculum repository
  listActiveCurriculum(
    workspaceId: string,
    filters?: { gradeLevel?: string; semester?: string; subject?: string }
  ): Promise<StoredCurriculumItem[]>;
  getActiveCurriculumById(workspaceId: string, itemId: string): Promise<StoredCurriculumItem | null>;
  createCurriculumItem(params: {
    workspaceId: string;
    subject: string;
    phase: string;
    gradeLevel: '7' | '8' | '9';
    semester: '1' | '2';
    topic: string;
    cpText: string;
    tpList: string[];
    linkedMaterialIds: string[];
  }): Promise<StoredCurriculumItem>;
  updateCurriculumItem(
    workspaceId: string,
    itemId: string,
    patch: Partial<{
      subject: string;
      phase: string;
      gradeLevel: '7' | '8' | '9';
      semester: '1' | '2';
      topic: string;
      cpText: string;
      tpList: string[];
      linkedMaterialIds: string[];
    }>
  ): Promise<StoredCurriculumItem | null>;
  softDeleteCurriculumItem(params: {
    workspaceId: string;
    itemId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ item: StoredCurriculumItem; record: StoredDeletionRecord } | null>;

  // RPM templates
  listRpmTemplates(workspaceId: string): Promise<StoredRpmTemplate[]>;
  createRpmTemplate(params: {
    workspaceId: string;
    name: string;
    standardType: RpmStandardType;
    description: string;
    defaultContent: RpmContent;
  }): Promise<StoredRpmTemplate>;
  updateRpmTemplate(
    workspaceId: string,
    templateId: string,
    patch: Partial<{
      name: string;
      standardType: RpmStandardType;
      description: string;
      defaultContent: RpmContent;
    }>
  ): Promise<StoredRpmTemplate | null>;
  deleteRpmTemplate(workspaceId: string, templateId: string): Promise<boolean>;

  // RPM documents & versions
  listActiveRpms(
    workspaceId: string,
    filters?: { gradeLevel?: string; semester?: string; standardType?: RpmStandardType; q?: string }
  ): Promise<StoredRpmDocument[]>;
  getActiveRpmById(workspaceId: string, rpmId: string): Promise<StoredRpmDocument | null>;
  createRpmDocument(params: {
    workspaceId: string;
    folderId?: string | null;
    title: string;
    subject: string;
    gradeLevel: '7' | '8' | '9';
    semester: '1' | '2';
    standardType: RpmStandardType;
    content: RpmContent;
    changeSummary: string;
    createdBy: string;
  }): Promise<{ rpm: StoredRpmDocument; version: StoredRpmVersion }>;
  updateRpmDocument(params: {
    workspaceId: string;
    rpmId: string;
    folderId?: string | null;
    title?: string;
    subject?: string;
    gradeLevel?: '7' | '8' | '9';
    semester?: '1' | '2';
    standardType?: RpmStandardType;
    content?: RpmContent;
    changeSummary: string;
    updatedBy: string;
  }): Promise<{ rpm: StoredRpmDocument; version: StoredRpmVersion } | null>;
  moveRpmDocument(
    workspaceId: string,
    rpmId: string,
    folderId: string | null
  ): Promise<StoredRpmDocument | null>;
  duplicateRpmDocument(params: {
    workspaceId: string;
    sourceRpmId: string;
    title?: string;
    gradeLevel?: '7' | '8' | '9';
    semester?: '1' | '2';
    className?: string;
    createdBy: string;
  }): Promise<{ rpm: StoredRpmDocument; version: StoredRpmVersion } | null>;
  softDeleteRpmDocument(params: {
    workspaceId: string;
    rpmId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ rpm: StoredRpmDocument; record: StoredDeletionRecord } | null>;
  listRpmVersions(workspaceId: string, rpmId: string): Promise<StoredRpmVersion[]>;
  restoreRpmVersion(params: {
    workspaceId: string;
    rpmId: string;
    versionNumber: number;
    actorId: string;
  }): Promise<{ rpm: StoredRpmDocument; version: StoredRpmVersion } | null>;

  // Academic Calendars (1-year 2-semester planning)
  listAcademicCalendars(workspaceId: string): Promise<StoredAcademicCalendar[]>;
  getAcademicCalendarById(workspaceId: string, calendarId: string): Promise<StoredAcademicCalendar | null>;
  createAcademicCalendar(params: {
    workspaceId: string;
    academicYearId: string | null;
    title: string;
    schoolName: string;
    subject: string;
    gradeLevel: '7' | '8' | '9';
    meetingsPerWeek: number;
    meetingDays: CalendarWeekday[];
    semester1Start: string;
    semester1End: string;
    semester2Start: string;
    semester2End: string;
    referenceFileId: string | null;
    referenceFileName: string | null;
    referenceFileMime: string | null;
    referenceExcerpt: string;
    events: CalendarEvent[];
    scheduleEntries: CalendarMeetingSlot[];
  }): Promise<StoredAcademicCalendar>;
  updateAcademicCalendar(
    workspaceId: string,
    calendarId: string,
    patch: Partial<{
      academicYearId: string | null;
      title: string;
      schoolName: string;
      subject: string;
      gradeLevel: '7' | '8' | '9';
      meetingsPerWeek: number;
      meetingDays: CalendarWeekday[];
      semester1Start: string;
      semester1End: string;
      semester2Start: string;
      semester2End: string;
      referenceFileId: string | null;
      referenceFileName: string | null;
      referenceFileMime: string | null;
      referenceExcerpt: string;
      events: CalendarEvent[];
      scheduleEntries: CalendarMeetingSlot[];
    }>
  ): Promise<StoredAcademicCalendar | null>;
  deleteAcademicCalendar(workspaceId: string, calendarId: string): Promise<boolean>;
}

export interface StoredAcademicCalendar {
  id: string;
  workspaceId: string;
  academicYearId: string | null;
  title: string;
  schoolName: string;
  subject: string;
  gradeLevel: '7' | '8' | '9';
  meetingsPerWeek: number;
  meetingDays: CalendarWeekday[];
  semester1Start: string;
  semester1End: string;
  semester2Start: string;
  semester2End: string;
  referenceFileId: string | null;
  referenceFileName: string | null;
  referenceFileMime: string | null;
  referenceExcerpt: string;
  events: CalendarEvent[];
  scheduleEntries: CalendarMeetingSlot[];
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredAssessment {
  id: string;
  workspaceId: string;
  folderId: string | null;
  classId: string | null;
  academicYearId: string | null;
  title: string;
  category: AssessmentCategory;
  mode: AssessmentMode;
  durationMinutes: number;
  startAt: Date | null;
  endAt: Date | null;
  maxAttempts: number;
  requireSeb: boolean;
  sebConfigKeyHash: string | null;
  status: AssessmentStatus;
  deletedAt: Date | null;
  purgeAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredAssessmentVersion {
  id: string;
  workspaceId: string;
  assessmentId: string;
  versionNumber: number;
  questionsSnapshot: AssessmentQuestion[];
  answerKeysSnapshot: Record<string, unknown>;
  lockedAt: Date;
}

export interface StoredLiveSession {
  id: string;
  workspaceId: string;
  assessmentVersionId: string;
  classId: string | null;
  academicYearId: string | null;
  hostUserId: string;
  roomPin: string;
  pacingMode: PacingMode;
  projectorPrivacyMode: ProjectorPrivacyMode;
  currentQuestionIndex: number;
  maxParticipants: number;
  isLocked: boolean;
  status: 'lobby' | 'active' | 'paused' | 'ended';
  startedAt: Date | null;
  pausedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
}

export interface StoredAssessmentAttempt {
  id: string;
  workspaceId: string;
  assessmentVersionId: string;
  liveSessionId: string | null;
  studentId: string | null;
  guestName: string | null;
  participantTokenHash: string | null;
  kickedAt: Date | null;
  attemptNumber: number;
  status: 'in_progress' | 'submitted' | 'auto_submitted' | 'graded';
  startedAt: Date;
  accommodationMinutes: number;
  effectiveDeadline: Date;
  lastHeartbeatAt: Date | null;
  submittedAt: Date | null;
  questionOrder: string[];
}

export interface StoredAssessmentAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  answerPayload: unknown;
  autoScore: number | null;
  aiDraftScore: number | null;
  finalScore: number | null;
  savedAt: Date;
}

export interface StoredIntegrityEvent {
  id: string;
  attemptId: string;
  eventType: string;
  severity: IntegritySeverity;
  metadata: Record<string, unknown> | null;
  serverTs: Date;
}

export interface StoredGradeItem {
  id: string;
  workspaceId: string;
  classId: string | null;
  assessmentId: string | null;
  title: string;
  category: string;
  weight: number;
  maxScore: number;
  deletedAt: Date | null;
  createdAt: Date;
}

export interface StoredGrade {
  id: string;
  workspaceId: string;
  gradeItemId: string | null;
  studentId: string | null;
  studentNameSnapshot: string;
  classNameSnapshot: string;
  assessmentTitleSnapshot: string;
  score: number;
  status: 'auto_draft' | 'ai_draft' | 'needs_review' | 'confirmed' | 'published';
  confirmedBy: string | null;
  confirmedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
}

export interface StoredGradeHistory {
  id: string;
  gradeId: string;
  oldScore: number | null;
  newScore: number;
  oldStatus: string | null;
  newStatus: string;
  actorId: string;
  reason: string | null;
  createdAt: Date;
}

export interface StoredAiMutationSnapshot {
  id: string;
  workspaceId: string;
  conversationId: string | null;
  targetTable: string;
  targetId: string;
  operation: 'update' | 'soft_delete';
  beforeState: Record<string, unknown>;
  undoneAt: Date | null;
  createdAt: Date;
}

export interface StoredAiWorkflow {
  id: string;
  workspaceId: string;
  toolName: string;
  tier: number;
  argsJson: Record<string, unknown>;
  status: 'awaiting_confirmation' | 'completed' | 'cancelled';
  resultJson: Record<string, unknown> | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

export interface StoredAiProviderConfig {
  id: string;
  workspaceId: string;
  provider: 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'local';
  apiKeyCiphertext: string;
  apiKeyIv: string;
  apiKeyLast4: string;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  createdAt: Date;
}

export interface StoredGradingJob {
  id: string;
  workspaceId: string;
  jobType: 'ocr_photo' | 'stt_voice';
  sheetGroupId: string | null;
  pageOrder: number;
  artifactFileId: string | null;
  studentId: string | null;
  attemptId: string | null;
  questionId: string | null;
  gradeItemId: string | null;
  piiMasked: boolean;
  extractedText: string | null;
  confidenceScore: number | null;
  status: 'pending' | 'ready' | 'needs_review' | 'finalized';
  finalizedAt: Date | null;
  retentionExpiresAt: Date | null;
  artifactDeletedAt: Date | null;
  createdAt: Date;
}

export interface Phase4Store {
  // Assessments & immutable versions
  listActiveAssessments(workspaceId: string): Promise<StoredAssessment[]>;
  getActiveAssessmentById(workspaceId: string, assessmentId: string): Promise<StoredAssessment | null>;
  createAssessment(params: {
    workspaceId: string;
    folderId?: string | null;
    classId?: string | null;
    academicYearId?: string | null;
    title: string;
    category: AssessmentCategory;
    mode: AssessmentMode;
    durationMinutes: number;
    startAt: Date | null;
    endAt: Date | null;
    maxAttempts: number;
    requireSeb?: boolean;
    sebConfigKeyHash?: string | null;
    questions: AssessmentQuestion[];
  }): Promise<{ assessment: StoredAssessment; version: StoredAssessmentVersion }>;
  updateAssessment(params: {
    workspaceId: string;
    assessmentId: string;
    folderId?: string | null;
    classId?: string | null;
    academicYearId?: string | null;
    title?: string;
    category?: AssessmentCategory;
    mode?: AssessmentMode;
    durationMinutes?: number;
    startAt?: Date | null;
    endAt?: Date | null;
    maxAttempts?: number;
    requireSeb?: boolean;
    sebConfigKeyHash?: string | null;
    questions?: AssessmentQuestion[];
  }): Promise<{ assessment: StoredAssessment; version: StoredAssessmentVersion } | null>;
  publishAssessment(
    workspaceId: string,
    assessmentId: string
  ): Promise<{ assessment: StoredAssessment; version: StoredAssessmentVersion } | null>;
  softDeleteAssessment(params: {
    workspaceId: string;
    assessmentId: string;
    deletedBy: string;
    purgeAt: Date;
  }): Promise<{ assessment: StoredAssessment; record: StoredDeletionRecord } | null>;
  getAssessmentVersionById(versionId: string): Promise<StoredAssessmentVersion | null>;
  getLatestAssessmentVersion(workspaceId: string, assessmentId: string): Promise<StoredAssessmentVersion | null>;
  countAttemptsForVersion(versionId: string): Promise<number>;

  // Attempts, answers & integrity telemetry
  getAttemptById(attemptId: string): Promise<StoredAssessmentAttempt | null>;
  listAttemptsByVersion(workspaceId: string, assessmentVersionId: string): Promise<StoredAssessmentAttempt[]>;
  listAttemptsByLiveSession(workspaceId: string, liveSessionId: string): Promise<StoredAssessmentAttempt[]>;
  countStudentAttemptsForAssessment(workspaceId: string, assessmentId: string, studentId: string): Promise<number>;
  createAssessmentAttempt(params: {
    workspaceId: string;
    assessmentVersionId: string;
    liveSessionId: string | null;
    studentId: string | null;
    guestName: string | null;
    participantTokenHash: string | null;
    attemptNumber: number;
    effectiveDeadline: Date;
    questionOrder: string[];
  }): Promise<StoredAssessmentAttempt>;
  updateAttemptDeadline(
    workspaceId: string,
    attemptId: string,
    params: { accommodationMinutes: number; effectiveDeadline: Date }
  ): Promise<StoredAssessmentAttempt | null>;
  updateAttemptHeartbeat(attemptId: string, at: Date): Promise<StoredAssessmentAttempt | null>;
  submitAttemptAtomic(attemptId: string, submittedAt: Date): Promise<StoredAssessmentAttempt | null>;
  listAttemptAnswers(attemptId: string): Promise<StoredAssessmentAnswer[]>;
  upsertAttemptAnswers(
    attemptId: string,
    items: Array<{ questionId: string; payload: unknown }>
  ): Promise<StoredAssessmentAnswer[]>;
  setAttemptAnswerAutoScores(attemptId: string, scores: Array<{ questionId: string; autoScore: number }>): Promise<void>;
  setAttemptAnswerAiDraftScore(attemptId: string, questionId: string, aiDraftScore: number): Promise<void>;
  listIntegrityEvents(attemptId: string): Promise<StoredIntegrityEvent[]>;
  appendIntegrityEvents(
    attemptId: string,
    events: Array<{ eventType: string; severity: IntegritySeverity; metadata?: Record<string, unknown> }>
  ): Promise<{ inserted: number; total: number; capped: boolean }>;

  // Live Classroom & Smartboard
  createLiveSession(params: {
    workspaceId: string;
    assessmentVersionId: string;
    classId?: string | null;
    academicYearId?: string | null;
    hostUserId: string;
    roomPin: string;
    pacingMode: PacingMode;
    projectorPrivacyMode: ProjectorPrivacyMode;
    maxParticipants: number;
  }): Promise<StoredLiveSession>;
  getLiveSessionById(sessionId: string): Promise<StoredLiveSession | null>;
  findActiveLiveSessionByPin(roomPin: string): Promise<StoredLiveSession | null>;
  listLiveSessions(workspaceId: string): Promise<StoredLiveSession[]>;
  updateLiveSession(
    workspaceId: string,
    sessionId: string,
    patch: Partial<{
      status: StoredLiveSession['status'];
      isLocked: boolean;
      currentQuestionIndex: number;
      startedAt: Date | null;
      pausedAt: Date | null;
      endedAt: Date | null;
    }>
  ): Promise<StoredLiveSession | null>;
  kickAttemptFromLiveSession(
    workspaceId: string,
    sessionId: string,
    attemptId: string
  ): Promise<StoredAssessmentAttempt | null>;

  // Gradebook & Append-only history
  listGradeItems(workspaceId: string): Promise<StoredGradeItem[]>;
  getOrCreateGradeItemForAssessment(params: {
    workspaceId: string;
    classId?: string | null;
    assessmentId: string;
    title: string;
    category: string;
    maxScore: number;
  }): Promise<StoredGradeItem>;
  createGradeItem(params: {
    workspaceId: string;
    classId: string | null;
    assessmentId: string | null;
    title: string;
    category: string;
    weight: number;
    maxScore: number;
  }): Promise<StoredGradeItem>;
  listGrades(workspaceId: string): Promise<StoredGrade[]>;
  listPublishedStudentGrades(workspaceId: string, studentId: string): Promise<StoredGrade[]>;
  getGradeById(workspaceId: string, gradeId: string): Promise<StoredGrade | null>;
  upsertGradeFromAttempt(params: {
    workspaceId: string;
    gradeItemId: string;
    studentId: string | null;
    studentNameSnapshot: string;
    classNameSnapshot: string;
    assessmentTitleSnapshot: string;
    score: number;
    status: StoredGrade['status'];
  }): Promise<StoredGrade>;
  confirmOrPublishGrade(params: {
    workspaceId: string;
    gradeId: string;
    score: number;
    status: 'confirmed' | 'published';
    actorId: string;
    reason: string;
  }): Promise<{ grade: StoredGrade; history: StoredGradeHistory } | null>;
  createManualGrade(params: {
    workspaceId: string;
    studentId: string | null;
    studentNameSnapshot: string;
    classNameSnapshot: string;
    assessmentTitleSnapshot: string;
    score: number;
    status: 'confirmed' | 'published';
    actorId: string;
    reason: string;
  }): Promise<{ grade: StoredGrade; history: StoredGradeHistory }>;
  deleteGradeEntry(workspaceId: string, gradeId: string): Promise<boolean>;
  listGradeHistory(workspaceId: string, gradeId: string): Promise<StoredGradeHistory[]>;

  // AI Safety snapshots & Tier 2 workflows
  createAiMutationSnapshot(params: {
    workspaceId: string;
    targetTable: string;
    targetId: string;
    operation: 'update' | 'soft_delete';
    beforeState: Record<string, unknown>;
  }): Promise<StoredAiMutationSnapshot>;
  getAiMutationSnapshot(workspaceId: string, snapshotId: string): Promise<StoredAiMutationSnapshot | null>;
  markAiMutationUndone(workspaceId: string, snapshotId: string): Promise<StoredAiMutationSnapshot | null>;
  createAiWorkflow(params: {
    workspaceId: string;
    toolName: string;
    tier: number;
    argsJson: Record<string, unknown>;
  }): Promise<StoredAiWorkflow>;
  getAiWorkflow(workspaceId: string, workflowId: string): Promise<StoredAiWorkflow | null>;
  resolveAiWorkflow(
    workspaceId: string,
    workflowId: string,
    params: { status: 'completed' | 'cancelled'; resultJson?: Record<string, unknown> | null }
  ): Promise<StoredAiWorkflow | null>;

  // Phase 5: Audio replay limit & Multimodal OCR/STT grading jobs with 180-day artifact retention
  incrementAudioReplayCount(attemptId: string, questionId: string): Promise<number>;
  createGradingJob(params: {
    workspaceId: string;
    jobType: 'ocr_photo' | 'stt_voice';
    sheetGroupId: string | null;
    pageOrder: number;
    artifactFileId: string | null;
    studentId: string | null;
    attemptId: string | null;
    questionId: string | null;
    gradeItemId: string | null;
    piiMasked: boolean;
    extractedText: string | null;
    confidenceScore: number | null;
    status: StoredGradingJob['status'];
    retentionExpiresAt: Date | null;
  }): Promise<StoredGradingJob>;
  getGradingJobById(workspaceId: string, jobId: string): Promise<StoredGradingJob | null>;
  listGradingJobs(workspaceId: string, jobType?: 'ocr_photo' | 'stt_voice'): Promise<StoredGradingJob[]>;
  listGradingJobsBySheetGroup(workspaceId: string, sheetGroupId: string): Promise<StoredGradingJob[]>;
  updateGradingJobTranscript(workspaceId: string, jobId: string, extractedText: string): Promise<StoredGradingJob | null>;
  finalizeGradingJob(
    workspaceId: string,
    jobId: string,
    params: { finalizedAt: Date; retentionExpiresAt: Date }
  ): Promise<StoredGradingJob | null>;
  listExpiredGradingArtifacts(now: Date): Promise<StoredGradingJob[]>;
  markGradingArtifactDeleted(jobId: string, deletedAt: Date): Promise<void>;
}

export interface StoredBackupRun {
  id: string;
  startedAt: Date;
  completedAt: Date | null;
  targetBucket: string;
  objectKey: string;
  sha256Checksum: string | null;
  sizeBytes: number | null;
  status: 'running' | 'completed' | 'failed';
  restoreVerifiedAt: Date | null;
}

export interface PersistenceStore {
  listAiProviderConfigs(workspaceId: string): Promise<StoredAiProviderConfig[]>;
  upsertAiProviderConfig(params: {
    workspaceId: string;
    provider: StoredAiProviderConfig['provider'];
    apiKeyCiphertext: string;
    apiKeyIv: string;
    apiKeyLast4: string;
    dailyBudgetUsd: number;
    monthlyBudgetUsd: number;
  }): Promise<StoredAiProviderConfig>;
  deleteAiProviderConfig(workspaceId: string, providerId: string): Promise<boolean>;
  getSystemSetting<T = unknown>(workspaceId: string, key: string): Promise<T | null>;
  upsertSystemSetting(workspaceId: string, key: string, valueJson: unknown): Promise<void>;
  listWorkspaceIds(): Promise<string[]>;
  listBackupRuns(limit?: number): Promise<StoredBackupRun[]>;
  getBackupRunById(backupId: string): Promise<StoredBackupRun | null>;
  markBackupRestoreVerified(backupId: string, verifiedAt: Date): Promise<StoredBackupRun | null>;
  recordBackupRun(params: {
    targetBucket: string;
    objectKey: string;
    sha256Checksum: string;
    sizeBytes: number;
    status: 'running' | 'completed' | 'failed';
    completedAt?: Date | null;
    restoreVerifiedAt?: Date | null;
  }): Promise<StoredBackupRun>;
}

export type WorkspaceStore = AuthStore &
  Phase1Store &
  Phase2Store &
  Phase3Store &
  Phase4Store &
  PersistenceStore & { close?: () => Promise<void> };

export function isWorkspaceStore(store: AuthStore | WorkspaceStore): store is WorkspaceStore {
  return (
    typeof (store as Partial<WorkspaceStore>).createMaterial === 'function' &&
    typeof (store as Partial<WorkspaceStore>).createStudentProfile === 'function' &&
    typeof (store as Partial<WorkspaceStore>).createForm === 'function' &&
    typeof (store as Partial<WorkspaceStore>).createRpmDocument === 'function' &&
    typeof (store as Partial<WorkspaceStore>).createAssessment === 'function'
  );
}
