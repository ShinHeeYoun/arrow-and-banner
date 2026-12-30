import { describe, it, expect } from 'vitest';
import { UNIT_STATS } from '../../engine/constants';
import { BattleConfig, SquadSetup } from '../../engine/types';
import { generateEnemyOrders } from '../../engine/ai';
import { updateMorale } from '../../engine/morale';
import { createBattle, runBattleToCompletion, stepBattle } from '../../engine/simulation';

function setupSquad(
  id: string,
  team: 'player' | 'enemy',
  type: 'heavy_infantry' | 'infantry' | 'cavalry',
  x: number,
  y: number,
  overrides: Partial<SquadSetup> = {},
): SquadSetup {
  const stats = UNIT_STATS[type];
  return {
    id,
    name: id,
    team,
    type,
    position: { x, y },
    facing: team === 'player' ? 0 : Math.PI,
    troops: stats.maxTroops,
    maxTroops: stats.maxTroops,
    level: 1,
    order: {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'auto_engage',
    },
    ...overrides,
  };
}

describe('Total War morale, AI, and deterministic simulation', () => {
  it('produces identical BattleSummary for identical config and seed', () => {
    const config: BattleConfig = {
      seed: 2026,
      playerSquads: [
        setupSquad('p1', 'player', 'heavy_infantry', 220, 320, {
          order: { waypoints: [{ x: 460, y: 320 }], pathMode: 'engage_on_sight', postPathMode: 'auto_engage' },
        }),
        setupSquad('p2', 'player', 'cavalry', 200, 140, {
          order: {
            waypoints: [
              { x: 650, y: 120 },
              { x: 680, y: 320 },
            ],
            pathMode: 'follow_path',
            postPathMode: 'auto_engage',
          },
        }),
      ],
      enemySquads: [
        setupSquad('e1', 'enemy', 'infantry', 650, 320),
        setupSquad('e2', 'enemy', 'infantry', 650, 420),
      ],
    };

    const runA = runBattleToCompletion(config);
    const runB = runBattleToCompletion(config);

    expect(runA).toEqual(runB);
    expect(['player', 'enemy']).toContain(runA.winner);
  });

  it('triggers routing under heavy flank/rear charge shock', () => {
    const state = createBattle({
      seed: 10,
      playerSquads: [setupSquad('p1', 'player', 'cavalry', 200, 300)],
      enemySquads: [setupSquad('e1', 'enemy', 'infantry', 500, 300)],
    });
    const enemy = state.squads.find((s) => s.id === 'e1')!;
    enemy.morale = 25;
    enemy.rearedThisTick = true;
    enemy.chargeShockThisTick = 30;
    enemy.recentCasualties = 35;

    updateMorale(state, 1.0);

    expect(enemy.moraleState === 'routing' || enemy.moraleState === 'shattered').toBe(true);
  });

  it('rallies a safe routing squad up to maxRallies then shatters on subsequent rout', () => {
    const state = createBattle({
      seed: 11,
      playerSquads: [setupSquad('p1', 'player', 'infantry', 100, 300)],
      enemySquads: [setupSquad('e1', 'enemy', 'infantry', 900, 300)],
    });
    const p1 = state.squads.find((s) => s.id === 'p1')!;
    p1.moraleState = 'routing';
    p1.morale = 30;
    p1.rallyCount = 0;

    // Far from enemy (800px > 140px), morale recovers until rally
    for (let i = 0; i < 40; i++) {
      updateMorale(state, 0.2);
      if ((p1.moraleState as string) === 'steady') break;
    }
    expect(p1.moraleState).toBe('steady');
    expect(p1.rallyCount).toBe(1);

    // Exhaust rally limit and force another rout -> must shatter
    p1.rallyCount = 2;
    p1.morale = 5;
    p1.rearedThisTick = true;
    p1.recentCasualties = 45;
    updateMorale(state, 1.0);

    expect(p1.moraleState).toBe('shattered');
  });

  it('triggers Army Losses when >=75% of army power is lost or routing', () => {
    const state = createBattle({
      seed: 12,
      playerSquads: [setupSquad('p1', 'player', 'heavy_infantry', 200, 300)],
      enemySquads: [
        setupSquad('e1', 'enemy', 'infantry', 600, 200),
        setupSquad('e2', 'enemy', 'infantry', 600, 300),
        setupSquad('e3', 'enemy', 'infantry', 600, 400),
        setupSquad('e4', 'enemy', 'infantry', 600, 500),
      ],
    });
    // 3 of 4 enemy squads shattered (75% lost)
    for (const id of ['e1', 'e2', 'e3']) {
      const s = state.squads.find((x) => x.id === id)!;
      s.moraleState = 'shattered';
      s.morale = 0;
    }
    const survivor = state.squads.find((s) => s.id === 'e4')!;
    survivor.morale = 35;

    for (let i = 0; i < 20; i++) {
      stepBattle(state, 0.25);
      if (state.winner) break;
    }

    expect(state.armyLossesTriggered.enemy).toBe(true);
    expect(state.winner).toBe('player');
  });

  it('terminates cleanly at maxSeconds when both sides hold position (stalemate safety)', () => {
    const config: BattleConfig = {
      seed: 55,
      maxSeconds: 10,
      playerSquads: [
        setupSquad('p1', 'player', 'heavy_infantry', 150, 300, {
          order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold' },
        }),
      ],
      enemySquads: [
        setupSquad('e1', 'enemy', 'heavy_infantry', 850, 300, {
          order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold' },
        }),
      ],
    };

    const summary = runBattleToCompletion(config, 10);
    expect(summary.timedOut).toBe(true);
    expect(summary.elapsed).toBeGreaterThanOrEqual(10);
    expect(['player', 'enemy']).toContain(summary.winner);
  });

  it('generateEnemyOrders creates flank waypoints for cavalry and advance orders for infantry', () => {
    const players = [setupSquad('p1', 'player', 'heavy_infantry', 220, 320)];
    const enemies = [
      setupSquad('e_heavy', 'enemy', 'heavy_infantry', 760, 320),
      setupSquad('e_cav', 'enemy', 'cavalry', 780, 120),
    ];

    const orders = generateEnemyOrders(enemies, players);

    expect(orders['e_cav'].pathMode).toBe('follow_path');
    expect(orders['e_cav'].waypoints.length).toBeGreaterThanOrEqual(2);
    expect(orders['e_heavy'].postPathMode).toBe('auto_engage');
  });

  it('collapses even Lv.5 heavy infantry under proportional Army Losses penalty', () => {
    const state = createBattle({
      seed: 33,
      playerSquads: [setupSquad('p1', 'player', 'heavy_infantry', 200, 300, { level: 5 })],
      enemySquads: [
        setupSquad('e1', 'enemy', 'heavy_infantry', 600, 150, { level: 5 }),
        setupSquad('e2', 'enemy', 'heavy_infantry', 600, 260, { level: 5 }),
        setupSquad('e3', 'enemy', 'heavy_infantry', 600, 370, { level: 5 }),
        setupSquad('e4', 'enemy', 'heavy_infantry', 600, 480, { level: 5 }),
      ],
    });
    for (const id of ['e1', 'e2', 'e3']) {
      const s = state.squads.find((x) => x.id === id)!;
      s.moraleState = 'shattered';
      s.morale = 0;
    }
    const holdout = state.squads.find((s) => s.id === 'e4')!;
    holdout.morale = 40;

    for (let i = 0; i < 20; i++) {
      stepBattle(state, 0.25);
      if (state.winner) break;
    }

    expect(state.armyLossesTriggered.enemy).toBe(true);
    expect(holdout.moraleState === 'routing' || holdout.moraleState === 'shattered').toBe(true);
  });

  it('marks timedOut as false when victory happens by morale collapse', () => {
    const state = createBattle({
      seed: 44,
      maxSeconds: 10,
      playerSquads: [setupSquad('p1', 'player', 'heavy_infantry', 200, 300)],
      enemySquads: [setupSquad('e1', 'enemy', 'infantry', 600, 300)],
    });
    // Force morale collapse right at the final tick
    state.elapsed = 10.0;
    const e1 = state.squads.find((s) => s.id === 'e1')!;
    e1.moraleState = 'shattered';
    e1.morale = 0;

    stepBattle(state, 0.033);
    expect(state.winner).toBe('player');
    expect(state.timedOut).toBe(false);
  });
});
