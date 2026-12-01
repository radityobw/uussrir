const SHELL_CACHE = 'uussrir-shell-v3';
const SHELL_URLS = ['/', '/manifest.webmanifest', '/assets/uussrir-logo-blender.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => key !== SHELL_CACHE).map((key) => caches.delete(key)))
      ),
      caches.open(SHELL_CACHE).then(async (cache) => {
        const requests = await cache.keys();
        await Promise.all(
          requests.map(async (cachedReq) => {
            const cachedUrl = new URL(cachedReq.url);
            if (!cachedUrl.pathname.startsWith('/assets/')) return;
            const cachedRes = await cache.match(cachedReq);
            const ct = (cachedRes?.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html')) {
              await cache.delete(cachedReq);
            }
          })
        );
      }),
    ])
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Security guardrail: never cache private API responses, activation tokens, or exam routes
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/student/activate/') ||
    url.pathname.startsWith('/s/') ||
    url.pathname.startsWith('/exam/')
  ) {
    return;
  }

  const isAssetPath = url.pathname.startsWith('/assets/');
  const isNavigate = req.mode === 'navigate';
  const isStaticShell =
    url.pathname === '/' ||
    url.pathname === '/manifest.webmanifest' ||
    isAssetPath;

  const networkReq = isNavigate ? fetch(req, { cache: 'no-store' }) : fetch(req);

  event.respondWith(
    networkReq
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const isPoisonedAsset = isAssetPath && ct.includes('text/html');
        if (res.ok && isStaticShell && !isPoisonedAsset) {
          const copy = res.clone();
          void caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          if (isAssetPath) {
            return new Response('Asset unavailable offline', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            });
          }
          return caches.match('/').then(
            (shell) =>
              shell ||
              new Response(
                '<!doctype html><html lang="id"><meta charset="utf-8"><title>Sedang Offline</title><body style="font-family:system-ui,sans-serif;background:#FAF8F5;color:#0D3B66;padding:2rem;text-align:center"><h1>Koneksi Sedang Terputus</h1><p>Silakan periksa jaringan internet Anda lalu muat ulang halaman.</p></body></html>',
                { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
              )
          );
        })
      )
  );
});
