import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const PkceChallengeRequestSchema = z.object({
  codeChallenge: z
    .string()
    .trim()
    .min(43, 'Code challenge PKCE minimal 43 karakter.')
    .max(128, 'Code challenge PKCE maksimal 128 karakter.'),
  deviceLabel: z.string().trim().min(2).max(120).optional().default('Perangkat Ibu Uus'),
});

export const PkceExchangeSchema = z.object({
  authCode: z.string().trim().min(16).max(200),
  codeVerifier: z
    .string()
    .trim()
    .min(43, 'Code verifier PKCE minimal 43 karakter.')
    .max(128, 'Code verifier PKCE maksimal 128 karakter.'),
});

/**
 * Computes RFC 7636 S256 PKCE code challenge (base64url(sha256(verifier))).
 */
export function computePkceS256Challenge(codeVerifier: string): string {
  return createHash('sha256')
    .update(codeVerifier.trim(), 'utf8')
    .digest('base64url');
}

/**
 * Verifies PKCE S256 verifier against stored challenge in constant time.
 */
export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  const actual = computePkceS256Challenge(codeVerifier);
  const aBuf = Buffer.from(actual, 'utf8');
  const bBuf = Buffer.from(expectedChallenge.trim(), 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

export const SyncEntityTypeSchema = z.enum(['rpm', 'material', 'grade_note']);
export const SyncConflictResolutionSchema = z.enum([
  'fail_on_conflict',
  'client_wins',
  'server_wins',
]);

export const SyncMutationItemSchema = z.object({
  entityType: SyncEntityTypeSchema,
  entityId: z.string().trim().min(1).max(120),
  baseVersion: z.number().int().min(0),
  resolution: SyncConflictResolutionSchema.optional().default('fail_on_conflict'),
  title: z.string().trim().min(1).max(200),
  contentSummary: z.string().trim().max(4000).optional().default(''),
  clientUpdatedAt: z.string().trim().max(64).optional(),
});

export const SyncPushSchema = z.object({
  mutations: z.array(SyncMutationItemSchema).min(1).max(50),
});

export type SyncMutationItem = z.infer<typeof SyncMutationItemSchema>;
export type SyncEntityType = z.infer<typeof SyncEntityTypeSchema>;
