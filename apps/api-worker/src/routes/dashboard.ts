import type { Hono } from 'hono';
import type { AdapterRegistry } from '@uussrir/adapters';
import type { AppEnv } from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { requireOwnerRole, requireSession } from './http.js';

export function registerDashboardRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  app.get('/api/v1/dashboard/summary', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const workspaceId = auth.user.workspaceId;
    const spendKey = `ai:spend:${workspaceId}:${new Date().toISOString().slice(0, 10)}`;

    const [
      materials,
      rpms,
      assessments,
      liveSessions,
      grades,
      students,
      trashRecords,
      gradingJobs,
      aiDailySpendRaw,
    ] = await Promise.all([
      deps.store.listAccessibleMaterials({
        workspaceId,
        role: 'owner',
        enrolledClassIds: [],
      }),
      deps.store.listActiveRpms(workspaceId),
      deps.store.listActiveAssessments(workspaceId),
      deps.store.listLiveSessions(workspaceId),
      deps.store.listGrades(workspaceId),
      deps.store.listActiveStudents(workspaceId),
      deps.store.listTrashRecords(workspaceId),
      deps.store.listGradingJobs(workspaceId),
      deps.adapters.cache.get<number>(spendKey),
    ]);

    const aiDailySpendUsd = Number((aiDailySpendRaw ?? 0).toFixed(4));
    const dailyBudgetUsd = deps.env.AI_DAILY_DEFAULT_BUDGET_USD;
    const usagePct = Math.min(100, Math.round((aiDailySpendUsd / Math.max(0.01, dailyBudgetUsd)) * 100));

    return c.json({
      workspaceId,
      counts: {
        activeMaterials: materials.length,
        publicMaterials: materials.filter((m) => m.visibility === 'public').length,
        activeRpms: rpms.length,
        activeAssessments: assessments.length,
        publishedAssessments: assessments.filter((a) => a.status === 'published').length,
        activeLiveSessions: liveSessions.filter((s) => s.status === 'active' || s.status === 'lobby').length,
        pendingGrades: grades.filter(
          (g) => g.status === 'auto_draft' || g.status === 'ai_draft' || g.status === 'needs_review'
        ).length,
        publishedGrades: grades.filter((g) => g.status === 'published').length,
        activeStudents: students.length,
        pendingConsentStudents: students.filter((s) => s.accountStatus === 'pending_consent').length,
        pendingGradingJobs: gradingJobs.filter(
          (j) => j.status === 'pending' || j.status === 'needs_review' || j.status === 'ready'
        ).length,
        trashItems: trashRecords.filter((t) => t.restoredAt === null && t.purgedAt === null).length,
      },
      aiQuota: {
        dailySpendUsd: aiDailySpendUsd,
        dailyBudgetUsd,
        usagePct,
      },
      generatedAt: new Date().toISOString(),
    });
  });
}
