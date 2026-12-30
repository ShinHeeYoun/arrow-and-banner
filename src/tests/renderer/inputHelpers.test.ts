import { describe, it, expect } from 'vitest';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../../engine/constants';
import {
  PLAYER_DEPLOY_MIN_Y,
  canMutateOrders,
  clampToDeployZone,
  estimatePathEtaSeconds,
  hasExceededDragThreshold,
  hitTestSquad,
  predictSquadPositionAtTime,
  selectSquadsInBox,
  simplifyWaypoints,
} from '../../renderer/inputHelpers';

describe('renderer input helpers', () => {
  it('collapses jittery <12px drag points and ignores sub-threshold taps', () => {
    // Sub-threshold tap / micro drag
    const tap = simplifyWaypoints([
      { x: 100, y: 100 },
      { x: 103, y: 102 },
      { x: 105, y: 104 },
    ]);
    expect(tap).toEqual([]);

    // Valid drag with dense intermediate points
    const drag = simplifyWaypoints([
      { x: 100, y: 100 },
      { x: 104, y: 100 },
      { x: 109, y: 100 },
      { x: 140, y: 100 },
      { x: 145, y: 102 },
      { x: 200, y: 140 },
    ]);
    expect(drag.length).toBeLessThanOrEqual(3);
    expect(drag[drag.length - 1]).toEqual({ x: 200, y: 140 });
  });

  it('clamps squad deployment coordinates within bottom player deploy zone', () => {
    const clampedTop = clampToDeployZone({ x: 900, y: 100 }, 22);
    expect(clampedTop.x).toBe(900);
    expect(clampedTop.y).toBe(PLAYER_DEPLOY_MIN_Y + 22);

    const clampedOut = clampToDeployZone({ x: ARENA_WIDTH + 50, y: ARENA_HEIGHT + 100 }, 22);
    expect(clampedOut.x).toBe(ARENA_WIDTH - 22);
    expect(clampedOut.y).toBe(ARENA_HEIGHT - 22);
  });

  it('locks order mutations once battle starts or ends', () => {
    expect(canMutateOrders('prep')).toBe(true);
    expect(canMutateOrders('battle')).toBe(false);
    expect(canMutateOrders('ended')).toBe(false);
  });

  it('finds clicked squad within radius', () => {
    const squads = [
      { id: 'a', position: { x: 100, y: 100 }, radius: 22 },
      { id: 'b', position: { x: 200, y: 200 }, radius: 22 },
    ];
    expect(hitTestSquad({ x: 110, y: 105 }, squads)).toBe('a');
    expect(hitTestSquad({ x: 300, y: 300 }, squads)).toBeNull();
  });

  it('requires real pointer drag distance from pointer-down before creating arrow', () => {
    // Clicking near squad edge without dragging must not pass threshold
    expect(hasExceededDragThreshold({ x: 124, y: 100 }, { x: 125, y: 101 })).toBe(false);
    // Dragging >= 14px from pointer-down passes threshold
    expect(hasExceededDragThreshold({ x: 124, y: 100 }, { x: 145, y: 100 })).toBe(true);
  });

  it('returns empty waypoints for an out-and-back drag that ends at the start point', () => {
    const outAndBack = simplifyWaypoints([
      { x: 100, y: 100 },
      { x: 122, y: 100 },
      { x: 102, y: 101 },
    ]);
    expect(outAndBack).toEqual([]);
  });

  it('selects all squads inside a marquee drag box regardless of drag direction', () => {
    const squads = [
      { id: 'a', position: { x: 200, y: 700 } },
      { id: 'b', position: { x: 350, y: 750 } },
      { id: 'c', position: { x: 800, y: 750 } },
    ];
    const hits = selectSquadsInBox({ start: { x: 400, y: 800 }, end: { x: 150, y: 650 } }, squads);
    expect(hits).toEqual(['a', 'b']);
  });

  it('computes arrow ETA from path length, unit speed, and startDelay', () => {
    // Cavalry speed = 68, distance = 680 -> 10s + 5s delay = 15s
    const eta = estimatePathEtaSeconds({ x: 200, y: 800 }, [{ x: 200, y: 120 }], 'cavalry', 5);
    expect(eta).toBe(15);
  });

  it('predicts ghost position along waypoints while respecting startDelay', () => {
    const sq = {
      id: 'c1',
      name: 'c1',
      team: 'player' as const,
      type: 'cavalry' as const,
      position: { x: 400, y: 800 },
      facing: -Math.PI / 2,
      troops: 80,
      maxTroops: 80,
      level: 1,
      order: {
        waypoints: [{ x: 400, y: 120 }],
        pathMode: 'follow_path' as const,
        postPathMode: 'hold' as const,
        startDelay: 5,
      },
    };
    const at3s = predictSquadPositionAtTime(sq, 3);
    expect(at3s.waiting).toBe(true);
    expect(at3s.position.y).toBe(800);

    // At 10s (5s moving at speed 68 = 340px north -> y = 460)
    const at10s = predictSquadPositionAtTime(sq, 10);
    expect(at10s.waiting).toBe(false);
    expect(at10s.position.y).toBeCloseTo(460, 1);
  });
});
