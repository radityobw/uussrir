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
        return env.ASSETS.fetch(request);
      }

      return new Response('Halaman tidak ditemukan.', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    },
  };
}

export default createPortfolioFetchHandler();
