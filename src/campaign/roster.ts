import { UNIT_STATS } from '../engine/constants';
import { BattleSummary, UnitType, VeteranTrait } from '../engine/types';
import { CAMPAIGN_STAGES } from './stages';
import { CampaignState, MercenarySquad, SettlementReport } from './types';

export const MAX_ROSTER_SIZE = 8;
export const MAX_SQUAD_LEVEL = 5;
export const XP_PER_LEVEL = 100;

export const TRAIT_INFO: Record<VeteranTrait, { label: string; desc: string }> = {
  iron_will: { label: '강철 의지', desc: '최대 사기 +14' },
  shock_charge: { label: '파괴의 돌격', desc: '돌격 피해·충격 +25%' },
  tireless: { label: '불굴의 지구력', desc: '피로 누적 -25%' },
  shield_master: { label: '방패벽 숙련', desc: '근접 방어력 +15%' },
};

function assignTraitsForLevel(type: UnitType, level: number, existing: VeteranTrait[] = []): VeteranTrait[] {
  const traits = [...existing];
  const primary: VeteranTrait =
    type === 'cavalry' ? 'shock_charge' : type === 'heavy_infantry' ? 'shield_master' : 'tireless';
  const secondary: VeteranTrait = type === 'cavalry' ? 'tireless' : 'iron_will';

  if (level >= 2 && !traits.includes(primary)) {
    traits.push(primary);
  }
  if (level >= 4 && !traits.includes(secondary)) {
    traits.push(secondary);
  }
  return traits;
}

function makeSquad(id: string, name: string, type: UnitType): MercenarySquad {
  const stats = UNIT_STATS[type];
  return {
    id,
    name,
    type,
    troops: stats.maxTroops,
    maxTroops: stats.maxTroops,
    level: 1,
    xp: 0,
    traits: [],
    totalKills: 0,
    battlesSurvived: 0,
  };
}

export function createInitialCampaign(): CampaignState {
  return {
    gold: 100,
    roster: [
      makeSquad('sq-1', '1대대 보병', 'infantry'),
      makeSquad('sq-2', '2대대 보병', 'infantry'),
      makeSquad('sq-3', '3대대 중보병', 'heavy_infantry'),
    ],
    clearedStageIds: [],
    nextSquadSeq: 4,
    battlesFought: 0,
    victories: 0,
  };
}

export function getReplenishCost(squad: MercenarySquad): number {
  const missing = Math.max(0, squad.maxTroops - squad.troops);
  if (missing === 0) return 0;
  const fullCost = UNIT_STATS[squad.type].cost;
  return Math.max(5, Math.ceil((missing / squad.maxTroops) * fullCost));
}

export function recruitSquad(state: CampaignState, type: UnitType): CampaignState {
  const cost = UNIT_STATS[type].cost;
  if (state.roster.length >= MAX_ROSTER_SIZE || state.gold < cost) {
    return state;
  }
  const seq = state.nextSquadSeq;
  const label = UNIT_STATS[type].label;
  const squad = makeSquad(`sq-${seq}`, `${seq}대대 ${label}`, type);
  return {
    ...state,
    gold: state.gold - cost,
    roster: [...state.roster, squad],
    nextSquadSeq: seq + 1,
  };
}

export function replenishSquad(state: CampaignState, squadId: string): CampaignState {
  const squad = state.roster.find((s) => s.id === squadId);
  if (!squad) return state;
  const cost = getReplenishCost(squad);
  if (cost <= 0 || state.gold < cost) return state;

  return {
    ...state,
    gold: state.gold - cost,
    roster: state.roster.map((s) =>
      s.id === squadId ? { ...s, troops: s.maxTroops } : s,
    ),
  };
}

export function applyBattleSettlement(
  state: CampaignState,
  stageId: string,
  summary: BattleSummary,
): { nextState: CampaignState; report: SettlementReport } {
  const stage = CAMPAIGN_STAGES.find((st) => st.id === stageId);
  const wasCleared = state.clearedStageIds.includes(stageId);

  let goldEarned = 0;
  if (stage) {
    if (summary.winner === 'player') {
      goldEarned = wasCleared ? Math.round(stage.winGold * 0.6) : stage.winGold;
    } else {
      goldEarned = stage.loseGold;
    }
  }

  const resultMap = new Map(summary.squadResults.map((r) => [r.id, r]));
  const nextRoster: MercenarySquad[] = [];
  const destroyedSquadIds: string[] = [];
  const destroyedSquadNames: string[] = [];
  const leveledUpSquadIds: string[] = [];
  const leveledUpSquadNames: string[] = [];
  let totalCasualties = 0;

  for (const squad of state.roster) {
    const res = resultMap.get(squad.id);
    if (!res) {
      nextRoster.push(squad);
      continue;
    }

    totalCasualties += res.casualties;
    if (res.survivingTroops <= 0) {
      // Permadeath: wiped-out squad is permanently lost
      destroyedSquadIds.push(squad.id);
      destroyedSquadNames.push(squad.name);
      continue;
    }

    // Surviving squad keeps exact remaining troops (no free heal) and gains XP
    const baseXp = summary.winner === 'player' ? 45 : 20;
    const combatXp = res.kills * 7 + Math.round(res.damageDealt * 0.05);
    let newXp = squad.xp + baseXp + combatXp;
    let newLevel = squad.level;
    while (newLevel < MAX_SQUAD_LEVEL && newXp >= XP_PER_LEVEL) {
      newXp -= XP_PER_LEVEL;
      newLevel += 1;
    }
    if (newLevel >= MAX_SQUAD_LEVEL) {
      newXp = 0;
    }
    if (newLevel > squad.level) {
      leveledUpSquadIds.push(squad.id);
      leveledUpSquadNames.push(squad.name);
    }

    nextRoster.push({
      ...squad,
      troops: res.survivingTroops,
      level: newLevel,
      xp: newXp,
      traits: assignTraitsForLevel(squad.type, newLevel, squad.traits),
      totalKills: squad.totalKills + res.kills,
      battlesSurvived: squad.battlesSurvived + 1,
    });
  }

  const nextCleared =
    summary.winner === 'player' && !wasCleared
      ? [...state.clearedStageIds, stageId]
      : state.clearedStageIds;

  const nextState: CampaignState = {
    ...state,
    gold: state.gold + goldEarned,
    roster: nextRoster,
    clearedStageIds: nextCleared,
    battlesFought: state.battlesFought + 1,
    victories: state.victories + (summary.winner === 'player' ? 1 : 0),
  };

  return {
    nextState,
    report: {
      winner: summary.winner,
      stageId,
      goldEarned,
      wasReplay: wasCleared && summary.winner === 'player',
      totalCasualties,
      destroyedSquadIds,
      destroyedSquadNames,
      leveledUpSquadIds,
      leveledUpSquadNames,
    },
  };
}

export function isCampaignBankrupt(state: CampaignState): boolean {
  if (state.roster.length > 0) return false;
  const cheapest = Math.min(...Object.values(UNIT_STATS).map((u) => u.cost));
  return state.gold < cheapest;
}
