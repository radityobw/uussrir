export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface WorkspaceToastItem {
  id: string;
  title?: string;
  message: string;
  tone: ToastTone;
  durationMs: number;
  createdAt: number;
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
}

export interface PromptDialogOptions {
  title: string;
  message: string;
  inputLabel?: string;
  inputHint?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  allowEmpty?: boolean;
  inputType?: 'text' | 'url';
}

export interface ConfirmDialogRequest extends ConfirmDialogOptions {
  id: string;
  kind: 'confirm';
  resolve: (accepted: boolean) => void;
}

export interface PromptDialogRequest extends PromptDialogOptions {
  id: string;
  kind: 'prompt';
  resolve: (value: string | null) => void;
}

export type WorkspaceDialogRequest = ConfirmDialogRequest | PromptDialogRequest;

export interface WorkspaceFeedbackSnapshot {
  toasts: WorkspaceToastItem[];
  activeDialog: WorkspaceDialogRequest | null;
}

let seqCounter = 0;
let currentToasts: WorkspaceToastItem[] = [];
const dialogQueue: WorkspaceDialogRequest[] = [];
const toastTimers = new Map<string, number>();
const listeners = new Set<() => void>();

let cachedSnapshot: WorkspaceFeedbackSnapshot = {
  toasts: currentToasts,
  activeDialog: null,
};

function emitChange(): void {
  cachedSnapshot = {
    toasts: currentToasts,
    activeDialog: dialogQueue[0] ?? null,
  };
  for (const listener of listeners) {
    listener();
  }
}

export function getWorkspaceFeedbackSnapshot(): WorkspaceFeedbackSnapshot {
  return cachedSnapshot;
}

export function subscribeWorkspaceFeedback(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissToast(id: string): void {
  if (typeof window !== 'undefined') {
    const timer = toastTimers.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimers.delete(id);
    }
  }
  const next = currentToasts.filter((t) => t.id !== id);
  if (next.length !== currentToasts.length) {
    currentToasts = next;
    emitChange();
  }
}

export function showToast(input: {
  message: string;
  title?: string;
  tone?: ToastTone;
  durationMs?: number;
}): string {
  const cleanMessage = input.message.trim();
  const tone: ToastTone = input.tone ?? 'info';
  const durationMs =
    typeof input.durationMs === 'number' && input.durationMs > 0
      ? input.durationMs
      : tone === 'warning' || tone === 'error'
        ? 6000
        : 4200;

  if (!cleanMessage) return '';

  const duplicate = currentToasts.find(
    (t) => t.message === cleanMessage && t.tone === tone && t.title === input.title
  );
  if (duplicate) {
    return duplicate.id;
  }

  seqCounter += 1;
  const id = `ws-toast-${Date.now().toString(36)}-${seqCounter}`;
  const item: WorkspaceToastItem = {
    id,
    title: input.title,
    message: cleanMessage,
    tone,
    durationMs,
    createdAt: Date.now(),
  };

  let next = [...currentToasts, item];
  if (next.length > 4) {
    const removed = next.slice(0, next.length - 4);
    for (const r of removed) {
      if (typeof window !== 'undefined') {
        const timer = toastTimers.get(r.id);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          toastTimers.delete(r.id);
        }
      }
    }
    next = next.slice(next.length - 4);
  }
  currentToasts = next;
  emitChange();

  if (typeof window !== 'undefined') {
    const timer = window.setTimeout(() => {
      dismissToast(id);
    }, durationMs);
    toastTimers.set(id, timer);
  }

  return id;
}

export function openConfirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    seqCounter += 1;
    dialogQueue.push({
      ...options,
      id: `ws-dialog-${Date.now().toString(36)}-${seqCounter}`,
      kind: 'confirm',
      resolve,
    });
    emitChange();
  });
}

export function openPromptDialog(options: PromptDialogOptions): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    seqCounter += 1;
    dialogQueue.push({
      ...options,
      id: `ws-dialog-${Date.now().toString(36)}-${seqCounter}`,
      kind: 'prompt',
      resolve,
    });
    emitChange();
  });
}

export function resolveActiveDialog(result: boolean | string | null): void {
  const current = dialogQueue.shift();
  if (!current) return;
  emitChange();
  if (current.kind === 'confirm') {
    current.resolve(Boolean(result));
  } else {
    current.resolve(typeof result === 'string' ? result : null);
  }
}
