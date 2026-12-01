import { deleteCookie, setCookie } from 'hono/cookie';
import { Hono } from 'hono';
import { LocalHashEmbeddingAdapter, MemoryS3StorageAdapter, type AdapterRegistry } from '@uussrir/adapters/worker';
import {
  buildOtpAuthUri,
  ChangePasswordSchema,
  createProblem,
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  generateRecoveryCodes,
  generateTotpSecret,
  hashPassword,
  hashToken,
  LoginSchema,
  signSessionToken,
  UploadInitSchema,
  verifyPassword,
  verifyTotpToken,
  type AppEnv,
} from '@uussrir/validators';
import { registerMaterialsRoutes } from './routes/materials.js';
import { registerTrashRoutes } from './routes/trash.js';
import { registerStudentsRoutes } from './routes/students.js';
import { registerFormsRoutes } from './routes/forms.js';
import { registerRpmRoutes } from './routes/rpm.js';
import { registerAssessmentRoutes } from './routes/assessments.js';
import { registerGradingRoutes } from './routes/grading.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerMultimodalRoutes } from './routes/multimodal.js';
import { registerSyncRoutes } from './routes/sync.js';
import { registerDashboardRoutes } from './routes/dashboard.js';
import {
  extractSessionToken,
  problemJson,
  requireOwnerRole,
  requireSession,
  SESSION_COOKIE_NAME,
  type StatelessSessionContext,
} from './routes/http.js';
import { createInMemoryWorkspaceStore } from './store/memory-store.js';
import {
  isWorkspaceStore,
  type AuthStore,
  type WorkspaceStore,
} from './store/types.js';
import { executeJob } from './workers/job-executor.js';

export type { AuthStore, StoredSession, StoredUser, WorkspaceStore } from './store/types.js';

export interface AppDependencies {
  env: AppEnv;
  adapters: AdapterRegistry;
  store: AuthStore | WorkspaceStore;
}

