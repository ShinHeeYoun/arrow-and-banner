import { AttackArc, FatigueState, UnitStats, UnitType } from './types';

export const ARENA_WIDTH = 1200;
export const ARENA_HEIGHT = 800;
export const TICK_DT = 1 / 30;
export const DEFAULT_MAX_SECONDS = 120;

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
    maxTroops: 20,
    hpPerTroop: 16,
    attack: 12,
    defense: 18,
    speed: 42,
    chargeBonus: 4,
    baseMorale: 85,
    radius: 22,
    sightRange: 130,
    moveFatigueRate: 5.5,
    fightFatigueRate: 7.0,
    cost: 120,
    antiChargeFront: true,
    description: '느리지만 정면 방어와 기병 저지력이 최강. 측후면에 취약하며 쉽게 지침.',
  },
  infantry: {
    type: 'infantry',
    label: '보병',
    shape: 'circle',
    maxTroops: 25,
    hpPerTroop: 12,
    attack: 11,
    defense: 11,
    speed: 62,
    chargeBonus: 7,
    baseMorale: 70,
    radius: 22,
    sightRange: 145,
    moveFatigueRate: 2.5,
    fightFatigueRate: 4.5,
    cost: 80,
    antiChargeFront: false,
    description: '균형 잡힌 속도와 뛰어난 지구력. 전선 보조와 측면 우회에 적합.',
  },
  cavalry: {
    type: 'cavalry',
    label: '기병',
    shape: 'triangle',
    maxTroops: 12,
    hpPerTroop: 21,
    attack: 14,
    defense: 10,
    speed: 115,
    chargeBonus: 32,
    baseMorale: 72,
    radius: 24,
    sightRange: 170,
    moveFatigueRate: 4.8,
    fightFatigueRate: 7.5,
    cost: 140,
    antiChargeFront: false,
    description: '빠른 기동과 치명적인 측후면 돌격·패주 추격 특화. 중보병 정면 돌파와 장기전에 취약.',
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
  rallySafeDistance: 140,
  maxRallies: 2,
  shatterTroopRatio: 0.25,
  armyLossesThreshold: 0.25, // <= 25% active power remaining triggers Army Losses
  armyLossesPenalty: 65,
  flankPenalty: 18,
  rearPenalty: 34,
  nearbyRoutRadius: 180,
  nearbyRoutPenalty: 14,
  friendlySupportRadius: 140,
  friendlySupportBonus: 6,
  outnumberedPenalty: 14,
} as const;
