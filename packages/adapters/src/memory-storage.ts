import { createHmac, timingSafeEqual } from 'node:crypto';
import type { S3StorageAdapter } from './interfaces.js';

function sanitizeFilename(name: string): string {
  const clean = name.replace(/["\\\r\n]/g, '_').trim();
  return clean || 'download.bin';
}

export class MemoryS3StorageAdapter implements S3StorageAdapter {
  private readonly objects = new Map<string, { sizeBytes: number; contentType?: string; bytes?: Uint8Array }>();

  constructor(
    private readonly baseUrl = 'http://localhost:9000/uussrir-files',
    private readonly signingSecret = 'uussrir-local-memory-signing'
  ) {}

  private signGet(key: string, disposition: 'inline' | 'attachment', expUnix: number, filename: string): string {
    return createHmac('sha256', this.signingSecret)
      .update(`${key}|${disposition}|${expUnix}|${filename}`)
      .digest('hex');
  }

  verifySignedGetParams(params: {
    key: string;
    disposition: 'inline' | 'attachment';
    exp: string | undefined;
    filename: string;
    sig: string | undefined;
  }): { valid: boolean; reason?: 'expired' | 'invalid' } {
    const expUnix = Number(params.exp);
    if (!Number.isFinite(expUnix) || expUnix <= 0 || !params.sig) {
      return { valid: false, reason: 'invalid' };
    }
    if (Math.floor(Date.now() / 1000) > expUnix) {
      return { valid: false, reason: 'expired' };
    }
    const safeName = sanitizeFilename(params.filename);
    const expected = this.signGet(params.key, params.disposition, expUnix, safeName);
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(params.sig.trim(), 'utf8');
    if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
      return { valid: false, reason: 'invalid' };
    }
    return { valid: true };
  }

  putObjectBytes(key: string, bytes: Uint8Array, contentType?: string): void {
    this.objects.set(key, { sizeBytes: bytes.length, contentType, bytes });
  }

  getObjectBytes(key: string): { bytes: Uint8Array; contentType: string; sizeBytes: number } | null {
    const entry = this.objects.get(key);
    if (!entry?.bytes) return null;
    return {
      bytes: entry.bytes,
      contentType: entry.contentType || 'application/octet-stream',
      sizeBytes: entry.sizeBytes,
    };
  }

  async createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSec: number;
  }): Promise<string> {
    this.objects.set(params.key, { sizeBytes: params.maxBytes, contentType: params.contentType });
    return `${this.baseUrl}/${encodeURIComponent(params.key)}?put=1&maxBytes=${params.maxBytes}&exp=${params.expiresInSec}`;
  }

  async createPresignedGetUrl(params: {
    key: string;
    filename: string;
    disposition: 'inline' | 'attachment';
    expiresInSec: number;
  }): Promise<string> {
    const expUnix = Math.floor(Date.now() / 1000) + Math.max(1, params.expiresInSec);
    const safeName = sanitizeFilename(params.filename);
    const sig = this.signGet(params.key, params.disposition, expUnix, safeName);
    return `${this.baseUrl}/${encodeURIComponent(params.key)}?disposition=${params.disposition}&filename=${encodeURIComponent(safeName)}&exp=${expUnix}&sig=${sig}`;
  }

  async headObject(key: string): Promise<{ sizeBytes: number; contentType?: string } | null> {
    const entry = this.objects.get(key);
    if (!entry) return null;
    return { sizeBytes: entry.sizeBytes, contentType: entry.contentType };
  }

  async getObjectRange(key: string, startByte: number, endByte: number): Promise<Uint8Array | null> {
    const entry = this.objects.get(key);
    if (!entry?.bytes) return null;
    return entry.bytes.subarray(startByte, endByte + 1);
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async putObject(params: {
    key: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ ok: boolean; statusCode: number; errorCode?: string; detail?: string }> {
    this.putObjectBytes(params.key, params.bytes, params.contentType);
    return { ok: true, statusCode: 200 };
  }

  async checkStorageHealth(): Promise<{ ok: boolean; statusCode: number; errorCode?: string; detail: string }> {
    return {
      ok: true,
      statusCode: 200,
      detail: 'Penyimpanan sementara lokal aktif.',
    };
  }
}
