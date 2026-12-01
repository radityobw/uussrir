import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { createProblem, hashToken, verifySessionToken } from '@uussrir/validators';
import type { AuthStore, StoredSession, StoredUser } from '../store/types.js';

export const SESSION_COOKIE_NAME = 'uussrir_session';

export interface StatelessSessionContext {
  authSecret: string;
  storeDriver: 'memory' | 'postgres';
  revokedTokenHashes: Set<string>;
  revokedBeforeByUser: Map<string, { cutoffMs: number; keepTokenHash?: string }>;
}

function getStatelessSessionContext(c: Context): StatelessSessionContext | null {
  const getter = (c as unknown as { get?: (key: string) => unknown }).get;
  if (typeof getter !== 'function') return null;
  const val = getter.call(c, 'statelessSessionCtx');
  return val ? (val as StatelessSessionContext) : null;
}

async function resolveSessionFromStoreOrSignedToken(
  c: Context,
  store: AuthStore,
  token: string
): Promise<{ user: StoredUser; session: StoredSession } | null> {
  const tokenHash = hashToken(token);
  const existing = await store.findSessionByTokenHash(tokenHash);
  if (existing) {
    if (existing.expiresAt.getTime() < Date.now()) {
      return null;
    }
    const user = await store.findUserById(existing.userId);
    return user ? { user, session: existing } : null;
  }

  const ctx = getStatelessSessionContext(c);
  if (!ctx || ctx.storeDriver !== 'memory') {
    return null;
  }
  if (ctx.revokedTokenHashes.has(tokenHash)) {
    return null;
  }

  const claims = verifySessionToken(token, ctx.authSecret);
  if (!claims) {
    return null;
  }

  const userRev = ctx.revokedBeforeByUser.get(claims.uid);
  if (userRev && claims.iat <= userRev.cutoffMs && userRev.keepTokenHash !== tokenHash) {
    return null;
  }

  let user = await store.findUserById(claims.uid);
  if (!user) {
    user = await store.findUserByIdentifier(claims.uname);
  }
  if (!user || user.workspaceId !== claims.wid || user.role !== claims.role) {
    return null;
  }

  // Rehydrate verified session locally so logout, device revocation, and audit attribution work cleanly in this isolate.
  const session = await store.createSession({
    userId: user.id,
    workspaceId: user.workspaceId,
    tokenHash,
    mfaVerified: claims.mfa,
    expiresAt: new Date(claims.exp),
  });
  return { user, session };
}

export function extractClientIp(c: Context): string {
  return (
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    c.req.header('x-real-ip')?.trim() ||
    '127.0.0.1'
  );
}

/**
 * Extracts raw session token from HttpOnly session cookie (Web/PWA)
 * or Authorization Bearer header (Native PKCE/Mobile clients).
 */
export function extractSessionToken(c: Context): string | null {
  const cookie = getCookie(c, SESSION_COOKIE_NAME);
  if (cookie) return cookie;
  const authHeader = c.req.header('authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer.length >= 16) return bearer;
  }
  return null;
}

export function problemJson(c: Context, problem: ReturnType<typeof createProblem>) {
  return c.json(problem, problem.status as 400, {
    'Content-Type': 'application/problem+json',
  });
}

export async function getOptionalSession(
  c: Context,
  store: AuthStore
): Promise<{ user: StoredUser; session: StoredSession } | null> {
  const token = extractSessionToken(c);
  if (!token) return null;
  return resolveSessionFromStoreOrSignedToken(c, store, token);
}

export async function requireSession(
  c: Context,
  store: AuthStore
): Promise<{ user: StoredUser; session: StoredSession } | Response> {
  const token = extractSessionToken(c);
  if (!token) {
    return problemJson(
      c,
      createProblem({
        status: 401,
        code: 'UNAUTHORIZED',
        title: 'Sesi Tidak Ditemukan',
        detail: 'Silakan masuk terlebih dahulu.',
      })
    );
  }
  const resolved = await resolveSessionFromStoreOrSignedToken(c, store, token);
  if (!resolved) {
    return problemJson(
      c,
      createProblem({
        status: 401,
        code: 'SESSION_EXPIRED',
        title: 'Sesi Berakhir',
        detail: 'Silakan masuk kembali.',
      })
    );
  }
  return resolved;
}

export function requireOwnerRole(c: Context, user: StoredUser): Response | null {
  if (user.role !== 'owner') {
    return problemJson(
      c,
      createProblem({
        status: 403,
        code: 'FORBIDDEN',
        title: 'Akses Ditolak',
        detail: 'Operasi ini hanya tersedia untuk akun guru pemilik.',
      })
    );
  }
  return null;
}
