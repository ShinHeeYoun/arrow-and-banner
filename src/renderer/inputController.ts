import { ARENA_HEIGHT, ARENA_WIDTH, UNIT_STATS } from '../engine/constants';
import { SquadSetup, Vec2 } from '../engine/types';
import {
  BattlePhase,
  canMutateOrders,
  clampToArena,
  clampToDeployZone,
  hasExceededDragThreshold,
  hitTestSquad,
  simplifyWaypoints,
} from './inputHelpers';

export interface CanvasInputCallbacks {
  getPhase: () => BattlePhase;
  getPlayerSquads: () => SquadSetup[];
  onSelectSquad: (squadId: string | null) => void;
  onMoveSquad: (squadId: string, pos: Vec2) => void;
  onSetWaypoints: (squadId: string, waypoints: Vec2[]) => void;
  onDragPreview: (squadId: string | null, points: Vec2[] | null) => void;
}

function getCanvasPoint(canvas: HTMLCanvasElement, e: PointerEvent): Vec2 {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
  const scaleX = ARENA_WIDTH / rect.width;
  const scaleY = ARENA_HEIGHT / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
}

/**
 * Total War-style intuitive controls during prep phase:
 * - Left-click / Left-drag on squad: select & move squad within bottom deploy zone
 * - Right-drag from squad: draw arrow path directly (no mode toggle needed!)
 */
export function attachCanvasInput(
  canvas: HTMLCanvasElement,
  cb: CanvasInputCallbacks,
): () => void {
  let draggingSquadId: string | null = null;
  let dragAction: 'arrow' | 'move' | null = null;
  let pointerDownPt: Vec2 | null = null;
  let hasDraggedArrow = false;
  let rawPath: Vec2[] = [];

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    if (!canMutateOrders(cb.getPhase())) return;

    const pt = getCanvasPoint(canvas, e);
    const squads = cb.getPlayerSquads().map((s) => ({
      id: s.id,
      position: s.position,
      radius: UNIT_STATS[s.type].radius,
    }));
    const hitId = hitTestSquad(pt, squads);
    cb.onSelectSquad(hitId);
    if (!hitId) return;

    draggingSquadId = hitId;
    pointerDownPt = pt;
    hasDraggedArrow = false;
    // Right-click (button 2) = draw arrow; Left-click (button 0) = move squad
    dragAction = e.button === 2 ? 'arrow' : 'move';
    canvas.setPointerCapture(e.pointerId);

    if (dragAction === 'arrow') {
      const squad = cb.getPlayerSquads().find((s) => s.id === hitId);
      rawPath = squad ? [{ ...squad.position }] : [];
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!draggingSquadId || !canMutateOrders(cb.getPhase())) return;
    const pt = getCanvasPoint(canvas, e);

    if (dragAction === 'move') {
      const squad = cb.getPlayerSquads().find((s) => s.id === draggingSquadId);
      if (!squad) return;
      const radius = UNIT_STATS[squad.type].radius;
      cb.onMoveSquad(draggingSquadId, clampToDeployZone(pt, radius));
    } else if (dragAction === 'arrow') {
      if (!hasDraggedArrow) {
        if (!pointerDownPt || !hasExceededDragThreshold(pointerDownPt, pt)) return;
        hasDraggedArrow = true;
      }
      const clamped = clampToArena(pt, 20);
      const prev = rawPath[rawPath.length - 1];
      if (!prev || Math.hypot(clamped.x - prev.x, clamped.y - prev.y) >= 10) {
        rawPath = [...rawPath, clamped];
        cb.onDragPreview(draggingSquadId, rawPath);
      }
    }
  };

  const finishDrag = (e: PointerEvent) => {
    if (!draggingSquadId) return;
    if (dragAction === 'arrow' && hasDraggedArrow && canMutateOrders(cb.getPhase())) {
      const simplified = simplifyWaypoints(rawPath);
      if (simplified.length > 0) {
        cb.onSetWaypoints(draggingSquadId, simplified);
      }
    }
    cb.onDragPreview(null, null);
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    draggingSquadId = null;
    dragAction = null;
    pointerDownPt = null;
    hasDraggedArrow = false;
    rawPath = [];
  };

  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);

  return () => {
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', finishDrag);
    canvas.removeEventListener('pointercancel', finishDrag);
  };
}
