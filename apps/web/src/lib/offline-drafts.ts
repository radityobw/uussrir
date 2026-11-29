const DRAFT_STORAGE_KEY = 'uussrir_encrypted_drafts_v1';
const DRAFT_KEY_SESSION = 'uussrir_draft_session_key_v1';

export interface OfflineDraftItem {
  id: string;
  entityType: 'rpm' | 'material' | 'grade_note';
  entityId: string;
  baseVersion: number;
  title: string;
  contentSummary: string;
  updatedAt: string;
}

interface EncryptedDraftEnvelope {
  mode: 'aes-gcm' | 'session-fallback';
  iv?: string;
  payload: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function getOrCreateSessionAesKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  const existing = window.sessionStorage.getItem(DRAFT_KEY_SESSION);
  if (existing) {
    const raw = base64ToBytes(existing);
    return window.crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }
  const raw = window.crypto.getRandomValues(new Uint8Array(32));
  window.sessionStorage.setItem(DRAFT_KEY_SESSION, bytesToBase64(raw));
  return window.crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptDraftList(items: OfflineDraftItem[]): Promise<string> {
  const jsonText = JSON.stringify(items);
  const key = await getOrCreateSessionAesKey();
  if (!key) {
    const envelope: EncryptedDraftEnvelope = {
      mode: 'session-fallback',
      payload: btoa(unescape(encodeURIComponent(jsonText))),
    };
    return JSON.stringify(envelope);
  }
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(jsonText);
  const cipherBuf = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  const envelope: EncryptedDraftEnvelope = {
    mode: 'aes-gcm',
    iv: bytesToBase64(iv),
    payload: bytesToBase64(new Uint8Array(cipherBuf)),
  };
  return JSON.stringify(envelope);
}

async function decryptDraftList(rawStored: string): Promise<OfflineDraftItem[]> {
  try {
    const envelope = JSON.parse(rawStored) as EncryptedDraftEnvelope;
    if (envelope.mode === 'session-fallback') {
      const jsonText = decodeURIComponent(escape(atob(envelope.payload)));
      return JSON.parse(jsonText) as OfflineDraftItem[];
    }
    if (envelope.mode === 'aes-gcm' && envelope.iv) {
      const key = await getOrCreateSessionAesKey();
      if (!key) return [];
      const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
        key,
        base64ToBytes(envelope.payload)
      );
      return JSON.parse(new TextDecoder().decode(plainBuf)) as OfflineDraftItem[];
    }
    return [];
  } catch {
    return [];
  }
}

export async function listOfflineDrafts(): Promise<OfflineDraftItem[]> {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
  if (!raw) return [];
  return decryptDraftList(raw);
}

export async function saveOfflineDraft(draft: OfflineDraftItem): Promise<OfflineDraftItem[]> {
  const existing = await listOfflineDrafts();
  const next = [draft, ...existing.filter((item) => item.id !== draft.id)];
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, await encryptDraftList(next));
  }
  return next;
}

export async function removeOfflineDraft(draftId: string): Promise<OfflineDraftItem[]> {
  const existing = await listOfflineDrafts();
  const next = existing.filter((item) => item.id !== draftId);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, await encryptDraftList(next));
  }
  return next;
}

export function wipeOfflineDraftsOnLogout(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  window.sessionStorage.removeItem(DRAFT_KEY_SESSION);
}
