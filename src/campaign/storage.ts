import { UNIT_STATS } from '../engine/constants';
import { createInitialCampaign } from './roster';
import { CampaignState, MercenarySquad, StorageLike } from './types';

export const CAMPAIGN_STORAGE_KEY = 'arrow_banner_campaign_v2';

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

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isValidSquad(item: unknown): item is MercenarySquad {
  if (!item || typeof item !== 'object') return false;
  const s = item as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.name === 'string' &&
    typeof s.type === 'string' &&
    s.type in UNIT_STATS &&
    isFiniteNonNeg(s.troops) &&
    isFiniteNonNeg(s.maxTroops) &&
    s.maxTroops > 0 &&
    isFiniteNonNeg(s.level) &&
    s.level >= 1 &&
    isFiniteNonNeg(s.xp) &&
    isFiniteNonNeg(s.totalKills) &&
    isFiniteNonNeg(s.battlesSurvived)
  );
}

function isValidCampaign(data: unknown): data is CampaignState {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    isFiniteNonNeg(obj.gold) &&
    isFiniteNonNeg(obj.nextSquadSeq) &&
    isFiniteNonNeg(obj.battlesFought) &&
    isFiniteNonNeg(obj.victories) &&
    Array.isArray(obj.clearedStageIds) &&
    obj.clearedStageIds.every((id) => typeof id === 'string') &&
    Array.isArray(obj.roster) &&
    obj.roster.every(isValidSquad)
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
