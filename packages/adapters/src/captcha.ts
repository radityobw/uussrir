import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { CaptchaAdapter } from './interfaces.js';

export interface AltchaChallengePayload {
  algorithm: 'SHA-256';
  challenge: string;
  maxnumber: number;
  salt: string;
  signature: string;
}

export function createAltchaChallenge(hmacSecret: string, maxNumber = 25000): AltchaChallengePayload {
  const safeMax = Math.max(1, Math.floor(maxNumber));
  const salt = `ts=${Math.floor(Date.now() / 1000)}&nonce=${randomBytes(8).toString('hex')}`;
  const secretNumber = randomInt(0, safeMax + 1);
  const challenge = createHash('sha256').update(`${salt}${String(secretNumber)}`).digest('hex');
  const signature = createHmac('sha256', hmacSecret).update(`${challenge}|${salt}`).digest('hex');
  return {
    algorithm: 'SHA-256',
    challenge,
    maxnumber: safeMax,
    salt,
    signature,
  };
}

export function solveAltchaChallengeForTests(challenge: AltchaChallengePayload): string {
  for (let n = 0; n <= challenge.maxnumber; n++) {
    const candidate = createHash('sha256').update(`${challenge.salt}${String(n)}`).digest('hex');
    if (candidate === challenge.challenge) {
      const payload = {
        algorithm: 'SHA-256' as const,
        challenge: challenge.challenge,
        number: n,
        salt: challenge.salt,
        signature: challenge.signature,
      };
      return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
    }
  }
  throw new Error('Altcha challenge tidak dapat diselesaikan dalam batas maxnumber.');
}

export class TurnstileCaptchaAdapter implements CaptchaAdapter {
  private readonly expectedHostnames: string[];

  constructor(
    private readonly secretKey: string,
    options?: { expectedHostnames?: string[] }
  ) {
    this.expectedHostnames = (options?.expectedHostnames ?? [])
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
  }

  async verifyToken(
    token: string,
    remoteIp?: string,
    expectedAction?: string
  ): Promise<{ valid: boolean; reason?: string }> {
    if (!token || token.trim().length === 0 || token.length > 2048) {
      return { valid: false, reason: 'Captcha token kosong atau tidak valid.' };
    }

    const body = new URLSearchParams({
      secret: this.secretKey,
      response: token,
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });

    let res: Response;
    try {
      res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(5000),
      });
    } catch (err) {
      void err;
      return { valid: false, reason: 'Layanan verifikasi anti-bot sedang tidak terjangkau.' };
    }

    if (!res.ok) {
      return { valid: false, reason: 'Respons verifikasi anti-bot tidak valid.' };
    }

    let json: {
      success?: boolean;
      hostname?: string;
      action?: string;
      'error-codes'?: string[];
    };
    try {
      json = (await res.json()) as {
        success?: boolean;
        hostname?: string;
        action?: string;
        'error-codes'?: string[];
      };
    } catch (err) {
      void err;
      return { valid: false, reason: 'Respons verifikasi anti-bot tidak valid.' };
    }

    if (!json.success) {
      return {
        valid: false,
        reason: json['error-codes']?.join(', ') || 'Verifikasi anti-bot gagal.',
      };
    }

    if (this.expectedHostnames.length > 0) {
      const actualHostname = typeof json.hostname === 'string' ? json.hostname.trim().toLowerCase() : '';
      if (!actualHostname || !this.expectedHostnames.includes(actualHostname)) {
        return { valid: false, reason: 'Hostname verifikasi anti-bot tidak sesuai.' };
      }
    }

    if (expectedAction && typeof json.action === 'string' && json.action !== expectedAction) {
      return { valid: false, reason: 'Aksi verifikasi anti-bot tidak sesuai.' };
    }

    return { valid: true };
  }
}

export class AltchaCaptchaAdapter implements CaptchaAdapter {
  constructor(private readonly hmacSecret?: string) {}

  async verifyToken(token: string): Promise<{ valid: boolean; reason?: string }> {
    if (!this.hmacSecret) {
      if (!token || token.length < 16) {
        return { valid: false, reason: 'Altcha payload tidak valid' };
      }
      return { valid: true };
    }

    if (!token || token.length < 16 || token.length > 8192) {
      return { valid: false, reason: 'Altcha payload tidak valid' };
    }

    let parsed: unknown;
    try {
      const decoded = Buffer.from(token, 'base64').toString('utf8');
      parsed = JSON.parse(decoded);
    } catch (err) {
      void err;
      return { valid: false, reason: 'Format Altcha payload tidak valid' };
    }

    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, reason: 'Altcha payload tidak valid' };
    }

    const record = parsed as Record<string, unknown>;
    const algorithm = record.algorithm;
    const challenge = typeof record.challenge === 'string' ? record.challenge : '';
    const salt = typeof record.salt === 'string' ? record.salt : '';
    const signature = typeof record.signature === 'string' ? record.signature : '';
    const num = record.number;

    if (
      algorithm !== 'SHA-256' ||
      !challenge ||
      !salt ||
      !signature ||
      typeof num !== 'number' ||
      !Number.isInteger(num) ||
      num < 0
    ) {
      return { valid: false, reason: 'Komponen Altcha tidak lengkap atau tidak valid' };
    }

    const tsMatch = salt.match(/(?:^|&)ts=(\d+)(?:&|$)/);
    if (!tsMatch) {
      return { valid: false, reason: 'Timestamp Altcha tidak ditemukan' };
    }
    const tsSec = Number(tsMatch[1]);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 600) {
      return { valid: false, reason: 'Tantangan Altcha sudah kedaluwarsa' };
    }

    const expectedSignature = createHmac('sha256', this.hmacSecret)
      .update(`${challenge}|${salt}`)
      .digest('hex');
    const sigBuf = Buffer.from(signature.toLowerCase(), 'utf8');
    const expectedSigBuf = Buffer.from(expectedSignature.toLowerCase(), 'utf8');
    if (sigBuf.length !== expectedSigBuf.length || !timingSafeEqual(sigBuf, expectedSigBuf)) {
      return { valid: false, reason: 'Tanda tangan Altcha tidak cocok' };
    }

    const computedChallenge = createHash('sha256')
      .update(`${salt}${String(num)}`)
      .digest('hex');
    const challengeBuf = Buffer.from(challenge.toLowerCase(), 'utf8');
    const computedBuf = Buffer.from(computedChallenge.toLowerCase(), 'utf8');
    if (challengeBuf.length !== computedBuf.length || !timingSafeEqual(challengeBuf, computedBuf)) {
      return { valid: false, reason: 'Bukti komputasi Altcha tidak valid' };
    }

    return { valid: true };
  }
}

export class DisabledCaptchaAdapter implements CaptchaAdapter {
  async verifyToken(): Promise<{ valid: boolean; reason?: string }> {
    return { valid: true };
  }
}
