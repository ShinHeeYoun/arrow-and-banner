import { ARENA_HEIGHT, ARENA_WIDTH, FATIGUE_MODIFIERS, UNIT_STATS } from '../engine/constants';
import { BattleState, SquadOrder, SquadSetup, SquadState, UnitType, Vec2 } from '../engine/types';
import { BattlePhase, PLAYER_DEPLOY_MAX_X } from './inputHelpers';

export interface RenderOptions {
  phase: BattlePhase;
  prepPlayerSquads: SquadSetup[];
  prepEnemySquads: SquadSetup[];
  battleState: BattleState | null;
  selectedSquadId: string | null;
  activeDragPath: Vec2[] | null;
  activeDragSquadId: string | null;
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
  const color = isFollow ? '#38bdf8' : '#f59e0b';

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  for (const pt of waypoints) {
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = color;
  ctx.globalAlpha = isBattle ? 0.35 : isSelected ? 0.95 : 0.65;
  ctx.lineWidth = isSelected ? 4 : 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!isFollow) {
    ctx.setLineDash([10, 6]);
  }
  ctx.stroke();

  // Arrowhead at last waypoint
  const tip = waypoints[waypoints.length - 1];
  const prev = waypoints.length >= 2 ? waypoints[waypoints.length - 2] : start;
  const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const headLen = isSelected ? 14 : 11;

  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - headLen * Math.cos(angle - 0.45), tip.y - headLen * Math.sin(angle - 0.45));
  ctx.lineTo(tip.x - headLen * Math.cos(angle + 0.45), tip.y - headLen * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();

  // End-of-path doctrine badge during prep
  if (!isBattle) {
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    const badge = order.postPathMode === 'hold' ? '대기' : '교전';
    ctx.fillText(badge, tip.x, tip.y - 12);
  }

  ctx.restore();
}