function decodeStorageKey(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function withWorkspaceStore(authOrFull: AuthStore | WorkspaceStore): WorkspaceStore {
  if (isWorkspaceStore(authOrFull)) return authOrFull;
  const fallback = createInMemoryWorkspaceStore();
  return {
    ...fallback,
    findUserByIdentifier: authOrFull.findUserByIdentifier.bind(authOrFull),
    findUserById: authOrFull.findUserById.bind(authOrFull),
    updateUserMfa: authOrFull.updateUserMfa.bind(authOrFull),
    updateUserPassword: authOrFull.updateUserPassword?.bind(authOrFull),
    saveRecoveryCodes: authOrFull.saveRecoveryCodes.bind(authOrFull),
    consumeRecoveryCode: authOrFull.consumeRecoveryCode?.bind(authOrFull),
    createSession: authOrFull.createSession.bind(authOrFull),
    findSessionByTokenHash: authOrFull.findSessionByTokenHash.bind(authOrFull),
    deleteSessionByTokenHash: authOrFull.deleteSessionByTokenHash.bind(authOrFull),
    deleteSessionsForUser: authOrFull.deleteSessionsForUser?.bind(authOrFull),
    markJobExecuted: authOrFull.markJobExecuted.bind(authOrFull),
  };
}

export function createApp(deps: AppDependencies) {
  const app = new Hono();
  const statelessSessionCtx: StatelessSessionContext = {
    authSecret: deps.env.AUTH_SECRET,
    storeDriver: deps.env.STORE_DRIVER,
    revokedTokenHashes: new Set<string>(),
    revokedBeforeByUser: new Map<string, { cutoffMs: number; keepTokenHash?: string }>(),
  };

  const baseStore = withWorkspaceStore(deps.store);
  const origDeleteSession = baseStore.deleteSessionByTokenHash.bind(baseStore);
  const origDeleteSessionsForUser = baseStore.deleteSessionsForUser?.bind(baseStore);
  const store: WorkspaceStore = {
    ...baseStore,
    async deleteSessionByTokenHash(tokenHash: string) {
      statelessSessionCtx.revokedTokenHashes.add(tokenHash);
      await origDeleteSession(tokenHash);
    },
    ...(origDeleteSessionsForUser
      ? {
          async deleteSessionsForUser(userId: string, keepTokenHash?: string) {
            statelessSessionCtx.revokedBeforeByUser.set(userId, {
              cutoffMs: Date.now(),
              keepTokenHash,
            });
            await origDeleteSessionsForUser(userId, keepTokenHash);
          },
        }
      : {}),
  };

  app.use('*', async (c, next) => {
    (c as unknown as { set: (key: string, val: unknown) => void }).set('statelessSessionCtx', statelessSessionCtx);
    await next();
  });

  const embeddings = deps.adapters.embeddings ?? new LocalHashEmbeddingAdapter(deps.env.EMBEDDING_DIMS);
  const allowedOriginUrl = new URL(deps.env.APP_BASE_URL);
  const allowedOrigins = new Set<string>([allowedOriginUrl.origin]);
  if (deps.env.NODE_ENV === 'development') {
    if (allowedOriginUrl.hostname === 'localhost') {
      allowedOrigins.add(`${allowedOriginUrl.protocol}//127.0.0.1${allowedOriginUrl.port ? `:${allowedOriginUrl.port}` : ''}`);
    } else if (allowedOriginUrl.hostname === '127.0.0.1') {
      allowedOrigins.add(`${allowedOriginUrl.protocol}//localhost${allowedOriginUrl.port ? `:${allowedOriginUrl.port}` : ''}`);
    }
  }

  // Global security headers (ADR-001, ADR-003, TM-07)
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('X-Robots-Tag', 'noindex, nofollow');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    const path = c.req.path;
    if (path.startsWith('/api/v1/') && !path.startsWith('/api/v1/public/')) {
      c.header('Cache-Control', 'no-store');
    }
  });

  // CSRF Origin enforcement on mutating API routes (TM-04)
  app.use('/api/*', async (c, next) => {
    const method = c.req.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const origin = c.req.header('origin');
      if (origin && !allowedOrigins.has(origin)) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'CSRF_ORIGIN_MISMATCH',
            title: 'Permintaan Lintas Origin Ditolak',
            detail: `Origin ${origin} tidak diizinkan mengakses endpoint mutasi.`,
          })
        );
      }
    }
    await next();
  });

  // Lightweight health check with zero DB queries so Neon stays asleep (ADR-001)
  app.get('/healthz', (c) => {
    return c.json({
      status: 'ok',
      service: 'uussrir-api-worker',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/v1/auth/login', async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = LoginSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Input Login Tidak Valid',
          detail: 'Periksa format username/NIS dan sandi Anda.',
        })
      );
    }

    const { identifier, password, totpCode } = parsed.data;
    const rl = await deps.adapters.cache.rateLimit(`rl:login:${identifier.toLowerCase()}`, 5, 60);
    if (!rl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_LOGIN_ATTEMPTS',
          title: 'Terlalu Banyak Percobaan Masuk',
          detail: 'Akun dikunci sementara selama 60 detik demi keamanan.',
        })
      );
    }

    const user = await store.findUserByIdentifier(identifier);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return problemJson(
        c,
        createProblem({
          status: 401,
          code: 'INVALID_CREDENTIALS',
          title: 'Identitas atau Sandi Salah',
          detail: 'Pastikan username/NIS dan sandi sudah benar.',
        })
      );
    }

    if (user.mfaEnabled) {
      if (!totpCode || !user.mfaSecretEnc || !user.mfaSecretIv) {
        return problemJson(
          c,
          createProblem({
            status: 401,
            code: 'MFA_REQUIRED',
            title: 'Kode Autentikator Diperlukan',
            detail: 'Masukkan 6 digit kode TOTP dari aplikasi autentikator Anda.',
          })
        );
      }
      const secret = decryptSecret(
        { ciphertext: user.mfaSecretEnc, iv: user.mfaSecretIv },
        deps.env.ENCRYPTION_MASTER_KEY
      );
      if (!verifyTotpToken(secret, totpCode)) {
        const cleanRecovery = totpCode.trim().toUpperCase();
        const usedRecovery = (await store.consumeRecoveryCode?.(user.id, hashToken(cleanRecovery))) ?? false;
        if (!usedRecovery) {
          return problemJson(
            c,
            createProblem({
              status: 401,
              code: 'INVALID_MFA_CODE',
              title: 'Kode Keamanan Tidak Valid',
              detail: 'Periksa waktu perangkat atau kode pemulihan darurat Anda.',
            })
          );
        }
        await store.appendAuditLog({
          workspaceId: user.workspaceId,
          actorType: user.role,
          actorId: user.id,
          action: 'MFA_RECOVERY_CODE_USED',
          resourceType: 'user',
          resourceId: user.id,
          metadata: null,
        });
      }
    }

    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000);
    const rawToken =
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
    await store.createSession({
      userId: user.id,
      workspaceId: user.workspaceId,
      tokenHash: hashToken(rawToken),
      mfaVerified: user.mfaEnabled,
      expiresAt,
    });

    setCookie(c, SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      secure: deps.env.NODE_ENV === 'production',
      sameSite: 'Lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return c.json({
      user: {
        id: user.id,
        workspaceId: user.workspaceId,
        role: user.role,
        username: user.username,
        displayName: user.displayName,
        mfaEnabled: user.mfaEnabled,
      },
    });
  });

  app.get('/api/v1/auth/me', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;
    return c.json({
      user: {
        id: auth.user.id,
        workspaceId: auth.user.workspaceId,
        role: auth.user.role,
        username: auth.user.username,
        displayName: auth.user.displayName,
        mfaEnabled: auth.user.mfaEnabled,
      },
    });
  });

  app.post('/api/v1/auth/logout', async (c) => {
    const rawToken = extractSessionToken(c);
    if (rawToken) {
      await store.deleteSessionByTokenHash(hashToken(rawToken));
    }
    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    return c.json({ ok: true });
  });

  app.post('/api/v1/auth/logout-other-sessions', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;

    const currentRaw = extractSessionToken(c);
    await store.deleteSessionsForUser?.(auth.user.id, currentRaw ? hashToken(currentRaw) : undefined);

    await store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: auth.user.role,
      actorId: auth.user.id,
      action: 'OTHER_SESSIONS_REVOKED',
      resourceType: 'user',
      resourceId: auth.user.id,
      metadata: { revokedOtherSessions: true },
    });

    return c.json({ ok: true, revokedOtherSessions: true });
  });

  app.post('/api/v1/auth/change-password', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;

    const rl = await deps.adapters.cache.rateLimit(`rl:change-pwd:${auth.user.id}`, 5, 60);
    if (!rl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_PASSWORD_ATTEMPTS',
          title: 'Terlalu Banyak Percobaan Ubah Sandi',
          detail: 'Coba lagi dalam 60 detik demi keamanan akun.',
        })
      );
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = ChangePasswordSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'VALIDATION_FAILED',
          title: 'Permintaan Ubah Kata Sandi Tidak Valid',
          detail: parsed.error.issues[0]?.message ?? 'Periksa kata sandi lama dan kata sandi baru Anda.',
        })
      );
    }

    const okCurrent = await verifyPassword(parsed.data.currentPassword, auth.user.passwordHash);
    if (!okCurrent) {
      return problemJson(
        c,
        createProblem({
          status: 401,
          code: 'INVALID_CURRENT_PASSWORD',
          title: 'Kata Sandi Saat Ini Salah',
          detail: 'Kata sandi saat ini tidak cocok.',
        })
      );
    }

    const nextHash = await hashPassword(parsed.data.newPassword);
    await store.updateUserPassword?.(auth.user.id, nextHash);

    const currentRaw = extractSessionToken(c);
    await store.deleteSessionsForUser?.(auth.user.id, currentRaw ? hashToken(currentRaw) : undefined);

    await store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: auth.user.role,
      actorId: auth.user.id,
      action: 'PASSWORD_CHANGED',
      resourceType: 'user',
      resourceId: auth.user.id,
      metadata: { revokedOtherSessions: true },
    });

    return c.json({ ok: true, revokedOtherSessions: true });
  });

  app.post('/api/v1/auth/mfa/setup', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret, deps.env.ENCRYPTION_MASTER_KEY);
    await store.updateUserMfa(auth.user.id, {
      secretEnc: encrypted.ciphertext,
      secretIv: encrypted.iv,
      enabled: false,
    });

    const codes = generateRecoveryCodes(10);
    await store.saveRecoveryCodes(
      auth.user.id,
      codes.map((x) => x.hash)
    );

    return c.json({
      otpauthUri: buildOtpAuthUri({ secret, accountName: auth.user.username }),
      recoveryCodes: codes.map((x) => x.code),
    });
  });

  app.post('/api/v1/auth/mfa/verify', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;
    const denied = requireOwnerRole(c, auth.user);
    if (denied) return denied;

    const rl = await deps.adapters.cache.rateLimit(`rl:mfa-verify:${auth.user.id}`, 5, 60);
    if (!rl.allowed) {
      return problemJson(
        c,
        createProblem({
          status: 429,
          code: 'TOO_MANY_MFA_ATTEMPTS',
          title: 'Terlalu Banyak Percobaan Verifikasi',
          detail: 'Coba lagi dalam 60 detik demi keamanan akun.',
        })
      );
    }

    const body = (await c.req.json().catch(() => null)) as { code?: string } | null;
    if (!body?.code || !auth.user.mfaSecretEnc || !auth.user.mfaSecretIv) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'MFA_NOT_INITIALIZED',
          title: 'MFA Belum Diinisialisasi',
          detail: 'Jalankan setup MFA dan sertakan 6 digit kode TOTP.',
        })
      );
    }
    const secret = decryptSecret(
      { ciphertext: auth.user.mfaSecretEnc, iv: auth.user.mfaSecretIv },
      deps.env.ENCRYPTION_MASTER_KEY
    );
    if (!verifyTotpToken(secret, body.code)) {
      return problemJson(
        c,
        createProblem({
          status: 400,
          code: 'INVALID_MFA_CODE',
          title: 'Kode TOTP Salah',
          detail: 'Kode verifikasi MFA tidak cocok.',
        })
      );
    }
    await store.updateUserMfa(auth.user.id, {
      secretEnc: auth.user.mfaSecretEnc,
      secretIv: auth.user.mfaSecretIv,
      enabled: true,
    });
    await store.appendAuditLog({
      workspaceId: auth.user.workspaceId,
      actorType: auth.user.role,
      actorId: auth.user.id,
      action: 'MFA_ENABLED',
      resourceType: 'user',
      resourceId: auth.user.id,
      metadata: { enabled: true },
    });
    return c.json({ mfaEnabled: true });
  });

  app.post('/api/v1/uploads/init', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;

    const raw = await c.req.json().catch(() => null);
    const parsed = UploadInitSchema.safeParse(raw);
    if (!parsed.success) {
      return problemJson(
        c,
        createProblem({
          status: 422,
          code: 'INVALID_UPLOAD_REQUEST',
          title: 'Permintaan Unggah Ditolak',
          detail: parsed.error.issues[0]?.message ?? 'Format atau ukuran file tidak diizinkan.',
        })
      );
    }

    const { filename, mimeType, sizeBytes } = parsed.data;
    const objectKey = `${auth.user.workspaceId}/uploads/${generateOpaqueToken(12)}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const pendingFile = await store.createPendingFile({
      workspaceId: auth.user.workspaceId,
      storageKey: objectKey,
      bucket: deps.env.S3_BUCKET,
      originalName: filename,
      mimeType,
      sizeBytes,
    });

    const putUrl = await deps.adapters.storage.createPresignedPutUrl({
      key: objectKey,
      contentType: mimeType,
      maxBytes: sizeBytes,
      expiresInSec: 300,
    });

    return c.json({
      fileId: pendingFile.id,
      objectKey,
      putUrl,
      expiresInSec: 300,
    });
  });

  // Same-origin fallback streaming upload proxy when direct cross-origin PUT to cloud storage is blocked by browser/CORS/network
  app.put('/api/v1/uploads/:fileId/content', async (c) => {
    const auth = await requireSession(c, store);
    if (auth instanceof Response) return auth;

    const fileId = c.req.param('fileId');
    const file = await store.findFileById(auth.user.workspaceId, fileId);
    if (!file || file.workspaceId !== auth.user.workspaceId) {
      return problemJson(
        c,
        createProblem({
          status: 404,
          code: 'FILE_RECORD_NOT_FOUND',
          title: 'Metadata File Tidak Ditemukan',
          detail: 'Pastikan permintaan unggah sudah dimulai sebelum mengirim isi berkas.',
        })
      );
    }

    const rawBuf = new Uint8Array(await c.req.arrayBuffer());
    if (rawBuf.byteLength > 25 * 1024 * 1024) {
      return problemJson(
        c,
        createProblem({
          status: 413,
          code: 'FILE_TOO_LARGE',
          title: 'Ukuran File Melebihi Batas',
          detail: 'Maksimal 25 MB per file.',
        })
      );
    }

    if (!deps.adapters.storage.putObject) {
      return problemJson(
        c,
        createProblem({
          status: 501,
          code: 'STORAGE_PROXY_UNSUPPORTED',
          title: 'Pengunggahan Proksi Tidak Tersedia',
          detail: 'Adaptor penyimpanan aktif belum mendukung pengiriman langsung melalui server.',
        })
      );
    }

    const contentType = c.req.header('content-type') || file.mimeType || 'application/octet-stream';
    const result = await deps.adapters.storage.putObject({
      key: file.storageKey,
      bytes: rawBuf,
      contentType,
    });
    if (!result.ok) {
      return problemJson(
        c,
        createProblem({
          status: 502,
          code: result.errorCode ?? 'STORAGE_UPLOAD_FAILED',
          title: 'Penyimpanan Awan Menolak Berkas',
          detail: result.detail ?? `Layanan penyimpanan awan menolak berkas (kode ${result.statusCode}).`,
        })
      );
    }

    return c.json({ ok: true, sizeBytes: rawBuf.byteLength, via: 'same_origin_proxy' });
  });

  // Local demo storage endpoint (proxied via same-origin /api/v1/local-storage when MemoryS3StorageAdapter is active)
  if (deps.adapters.storage instanceof MemoryS3StorageAdapter) {
    const memoryStorage = deps.adapters.storage;

    app.put('/api/v1/local-storage/:encodedKey', async (c) => {
      const auth = await requireSession(c, store);
      if (auth instanceof Response) return auth;
      const key = decodeStorageKey(c.req.param('encodedKey'));
      if (!key) {
        return problemJson(
          c,
          createProblem({
            status: 400,
            code: 'INVALID_OBJECT_KEY',
            title: 'Kunci Berkas Tidak Valid',
            detail: 'Format alamat berkas tidak dikenali.',
          })
        );
      }
      if (!key.startsWith(`${auth.user.workspaceId}/`)) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: 'FORBIDDEN',
            title: 'Akses Penyimpanan Ditolak',
            detail: 'Kunci objek penyimpanan tidak sesuai ruang kerja.',
          })
        );
      }
      const rawBuf = new Uint8Array(await c.req.arrayBuffer());
      if (rawBuf.byteLength > 25 * 1024 * 1024) {
        return problemJson(
          c,
          createProblem({
            status: 413,
            code: 'FILE_TOO_LARGE',
            title: 'Ukuran File Melebihi Batas',
            detail: 'Maksimal 25 MB per file.',
          })
        );
      }
      const contentType = c.req.header('content-type') || 'application/octet-stream';
      memoryStorage.putObjectBytes(key, rawBuf, contentType);
      return c.json({ ok: true, sizeBytes: rawBuf.byteLength });
    });

    app.get('/api/v1/local-storage/:encodedKey', async (c) => {
      const key = decodeStorageKey(c.req.param('encodedKey'));
      if (!key) {
        return problemJson(
          c,
          createProblem({
            status: 400,
            code: 'INVALID_OBJECT_KEY',
            title: 'Kunci Berkas Tidak Valid',
            detail: 'Format alamat berkas tidak dikenali.',
          })
        );
      }
      const disposition = c.req.query('disposition') === 'attachment' ? 'attachment' : 'inline';
      const filename = (c.req.query('filename') ?? 'file.bin').replace(/["\\\r\n]/g, '_');
      const exp = c.req.query('exp');
      const sig = c.req.query('sig');
      const check = memoryStorage.verifySignedGetParams({ key, disposition, exp, filename, sig });
      if (!check.valid) {
        return problemJson(
          c,
          createProblem({
            status: 403,
            code: check.reason === 'expired' ? 'PRESIGNED_URL_EXPIRED' : 'INVALID_PRESIGNED_SIGNATURE',
            title: 'Tautan Unduhan Tidak Berlaku',
            detail:
              check.reason === 'expired'
                ? 'Tautan berkas sudah kedaluwarsa. Muat ulang tautan dari aplikasi.'
                : 'Tanda tangan tautan berkas tidak valid.',
          })
        );
      }

      const entry = memoryStorage.getObjectBytes(key);
      if (!entry) {
        return problemJson(
          c,
          createProblem({
            status: 404,
            code: 'OBJECT_NOT_FOUND',
            title: 'Berkas Tidak Ditemukan',
            detail: 'Berkas tidak tersedia di penyimpanan lokal.',
          })
        );
      }
      const copyBuf = new Uint8Array(entry.bytes);
      return new Response(copyBuf, {
        status: 200,
        headers: {
          'Content-Type': entry.contentType,
          'Content-Disposition': `${disposition}; filename="${filename}"`,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cache-Control': 'private, no-store',
        },
      });
    });
  }

  // Register Phase 1, Phase 2, Phase 3 & Phase 4 domain routes
  registerMaterialsRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerTrashRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerStudentsRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerFormsRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerRpmRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerAssessmentRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerGradingRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerAiRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerMultimodalRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerSyncRoutes(app, { env: deps.env, adapters: deps.adapters, store });
  registerDashboardRoutes(app, { env: deps.env, adapters: deps.adapters, store });

  // Event-driven Outbox push receiver (ADR-002 & ADR-013)
  app.post('/internal/jobs/execute', async (c) => {
    const rawBody = await c.req.text();
    const valid = await deps.adapters.queue.verifyIncomingWebhook(c.req.raw.headers, rawBody);
    if (!valid) {
      return problemJson(
        c,
        createProblem({
          status: 401,
          code: 'INVALID_WEBHOOK_SIGNATURE',
          title: 'Tanda Tangan Job Tidak Sah',
          detail: 'Permintaan eksekusi job ditolak.',
        })
      );
    }
    let payload: {
      jobId?: string;
      type?: string;
      payload?: Record<string, unknown>;
    } | null = null;
    try {
      const parsed = JSON.parse(rawBody) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as { jobId?: string; type?: string; payload?: Record<string, unknown> };
      }
    } catch {
      payload = null;
    }
    if (!payload) {
      return problemJson(
        c,
        createProblem({
          status: 400,
          code: 'INVALID_JOB_PAYLOAD',
          title: 'Payload Job Tidak Valid',
          detail: 'Format JSON pekerjaan tidak dapat dibaca.',
        })
      );
    }
    if (!payload.jobId) {
      return problemJson(
        c,
        createProblem({
          status: 400,
          code: 'MISSING_JOB_ID',
          title: 'Job ID Hilang',
          detail: 'Payload job wajib menyertakan jobId.',
        })
      );
    }

    const claimed = await store.markJobExecuted(payload.jobId);
    if (!claimed) {
      return c.json({ accepted: true, deduplicated: true, jobId: payload.jobId }, 202);
    }

    const result = await executeJob(
      {
        jobId: payload.jobId,
        type: payload.type ?? '',
        payload: payload.payload,
      },
      { store, adapters: deps.adapters, embeddings }
    );

    return c.json({ accepted: true, deduplicated: false, jobId: payload.jobId, result }, 202);
  });

  app.notFound((c) => {
    return problemJson(
      c,
      createProblem({
        status: 404,
        code: 'ROUTE_NOT_FOUND',
        title: 'Alamat Tidak Ditemukan',
        detail: 'Halaman atau layanan yang diminta tidak tersedia.',
      })
    );
  });

  app.onError((err, c) => {
    console.error(JSON.stringify({ level: 'error', message: err.message }));
    return problemJson(
      c,
      createProblem({
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        title: 'Terjadi Kesalahan Sistem',
        detail: 'Permintaan tidak dapat diproses saat ini.',
      })
    );
  });

  return app;
}
