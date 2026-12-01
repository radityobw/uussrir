import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';

export interface AltchaChallengePayload {
  algorithm: 'SHA-256';
  challenge: string;
  maxnumber: number;
  salt: string;
  signature: string;
}

export interface PublicSecurityConfig {
  captchaDriver: 'disabled' | 'altcha' | 'turnstile';
  turnstileSiteKey?: string;
  altchaChallenge?: AltchaChallengePayload | null;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: string | HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise: Promise<void> | null = null;

function ensureTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          turnstileScriptPromise = null;
          reject(new Error('Gagal memuat skrip verifikasi keamanan.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-turnstile-script', '1');
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Gagal memuat skrip verifikasi keamanan.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export function HumanCheckWidget({
  action,
  resetSignal,
  onTokenChange,
  onRequiredChange,
}: {
  action: 'public_form_submit' | 'live_join';
  resetSignal?: number;
  onTokenChange: (token: string) => void;
  onRequiredChange?: (required: boolean) => void;
}) {
  const [config, setConfig] = useState<PublicSecurityConfig | null>(null);
  const [solving, setSolving] = useState(false);
  const [verified, setVerified] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const solveRunIdRef = useRef(0);
  const onTokenChangeRef = useRef(onTokenChange);
  const onRequiredChangeRef = useRef(onRequiredChange);

  onTokenChangeRef.current = onTokenChange;
  onRequiredChangeRef.current = onRequiredChange;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    solveRunIdRef.current += 1;
    setSolving(false);
    setVerified(false);
    setErrorText(null);
    onTokenChangeRef.current('');

    const loadSecurityConfig = async () => {
      try {
        const res = await fetch('/api/v1/public/security-config', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error('Security config unavailable');
        }
        const data = (await res.json()) as PublicSecurityConfig;
        if (!active) return;

        if (
          data.captchaDriver === 'altcha' &&
          data.altchaChallenge &&
          typeof data.altchaChallenge.challenge === 'string'
        ) {
          setConfig(data);
          onRequiredChangeRef.current?.(true);
          onTokenChangeRef.current('');
          return;
        }

        if (data.captchaDriver === 'turnstile' && data.turnstileSiteKey) {
          setConfig(data);
          onRequiredChangeRef.current?.(true);
          onTokenChangeRef.current('');
          return;
        }

        setConfig({ captchaDriver: 'disabled' });
        onRequiredChangeRef.current?.(false);
        onTokenChangeRef.current('');
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setConfig({ captchaDriver: 'disabled' });
        onRequiredChangeRef.current?.(false);
        onTokenChangeRef.current('');
      }
    };

    void loadSecurityConfig();

    return () => {
      active = false;
      controller.abort();
      solveRunIdRef.current += 1;
    };
  }, [resetSignal]);

  useEffect(() => {
    if (config?.captchaDriver !== 'turnstile' || !config.turnstileSiteKey) {
      return;
    }

    let cancelled = false;
    const siteKey = config.turnstileSiteKey;

    const mountTurnstile = async () => {
      try {
        await ensureTurnstileScript();
        if (cancelled || !turnstileContainerRef.current || !window.turnstile) {
          return;
        }
        if (widgetIdRef.current) {
          window.turnstile.reset(widgetIdRef.current);
          return;
        }
        widgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: siteKey,
          action,
          theme: 'light',
          callback: (tok) => {
            if (!cancelled) {
              setErrorText(null);
              onTokenChangeRef.current(tok);
            }
          },
          'expired-callback': () => {
            if (!cancelled) {
              onTokenChangeRef.current('');
            }
          },
          'error-callback': () => {
            if (!cancelled) {
              onTokenChangeRef.current('');
              setErrorText('Verifikasi keamanan gagal dimuat. Coba muat ulang halaman.');
            }
          },
        });
      } catch (err) {
        void err;
        if (!cancelled) {
          onTokenChangeRef.current('');
          setErrorText('Verifikasi keamanan belum dapat dimuat saat ini.');
        }
      }
    };

