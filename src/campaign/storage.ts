import { createInitialCampaign } from './roster';
import { CampaignState, StorageLike } from './types';

export const CAMPAIGN_STORAGE_KEY = 'arrow_banner_campaign_v1';

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidCampaign(data: unknown): data is CampaignState {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.gold === 'number' &&
    Array.isArray(obj.roster) &&
    Array.isArray(obj.clearedStageIds) &&
    typeof obj.nextSquadSeq === 'number'
  );
}

export function loadCampaign(storage: StorageLike | null = getDefaultStorage()): CampaignState {
  if (!storage) return createInitialCampaign();
  try {
    const raw = storage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!raw) return createInitialCampaign();
    const parsed: unknown = JSON.parse(raw);
    if (!isValidCampaign(parsed)) return createInitialCampaign();
    return parsed;
  } catch {
    return createInitialCampaign();
  }
}

export function saveCampaign(
  state: CampaignState,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/storage errors gracefully
  }
}

export function resetCampaign(storage: StorageLike | null = getDefaultStorage()): CampaignState {
  const fresh = createInitialCampaign();
  if (storage) {
    try {
      storage.removeItem(CAMPAIGN_STORAGE_KEY);
    } catch {
      // Ignore
    }
    saveCampaign(fresh, storage);
  }
  return fresh;
}
