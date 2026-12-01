import type { Hono } from 'hono';
import type { AdapterRegistry } from '@uussrir/adapters';
import {
  createProblem,
  generateOpaqueToken,
  hashToken,
  PkceChallengeRequestSchema,
  PkceExchangeSchema,
  signSessionToken,
  SyncPushSchema,
  verifyPkceS256,
  type AppEnv,
} from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';
import { extractClientIp, problemJson, requireOwnerRole, requireSession } from './http.js';

interface PkceAuthCodePayload {
  userId: string;
  workspaceId: string;
  codeChallenge: string;
  deviceLabel: string;
}

export interface SyncRecordSnapshot {
  entityType: 'rpm' | 'material' | 'grade_note';
  entityId: string;
  version: number;
  title: string;
  contentSummary: string;
  updatedAt: string;
}

interface WorkspaceSyncLedger {
  serverRevision: number;
  records: Record<string, SyncRecordSnapshot>;
}

const SYNC_LEDGER_TTL_SEC = 30 * 24 * 60 * 60;
const SYNC_LEDGER_SETTING_KEY = 'offline_sync_ledger';

async function loadSyncLedger(
  store: WorkspaceStore,
  cache: AdapterRegistry['cache'],
  workspaceId: string
): Promise<WorkspaceSyncLedger> {
  const fromStore = await store.getSystemSetting<WorkspaceSyncLedger>(workspaceId, SYNC_LEDGER_SETTING_KEY);
  if (fromStore && typeof fromStore === 'object' && typeof fromStore.serverRevision === 'number') {
    return fromStore;
  }
  const fromCache = await cache.get<WorkspaceSyncLedger>(`sync:ledger:${workspaceId}`);
  return (
    fromCache ?? {
      serverRevision: 0,
      records: {},
    }
  );
}

