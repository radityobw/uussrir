import { sql } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  index,
} from 'drizzle-orm/pg-core';

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    ownerUserId: uuid('owner_user_id'),
    timezone: text('timezone').notNull().default('Asia/Jakarta'),
    defaultLocale: text('default_locale').notNull().default('id'),
    trashRetentionDays: integer('trash_retention_days').notNull().default(30),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('workspaces_slug_uidx').on(t.slug)]
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // 'owner' | 'student'
    username: text('username').notNull(),
    email: text('email'),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mfaSecretEnc: text('mfa_secret_enc'),
    mfaSecretIv: text('mfa_secret_iv'),
    status: text('status').notNull().default('active'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by'),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_ws_username_active_uidx')
      .on(t.workspaceId, t.username)
      .where(sql`deleted_at IS NULL`),
    uniqueIndex('users_ws_email_active_uidx')
      .on(t.workspaceId, t.email)
      .where(sql`email IS NOT NULL AND deleted_at IS NULL`),
  ]
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    mfaVerified: boolean('mfa_verified').notNull().default(false),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sessions_token_hash_uidx').on(t.tokenHash)]
);

export const recoveryCodes = pgTable('recovery_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const studentProfiles = pgTable(
  'student_profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    studentCode: text('student_code').notNull(), // NIS / NISN
    fullName: text('full_name').notNull(),
    guardianName: text('guardian_name'),
    guardianContact: text('guardian_contact'),
    isMinor: boolean('is_minor').notNull().default(true),
    accountStatus: text('account_status').notNull().default('pending_consent'),
    activationTokenHash: text('activation_token_hash'),
    activationExpiresAt: timestamp('activation_expires_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by'),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('student_profiles_ws_code_active_uidx')
      .on(t.workspaceId, t.studentCode)
      .where(sql`deleted_at IS NULL`),
  ]
);

export const consents = pgTable(
  'consents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => studentProfiles.id, { onDelete: 'cascade' }),
    consentType: text('consent_type').notNull(),
    policyVersion: text('policy_version').notNull(),
    guardianName: text('guardian_name').notNull(),
    guardianRelation: text('guardian_relation').notNull(),
    status: text('status').notNull().default('pending'), // pending | granted | revoked
    grantedAt: timestamp('granted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    evidenceMeta: jsonb('evidence_meta').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('consents_ws_student_status_idx').on(t.workspaceId, t.studentId, t.status)]
);

export const academicYears = pgTable(
  'academic_years',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    semester: text('semester').notNull(),
    isActive: boolean('is_active').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('academic_years_ws_label_sem_uidx').on(t.workspaceId, t.label, t.semester)]
);

export const classes = pgTable(
  'classes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    gradeLevel: text('grade_level').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('classes_ws_ay_name_active_uidx')
      .on(t.workspaceId, t.academicYearId, t.name)
      .where(sql`deleted_at IS NULL`),
  ]
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => studentProfiles.id, { onDelete: 'cascade' }),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('enrollments_student_class_ay_active_uidx')
      .on(t.studentId, t.classId, t.academicYearId)
      .where(sql`deleted_at IS NULL`),
  ]
);

export const files = pgTable(
  'files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    bucket: text('bucket').notNull(),
    originalName: text('original_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Hash: text('sha256_hash'),
    scanStatus: text('scan_status').notNull().default('pending_upload'),
    exifStripped: boolean('exif_stripped').notNull().default(false),
    extractedText: text('extracted_text'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('files_ws_hash_idx').on(t.workspaceId, t.sha256Hash)]
);

export const folders = pgTable(
  'folders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull().default('materials'),
    parentId: uuid('parent_id'),
    name: text('name').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('folders_ws_parent_name_active_uidx')
      .on(t.workspaceId, t.scope, t.parentId, t.name)
      .where(sql`deleted_at IS NULL`),
  ]
);

export const materials = pgTable(
  'materials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    subject: text('subject').notNull().default('Bahasa Inggris'),
    description: text('description').notNull().default(''),
    contentText: text('content_text').notNull().default(''),
    visibility: text('visibility').notNull().default('private'),
    currentFileId: uuid('current_file_id').references(() => files.id, { onDelete: 'set null' }),
    ragStatus: text('rag_status').notNull().default('idle'),
    ragIndexedAt: timestamp('rag_indexed_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by'),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('materials_ws_visibility_active_idx')
      .on(t.workspaceId, t.visibility)
      .where(sql`deleted_at IS NULL`),
  ]
);

export const materialClassAccess = pgTable(
  'material_class_access',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('material_class_access_mat_cls_uidx').on(t.materialId, t.classId)]
);

