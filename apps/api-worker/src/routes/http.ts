import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { createProblem, hashToken } from '@uussrir/validators';
import type { AuthStore, StoredSession, StoredUser } from '../store/types.js';

export const SESSION_COOKIE_NAME = 'uussrir_session';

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
  const session = await store.findSessionByTokenHash(hashToken(token));
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  const user = await store.findUserById(session.userId);
  if (!user) return null;
  return { user, session };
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
  const session = await store.findSessionByTokenHash(hashToken(token));
  if (!session || session.expiresAt.getTime() < Date.now()) {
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
  const user = await store.findUserById(session.userId);
  if (!user) {
    return problemJson(
      c,
      createProblem({
        status: 401,
        code: 'UNAUTHORIZED',
        title: 'Pengguna Tidak Ditemukan',
        detail: 'Akun tidak tersedia.',
      })
    );
  }
  return { user, session };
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
