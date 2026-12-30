import { describe, it, expect } from 'vitest';
import { createBattle, stepBattle } from '../../engine/simulation';

describe('authoritative individual soldier combat', () => {
  it('kills soldiers on the actual attacked flank rather than abstractly from index 0', () => {
    // Defender facing North (-PI/2) at (600, 500); Attacker strikes from East (right flank) at (660, 500)
    const state = createBattle({
      seed: 101,
      playerSquads: [
        {
          id: 'def',
          name: 'def',
          team: 'player',
          type: 'infantry',
          position: { x: 600, y: 500 },
          facing: -Math.PI / 2,
          troops: 120,
          maxTroops: 120,
          level: 1,
          order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold', formationCols: 12 },
        },
      ],
      enemySquads: [
        {
          id: 'atk',
          name: 'atk',
          team: 'enemy',
          type: 'infantry',
          position: { x: 665, y: 500 },
          facing: Math.PI,
          troops: 120,
          maxTroops: 120,
          level: 1,
          order: { waypoints: [], pathMode: 'engage_on_sight', postPathMode: 'auto_engage', formationCols: 12 },
        },
      ],
    });

    for (let i = 0; i < 240; i++) {
      stepBattle(state, 1 / 30);
    }

    const def = state.squads.find((s) => s.id === 'def')!;
    const fallen = def.soldiers.filter((s) => !s.alive);
    expect(fallen.length).toBeGreaterThan(0);

    // Average X of fallen soldiers must be on the EAST (right) side of defender center (> 600)
    const avgFallenX = fallen.reduce((acc, s) => acc + s.x, 0) / fallen.length;
    expect(avgFallenX).toBeGreaterThan(600);
  });

  it('pushes weaker infantry battle line backward via Mass Push when facing heavy infantry', () => {
    const state = createBattle({
      seed: 202,
      playerSquads: [
        {
          id: 'heavy',
          name: 'heavy',
          team: 'player',
          type: 'heavy_infantry',
          position: { x: 600, y: 500 },
          facing: -Math.PI / 2,
          troops: 100,
          maxTroops: 100,
          level: 1,
          order: { waypoints: [{ x: 600, y: 300 }], pathMode: 'engage_on_sight', postPathMode: 'auto_engage' },
        },
      ],
      enemySquads: [
        {
          id: 'light',
          name: 'light',
          team: 'enemy',
          type: 'infantry',
          position: { x: 600, y: 425 },
          facing: Math.PI / 2,
          troops: 120,
          maxTroops: 120,
          level: 1,
          order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold' },
        },
      ],
    });

    const initialLightY = 425;
    for (let i = 0; i < 180; i++) {
      stepBattle(state, 1 / 30);
    }
    const light = state.squads.find((s) => s.id === 'light')!;
    // Heavy infantry (mass 3.0) steadily pushes regular infantry (mass 1.6) north (smaller Y)
    expect(light.position.y).toBeLessThan(initialLightY - 12);
  });

  it('allows cavalry with a long follow_path arrow to break through thin infantry', () => {
    const state = createBattle({
      seed: 303,
      playerSquads: [
        {
          id: 'cav',
          name: 'cav',
          team: 'player',
          type: 'cavalry',
          position: { x: 600, y: 540 },
          facing: -Math.PI / 2,
          troops: 80,
          maxTroops: 80,
          level: 1,
          order: {
            waypoints: [{ x: 600, y: 180 }],
            pathMode: 'follow_path',
            postPathMode: 'hold',
          },
        },
      ],
      enemySquads: [
        {
          id: 'inf',
          name: 'inf',
          team: 'enemy',
          type: 'infantry',
          position: { x: 600, y: 440 },
          facing: Math.PI / 2,
          troops: 120,
          maxTroops: 120,
          level: 1,
          order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold', formationCols: 20 },
        },
      ],
    });

    for (let i = 0; i < 240; i++) {
      stepBattle(state, 1 / 30);
    }
    const cav = state.squads.find((s) => s.id === 'cav')!;
    // Cavalry broke through the infantry line at y=440 and pushed well north of it
    expect(cav.position.y).toBeLessThan(360);
  });
});
