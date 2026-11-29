import { describe, expect, it } from 'vitest';
import {
  DisabledCaptchaAdapter,
  MemoryCacheAdapter,
  MemoryEmailAdapter,
  MemoryJobQueueAdapter,
  MemoryS3StorageAdapter,
  NoopEdgeCacheAdapter,
  type AdapterRegistry,
} from '@uussrir/adapters';
import {
  computeEffectiveDeadline,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpAt,
  generateTotpSecret,
  hashPassword,
  maskApiKey,
  parseEnv,
  sanitizeSpreadsheetCell,
  StudentAttemptDtoSchema,
  validateSafeFormula,
  verifyPassword,
  verifyRecoveryCode,
  verifyTotpToken,
} from '@uussrir/validators';
import { createApp, type AuthStore, type StoredSession, type StoredUser } from '../src/app.js';

function createInMemoryAuthStore(initialUsers: StoredUser[]): AuthStore {
  const usersMap = new Map(initialUsers.map((u) => [u.id, u]));
  const sessionsMap = new Map<string, StoredSession>();
  const executedJobs = new Set<string>();

  return {
    async findUserByIdentifier(identifier) {
      const lower = identifier.trim().toLowerCase();
      for (const u of usersMap.values()) {
        if (u.username.toLowerCase() === lower || u.email?.toLowerCase() === lower) return u;
      }
      return null;
    },
    async findUserById(id) {
      return usersMap.get(id) ?? null;
    },
    async updateUserMfa(userId, params) {
      const u = usersMap.get(userId);
      if (u) {
        u.mfaSecretEnc = params.secretEnc;
        u.mfaSecretIv = params.secretIv;
        u.mfaEnabled = params.enabled;
      }
    },
    async saveRecoveryCodes() {},
    async createSession(session) {
      const created: StoredSession = { ...session, id: `sess_${sessionsMap.size + 1}` };
      sessionsMap.set(created.tokenHash, created);
      return created;
    },
    async findSessionByTokenHash(tokenHash) {
      return sessionsMap.get(tokenHash) ?? null;
    },
    async deleteSessionByTokenHash(tokenHash) {
      sessionsMap.delete(tokenHash);
    },
    async markJobExecuted(jobId) {
      if (executedJobs.has(jobId)) return false;
      executedJobs.add(jobId);
      return true;
    },
  };
}

describe('Phase 0 Gate: Crypto, Safety, & Adapters', () => {
  it('hashes and verifies passwords with scrypt and timingSafeEqual', async () => {
    const hash = await hashPassword('Teaching@2026!');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('Teaching@2026!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('encrypts BYOK keys with AES-256-GCM and detects tampering', () => {
    const master = 'test-master-secret-key-at-least-32-chars';
    const apiKey = 'sk-live-secret-9876543210abcd';
    const enc = encryptSecret(apiKey, master);
    expect(enc.ciphertext).not.toContain(apiKey);
    expect(decryptSecret(enc, master)).toBe(apiKey);
    expect(maskApiKey(apiKey)).toBe('****abcd');
    expect(() => decryptSecret(enc, 'wrong-master-key-wrong-master-key-12')).toThrow();
  });

  it('generates and validates TOTP MFA tokens and single-use recovery codes', () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const validCode = generateTotpAt(secret, now);
    expect(verifyTotpToken(secret, validCode, now)).toBe(true);
    expect(verifyTotpToken(secret, '000000', now)).toBe(false);

    const codes = generateRecoveryCodes(10);
    expect(codes).toHaveLength(10);
    expect(verifyRecoveryCode(codes[0].code, codes[0].hash)).toBe(true);
    expect(verifyRecoveryCode('WRONG-CODE1', codes[0].hash)).toBe(false);
  });

  it('neutralizes CSV/XLSX formula injection and enforces custom formula allowlist', () => {
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe("'=CMD|\"/C calc\"!A0");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(1,1)')).toBe("'@SUM(1,1)");
    expect(sanitizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetCell('Siti Aminah')).toBe('Siti Aminah');

    expect(validateSafeFormula('=SUM(B2:B35)').valid).toBe(true);
    expect(validateSafeFormula('=HYPERLINK("https://evil.test","click")').valid).toBe(false);
  });

  it('caps assessment effective deadline against end_date and omits answer_key in DTO', () => {
    const startedAt = new Date('2026-11-28T09:45:00Z');
    const endAt = new Date('2026-11-28T10:00:00Z');
    const { effectiveDeadline, hardCutoffWithGrace } = computeEffectiveDeadline({
      startedAt,
      durationMinutes: 60,
      accommodationMinutes: 10,
      assessmentEndAt: endAt,
      graceSeconds: 30,
    });
    expect(effectiveDeadline.toISOString()).toBe('2026-11-28T10:00:00.000Z');
    expect(hardCutoffWithGrace.toISOString()).toBe('2026-11-28T10:00:30.000Z');

    const dto = StudentAttemptDtoSchema.parse({
      attemptId: '018f0000-0000-7000-8000-000000000001',
      status: 'in_progress',
      effectiveDeadline: effectiveDeadline.toISOString(),
      questions: [{ id: 'q1', prompt: 'Choose the right verb', type: 'mc', points: 5 }],
    });
    expect(JSON.stringify(dto)).not.toContain('answer_key');
  });
});

