import { ARENA_HEIGHT, ARENA_WIDTH, UNIT_STATS } from '../engine/constants';
import { SquadSetup, UnitType, Vec2 } from '../engine/types';

export const PLAYER_DEPLOY_MIN_Y = 620;
export type BattlePhase = 'prep' | 'battle' | 'ended';

export interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface MarqueeBox {
  start: Vec2;
  end: Vec2;
}

export function canMutateOrders(phase: BattlePhase): boolean {
  return phase === 'prep';
}

export function hasExceededDragThreshold(downPt: Vec2, currentPt: Vec2, minDrag = 14): boolean {
  return Math.hypot(currentPt.x - downPt.x, currentPt.y - downPt.y) >= minDrag;
}

export function clampCamera(cam: CameraState): CameraState {
  const zoom = Math.max(1, Math.min(2.4, cam.zoom));
  const visibleW = ARENA_WIDTH / zoom;
  const visibleH = ARENA_HEIGHT / zoom;
  const maxPanX = Math.max(0, ARENA_WIDTH - visibleW);
  const maxPanY = Math.max(0, ARENA_HEIGHT - visibleH);
  return {
    zoom,
    panX: Math.max(0, Math.min(maxPanX, cam.panX)),
    panY: Math.max(0, Math.min(maxPanY, cam.panY)),
  };
}

export function screenToWorld(screenPt: Vec2, cam: CameraState): Vec2 {
  return {
    x: cam.panX + screenPt.x / cam.zoom,
    y: cam.panY + screenPt.y / cam.zoom,
  };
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

export function selectSquadsInBox(
  box: MarqueeBox,
  squads: Array<{ id: string; position: Vec2 }>,
): string[] {
  const minX = Math.min(box.start.x, box.end.x);
  const maxX = Math.max(box.start.x, box.end.x);
  const minY = Math.min(box.start.y, box.end.y);
  const maxY = Math.max(box.start.y, box.end.y);
  return squads
    .filter(
      (s) =>
        s.position.x >= minX &&
        s.position.x <= maxX &&
        s.position.y >= minY &&
        s.position.y <= maxY,
    )
    .map((s) => s.id);
}

/**
 * Computes estimated travel time (in seconds) along waypoints + startDelay.
 */
export function estimatePathEtaSeconds(
  start: Vec2,
  waypoints: Vec2[],
  type: UnitType,
  startDelay = 0,
): number {
  if (waypoints.length === 0) return startDelay;
  let dist = 0;
  let prev = start;
  for (const pt of waypoints) {
    dist += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    prev = pt;
  }
  const speed = Math.max(1, UNIT_STATS[type].speed);
  return Math.round(dist / speed + startDelay);
}

/**
 * Predicts where a squad will be at `seconds` into the battle based on startDelay & waypoints.
 * Used by the Pre-Battle Timeline Ghost Preview slider.
 */
export function predictSquadPositionAtTime(
  squad: SquadSetup,
  seconds: number,
): { position: Vec2; facing: number; waiting: boolean } {
  const delay = squad.order.startDelay ?? 0;
  if (seconds <= delay || squad.order.waypoints.length === 0) {
    return {
      position: { ...squad.position },
      facing: squad.facing,
      waiting: seconds < delay,
    };
  }

  let remainingDist = (seconds - delay) * UNIT_STATS[squad.type].speed;
  let cur: Vec2 = { ...squad.position };
  let facing = squad.facing;

  for (const wp of squad.order.waypoints) {
    const dx = wp.x - cur.x;
    const dy = wp.y - cur.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.001) continue;
    facing = Math.atan2(dy, dx);
    if (remainingDist <= segLen) {
      const t = remainingDist / segLen;
      return {
        position: { x: cur.x + dx * t, y: cur.y + dy * t },
        facing,
        waiting: false,
      };
    }
    remainingDist -= segLen;
    cur = { ...wp };
  }

  return { position: cur, facing, waiting: false };
}
