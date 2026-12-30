import { TerrainZone, UnitType, Vec2 } from './types';

export interface TerrainModifiers {
  inHill: boolean;
  inForest: boolean;
  speedMult: number;
  defenseMult: number;
  chargeMult: number;
}

export function isPointInTerrain(pos: Vec2, zone: TerrainZone): boolean {
  const dx = (pos.x - zone.x) / Math.max(1, zone.rx);
  const dy = (pos.y - zone.y) / Math.max(1, zone.ry);
  return dx * dx + dy * dy <= 1;
}

export function getTerrainModifiers(
  pos: Vec2,
  type: UnitType,
  terrains: TerrainZone[],
): TerrainModifiers {
  let inHill = false;
  let inForest = false;

  for (const z of terrains) {
    if (isPointInTerrain(pos, z)) {
      if (z.kind === 'hill') inHill = true;
      if (z.kind === 'forest') inForest = true;
    }
  }

  let speedMult = 1.0;
  let defenseMult = 1.0;
  let chargeMult = 1.0;

  if (inHill) {
    defenseMult *= 1.15;
    chargeMult *= 1.2;
  }

  if (inForest) {
    if (type === 'cavalry') {
      speedMult *= 0.72;
      chargeMult *= 0.58;
    } else {
      defenseMult *= 1.12;
      speedMult *= 0.92;
    }
  }

  return { inHill, inForest, speedMult, defenseMult, chargeMult };
}

/**
 * Computes formation aspect combat modifiers from formationCols vs maxTroops.
 * - Wide line (횡대): higher melee attack (+14%), lower charge resistance (-18%)
 * - Deep column (종대): slightly lower attack (-8%), higher charge resistance (+25%) & flank morale resistance
 */
export function getFormationCombatModifiers(
  type: UnitType,
  maxTroops: number,
  formationCols?: number,
): { attackMult: number; chargeResistMult: number; flankMoraleMult: number } {
  if (!formationCols || formationCols <= 0) {
    if (type === 'cavalry') {
      // Wedge formation: strong charge penetration
      return { attackMult: 1.05, chargeResistMult: 0.95, flankMoraleMult: 1.0 };
    }
    return { attackMult: 1.0, chargeResistMult: 1.0, flankMoraleMult: 1.0 };
  }

  const cols = Math.max(2, Math.min(maxTroops, formationCols));
  const rows = Math.max(1, Math.ceil(maxTroops / cols));
  const aspect = cols / rows;

  if (aspect >= 2.0) {
    // Wide line (횡대)
    return { attackMult: 1.14, chargeResistMult: 0.82, flankMoraleMult: 1.08 };
  }
  if (aspect <= 0.65) {
    // Deep column / thick block (종대)
    return { attackMult: 0.92, chargeResistMult: 1.25, flankMoraleMult: 0.8 };
  }
  return { attackMult: 1.0, chargeResistMult: 1.0, flankMoraleMult: 1.0 };
}
