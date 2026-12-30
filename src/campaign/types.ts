import { TerrainZone, UnitType, Vec2, VeteranTrait } from '../engine/types';

export interface MercenarySquad {
  id: string;
  name: string;
  type: UnitType;
  troops: number;
  maxTroops: number;
  level: number;
  xp: number;
  traits?: VeteranTrait[];
  totalKills: number;
  battlesSurvived: number;
}

export interface StageEnemyTemplate {
  id: string;
  name: string;
  type: UnitType;
  position: Vec2;
  level: number;
  troops?: number;
}

export interface CampaignStage {
  id: string;
  index: number;
  title: string;
  description: string;
  difficulty: '쉬움' | '보통' | '어려움' | '최상';
  winGold: number;
  loseGold: number;
  terrains: TerrainZone[];
  enemies: StageEnemyTemplate[];
}

export interface CampaignState {
  gold: number;
  roster: MercenarySquad[];
  clearedStageIds: string[];
  nextSquadSeq: number;
  battlesFought: number;
  victories: number;
}

export interface SettlementReport {
  winner: 'player' | 'enemy';
  stageId: string;
  goldEarned: number;
  wasReplay: boolean;
  totalCasualties: number;
  destroyedSquadIds: string[];
  destroyedSquadNames: string[];
  leveledUpSquadIds: string[];
  leveledUpSquadNames: string[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
