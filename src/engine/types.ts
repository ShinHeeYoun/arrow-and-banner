export interface Vec2 {
  x: number;
  y: number;
}

export type UnitType = 'heavy_infantry' | 'infantry' | 'cavalry';
export type Team = 'player' | 'enemy';
export type PathMode = 'follow_path' | 'engage_on_sight';
export type PostPathMode = 'hold' | 'auto_engage';
export type MoraleState = 'steady' | 'wavering' | 'routing' | 'shattered';
export type FatigueState = 'fresh' | 'winded' | 'tired' | 'exhausted';
export type AttackArc = 'front' | 'flank' | 'rear';
export type VeteranTrait = 'iron_will' | 'shock_charge' | 'tireless' | 'shield_master';

export interface TerrainZone {
  id: string;
  kind: 'hill' | 'forest';
  x: number;
  y: number;
  rx: number;
  ry: number;
  label: string;
}

export interface SoldierEntity {
  id: number;
  squadId: string;
  team: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  inMelee: boolean;
  attackCooldown: number;
  slotLocalX: number;
  slotLocalY: number;
  phase: number;
  knockbackTimer: number;
}

export interface UnitStats {
  type: UnitType;
  label: string;
  shape: 'square' | 'circle' | 'triangle';
  maxTroops: number;
  hpPerTroop: number;
  attack: number;
  defense: number;
  speed: number;
  chargeBonus: number;
  baseMorale: number;
  radius: number;
  sightRange: number;
  moveFatigueRate: number;
  fightFatigueRate: number;
  cost: number;
  mass: number;
  antiChargeFront: boolean;
  description: string;
}

export interface SquadOrder {
  waypoints: Vec2[];
  pathMode: PathMode;
  postPathMode: PostPathMode;
  /** Number of soldiers per front rank (횡대 폭). Undefined or 0 uses unit default (cavalry wedge / infantry block). */
  formationCols?: number;
  /** Seconds to hold before starting arrow march (0, 5, 10, 15). */
  startDelay?: number;
}

export interface SquadSetup {
  id: string;
  name: string;
  team: Team;
  type: UnitType;
  position: Vec2;
  facing: number; // radians, 0 = right (+x)
  troops: number;
  maxTroops: number;
  level: number;
  traits?: VeteranTrait[];
  order: SquadOrder;
}

export interface SquadState {
  id: string;
  name: string;
  team: Team;
  type: UnitType;
  position: Vec2;
  velocity: Vec2;
  facing: number;
  radius: number;
  troops: number;
  maxTroops: number;
  currentTroopHp: number; // HP pool = (troops - 1) * hpPerTroop + currentTroopHp
  totalHp: number;
  level: number;
  traits: VeteranTrait[];
  order: SquadOrder;
  currentWaypointIndex: number;
  isMoving: boolean;
  engagedTargetId: string | null;
  engagedCount: number;
  stamina: number; // 0..100
  fatigueState: FatigueState;
  morale: number; // 0..100
  maxMorale: number;
  moraleState: MoraleState;
  rallyCount: number;
  exitedArena: boolean;
  chargeCooldown: number;
  lastChargeImpactTime: number;
  recentCasualties: number;
  flankedThisTick: boolean;
  rearedThisTick: boolean;
  chargeShockThisTick: number;
  kills: number;
  damageDealt: number;
  initialTroops: number;
  soldiers: SoldierEntity[];
}

export interface BattleConfig {
  seed: number;
  playerSquads: SquadSetup[];
  enemySquads: SquadSetup[];
  terrains?: TerrainZone[];
  maxSeconds?: number;
}

export interface BattleEvent {
  time: number;
  type: 'charge' | 'rout' | 'rally' | 'shatter' | 'eliminated' | 'army_losses';
  squadId: string;
  team: Team;
  detail?: string;
}

export interface BattleState {
  seed: number;
  rng: () => number;
  elapsed: number;
  maxSeconds: number;
  squads: SquadState[];
  terrains: TerrainZone[];
  initialPower: Record<Team, number>;
  armyLossesTriggered: Record<Team, boolean>;
  winner: Team | null;
  timedOut: boolean;
  events: BattleEvent[];
}

export interface SquadResult {
  id: string;
  team: Team;
  type: UnitType;
  initialTroops: number;
  survivingTroops: number;
  casualties: number;
  kills: number;
  damageDealt: number;
  finalMoraleState: MoraleState;
}

export interface BattleSummary {
  winner: Team;
  elapsed: number;
  timedOut: boolean;
  squadResults: SquadResult[];
  events: BattleEvent[];
}
