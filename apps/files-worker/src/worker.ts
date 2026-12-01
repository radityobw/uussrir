import { verifyIsolatedFileDownloadSignature } from '@uussrir/adapters/worker';

export interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array>;
  size?: number;
  httpMetadata?: {
    contentType?: string;
  };
}

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head?(key: string): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
}

export interface FilesWorkerEnv {
  FILES_BUCKET?: R2BucketLike;
  FILES_SIGNING_SECRET?: string;
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cache-Control': 'private, no-store',
} as const;

function textResponse(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      ...SECURITY_HEADERS,
    },
  });
}

export function createFilesWorkerHandler() {
  return {
    async fetch(request: Request, env: FilesWorkerEnv = {}): Promise<Response> {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();

      if (url.pathname === '/healthz' && (method === 'GET' || method === 'HEAD')) {
        return new Response(
          method === 'HEAD'
            ? null
            : JSON.stringify({
                status: 'ok',
                service: 'uussrir-files-worker',
                timestamp: new Date().toISOString(),
              }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              ...SECURITY_HEADERS,
            },
          }
        );
      }

      if (!url.pathname.startsWith('/dl/') || (method !== 'GET' && method !== 'HEAD')) {
        return textResponse(404, 'Not Found');
      }

      let decodedKey = '';
      try {
        decodedKey = decodeURIComponent(url.pathname.slice('/dl/'.length)).replace(/^\/+/, '');
      } catch (err) {
        void err;
        return textResponse(400, 'Invalid path');
      }

      const exp = url.searchParams.get('exp') ?? '';
      const disp = url.searchParams.get('disp') ?? '';
      const fn = url.searchParams.get('fn') ?? '';
      const sig = url.searchParams.get('sig') ?? '';

      const verification = verifyIsolatedFileDownloadSignature({
        key: decodedKey,
        exp,
        disposition: disp,
        filename: fn,
        sig,
        secret: env.FILES_SIGNING_SECRET ?? '',
      });
      if (!verification.valid) {
        return textResponse(403, verification.reason ?? 'Forbidden');
      }

      if (!env.FILES_BUCKET) {
        return textResponse(503, 'Storage bucket unavailable');
      }

      const safeName = fn.replace(/["\r\n]/g, '_') || 'berkas';
      if (method === 'HEAD' && env.FILES_BUCKET.head) {
        const headObj = await env.FILES_BUCKET.head(decodedKey);
        if (!headObj) {
          return textResponse(404, 'File not found');
        }
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Type': headObj.httpMetadata?.contentType || 'application/octet-stream',
            'Content-Disposition': `${disp}; filename="${safeName}"`,
            ...(typeof headObj.size === 'number' ? { 'Content-Length': String(headObj.size) } : {}),
            ...SECURITY_HEADERS,
          },
        });
      }

      const object = await env.FILES_BUCKET.get(decodedKey);
      if (!object) {
        return textResponse(404, 'File not found');
      }

      return new Response(method === 'HEAD' ? null : object.body, {
        status: 200,
        headers: {
          'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
          'Content-Disposition': `${disp}; filename="${safeName}"`,
          ...(typeof object.size === 'number' ? { 'Content-Length': String(object.size) } : {}),
          ...SECURITY_HEADERS,
        },
      });
    },
  };
}

export default createFilesWorkerHandler();
