import { randomUUID } from 'node:crypto';
import type {
  Phase4Store,
  StoredAiMutationSnapshot,
  StoredAiWorkflow,
  StoredAssessment,
  StoredAssessmentAnswer,
  StoredAssessmentAttempt,
  StoredAssessmentVersion,
  StoredDeletionRecord,
  StoredGrade,
  StoredGradeHistory,
  StoredGradeItem,
  StoredGradingJob,
  StoredIntegrityEvent,
  StoredLiveSession,
} from './types.js';

export interface Phase4MemoryContext {
  trashMap: Map<string, StoredDeletionRecord>;
}

function extractAnswerKeys(questions: StoredAssessmentVersion['questionsSnapshot']): Record<string, unknown> {
  const keys: Record<string, unknown> = {};
  for (const q of questions) {
    if (q.answerKey !== undefined) {
      keys[q.id] = structuredClone(q.answerKey);
    }
  }
  return keys;
}

export function createPhase4MemoryStore(ctx: Phase4MemoryContext): Phase4Store & {
  restoreAssessmentRecord: (workspaceId: string, assessmentId: string, resolution: 'fail' | 'rename') => {
    status: 'not_found' | 'conflict' | 'restored';
    currentName?: string;
    suggestedName?: string;
    restoredName?: string;
  };
  purgeAssessmentRecord: (assessmentId: string) => void;
  exportPhase4Snapshot: () => Record<string, unknown>;
  hydratePhase4Snapshot: (raw: Record<string, unknown>) => void;
} {
  const assessmentsMap = new Map<string, StoredAssessment>();
  const assessmentVersionsMap = new Map<string, StoredAssessmentVersion>();
  const liveSessionsMap = new Map<string, StoredLiveSession>();
  const attemptsMap = new Map<string, StoredAssessmentAttempt>();
  const answersByAttempt = new Map<string, Map<string, StoredAssessmentAnswer>>();
  const integrityByAttempt = new Map<string, StoredIntegrityEvent[]>();
  const gradeItemsMap = new Map<string, StoredGradeItem>();
  const gradesMap = new Map<string, StoredGrade>();
  const gradeHistoryByGrade = new Map<string, StoredGradeHistory[]>();
  const aiSnapshotsMap = new Map<string, StoredAiMutationSnapshot>();
  const aiWorkflowsMap = new Map<string, StoredAiWorkflow>();
  const audioReplayCounts = new Map<string, number>();
  const gradingJobsMap = new Map<string, StoredGradingJob>();

  const cloneVersion = (v: StoredAssessmentVersion): StoredAssessmentVersion => ({
    ...v,
    questionsSnapshot: structuredClone(v.questionsSnapshot),
    answerKeysSnapshot: structuredClone(v.answerKeysSnapshot),
  });

  const cloneAttempt = (a: StoredAssessmentAttempt): StoredAssessmentAttempt => ({
    ...a,
    questionOrder: [...a.questionOrder],
  });

  return {
    restoreAssessmentRecord(workspaceId, assessmentId, resolution) {
      const a = assessmentsMap.get(assessmentId);
      if (!a) return { status: 'not_found' };
      const conflict = Array.from(assessmentsMap.values()).find(
        (x) =>
          x.workspaceId === workspaceId &&
          x.id !== a.id &&
          x.deletedAt === null &&
          x.title.trim().toLowerCase() === a.title.trim().toLowerCase()
      );
      if (conflict && resolution === 'fail') {
        return { status: 'conflict', currentName: a.title, suggestedName: `${a.title} (Restored)` };
      }
      if (conflict && resolution === 'rename') {
        a.title = `${a.title} (Restored)`;
      }
      a.deletedAt = null;
      a.purgeAt = null;
      a.updatedAt = new Date();
      return { status: 'restored', restoredName: a.title };
    },

    purgeAssessmentRecord(assessmentId) {
      // TM-15: preserve grade_items & grades (snapshots intact) while removing assessment definition
      for (const gi of gradeItemsMap.values()) {
        if (gi.assessmentId === assessmentId) {
          gi.assessmentId = null;
        }
      }
      for (const [vid, ver] of assessmentVersionsMap.entries()) {
        if (ver.assessmentId === assessmentId) {
          assessmentVersionsMap.delete(vid);
        }
      }
      assessmentsMap.delete(assessmentId);
    },

    async listActiveAssessments(workspaceId) {
      return Array.from(assessmentsMap.values())
        .filter((a) => a.workspaceId === workspaceId && a.deletedAt === null)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .map((a) => ({ ...a }));
    },

    async getActiveAssessmentById(workspaceId, assessmentId) {
      const a = assessmentsMap.get(assessmentId);
      if (!a || a.workspaceId !== workspaceId || a.deletedAt !== null) return null;
      return { ...a };
    },

    async createAssessment(params) {
      const now = new Date();
      const assessment: StoredAssessment = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        folderId: params.folderId ?? null,
        classId: params.classId ?? null,
        academicYearId: params.academicYearId ?? null,
        title: params.title.trim(),
        category: params.category,
        mode: params.mode,
        durationMinutes: params.durationMinutes,
        startAt: params.startAt,
        endAt: params.endAt,
        maxAttempts: params.maxAttempts,
        requireSeb: params.requireSeb ?? false,
        sebConfigKeyHash: params.sebConfigKeyHash ?? null,
        status: 'draft',
        deletedAt: null,
        purgeAt: null,
        createdAt: now,
        updatedAt: now,
      };
      assessmentsMap.set(assessment.id, assessment);

      const ver: StoredAssessmentVersion = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        assessmentId: assessment.id,
        versionNumber: 1,
        questionsSnapshot: structuredClone(params.questions),
        answerKeysSnapshot: extractAnswerKeys(params.questions),
        lockedAt: now,
      };
      assessmentVersionsMap.set(ver.id, ver);
      return { assessment: { ...assessment }, version: cloneVersion(ver) };
    },

    async updateAssessment(params) {
      const existing = assessmentsMap.get(params.assessmentId);
      if (!existing || existing.workspaceId !== params.workspaceId || existing.deletedAt !== null) return null;

      if (params.title !== undefined) existing.title = params.title.trim();
      if (params.folderId !== undefined) existing.folderId = params.folderId;
      if (params.classId !== undefined) existing.classId = params.classId;
      if (params.academicYearId !== undefined) existing.academicYearId = params.academicYearId;
      if (params.category !== undefined) existing.category = params.category;
      if (params.mode !== undefined) existing.mode = params.mode;
      if (params.durationMinutes !== undefined) existing.durationMinutes = params.durationMinutes;
      if (params.startAt !== undefined) existing.startAt = params.startAt;
      if (params.endAt !== undefined) existing.endAt = params.endAt;
      if (params.maxAttempts !== undefined) existing.maxAttempts = params.maxAttempts;
      if (params.requireSeb !== undefined) existing.requireSeb = params.requireSeb;
      if (params.sebConfigKeyHash !== undefined) existing.sebConfigKeyHash = params.sebConfigKeyHash;
      existing.updatedAt = new Date();

      const versions = Array.from(assessmentVersionsMap.values())
        .filter((v) => v.assessmentId === existing.id)
        .sort((a, b) => b.versionNumber - a.versionNumber);
      const latest = versions[0];
      const attemptCount = latest
        ? Array.from(attemptsMap.values()).filter((att) => att.assessmentVersionId === latest.id).length
        : 0;

      if (params.questions && latest && attemptCount === 0 && existing.status === 'draft') {
        latest.questionsSnapshot = structuredClone(params.questions);
        latest.answerKeysSnapshot = extractAnswerKeys(params.questions);
        latest.lockedAt = new Date();
        return { assessment: { ...existing }, version: cloneVersion(latest) };
      }

      if (params.questions) {
        const nextNum = (latest?.versionNumber ?? 0) + 1;
        const nextVer: StoredAssessmentVersion = {
          id: randomUUID(),
          workspaceId: params.workspaceId,
          assessmentId: existing.id,
          versionNumber: nextNum,
          questionsSnapshot: structuredClone(params.questions),
          answerKeysSnapshot: extractAnswerKeys(params.questions),
          lockedAt: new Date(),
        };
        assessmentVersionsMap.set(nextVer.id, nextVer);
        return { assessment: { ...existing }, version: cloneVersion(nextVer) };
      }

      return { assessment: { ...existing }, version: cloneVersion(latest) };
    },

    async publishAssessment(workspaceId, assessmentId) {
      const a = assessmentsMap.get(assessmentId);
      if (!a || a.workspaceId !== workspaceId || a.deletedAt !== null) return null;
      a.status = 'published';
      a.updatedAt = new Date();
      const latest = Array.from(assessmentVersionsMap.values())
        .filter((v) => v.assessmentId === a.id)
        .sort((x, y) => y.versionNumber - x.versionNumber)[0];
      if (!latest) return null;
      latest.lockedAt = new Date();
      return { assessment: { ...a }, version: cloneVersion(latest) };
    },

    async softDeleteAssessment(params) {
      const a = assessmentsMap.get(params.assessmentId);
      if (!a || a.workspaceId !== params.workspaceId || a.deletedAt !== null) return null;
      const now = new Date();
      a.deletedAt = now;
      a.purgeAt = params.purgeAt;
      a.updatedAt = now;
      const record: StoredDeletionRecord = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        entityType: 'assessment',
        entityId: a.id,
        entityTitleSnapshot: a.title,
        originalLocation: 'Bank Asesmen',
        deletionOrigin: 'MANUAL',
        deletedBy: params.deletedBy,
        deletedAt: now,
        purgeAt: params.purgeAt,
        restoredAt: null,
        purgedAt: null,
      };
      ctx.trashMap.set(record.id, record);
      return { assessment: { ...a }, record: { ...record } };
    },

    async getAssessmentVersionById(versionId) {
      const v = assessmentVersionsMap.get(versionId);
      return v ? cloneVersion(v) : null;
    },

    async getLatestAssessmentVersion(workspaceId, assessmentId) {
      const latest = Array.from(assessmentVersionsMap.values())
        .filter((v) => v.workspaceId === workspaceId && v.assessmentId === assessmentId)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0];
      return latest ? cloneVersion(latest) : null;
    },

    async countAttemptsForVersion(versionId) {
      let c = 0;
      for (const att of attemptsMap.values()) {
        if (att.assessmentVersionId === versionId) c++;
      }
      return c;
    },

    async getAttemptById(attemptId) {
      const a = attemptsMap.get(attemptId);
      return a ? cloneAttempt(a) : null;
    },

    async listAttemptsByVersion(workspaceId, assessmentVersionId) {
      return Array.from(attemptsMap.values())
        .filter((a) => a.workspaceId === workspaceId && a.assessmentVersionId === assessmentVersionId)
        .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
        .map(cloneAttempt);
    },

    async listAttemptsByLiveSession(workspaceId, liveSessionId) {
      return Array.from(attemptsMap.values())
        .filter((a) => a.workspaceId === workspaceId && a.liveSessionId === liveSessionId)
        .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
        .map(cloneAttempt);
    },

    async countStudentAttemptsForAssessment(workspaceId, assessmentId, studentId) {
      const verIds = new Set(
        Array.from(assessmentVersionsMap.values())
          .filter((v) => v.workspaceId === workspaceId && v.assessmentId === assessmentId)
          .map((v) => v.id)
      );
      let c = 0;
      for (const att of attemptsMap.values()) {
        if (att.workspaceId === workspaceId && att.studentId === studentId && verIds.has(att.assessmentVersionId)) {
          c++;
        }
      }
      return c;
    },

    async createAssessmentAttempt(params) {
      const now = new Date();
      const attempt: StoredAssessmentAttempt = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        assessmentVersionId: params.assessmentVersionId,
        liveSessionId: params.liveSessionId,
        studentId: params.studentId,
        guestName: params.guestName,
        participantTokenHash: params.participantTokenHash,
        kickedAt: null,
        attemptNumber: params.attemptNumber,
        status: 'in_progress',
        startedAt: now,
        accommodationMinutes: 0,
        effectiveDeadline: params.effectiveDeadline,
        lastHeartbeatAt: now,
        submittedAt: null,
        questionOrder: [...params.questionOrder],
      };
      attemptsMap.set(attempt.id, attempt);
      return cloneAttempt(attempt);
    },

    async updateAttemptDeadline(workspaceId, attemptId, params) {
      const att = attemptsMap.get(attemptId);
      if (!att || att.workspaceId !== workspaceId) return null;
      att.accommodationMinutes = params.accommodationMinutes;
      att.effectiveDeadline = params.effectiveDeadline;
      return cloneAttempt(att);
    },

    async updateAttemptHeartbeat(attemptId, at) {
      const att = attemptsMap.get(attemptId);
      if (!att) return null;
      att.lastHeartbeatAt = at;
      return cloneAttempt(att);
    },

    async submitAttemptAtomic(attemptId, submittedAt) {
      const att = attemptsMap.get(attemptId);
      if (!att || att.status !== 'in_progress') return null;
      att.status = 'submitted';
      att.submittedAt = submittedAt;
      return cloneAttempt(att);
    },

    async listAttemptAnswers(attemptId) {
      const map = answersByAttempt.get(attemptId);
      if (!map) return [];
      return Array.from(map.values()).map((x) => ({ ...x, answerPayload: structuredClone(x.answerPayload) }));
    },

    async upsertAttemptAnswers(attemptId, items) {
      let map = answersByAttempt.get(attemptId);
      if (!map) {
        map = new Map();
        answersByAttempt.set(attemptId, map);
      }
      const now = new Date();
      const updated: StoredAssessmentAnswer[] = [];
      for (const item of items) {
        const existing = map.get(item.questionId);
        if (existing) {
          existing.answerPayload = structuredClone(item.payload);
          existing.savedAt = now;
          updated.push({ ...existing, answerPayload: structuredClone(existing.answerPayload) });
        } else {
          const row: StoredAssessmentAnswer = {
            id: randomUUID(),
            attemptId,
            questionId: item.questionId,
            answerPayload: structuredClone(item.payload),
            autoScore: null,
            aiDraftScore: null,
            finalScore: null,
            savedAt: now,
          };
          map.set(item.questionId, row);
          updated.push({ ...row, answerPayload: structuredClone(row.answerPayload) });
        }
      }
      return updated;
    },

    async setAttemptAnswerAutoScores(attemptId, scores) {
      let map = answersByAttempt.get(attemptId);
      if (!map) {
        map = new Map();
        answersByAttempt.set(attemptId, map);
      }
      const now = new Date();
      for (const s of scores) {
        const existing = map.get(s.questionId);
        if (existing) {
          existing.autoScore = s.autoScore;
          existing.finalScore = s.autoScore;
        } else {
          map.set(s.questionId, {
            id: randomUUID(),
            attemptId,
            questionId: s.questionId,
            answerPayload: null,
            autoScore: s.autoScore,
            aiDraftScore: null,
            finalScore: s.autoScore,
            savedAt: now,
          });
        }
      }
    },

    async setAttemptAnswerAiDraftScore(attemptId, questionId, aiDraftScore) {
      let map = answersByAttempt.get(attemptId);
      if (!map) {
        map = new Map();
        answersByAttempt.set(attemptId, map);
      }
      const existing = map.get(questionId);
      if (existing) {
        existing.aiDraftScore = aiDraftScore;
      } else {
        map.set(questionId, {
          id: randomUUID(),
          attemptId,
          questionId,
          answerPayload: null,
          autoScore: null,
          aiDraftScore,
          finalScore: null,
          savedAt: new Date(),
        });
      }
    },

    async listIntegrityEvents(attemptId) {
      return (integrityByAttempt.get(attemptId) ?? []).map((e) => ({
        ...e,
        metadata: e.metadata ? { ...e.metadata } : null,
      }));
    },

    async appendIntegrityEvents(attemptId, events) {
      const list = integrityByAttempt.get(attemptId) ?? [];
      const MAX_EVENTS = 100;
      let inserted = 0;
      let capped = false;
      for (const ev of events) {
        if (list.length >= MAX_EVENTS) {
          capped = true;
          break;
        }
        list.push({
          id: randomUUID(),
          attemptId,
          eventType: ev.eventType,
          severity: ev.severity,
          metadata: ev.metadata ? { ...ev.metadata } : null,
          serverTs: new Date(),
        });
        inserted++;
      }
      if (list.length >= MAX_EVENTS && events.length > inserted) {
        capped = true;
      }
      integrityByAttempt.set(attemptId, list);
      return { inserted, total: list.length, capped };
    },

    async createLiveSession(params) {
      const session: StoredLiveSession = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        assessmentVersionId: params.assessmentVersionId,
        classId: params.classId ?? null,
        academicYearId: params.academicYearId ?? null,
        hostUserId: params.hostUserId,
        roomPin: params.roomPin,
        pacingMode: params.pacingMode,
        projectorPrivacyMode: params.projectorPrivacyMode,
        currentQuestionIndex: 0,
        maxParticipants: params.maxParticipants,
        isLocked: false,
        status: 'lobby',
        startedAt: null,
        pausedAt: null,
        endedAt: null,
        createdAt: new Date(),
      };
      liveSessionsMap.set(session.id, session);
      return { ...session };
    },

    async getLiveSessionById(sessionId) {
      const s = liveSessionsMap.get(sessionId);
      return s ? { ...s } : null;
    },

    async findActiveLiveSessionByPin(roomPin) {
      const s = Array.from(liveSessionsMap.values()).find(
        (x) => x.roomPin === roomPin && x.status !== 'ended'
      );
      return s ? { ...s } : null;
    },

    async listLiveSessions(workspaceId) {
      return Array.from(liveSessionsMap.values())
        .filter((s) => s.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((s) => ({ ...s }));
    },

    async updateLiveSession(workspaceId, sessionId, patch) {
      const s = liveSessionsMap.get(sessionId);
      if (!s || s.workspaceId !== workspaceId) return null;
      if (patch.status !== undefined) s.status = patch.status;
      if (patch.isLocked !== undefined) s.isLocked = patch.isLocked;
      if (patch.currentQuestionIndex !== undefined) s.currentQuestionIndex = patch.currentQuestionIndex;
      if (patch.startedAt !== undefined) s.startedAt = patch.startedAt;
      if (patch.pausedAt !== undefined) s.pausedAt = patch.pausedAt;
      if (patch.endedAt !== undefined) s.endedAt = patch.endedAt;
      return { ...s };
    },

    async kickAttemptFromLiveSession(workspaceId, sessionId, attemptId) {
      const att = attemptsMap.get(attemptId);
      if (!att || att.workspaceId !== workspaceId || att.liveSessionId !== sessionId) return null;
      att.kickedAt = new Date();
      if (att.status === 'in_progress') {
        att.status = 'auto_submitted';
        att.submittedAt = new Date();
      }
      return cloneAttempt(att);
    },

    async listGradeItems(workspaceId) {
      return Array.from(gradeItemsMap.values())
        .filter((g) => g.workspaceId === workspaceId && g.deletedAt === null)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((g) => ({ ...g }));
    },

    async getOrCreateGradeItemForAssessment(params) {
      const existing = Array.from(gradeItemsMap.values()).find(
        (g) =>
          g.workspaceId === params.workspaceId &&
          g.assessmentId === params.assessmentId &&
          g.deletedAt === null
      );
      if (existing) return { ...existing };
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
      const gi: StoredGradeItem = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        classId: params.classId,
        assessmentId: params.assessmentId,
        title: params.title.trim(),
        category: params.category,
        weight: params.weight,
        maxScore: params.maxScore,
        deletedAt: null,
        createdAt: new Date(),
      };
      gradeItemsMap.set(gi.id, gi);
      return { ...gi };
    },

    async listGrades(workspaceId) {
      return Array.from(gradesMap.values())
        .filter((g) => g.workspaceId === workspaceId && g.deletedAt === null)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((g) => ({ ...g }));
    },

    async listPublishedStudentGrades(workspaceId, studentId) {
      return Array.from(gradesMap.values())
        .filter(
          (g) =>
            g.workspaceId === workspaceId &&
            g.studentId === studentId &&
            g.status === 'published' &&
            g.deletedAt === null
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((g) => ({ ...g }));
    },

    async getGradeById(workspaceId, gradeId) {
      const g = gradesMap.get(gradeId);
      if (!g || g.workspaceId !== workspaceId || g.deletedAt !== null) return null;
      return { ...g };
    },

    async upsertGradeFromAttempt(params) {
      const existing = params.studentId
        ? Array.from(gradesMap.values()).find(
            (g) =>
              g.workspaceId === params.workspaceId &&
              g.gradeItemId === params.gradeItemId &&
              g.studentId === params.studentId &&
              g.deletedAt === null
          )
        : undefined;

      if (existing) {
        existing.score = params.score;
        existing.status = params.status;
        return { ...existing };
      }

      const row: StoredGrade = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        gradeItemId: params.gradeItemId,
        studentId: params.studentId,
        studentNameSnapshot: params.studentNameSnapshot,
        classNameSnapshot: params.classNameSnapshot,
        assessmentTitleSnapshot: params.assessmentTitleSnapshot,
        score: params.score,
        status: params.status,
        confirmedBy: null,
        confirmedAt: null,
        deletedAt: null,
        createdAt: new Date(),
      };
      gradesMap.set(row.id, row);
      return { ...row };
    },

    async confirmOrPublishGrade(params) {
      const g = gradesMap.get(params.gradeId);
      if (!g || g.workspaceId !== params.workspaceId || g.deletedAt !== null) return null;

      const hist: StoredGradeHistory = {
        id: randomUUID(),
        gradeId: g.id,
        oldScore: g.score,
        newScore: params.score,
        oldStatus: g.status,
        newStatus: params.status,
        actorId: params.actorId,
        reason: params.reason,
        createdAt: new Date(),
      };

      const histList = gradeHistoryByGrade.get(g.id) ?? [];
      histList.push(hist);
      gradeHistoryByGrade.set(g.id, histList);

      g.score = params.score;
      g.status = params.status;
      g.confirmedBy = params.actorId;
      g.confirmedAt = new Date();
      return { grade: { ...g }, history: { ...hist } };
    },

    async createManualGrade(params) {
      const now = new Date();
      const g: StoredGrade = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        gradeItemId: null,
        studentId: params.studentId,
        studentNameSnapshot: params.studentNameSnapshot.trim(),
        classNameSnapshot: params.classNameSnapshot.trim(),
        assessmentTitleSnapshot: params.assessmentTitleSnapshot.trim(),
        score: params.score,
        status: params.status,
        confirmedBy: params.actorId,
        confirmedAt: now,
        deletedAt: null,
        createdAt: now,
      };
      gradesMap.set(g.id, g);
      const hist: StoredGradeHistory = {
        id: randomUUID(),
        gradeId: g.id,
        oldScore: null,
        newScore: params.score,
        oldStatus: null,
        newStatus: params.status,
        actorId: params.actorId,
        reason: params.reason,
        createdAt: now,
      };
      gradeHistoryByGrade.set(g.id, [hist]);
      return { grade: { ...g }, history: { ...hist } };
    },

    async deleteGradeEntry(workspaceId, gradeId) {
      const g = gradesMap.get(gradeId);
      if (!g || g.workspaceId !== workspaceId || g.deletedAt !== null) return false;
      gradesMap.delete(gradeId);
      gradeHistoryByGrade.delete(gradeId);
      return true;
    },

    async listGradeHistory(workspaceId, gradeId) {
      const g = gradesMap.get(gradeId);
      if (!g || g.workspaceId !== workspaceId) return [];
      return (gradeHistoryByGrade.get(gradeId) ?? []).map((h) => ({ ...h }));
    },

    async createAiMutationSnapshot(params) {
      const snap: StoredAiMutationSnapshot = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        conversationId: null,
        targetTable: params.targetTable,
        targetId: params.targetId,
        operation: params.operation,
        beforeState: structuredClone(params.beforeState),
        undoneAt: null,
        createdAt: new Date(),
      };
      aiSnapshotsMap.set(snap.id, snap);
      return { ...snap, beforeState: structuredClone(snap.beforeState) };
    },

    async getAiMutationSnapshot(workspaceId, snapshotId) {
      const snap = aiSnapshotsMap.get(snapshotId);
      if (!snap || snap.workspaceId !== workspaceId) return null;
      return { ...snap, beforeState: structuredClone(snap.beforeState) };
    },

    async markAiMutationUndone(workspaceId, snapshotId) {
      const snap = aiSnapshotsMap.get(snapshotId);
      if (!snap || snap.workspaceId !== workspaceId) return null;
      snap.undoneAt = new Date();
      return { ...snap, beforeState: structuredClone(snap.beforeState) };
    },

    async createAiWorkflow(params) {
      const wf: StoredAiWorkflow = {
        id: randomUUID(),
        workspaceId: params.workspaceId,
        toolName: params.toolName,
        tier: params.tier,
        argsJson: structuredClone(params.argsJson),
        status: 'awaiting_confirmation',
        resultJson: null,
        createdAt: new Date(),
        resolvedAt: null,
      };
      aiWorkflowsMap.set(wf.id, wf);
      return { ...wf, argsJson: structuredClone(wf.argsJson) };
    },

    async getAiWorkflow(workspaceId, workflowId) {
      const wf = aiWorkflowsMap.get(workflowId);
      if (!wf || wf.workspaceId !== workspaceId) return null;
      return { ...wf, argsJson: structuredClone(wf.argsJson) };
    },

    async resolveAiWorkflow(workspaceId, workflowId, params) {
      const wf = aiWorkflowsMap.get(workflowId);
      if (!wf || wf.workspaceId !== workspaceId) return null;
      wf.status = params.status;
      wf.resultJson = params.resultJson ? structuredClone(params.resultJson) : null;
      wf.resolvedAt = new Date();
      return { ...wf, argsJson: structuredClone(wf.argsJson) };
    },

    async incrementAudioReplayCount(attemptId, questionId) {
      const key = `${attemptId}:${questionId}`;
      const next = (audioReplayCounts.get(key) ?? 0) + 1;
      audioReplayCounts.set(key, next);
      return next;
    },

    async createGradingJob(params) {
      const job: StoredGradingJob = {
        id: randomUUID(),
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
        confidenceScore: params.confidenceScore,
        status: params.status,
        finalizedAt: null,
        retentionExpiresAt: params.retentionExpiresAt,
        artifactDeletedAt: null,
        createdAt: new Date(),
      };
      gradingJobsMap.set(job.id, job);
      return { ...job };
    },

    async getGradingJobById(workspaceId, jobId) {
      const j = gradingJobsMap.get(jobId);
      if (!j || j.workspaceId !== workspaceId) return null;
      return { ...j };
    },

    async listGradingJobs(workspaceId, jobType) {
      return Array.from(gradingJobsMap.values())
        .filter((j) => j.workspaceId === workspaceId && (!jobType || j.jobType === jobType))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((j) => ({ ...j }));
    },

    async listGradingJobsBySheetGroup(workspaceId, sheetGroupId) {
      return Array.from(gradingJobsMap.values())
        .filter((j) => j.workspaceId === workspaceId && j.sheetGroupId === sheetGroupId)
        .sort((a, b) => a.pageOrder - b.pageOrder)
        .map((j) => ({ ...j }));
    },

    async updateGradingJobTranscript(workspaceId, jobId, extractedText) {
      const j = gradingJobsMap.get(jobId);
      if (!j || j.workspaceId !== workspaceId) return null;
      j.extractedText = extractedText;
      if (j.status === 'needs_review' || j.status === 'pending') {
        j.status = 'ready';
      }
      return { ...j };
    },

    async finalizeGradingJob(workspaceId, jobId, params) {
      const j = gradingJobsMap.get(jobId);
      if (!j || j.workspaceId !== workspaceId) return null;
      j.status = 'finalized';
      j.finalizedAt = params.finalizedAt;
      j.retentionExpiresAt = params.retentionExpiresAt;
      return { ...j };
    },

    async listExpiredGradingArtifacts(now) {
      return Array.from(gradingJobsMap.values())
        .filter(
          (j) =>
            j.artifactFileId !== null &&
            j.artifactDeletedAt === null &&
            j.retentionExpiresAt !== null &&
            j.retentionExpiresAt.getTime() <= now.getTime()
        )
        .map((j) => ({ ...j }));
    },

    async markGradingArtifactDeleted(jobId, deletedAt) {
      const j = gradingJobsMap.get(jobId);
      if (j) {
        j.artifactDeletedAt = deletedAt;
        j.artifactFileId = null;
      }
    },

    exportPhase4Snapshot() {
      return {
        assessments: Array.from(assessmentsMap.entries()),
        assessmentVersions: Array.from(assessmentVersionsMap.entries()),
        liveSessions: Array.from(liveSessionsMap.entries()),
        attempts: Array.from(attemptsMap.entries()),
        answersByAttempt: Array.from(answersByAttempt.entries()).map(([k, v]) => [k, Array.from(v.entries())]),
        integrityByAttempt: Array.from(integrityByAttempt.entries()),
        gradeItems: Array.from(gradeItemsMap.entries()),
        grades: Array.from(gradesMap.entries()),
        gradeHistoryByGrade: Array.from(gradeHistoryByGrade.entries()),
        aiSnapshots: Array.from(aiSnapshotsMap.entries()),
        aiWorkflows: Array.from(aiWorkflowsMap.entries()),
        audioReplayCounts: Array.from(audioReplayCounts.entries()),
        gradingJobs: Array.from(gradingJobsMap.entries()),
      };
    },

    hydratePhase4Snapshot(raw: Record<string, unknown>) {
      const loadMap = <V>(key: string, target: Map<string, V>) => {
        target.clear();
        const list = raw[key];
        if (!Array.isArray(list)) return;
        for (const entry of list) {
          if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string') {
            target.set(entry[0], entry[1] as V);
          }
        }
      };
      loadMap('assessments', assessmentsMap);
      loadMap('assessmentVersions', assessmentVersionsMap);
      loadMap('liveSessions', liveSessionsMap);
      loadMap('attempts', attemptsMap);
      answersByAttempt.clear();
      if (Array.isArray(raw.answersByAttempt)) {
        for (const entry of raw.answersByAttempt) {
          if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && Array.isArray(entry[1])) {
            const inner = new Map<string, StoredAssessmentAnswer>();
            for (const sub of entry[1]) {
              if (Array.isArray(sub) && sub.length === 2 && typeof sub[0] === 'string') {
                inner.set(sub[0], sub[1] as StoredAssessmentAnswer);
              }
            }
            answersByAttempt.set(entry[0], inner);
          }
        }
      }
      loadMap('integrityByAttempt', integrityByAttempt);
      loadMap('gradeItems', gradeItemsMap);
      loadMap('grades', gradesMap);
      loadMap('gradeHistoryByGrade', gradeHistoryByGrade);
      loadMap('aiSnapshots', aiSnapshotsMap);
      loadMap('aiWorkflows', aiWorkflowsMap);
      loadMap('audioReplayCounts', audioReplayCounts);
      loadMap('gradingJobs', gradingJobsMap);
    },
  };
}
