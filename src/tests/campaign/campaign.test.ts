import { describe, it, expect } from 'vitest';
import { BattleSummary } from '../../engine/types';
import { UNIT_STATS } from '../../engine/constants';
import {
  MAX_ROSTER_SIZE,
  applyBattleSettlement,
  createInitialCampaign,
  getReplenishCost,
  isCampaignBankrupt,
  recruitSquad,
  replenishSquad,
} from '../../campaign/roster';
import { CAMPAIGN_STAGES } from '../../campaign/stages';
import { loadCampaign, saveCampaign } from '../../campaign/storage';

describe('mercenary campaign roster, permadeath, veterancy, and economy', () => {
  it('applies permadeath for wiped-out squads and preserves partial losses without free heal', () => {
    const initial = createInitialCampaign();
    const s1 = initial.roster[0];
    const s2 = initial.roster[1];
    const s3 = initial.roster[2];
    const stage = CAMPAIGN_STAGES[0];

    const summary: BattleSummary = {
      winner: 'player',
      elapsed: 30,
      timedOut: false,
      events: [],
      squadResults: [
        {
          id: s1.id,
          team: 'player',
          type: s1.type,
          initialTroops: s1.troops,
          survivingTroops: 0,
          casualties: s1.troops,
          kills: 2,
          damageDealt: 100,
          finalMoraleState: 'shattered',
        },
        {
          id: s2.id,
          team: 'player',
          type: s2.type,
          initialTroops: s2.troops,
          survivingTroops: 15,
          casualties: s2.troops - 15,
          kills: 10,
          damageDealt: 350,
          finalMoraleState: 'steady',
        },
        {
          id: s3.id,
          team: 'player',
          type: s3.type,
          initialTroops: s3.troops,
          survivingTroops: s3.troops,
          casualties: 0,
          kills: 6,
          damageDealt: 200,
          finalMoraleState: 'steady',
        },
      ],
    };

    const { nextState, report } = applyBattleSettlement(initial, stage.id, summary);

    expect(report.destroyedSquadIds).toEqual([s1.id]);
    expect(nextState.roster.find((s) => s.id === s1.id)).toBeUndefined();
    const survivingS2 = nextState.roster.find((s) => s.id === s2.id)!;
    expect(survivingS2.troops).toBe(15); // no free heal
    expect(report.goldEarned).toBe(stage.winGold);
    expect(nextState.gold).toBe(initial.gold + stage.winGold);
  });

  it('replenishes missing soldiers for gold and levels up surviving veterans', () => {
    const initial = createInitialCampaign();
    const stage = CAMPAIGN_STAGES[0];
    const target = initial.roster[0];

    const summary: BattleSummary = {
      winner: 'player',
      elapsed: 40,
      timedOut: false,
      events: [],
      squadResults: initial.roster.map((s, idx) => ({
        id: s.id,
        team: 'player' as const,
        type: s.type,
        initialTroops: s.troops,
        survivingTroops: idx === 0 ? s.troops - 10 : s.troops,
        casualties: idx === 0 ? 10 : 0,
        kills: idx === 0 ? 15 : 3,
        damageDealt: 400,
        finalMoraleState: 'steady' as const,
      })),
    };

    const { nextState, report } = applyBattleSettlement(initial, stage.id, summary);
    expect(report.leveledUpSquadIds).toContain(target.id);
    const vet = nextState.roster.find((s) => s.id === target.id)!;
    expect(vet.level).toBeGreaterThan(1);

    const cost = getReplenishCost(vet);
    expect(cost).toBeGreaterThan(0);
    const replenished = replenishSquad(nextState, vet.id);
    expect(replenished.roster.find((s) => s.id === vet.id)!.troops).toBe(vet.maxTroops);
    expect(replenished.gold).toBe(nextState.gold - cost);
  });

  it('awards less gold on defeat and reduced gold on replaying a cleared stage', () => {
    const initial = createInitialCampaign();
    const stage = CAMPAIGN_STAGES[0];

    const loseSummary: BattleSummary = {
      winner: 'enemy',
      elapsed: 25,
      timedOut: false,
      events: [],
      squadResults: initial.roster.map((s) => ({
        id: s.id,
        team: 'player' as const,
        type: s.type,
        initialTroops: s.troops,
        survivingTroops: 5,
        casualties: s.troops - 5,
        kills: 1,
        damageDealt: 50,
        finalMoraleState: 'routing' as const,
      })),
    };
    const { report: loseReport } = applyBattleSettlement(initial, stage.id, loseSummary);
    expect(loseReport.goldEarned).toBe(stage.loseGold);
    expect(stage.loseGold).toBeLessThan(stage.winGold);

    const winSummary: BattleSummary = { ...loseSummary, winner: 'player' };
    const firstWin = applyBattleSettlement(initial, stage.id, winSummary);
    const replayWin = applyBattleSettlement(firstWin.nextState, stage.id, winSummary);
    expect(replayWin.report.goldEarned).toBe(Math.round(stage.winGold * 0.6));
  });

  it('enforces MAX_ROSTER_SIZE (8) and gold affordability on recruit', () => {
    let state = { ...createInitialCampaign(), gold: 2000 };
    for (let i = 0; i < 10; i++) {
      state = recruitSquad(state, 'infantry');
    }
    expect(state.roster.length).toBe(MAX_ROSTER_SIZE);

    const broke = { ...createInitialCampaign(), gold: 10 };
    const afterBrokeRecruit = recruitSquad(broke, 'heavy_infantry');
    expect(afterBrokeRecruit.roster.length).toBe(broke.roster.length);
  });

  it('detects bankruptcy when roster is empty and gold cannot buy cheapest unit', () => {
    const cheapest = Math.min(...Object.values(UNIT_STATS).map((u) => u.cost));
    const bankrupt = { ...createInitialCampaign(), roster: [], gold: cheapest - 1 };
    const recoverable = { ...createInitialCampaign(), roster: [], gold: cheapest };

    expect(isCampaignBankrupt(bankrupt)).toBe(true);
    expect(isCampaignBankrupt(recoverable)).toBe(false);
  });

  it('falls back to fresh campaign when storage contains corrupted JSON', () => {
    const memory = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
      removeItem: (k: string) => void memory.delete(k),
    };

    mockStorage.setItem('arrow_banner_campaign_v1', '{not valid json');
    const recovered = loadCampaign(mockStorage);
    expect(recovered.roster.length).toBe(3);

    saveCampaign({ ...recovered, gold: 777 }, mockStorage);
    const reloaded = loadCampaign(mockStorage);
    expect(reloaded.gold).toBe(777);

    // Missing battlesFought/victories or malformed roster entries must also fall back safely
    mockStorage.setItem(
      'arrow_banner_campaign_v1',
      JSON.stringify({ gold: 100, roster: [null, { id: 'x', type: 'unknown_type' }], clearedStageIds: [], nextSquadSeq: 2 }),
    );
    const sanitized = loadCampaign(mockStorage);
    expect(sanitized.roster.length).toBe(3);
    expect(sanitized.battlesFought).toBe(0);
    expect(sanitized.victories).toBe(0);
  });
});
