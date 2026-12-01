import type { Hono } from 'hono';
import { createAltchaChallenge, type AdapterRegistry } from '@uussrir/adapters/worker';
import { createProblem, type AppEnv } from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import {
  createWorkspaceBackupSnapshot,
  MAINTENANCE_STATUS_SETTING_KEY,
  runScheduledMaintenanceSweep,
  verifyBackupRestoreDrill,
  type MaintenanceRunSummary,
} from '../workers/maintenance.js';
import { problemJson, requireOwnerRole, requireSession } from './http.js';

export function registerDashboardRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  app.get('/api/v1/public/security-config', (c) => {
    c.header('Cache-Control', 'no-store');
    const captchaDriver = deps.env.CAPTCHA_DRIVER;
    const altchaChallenge =
      captchaDriver === 'altcha' ? createAltchaChallenge(deps.env.AUTH_SECRET) : null;
    const turnstileSiteKey =
      captchaDriver === 'turnstile' ? deps.env.CAPTCHA_SITE_KEY || '' : '';
    return c.json({
      captchaDriver,
      turnstileSiteKey,
      altchaChallenge,
    });
  });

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

  app.get('/api/v1/system/runtime-status', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const [providers, lastMaintenance, backups] = await Promise.all([
      deps.store.listAiProviderConfigs(auth.user.workspaceId),
      deps.store.getSystemSetting<MaintenanceRunSummary>(
        auth.user.workspaceId,
        MAINTENANCE_STATUS_SETTING_KEY
      ),
      deps.store.listBackupRuns(5),
    ]);
    const assetDomainMode =
      deps.env.STORAGE_DRIVER !== 's3'
        ? 'preview_memory'
        : !deps.env.ASSET_PUBLIC_BASE_URL.includes('r2.cloudflarestorage.com') &&
          deps.env.FILES_SIGNING_SECRET.length >= 32
          ? 'isolated_domain'
          : 'cloud_endpoint';
    return c.json({
      workspaceId: auth.user.workspaceId,
      databaseMode: deps.env.STORE_DRIVER === 'postgres' ? 'persistent' : 'preview_memory',
      fileStorageMode: deps.env.STORAGE_DRIVER === 's3' ? 'cloud_s3' : 'preview_memory',
      assetDomainMode,
      aiMode: providers.length > 0 ? 'personal_connected' : 'school_default',
      activeAiProvider: providers[0]?.provider ?? null,
      aiProviderCount: providers.length,
      mfaEnabled: auth.user.mfaEnabled,
      edgeCacheEnabled: deps.env.EDGE_CACHE_DRIVER === 'cloudflare',
      emailDeliveryMode: deps.env.EMAIL_DRIVER === 'memory' ? 'preview_memory' : 'active',
      captchaDriver: deps.env.CAPTCHA_DRIVER,
      cacheMode: deps.env.CACHE_DRIVER === 'postgres' || deps.env.CACHE_DRIVER === 'ioredis' ? 'shared' : 'memory',
      multimodalMode: providers.length > 0 ? 'personal_ai' : 'school_default',
      maintenance: {
        cronSchedule: '0 19 * * *',
        cronLabel: 'Setiap hari pukul 02.00 WIB',
        lastRun: lastMaintenance ?? null,
      },
      latestBackup: backups[0] ?? null,
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/v1/system/maintenance/run', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const summary = await runScheduledMaintenanceSweep({
      store: deps.store,
      adapters: deps.adapters,
      cron: 'manual',
      triggerSource: 'manual',
      workspaceId: auth.user.workspaceId,
      actorId: auth.user.id,
    });
    return c.json({ ok: true, summary });
  });

  app.get('/api/v1/system/backups', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const items = await deps.store.listBackupRuns(10);
    return c.json({ items });
  });

  app.post('/api/v1/system/backups/snapshot', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const result = await createWorkspaceBackupSnapshot({
      env: deps.env,
      store: deps.store,
      adapters: deps.adapters,
      workspaceId: auth.user.workspaceId,
      actorId: auth.user.id,
      triggerSource: 'manual',
    });
    return c.json({ ok: true, backup: result.backup, summary: result.summary }, 201);
  });

  app.post('/api/v1/system/backups/:id/verify-restore', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    try {
      const result = await verifyBackupRestoreDrill({
        env: deps.env,
        store: deps.store,
        adapters: deps.adapters,
        workspaceId: auth.user.workspaceId,
        backupId: c.req.param('id'),
        actorId: auth.user.id,
        triggerSource: 'manual',
      });
      return c.json({ ok: true, ...result });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'BACKUP_VERIFY_FAILED';
      const status = code === 'BACKUP_NOT_FOUND' || code === 'BACKUP_OBJECT_MISSING' ? 404 : 422;
      return problemJson(
        c,
        createProblem({
          status,
          code,
          title: 'Uji Pemulihan Cadangan Gagal',
          detail:
            code === 'BACKUP_NOT_FOUND'
              ? 'Riwayat cadangan tidak ditemukan.'
              : code === 'BACKUP_OBJECT_MISSING'
                ? 'Berkas cadangan belum ditemukan di penyimpanan awan.'
                : 'Arsip cadangan gagal diverifikasi keutuhannya.',
        })
      );
    }
  });

  app.post('/api/v1/system/edge-cache/purge', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const urls = [
      `${deps.env.PUBLIC_PORTFOLIO_URL}/`,
      `${deps.env.APP_BASE_URL}/api/v1/public/materials`,
    ];
    let upstreamPurged = deps.env.EDGE_CACHE_DRIVER === 'cloudflare';
    try {
      await deps.adapters.edgeCache.purgeUrls(urls);
    } catch (err) {
      void err;
      upstreamPurged = false;
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'EDGE_CACHE_PURGED_MANUAL',
      resourceType: 'edge_cache',
      resourceId: null,
      metadata: { urls, upstreamPurged },
    });

    return c.json({
      ok: true,
      purgedUrls: urls,
      edgeCacheEnabled: deps.env.EDGE_CACHE_DRIVER === 'cloudflare',
      detail: upstreamPurged
        ? 'Cache halaman publik berhasil disegarkan ke seluruh jaringan.'
        : 'Permintaan penyegaran halaman publik telah dicatat.',
    });
  });

  app.post('/api/v1/system/email/test', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    let body: Record<string, unknown> = {};
    const rawBody = await c.req.text();
    if (rawBody.trim()) {
      try {
        const parsed = JSON.parse(rawBody) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch (err) {
        void err;
        return problemJson(
          c,
          createProblem({
            status: 400,
            code: 'INVALID_JSON',
            title: 'Format Permintaan Tidak Valid',
            detail: 'Data permintaan uji kirim email tidak valid.',
          })
        );
      }
    }

    const customRecipient = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim() : '';
    if (
      customRecipient &&
      (customRecipient.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customRecipient))
    ) {
      return problemJson(
        c,
        createProblem({
          status: 400,
          code: 'INVALID_EMAIL',
          title: 'Alamat Email Tidak Valid',
          detail: 'Periksa format alamat email tujuan uji coba (contoh: nama@gmail.com).',
        })
      );
    }

    const recipient = customRecipient || auth.user.email || 'uus@uussrir.my.id';
    let delivery: { messageId: string };
    try {
      delivery = await deps.adapters.email.send({
        to: recipient,
        subject: 'Uji Pengiriman Email - Uus Teaching Workspace',
        text: 'Pengiriman notifikasi email dari Uus Teaching Workspace berfungsi normal.',
        html: '<p>Pengiriman notifikasi email dari <strong>Uus Teaching Workspace</strong> berfungsi normal.</p>',
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'unknown';
      await deps.store.appendAuditLog({
        workspaceId: auth.user.workspaceId,
        actorType: 'owner',
        actorId: auth.user.id,
        action: 'EMAIL_DELIVERY_TEST_FAILED',
        resourceType: 'email',
        resourceId: null,
        metadata: { reason, recipient },
      });
      return problemJson(
        c,
        createProblem({
          status: 502,
          code: 'EMAIL_DELIVERY_FAILED',
          title: 'Pengiriman Email Gagal',
          detail:
            'Email uji coba belum dapat dikirim. Pastikan alamat pengirim sudah terverifikasi di layanan email dan kunci akses masih aktif.',
        })
      );
    }

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'EMAIL_DELIVERY_TESTED',
      resourceType: 'email',
      resourceId: delivery.messageId,
      metadata: {
        recipient,
        recipientMode: deps.env.EMAIL_DRIVER === 'memory' ? 'preview_memory' : 'active',
      },
    });

    return c.json({
      ok: true,
      recipient,
      messageId: delivery.messageId,
      emailDeliveryMode: deps.env.EMAIL_DRIVER === 'memory' ? 'preview_memory' : 'active',
      detail:
        deps.env.EMAIL_DRIVER === 'memory'
          ? `Simulasi pengiriman email ke ${recipient} berhasil dicatat (mode pratinjau sekolah).`
          : `Email uji coba berhasil dikirim ke ${recipient}.`,
    });
  });

  app.get('/api/v1/system/readiness', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const workspaceId = auth.user.workspaceId;
    const [
      academicYears,
      classes,
      students,
      materials,
      rpms,
      assessments,
      grades,
      providers,
      backups,
      lastMaintenance,
    ] = await Promise.all([
      deps.store.listAcademicYears(workspaceId),
      deps.store.listActiveClasses(workspaceId),
      deps.store.listActiveStudents(workspaceId),
      deps.store.listAccessibleMaterials({ workspaceId, role: 'owner', enrolledClassIds: [] }),
      deps.store.listActiveRpms(workspaceId),
      deps.store.listActiveAssessments(workspaceId),
      deps.store.listGrades(workspaceId),
      deps.store.listAiProviderConfigs(workspaceId),
      deps.store.listBackupRuns(5),
      deps.store.getSystemSetting<MaintenanceRunSummary>(workspaceId, MAINTENANCE_STATUS_SETTING_KEY),
    ]);

    const activeYears = academicYears.filter((y) => y.isActive);
    const publicMaterials = materials.filter((m) => m.visibility === 'public');
    const publishedAssessments = assessments.filter((a) => a.status === 'published');
    const activatedStudents = students.filter((s) => s.accountStatus === 'active');

    const items = [
      {
        id: 'academic_structure',
        title: 'Tahun Ajaran & Daftar Kelas',
        done: activeYears.length > 0 && classes.length > 0,
        detail: `${activeYears.length} tahun ajaran aktif, ${classes.length} kelas aktif.`,
        route: '/teacher/students',
      },
      {
        id: 'students_and_consent',
        title: 'Data Siswa & Persetujuan Wali',
        done: students.length > 0 && activatedStudents.length > 0,
        detail: `${students.length} siswa terdaftar (${activatedStudents.length} akun aktif).`,
        route: '/teacher/students',
      },
      {
        id: 'public_materials',
        title: 'Bahan Ajar Publik di Portofolio',
        done: publicMaterials.length > 0,
        detail: `${publicMaterials.length} dari ${materials.length} materi dibagikan untuk publik.`,
        route: '/teacher/materials',
      },
      {
        id: 'rpm_lesson_plans',
        title: 'Rencana Pembelajaran (RPM)',
        done: rpms.length > 0,
        detail: `${rpms.length} dokumen RPM aktif siap ajar.`,
        route: '/teacher/rpm',
      },
      {
        id: 'assessments_ready',
        title: 'Kuis atau Ujian Terbit',
        done: publishedAssessments.length > 0,
        detail: `${publishedAssessments.length} dari ${assessments.length} paket kuis diterbitkan.`,
        route: '/teacher/assessments',
      },
      {
        id: 'gradebook_recorded',
        title: 'Catatan Nilai di Daftar Nilai',
        done: grades.length > 0,
        detail: `${grades.length} entri nilai tersimpan.`,
        route: '/teacher/grades',
      },
      {
        id: 'owner_mfa',
        title: 'Keamanan Masuk 2 Langkah',
        done: auth.user.mfaEnabled,
        detail: auth.user.mfaEnabled
          ? 'Pelindung kode 6 angka sudah aktif.'
          : 'Aktifkan kode 6 angka dari aplikasi autentikator.',
        route: '/teacher/settings',
      },
      {
        id: 'personal_ai',
        title: 'Layanan AI Pribadi & Pindai Foto/Suara',
        done: providers.length > 0,
        detail:
          providers.length > 0
            ? `Terhubung dengan ${providers[0].provider}.`
            : 'Saat ini memakai mode standar sekolah.',
        route: '/teacher/settings',
      },
      {
        id: 'backup_and_retention',
        title: 'Cadangan Data & Pembersihan Otomatis',
        done: backups.length > 0 || Boolean(lastMaintenance),
        detail:
          backups.length > 0
            ? `${backups.length} cadangan tercatat.`
            : lastMaintenance
              ? 'Pembersihan berkas otomatis sudah pernah dijalankan.'
              : 'Buat 1 salinan cadangan data pertama untuk keamanan.',
        route: '/teacher/settings',
      },
    ];

    const completedCount = items.filter((item) => item.done).length;
    const totalCount = items.length;
    const readinessPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return c.json({
      workspaceId,
      completedCount,
      totalCount,
      readinessPct,
      items,
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/v1/system/storage/test', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const probe = (await deps.adapters.storage.checkStorageHealth?.()) ?? {
      ok: true,
      statusCode: 200,
      detail: 'Penyimpanan berkas aktif.',
    };

    await deps.store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: 'owner',
      actorId: auth.user.id,
      action: 'STORAGE_CONNECTION_TESTED',
      resourceType: 'system_storage',
      resourceId: null,
      metadata: {
        ok: probe.ok,
        statusCode: probe.statusCode,
        errorCode: probe.errorCode ?? null,
      },
    });

    return c.json({
      ok: true,
      reachable: probe.ok,
      statusCode: probe.statusCode,
      errorCode: probe.errorCode ?? null,
      detail: probe.detail,
      storageMode: deps.env.STORAGE_DRIVER === 's3' ? 'cloud_s3' : 'preview_memory',
    });
  });
}
