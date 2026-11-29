---
name: uussrir-offline-sync-v20
description: >-
  Use this skill when implementing, testing, or debugging Phase 6 (v2.0) PWA shell, Dual-Auth
  PKCE S256 / Bearer token sessions, AES-GCM encrypted local drafts with wipe-on-logout, and
  optimistic offline sync conflict resolution across apps/api-worker and apps/web.
---

# Phase 6 Engineering Workflow: PWA, Dual-Auth PKCE & Offline Sync (`v2.0`)

## 1. PWA App Shell & Kebijakan Service Worker Aman

- Manifest (`apps/web/public/manifest.webmanifest`) dan service worker (`apps/web/public/sw.js`) hanya men-cache aset antarmuka statis (`index.html`, logo, bundle UI).
- **Larangan Mutlak UU PDP**: Service Worker wajib melewati seluruh permintaan `/api/*` tanpa men-cache respons JSON agar data siswa dan sesi autentikasi tidak pernah tersimpan di Cache Storage browser.

## 2. Dual-Auth PKCE `S256` & Bearer Token (`routes/http.ts` & `routes/sync.ts`)

- Web/PWA memakai cookie `HttpOnly` `uussrir_session`, sedangkan klien native/tablet terotorisasi dapat menukar kode sekali pakai PKCE `S256`:
  1. `POST /api/v1/auth/pkce/challenge`: menyimpan `codeChallenge` sekali pakai berdurasi 300 detik di cache adapter.
  2. `POST /api/v1/auth/pkce/exchange`: langsung menghapus `authCode` sebelum memverifikasi `verifyPkceS256(codeVerifier, stored.codeChallenge)` secara constant-time (`timingSafeEqual`), lalu menerbitkan `Bearer accessToken`.
  3. `extractSessionToken(c)` menerima cookie maupun header `Authorization: Bearer ...`, dan `/api/v1/auth/logout` mencabut keduanya.

## 3. Draf Lokal Terenkripsi & Sinkronisasi Optimistis (`offline-drafts.ts`)

- `apps/web/src/lib/offline-drafts.ts` mengenkripsi daftar draf lokal di `localStorage` memakai Web Crypto `AES-GCM` dengan kunci sesi (`sessionStorage`), serta wajib memanggil `wipeOfflineDraftsOnLogout()` ketika pengguna keluar.
- `apps/web/src/lib/secure-storage.ts` mendeteksi shell perangkat (`tauri`, `capacitor`, `pwa`, `web`), membuat verifier/challenge PKCE `S256`, serta membersihkan token sesi melalui `clearNativeSecureSession()` ketika keluar.
- Konfigurasi paket lintas platform tersedia di `apps/web/capacitor.config.ts` (Android/iOS) dan `apps/web/src-tauri/tauri.conf.json` (Desktop Tauri 2).
- `POST /api/v1/sync/push` memeriksa `baseVersion` terhadap `currentVersion` di ledger workspace: bila terjadi selisih versi dengan `resolution: 'fail_on_conflict'`, server mempertahankan datanya dan mengembalikan daftar `conflicts` agar guru memilih `client_wins` atau `server_wins` pada UI **Keamanan & Sinkronisasi** (`/teacher/settings`).
