import { describe, it, expect } from 'vitest';
import { UNIT_STATS } from '../../engine/constants';
import { createPrng } from '../../engine/prng';
import { BattleState, SquadState, UnitType } from '../../engine/types';
import { classifyAttackArc, resolveCombatTick } from '../../engine/combat';
import { getFatigueState, updateFatigue } from '../../engine/fatigue';

function makeSquad(
  id: string,
  team: 'player' | 'enemy',
  type: UnitType,
  x: number,
  y: number,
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
    order: { waypoints: [], pathMode: 'follow_path', postPathMode: 'hold' },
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

function makeBattle(squads: SquadState[], seed = 7): BattleState {
  return {
    seed,
    rng: createPrng(seed),
    elapsed: 1,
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

describe('classifyAttackArc', () => {
  it('classifies front, flank, and rear relative to defender facing', () => {
    const defenderPos = { x: 100, y: 100 };
    const facingEast = 0; // looking toward +x

    expect(classifyAttackArc({ x: 150, y: 100 }, defenderPos, facingEast)).toBe('front');
    expect(classifyAttackArc({ x: 100, y: 150 }, defenderPos, facingEast)).toBe('flank');
    expect(classifyAttackArc({ x: 50, y: 100 }, defenderPos, facingEast)).toBe('rear');
  });
});

describe('directional combat & cavalry charge', () => {
  it('rear attack deals more damage than frontal attack', () => {
    const frontAttacker = makeSquad('a1', 'player', 'infantry', 140, 100, { engagedTargetId: 'd1' });
    const frontDefender = makeSquad('d1', 'enemy', 'heavy_infantry', 100, 100, { facing: 0 });
    const frontBattle = makeBattle([frontAttacker, frontDefender], 99);
    resolveCombatTick(frontBattle, 1.0, frontBattle.rng);

    const rearAttacker = makeSquad('a2', 'player', 'infantry', 60, 100, { engagedTargetId: 'd2' });
    const rearDefender = makeSquad('d2', 'enemy', 'heavy_infantry', 100, 100, { facing: 0 });
    const rearBattle = makeBattle([rearAttacker, rearDefender], 99);
    resolveCombatTick(rearBattle, 1.0, rearBattle.rng);

    expect(rearAttacker.damageDealt).toBeGreaterThan(frontAttacker.damageDealt * 1.3);
    expect(rearDefender.rearedThisTick).toBe(true);
  });

  it('cavalry rear charge deals burst damage and charge shock, while frontal charge into braced heavy infantry recoils', () => {
    // Rear charge
    const cavRear = makeSquad('c1', 'player', 'cavalry', 60, 100, {
      engagedTargetId: 'h1',
      velocity: { x: 105, y: 0 },
    });
    const heavyRearTarget = makeSquad('h1', 'enemy', 'heavy_infantry', 100, 100, {
      facing: 0,
      isMoving: false,
    });
    const rearBattle = makeBattle([cavRear, heavyRearTarget], 11);
    resolveCombatTick(rearBattle, 0.5, rearBattle.rng);

    // Frontal charge into braced heavy infantry
    const cavFront = makeSquad('c2', 'player', 'cavalry', 140, 100, {
      engagedTargetId: 'h2',
      velocity: { x: -105, y: 0 },
    });
    const heavyBraced = makeSquad('h2', 'enemy', 'heavy_infantry', 100, 100, {
      facing: 0,
      isMoving: false,
    });
    const frontBattle = makeBattle([cavFront, heavyBraced], 11);
    resolveCombatTick(frontBattle, 0.5, frontBattle.rng);

    expect(heavyRearTarget.chargeShockThisTick).toBeGreaterThan(10);
    expect(cavRear.damageDealt).toBeGreaterThan(cavFront.damageDealt * 1.5);
    expect(cavFront.totalHp).toBeLessThan(cavRear.totalHp);
  });

  it('does NOT trigger braced anti-charge when heavy infantry is actively moving on contact', () => {
    const cav = makeSquad('c1', 'player', 'cavalry', 140, 100, {
      engagedTargetId: 'h1',
      velocity: { x: -105, y: 0 },
    });
    // Heavy infantry was marching forward (non-zero approach velocity even if isMoving was cleared on contact)
    const movingHeavy = makeSquad('h1', 'enemy', 'heavy_infantry', 100, 100, {
      facing: 0,
      isMoving: false,
      velocity: { x: 40, y: 0 },
    });
    const battle = makeBattle([cav, movingHeavy], 11);
    resolveCombatTick(battle, 0.5, battle.rng);

    expect(movingHeavy.chargeShockThisTick).toBeGreaterThan(0);
    expect(battle.events.some((e) => e.detail === 'braced_recoil')).toBe(false);
  });

  it('credits defender.damageDealt on braced anti-charge recoil', () => {
    const cav = makeSquad('c1', 'player', 'cavalry', 140, 100, {
      engagedTargetId: 'h1',
      velocity: { x: -105, y: 0 },
    });
    const heavyBraced = makeSquad('h1', 'enemy', 'heavy_infantry', 100, 100, {
      facing: 0,
      isMoving: false,
      velocity: { x: 0, y: 0 },
    });
    const battle = makeBattle([cav, heavyBraced], 11);
    resolveCombatTick(battle, 0.5, battle.rng);

    expect(heavyBraced.damageDealt).toBeGreaterThan(0);
  });

  it('inflicts pursuit casualties on colliding routing enemies without taking counter-damage', () => {
    const pursuer = makeSquad('c1', 'player', 'cavalry', 130, 100, {
      engagedTargetId: null,
      velocity: { x: 90, y: 0 },
    });
    const fleeing = makeSquad('e1', 'enemy', 'infantry', 100, 100, {
      moraleState: 'routing',
      morale: 5,
      troops: 10,
      totalHp: 120,
    });
    const initialPursuerHp = pursuer.totalHp;
    const battle = makeBattle([pursuer, fleeing], 15);

    resolveCombatTick(battle, 1.0, battle.rng);

    expect(fleeing.totalHp).toBeLessThan(120);
    expect(pursuer.totalHp).toBe(initialPursuerHp);
    expect(pursuer.damageDealt).toBeGreaterThan(0);
  });
});

describe('fatigue system', () => {
  it('heavy infantry loses stamina faster while moving than regular infantry', () => {
    const heavy = makeSquad('h1', 'player', 'heavy_infantry', 0, 0, { isMoving: true });
    const inf = makeSquad('i1', 'player', 'infantry', 0, 0, { isMoving: true });

    updateFatigue(heavy, 4);
    updateFatigue(inf, 4);

    expect(heavy.stamina).toBeLessThan(inf.stamina);
  });

  it('maps stamina thresholds to FatigueState and reduces exhausted damage', () => {
    expect(getFatigueState(80)).toBe('fresh');
    expect(getFatigueState(50)).toBe('winded');
    expect(getFatigueState(30)).toBe('tired');
    expect(getFatigueState(10)).toBe('exhausted');

    const freshA = makeSquad('a1', 'player', 'infantry', 140, 100, {
      engagedTargetId: 'd1',
      fatigueState: 'fresh',
    });
    const freshD = makeSquad('d1', 'enemy', 'infantry', 100, 100, { facing: 0 });
    const b1 = makeBattle([freshA, freshD], 5);
    resolveCombatTick(b1, 1.0, b1.rng);

    const tiredA = makeSquad('a2', 'player', 'infantry', 140, 100, {
      engagedTargetId: 'd2',
      fatigueState: 'exhausted',
    });
    const tiredD = makeSquad('d2', 'enemy', 'infantry', 100, 100, { facing: 0 });
    const b2 = makeBattle([tiredA, tiredD], 5);
    resolveCombatTick(b2, 1.0, b2.rng);

    expect(tiredA.damageDealt).toBeLessThan(freshA.damageDealt);
  });
});
