import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useEscapeKey } from '../lib/useEscapeKey';
import {
  dismissToast,
  getWorkspaceFeedbackSnapshot,
  resolveActiveDialog,
  subscribeWorkspaceFeedback,
  type ToastTone,
  type WorkspaceDialogRequest,
} from '../lib/workspace-feedback';

function getToastStyles(tone: ToastTone): {
  shell: string;
  titleColor: string;
  iconColor: string;
} {
  switch (tone) {
    case 'success':
      return {
        shell: 'border-[#5F8F72]/55 bg-[#FFFFFF] text-[#1A2433]',
        titleColor: 'text-[#2B593F]',
        iconColor: 'text-[#5F8F72]',
      };
    case 'warning':
      return {
        shell: 'border-[#C79A3A]/70 bg-[#FEF6E2] text-[#1A2433]',
        titleColor: 'text-[#7A5A12]',
        iconColor: 'text-[#C79A3A]',
      };
    case 'error':
      return {
        shell: 'border-[#D65A71]/60 bg-[#FDECEE] text-[#1A2433]',
        titleColor: 'text-[#A61D2F]',
        iconColor: 'text-[#D65A71]',
      };
    default:
      return {
        shell: 'border-[#0D3B66]/25 bg-[#FFFFFF] text-[#1A2433]',
        titleColor: 'text-[#0D3B66]',
        iconColor: 'text-[#0D3B66]',
      };
  }
}

function ToastIcon({ tone, className }: { tone: ToastTone; className: string }) {
  if (tone === 'success') return <CheckCircle2 className={className} />;
  if (tone === 'warning') return <AlertTriangle className={className} />;
  if (tone === 'error') return <AlertCircle className={className} />;
  return <Info className={className} />;
}

export function WorkspaceFeedbackHost() {
  const snapshot = useSyncExternalStore(
    subscribeWorkspaceFeedback,
    getWorkspaceFeedbackSnapshot,
    getWorkspaceFeedbackSnapshot
  );

  const { toasts, activeDialog } = snapshot;
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!activeDialog) return;
    setPromptError(null);
    if (activeDialog.kind === 'prompt') {
      setPromptValue(activeDialog.defaultValue ?? '');
      const frame = window.requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    const frame = window.requestAnimationFrame(() => {
      confirmButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeDialog]);

  const handleCancelDialog = () => {
    if (!activeDialog) return;
    resolveActiveDialog(activeDialog.kind === 'confirm' ? false : null);
  };

  useEscapeKey(Boolean(activeDialog), handleCancelDialog);

  const handleConfirmSubmit = () => {
    if (!activeDialog || activeDialog.kind !== 'confirm') return;
    resolveActiveDialog(true);
  };

  const handlePromptSubmit = (e: FormEvent, dialog: Extract<WorkspaceDialogRequest, { kind: 'prompt' }>) => {
    e.preventDefault();
    if (!dialog.allowEmpty && !promptValue.trim()) {
      setPromptError('Kolom ini belum diisi. Mohon lengkapi terlebih dahulu.');
      inputRef.current?.focus();
      return;
    }
    resolveActiveDialog(promptValue);
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <>
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-label="Notifikasi Ruang Kerja"
          className="pointer-events-none fixed right-4 bottom-20 z-[110] flex w-[min(calc(100vw-2rem),380px)] flex-col gap-2 md:bottom-5"
        >
          {toasts.map((toast) => {
            const styles = getToastStyles(toast.tone);
            return (
              <div
                key={toast.id}
                role="status"
                className={`ws-toast-enter pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-4 py-3 shadow-lg ${styles.shell}`}
              >
                <ToastIcon tone={toast.tone} className={`mt-0.5 h-4 w-4 shrink-0 ${styles.iconColor}`} />
                <div className="min-w-0 flex-1 text-xs leading-relaxed">
                  {toast.title && (
                    <div className={`font-bold ${styles.titleColor}`}>{toast.title}</div>
                  )}
                  <div className="text-[#1A2433]">{toast.message}</div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Tutup notifikasi"
                  className="inline-flex min-h-[28px] min-w-[28px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#4B586B] transition-colors duration-150 hover:bg-[#FAF8F5] hover:text-[#0D3B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {activeDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-feedback-dialog-title"
          aria-describedby="ws-feedback-dialog-desc"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCancelDialog();
          }}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#0D3B66]/45 p-4 backdrop-blur-xs"
        >
          <div className="ws-dialog-enter w-full max-w-md rounded-2xl border border-[#E2D9C8] bg-[#FFFFFF] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2
                  id="ws-feedback-dialog-title"
                  className="font-display text-lg font-bold text-[#0D3B66]"
                >
                  {activeDialog.title}
                </h2>
                <p
                  id="ws-feedback-dialog-desc"
                  className="mt-1.5 text-sm leading-relaxed text-[#4B586B]"
                >
                  {activeDialog.message}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelDialog}
                aria-label="Tutup kotak dialog"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#4B586B] transition-colors duration-150 hover:bg-[#FAF8F5] hover:text-[#0D3B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeDialog.kind === 'prompt' ? (
              <form
                onSubmit={(e) => handlePromptSubmit(e, activeDialog)}
                className="mt-4 space-y-4"
              >
                <div>
                  {activeDialog.inputLabel && (
                    <label
                      htmlFor="ws-feedback-prompt-input"
                      className="mb-1.5 block text-xs font-semibold text-[#0D3B66]"
                    >
                      {activeDialog.inputLabel}
                    </label>
                  )}
                  <input
                    id="ws-feedback-prompt-input"
                    ref={inputRef}
                    type={activeDialog.inputType === 'url' ? 'url' : 'text'}
                    value={promptValue}
                    onChange={(e) => {
                      setPromptValue(e.target.value);
                      if (promptError) setPromptError(null);
                    }}
                    placeholder={activeDialog.inputHint ?? ''}
                    className="min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1A2433] focus:border-[#0D3B66] focus:bg-[#FFFFFF] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
                  />
                  {promptError && (
                    <p className="mt-1.5 text-xs font-medium text-[#A61D2F]">{promptError}</p>
                  )}
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCancelDialog}
                    className="min-h-[44px] cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#4B586B] transition-colors duration-150 hover:bg-[#F6E8D2] hover:text-[#0D3B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
                  >
                    {activeDialog.cancelLabel ?? 'Batal'}
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] cursor-pointer rounded-xl bg-[#0D3B66] px-4 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors duration-150 hover:bg-[#092B4C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
                  >
                    {activeDialog.confirmLabel ?? 'Lanjutkan'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCancelDialog}
                  className="min-h-[44px] cursor-pointer rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#4B586B] transition-colors duration-150 hover:bg-[#F6E8D2] hover:text-[#0D3B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66]"
                >
                  {activeDialog.cancelLabel ?? 'Batal'}
                </button>
                <button
                  ref={confirmButtonRef}
                  type="button"
                  onClick={handleConfirmSubmit}
                  className={`min-h-[44px] cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D3B66] ${
                    activeDialog.tone === 'danger'
                      ? 'bg-[#D65A71] hover:bg-[#A61D2F]'
                      : 'bg-[#0D3B66] hover:bg-[#092B4C]'
                  }`}
                >
                  {activeDialog.confirmLabel ?? 'Ya, Lanjutkan'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