function drawUnitShape(ctx: CanvasRenderingContext2D, u: DrawableUnit, isSelected: boolean): void {
  if (u.troops <= 0 || u.exitedArena) return;

  const isPlayer = u.team === 'player';
  let fill = isPlayer ? '#2563eb' : '#dc2626';
  let stroke = isPlayer ? '#93c5fd' : '#fca5a5';

  if (u.moraleState === 'wavering') {
    stroke = '#fbbf24';
  } else if (u.moraleState === 'routing') {
    fill = isPlayer ? '#475569' : '#7f1d1d';
    stroke = '#fde047';
  } else if (u.moraleState === 'shattered') {
    fill = '#334155';
    stroke = '#94a3b8';
  }

  ctx.save();
  ctx.translate(u.position.x, u.position.y);

  // Selection halo
  if (isSelected) {
    ctx.beginPath();
    ctx.arc(0, 0, u.radius + 7, 0, Math.PI * 2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Charge impact flash
  if (u.chargeFlash) {
    ctx.beginPath();
    ctx.arc(0, 0, u.radius + 11, 0, Math.PI * 2);
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Rotate to facing
  ctx.save();
  ctx.rotate(u.facing);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.5;

  const r = u.radius;
  if (u.type === 'heavy_infantry') {
    // Square (네모: 중보병)
    const size = r * 1.7;
    ctx.beginPath();
    ctx.rect(-size / 2, -size / 2, size, size);
    ctx.fill();
    ctx.stroke();

    // Thick front shield bar (+x side)
    ctx.beginPath();
    ctx.moveTo(size / 2, -size / 2 + 2);
    ctx.lineTo(size / 2, size / 2 - 2);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (u.type === 'infantry') {
    // Circle (원: 보병)
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Front facing arc
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, -0.55, 0.55);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  } else {
    // Triangle (세모: 기병) pointing along +x
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(-r * 0.9, -r * 0.88);
    ctx.lineTo(-r * 0.9, r * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Front tip highlight
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(r * 0.35, -r * 0.34);
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(r * 0.35, r * 0.34);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();

  // Troop count inside shape
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(u.troops), 0, 0);

  // Level badge top-right
  if (u.level > 1) {
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(`Lv${u.level}`, r + 4, -r + 2);
  }

  // Morale bar underneath
  const barW = 34;
  const barH = 4;
  const bx = -barW / 2;
  const by = r + 6;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(bx, by, barW, barH);
  const moraleRatio = Math.max(0, Math.min(1, u.morale / Math.max(1, u.maxMorale)));
  ctx.fillStyle =
    u.moraleState === 'steady'
      ? '#22c55e'
      : u.moraleState === 'wavering'
        ? '#f59e0b'
        : '#ef4444';
  ctx.fillRect(bx, by, barW * moraleRatio, barH);

  // Stamina bar (thin line below morale)
  const staminaRatio = Math.max(0, Math.min(1, u.stamina / 100));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.fillRect(bx, by + 5, barW, 2.5);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(bx, by + 5, barW * staminaRatio, 2.5);

  // Status label if routing/shattered or exhausted
  if (u.moraleState === 'routing' || u.moraleState === 'shattered') {
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(u.moraleState === 'routing' ? '패주!' : '완전패주', 0, -r - 9);
  } else if (u.fatigueState === 'tired' || u.fatigueState === 'exhausted') {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText(FATIGUE_MODIFIERS[u.fatigueState].label, 0, -r - 9);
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
  const { phase, prepPlayerSquads, prepEnemySquads, battleState, selectedSquadId, activeDragPath, activeDragSquadId } = opts;

  // 1. Tactical map background
  ctx.fillStyle = '#141c24';
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Subtle grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= ARENA_WIDTH; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y <= ARENA_HEIGHT; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_WIDTH, y);
    ctx.stroke();
  }

  // Center line
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(ARENA_WIDTH / 2, 0);
  ctx.lineTo(ARENA_WIDTH / 2, ARENA_HEIGHT);
  ctx.stroke();
  ctx.setLineDash([]);

  // 2. Player deployment zone during prep
  if (phase === 'prep') {
    ctx.fillStyle = 'rgba(37, 99, 235, 0.09)';
    ctx.fillRect(0, 0, PLAYER_DEPLOY_MAX_X, ARENA_HEIGHT);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PLAYER_DEPLOY_MAX_X, 0);
    ctx.lineTo(PLAYER_DEPLOY_MAX_X, ARENA_HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(147, 197, 253, 0.7)';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('아군 배치 구역 (부대 드래그로 화살표 명령)', 16, 24);
    ctx.fillStyle = 'rgba(252, 165, 165, 0.7)';
    ctx.fillText('적군 초기 진형 (이동 경로 미공개)', ARENA_WIDTH - 220, 24);
  }

  // 3. Collect drawables
  const units: DrawableUnit[] =
    phase === 'prep' || !battleState
      ? [...prepPlayerSquads.map(toDrawableFromSetup), ...prepEnemySquads.map(toDrawableFromSetup)]
      : battleState.squads.map((s) => toDrawableFromState(s, battleState.elapsed));

  // 4. Draw player arrows (never draw enemy arrows during prep; during battle only show remaining waypoints)
  for (const u of units) {
    if (u.team !== 'player' || u.troops <= 0 || u.exitedArena) continue;
    const isDraggingThis = phase === 'prep' && activeDragSquadId === u.id && activeDragPath && activeDragPath.length > 1;
    const waypoints = isDraggingThis
      ? activeDragPath.slice(1)
      : phase === 'prep'
        ? u.order.waypoints
        : u.order.waypoints.slice(u.currentWaypointIndex);
    drawArrowPath(ctx, u.position, waypoints, u.order, u.id === selectedSquadId, phase !== 'prep');
  }

  // 5. Draw units
  for (const u of units) {
    drawUnitShape(ctx, u, phase === 'prep' && u.id === selectedSquadId);
  }

  // 6. Floating tactical event feedback during battle
  if (phase !== 'prep' && battleState) {
    const squadById = new Map(battleState.squads.map((s) => [s.id, s]));
    const recentEvents = battleState.events.filter((ev) => battleState.elapsed - ev.time <= 2.2);
    for (const ev of recentEvents) {
      const age = battleState.elapsed - ev.time;
      const alpha = Math.max(0, 1 - age / 2.2);
      const lift = age * 18;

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
      let y = 56;
      if (ev.type !== 'army_losses') {
        const sq = squadById.get(ev.squadId);
        if (!sq) continue;
        x = sq.position.x;
        y = sq.position.y - sq.radius - 16;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = ev.type === 'army_losses' ? 'bold 18px sans-serif' : 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeText(label, x, y - lift);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y - lift);
      ctx.restore();
    }
  }
}
