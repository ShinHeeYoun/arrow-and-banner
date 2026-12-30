import {
  ARC_THRESHOLDS,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  FATIGUE_MODIFIERS,
  UNIT_STATS,
} from '../engine/constants';
import {
  BattleState,
  SquadOrder,
  SquadSetup,
  SquadState,
  TerrainZone,
  UnitType,
  Vec2,
} from '../engine/types';
import {
  BattlePhase,
  CameraState,
  MarqueeBox,
  PLAYER_DEPLOY_MIN_Y,
  estimatePathEtaSeconds,
  predictSquadPositionAtTime,
} from './inputHelpers';
import { computeFormationSlots, SoldierVisualManager } from './soldierVisuals';

interface RenderableSoldier {
  x: number;
  y: number;
  facing: number;
  alive: boolean;
  inMelee: boolean;
  phase: number;
}

export interface RenderOptions {
  phase: BattlePhase;
  prepPlayerSquads: SquadSetup[];
  prepEnemySquads: SquadSetup[];
  terrains: TerrainZone[];
  battleState: BattleState | null;
  selectedSquadIds: string[];
  activeDragPath: Vec2[] | null;
  activeDragSquadId: string | null;
  marqueeBox: MarqueeBox | null;
  previewSeconds: number;
  camera: CameraState;
  soldierManager: SoldierVisualManager;
}

interface DrawableUnit {
  id: string;
  team: 'player' | 'enemy';
  type: UnitType;
  position: Vec2;
  facing: number;
  radius: number;
  troops: number;
  maxTroops: number;
  level: number;
  order: SquadOrder;
  currentWaypointIndex: number;
  morale: number;
  maxMorale: number;
  moraleState: 'steady' | 'wavering' | 'routing' | 'shattered';
  stamina: number;
  fatigueState: 'fresh' | 'winded' | 'tired' | 'exhausted';
  exitedArena: boolean;
  chargeFlash: boolean;
}

