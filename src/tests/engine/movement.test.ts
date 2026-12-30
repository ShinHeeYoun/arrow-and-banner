import { describe, it, expect } from 'vitest';
import { UNIT_STATS } from '../../engine/constants';
import { createPrng } from '../../engine/prng';
import { BattleState, SquadOrder, SquadState, UnitType } from '../../engine/types';
import { stepMovement } from '../../engine/movement';

function makeSquad(
  id: string,
  team: 'player' | 'enemy',
  type: UnitType,
  x: number,
  y: number,
  order: SquadOrder,
  overrides: Partial<SquadState> = {},
): SquadState {
  const stats = UNIT_STATS[type];
  return {
    id,
    name: id,
    team,
    type,
    position: { x, y },
    velocity: { x: 0, y: 0 },
    facing: team === 'player' ? 0 : Math.PI,
    radius: stats.radius,
    troops: stats.maxTroops,
    maxTroops: stats.maxTroops,
    currentTroopHp: stats.hpPerTroop,
    totalHp: stats.maxTroops * stats.hpPerTroop,
    level: 1,
    traits: [],
    order,
    currentWaypointIndex: 0,
    isMoving: false,
    engagedTargetId: null,
    engagedCount: 0,
    stamina: 100,
    fatigueState: 'fresh',
    morale: stats.baseMorale,
    maxMorale: stats.baseMorale,
    moraleState: 'steady',
    rallyCount: 0,
    exitedArena: false,
    chargeCooldown: 0,
    lastChargeImpactTime: -10,
    recentCasualties: 0,
    flankedThisTick: false,
    rearedThisTick: false,
    chargeShockThisTick: 0,
    kills: 0,
    damageDealt: 0,
    initialTroops: stats.maxTroops,
    soldiers: [],
    ...overrides,
  };
}

function makeState(squads: SquadState[]): BattleState {
  return {
    seed: 1,
    rng: createPrng(1),
    elapsed: 0,
    maxSeconds: 120,
    squads,
    terrains: [],
    initialPower: { player: 20, enemy: 20 },
    armyLossesTriggered: { player: false, enemy: false },
    winner: null,
    timedOut: false,
    events: [],
  };
}

describe('stepMovement', () => {
  it('follow_path ignores enemy in sight range and continues along waypoints', () => {
    const cav = makeSquad('p1', 'player', 'cavalry', 200, 300, {
      waypoints: [{ x: 200, y: 100 }],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    // Enemy is 100px to the right (inside sightRange 170, outside contact ~50)
    const enemy = makeSquad('e1', 'enemy', 'infantry', 300, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    const state = makeState([cav, enemy]);

    stepMovement(state, 0.5);

    expect(cav.position.y).toBeLessThan(280); // moved north along waypoint
    expect(Math.abs(cav.position.x - 200)).toBeLessThan(5); // did not divert east
  });

  it('engage_on_sight diverts off waypoint to intercept enemy in sight range', () => {
    const inf = makeSquad('p1', 'player', 'infantry', 200, 300, {
      waypoints: [{ x: 200, y: 100 }],
      pathMode: 'engage_on_sight',
      postPathMode: 'hold',
    });
    const enemy = makeSquad('e1', 'enemy', 'infantry', 300, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    const state = makeState([inf, enemy]);

    stepMovement(state, 0.5);

    expect(inf.position.x).toBeGreaterThan(215); // diverted east toward enemy
  });

  it('hold stays stationary when no waypoints are assigned', () => {
    const heavy = makeSquad('p1', 'player', 'heavy_infantry', 200, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    const enemy = makeSquad('e1', 'enemy', 'infantry', 500, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    const state = makeState([heavy, enemy]);

    stepMovement(state, 1.0);

    expect(heavy.position.x).toBeCloseTo(200, 1);
    expect(heavy.position.y).toBeCloseTo(300, 1);
    expect(heavy.isMoving).toBe(false);
  });

  it('auto_engage advances toward nearest active enemy when no waypoints exist', () => {
    const inf = makeSquad('p1', 'player', 'infantry', 200, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'auto_engage',
    });
    const enemy = makeSquad('e1', 'enemy', 'infantry', 500, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    const state = makeState([inf, enemy]);

    stepMovement(state, 0.5);

    expect(inf.position.x).toBeGreaterThan(215);
    expect(inf.isMoving).toBe(true);
  });

  it('routing squad flees away from nearest enemy', () => {
    const routed = makeSquad(
      'p1',
      'player',
      'infantry',
      400,
      300,
      { waypoints: [{ x: 700, y: 300 }], pathMode: 'follow_path', postPathMode: 'auto_engage' },
      { moraleState: 'routing', morale: 5 },
    );
    const enemy = makeSquad('e1', 'enemy', 'infantry', 460, 300, {
      waypoints: [],
      pathMode: 'follow_path',
      postPathMode: 'hold',
    });
    const state = makeState([routed, enemy]);

    stepMovement(state, 0.5);

    expect(routed.position.x).toBeLessThan(380); // fled west, away from enemy at x=460
  });

  it('opposing squads marching head-on reliably enter melee engagement instead of stalling on separation', () => {
    const p1 = makeSquad('p1', 'player', 'infantry', 600, 500, {
      waypoints: [{ x: 600, y: 200 }],
      pathMode: 'engage_on_sight',
      postPathMode: 'auto_engage',
    });
    const e1 = makeSquad('e1', 'enemy', 'infantry', 600, 380, {
      waypoints: [{ x: 600, y: 700 }],
      pathMode: 'engage_on_sight',
      postPathMode: 'auto_engage',
    });
    const state = makeState([p1, e1]);

    for (let i = 0; i < 90; i++) {
      stepMovement(state, 1 / 30);
    }

    expect(p1.engagedTargetId).toBe('e1');
    expect(e1.engagedTargetId).toBe('p1');
  });
});
