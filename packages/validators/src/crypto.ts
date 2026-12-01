import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from 'node:crypto';

const DEFAULT_SCRYPT_COST =
  typeof process !== 'undefined' && process.env ? (process.env.VITEST === 'true' ? 1024 : 16384) : 16384;

function isValidScryptCost(n: number): boolean {
  return Number.isInteger(n) && n >= 1024 && n <= 65536 && (n & (n - 1)) === 0;
}

function resolveScryptCost(explicitCost?: number): number {
  if (explicitCost !== undefined && isValidScryptCost(explicitCost)) {
    return explicitCost;
  }
  const envCost =
    typeof process !== 'undefined' && process.env?.PASSWORD_SCRYPT_N
      ? Number(process.env.PASSWORD_SCRYPT_N)
      : NaN;
  if (isValidScryptCost(envCost)) {
    return envCost;
  }
  return DEFAULT_SCRYPT_COST;
}

function scryptAsync(password: string, salt: Buffer, keyLen: number, cost: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, keyLen, { N: cost, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string, options?: { cost?: number }): Promise<string> {
  const cost = resolveScryptCost(options?.cost);
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, 64, cost);
  return `scrypt$${cost}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  let cost: number;
  let saltHex: string;
  let derivedHex: string;
  if (parts.length === 4 && parts[0] === 'scrypt') {
    cost = Number(parts[1]);
    if (!isValidScryptCost(cost)) return false;
    saltHex = parts[2];
    derivedHex = parts[3];
  } else if (parts.length === 3 && parts[0] === 'scrypt') {
    cost = resolveScryptCost();
    saltHex = parts[1];
    derivedHex = parts[2];
  } else {
    return false;
  }
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(derivedHex, 'hex');
  if (salt.length === 0 || expected.length !== 64) return false;
  const derived = await scryptAsync(password, salt, 64, cost);
  return timingSafeEqual(derived, expected);
}

function deriveAesKey(masterSecret: string): Buffer {
  return createHash('sha256').update(masterSecret, 'utf8').digest();
}

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
}

export function encryptSecret(plaintext: string, masterKey: string): EncryptedSecret {
  const key = deriveAesKey(masterKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: Buffer.concat([encrypted, authTag]).toString('base64'),
    iv: iv.toString('base64'),
  };
}

export function decryptSecret(payload: EncryptedSecret, masterKey: string): string {
  const key = deriveAesKey(masterKey);
  const iv = Buffer.from(payload.iv, 'base64');
  const data = Buffer.from(payload.ciphertext, 'base64');
  if (data.length < 16) throw new Error('Invalid ciphertext');
  const encrypted = data.subarray(0, data.length - 16);
  const authTag = data.subarray(data.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 4) return '****';
  return `****${apiKey.slice(-4)}`;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) throw new Error('Invalid Base32 TOTP secret');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function buildOtpAuthUri(params: { secret: string; accountName: string; issuer?: string }): string {
  const issuer = params.issuer ?? 'Uus Teaching Workspace';
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(params.accountName)}?secret=${params.secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpAt(secret: string, timestampMs: number): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timestampMs / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpToken(secret: string, token: string, nowMs = Date.now()): boolean {
  const clean = token.trim();
  if (!/^\d{6}$/.test(clean)) return false;
  for (const stepOffset of [-1, 0, 1]) {
    const candidate = generateTotpAt(secret, nowMs + stepOffset * 30_000);
    if (timingSafeEqual(Buffer.from(candidate), Buffer.from(clean))) {
      return true;
    }
  }
  return false;
}

export function generateOpaqueToken(bytes = 16): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export interface SignedSessionClaims {
  uid: string;
  wid: string;
  uname: string;
  role: string;
  mfa: boolean;
  iat: number;
  exp: number;
  jti: string;
}

/**
 * Signs an HMAC-SHA256 stateless session token (`uss1.<payload>.<sig>`)
 * so ephemeral memory-mode serverless isolates can verify and rehydrate active sessions.
 */
export function signSessionToken(claims: Omit<SignedSessionClaims, 'jti'>, authSecret: string): string {
  const fullClaims: SignedSessionClaims = {
    ...claims,
    jti: generateOpaqueToken(12),
  };
  const payloadB64 = Buffer.from(JSON.stringify(fullClaims), 'utf8').toString('base64url');
  const sigB64 = createHmac('sha256', authSecret).update(`uss1.${payloadB64}`).digest('base64url');
  return `uss1.${payloadB64}.${sigB64}`;
}

export function verifySessionToken(
  token: string,
  authSecret: string,
  nowMs = Date.now()
): SignedSessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'uss1') return null;
  const payloadB64 = parts[1];
  const sigB64 = parts[2];
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = createHmac('sha256', authSecret).update(`uss1.${payloadB64}`).digest('base64url');
  const providedBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const c = parsed as Record<string, unknown>;
  if (
    typeof c.uid !== 'string' ||
    !c.uid ||
    typeof c.wid !== 'string' ||
    !c.wid ||
    typeof c.uname !== 'string' ||
    !c.uname ||
    typeof c.role !== 'string' ||
    !c.role ||
    typeof c.jti !== 'string' ||
    !c.jti ||
    typeof c.mfa !== 'boolean' ||
    typeof c.iat !== 'number' ||
    !Number.isFinite(c.iat) ||
    typeof c.exp !== 'number' ||
    !Number.isFinite(c.exp)
  ) {
    return null;
  }

  if (c.exp <= nowMs) {
    return null;
  }

  return {
    uid: c.uid,
    wid: c.wid,
    uname: c.uname,
    role: c.role,
    mfa: c.mfa,
    iat: c.iat,
    exp: c.exp,
    jti: c.jti,
  };
}

export function generateRecoveryCodes(count = 10): Array<{ code: string; hash: string }> {
  const list: Array<{ code: string; hash: string }> = [];
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5)}`;
    list.push({ code: formatted, hash: hashToken(formatted) });
  }
  return list;
}

export function verifyRecoveryCode(input: string, storedHash: string): boolean {
  const clean = input.trim().toUpperCase();
  const computed = Buffer.from(hashToken(clean), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return timingSafeEqual(computed, expected);
}

export function generateRoomPin(): string {
  const buf = randomBytes(4);
  const num = buf.readUInt32BE(0) % 900_000;
  return String(100_000 + num);
}