export function registerSyncRoutes(
  app: Hono,
  deps: { env: AppEnv; adapters: AdapterRegistry; store: WorkspaceStore }
): void {
  // === Phase 6 Dual-Auth: PKCE S256 Challenge & Exchange for Native/PWA Clients ===
  app.post('/api/v1/auth/pkce/challenge', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;

    const raw = await c.req.json().catch(() => null);
    const parsed = PkceChallengeRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Permintaan PKCE Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa codeChallenge PKCE Anda.',
        })
      );
    }

    const authCode = generateOpaqueToken(24);
    const cacheKey = `pkce:code:${hashToken(authCode)}`;
    await deps.adapters.cache.set<PkceAuthCodePayload>(
      cacheKey,
      {
        userId: auth.user.id,
        workspaceId: auth.user.workspaceId,
        codeChallenge: parsed.data.codeChallenge,
        deviceLabel: parsed.data.deviceLabel,
      },
      300
    );

    return c.json({ authCode, expiresInSec: 300 }, 201);
  });

  app.post('/api/v1/auth/pkce/exchange', async (c) => {
    const rl = await deps.adapters.cache.rateLimit(`rl:pkce-exchange:${extractClientIp(c)}`, 15, 60);
    if (!rl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_PKCE_ATTEMPTS',
          title: 'Terlalu Banyak Percobaan Otorisasi',
          detail: 'Tunggu 60 detik sebelum mencoba kembali.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = PkceExchangeSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Penukaran Kode PKCE Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa authCode dan codeVerifier Anda.',
        })
      );
    }

    const cacheKey = `pkce:code:${hashToken(parsed.data.authCode)}`;
    const stored = await deps.adapters.cache.get<PkceAuthCodePayload>(cacheKey);
    // One-time code consumption prevents replay attacks
    await deps.adapters.cache.del(cacheKey);

    if (!stored || !verifyPkceS256(parsed.data.codeVerifier, stored.codeChallenge)) {
      return problemJson(
        c,
        createProblem({
          status: 401,
          code: 'INVALID_PKCE_VERIFIER',
          title: 'Verifikasi PKCE Gagal',
          detail: 'Kode otorisasi tidak ditemukan, kedaluwarsa, atau verifier tidak cocok.',
        })
      );
    }

    const user = await deps.store.findUserById(stored.userId);
    if (!user) {
      return problemJson(
        c,
        createProblem({
          status: 401,
          code: 'UNAUTHORIZED',
          title: 'Akun Tidak Ditemukan',
          detail: 'Akun pemilik kode PKCE sudah tidak aktif.',
        })
      );
    }

    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000);
    const accessToken =
      deps.env.STORE_DRIVER === 'memory'
        ? signSessionToken(
            {
              uid: user.id,
              wid: user.workspaceId,
              uname: user.username,
              role: user.role,
              mfa: user.mfaEnabled,
              iat: nowMs,
              exp: expiresAt.getTime(),
            },
            deps.env.AUTH_SECRET
          )
        : generateOpaqueToken(32);
    await deps.store.createSession({
      userId: user.id,
      workspaceId: user.workspaceId,
      tokenHash: hashToken(accessToken),
      mfaVerified: user.mfaEnabled,
      expiresAt,
    });

    return c.json({
      accessToken,
      tokenType: 'Bearer',
      expiresAt: expiresAt.toISOString(),
      deviceLabel: stored.deviceLabel,
      user: {
        id: user.id,
        workspaceId: user.workspaceId,
        role: user.role,
        username: user.username,
        displayName: user.displayName,
      },
    });
  });

  // === Phase 6 Optimistic Offline Sync & Conflict Resolution ===
  app.get('/api/v1/sync/status', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const ledger = await loadSyncLedger(deps.store, deps.adapters.cache, auth.user.workspaceId);

    return c.json({
      workspaceId: auth.user.workspaceId,
      serverRevision: ledger.serverRevision,
      records: Object.values(ledger.records),
    });
  });

  app.post('/api/v1/sync/push', async (c) => {
    const auth = await requireSession(c, deps.store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const raw = await c.req.json().catch(() => null);
    const parsed = SyncPushSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Payload Sinkronisasi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa daftar perubahan sinkronisasi.',
        })
      );
    }

    const ledgerKey = `sync:ledger:${auth.user.workspaceId}`;
    const ledger = await loadSyncLedger(deps.store, deps.adapters.cache, auth.user.workspaceId);

    const applied: SyncRecordSnapshot[] = [];
    const conflicts: Array<{
      entityType: SyncRecordSnapshot['entityType'];
      entityId: string;
      baseVersion: number;
      serverVersion: number;
      serverSnapshot: SyncRecordSnapshot;
      clientPayload: { title: string; contentSummary: string };
    }> = [];
    const resolved: Array<{
      entityType: SyncRecordSnapshot['entityType'];
      entityId: string;
      version: number;
      serverSnapshot: SyncRecordSnapshot;
    }> = [];

    for (const item of parsed.data.mutations) {
      const recKey = `${item.entityType}:${item.entityId}`;
      const current = ledger.records[recKey];
      const currentVersion = current?.version ?? 0;

      if (current && item.baseVersion < currentVersion) {
        if (item.resolution === 'server_wins') {
          resolved.push({
            entityType: item.entityType,
            entityId: item.entityId,
            version: currentVersion,
            serverSnapshot: current,
          });
          continue;
        }
        if (item.resolution === 'fail_on_conflict') {
          conflicts.push({
            entityType: item.entityType,
            entityId: item.entityId,
            baseVersion: item.baseVersion,
            serverVersion: currentVersion,
            serverSnapshot: current,
            clientPayload: { title: item.title, contentSummary: item.contentSummary },
          });
          continue;
        }
      }

      const nextSnapshot: SyncRecordSnapshot = {
        entityType: item.entityType,
        entityId: item.entityId,
        version: currentVersion + 1,
        title: item.title,
        contentSummary: item.contentSummary,
        updatedAt: new Date().toISOString(),
      };
      ledger.records[recKey] = nextSnapshot;
      ledger.serverRevision += 1;
      applied.push(nextSnapshot);
    }

    await deps.store.upsertSystemSetting(auth.user.workspaceId, SYNC_LEDGER_SETTING_KEY, ledger);
    await deps.adapters.cache.set(ledgerKey, ledger, SYNC_LEDGER_TTL_SEC);

    return c.json({
      applied,
      conflicts,
      resolved,
      serverRevision: ledger.serverRevision,
    });
  });
}