describe('Phase 0 Gate: Hono API Security, CSRF, Rate Limit, Uploads & Outbox', () => {
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_BASE_URL: 'https://app.uussrir.my.id',
    PUBLIC_PORTFOLIO_URL: 'https://uussrir.my.id',
    ASSET_PUBLIC_BASE_URL: 'https://files.uussrir.my.id',
    PORT: '8080',
    AUTH_SECRET: 'test-auth-secret-32-chars-minimum-len',
    ENCRYPTION_MASTER_KEY: 'test-master-key-32-chars-minimum-len',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/uussrir',
  });

  async function buildTestServer() {
    const ownerHash = await hashPassword('OwnerPass!2026');
    const studentHash = await hashPassword('StudentPass!2026');
    const queue = new MemoryJobQueueAdapter(env.AUTH_SECRET);
    const adapters: AdapterRegistry = {
      cache: new MemoryCacheAdapter(),
      queue,
      storage: new MemoryS3StorageAdapter(env.ASSET_PUBLIC_BASE_URL),
      captcha: new DisabledCaptchaAdapter(),
      edgeCache: new NoopEdgeCacheAdapter(),
      email: new MemoryEmailAdapter(),
    };

    const store = createInMemoryAuthStore([
      {
        id: '00000000-0000-4000-8000-000000000001',
        workspaceId: '00000000-0000-4000-8000-000000000010',
        role: 'owner',
        username: 'uussrir',
        email: 'uus@uussrir.my.id',
        displayName: 'Uus Sri Rahayuningsih, S.Pd.',
        passwordHash: ownerHash,
        mfaEnabled: false,
        mfaSecretEnc: null,
        mfaSecretIv: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        workspaceId: '00000000-0000-4000-8000-000000000010',
        role: 'student',
        username: '20260801',
        email: null,
        displayName: 'Budi Santoso',
        passwordHash: studentHash,
        mfaEnabled: false,
        mfaSecretEnc: null,
        mfaSecretIv: null,
      },
    ]);

    return { app: createApp({ env, adapters, store }), queue };
  }

  it('serves /healthz with security headers', async () => {
    const { app } = await buildTestServer();
    const res = await app.request('/healthz');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('blocks cross-origin POST requests via CSRF Origin check', async () => {
    const { app } = await buildTestServer();
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ identifier: 'uussrir', password: 'OwnerPass!2026' }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('supports student NIS login without email, MFA setup/verify, upload validation, and brute-force lockout', async () => {
    const { app } = await buildTestServer();

    // 1. Student NIS login without email
    const studentLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://app.uussrir.my.id', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '20260801', password: 'StudentPass!2026' }),
    });
    expect(studentLogin.status).toBe(200);
    const studentCookie = studentLogin.headers.get('set-cookie')?.split(';')[0] ?? '';

    // 2. Reject SVG upload (Stored XSS safeguard)
    const svgRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: {
        Origin: 'https://app.uussrir.my.id',
        Cookie: studentCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: 'xss.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 1024,
        category: 'image',
      }),
    });
    expect(svgRes.status).toBe(422);

    // 3. Reject oversized public form upload (> 5MB)
    const bigRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: {
        Origin: 'https://app.uussrir.my.id',
        Cookie: studentCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: 'doc.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 6 * 1024 * 1024,
        category: 'public_form',
      }),
    });
    expect(bigRes.status).toBe(422);

    // 4. Valid PDF upload issues presigned PUT URL
    const validRes = await app.request('/api/v1/uploads/init', {
      method: 'POST',
      headers: {
        Origin: 'https://app.uussrir.my.id',
        Cookie: studentCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: 'descriptive-text.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024 * 500,
        category: 'pdf',
      }),
    });
    expect(validRes.status).toBe(200);
    const validData = (await validRes.json()) as { putUrl: string };
    expect(validData.putUrl).toContain('files.uussrir.my.id');

    // 5. Brute-force lockout after 5 failed attempts on owner
    for (let i = 0; i < 5; i++) {
      const fail = await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { Origin: 'https://app.uussrir.my.id', 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'uussrir', password: 'WrongPassword!' }),
      });
      expect(fail.status).toBe(401);
    }
    const locked = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://app.uussrir.my.id', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'uussrir', password: 'OwnerPass!2026' }),
    });
    expect(locked.status).toBe(429);
  });

  it('verifies event-driven job webhook signature and idempotency', async () => {
    const { app, queue } = await buildTestServer();
    const payload = JSON.stringify({ jobId: 'job-001', type: 'rag_index' });

    const unsigned = await app.request('/internal/jobs/execute', {
      method: 'POST',
      body: payload,
    });
    expect(unsigned.status).toBe(401);

    const sig = queue.signForLocalTest(payload);
    const first = await app.request('/internal/jobs/execute', {
      method: 'POST',
      headers: { 'x-job-signature': sig },
      body: payload,
    });
    expect(first.status).toBe(202);
    expect((await first.json()).deduplicated).toBe(false);

    const second = await app.request('/internal/jobs/execute', {
      method: 'POST',
      headers: { 'x-job-signature': sig },
      body: payload,
    });
    expect(second.status).toBe(202);
    expect((await second.json()).deduplicated).toBe(true);
  });
});