export const materialChunks = pgTable(
  'material_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    pageNumber: integer('page_number').notNull().default(1),
    content: text('content').notNull(),
    embeddingJson: jsonb('embedding_json').$type<number[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('material_chunks_ws_mat_idx').on(t.workspaceId, t.materialId, t.chunkIndex)]
);

export const shareLinks = pgTable(
  'share_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    resourceType: text('resource_type').notNull(),
    resourceId: uuid('resource_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    accessCodeHash: text('access_code_hash'),
    maxAttempts: integer('max_attempts'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('share_links_token_hash_uidx').on(t.tokenHash)]
);

export const forms = pgTable('forms', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  purpose: text('purpose').notNull(),
  schemaJson: jsonb('schema_json').notNull(),
  maxSubmissions: integer('max_submissions'),
  status: text('status').notNull().default('draft'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  purgeAt: timestamp('purge_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const formSubmissions = pgTable('form_submissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  formId: uuid('form_id')
    .notNull()
    .references(() => forms.id, { onDelete: 'cascade' }),
  answersJson: jsonb('answers_json').notNull(),
  consentMeta: jsonb('consent_meta').$type<Record<string, unknown> | null>(),
  provisionedStudentId: uuid('provisioned_student_id').references(() => studentProfiles.id, { onDelete: 'set null' }),
  approvalStatus: text('approval_status').notNull().default('pending'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const assessments = pgTable('assessments', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  classId: uuid('class_id').references(() => classes.id, { onDelete: 'set null' }),
  academicYearId: uuid('academic_year_id').references(() => academicYears.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  category: text('category').notNull(), // practice | standard_quiz | formal_exam
  mode: text('mode').notNull(), // practice | standard | strict
  durationMinutes: integer('duration_minutes').notNull().default(45),
  startAt: timestamp('start_at', { withTimezone: true }),
  endAt: timestamp('end_at', { withTimezone: true }),
  maxAttempts: integer('max_attempts').notNull().default(1),
  requireSeb: boolean('require_seb').notNull().default(false),
  sebConfigKeyHash: text('seb_config_key_hash'),
  status: text('status').notNull().default('draft'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  purgeAt: timestamp('purge_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const assessmentVersions = pgTable(
  'assessment_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    assessmentId: uuid('assessment_id')
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    questionsSnapshot: jsonb('questions_snapshot').notNull(),
    answerKeysSnapshot: jsonb('answer_keys_snapshot').notNull(),
    lockedAt: timestamp('locked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('assessment_versions_assess_ver_uidx').on(t.assessmentId, t.versionNumber)]
);

export const liveSessions = pgTable(
  'live_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    assessmentVersionId: uuid('assessment_version_id')
      .notNull()
      .references(() => assessmentVersions.id, { onDelete: 'cascade' }),
    classId: uuid('class_id').references(() => classes.id, { onDelete: 'set null' }),
    academicYearId: uuid('academic_year_id').references(() => academicYears.id, { onDelete: 'set null' }),
    hostUserId: uuid('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomPin: text('room_pin').notNull(),
    pacingMode: text('pacing_mode').notNull().default('student_paced'),
    projectorPrivacyMode: text('projector_privacy_mode').notNull().default('aggregate_only'),
    currentQuestionIndex: integer('current_question_index').notNull().default(0),
    maxParticipants: integer('max_participants').notNull().default(120),
    isLocked: boolean('is_locked').notNull().default(false),
    status: text('status').notNull().default('lobby'), // lobby | active | paused | ended
    startedAt: timestamp('started_at', { withTimezone: true }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('live_sessions_active_pin_uidx')
      .on(t.roomPin)
      .where(sql`status != 'ended'`),
  ]
);

export const assessmentAttempts = pgTable('assessment_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  assessmentVersionId: uuid('assessment_version_id')
    .notNull()
    .references(() => assessmentVersions.id, { onDelete: 'cascade' }),
  liveSessionId: uuid('live_session_id').references(() => liveSessions.id, { onDelete: 'set null' }),
  studentId: uuid('student_id').references(() => studentProfiles.id, { onDelete: 'set null' }),
  guestName: text('guest_name'),
  participantTokenHash: text('participant_token_hash'),
  kickedAt: timestamp('kicked_at', { withTimezone: true }),
  attemptNumber: integer('attempt_number').notNull().default(1),
  status: text('status').notNull().default('in_progress'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  accommodationMinutes: integer('accommodation_minutes').notNull().default(0),
  effectiveDeadline: timestamp('effective_deadline', { withTimezone: true }).notNull(),
  lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  questionOrder: jsonb('question_order').notNull(),
});

export const assessmentAnswers = pgTable(
  'assessment_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: 'cascade' }),
    questionId: text('question_id').notNull(),
    answerPayload: jsonb('answer_payload').notNull(),
    autoScore: numeric('auto_score', { precision: 8, scale: 2 }),
    aiDraftScore: numeric('ai_draft_score', { precision: 8, scale: 2 }),
    finalScore: numeric('final_score', { precision: 8, scale: 2 }),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('assessment_answers_attempt_q_uidx').on(t.attemptId, t.questionId)]
);

export const integrityEvents = pgTable('integrity_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  attemptId: uuid('attempt_id')
    .notNull()
    .references(() => assessmentAttempts.id, { onDelete: 'cascade' }),
  eventType: text('event_type').notNull(),
  severity: text('severity').notNull().default('LOW'),
  metadata: jsonb('metadata'),
  serverTs: timestamp('server_ts', { withTimezone: true }).notNull().defaultNow(),
});

export const rpmDocuments = pgTable('rpm_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  subject: text('subject').notNull(),
  gradeLevel: text('grade_level').notNull(),
  semester: text('semester').notNull().default('1'),
  standardType: text('standard_type').notNull().default('standardized'),
  currentVersionNumber: integer('current_version_number').notNull().default(1),
  contentJson: jsonb('content_json').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  purgeAt: timestamp('purge_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const curriculumItems = pgTable('curriculum_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  phase: text('phase').notNull().default('Fase D'),
  gradeLevel: text('grade_level').notNull(),
  semester: text('semester').notNull().default('1'),
  topic: text('topic').notNull(),
  cpText: text('cp_text').notNull(),
  tpListJson: jsonb('tp_list_json').$type<string[]>().notNull().default([]),
  linkedMaterialIdsJson: jsonb('linked_material_ids_json').$type<string[]>().notNull().default([]),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  purgeAt: timestamp('purge_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rpmTemplates = pgTable('rpm_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  standardType: text('standard_type').notNull().default('standardized'),
  description: text('description').notNull().default(''),
  defaultContentJson: jsonb('default_content_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const academicCalendars = pgTable('academic_calendars', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  academicYearId: uuid('academic_year_id').references(() => academicYears.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  schoolName: text('school_name').notNull().default('SMP Negeri 4 Kota Serang'),
  subject: text('subject').notNull().default('Bahasa Inggris'),
  gradeLevel: text('grade_level').notNull().default('8'),
  meetingsPerWeek: integer('meetings_per_week').notNull().default(2),
  meetingDaysJson: jsonb('meeting_days_json').$type<string[]>().notNull().default(['mon', 'thu']),
  semester1Start: text('semester1_start').notNull().default('2026-07-13'),
  semester1End: text('semester1_end').notNull().default('2026-12-18'),
  semester2Start: text('semester2_start').notNull().default('2027-01-04'),
  semester2End: text('semester2_end').notNull().default('2027-06-18'),
  referenceFileId: uuid('reference_file_id').references(() => files.id, { onDelete: 'set null' }),
  referenceFileName: text('reference_file_name'),
  referenceFileMime: text('reference_file_mime'),
  referenceExcerpt: text('reference_excerpt').notNull().default(''),
  eventsJson: jsonb('events_json').notNull().default([]),
  scheduleEntriesJson: jsonb('schedule_entries_json').notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const rpmVersions = pgTable(
  'rpm_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    rpmDocumentId: uuid('rpm_document_id')
      .notNull()
      .references(() => rpmDocuments.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    titleSnapshot: text('title_snapshot').notNull(),
    contentJson: jsonb('content_json').notNull(),
    changeSummary: text('change_summary').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('rpm_versions_doc_ver_uidx').on(t.rpmDocumentId, t.versionNumber)]
);

export const gradeItems = pgTable('grade_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').references(() => classes.id, { onDelete: 'set null' }),
  assessmentId: uuid('assessment_id').references(() => assessments.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  category: text('category').notNull(),
  weight: numeric('weight', { precision: 6, scale: 2 }).notNull().default('1.00'),
  maxScore: numeric('max_score', { precision: 8, scale: 2 }).notNull().default('100.00'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const grades = pgTable('grades', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  gradeItemId: uuid('grade_item_id').references(() => gradeItems.id, { onDelete: 'set null' }),
  studentId: uuid('student_id').references(() => studentProfiles.id, { onDelete: 'set null' }),
  studentNameSnapshot: text('student_name_snapshot').notNull(),
  classNameSnapshot: text('class_name_snapshot').notNull(),
  assessmentTitleSnapshot: text('assessment_title_snapshot').notNull(),
  score: numeric('score', { precision: 8, scale: 2 }).notNull(),
  status: text('status').notNull().default('auto_draft'),
  confirmedBy: uuid('confirmed_by'),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gradeHistory = pgTable('grade_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  gradeId: uuid('grade_id')
    .notNull()
    .references(() => grades.id, { onDelete: 'cascade' }),
  oldScore: numeric('old_score', { precision: 8, scale: 2 }),
  newScore: numeric('new_score', { precision: 8, scale: 2 }).notNull(),
  oldStatus: text('old_status'),
  newStatus: text('new_status').notNull(),
  actorId: uuid('actor_id').notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gradingRubrics = pgTable('grading_rubrics', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  rubricMode: text('rubric_mode').notNull().default('analytic'),
  criteriaJson: jsonb('criteria_json').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gradingJobs = pgTable(
  'grading_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    jobType: text('job_type').notNull(), // ocr_photo | stt_voice
    sheetGroupId: uuid('sheet_group_id'),
    pageOrder: integer('page_order').notNull().default(1),
    artifactFileId: uuid('artifact_file_id').references(() => files.id, { onDelete: 'set null' }),
    studentId: uuid('student_id').references(() => studentProfiles.id, { onDelete: 'set null' }),
    attemptId: uuid('attempt_id').references(() => assessmentAttempts.id, { onDelete: 'set null' }),
    questionId: text('question_id'),
    gradeItemId: uuid('grade_item_id').references(() => gradeItems.id, { onDelete: 'set null' }),
    piiMasked: boolean('pii_masked').notNull().default(false),
    extractedText: text('extracted_text'),
    confidenceScore: numeric('confidence_score', { precision: 5, scale: 4 }),
    status: text('status').notNull().default('pending'),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    retentionExpiresAt: timestamp('retention_expires_at', { withTimezone: true }),
    artifactDeletedAt: timestamp('artifact_deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('grading_jobs_ws_group_idx').on(t.workspaceId, t.sheetGroupId, t.pageOrder)]
);

export const aiMutationSnapshots = pgTable('ai_mutation_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  conversationId: uuid('conversation_id'),
  targetTable: text('target_table').notNull(),
  targetId: uuid('target_id').notNull(),
  operation: text('operation').notNull(), // update | soft_delete
  beforeState: jsonb('before_state').notNull(),
  undoneAt: timestamp('undone_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiWorkflows = pgTable('ai_workflows', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  toolName: text('tool_name').notNull(),
  tier: integer('tier').notNull().default(2),
  argsJson: jsonb('args_json').notNull(),
  status: text('status').notNull().default('awaiting_confirmation'),
  resultJson: jsonb('result_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
});

export const aiProviderConfigs = pgTable('ai_provider_configs', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  apiKeyCiphertext: text('api_key_ciphertext').notNull(),
  apiKeyIv: text('api_key_iv').notNull(),
  apiKeyLast4: text('api_key_last4').notNull(),
  dailyBudgetUsd: numeric('daily_budget_usd', { precision: 8, scale: 2 }).notNull().default('2.00'),
  monthlyBudgetUsd: numeric('monthly_budget_usd', { precision: 8, scale: 2 }).notNull().default('25.00'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('outbox_events_idemp_uidx').on(t.idempotencyKey)]
);

export const backgroundJobs = pgTable('background_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  jobType: text('job_type').notNull(),
  status: text('status').notNull().default('pending'),
  retryCount: integer('retry_count').notNull().default(0),
  progressPct: integer('progress_pct').notNull().default(0),
  errorMessage: text('error_message'),
  resultRef: text('result_ref'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const deletionRecords = pgTable('deletion_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  entityType: text('entity_type').notNull(),
  entityId: uuid('entity_id').notNull(),
  entityTitleSnapshot: text('entity_title_snapshot'),
  originalLocation: text('original_location'),
  deletionOrigin: text('deletion_origin').notNull().default('MANUAL'),
  deletedBy: uuid('deleted_by'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
  purgeAt: timestamp('purge_at', { withTimezone: true }).notNull(),
  restoredAt: timestamp('restored_at', { withTimezone: true }),
  purgedAt: timestamp('purged_at', { withTimezone: true }),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  actorType: text('actor_type').notNull(), // owner | student | guest | ai_class_b | system
  actorId: text('actor_id'),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const backupRuns = pgTable('backup_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  targetBucket: text('target_bucket').notNull(),
  objectKey: text('object_key').notNull(),
  sha256Checksum: text('sha256_checksum'),
  sizeBytes: integer('size_bytes'),
  status: text('status').notNull().default('running'),
  restoreVerifiedAt: timestamp('restore_verified_at', { withTimezone: true }),
});

export const announcements = pgTable('announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const portfolioPages = pgTable('portfolio_pages', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  contentJson: jsonb('content_json').notNull(),
  isPublished: boolean('is_published').notNull().default(true),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const systemSettings = pgTable('system_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  valueJson: jsonb('value_json').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
