import { AttackArc, FatigueState, UnitStats, UnitType } from './types';

export const ARENA_WIDTH = 1600;
export const ARENA_HEIGHT = 960;
export const TICK_DT = 1 / 30;
export const DEFAULT_MAX_SECONDS = 180;

export const LEVEL_BONUS_PER_LEVEL = {
  attackMultiplier: 0.08,
  defenseMultiplier: 0.08,
  moraleFlat: 5,
  fatigueReduction: 0.06,
} as const;

export const UNIT_STATS: Record<UnitType, UnitStats> = {
  heavy_infantry: {
    type: 'heavy_infantry',
    label: '중보병',
    shape: 'square',
    maxTroops: 100,
    hpPerTroop: 14,
    attack: 12,
    defense: 19,
    speed: 26,
    chargeBonus: 4,
    baseMorale: 86,
    radius: 44,
    sightRange: 190,
    moveFatigueRate: 4.0,
    fightFatigueRate: 5.0,
    cost: 120,
    mass: 3.0,
    antiChargeFront: true,
    description: '장창과 대형 방패로 무장한 100명 중보병. 느리지만 정면 방어와 기병 저지력이 최강.',
  },
  infantry: {
    type: 'infantry',
    label: '보병',
    shape: 'circle',
    maxTroops: 120,
    hpPerTroop: 11,
    attack: 11,
    defense: 11,
    speed: 38,
    chargeBonus: 7,
    baseMorale: 72,
    radius: 46,
    sightRange: 210,
    moveFatigueRate: 1.9,
    fightFatigueRate: 3.4,
    cost: 80,
    mass: 1.6,
    antiChargeFront: false,
    description: '검과 방패로 무장한 120명 보병. 균형 잡힌 기동력과 뛰어난 지구력으로 전선을 지탱.',
  },
  cavalry: {
    type: 'cavalry',
    label: '기병',
    shape: 'triangle',
    maxTroops: 80,
    hpPerTroop: 16,
    attack: 14,
    defense: 10,
    speed: 68,
    chargeBonus: 34,
    baseMorale: 74,
    radius: 44,
    sightRange: 250,
    moveFatigueRate: 3.6,
    fightFatigueRate: 5.5,
    cost: 140,
    mass: 2.6,
    antiChargeFront: false,
    description: '랜스를 겨눈 80명 기병. 빠른 우회와 치명적인 측후면 돌격·패주 추격에 특화.',
  },
};

export const FATIGUE_MODIFIERS: Record<
  FatigueState,
  { speed: number; attack: number; defense: number; charge: number; moralePenalty: number; label: string }
> = {
  fresh: { speed: 1.0, attack: 1.0, defense: 1.0, charge: 1.0, moralePenalty: 0, label: '신선' },
  winded: { speed: 0.9, attack: 0.92, defense: 0.92, charge: 0.85, moralePenalty: 4, label: '숨참' },
  tired: { speed: 0.78, attack: 0.82, defense: 0.82, charge: 0.65, moralePenalty: 10, label: '지침' },
  exhausted: { speed: 0.64, attack: 0.68, defense: 0.7, charge: 0.4, moralePenalty: 18, label: '탈진' },
};

export const ARC_THRESHOLDS = {
  frontMaxRad: (60 * Math.PI) / 180,
  flankMaxRad: (135 * Math.PI) / 180,
} as const;

export const ARC_DEFENSE_MULTIPLIER: Record<AttackArc, number> = {
  front: 1.0,
  flank: 0.65,
  rear: 0.4,
};

export const MORALE_CONFIG = {
  waveringThreshold: 30,
  routingThreshold: 10,
  rallyThreshold: 38,
  rallySafeDistance: 180,
  maxRallies: 2,
  shatterTroopRatio: 0.25,
  armyLossesThreshold: 0.25,
  armyLossesPenalty: 65,
  flankPenalty: 18,
  rearPenalty: 34,
  nearbyRoutRadius: 230,
  nearbyRoutPenalty: 14,
  friendlySupportRadius: 180,
  friendlySupportBonus: 6,
  outnumberedPenalty: 14,
} as const;