    void mountTurnstile();

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch (err) {
          void err;
        }
        widgetIdRef.current = null;
      }
    };
  }, [config?.captchaDriver, config?.turnstileSiteKey, action, resetSignal]);

  const handleSolveAltcha = async () => {
    const ch = config?.altchaChallenge;
    if (!ch || solving || verified) return;
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      setErrorText('Perangkat atau browser belum mendukung pemeriksaan keamanan otomatis.');
      return;
    }

    const runId = ++solveRunIdRef.current;
    setSolving(true);
    setErrorText(null);

    try {
      const encoder = new TextEncoder();
      const target = ch.challenge.toLowerCase();
      const maxNumber = Math.max(0, Number(ch.maxnumber) || 0);

      for (let n = 0; n <= maxNumber; n += 1) {
        if (solveRunIdRef.current !== runId) {
          return;
        }
        const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${ch.salt}${n}`));
        const hashHex = bufferToHex(digest);
        if (hashHex === target) {
          if (solveRunIdRef.current !== runId) {
            return;
          }
          const payloadJson = JSON.stringify({
            algorithm: 'SHA-256',
            challenge: ch.challenge,
            number: n,
            salt: ch.salt,
            signature: ch.signature,
          });
          const token = btoa(payloadJson);
          setVerified(true);
          setSolving(false);
          onTokenChangeRef.current(token);
          return;
        }
        if (n > 0 && n % 500 === 0) {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 0);
          });
        }
      }

      if (solveRunIdRef.current === runId) {
        setSolving(false);
        onTokenChangeRef.current('');
        setErrorText('Pemeriksaan keamanan belum berhasil. Silakan ketuk ulang tombol di atas.');
      }
    } catch (err) {
      void err;
      if (solveRunIdRef.current === runId) {
        setSolving(false);
        onTokenChangeRef.current('');
        setErrorText('Terjadi kendala saat memeriksa keamanan. Silakan coba lagi.');
      }
    }
  };

  if (!config || config.captchaDriver === 'disabled') {
    return null;
  }

  if (config.captchaDriver === 'altcha' && config.altchaChallenge) {
    return (
      <div
        className={`min-w-0 max-w-full rounded-2xl border p-3.5 transition-colors ${
          verified ? 'border-[#5F8F72]/50 bg-[#EAF4EE]' : 'border-[#E2D9C8] bg-[#FAF8F5]'
        }`}
      >
        <button
          type="button"
          onClick={() => void handleSolveAltcha()}
          disabled={solving || verified}
          aria-pressed={verified}
          className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 text-left disabled:cursor-default"
        >
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
              verified
                ? 'border-[#2B593F] bg-[#2B593F] text-white'
                : solving
                  ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                  : 'border-[#9BA6B2] bg-white'
            }`}
          >
            {verified ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : solving ? (
              <span className="h-2.5 w-2.5 rounded-full bg-[#C79A3A]" />
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block text-xs font-semibold ${
                verified ? 'text-[#2B593F]' : 'text-[#0D3B66]'
              }`}
            >
              {verified
                ? 'Verifikasi keamanan selesai'
                : solving
                  ? 'Sedang memeriksa keamanan...'
                  : 'Verifikasi Keamanan: Saya Bukan Robot'}
            </span>
            {!verified && (
              <span className="mt-0.5 block text-[11px] text-[#4B586B]">
                Ketuk kotak ini untuk memastikan pengirim adalah pengguna asli.
              </span>
            )}
          </span>
          <ShieldCheck
            className={`h-4 w-4 shrink-0 ${verified ? 'text-[#2B593F]' : 'text-[#4B586B]'}`}
          />
        </button>

        {errorText && (
          <p className="mt-2 text-[11px] font-medium text-[#A61D2F]">{errorText}</p>
        )}
      </div>
    );
  }

  if (config.captchaDriver === 'turnstile' && config.turnstileSiteKey) {
    return (
      <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#0D3B66]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#5F8F72]" />
          <span>Verifikasi Keamanan</span>
        </div>
        <div ref={turnstileContainerRef} className="min-h-[65px] max-w-full overflow-x-auto" />
        {errorText && (
          <p className="mt-2 text-[11px] font-medium text-[#A61D2F]">{errorText}</p>
        )}
      </div>
    );
  }

  return null;
}
