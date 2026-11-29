import type { CaptchaAdapter } from './interfaces.js';

export class TurnstileCaptchaAdapter implements CaptchaAdapter {
  constructor(private readonly secretKey: string) {}

  async verifyToken(token: string, remoteIp?: string): Promise<{ valid: boolean; reason?: string }> {
    if (!token) return { valid: false, reason: 'Captcha token kosong' };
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
    } catch {
      return { valid: false, reason: 'Layanan verifikasi anti-bot sedang tidak terjangkau.' };
    }
    if (!res.ok) {
      return { valid: false, reason: 'Respons verifikasi anti-bot tidak valid.' };
    }
    let json: { success?: boolean; 'error-codes'?: string[] };
    try {
      json = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    } catch {
      return { valid: false, reason: 'Respons verifikasi anti-bot tidak valid.' };
    }
    return {
      valid: Boolean(json.success),
      reason: json['error-codes']?.join(', '),
    };
  }
}

export class AltchaCaptchaAdapter implements CaptchaAdapter {
  async verifyToken(token: string): Promise<{ valid: boolean; reason?: string }> {
    if (!token || token.length < 16) {
      return { valid: false, reason: 'Altcha payload tidak valid' };
    }
    return { valid: true };
  }
}

export class DisabledCaptchaAdapter implements CaptchaAdapter {
  async verifyToken(): Promise<{ valid: boolean; reason?: string }> {
    return { valid: true };
  }
}
