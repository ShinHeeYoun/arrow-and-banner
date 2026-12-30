import { DEFAULT_MAX_SECONDS, LEVEL_BONUS_PER_LEVEL, TICK_DT, UNIT_STATS } from './constants';
import { resolveCombatTick } from './combat';
import { updateFatigue } from './fatigue';
import { updateMorale } from './morale';
import { isActiveCombatant, stepMovement } from './movement';
import { createPrng } from './prng';
import { createSquadSoldiers, stepIndividualSoldiers } from './soldiers';
import {
  BattleConfig,
  BattleState,
  BattleSummary,
  SquadSetup,
  SquadState,
  Team,
} from './types';

function hydrateSquad(setup: SquadSetup): SquadState {
  const stats = UNIT_STATS[setup.type];
  const traits = setup.traits ? [...setup.traits] : [];
  const ironWillBonus = traits.includes('iron_will') ? 14 : 0;
  const maxMorale = stats.baseMorale + (setup.level - 1) * LEVEL_BONUS_PER_LEVEL.moraleFlat + ironWillBonus;
  const troops = Math.max(0, Math.min(setup.maxTroops, setup.troops));
  return {
    id: setup.id,
    name: setup.name,
    team: setup.team,
    type: setup.type,
    position: { x: setup.position.x, y: setup.position.y },
    velocity: { x: 0, y: 0 },
    facing: setup.facing,
    radius: stats.radius,
    troops,
    maxTroops: setup.maxTroops,
    currentTroopHp: troops > 0 ? stats.hpPerTroop : 0,
    totalHp: troops * stats.hpPerTroop,
    level: setup.level,
    traits,
    order: {
      waypoints: setup.order.waypoints.map((p) => ({ x: p.x, y: p.y })),
      pathMode: setup.order.pathMode,
      postPathMode: setup.order.postPathMode,
      formationCols: setup.order.formationCols,
      startDelay: setup.order.startDelay,
    },
    currentWaypointIndex: 0,
    isMoving: false,
    engagedTargetId: null,
    engagedCount: 0,
    stamina: 100,
    fatigueState: 'fresh',
    morale: maxMorale,
    maxMorale,
    moraleState: troops > 0 ? 'steady' : 'shattered',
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
    initialTroops: troops,
    soldiers: createSquadSoldiers(
      setup.id,
      setup.team,
      setup.type,
      setup.position,
      setup.facing,
      troops,
      setup.maxTroops,
      setup.order.formationCols,
    ),
  };
}

export function createBattle(config: BattleConfig): BattleState {
  const squads: SquadState[] = [
    ...config.playerSquads.map(hydrateSquad),
    ...config.enemySquads.map(hydrateSquad),
  ];

  const initialPower: Record<Team, number> = { player: 0, enemy: 0 };
  for (const s of squads) {
    initialPower[s.team] += s.initialTroops;
  }

  return {
    seed: config.seed,
    rng: createPrng(config.seed),
    elapsed: 0,
    maxSeconds: config.maxSeconds ?? DEFAULT_MAX_SECONDS,
    squads,
    terrains: config.terrains ? config.terrains.map((t) => ({ ...t })) : [],
    initialPower,
    armyLossesTriggered: { player: false, enemy: false },
    winner: null,
    timedOut: false,
    events: [],
  };
}

function checkWinner(state: BattleState): { winner: Team | null; timedOut: boolean } {
  let playerActive = 0;
  let enemyActive = 0;
  for (const s of state.squads) {
    if (!isActiveCombatant(s)) continue;
    if (s.team === 'player') playerActive++;
    else enemyActive++;
  }

  if (playerActive === 0 && enemyActive === 0) return { winner: 'enemy', timedOut: false };
  if (playerActive === 0) return { winner: 'enemy', timedOut: false };
  if (enemyActive === 0) return { winner: 'player', timedOut: false };

  if (state.elapsed >= state.maxSeconds) {
    const playerTroops = state.squads
      .filter((s) => s.team === 'player' && isActiveCombatant(s))
      .reduce((acc, s) => acc + s.troops, 0);
    const enemyTroops = state.squads
      .filter((s) => s.team === 'enemy' && isActiveCombatant(s))
      .reduce((acc, s) => acc + s.troops, 0);
    const playerRatio = playerTroops / Math.max(1, state.initialPower.player);
    const enemyRatio = enemyTroops / Math.max(1, state.initialPower.enemy);
    return { winner: playerRatio > enemyRatio ? 'player' : 'enemy', timedOut: true };
  }

  return { winner: null, timedOut: false };
}

export function stepBattle(state: BattleState, dt = TICK_DT): BattleState {
  if (state.winner !== null) return state;

  state.elapsed += dt;
  stepMovement(state, dt);
  for (const s of state.squads) {
    updateFatigue(s, dt);
  }
  resolveCombatTick(state, dt, state.rng);
  stepIndividualSoldiers(state, dt);
  updateMorale(state, dt);
  const outcome = checkWinner(state);
  state.winner = outcome.winner;
  state.timedOut = outcome.timedOut;
  return state;
}

export function buildBattleSummary(state: BattleState): BattleSummary {
  const outcome = state.winner !== null ? { winner: state.winner, timedOut: state.timedOut } : checkWinner(state);
  const winner = outcome.winner ?? 'enemy';
  const timedOut = outcome.timedOut;
  return {
    winner,
    elapsed: state.elapsed,
    timedOut,
    squadResults: state.squads.map((s) => ({
      id: s.id,
      team: s.team,
      type: s.type,
      initialTroops: s.initialTroops,
      survivingTroops: s.troops,
      casualties: Math.max(0, s.initialTroops - s.troops),
      kills: s.kills,
      damageDealt: Math.round(s.damageDealt),
      finalMoraleState: s.moraleState,
    })),
    events: [...state.events],
  };
}

export function runBattleToCompletion(
  config: BattleConfig,
  maxSeconds = config.maxSeconds ?? DEFAULT_MAX_SECONDS,
): BattleSummary {
  const state = createBattle({ ...config, maxSeconds });
  while (state.winner === null) {
    stepBattle(state, TICK_DT);
  }
  return buildBattleSummary(state);
}
