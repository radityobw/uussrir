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
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== SHELL_CACHE).map((key) => caches.delete(key)))
    )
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

  const isStaticShell =
    url.pathname === '/' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/assets/');

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && isStaticShell) {
          const copy = res.clone();
          void caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then(
          (hit) =>
            hit ||
            caches.match('/').then(
              (shell) =>
                shell ||
                new Response(
                  '<!doctype html><html lang="id"><meta charset="utf-8"><title>Sedang Offline</title><body style="font-family:system-ui,sans-serif;background:#FAF8F5;color:#0D3B66;padding:2rem;text-align:center"><h1>Koneksi Sedang Terputus</h1><p>Silakan periksa jaringan internet Anda lalu muat ulang halaman.</p></body></html>',
                  { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                )
            )
        )
      )
  );
});
