import {
  activeOnly,
  aiMutationSnapshots,
  aiWorkflows,
  and,
  assessmentAnswers,
  assessmentAttempts,
  assessments,
  assessmentVersions,
  createDbClient,
  deletionRecords,
  desc,
  eq,
  gradeHistory,
  gradeItems,
  grades,
  gradingJobs,
  inArray,
  integrityEvents,
  isNotNull,
  isNull,
  liveSessions,
  lte,
  ne,
} from '@uussrir/db';
import type {
  AssessmentCategory,
  AssessmentMode,
  AssessmentQuestion,
  AssessmentStatus,
  IntegritySeverity,
  PacingMode,
  ProjectorPrivacyMode,
} from '@uussrir/validators';
import type {
  Phase4Store,
  StoredAiWorkflow,
  StoredAssessment,
  StoredAssessmentAnswer,
  StoredAssessmentAttempt,
  StoredAssessmentVersion,
  StoredGrade,
  StoredGradeHistory,
  StoredGradeItem,
  StoredGradingJob,
  StoredIntegrityEvent,
  StoredLiveSession,
} from './types.js';

export type DbHandle = ReturnType<typeof createDbClient>['db'];

function extractAnswerKeys(questions: AssessmentQuestion[]): Record<string, unknown> {
  const keys: Record<string, unknown> = {};
  for (const q of questions) {
    if (q.answerKey !== undefined) {
      keys[q.id] = q.answerKey;
    }
  }
  return keys;
}

