import { describe, it, expect } from 'vitest';
import {
  computeFormationSlots,
  createSoldierVisualManager,
  syncAndStepSoldiers,
  triggerChargeImpact,
} from '../../renderer/soldierVisuals';

describe('soldierVisuals individual soldier clusters', () => {
  it('generates distinct formation slots matching unit troop count', () => {
    const heavySlots = computeFormationSlots('heavy_infantry', 100);
    const cavSlots = computeFormationSlots('cavalry', 80);
    expect(heavySlots).toHaveLength(100);
    expect(cavSlots).toHaveLength(80);
    // Cavalry wedge front rider leads the rest along +x
    expect(cavSlots[0].x).toBeGreaterThan(cavSlots[cavSlots.length - 1].x);
  });

  it('supports custom formationCols for wide line (횡대) vs deep column (종대)', () => {
    const wideLine = computeFormationSlots('heavy_infantry', 100, 20); // 20x5 횡대
    const deepCol = computeFormationSlots('heavy_infantry', 100, 5); // 5x20 종대

    const wideSpreadY = Math.max(...wideLine.map((p) => p.y)) - Math.min(...wideLine.map((p) => p.y));
    const wideDepthX = Math.max(...wideLine.map((p) => p.x)) - Math.min(...wideLine.map((p) => p.x));
    const deepSpreadY = Math.max(...deepCol.map((p) => p.y)) - Math.min(...deepCol.map((p) => p.y));
    const deepDepthX = Math.max(...deepCol.map((p) => p.x)) - Math.min(...deepCol.map((p) => p.x));

    expect(wideSpreadY).toBeGreaterThan(deepSpreadY * 3);
    expect(deepDepthX).toBeGreaterThan(wideDepthX * 3);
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

  it('applies physical knockback velocity and screen shake on cavalry charge impact', () => {
    const mgr = createSoldierVisualManager();
    syncAndStepSoldiers(
      mgr,
      [
        {
          id: 'def',
          team: 'enemy',
          type: 'infantry',
          position: { x: 600, y: 400 },
          facing: Math.PI / 2,
          troops: 100,
          maxTroops: 100,
          moraleState: 'steady',
          engagedTargetId: null,
          isMoving: false,
          exitedArena: false,
        },
      ],
      0.016,
      true,
    );

    triggerChargeImpact(mgr, { x: 600, y: 460 }, 'def', 1.2);

    expect(mgr.shakeIntensity).toBeGreaterThan(5);
    const knocked = mgr.squads.get('def')!.filter((a) => a.knockbackTimer > 0);
    expect(knocked.length).toBeGreaterThan(10);
    expect(mgr.particles.length).toBeGreaterThan(5);
  });
});
