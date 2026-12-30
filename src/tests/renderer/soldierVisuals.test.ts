import { describe, it, expect } from 'vitest';
import {
  computeFormationSlots,
  createSoldierVisualManager,
  syncAndStepSoldiers,
} from '../../renderer/soldierVisuals';

describe('soldierVisuals individual soldier clusters', () => {
  it('generates distinct formation slots matching unit troop count', () => {
    const heavySlots = computeFormationSlots('heavy_infantry', 20);
    const cavSlots = computeFormationSlots('cavalry', 12);
    expect(heavySlots).toHaveLength(20);
    expect(cavSlots).toHaveLength(12);
    // Cavalry wedge front rider leads the rest along +x
    expect(cavSlots[0].x).toBeGreaterThan(cavSlots[cavSlots.length - 1].x);
  });

  it('spawns individual soldiers and kills them as squad.troops drops', () => {
    const mgr = createSoldierVisualManager();
    syncAndStepSoldiers(
      mgr,
      [
        {
          id: 's1',
          team: 'player',
          type: 'heavy_infantry',
          position: { x: 600, y: 650 },
          facing: -Math.PI / 2,
          troops: 20,
          maxTroops: 20,
          moraleState: 'steady',
          engagedTargetId: null,
          isMoving: false,
          exitedArena: false,
        },
      ],
      0.016,
      true,
    );

    const agents = mgr.squads.get('s1')!;
    expect(agents).toHaveLength(20);
    expect(agents.filter((a) => a.alive)).toHaveLength(20);

    // Drop troops to 14 -> exactly 14 living and 6 fallen marks
    syncAndStepSoldiers(
      mgr,
      [
        {
          id: 's1',
          team: 'player',
          type: 'heavy_infantry',
          position: { x: 600, y: 600 },
          facing: -Math.PI / 2,
          troops: 14,
          maxTroops: 20,
          moraleState: 'steady',
          engagedTargetId: null,
          isMoving: true,
          exitedArena: false,
        },
      ],
      0.1,
      false,
    );

    expect(agents.filter((a) => a.alive)).toHaveLength(14);
    expect(agents.filter((a) => !a.alive)).toHaveLength(6);
  });
});
