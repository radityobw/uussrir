/// <reference types="vite/client" />
import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { WorkspaceFeedbackHost } from './components/WorkspaceFeedbackHost';

const CHUNK_RELOAD_KEY = 'uussrir_chunk_reload_at';

function triggerStaleAssetReload() {
  if (typeof window === 'undefined') return;
  try {
    const lastReloadRaw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
    const lastReloadAt = lastReloadRaw ? Number(lastReloadRaw) : 0;
    const now = Date.now();
    if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > 15000) {
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
      window.location.reload();
    }
  } catch (err) {
    void err;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    triggerStaleAssetReload();
  });
}

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        void reg.update().catch((err) => {
          void err;
        });
      })
      .catch((err) => {
        void err;
      });
  });
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, isChunkError: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const msg = String(error?.message || '');
    const isChunkError =
      /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|MIME type|error loading dynamically imported module/i.test(
        msg
      );
    return { hasError: true, isChunkError };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void info;
    if (this.state.isChunkError) {
      triggerStaleAssetReload();
    }
    void error;
  }

  private handleHardReload = () => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch (err) {
      void err;
    }
    if (typeof caches !== 'undefined') {
      void caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch((err) => {
          void err;
        })
        .finally(() => {
          window.location.reload();
        });
      return;
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-8 text-[#0D3B66]">
        <div className="w-full max-w-md rounded-2xl border border-[#0D3B66]/15 bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#C79A3A]">
            Pembaruan Aplikasi
          </p>
          <h1 className="mt-2 font-serif text-xl font-bold text-[#0D3B66]">
            Halaman perlu dimuat ulang sebentar
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#0D3B66]/75">
            {this.state.isChunkError
              ? 'Ada versi terbaru Ruang Belajar Ibu Uus. Tekan tombol di bawah agar berkas terbaru termuat sempurna.'
              : 'Tampilan mengalami kendala sementara saat memuat halaman. Tekan tombol di bawah untuk memuat ulang.'}
          </p>
          <button
            type="button"
            onClick={this.handleHardReload}
            className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-[#0D3B66] px-4 py-2.5 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#0D3B66]/90"
          >
            Muat Ulang Sekarang
          </button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
      <WorkspaceFeedbackHost />
    </AppErrorBoundary>
  </StrictMode>
);
