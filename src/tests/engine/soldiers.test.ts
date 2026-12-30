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
});
