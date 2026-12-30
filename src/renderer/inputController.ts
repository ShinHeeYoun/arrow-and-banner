import { ARENA_HEIGHT, ARENA_WIDTH, UNIT_STATS } from '../engine/constants';
import { SquadSetup, Vec2 } from '../engine/types';
import {
  BattlePhase,
  CameraState,
  MarqueeBox,
  canMutateOrders,
  clampCamera,
  clampToArena,
  clampToDeployZone,
  hasExceededDragThreshold,
  hitTestSquad,
  screenToWorld,
  selectSquadsInBox,
  simplifyWaypoints,
} from './inputHelpers';

export interface CanvasInputCallbacks {
  getPhase: () => BattlePhase;
  getPlayerSquads: () => SquadSetup[];
  getSelectedIds: () => string[];
  getCamera: () => CameraState;
  onChangeCamera: (cam: CameraState) => void;
  onSelectSquads: (ids: string[]) => void;
  onMoveSquads: (updates: Array<{ id: string; pos: Vec2 }>) => void;
  onSetWaypointsBatch: (updates: Array<{ id: string; waypoints: Vec2[] }>) => void;
  onSetFacingBatch: (ids: string[], facing: number) => void;
  onDragPreview: (squadId: string | null, points: Vec2[] | null) => void;
  onMarqueePreview: (box: MarqueeBox | null) => void;
}

