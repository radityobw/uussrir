import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { S3StorageAdapter } from './interfaces.js';

function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function rfc3986Encode(input: string): string {
  return encodeURIComponent(input).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

function formatAmzDates(date: Date): { amzDate: string; shortDate: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    shortDate: iso.slice(0, 8),
  };
}

function deriveSigningKey(secretAccessKey: string, shortDate: string, region: string, service: string): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, shortDate);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseS3XmlError(bodyText: string): { code?: string; message?: string } {
  const codeMatch = bodyText.match(/<Code>([^<]+)<\/Code>/i);
  const msgMatch = bodyText.match(/<Message>([^<]+)<\/Message>/i);
  return {
    code: codeMatch?.[1]?.trim(),
    message: msgMatch?.[1]?.trim(),
  };
}

function buildCanonicalQuery(params: Array<[string, string]>): string {
  return params
    .map(([k, v]) => [rfc3986Encode(k), rfc3986Encode(v)] as const)
    .sort(([ka, va], [kb, vb]) => {
      const keyDiff = compareCodePoint(ka, kb);
      return keyDiff !== 0 ? keyDiff : compareCodePoint(va, vb);
    })
    .map(([ek, ev]) => `${ek}=${ev}`)
    .join('&');
}

export function signIsolatedFileDownloadUrl(params: {
  baseUrl: string;
  key: string;
  filename: string;
  disposition: 'inline' | 'attachment';
  expiresInSec: number;
  secret: string;
}): string {
  const cleanBase = params.baseUrl.trim().replace(/\/+$/, '');
  const cleanKey = params.key.replace(/^\/+/, '');
  const safeName = params.filename.replace(/["\r\n]/g, '_');
  const expiresSec = Math.floor(Date.now() / 1000) + Math.min(604800, Math.max(1, Math.floor(params.expiresInSec)));
  const canonical = `${cleanKey}|${expiresSec}|${params.disposition}|${safeName}`;
  const sig = createHmac('sha256', params.secret).update(canonical, 'utf8').digest('hex');
  const encodedKey = cleanKey.split('/').map(rfc3986Encode).join('/');
  const qs = new URLSearchParams({
    exp: String(expiresSec),
    disp: params.disposition,
    fn: safeName,
    sig,
  });
  return `${cleanBase}/dl/${encodedKey}?${qs.toString()}`;
}

export function verifyIsolatedFileDownloadSignature(params: {
  key: string;
  exp: string;
  disposition: string;
  filename: string;
  sig: string;
  secret: string;
  nowSec?: number;
}): { valid: boolean; reason?: string } {
  if (!params.secret || params.secret.trim().length < 32) {
    return { valid: false, reason: 'Kunci penandatanganan domain aset belum siap.' };
  }
  const cleanKey = params.key.replace(/^\/+/, '');
  if (!cleanKey || cleanKey.includes('..')) {
    return { valid: false, reason: 'Path berkas tidak valid.' };
  }
  const expNum = Number(params.exp);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(expNum) || expNum < nowSec) {
    return { valid: false, reason: 'Tautan unduhan sudah kedaluwarsa.' };
  }
  const disp = params.disposition === 'inline' || params.disposition === 'attachment' ? params.disposition : '';
  if (!disp) {
    return { valid: false, reason: 'Mode tampilan berkas tidak valid.' };
  }
  const safeName = params.filename.replace(/["\r\n]/g, '_');
  if (!safeName || !params.sig) {
    return { valid: false, reason: 'Parameter tautan berkas tidak lengkap.' };
  }
  const canonical = `${cleanKey}|${expNum}|${disp}|${safeName}`;
  const expectedSig = createHmac('sha256', params.secret).update(canonical, 'utf8').digest('hex');
  const providedBuf = Buffer.from(params.sig.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: 'Tanda tangan tautan unduhan tidak cocok.' };
  }
  return { valid: true };
}

export interface SigV4S3StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  publicDownloadBaseUrl?: string;
  downloadSigningSecret?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Lightweight AWS SigV4 S3/R2 storage adapter built on standard Web fetch and
 * node:crypto (Worker nodejs_compat safe), avoiding heavy vendor SDK bundles.
 */
export class SigV4S3StorageAdapter implements S3StorageAdapter {
  private readonly endpointUrl: URL;
  private readonly region: string;
  private readonly bucket: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly forcePathStyle: boolean;
  private readonly publicDownloadBaseUrl: string;
  private readonly downloadSigningSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: SigV4S3StorageConfig) {
    this.endpointUrl = new URL(config.endpoint.trim());
    this.region = config.region.trim() || 'auto';
    this.bucket = config.bucket.trim();
    this.accessKeyId = config.accessKeyId.trim();
    this.secretAccessKey = config.secretAccessKey.trim();
    this.forcePathStyle = config.forcePathStyle;
    this.publicDownloadBaseUrl = (config.publicDownloadBaseUrl ?? '').trim().replace(/\/+$/, '');
    this.downloadSigningSecret = (config.downloadSigningSecret ?? '').trim();
    this.fetchImpl = config.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  private resolveTarget(key: string): { host: string; baseOrigin: string; canonicalPath: string } {
    const cleanKey = key.replace(/^\/+/, '');
    const encodedKey = cleanKey.split('/').map(rfc3986Encode).join('/');
    const basePath = this.endpointUrl.pathname.replace(/\/+$/, '');
    if (this.forcePathStyle) {
      return {
        host: this.endpointUrl.host,
        baseOrigin: `${this.endpointUrl.protocol}//${this.endpointUrl.host}`,
        canonicalPath: `${basePath}/${rfc3986Encode(this.bucket)}/${encodedKey}`,
      };
    }
    const host = `${this.bucket}.${this.endpointUrl.host}`;
    return {
      host,
      baseOrigin: `${this.endpointUrl.protocol}//${host}`,
      canonicalPath: `${basePath}/${encodedKey}`,
    };
  }

  private buildPresignedUrl(params: {
    method: 'PUT' | 'GET';
    key: string;
    expiresInSec: number;
    extraQuery?: Array<[string, string]>;
  }): string {
    const now = new Date();
    const { amzDate, shortDate } = formatAmzDates(now);
    const { host, baseOrigin, canonicalPath } = this.resolveTarget(params.key);
    const expires = Math.min(604800, Math.max(1, Math.floor(params.expiresInSec)));
    const scope = `${shortDate}/${this.region}/s3/aws4_request`;

    const queryPairs: Array<[string, string]> = [
      ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
      ['X-Amz-Credential', `${this.accessKeyId}/${scope}`],
      ['X-Amz-Date', amzDate],
      ['X-Amz-Expires', String(expires)],
      ['X-Amz-SignedHeaders', 'host'],
      ...(params.extraQuery ?? []),
    ];

    const canonicalQuery = buildCanonicalQuery(queryPairs);
    const canonicalRequest = [
      params.method,
      canonicalPath,
      canonicalQuery,
      `host:${host}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = deriveSigningKey(this.secretAccessKey, shortDate, this.region, 's3');
    const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

    return `${baseOrigin}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  private async signedFetch(
    method: 'HEAD' | 'GET' | 'PUT' | 'DELETE',
    key: string,
    extraHeaders: Record<string, string> = {},
    body?: Uint8Array
  ): Promise<Response> {
    const now = new Date();
    const { amzDate, shortDate } = formatAmzDates(now);
    const { host, baseOrigin, canonicalPath } = this.resolveTarget(key);
    const payloadHash = body ? sha256Hex(body) : sha256Hex('');
    const scope = `${shortDate}/${this.region}/s3/aws4_request`;

    const headerMap: Record<string, string> = {
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    for (const [k, v] of Object.entries(extraHeaders)) {
      headerMap[k.toLowerCase()] = v.trim();
    }

    const sortedKeys = Object.keys(headerMap).sort(compareCodePoint);
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headerMap[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method,
      canonicalPath,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = deriveSigningKey(this.secretAccessKey, shortDate, this.region, 's3');
    const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

    const reqHeaders: Record<string, string> = {
      ...headerMap,
      Authorization: `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
    delete reqHeaders.host;

    return this.fetchImpl(`${baseOrigin}${canonicalPath}`, {
      method,
      headers: reqHeaders,
      ...(body !== undefined ? { body: new Uint8Array(body) } : {}),
    });
  }

  async createPresignedPutUrl(params: {
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSec: number;
  }): Promise<string> {
    void params.contentType;
    void params.maxBytes;
    return this.buildPresignedUrl({
      method: 'PUT',
      key: params.key,
      expiresInSec: params.expiresInSec,
    });
  }

  async createPresignedGetUrl(params: {
    key: string;
    filename: string;
    disposition: 'inline' | 'attachment';
    expiresInSec: number;
  }): Promise<string> {
    if (
      this.publicDownloadBaseUrl &&
      this.downloadSigningSecret.length >= 32 &&
      !this.publicDownloadBaseUrl.includes('r2.cloudflarestorage.com')
    ) {
      return signIsolatedFileDownloadUrl({
        baseUrl: this.publicDownloadBaseUrl,
        key: params.key,
        filename: params.filename,
        disposition: params.disposition,
        expiresInSec: params.expiresInSec,
        secret: this.downloadSigningSecret,
      });
    }
    const safeName = params.filename.replace(/["\r\n]/g, '_');
    return this.buildPresignedUrl({
      method: 'GET',
      key: params.key,
      expiresInSec: params.expiresInSec,
      extraQuery: [['response-content-disposition', `${params.disposition}; filename="${safeName}"`]],
    });
  }

  async headObject(key: string): Promise<{ sizeBytes: number; contentType?: string } | null> {
    try {
      const res = await this.signedFetch('HEAD', key);
      if (!res.ok) return null;
      const lenRaw = res.headers.get('content-length');
      const sizeBytes = lenRaw ? Number(lenRaw) : 0;
      return {
        sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
        contentType: res.headers.get('content-type') ?? undefined,
      };
    } catch (err) {
      void err;
      return null;
    }
  }

  async getObjectRange(key: string, startByte: number, endByte: number): Promise<Uint8Array | null> {
    try {
      const res = await this.signedFetch('GET', key, {
        range: `bytes=${Math.max(0, startByte)}-${Math.max(0, endByte)}`,
      });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return new Uint8Array(buf);
    } catch (err) {
      void err;
      return null;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.signedFetch('DELETE', key);
  }

  async putObject(params: {
    key: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ ok: boolean; statusCode: number; errorCode?: string; detail?: string }> {
    try {
      const res = await this.signedFetch(
        'PUT',
        params.key,
        { 'content-type': params.contentType || 'application/octet-stream' },
        params.bytes
      );
      if (res.ok) {
        return { ok: true, statusCode: res.status };
      }
      const rawErr = await res.text().catch(() => '');
      const parsed = parseS3XmlError(rawErr);
      return {
        ok: false,
        statusCode: res.status,
        errorCode: parsed.code ?? `HTTP_${res.status}`,
        detail:
          parsed.message ??
          `Penyimpanan awan menolak berkas (kode ${res.status}${parsed.code ? `: ${parsed.code}` : ''}). Periksa izin token bucket ${this.bucket}.`,
      };
    } catch (err) {
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'STORAGE_NETWORK_ERROR',
        detail: err instanceof Error ? err.message : 'Gagal menghubungi layanan penyimpanan awan.',
      };
    }
  }

  async checkStorageHealth(): Promise<{ ok: boolean; statusCode: number; errorCode?: string; detail: string }> {
    if (this.accessKeyId.length !== 32 || this.secretAccessKey.length !== 64) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'INVALID_STORAGE_CREDENTIALS_FORMAT',
        detail: `Format kunci R2 belum tepat (Access Key ID terbaca ${this.accessKeyId.length} karakter dan Secret Access Key ${this.secretAccessKey.length} karakter; token R2 memerlukan 32 dan 64 karakter hex dengan izin Object Read & Write di bucket ${this.bucket}).`,
      };
    }
    try {
      const res = await this.signedFetch('HEAD', '__uussrir_healthcheck__');
      if (res.status === 200 || res.status === 404) {
        return {
          ok: true,
          statusCode: res.status,
          detail: `Koneksi penyimpanan awan aktif ke bucket ${this.bucket} dan kredensial valid.`,
        };
      }
      const rawErr = await res.text().catch(() => '');
      const parsed = parseS3XmlError(rawErr);
      return {
        ok: false,
        statusCode: res.status,
        errorCode: parsed.code ?? `HTTP_${res.status}`,
        detail:
          parsed.message ??
          `Penyimpanan awan menolak akses (HTTP ${res.status}${parsed.code ? ` ${parsed.code}` : ''}). Pastikan Access Key ID (32 karakter) dan Secret Access Key (64 karakter) memiliki izin Object Read & Write untuk bucket ${this.bucket}.`,
      };
    } catch (err) {
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'STORAGE_NETWORK_ERROR',
        detail: err instanceof Error ? err.message : 'Gagal menghubungi layanan penyimpanan awan.',
      };
    }
  }
}
