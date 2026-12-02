import type { AdapterRegistry, ByokProviderName } from '@uussrir/adapters/worker';
import { decryptSecret } from '@uussrir/validators';
import type { WorkspaceStore } from '../store/types.js';

export interface StoredProviderEntry {
  id: string;
  provider: ByokProviderName;
  apiKeyCiphertext: string;
  apiKeyIv: string;
  apiKeyLast4: string;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  createdAt: string;
}

export const PROVIDER_TTL_SEC = 365 * 24 * 60 * 60;

export async function checkAndTrackAiBudget(
  adapters: AdapterRegistry,
  workspaceId: string,
  budgetLimitUsd: number,
  estimatedCostUsd: number
): Promise<{ allowed: boolean; currentSpendUsd: number }> {
  const dayKey = new Date().toISOString().slice(0, 10);
  const cacheKey = `ai:spend:${workspaceId}:${dayKey}`;
  const current = (await adapters.cache.get<number>(cacheKey)) ?? 0;
  const next = Number((current + estimatedCostUsd).toFixed(6));
  if (next > budgetLimitUsd) {
    return { allowed: false, currentSpendUsd: current };
  }
  await adapters.cache.set(cacheKey, next, 24 * 60 * 60);
  return { allowed: true, currentSpendUsd: next };
}

export async function listWorkspaceProviders(
  store: WorkspaceStore,
  adapters: AdapterRegistry,
  workspaceId: string
): Promise<StoredProviderEntry[]> {
  const fromStore = await store.listAiProviderConfigs(workspaceId);
  if (fromStore.length > 0) {
    return fromStore.map((p) => ({
      id: p.id,
      provider: p.provider,
      apiKeyCiphertext: p.apiKeyCiphertext,
      apiKeyIv: p.apiKeyIv,
      apiKeyLast4: p.apiKeyLast4,
      dailyBudgetUsd: p.dailyBudgetUsd,
      monthlyBudgetUsd: p.monthlyBudgetUsd,
      createdAt: p.createdAt.toISOString(),
    }));
  }
  return (await adapters.cache.get<StoredProviderEntry[]>(`ai:providers:${workspaceId}`)) ?? [];
}

export async function resolveActiveByokProviders(
  store: WorkspaceStore,
  adapters: AdapterRegistry,
  workspaceId: string,
  masterKey: string
): Promise<Array<{ id: string; provider: ByokProviderName; apiKey: string }>> {
  const list = await listWorkspaceProviders(store, adapters, workspaceId);
  const resolved: Array<{ id: string; provider: ByokProviderName; apiKey: string }> = [];
  for (const item of list) {
    try {
      const apiKey = decryptSecret(
        { ciphertext: item.apiKeyCiphertext, iv: item.apiKeyIv },
        masterKey
      );
      if (apiKey) {
        resolved.push({ id: item.id, provider: item.provider, apiKey });
      }
    } catch (err) {
      void err;
    }
  }
  return resolved;
}

export async function resolveActiveByokProvider(
  store: WorkspaceStore,
  adapters: AdapterRegistry,
  workspaceId: string,
  masterKey: string
): Promise<{ id: string; provider: ByokProviderName; apiKey: string } | null> {
  const providers = await resolveActiveByokProviders(store, adapters, workspaceId, masterKey);
  return providers[0] ?? null;
}