function drawWarMapBackground(ctx: CanvasRenderingContext2D, phase: BattlePhase): void {
  const grad = ctx.createRadialGradient(
    ARENA_WIDTH / 2,
    ARENA_HEIGHT / 2,
    120,
    ARENA_WIDTH / 2,
    ARENA_HEIGHT / 2,
    ARENA_WIDTH * 0.72,
  );
  grad.addColorStop(0, '#2c2821');
  grad.addColorStop(0.65, '#221e18');
  grad.addColorStop(1, '#14110e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  ctx.save();
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.055)';
  ctx.lineWidth = 1.4;
  const hills = [
    { x: 340, y: 400, rx: 210, ry: 120 },
    { x: 1240, y: 500, rx: 240, ry: 135 },
    { x: 800, y: 240, rx: 280, ry: 90 },
  ];
  for (const h of hills) {
    for (const scale of [1, 0.7, 0.42]) {
      ctx.beginPath();
      ctx.ellipse(h.x, h.y, h.rx * scale, h.ry * scale, 0.14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = 'rgba(232, 220, 196, 0.04)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= ARENA_WIDTH; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y <= ARENA_HEIGHT; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_WIDTH, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(212, 168, 83, 0.16)';
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(0, ARENA_HEIGHT / 2);
  ctx.lineTo(ARENA_WIDTH, ARENA_HEIGHT / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Compass rose watermark top-left
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.25)';
  ctx.fillStyle = 'rgba(212, 168, 83, 0.36)';
  ctx.beginPath();
  ctx.arc(54, 54, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 54, 27);
  ctx.restore();

  if (phase === 'prep') {
    ctx.save();
    ctx.fillStyle = 'rgba(43, 91, 132, 0.13)';
    ctx.fillRect(0, PLAYER_DEPLOY_MIN_Y, ARENA_WIDTH, ARENA_HEIGHT - PLAYER_DEPLOY_MIN_Y);

    ctx.strokeStyle = 'rgba(212, 168, 83, 0.65)';
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, PLAYER_DEPLOY_MIN_Y);
    ctx.lineTo(ARENA_WIDTH, PLAYER_DEPLOY_MIN_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillStyle = 'rgba(232, 220, 196, 0.72)';
    ctx.textAlign = 'left';
    ctx.fillText('▲ 적군 북부 진영 (이동 경로 미공개)', 96, 40);
    ctx.fillStyle = 'rgba(147, 197, 253, 0.85)';
    ctx.fillText(
      '▼ 아군 남부 배치 구역 — [좌클릭] 이동·드래그 일괄선택  |  [우클릭] 화살표  |  [Shift+우클릭] 시선  |  [휠] 줌인',
      28,
      PLAYER_DEPLOY_MIN_Y + 30,
    );
    ctx.restore();
  }
}

function drawTerrainZones(ctx: CanvasRenderingContext2D, terrains: TerrainZone[]): void {
  for (const z of terrains) {
    ctx.save();
    if (z.kind === 'hill') {
      // Warm elevated hill contours
      for (const [scale, alpha] of [
        [1.0, 0.14],
        [0.72, 0.16],
        [0.44, 0.2],
      ]) {
        ctx.fillStyle = `rgba(180, 146, 88, ${alpha})`;
        ctx.strokeStyle = 'rgba(212, 168, 83, 0.35)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y, z.rx * scale, z.ry * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(240, 202, 117, 0.78)';
      ctx.font = 'bold 13px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`▲ ${z.label} (방어+15% · 돌격+20%)`, z.x, z.y + 4);
    } else {
      // Woodland forest canopy
      ctx.fillStyle = 'rgba(34, 84, 48, 0.28)';
      ctx.strokeStyle = 'rgba(74, 148, 92, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.rx, z.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Stylized tree canopy circles inside forest
      ctx.fillStyle = 'rgba(46, 108, 62, 0.45)';
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const r = 0.45 + (i % 3) * 0.18;
        const tx = z.x + Math.cos(ang) * z.rx * r;
        const ty = z.y + Math.sin(ang) * z.ry * r;
        ctx.beginPath();
        ctx.arc(tx, ty, 14 + (i % 4) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(134, 239, 172, 0.8)';
      ctx.font = 'bold 13px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`♣ ${z.label} (보병 방어+12% · 기병 둔화)`, z.x, z.y + 4);
    }
    ctx.restore();
  }
}

/**
 * Draws the ±60° frontal vision/defense arc so players can clearly see
 * where every squad is looking and where its flanks/rear are exposed.
 */
function drawFacingCone(ctx: CanvasRenderingContext2D, u: DrawableUnit, isSelected: boolean): void {
  if (u.troops <= 0 || u.exitedArena || u.moraleState === 'shattered') return;
  const isPlayer = u.team === 'player';
  const coneRadius = isSelected ? 150 : 88;
  const halfArc = ARC_THRESHOLDS.frontMaxRad; // 60 degrees

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(u.position.x, u.position.y);
  ctx.arc(u.position.x, u.position.y, coneRadius, u.facing - halfArc, u.facing + halfArc);
  ctx.closePath();

  if (isSelected) {
    ctx.fillStyle = 'rgba(96, 165, 250, 0.14)';
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = isPlayer ? 'rgba(96, 165, 250, 0.055)' : 'rgba(248, 113, 113, 0.055)';
    ctx.fill();
  }
  ctx.restore();
}

function drawArrowPath(
  ctx: CanvasRenderingContext2D,
  start: Vec2,
  waypoints: Vec2[],
  order: SquadOrder,
  unitType: UnitType,
  isSelected: boolean,
  isBattle: boolean,
): void {
  if (waypoints.length === 0) return;

  const isFollow = order.pathMode === 'follow_path';
  const color = isFollow ? '#60a5fa' : '#f59e0b';

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  for (const pt of waypoints) {
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = color;
  ctx.globalAlpha = isBattle ? 0.34 : isSelected ? 0.96 : 0.68;
  ctx.lineWidth = isSelected ? 5.5 : 3.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!isFollow) {
    ctx.setLineDash([12, 7]);
  }
  ctx.stroke();

  const tip = waypoints[waypoints.length - 1];
  const prev = waypoints.length >= 2 ? waypoints[waypoints.length - 2] : start;
  const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const headLen = isSelected ? 18 : 14;

  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - headLen * Math.cos(angle - 0.45), tip.y - headLen * Math.sin(angle - 0.45));
  ctx.lineTo(tip.x - headLen * Math.cos(angle + 0.45), tip.y - headLen * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();

  if (!isBattle) {
    const delay = order.startDelay ?? 0;
    const eta = estimatePathEtaSeconds(start, waypoints, unitType, delay);
    const delayText = delay > 0 ? ` (+${delay}초 대기)` : '';
    const postBadge = order.postPathMode === 'hold' ? '■ 대기' : '⚔ 교전';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(15, 12, 9, 0.9)';
    const label = `약 ${eta}초${delayText} · ${postBadge}`;
    ctx.strokeText(label, tip.x, tip.y - 18);
    ctx.fillStyle = '#f5ecd7';
    ctx.fillText(label, tip.x, tip.y - 18);
  }
  ctx.restore();
}

/**
 * Draws an individual armed soldier shape with visible weapon & shield pointing along `a.facing`:
 * - heavy_infantry (■): square body + curved iron tower shield + long protruding spear/pike
 * - infantry (●): circle body + round left-front shield + forward steel sword
 * - cavalry (▲): sharp triangle mount + long couched lance pointing forward
 */
function drawArmedSoldier(
  ctx: CanvasRenderingContext2D,
  a: RenderableSoldier,
  type: UnitType,
  fill: string,
  stroke: string,
  time: number,
): void {
  const cos = Math.cos(a.facing);
  const sin = Math.sin(a.facing);
  const thrust = a.inMelee ? Math.max(0, Math.sin(time * 5.2 + a.phase)) * 2.2 : 0;

  if (type === 'heavy_infantry') {
    // 1. Long gleaming spear/pike pointing forward along facing
    const spearStartX = a.x - cos * 1.5;
    const spearStartY = a.y - sin * 1.5;
    const spearTipX = a.x + cos * (8.5 + thrust);
    const spearTipY = a.y + sin * (8.5 + thrust);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(spearStartX, spearStartY);
    ctx.lineTo(spearTipX, spearTipY);
    ctx.stroke();

    // 2. Square armored body
    ctx.fillStyle = fill;
    ctx.fillRect(a.x - 2.4, a.y - 2.4, 4.8, 4.8);

    // 3. Thick iron tower shield across front edge
    const sx = a.x + cos * 2.8;
    const sy = a.y + sin * 2.8;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(sx - sin * 2.8, sy + cos * 2.8);
    ctx.lineTo(sx + sin * 2.8, sy - cos * 2.8);
    ctx.stroke();
  } else if (type === 'infantry') {
    // 1. Forward steel sword on right hand (+lateral)
    const handX = a.x - sin * 1.8;
    const handY = a.y + cos * 1.8;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.lineTo(handX + cos * (5.8 + thrust), handY + sin * (5.8 + thrust));
    ctx.stroke();

    // 2. Circle body
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // 3. Round buckler shield on left-front (-lateral)
    const shX = a.x + cos * 2.2 + sin * 1.6;
    const shY = a.y + sin * 2.2 - cos * 1.6;
    ctx.fillStyle = '#d4a853';
    ctx.beginPath();
    ctx.arc(shX, shY, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cavalry: Long couched lance pointing forward + sharp triangle body
    const lanceTipX = a.x + cos * (10.5 + thrust);
    const lanceTipY = a.y + sin * (10.5 + thrust);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(a.x - cos * 2, a.y - sin * 2);
    ctx.lineTo(lanceTipX, lanceTipY);
    ctx.stroke();

    // Sharp triangle body pointing along facing
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(a.x + cos * 4.4, a.y + sin * 4.4);
    ctx.lineTo(a.x - cos * 3.2 - sin * 2.7, a.y - sin * 3.2 + cos * 2.7);
    ctx.lineTo(a.x - cos * 3.2 + sin * 2.7, a.y - sin * 3.2 - cos * 2.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawSquadBanner(ctx: CanvasRenderingContext2D, u: DrawableUnit, isSelected: boolean): void {
  if (u.troops <= 0 || u.exitedArena) return;

  const isPlayer = u.team === 'player';
  const bannerY = u.position.y - u.radius - 26;

  ctx.save();
  if (isSelected) {
    ctx.beginPath();
    ctx.arc(u.position.x, u.position.y, u.radius + 12, 0, Math.PI * 2);
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Total War-style floating pennant banner
  const bw = 62;
  const bh = 26;
  const bx = u.position.x - bw / 2;
  const by = bannerY - bh / 2;

  ctx.fillStyle = isPlayer ? 'rgba(20, 44, 72, 0.94)' : 'rgba(92, 18, 18, 0.94)';
  ctx.strokeStyle =
    u.moraleState === 'routing'
      ? '#fde047'
      : u.moraleState === 'wavering'
        ? '#f59e0b'
        : isSelected
          ? '#facc15'
          : '#d4a853';
  ctx.lineWidth = isSelected ? 2.4 : 1.4;
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeRect(bx, by, bw, bh);

  const icon = u.type === 'heavy_infantry' ? '■' : u.type === 'infantry' ? '●' : '▲';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${icon} ${u.troops}`, u.position.x, bannerY - 3);

  if (u.level > 1) {
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(`★${u.level}`, bx + bw + 12, bannerY - 2);
  }

  // Morale bar inside banner
  const moraleRatio = Math.max(0, Math.min(1, u.morale / Math.max(1, u.maxMorale)));
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillRect(bx + 4, by + bh - 7, bw - 8, 3.5);
  ctx.fillStyle =
    u.moraleState === 'steady'
      ? '#22c55e'
      : u.moraleState === 'wavering'
        ? '#f59e0b'
        : '#ef4444';
  ctx.fillRect(bx + 4, by + bh - 7, (bw - 8) * moraleRatio, 3.5);

  // Stamina line below banner
  const staminaRatio = Math.max(0, Math.min(1, u.stamina / 100));
  ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.fillRect(bx + 4, by + bh + 1.5, (bw - 8) * staminaRatio, 2.5);

  if (u.moraleState === 'routing' || u.moraleState === 'shattered') {
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(u.moraleState === 'routing' ? '패주!' : '완전패주', u.position.x, by - 9);
  } else if (u.fatigueState === 'tired' || u.fatigueState === 'exhausted') {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px sans-serif';
    ctx.fillText(FATIGUE_MODIFIERS[u.fatigueState].label, u.position.x, by - 9);
  }

  ctx.restore();
}

function toDrawableFromSetup(s: SquadSetup): DrawableUnit {
  const stats = UNIT_STATS[s.type];
  return {
    id: s.id,
    team: s.team,
    type: s.type,
    position: s.position,
    facing: s.facing,
    radius: stats.radius,
    troops: s.troops,
    maxTroops: s.maxTroops,
    level: s.level,
    order: s.order,
    currentWaypointIndex: 0,
    morale: stats.baseMorale,
    maxMorale: stats.baseMorale,
    moraleState: 'steady',
    stamina: 100,
    fatigueState: 'fresh',
    exitedArena: false,
    chargeFlash: false,
  };
}

function toDrawableFromState(s: SquadState, elapsed: number): DrawableUnit {
  return {
    id: s.id,
    team: s.team,
    type: s.type,
    position: s.position,
    facing: s.facing,
    radius: s.radius,
    troops: s.troops,
    maxTroops: s.maxTroops,
    level: s.level,
    order: s.order,
    currentWaypointIndex: s.currentWaypointIndex,
    morale: s.morale,
    maxMorale: s.maxMorale,
    moraleState: s.moraleState,
    stamina: s.stamina,
    fatigueState: s.fatigueState,
    exitedArena: s.exitedArena,
    chargeFlash: elapsed - s.lastChargeImpactTime < 0.45,
  };
}

export function renderBattlefield(ctx: CanvasRenderingContext2D, opts: RenderOptions): void {
  const {
    phase,
    prepPlayerSquads,
    prepEnemySquads,
    terrains,
    battleState,
    selectedSquadIds,
    activeDragPath,
    activeDragSquadId,
    marqueeBox,
    previewSeconds,
    camera,
    soldierManager,
  } = opts;

  const selectedSet = new Set(selectedSquadIds);

  ctx.save();
  // Clean camera zoom/pan (no arcade screen shake)
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.panX, -camera.panY);

  drawWarMapBackground(ctx, phase);
  drawTerrainZones(ctx, terrains);

  const units: DrawableUnit[] =
    phase === 'prep' || !battleState
      ? [...prepPlayerSquads.map(toDrawableFromSetup), ...prepEnemySquads.map(toDrawableFromSetup)]
      : battleState.squads.map((s) => toDrawableFromState(s, battleState.elapsed));

  // 1. Directional vision / front-arc cones
  for (const u of units) {
    drawFacingCone(ctx, u, phase === 'prep' && selectedSet.has(u.id));
  }

  // 2. Player arrows
  for (const u of units) {
    if (u.team !== 'player' || u.troops <= 0 || u.exitedArena) continue;
    const isDraggingThis =
      phase === 'prep' && activeDragSquadId === u.id && activeDragPath && activeDragPath.length > 1;
    const waypoints = isDraggingThis
      ? activeDragPath.slice(1)
      : phase === 'prep'
        ? u.order.waypoints
        : u.order.waypoints.slice(u.currentWaypointIndex);
    drawArrowPath(
      ctx,
      u.position,
      waypoints,
      u.order,
      u.type,
      selectedSet.has(u.id),
      phase !== 'prep',
    );
  }

  // 3. Fallen soldier marks (authoritative engine soldiers in battle, soldierManager in prep)
  const battleSquadMap = battleState
    ? new Map(battleState.squads.map((s) => [s.id, s]))
    : null;
  const getUnitSoldiers = (id: string): RenderableSoldier[] | undefined => {
    if (phase !== 'prep' && battleSquadMap) {
      const bs = battleSquadMap.get(id);
      if (bs && bs.soldiers.length > 0) return bs.soldiers;
    }
    return soldierManager.squads.get(id);
  };

  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 1.1;
  for (const u of units) {
    const agents = getUnitSoldiers(u.id);
    if (!agents) continue;
    ctx.strokeStyle = u.team === 'player' ? '#60a5fa' : '#f87171';
    ctx.beginPath();
    for (const a of agents) {
      if (!a.alive) {
        ctx.moveTo(a.x - 2, a.y - 2);
        ctx.lineTo(a.x + 2, a.y + 2);
        ctx.moveTo(a.x + 2, a.y - 2);
        ctx.lineTo(a.x - 2, a.y + 2);
      }
    }
    ctx.stroke();
  }
  ctx.restore();

  // 4. Living armed individual soldiers (spears, swords, shields, lances)
  const animTime = battleState && phase !== 'prep' ? battleState.elapsed : soldierManager.time;
  for (const u of units) {
    if (u.exitedArena) continue;
    const agents = getUnitSoldiers(u.id);
    if (!agents) continue;
    const isPlayer = u.team === 'player';
    const fill =
      u.moraleState === 'shattered'
        ? '#64748b'
        : u.moraleState === 'routing'
          ? isPlayer
            ? '#475569'
            : '#7f1d1d'
          : isPlayer
            ? '#3b82f6'
            : '#dc2626';
    const stroke = isPlayer ? '#dbeafe' : '#fecaca';
    for (const a of agents) {
      if (a.alive) {
        drawArmedSoldier(ctx, a, u.type, fill, stroke, animTime);
      }
    }
  }

  // 4.5 Pre-Battle Timeline Ghost Formation Preview (when previewSeconds > 0)
  if (phase === 'prep' && previewSeconds > 0) {
    for (const sq of prepPlayerSquads) {
      const pred = predictSquadPositionAtTime(sq, previewSeconds);
      const slots = computeFormationSlots(sq.type, sq.troops, sq.order.formationCols);
      const cos = Math.cos(pred.facing);
      const sin = Math.sin(pred.facing);

      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = pred.waiting ? '#fbbf24' : '#38bdf8';
      for (const slot of slots) {
        const gx = pred.position.x + slot.x * cos - slot.y * sin;
        const gy = pred.position.y + slot.x * sin + slot.y * cos;
        ctx.fillRect(gx - 2, gy - 2, 4, 4);
      }
      ctx.globalAlpha = 0.9;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = pred.waiting ? '#fde047' : '#7dd3fc';
      ctx.fillText(
        `${sq.name} (${previewSeconds}초${pred.waiting ? ' 대기중' : ''})`,
        pred.position.x,
        pred.position.y - UNIT_STATS[sq.type].radius - 8,
      );
      ctx.restore();
    }
  }

  // 5. Subtle ground dust from moving cavalry (no arcade sparks/explosions)
  for (const p of soldierManager.particles) {
    const alpha = Math.max(0, 1 - p.life / p.maxLife) * 0.32;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#c8b89a';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size + p.life * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 6. Floating squad banners
  for (const u of units) {
    drawSquadBanner(ctx, u, phase === 'prep' && selectedSet.has(u.id));
  }

  // 7. Box Marquee multi-select rectangle during prep
  if (phase === 'prep' && marqueeBox) {
    const x = Math.min(marqueeBox.start.x, marqueeBox.end.x);
    const y = Math.min(marqueeBox.start.y, marqueeBox.end.y);
    const w = Math.abs(marqueeBox.end.x - marqueeBox.start.x);
    const h = Math.abs(marqueeBox.end.y - marqueeBox.start.y);
    ctx.save();
    ctx.fillStyle = 'rgba(212, 168, 83, 0.16)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2 / camera.zoom;
    ctx.setLineDash([8 / camera.zoom, 5 / camera.zoom]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  // 8. Floating tactical event notifications
  if (phase !== 'prep' && battleState) {
    const squadById = new Map(battleState.squads.map((s) => [s.id, s]));
    const recentEvents = battleState.events.filter((ev) => battleState.elapsed - ev.time <= 2.4);
    for (const ev of recentEvents) {
      const age = battleState.elapsed - ev.time;
      const alpha = Math.max(0, 1 - age / 2.4);
      const lift = age * 22;
      const arcDetail = ev.detail?.split(':')[0];

      let label = '';
      let color = '#f8fafc';
      if (ev.type === 'charge') {
        if (arcDetail === 'rear') {
          label = '후면 돌격!';
          color = '#fb923c';
        } else if (arcDetail === 'flank') {
          label = '측면 돌격!';
          color = '#fbbf24';
        } else if (arcDetail === 'braced_recoil') {
          label = '정면 돌격 저지!';
          color = '#93c5fd';
        } else {
          label = '돌격!';
          color = '#fdba74';
        }
      } else if (ev.type === 'rout') {
        label = '패주!';
        color = '#fde047';
      } else if (ev.type === 'rally') {
        label = '재집결!';
        color = '#4ade80';
      } else if (ev.type === 'shatter') {
        label = '완전 패주!';
        color = '#f87171';
      } else if (ev.type === 'eliminated') {
        label = '부대 전멸!';
        color = '#ef4444';
      } else if (ev.type === 'army_losses') {
        label = ev.team === 'enemy' ? '적군 사기 붕괴!' : '아군 사기 붕괴!';
        color = ev.team === 'enemy' ? '#4ade80' : '#f87171';
      }

      if (!label) continue;

      let x = ARENA_WIDTH / 2;
      let y = 96;
      if (ev.type !== 'army_losses') {
        const sq = squadById.get(ev.squadId);
        if (!sq) continue;
        x = sq.position.x;
        y = sq.position.y - sq.radius - 46;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = ev.type === 'army_losses' ? 'bold 28px Georgia, serif' : 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 12, 9, 0.92)';
      ctx.strokeText(label, x, y - lift);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y - lift);
      ctx.restore();
    }
  }

  ctx.restore();
}
