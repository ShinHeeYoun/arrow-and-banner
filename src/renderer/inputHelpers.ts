import { ARENA_HEIGHT, ARENA_WIDTH } from '../engine/constants';
import { Vec2 } from '../engine/types';

export const PLAYER_DEPLOY_MIN_Y = 520;
export type BattlePhase = 'prep' | 'battle' | 'ended';

export function canMutateOrders(phase: BattlePhase): boolean {
  return phase === 'prep';
}

export function hasExceededDragThreshold(downPt: Vec2, currentPt: Vec2, minDrag = 14): boolean {
  return Math.hypot(currentPt.x - downPt.x, currentPt.y - downPt.y) >= minDrag;
}

export function clampToDeployZone(pos: Vec2, radius: number): Vec2 {
  return {
    x: Math.max(radius, Math.min(ARENA_WIDTH - radius, pos.x)),
    y: Math.max(PLAYER_DEPLOY_MIN_Y + radius, Math.min(ARENA_HEIGHT - radius, pos.y)),
  };
}

export function clampToArena(pos: Vec2, margin = 16): Vec2 {
  return {
    x: Math.max(margin, Math.min(ARENA_WIDTH - margin, pos.x)),
    y: Math.max(margin, Math.min(ARENA_HEIGHT - margin, pos.y)),
  };
}

export function simplifyWaypoints(points: Vec2[], minSpacing = 28): Vec2[] {
  if (points.length < 2) return [];
  const start = points[0];
  const end = points[points.length - 1];

  // Ignore accidental taps or tiny jitter drags (< 18px total displacement)
  const totalSpan = Math.hypot(end.x - start.x, end.y - start.y);
  let maxDistFromStart = totalSpan;
  for (const p of points) {
    const d = Math.hypot(p.x - start.x, p.y - start.y);
    if (d > maxDistFromStart) maxDistFromStart = d;
  }
  if (maxDistFromStart < 18) return [];

  const result: Vec2[] = [];
  let lastAccepted = start;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p.x - lastAccepted.x, p.y - lastAccepted.y) >= minSpacing) {
      result.push({ x: Math.round(p.x), y: Math.round(p.y) });
      lastAccepted = p;
    }
  }

  const finalPoint = { x: Math.round(end.x), y: Math.round(end.y) };
  if (result.length === 0) {
    if (Math.hypot(finalPoint.x - start.x, finalPoint.y - start.y) >= 12) {
      result.push(finalPoint);
    }
  } else if (
    Math.hypot(finalPoint.x - result[result.length - 1].x, finalPoint.y - result[result.length - 1].y) >= 12
  ) {
    result.push(finalPoint);
  }
  return result;
}

export function hitTestSquad(
  pos: Vec2,
  squads: Array<{ id: string; position: Vec2; radius: number }>,
): string | null {
  for (let i = squads.length - 1; i >= 0; i--) {
    const s = squads[i];
    if (Math.hypot(pos.x - s.position.x, pos.y - s.position.y) <= s.radius + 6) {
      return s.id;
    }
  }
  return null;
}
