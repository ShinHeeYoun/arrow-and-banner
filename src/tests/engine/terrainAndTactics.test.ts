import { describe, it, expect } from 'vitest';
import { getFormationCombatModifiers, getTerrainModifiers } from '../../engine/terrain';
import { createBattle, stepBattle } from '../../engine/simulation';
import { UNIT_STATS } from '../../engine/constants';

describe('terrain, formation combat stats, and startDelay', () => {
  it('applies hill defense/charge bonus and forest cavalry penalty', () => {
    const zones = [
      { id: 'h1', kind: 'hill' as const, x: 500, y: 500, rx: 100, ry: 100, label: '언덕' },
      { id: 'f1', kind: 'forest' as const, x: 900, y: 500, rx: 100, ry: 100, label: '숲' },
    ];
    const onHill = getTerrainModifiers({ x: 500, y: 500 }, 'heavy_infantry', zones);
    expect(onHill.inHill).toBe(true);
    expect(onHill.defenseMult).toBeGreaterThan(1.1);

    const cavInForest = getTerrainModifiers({ x: 900, y: 500 }, 'cavalry', zones);
    expect(cavInForest.inForest).toBe(true);
    expect(cavInForest.speedMult).toBeLessThan(0.8);
    expect(cavInForest.chargeMult).toBeLessThan(0.65);
  });

  it('gives wide lines higher attack and deep columns higher charge resistance', () => {
    const wide = getFormationCombatModifiers('heavy_infantry', 100, 20); // 20x5
    const deep = getFormationCombatModifiers('heavy_infantry', 100, 5); // 5x20

    expect(wide.attackMult).toBeGreaterThan(deep.attackMult);
    expect(deep.chargeResistMult).toBeGreaterThan(wide.chargeResistMult);
    expect(deep.flankMoraleMult).toBeLessThan(wide.flankMoraleMult);
  });

  it('holds squad movement until startDelay seconds elapse', () => {
    const stats = UNIT_STATS.cavalry;
    const state = createBattle({
      seed: 1,
      playerSquads: [
        {
          id: 'p1',
          name: 'p1',
          team: 'player',
          type: 'cavalry',
          position: { x: 400, y: 800 },
          facing: -Math.PI / 2,
          troops: stats.maxTroops,
          maxTroops: stats.maxTroops,
          level: 1,
          order: {
            waypoints: [{ x: 400, y: 400 }],
            pathMode: 'follow_path',
            postPathMode: 'auto_engage',
            startDelay: 5,
          },
        },
      ],
      enemySquads: [
        {
          id: 'e1',
          name: 'e1',
          team: 'enemy',
          type: 'heavy_infantry',
          position: { x: 1200, y: 200 },
          facing: Math.PI / 2,
          troops: 100,
          maxTroops: 100,
          level: 1,
          order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold' },
        },
      ],
    });

    // Advance 3 seconds (< 5s startDelay) -> must remain stationary
    for (let i = 0; i < 30; i++) stepBattle(state, 0.1);
    const p1 = state.squads.find((s) => s.id === 'p1')!;
    expect(p1.position.y).toBeCloseTo(800, 1);

    // Advance 4 more seconds (elapsed = 7s > 5s) -> must now march north
    for (let i = 0; i < 40; i++) stepBattle(state, 0.1);
    expect(p1.position.y).toBeLessThan(740);
  });
});