function mapAssessment(r: typeof assessments.$inferSelect): StoredAssessment {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    folderId: r.folderId ?? null,
    classId: r.classId,
    academicYearId: r.academicYearId,
    title: r.title,
    category: r.category as AssessmentCategory,
    mode: r.mode as AssessmentMode,
    durationMinutes: r.durationMinutes,
    startAt: r.startAt,
    endAt: r.endAt,
    maxAttempts: r.maxAttempts,
    requireSeb: r.requireSeb,
    sebConfigKeyHash: r.sebConfigKeyHash,
    status: r.status as AssessmentStatus,
    deletedAt: r.deletedAt,
    purgeAt: r.purgeAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapVersion(v: typeof assessmentVersions.$inferSelect): StoredAssessmentVersion {
  return {
    id: v.id,
    workspaceId: v.workspaceId,
    assessmentId: v.assessmentId,
    versionNumber: v.versionNumber,
    questionsSnapshot: v.questionsSnapshot as AssessmentQuestion[],
    answerKeysSnapshot: v.answerKeysSnapshot as Record<string, unknown>,
    lockedAt: v.lockedAt,
  };
}

function mapAttempt(a: typeof assessmentAttempts.$inferSelect): StoredAssessmentAttempt {
  return {
    id: a.id,
    workspaceId: a.workspaceId,
    assessmentVersionId: a.assessmentVersionId,
    liveSessionId: a.liveSessionId,
    studentId: a.studentId,
    guestName: a.guestName,
    participantTokenHash: a.participantTokenHash,
    kickedAt: a.kickedAt,
    attemptNumber: a.attemptNumber,
    status: a.status as StoredAssessmentAttempt['status'],
    startedAt: a.startedAt,
    accommodationMinutes: a.accommodationMinutes,
    effectiveDeadline: a.effectiveDeadline,
    lastHeartbeatAt: a.lastHeartbeatAt,
    submittedAt: a.submittedAt,
    questionOrder: (a.questionOrder as string[]) ?? [],
  };
}

function mapLiveSession(s: typeof liveSessions.$inferSelect): StoredLiveSession {
  return {
    id: s.id,
    workspaceId: s.workspaceId,
    assessmentVersionId: s.assessmentVersionId,
    classId: s.classId,
    academicYearId: s.academicYearId,
    hostUserId: s.hostUserId,
    roomPin: s.roomPin,
    pacingMode: s.pacingMode as PacingMode,
    projectorPrivacyMode: s.projectorPrivacyMode as ProjectorPrivacyMode,
    currentQuestionIndex: s.currentQuestionIndex,
    maxParticipants: s.maxParticipants,
    isLocked: s.isLocked,
    status: s.status as StoredLiveSession['status'],
    startedAt: s.startedAt,
    pausedAt: s.pausedAt,
    endedAt: s.endedAt,
    createdAt: s.createdAt,
  };
}

function mapGrade(g: typeof grades.$inferSelect): StoredGrade {
  return {
    id: g.id,
    workspaceId: g.workspaceId,
    gradeItemId: g.gradeItemId,
    studentId: g.studentId,
    studentNameSnapshot: g.studentNameSnapshot,
    classNameSnapshot: g.classNameSnapshot,
    assessmentTitleSnapshot: g.assessmentTitleSnapshot,
    score: Number(g.score),
    status: g.status as StoredGrade['status'],
    confirmedBy: g.confirmedBy,
    confirmedAt: g.confirmedAt,
    deletedAt: g.deletedAt,
    createdAt: g.createdAt,
  };
}

function mapGradingJob(j: typeof gradingJobs.$inferSelect): StoredGradingJob {
  return {
    id: j.id,
    workspaceId: j.workspaceId,
    jobType: j.jobType as 'ocr_photo' | 'stt_voice',
    sheetGroupId: j.sheetGroupId,
    pageOrder: j.pageOrder,
    artifactFileId: j.artifactFileId,
    studentId: j.studentId,
    attemptId: j.attemptId,
    questionId: j.questionId,
    gradeItemId: j.gradeItemId,
    piiMasked: j.piiMasked,
    extractedText: j.extractedText,
    confidenceScore: j.confidenceScore !== null ? Number(j.confidenceScore) : null,
    status: j.status as StoredGradingJob['status'],
    finalizedAt: j.finalizedAt,
    retentionExpiresAt: j.retentionExpiresAt,
    artifactDeletedAt: j.artifactDeletedAt,
    createdAt: j.createdAt,
  };
}

export function createPhase4PostgresStore(db: DbHandle): Phase4Store {
  const pgAudioReplays = new Map<string, number>();
  return {
    async listActiveAssessments(workspaceId) {
      const rows = await db
        .select()
        .from(assessments)
        .where(and(eq(assessments.workspaceId, workspaceId), activeOnly(assessments.deletedAt)))
        .orderBy(desc(assessments.updatedAt));
      return rows.map(mapAssessment);
    },

    async getActiveAssessmentById(workspaceId, assessmentId) {
      const [row] = await db
        .select()
        .from(assessments)
        .where(
          and(
            eq(assessments.workspaceId, workspaceId),
            eq(assessments.id, assessmentId),
            activeOnly(assessments.deletedAt)
          )
        )
        .limit(1);
      return row ? mapAssessment(row) : null;
    },

    async createAssessment(params) {
      const [a] = await db
        .insert(assessments)
        .values({
          workspaceId: params.workspaceId,
          folderId: params.folderId ?? null,
          classId: params.classId ?? null,
          academicYearId: params.academicYearId ?? null,
          title: params.title,
          category: params.category,
          mode: params.mode,
          durationMinutes: params.durationMinutes,
          startAt: params.startAt,
          endAt: params.endAt,
          maxAttempts: params.maxAttempts,
          requireSeb: params.requireSeb ?? false,
          sebConfigKeyHash: params.sebConfigKeyHash ?? null,
          status: 'draft',
        })
        .returning();

      const [v] = await db
        .insert(assessmentVersions)
        .values({
          workspaceId: params.workspaceId,
          assessmentId: a.id,
          versionNumber: 1,
          questionsSnapshot: params.questions,
          answerKeysSnapshot: extractAnswerKeys(params.questions),
        })
        .returning();

      return { assessment: mapAssessment(a), version: mapVersion(v) };
    },

    async updateAssessment(params) {
      const existing = await this.getActiveAssessmentById(params.workspaceId, params.assessmentId);
      if (!existing) return null;

      const [a] = await db
        .update(assessments)
        .set({
          title: params.title ?? existing.title,
          folderId: params.folderId !== undefined ? params.folderId : existing.folderId,
          classId: params.classId !== undefined ? params.classId : existing.classId,
          academicYearId: params.academicYearId !== undefined ? params.academicYearId : existing.academicYearId,
          category: params.category ?? existing.category,
          mode: params.mode ?? existing.mode,
          durationMinutes: params.durationMinutes ?? existing.durationMinutes,
          startAt: params.startAt !== undefined ? params.startAt : existing.startAt,
          endAt: params.endAt !== undefined ? params.endAt : existing.endAt,
          maxAttempts: params.maxAttempts ?? existing.maxAttempts,
          requireSeb: params.requireSeb !== undefined ? params.requireSeb : existing.requireSeb,
          sebConfigKeyHash: params.sebConfigKeyHash !== undefined ? params.sebConfigKeyHash : existing.sebConfigKeyHash,
          updatedAt: new Date(),
        })
        .where(eq(assessments.id, existing.id))
        .returning();

      const latest = await this.getLatestAssessmentVersion(params.workspaceId, existing.id);
      if (!params.questions) {
        return { assessment: mapAssessment(a), version: latest! };
      }

      const attempts = latest ? await this.countAttemptsForVersion(latest.id) : 0;
      if (latest && attempts === 0 && existing.status === 'draft') {
        const [v] = await db
          .update(assessmentVersions)
          .set({
            questionsSnapshot: params.questions,
            answerKeysSnapshot: extractAnswerKeys(params.questions),
            lockedAt: new Date(),
          })
          .where(eq(assessmentVersions.id, latest.id))
          .returning();
        return { assessment: mapAssessment(a), version: mapVersion(v) };
      }

      const [nextVer] = await db
        .insert(assessmentVersions)
        .values({
          workspaceId: params.workspaceId,
          assessmentId: existing.id,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          questionsSnapshot: params.questions,
          answerKeysSnapshot: extractAnswerKeys(params.questions),
        })
        .returning();
      return { assessment: mapAssessment(a), version: mapVersion(nextVer) };
    },

    async publishAssessment(workspaceId, assessmentId) {
      const existing = await this.getActiveAssessmentById(workspaceId, assessmentId);
      if (!existing) return null;
      const [a] = await db
        .update(assessments)
        .set({ status: 'published', updatedAt: new Date() })
        .where(eq(assessments.id, assessmentId))
        .returning();
      const latest = await this.getLatestAssessmentVersion(workspaceId, assessmentId);
      if (!latest) return null;
      return { assessment: mapAssessment(a), version: latest };
    },

    async softDeleteAssessment(params) {
      const existing = await this.getActiveAssessmentById(params.workspaceId, params.assessmentId);
      if (!existing) return null;
      const now = new Date();
      const [a] = await db
        .update(assessments)
        .set({ deletedAt: now, purgeAt: params.purgeAt, updatedAt: now })
        .where(eq(assessments.id, existing.id))
        .returning();
      const [rec] = await db
        .insert(deletionRecords)
        .values({
          workspaceId: params.workspaceId,
          entityType: 'assessment',
          entityId: a.id,
          entityTitleSnapshot: a.title,
          originalLocation: 'Bank Asesmen',
          deletionOrigin: 'MANUAL',
          deletedBy: params.deletedBy,
          deletedAt: now,
          purgeAt: params.purgeAt,
        })
        .returning();
      return {
        assessment: mapAssessment(a),
        record: {
          id: rec.id,
          workspaceId: rec.workspaceId,
          entityType: 'assessment',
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

    async getAssessmentVersionById(versionId) {
      const [v] = await db
        .select()
        .from(assessmentVersions)
        .where(eq(assessmentVersions.id, versionId))
        .limit(1);
      return v ? mapVersion(v) : null;
    },

    async getLatestAssessmentVersion(workspaceId, assessmentId) {
      const [v] = await db
        .select()
        .from(assessmentVersions)
        .where(
          and(
            eq(assessmentVersions.workspaceId, workspaceId),
            eq(assessmentVersions.assessmentId, assessmentId)
          )
        )
        .orderBy(desc(assessmentVersions.versionNumber))
        .limit(1);
      return v ? mapVersion(v) : null;
    },

    async countAttemptsForVersion(versionId) {
      const rows = await db
        .select({ id: assessmentAttempts.id })
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.assessmentVersionId, versionId));
      return rows.length;
    },

    async getAttemptById(attemptId) {
      const [a] = await db.select().from(assessmentAttempts).where(eq(assessmentAttempts.id, attemptId)).limit(1);
      return a ? mapAttempt(a) : null;
    },

    async listAttemptsByVersion(workspaceId, assessmentVersionId) {
      const rows = await db
        .select()
        .from(assessmentAttempts)
        .where(
          and(
            eq(assessmentAttempts.workspaceId, workspaceId),
            eq(assessmentAttempts.assessmentVersionId, assessmentVersionId)
          )
        );
      return rows.map(mapAttempt);
    },

    async listAttemptsByLiveSession(workspaceId, liveSessionId) {
      const rows = await db
        .select()
        .from(assessmentAttempts)
        .where(
          and(
            eq(assessmentAttempts.workspaceId, workspaceId),
            eq(assessmentAttempts.liveSessionId, liveSessionId)
          )
        );
      return rows.map(mapAttempt);
    },

    async countStudentAttemptsForAssessment(workspaceId, assessmentId, studentId) {
      const verRows = await db
        .select({ id: assessmentVersions.id })
        .from(assessmentVersions)
        .where(and(eq(assessmentVersions.workspaceId, workspaceId), eq(assessmentVersions.assessmentId, assessmentId)));
      if (verRows.length === 0) return 0;
      const rows = await db
        .select({ id: assessmentAttempts.id })
        .from(assessmentAttempts)
        .where(
          and(
            eq(assessmentAttempts.workspaceId, workspaceId),
            eq(assessmentAttempts.studentId, studentId),
            inArray(
              assessmentAttempts.assessmentVersionId,
              verRows.map((v) => v.id)
            )
          )
        );
      return rows.length;
    },

    async createAssessmentAttempt(params) {
      const [a] = await db
        .insert(assessmentAttempts)
        .values({
          workspaceId: params.workspaceId,
          assessmentVersionId: params.assessmentVersionId,
          liveSessionId: params.liveSessionId,
          studentId: params.studentId,
          guestName: params.guestName,
          participantTokenHash: params.participantTokenHash,
          attemptNumber: params.attemptNumber,
          effectiveDeadline: params.effectiveDeadline,
          lastHeartbeatAt: new Date(),
          questionOrder: params.questionOrder,
        })
        .returning();
      return mapAttempt(a);
    },

    async updateAttemptDeadline(workspaceId, attemptId, params) {
      const [a] = await db
        .update(assessmentAttempts)
        .set({
          accommodationMinutes: params.accommodationMinutes,
          effectiveDeadline: params.effectiveDeadline,
        })
        .where(and(eq(assessmentAttempts.workspaceId, workspaceId), eq(assessmentAttempts.id, attemptId)))
        .returning();
      return a ? mapAttempt(a) : null;
    },

    async updateAttemptHeartbeat(attemptId, at) {
      const [a] = await db
        .update(assessmentAttempts)
        .set({ lastHeartbeatAt: at })
        .where(eq(assessmentAttempts.id, attemptId))
        .returning();
      return a ? mapAttempt(a) : null;
    },

    async submitAttemptAtomic(attemptId, submittedAt) {
      const [a] = await db
        .update(assessmentAttempts)
        .set({ status: 'submitted', submittedAt })
        .where(and(eq(assessmentAttempts.id, attemptId), eq(assessmentAttempts.status, 'in_progress')))
        .returning();
      return a ? mapAttempt(a) : null;
    },

    async listAttemptAnswers(attemptId) {
      const rows = await db
        .select()
        .from(assessmentAnswers)
        .where(eq(assessmentAnswers.attemptId, attemptId));
      return rows.map((r): StoredAssessmentAnswer => ({
        id: r.id,
        attemptId: r.attemptId,
        questionId: r.questionId,
        answerPayload: r.answerPayload,
        autoScore: r.autoScore !== null ? Number(r.autoScore) : null,
        aiDraftScore: r.aiDraftScore !== null ? Number(r.aiDraftScore) : null,
        finalScore: r.finalScore !== null ? Number(r.finalScore) : null,
        savedAt: r.savedAt,
      }));
    },

    async upsertAttemptAnswers(attemptId, items) {
      const results: StoredAssessmentAnswer[] = [];
      for (const item of items) {
        const [r] = await db
          .insert(assessmentAnswers)
          .values({
            attemptId,
            questionId: item.questionId,
            answerPayload: item.payload ?? null,
            savedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [assessmentAnswers.attemptId, assessmentAnswers.questionId],
            set: { answerPayload: item.payload ?? null, savedAt: new Date() },
          })
          .returning();
        results.push({
          id: r.id,
          attemptId: r.attemptId,
          questionId: r.questionId,
          answerPayload: r.answerPayload,
          autoScore: r.autoScore !== null ? Number(r.autoScore) : null,
          aiDraftScore: r.aiDraftScore !== null ? Number(r.aiDraftScore) : null,
          finalScore: r.finalScore !== null ? Number(r.finalScore) : null,
          savedAt: r.savedAt,
        });
      }
      return results;
    },

    async setAttemptAnswerAutoScores(attemptId, scores) {
      for (const s of scores) {
        await db
          .insert(assessmentAnswers)
          .values({
            attemptId,
            questionId: s.questionId,
            answerPayload: {},
            autoScore: String(s.autoScore),
            finalScore: String(s.autoScore),
          })
          .onConflictDoUpdate({
            target: [assessmentAnswers.attemptId, assessmentAnswers.questionId],
            set: { autoScore: String(s.autoScore), finalScore: String(s.autoScore) },
          });
      }
    },

    async setAttemptAnswerAiDraftScore(attemptId, questionId, aiDraftScore) {
      await db
        .insert(assessmentAnswers)
        .values({
          attemptId,
          questionId,
          answerPayload: {},
          aiDraftScore: String(aiDraftScore),
        })
        .onConflictDoUpdate({
          target: [assessmentAnswers.attemptId, assessmentAnswers.questionId],
          set: { aiDraftScore: String(aiDraftScore) },
        });
    },

    async listIntegrityEvents(attemptId) {
      const rows = await db
        .select()
        .from(integrityEvents)
        .where(eq(integrityEvents.attemptId, attemptId));
      return rows.map((e): StoredIntegrityEvent => ({
        id: e.id,
        attemptId: e.attemptId,
        eventType: e.eventType,
        severity: e.severity as IntegritySeverity,
        metadata: (e.metadata as Record<string, unknown> | null) ?? null,
        serverTs: e.serverTs,
      }));
    },

    async appendIntegrityEvents(attemptId, events) {
      const existing = await this.listIntegrityEvents(attemptId);
      const remaining = Math.max(0, 100 - existing.length);
      const slice = events.slice(0, remaining);
      if (slice.length > 0) {
        await db.insert(integrityEvents).values(
          slice.map((ev) => ({
            attemptId,
            eventType: ev.eventType,
            severity: ev.severity,
            metadata: ev.metadata ?? null,
          }))
        );
      }
      return {
        inserted: slice.length,
        total: existing.length + slice.length,
        capped: events.length > slice.length || existing.length + slice.length >= 100,
      };
    },

    async createLiveSession(params) {
      const [s] = await db
        .insert(liveSessions)
        .values({
          workspaceId: params.workspaceId,
          assessmentVersionId: params.assessmentVersionId,
          classId: params.classId ?? null,
          academicYearId: params.academicYearId ?? null,
          hostUserId: params.hostUserId,
          roomPin: params.roomPin,
          pacingMode: params.pacingMode,
          projectorPrivacyMode: params.projectorPrivacyMode,
          maxParticipants: params.maxParticipants,
        })
        .returning();
      return mapLiveSession(s);
    },

    async getLiveSessionById(sessionId) {
      const [s] = await db.select().from(liveSessions).where(eq(liveSessions.id, sessionId)).limit(1);
      return s ? mapLiveSession(s) : null;
    },

    async findActiveLiveSessionByPin(roomPin) {
      const [s] = await db
        .select()
        .from(liveSessions)
        .where(and(eq(liveSessions.roomPin, roomPin), ne(liveSessions.status, 'ended')))
        .limit(1);
      return s ? mapLiveSession(s) : null;
    },

    async listLiveSessions(workspaceId) {
      const rows = await db
        .select()
        .from(liveSessions)
        .where(eq(liveSessions.workspaceId, workspaceId))
        .orderBy(desc(liveSessions.createdAt));
      return rows.map(mapLiveSession);
    },

    async updateLiveSession(workspaceId, sessionId, patch) {
      const [s] = await db
        .update(liveSessions)
        .set(patch)
        .where(and(eq(liveSessions.workspaceId, workspaceId), eq(liveSessions.id, sessionId)))
        .returning();
      return s ? mapLiveSession(s) : null;
    },

    async kickAttemptFromLiveSession(workspaceId, sessionId, attemptId) {
      const [a] = await db
        .update(assessmentAttempts)
        .set({ kickedAt: new Date(), status: 'auto_submitted', submittedAt: new Date() })
        .where(
          and(
            eq(assessmentAttempts.workspaceId, workspaceId),
            eq(assessmentAttempts.liveSessionId, sessionId),
            eq(assessmentAttempts.id, attemptId)
          )
        )
        .returning();
      return a ? mapAttempt(a) : null;
    },

    async listGradeItems(workspaceId) {
      const rows = await db
        .select()
        .from(gradeItems)
        .where(and(eq(gradeItems.workspaceId, workspaceId), activeOnly(gradeItems.deletedAt)))
        .orderBy(desc(gradeItems.createdAt));
      return rows.map((g): StoredGradeItem => ({
        id: g.id,
        workspaceId: g.workspaceId,
        classId: g.classId,
        assessmentId: g.assessmentId,
        title: g.title,
        category: g.category,
        weight: Number(g.weight),
        maxScore: Number(g.maxScore),
        deletedAt: g.deletedAt,
        createdAt: g.createdAt,
      }));
    },

    async getOrCreateGradeItemForAssessment(params) {
      const [existing] = await db
        .select()
        .from(gradeItems)
        .where(
          and(
            eq(gradeItems.workspaceId, params.workspaceId),
            eq(gradeItems.assessmentId, params.assessmentId),
            activeOnly(gradeItems.deletedAt)
          )
        )
        .limit(1);
      if (existing) {
        return {
          id: existing.id,
          workspaceId: existing.workspaceId,
          classId: existing.classId,
          assessmentId: existing.assessmentId,
          title: existing.title,
          category: existing.category,
          weight: Number(existing.weight),
          maxScore: Number(existing.maxScore),
          deletedAt: existing.deletedAt,
          createdAt: existing.createdAt,
        };
      }
      return this.createGradeItem({
        workspaceId: params.workspaceId,
        classId: params.classId ?? null,
        assessmentId: params.assessmentId,
        title: params.title,
        category: params.category,
        weight: 1,
        maxScore: params.maxScore,
      });
    },

    async createGradeItem(params) {
      const [g] = await db
        .insert(gradeItems)
        .values({
          workspaceId: params.workspaceId,
          classId: params.classId,
          assessmentId: params.assessmentId,
          title: params.title,
          category: params.category,
          weight: String(params.weight),
          maxScore: String(params.maxScore),
        })
        .returning();
      return {
        id: g.id,
        workspaceId: g.workspaceId,
        classId: g.classId,
        assessmentId: g.assessmentId,
        title: g.title,
        category: g.category,
        weight: Number(g.weight),
        maxScore: Number(g.maxScore),
        deletedAt: g.deletedAt,
        createdAt: g.createdAt,
      };
    },

    async listGrades(workspaceId) {
      const rows = await db
        .select()
        .from(grades)
        .where(and(eq(grades.workspaceId, workspaceId), activeOnly(grades.deletedAt)))
        .orderBy(desc(grades.createdAt));
      return rows.map(mapGrade);
    },

    async listPublishedStudentGrades(workspaceId, studentId) {
      const rows = await db
        .select()
        .from(grades)
        .where(
          and(
            eq(grades.workspaceId, workspaceId),
            eq(grades.studentId, studentId),
            eq(grades.status, 'published'),
            activeOnly(grades.deletedAt)
          )
        )
        .orderBy(desc(grades.createdAt));
      return rows.map(mapGrade);
    },

    async getGradeById(workspaceId, gradeId) {
      const [g] = await db
        .select()
        .from(grades)
        .where(and(eq(grades.workspaceId, workspaceId), eq(grades.id, gradeId), activeOnly(grades.deletedAt)))
        .limit(1);
      return g ? mapGrade(g) : null;
    },

    async upsertGradeFromAttempt(params) {
      if (params.studentId) {
        const [existing] = await db
          .select()
          .from(grades)
          .where(
            and(
              eq(grades.workspaceId, params.workspaceId),
              eq(grades.gradeItemId, params.gradeItemId),
              eq(grades.studentId, params.studentId),
              activeOnly(grades.deletedAt)
            )
          )
          .limit(1);
        if (existing) {
          const [upd] = await db
            .update(grades)
            .set({ score: String(params.score), status: params.status })
            .where(eq(grades.id, existing.id))
            .returning();
          return mapGrade(upd);
        }
      }

      const [row] = await db
        .insert(grades)
        .values({
          workspaceId: params.workspaceId,
          gradeItemId: params.gradeItemId,
          studentId: params.studentId,
          studentNameSnapshot: params.studentNameSnapshot,
          classNameSnapshot: params.classNameSnapshot,
          assessmentTitleSnapshot: params.assessmentTitleSnapshot,
          score: String(params.score),
          status: params.status,
        })
        .returning();
      return mapGrade(row);
    },

    async confirmOrPublishGrade(params) {
      const existing = await this.getGradeById(params.workspaceId, params.gradeId);
      if (!existing) return null;

      const [hist] = await db
        .insert(gradeHistory)
        .values({
          gradeId: existing.id,
          oldScore: String(existing.score),
          newScore: String(params.score),
          oldStatus: existing.status,
          newStatus: params.status,
          actorId: params.actorId,
          reason: params.reason,
        })
        .returning();

      const [upd] = await db
        .update(grades)
        .set({
          score: String(params.score),
          status: params.status,
          confirmedBy: params.actorId,
          confirmedAt: new Date(),
        })
        .where(eq(grades.id, existing.id))
        .returning();

      return {
        grade: mapGrade(upd),
        history: {
          id: hist.id,
          gradeId: hist.gradeId,
          oldScore: hist.oldScore !== null ? Number(hist.oldScore) : null,
          newScore: Number(hist.newScore),
          oldStatus: hist.oldStatus,
          newStatus: hist.newStatus,
          actorId: hist.actorId,
          reason: hist.reason,
          createdAt: hist.createdAt,
        },
      };
    },

    async createManualGrade(params) {
      const now = new Date();
      const [row] = await db
        .insert(grades)
        .values({
          workspaceId: params.workspaceId,
          gradeItemId: null,
          studentId: params.studentId,
          studentNameSnapshot: params.studentNameSnapshot.trim(),
          classNameSnapshot: params.classNameSnapshot.trim(),
          assessmentTitleSnapshot: params.assessmentTitleSnapshot.trim(),
          score: String(params.score),
          status: params.status,
          confirmedBy: params.actorId,
          confirmedAt: now,
        })
        .returning();

      const [hist] = await db
        .insert(gradeHistory)
        .values({
          gradeId: row.id,
          oldScore: null,
          newScore: String(params.score),
          oldStatus: null,
          newStatus: params.status,
          actorId: params.actorId,
          reason: params.reason,
        })
        .returning();

      return {
        grade: mapGrade(row),
        history: {
          id: hist.id,
          gradeId: hist.gradeId,
          oldScore: hist.oldScore !== null ? Number(hist.oldScore) : null,
          newScore: Number(hist.newScore),
          oldStatus: hist.oldStatus,
          newStatus: hist.newStatus,
          actorId: hist.actorId,
          reason: hist.reason,
          createdAt: hist.createdAt,
        },
      };
    },

    async deleteGradeEntry(workspaceId, gradeId) {
      const rows = await db
        .delete(grades)
        .where(and(eq(grades.workspaceId, workspaceId), eq(grades.id, gradeId)))
        .returning();
      return rows.length > 0;
    },

    async listGradeHistory(workspaceId, gradeId) {
      const existing = await this.getGradeById(workspaceId, gradeId);
      if (!existing) return [];
      const rows = await db
        .select()
        .from(gradeHistory)
        .where(eq(gradeHistory.gradeId, gradeId));
      return rows.map((h): StoredGradeHistory => ({
        id: h.id,
        gradeId: h.gradeId,
        oldScore: h.oldScore !== null ? Number(h.oldScore) : null,
        newScore: Number(h.newScore),
        oldStatus: h.oldStatus,
        newStatus: h.newStatus,
        actorId: h.actorId,
        reason: h.reason,
        createdAt: h.createdAt,
      }));
    },

    async createAiMutationSnapshot(params) {
      const [row] = await db
        .insert(aiMutationSnapshots)
        .values({
          workspaceId: params.workspaceId,
          targetTable: params.targetTable,
          targetId: params.targetId,
          operation: params.operation,
          beforeState: params.beforeState,
        })
        .returning();
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        conversationId: row.conversationId,
        targetTable: row.targetTable,
        targetId: row.targetId,
        operation: row.operation as 'update' | 'soft_delete',
        beforeState: row.beforeState as Record<string, unknown>,
        undoneAt: row.undoneAt,
        createdAt: row.createdAt,
      };
    },

    async getAiMutationSnapshot(workspaceId, snapshotId) {
      const [row] = await db
        .select()
        .from(aiMutationSnapshots)
        .where(
          and(eq(aiMutationSnapshots.workspaceId, workspaceId), eq(aiMutationSnapshots.id, snapshotId))
        )
        .limit(1);
      if (!row) return null;
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        conversationId: row.conversationId,
        targetTable: row.targetTable,
        targetId: row.targetId,
        operation: row.operation as 'update' | 'soft_delete',
        beforeState: row.beforeState as Record<string, unknown>,
        undoneAt: row.undoneAt,
        createdAt: row.createdAt,
      };
    },

    async markAiMutationUndone(workspaceId, snapshotId) {
      const [row] = await db
        .update(aiMutationSnapshots)
        .set({ undoneAt: new Date() })
        .where(
          and(eq(aiMutationSnapshots.workspaceId, workspaceId), eq(aiMutationSnapshots.id, snapshotId))
        )
        .returning();
      if (!row) return null;
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        conversationId: row.conversationId,
        targetTable: row.targetTable,
        targetId: row.targetId,
        operation: row.operation as 'update' | 'soft_delete',
        beforeState: row.beforeState as Record<string, unknown>,
        undoneAt: row.undoneAt,
        createdAt: row.createdAt,
      };
    },

    async createAiWorkflow(params) {
      const [row] = await db
        .insert(aiWorkflows)
        .values({
          workspaceId: params.workspaceId,
          toolName: params.toolName,
          tier: params.tier,
          argsJson: params.argsJson,
        })
        .returning();
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        toolName: row.toolName,
        tier: row.tier,
        argsJson: row.argsJson as Record<string, unknown>,
        status: row.status as StoredAiWorkflow['status'],
        resultJson: (row.resultJson as Record<string, unknown> | null) ?? null,
        createdAt: row.createdAt,
        resolvedAt: row.resolvedAt,
      };
    },

    async getAiWorkflow(workspaceId, workflowId) {
      const [row] = await db
        .select()
        .from(aiWorkflows)
        .where(and(eq(aiWorkflows.workspaceId, workspaceId), eq(aiWorkflows.id, workflowId)))
        .limit(1);
      if (!row) return null;
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        toolName: row.toolName,
        tier: row.tier,
        argsJson: row.argsJson as Record<string, unknown>,
        status: row.status as StoredAiWorkflow['status'],
        resultJson: (row.resultJson as Record<string, unknown> | null) ?? null,
        createdAt: row.createdAt,
        resolvedAt: row.resolvedAt,
      };
    },

    async resolveAiWorkflow(workspaceId, workflowId, params) {
      const [row] = await db
        .update(aiWorkflows)
        .set({
          status: params.status,
          resultJson: params.resultJson ?? null,
          resolvedAt: new Date(),
        })
        .where(and(eq(aiWorkflows.workspaceId, workspaceId), eq(aiWorkflows.id, workflowId)))
        .returning();
      if (!row) return null;
      return {
        id: row.id,
        workspaceId: row.workspaceId,
        toolName: row.toolName,
        tier: row.tier,
        argsJson: row.argsJson as Record<string, unknown>,
        status: row.status as StoredAiWorkflow['status'],
        resultJson: (row.resultJson as Record<string, unknown> | null) ?? null,
        createdAt: row.createdAt,
        resolvedAt: row.resolvedAt,
      };
    },

    async incrementAudioReplayCount(attemptId, questionId) {
      const key = `${attemptId}:${questionId}`;
      const next = (pgAudioReplays.get(key) ?? 0) + 1;
      pgAudioReplays.set(key, next);
      return next;
    },

    async createGradingJob(params) {
      const [row] = await db
        .insert(gradingJobs)
        .values({
          workspaceId: params.workspaceId,
          jobType: params.jobType,
          sheetGroupId: params.sheetGroupId,
          pageOrder: params.pageOrder,
          artifactFileId: params.artifactFileId,
          studentId: params.studentId,
          attemptId: params.attemptId,
          questionId: params.questionId,
          gradeItemId: params.gradeItemId,
          piiMasked: params.piiMasked,
          extractedText: params.extractedText,
          confidenceScore: params.confidenceScore !== null ? String(params.confidenceScore) : null,
          status: params.status,
          retentionExpiresAt: params.retentionExpiresAt,
        })
        .returning();
      return mapGradingJob(row);
    },

    async getGradingJobById(workspaceId, jobId) {
      const [row] = await db
        .select()
        .from(gradingJobs)
        .where(and(eq(gradingJobs.workspaceId, workspaceId), eq(gradingJobs.id, jobId)))
        .limit(1);
      return row ? mapGradingJob(row) : null;
    },

    async listGradingJobs(workspaceId, jobType) {
      const rows = await db
        .select()
        .from(gradingJobs)
        .where(
          and(
            eq(gradingJobs.workspaceId, workspaceId),
            ...(jobType ? [eq(gradingJobs.jobType, jobType)] : [])
          )
        )
        .orderBy(desc(gradingJobs.createdAt));
      return rows.map(mapGradingJob);
    },

    async listGradingJobsBySheetGroup(workspaceId, sheetGroupId) {
      const rows = await db
        .select()
        .from(gradingJobs)
        .where(and(eq(gradingJobs.workspaceId, workspaceId), eq(gradingJobs.sheetGroupId, sheetGroupId)));
      return rows.map(mapGradingJob).sort((a, b) => a.pageOrder - b.pageOrder);
    },

    async updateGradingJobTranscript(workspaceId, jobId, extractedText) {
      const existing = await this.getGradingJobById(workspaceId, jobId);
      if (!existing) return null;
      const nextStatus = existing.status === 'needs_review' || existing.status === 'pending' ? 'ready' : existing.status;
      const [row] = await db
        .update(gradingJobs)
        .set({ extractedText, status: nextStatus })
        .where(eq(gradingJobs.id, jobId))
        .returning();
      return mapGradingJob(row);
    },

    async finalizeGradingJob(workspaceId, jobId, params) {
      const [row] = await db
        .update(gradingJobs)
        .set({
          status: 'finalized',
          finalizedAt: params.finalizedAt,
          retentionExpiresAt: params.retentionExpiresAt,
        })
        .where(and(eq(gradingJobs.workspaceId, workspaceId), eq(gradingJobs.id, jobId)))
        .returning();
      return row ? mapGradingJob(row) : null;
    },

    async listExpiredGradingArtifacts(now) {
      const rows = await db
        .select()
        .from(gradingJobs)
        .where(
          and(
            isNotNull(gradingJobs.artifactFileId),
            isNull(gradingJobs.artifactDeletedAt),
            lte(gradingJobs.retentionExpiresAt, now)
          )
        );
      return rows.map(mapGradingJob);
    },

    async markGradingArtifactDeleted(jobId, deletedAt) {
      await db
        .update(gradingJobs)
        .set({ artifactDeletedAt: deletedAt, artifactFileId: null })
        .where(eq(gradingJobs.id, jobId));
    },
  };
}