function getCanvasScreenPoint(canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }): Vec2 {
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
 * Total War-style intuitive mouse controls:
 * - Mouse wheel: zoom in/out centered on cursor (works in BOTH prep & battle!)
 * - Middle-drag (or Alt+Left-drag): pan camera (works in BOTH prep & battle!)
 * - Prep Left-drag on empty ground: Box Marquee multi-select squads
 * - Prep Left-drag on squad: move squad (or whole selected group together)
 * - Prep Right-drag on squad: draw arrow path (or parallel group arrows for all selected squads!)
 * - Prep Shift + Right-drag on squad: rotate squad facing directly toward cursor
 */
export function attachCanvasInput(
  canvas: HTMLCanvasElement,
  cb: CanvasInputCallbacks,
): () => void {
  type DragMode = 'pan' | 'marquee' | 'move' | 'arrow' | 'facing' | null;
  let mode: DragMode = null;
  let anchorSquadId: string | null = null;
  let pointerDownWorld: Vec2 | null = null;
  let pointerDownScreen: Vec2 | null = null;
  let panStartCam: CameraState | null = null;
  let moveInitialPositions: Array<{ id: string; pos: Vec2; radius: number }> = [];
  let hasDraggedArrow = false;
  let rawPath: Vec2[] = [];

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const cam = cb.getCamera();
    const screenPt = getCanvasScreenPoint(canvas, e);
    const worldBefore = screenToWorld(screenPt, cam);
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.max(1, Math.min(2.4, cam.zoom * factor));
    const nextPanX = worldBefore.x - screenPt.x / nextZoom;
    const nextPanY = worldBefore.y - screenPt.y / nextZoom;
    cb.onChangeCamera(clampCamera({ zoom: nextZoom, panX: nextPanX, panY: nextPanY }));
  };

  const onPointerDown = (e: PointerEvent) => {
    const screenPt = getCanvasScreenPoint(canvas, e);
    const cam = cb.getCamera();
    const worldPt = screenToWorld(screenPt, cam);

    // Middle button or Alt+Left -> Camera Pan (allowed in any phase)
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      mode = 'pan';
      pointerDownScreen = screenPt;
      panStartCam = { ...cam };
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    if (!canMutateOrders(cb.getPhase())) return;
    if (e.button !== 0 && e.button !== 2) return;

    const squads = cb.getPlayerSquads();
    const hitId = hitTestSquad(
      worldPt,
      squads.map((s) => ({ id: s.id, position: s.position, radius: UNIT_STATS[s.type].radius })),
    );

    if (e.button === 0) {
      if (!hitId) {
        // Left-drag on empty ground -> Box Marquee multi-select!
        mode = 'marquee';
        pointerDownWorld = worldPt;
        cb.onMarqueePreview({ start: worldPt, end: worldPt });
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      // Left-click on squad
      const currentSelected = cb.getSelectedIds();
      let nextSelected: string[];
      if (e.shiftKey) {
        nextSelected = currentSelected.includes(hitId)
          ? currentSelected.filter((id) => id !== hitId)
          : [...currentSelected, hitId];
      } else if (currentSelected.includes(hitId)) {
        nextSelected = currentSelected;
      } else {
        nextSelected = [hitId];
      }
      cb.onSelectSquads(nextSelected);

      mode = 'move';
      anchorSquadId = hitId;
      pointerDownWorld = worldPt;
      moveInitialPositions = squads
        .filter((s) => nextSelected.includes(s.id))
        .map((s) => ({ id: s.id, pos: { ...s.position }, radius: UNIT_STATS[s.type].radius }));
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    // Right-click (button 2)
    if (e.button === 2) {
      if (!hitId) return;
      const currentSelected = cb.getSelectedIds();
      if (!currentSelected.includes(hitId)) {
        cb.onSelectSquads([hitId]);
      }
      anchorSquadId = hitId;
      pointerDownWorld = worldPt;
      canvas.setPointerCapture(e.pointerId);

      if (e.shiftKey) {
        mode = 'facing';
      } else {
        mode = 'arrow';
        hasDraggedArrow = false;
        const sq = squads.find((s) => s.id === hitId);
        rawPath = sq ? [{ ...sq.position }] : [];
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!mode) return;
    const screenPt = getCanvasScreenPoint(canvas, e);
    const cam = cb.getCamera();
    const worldPt = screenToWorld(screenPt, cam);

    if (mode === 'pan' && pointerDownScreen && panStartCam) {
      const dx = (screenPt.x - pointerDownScreen.x) / panStartCam.zoom;
      const dy = (screenPt.y - pointerDownScreen.y) / panStartCam.zoom;
      cb.onChangeCamera(
        clampCamera({
          zoom: panStartCam.zoom,
          panX: panStartCam.panX - dx,
          panY: panStartCam.panY - dy,
        }),
      );
      return;
    }

    if (!canMutateOrders(cb.getPhase())) return;

    if (mode === 'marquee' && pointerDownWorld) {
      cb.onMarqueePreview({ start: pointerDownWorld, end: worldPt });
      return;
    }

    if (mode === 'move' && pointerDownWorld && moveInitialPositions.length > 0) {
      const dx = worldPt.x - pointerDownWorld.x;
      const dy = worldPt.y - pointerDownWorld.y;
      cb.onMoveSquads(
        moveInitialPositions.map((m) => ({
          id: m.id,
          pos: clampToDeployZone({ x: m.pos.x + dx, y: m.pos.y + dy }, m.radius),
        })),
      );
      return;
    }

    if (mode === 'facing' && anchorSquadId) {
      const sq = cb.getPlayerSquads().find((s) => s.id === anchorSquadId);
      if (!sq) return;
      const ang = Math.atan2(worldPt.y - sq.position.y, worldPt.x - sq.position.x);
      const targets = cb.getSelectedIds().includes(anchorSquadId)
        ? cb.getSelectedIds()
        : [anchorSquadId];
      cb.onSetFacingBatch(targets, ang);
      return;
    }

    if (mode === 'arrow' && anchorSquadId) {
      if (!hasDraggedArrow) {
        if (!pointerDownWorld || !hasExceededDragThreshold(pointerDownWorld, worldPt)) return;
        hasDraggedArrow = true;
      }
      const clamped = clampToArena(worldPt, 20);
      const prev = rawPath[rawPath.length - 1];
      if (!prev || Math.hypot(clamped.x - prev.x, clamped.y - prev.y) >= 10) {
        rawPath = [...rawPath, clamped];
        cb.onDragPreview(anchorSquadId, rawPath);
      }
    }
  };

  const finishDrag = (e: PointerEvent) => {
    if (!mode) return;
    const screenPt = getCanvasScreenPoint(canvas, e);
    const worldPt = screenToWorld(screenPt, cb.getCamera());

    if (mode === 'marquee' && pointerDownWorld && canMutateOrders(cb.getPhase())) {
      const box: MarqueeBox = { start: pointerDownWorld, end: worldPt };
      if (hasExceededDragThreshold(box.start, box.end, 10)) {
        const hits = selectSquadsInBox(
          box,
          cb.getPlayerSquads().map((s) => ({ id: s.id, position: s.position })),
        );
        cb.onSelectSquads(hits);
      } else {
        cb.onSelectSquads([]);
      }
      cb.onMarqueePreview(null);
    }

    if (mode === 'arrow' && anchorSquadId && hasDraggedArrow && canMutateOrders(cb.getPhase())) {
      const simplified = simplifyWaypoints(rawPath);
      if (simplified.length > 0) {
        const squads = cb.getPlayerSquads();
        const anchor = squads.find((s) => s.id === anchorSquadId);
        const selected = cb.getSelectedIds();
        const targets = selected.includes(anchorSquadId) ? selected : [anchorSquadId];

        if (anchor && targets.length > 1) {
          // Parallel offset arrow paths for coordinated multi-squad orders!
          const updates = targets
            .map((id) => {
              const sq = squads.find((s) => s.id === id);
              if (!sq) return null;
              const ox = sq.position.x - anchor.position.x;
              const oy = sq.position.y - anchor.position.y;
              return {
                id,
                waypoints: simplified.map((pt) => clampToArena({ x: pt.x + ox, y: pt.y + oy }, 20)),
              };
            })
            .filter((u): u is { id: string; waypoints: Vec2[] } => u !== null);
          cb.onSetWaypointsBatch(updates);
        } else {
          cb.onSetWaypointsBatch([{ id: anchorSquadId, waypoints: simplified }]);
        }
      }
    }

    cb.onDragPreview(null, null);
    cb.onMarqueePreview(null);
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    mode = null;
    anchorSquadId = null;
    pointerDownWorld = null;
    pointerDownScreen = null;
    panStartCam = null;
    moveInitialPositions = [];
    hasDraggedArrow = false;
    rawPath = [];
  };

  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);

  return () => {
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', finishDrag);
    canvas.removeEventListener('pointercancel', finishDrag);
  };
}
