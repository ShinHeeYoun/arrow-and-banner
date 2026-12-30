import { ARENA_HEIGHT, ARENA_WIDTH, FATIGUE_MODIFIERS, UNIT_STATS } from '../engine/constants';
import { BattleState, SquadOrder, SquadSetup, SquadState, UnitType, Vec2 } from '../engine/types';
import { BattlePhase, PLAYER_DEPLOY_MIN_Y } from './inputHelpers';
import { SoldierAgent, SoldierVisualManager } from './soldierVisuals';

export interface RenderOptions {
  phase: BattlePhase;
  prepPlayerSquads: SquadSetup[];
  prepEnemySquads: SquadSetup[];
  battleState: BattleState | null;
  selectedSquadId: string | null;
  activeDragPath: Vec2[] | null;
  activeDragSquadId: string | null;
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
  // Deep oiled parchment / war-table surface
  const grad = ctx.createRadialGradient(
    ARENA_WIDTH / 2,
    ARENA_HEIGHT / 2,
    80,
    ARENA_WIDTH / 2,
    ARENA_HEIGHT / 2,
    ARENA_WIDTH * 0.72,
  );
  grad.addColorStop(0, '#2a2620');
  grad.addColorStop(0.65, '#211d18');
  grad.addColorStop(1, '#15120f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Subtle topographic contour rings for tactical terrain immersion
  ctx.save();
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.055)';
  ctx.lineWidth = 1.2;
  const hills = [
    { x: 260, y: 310, rx: 160, ry: 95 },
    { x: 930, y: 420, rx: 185, ry: 110 },
    { x: 600, y: 210, rx: 220, ry: 70 },
  ];
  for (const h of hills) {
    for (const scale of [1, 0.7, 0.42]) {
      ctx.beginPath();
      ctx.ellipse(h.x, h.y, h.rx * scale, h.ry * scale, 0.15, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Fine tactical map grid
  ctx.strokeStyle = 'rgba(232, 220, 196, 0.045)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= ARENA_WIDTH; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y <= ARENA_HEIGHT; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_WIDTH, y);
    ctx.stroke();
  }

  // Horizontal no-man's-land center line
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.18)';
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(0, ARENA_HEIGHT / 2);
  ctx.lineTo(ARENA_WIDTH, ARENA_HEIGHT / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Compass rose watermark top-left
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.22)';
  ctx.fillStyle = 'rgba(212, 168, 83, 0.32)';
  ctx.beginPath();
  ctx.arc(46, 46, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 46, 24);
  ctx.restore();

  // Bottom player deployment zone during prep
  if (phase === 'prep') {
    ctx.save();
    ctx.fillStyle = 'rgba(43, 91, 132, 0.15)';
    ctx.fillRect(0, PLAYER_DEPLOY_MIN_Y, ARENA_WIDTH, ARENA_HEIGHT - PLAYER_DEPLOY_MIN_Y);

    ctx.strokeStyle = 'rgba(212, 168, 83, 0.65)';
    ctx.setLineDash([10, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, PLAYER_DEPLOY_MIN_Y);
    ctx.lineTo(ARENA_WIDTH, PLAYER_DEPLOY_MIN_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillStyle = 'rgba(232, 220, 196, 0.72)';
    ctx.textAlign = 'left';
    ctx.fillText('▲ 적군 북부 진영 (이동 경로 미공개)', 84, 34);
    ctx.fillStyle = 'rgba(147, 197, 253, 0.82)';
    ctx.fillText('▼ 아군 남부 배치 구역 — 부대 위에서 드래그하여 화살표 작전 수립', 24, PLAYER_DEPLOY_MIN_Y + 24);
    ctx.restore();
  }
}

function drawArrowPath(
  ctx: CanvasRenderingContext2D,
  start: Vec2,
  waypoints: Vec2[],
  order: SquadOrder,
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
  ctx.globalAlpha = isBattle ? 0.34 : isSelected ? 0.96 : 0.66;
  ctx.lineWidth = isSelected ? 4.5 : 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!isFollow) {
    ctx.setLineDash([10, 6]);
  }
  ctx.stroke();

  const tip = waypoints[waypoints.length - 1];
  const prev = waypoints.length >= 2 ? waypoints[waypoints.length - 2] : start;
  const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const headLen = isSelected ? 15 : 12;

  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - headLen * Math.cos(angle - 0.45), tip.y - headLen * Math.sin(angle - 0.45));
  ctx.lineTo(tip.x - headLen * Math.cos(angle + 0.45), tip.y - headLen * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();

  if (!isBattle) {
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5ecd7';
    const badge = order.postPathMode === 'hold' ? '■ 대기' : '⚔ 교전';
    ctx.fillText(badge, tip.x, tip.y - 14);
  }
  ctx.restore();
}

function drawSingleSoldier(
  ctx: CanvasRenderingContext2D,
  a: SoldierAgent,
  type: UnitType,
  fill: string,
  stroke: string,
): void {
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(a.facing);

  if (!a.alive) {
    // Fallen soldier mark on parchment
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-3, -3);
    ctx.lineTo(3, 3);
    ctx.moveTo(3, -3);
    ctx.lineTo(-3, 3);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;

  if (type === 'heavy_infantry') {
    const s = 7.2;
    ctx.beginPath();
    ctx.rect(-s / 2, -s / 2, s, s);
    ctx.fill();
    ctx.stroke();
    // Tiny front shield highlight
    ctx.beginPath();
    ctx.moveTo(s / 2, -s / 2);
    ctx.lineTo(s / 2, s / 2);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else if (type === 'infantry') {
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Cavalry sharp miniature triangle
    ctx.beginPath();
    ctx.moveTo(5.8, 0);
    ctx.lineTo(-4.4, -3.6);
    ctx.lineTo(-4.4, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSquadBanner(ctx: CanvasRenderingContext2D, u: DrawableUnit, isSelected: boolean): void {
  if (u.troops <= 0 || u.exitedArena) return;

  const isPlayer = u.team === 'player';
  const bannerY = u.position.y - u.radius - 22;

  ctx.save();
  // Selection formation ring on ground
  if (isSelected) {
    ctx.beginPath();
    ctx.arc(u.position.x, u.position.y, u.radius + 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Charge impact halo
  if (u.chargeFlash) {
    ctx.beginPath();
    ctx.arc(u.position.x, u.position.y, u.radius + 14, 0, Math.PI * 2);
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Subtle facing pointer on ground
  const fx = u.position.x + Math.cos(u.facing) * (u.radius + 9);
  const fy = u.position.y + Math.sin(u.facing) * (u.radius + 9);
  ctx.fillStyle = isPlayer ? 'rgba(147, 197, 253, 0.85)' : 'rgba(252, 165, 165, 0.85)';
  ctx.beginPath();
  ctx.arc(fx, fy, 3, 0, Math.PI * 2);
  ctx.fill();

  // Compact Total War-style floating pennant banner
  const bw = 46;
  const bh = 22;
  const bx = u.position.x - bw / 2;
  const by = bannerY - bh / 2;

  ctx.fillStyle = isPlayer ? 'rgba(23, 47, 74, 0.92)' : 'rgba(92, 20, 20, 0.92)';
  ctx.strokeStyle =
    u.moraleState === 'routing'
      ? '#fde047'
      : u.moraleState === 'wavering'
        ? '#f59e0b'
        : isSelected
          ? '#facc15'
          : '#d4a853';
  ctx.lineWidth = isSelected ? 2 : 1.2;
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeRect(bx, by, bw, bh);

  // Shape emblem + troop count
  const icon = u.type === 'heavy_infantry' ? '■' : u.type === 'infantry' ? '●' : '▲';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${icon} ${u.troops}`, u.position.x, bannerY - 2);

  // Level star badge
  if (u.level > 1) {
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText(`★${u.level}`, bx + bw + 9, bannerY - 2);
  }

  // Morale bar inside bottom of banner
  const moraleRatio = Math.max(0, Math.min(1, u.morale / Math.max(1, u.maxMorale)));
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillRect(bx + 3, by + bh - 6, bw - 6, 3);
  ctx.fillStyle =
    u.moraleState === 'steady'
      ? '#22c55e'
      : u.moraleState === 'wavering'
        ? '#f59e0b'
        : '#ef4444';
  ctx.fillRect(bx + 3, by + bh - 6, (bw - 6) * moraleRatio, 3);

  // Thin stamina line underneath banner
  const staminaRatio = Math.max(0, Math.min(1, u.stamina / 100));
  ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.fillRect(bx + 3, by + bh + 1, (bw - 6) * staminaRatio, 2);

  // Status tag
  if (u.moraleState === 'routing' || u.moraleState === 'shattered') {
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(u.moraleState === 'routing' ? '패주!' : '완전패주', u.position.x, by - 7);
  } else if (u.fatigueState === 'tired' || u.fatigueState === 'exhausted') {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '9px sans-serif';
    ctx.fillText(FATIGUE_MODIFIERS[u.fatigueState].label, u.position.x, by - 7);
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
    battleState,
    selectedSquadId,
    activeDragPath,
    activeDragSquadId,
    soldierManager,
  } = opts;

  drawWarMapBackground(ctx, phase);

  const units: DrawableUnit[] =
    phase === 'prep' || !battleState
      ? [...prepPlayerSquads.map(toDrawableFromSetup), ...prepEnemySquads.map(toDrawableFromSetup)]
      : battleState.squads.map((s) => toDrawableFromState(s, battleState.elapsed));

  // 1. Draw player arrows (never draw enemy arrows during prep; during battle only show remaining waypoints)
  for (const u of units) {
    if (u.team !== 'player' || u.troops <= 0 || u.exitedArena) continue;
    const isDraggingThis =
      phase === 'prep' && activeDragSquadId === u.id && activeDragPath && activeDragPath.length > 1;
    const waypoints = isDraggingThis
      ? activeDragPath.slice(1)
      : phase === 'prep'
        ? u.order.waypoints
        : u.order.waypoints.slice(u.currentWaypointIndex);
    drawArrowPath(ctx, u.position, waypoints, u.order, u.id === selectedSquadId, phase !== 'prep');
  }

  // 2. Draw fallen soldier marks first (underneath living soldiers)
  for (const u of units) {
    const agents = soldierManager.squads.get(u.id);
    if (!agents) continue;
    const fill = u.team === 'player' ? '#60a5fa' : '#f87171';
    for (const a of agents) {
      if (!a.alive) {
        drawSingleSoldier(ctx, a, u.type, fill, fill);
      }
    }
  }

  // 3. Draw living individual soldiers
  for (const u of units) {
    if (u.exitedArena) continue;
    const agents = soldierManager.squads.get(u.id);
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
        drawSingleSoldier(ctx, a, u.type, fill, stroke);
      }
    }
  }

  // 4. Draw dust & steel clash sparks
  for (const p of soldierManager.particles) {
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (p.kind === 'spark') {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(214, 196, 165, 0.5)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5 + p.life * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Draw Total War floating squad banners above clusters
  for (const u of units) {
    drawSquadBanner(ctx, u, phase === 'prep' && u.id === selectedSquadId);
  }

  // 6. Floating tactical event notifications
  if (phase !== 'prep' && battleState) {
    const squadById = new Map(battleState.squads.map((s) => [s.id, s]));
    const recentEvents = battleState.events.filter((ev) => battleState.elapsed - ev.time <= 2.3);
    for (const ev of recentEvents) {
      const age = battleState.elapsed - ev.time;
      const alpha = Math.max(0, 1 - age / 2.3);
      const lift = age * 20;

      let label = '';
      let color = '#f8fafc';
      if (ev.type === 'charge') {
        if (ev.detail === 'rear') {
          label = '후면 돌격!';
          color = '#fb923c';
        } else if (ev.detail === 'flank') {
          label = '측면 돌격!';
          color = '#fbbf24';
        } else if (ev.detail === 'braced_recoil') {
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
      let y = 84;
      if (ev.type !== 'army_losses') {
        const sq = squadById.get(ev.squadId);
        if (!sq) continue;
        x = sq.position.x;
        y = sq.position.y - sq.radius - 36;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = ev.type === 'army_losses' ? 'bold 22px Georgia, serif' : 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(15, 12, 9, 0.92)';
      ctx.strokeText(label, x, y - lift);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y - lift);
      ctx.restore();
    }
  }
}
