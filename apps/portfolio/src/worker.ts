export interface PortfolioAssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface PortfolioWorkerEnv {
  ASSETS?: PortfolioAssetsFetcher;
  APP_BASE_URL?: string;
}

function shouldRedirectToWorkspace(pathname: string): boolean {
  return (
    pathname === '/join' ||
    pathname.startsWith('/join/') ||
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname.startsWith('/s/')
  );
}

const PORTFOLIO_SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
} as const;

export function createPortfolioFetchHandler() {
  return {
    async fetch(request: Request, env: PortfolioWorkerEnv = {}): Promise<Response> {
      const url = new URL(request.url);
      if (url.hostname.toLowerCase() === 'www.uussrir.my.id') {
        return Response.redirect(`https://uussrir.my.id${url.pathname}${url.search}`, 301);
      }

      if (shouldRedirectToWorkspace(url.pathname)) {
        const appBase = (env.APP_BASE_URL || 'https://app.uussrir.my.id').trim().replace(/\/$/, '');
        return Response.redirect(`${appBase}${url.pathname}${url.search}`, 302);
      }

      if (env.ASSETS?.fetch) {
        const assetRes = await env.ASSETS.fetch(request);
        const headers = new Headers(assetRes.headers);
        for (const [k, v] of Object.entries(PORTFOLIO_SECURITY_HEADERS)) {
          if (!headers.has(k)) headers.set(k, v);
        }
        const contentType = (headers.get('content-type') || '').toLowerCase();
        if (url.pathname.startsWith('/assets/') && !contentType.includes('text/html')) {
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (contentType.includes('text/html')) {
          headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
        }
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers,
        });
      }

      return new Response('Halaman tidak ditemukan.', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          ...PORTFOLIO_SECURITY_HEADERS,
        },
      });
    },
  };
}

export default createPortfolioFetchHandler();
