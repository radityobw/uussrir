export type RuntimeShellKind = 'tauri' | 'capacitor' | 'pwa' | 'web';

const NATIVE_TOKEN_KEY = 'uussrir_native_bearer_session_v1';

export function detectRuntimeShell(): RuntimeShellKind {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as {
    __TAURI__?: unknown;
    __TAURI_INTERNALS__?: unknown;
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.__TAURI__ || win.__TAURI_INTERNALS__) return 'tauri';
  if (win.Capacitor?.isNativePlatform?.()) return 'capacitor';
  if (window.matchMedia?.('(display-mode: standalone)').matches) return 'pwa';
  return 'web';
}

export function getRuntimeShellLabel(shell: RuntimeShellKind): string {
  switch (shell) {
    case 'tauri':
      return 'Aplikasi Desktop';
    case 'capacitor':
      return 'Aplikasi Ponsel';
    case 'pwa':
      return 'Aplikasi Web Terpasang';
    default:
      return 'Browser Web';
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createPkceVerifierAndChallenge(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const random = window.crypto.getRandomValues(new Uint8Array(32));
  const codeVerifier = toBase64Url(random);
  const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = toBase64Url(new Uint8Array(digest));
  return { codeVerifier, codeChallenge };
}

export function saveNativeBearerToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(NATIVE_TOKEN_KEY, token);
}

export function readNativeBearerToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(NATIVE_TOKEN_KEY);
}

export function clearNativeSecureSession(): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(NATIVE_TOKEN_KEY);
}
