import { MoraleState, Team, UnitType, Vec2 } from '../engine/types';

export interface SoldierAgent {
  index: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  alive: boolean;
  inMelee: boolean;
  slotLocalX: number; // local forward (+x) offset in formation
  slotLocalY: number; // local lateral (+y) offset in formation
  phase: number;
  knockbackTimer: number;
  personalTargetIdx: number;
  deathTime: number;
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'spark' | 'dust' | 'shock';
}

export interface SquadVisualSnapshot {
  id: string;
  team: Team;
  type: UnitType;
  position: Vec2;
  facing: number;
  troops: number;
  maxTroops: number;
  moraleState: MoraleState;
  engagedTargetId: string | null;
  isMoving: boolean;
  exitedArena: boolean;
  formationCols?: number;
}

export interface SoldierVisualManager {
  squads: Map<string, SoldierAgent[]>;
  formationKeys: Map<string, string>;
  particles: SparkParticle[];
  shakeIntensity: number;
  time: number;
}

export function computeFormationSlots(
  type: UnitType,
  count: number,
  formationCols?: number,
): Vec2[] {
  const slots: Vec2[] = [];
  if (count <= 0) return slots;

  if (type === 'cavalry' && (!formationCols || formationCols <= 0)) {
    let placed = 0;
    let row = 0;
    while (placed < count) {
      const colsInRow = Math.min(2 + row * 2, 14, count - placed);
      const localX = 30 - row * 7.8;
      for (let c = 0; c < colsInRow; c++) {
        const localY = (c - (colsInRow - 1) / 2) * 8.2;
        slots.push({ x: localX, y: localY });
        placed++;
      }
      row++;
    }
    return slots;
  }

  const defaultCols = type === 'cavalry' ? 10 : type === 'heavy_infantry' ? 10 : 12;
  const cols = Math.max(2, Math.min(count, Math.round(formationCols || defaultCols)));
  const rows = Math.ceil(count / cols);
  const colSpacing = type === 'cavalry' ? 7.8 : type === 'heavy_infantry' ? 6.2 : 6.6;
  const rowSpacing = type === 'cavalry' ? 7.8 : type === 'heavy_infantry' ? 6.0 : 6.4;

  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const colsInThisRow = r === rows - 1 ? count - r * cols : cols;
    const localX = ((rows - 1) / 2 - r) * rowSpacing;
    const localY = (c - (colsInThisRow - 1) / 2) * colSpacing;
    slots.push({ x: localX, y: localY });
  }
  return slots;
}

export function createSoldierVisualManager(): SoldierVisualManager {
  return {
    squads: new Map(),
    formationKeys: new Map(),
    particles: [],
    shakeIntensity: 0,
    time: 0,
  };
}

function hashSeed(str: string, idx: number): number {
  let h = 2166136261 ^ idx;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function toWorldSlot(center: Vec2, facing: number, localX: number, localY: number): Vec2 {
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  return {
    x: center.x + localX * cos - localY * sin,
    y: center.y + localX * sin + localY * cos,
  };
}

/**
 * Applies physical knockback velocity & dust shockwave to defender soldiers on charge impact,
 * plus camera screen shake for authentic Total War cavalry impact feel.
 */
export function triggerChargeImpact(
  manager: SoldierVisualManager,
  attackerPos: Vec2,
  defenderSquadId: string,
  power = 1.0,
): void {
  const defenders = manager.squads.get(defenderSquadId);
  if (!defenders) return;

  manager.shakeIntensity = Math.min(14, manager.shakeIntensity + 7.5 * power);

  // Compute blast direction from attacker into defender center
  let avgX = 0;
  let avgY = 0;
  let aliveCount = 0;
  for (const d of defenders) {
    if (!d.alive) continue;
    avgX += d.x;
    avgY += d.y;
    aliveCount++;
  }
  if (aliveCount === 0) return;
  avgX /= aliveCount;
  avgY /= aliveCount;

  const baseAngle = Math.atan2(avgY - attackerPos.y, avgX - attackerPos.x);
  const impactX = (attackerPos.x + avgX) * 0.5;
  const impactY = (attackerPos.y + avgY) * 0.5;

  // Blast soldiers closest to impact backward with scattering velocities
  for (const d of defenders) {
    if (!d.alive) continue;
    const dist = Math.hypot(d.x - impactX, d.y - impactY);
    if (dist < 85) {
      const falloff = Math.max(0.25, 1 - dist / 85);
      const scatter = (Math.sin(d.phase * 11) * 0.55);
      const ang = baseAngle + scatter;
      const impulse = (130 + falloff * 140) * power;
      d.vx += Math.cos(ang) * impulse;
      d.vy += Math.sin(ang) * impulse;
      d.knockbackTimer = 0.45 * falloff;
    }
  }

  // Heavy dust & spark shockwave at impact site
  for (let i = 0; i < 16; i++) {
    if (manager.particles.length >= 160) break;
    const ang = baseAngle + (i / 16 - 0.5) * Math.PI * 1.4;
    const spd = 30 + (i % 5) * 18;
    manager.particles.push({
      x: impactX + Math.cos(ang) * 8,
      y: impactY + Math.sin(ang) * 8,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0,
      maxLife: 0.55,
      size: i % 3 === 0 ? 3.5 : 8,
      kind: i % 3 === 0 ? 'spark' : 'shock',
    });
  }
}

export function syncAndStepSoldiers(
  manager: SoldierVisualManager,
  squads: SquadVisualSnapshot[],
  dt: number,
  isPrep: boolean,
): void {
  manager.time += dt;
  manager.shakeIntensity = Math.max(0, manager.shakeIntensity - dt * 26);

  const byId = new Map(squads.map((s) => [s.id, s]));

  for (const sq of squads) {
    let agents = manager.squads.get(sq.id);
    const fKey = `${sq.type}:${sq.maxTroops}:${sq.formationCols ?? 0}`;
    if (!agents || agents.length !== sq.maxTroops) {
      const slots = computeFormationSlots(sq.type, sq.maxTroops, sq.formationCols);
      agents = slots.map((slot, i) => {
        const w = toWorldSlot(sq.position, sq.facing, slot.x, slot.y);
        return {
          index: i,
          x: w.x,
          y: w.y,
          vx: 0,
          vy: 0,
          facing: sq.facing,
          alive: i < sq.troops,
          inMelee: false,
          slotLocalX: slot.x,
          slotLocalY: slot.y,
          phase: hashSeed(sq.id, i) * Math.PI * 2,
          knockbackTimer: 0,
          personalTargetIdx: -1,
          deathTime: -1,
        };
      });
      manager.squads.set(sq.id, agents);
      manager.formationKeys.set(sq.id, fKey);
      continue;
    }

    if (manager.formationKeys.get(sq.id) !== fKey) {
      const slots = computeFormationSlots(sq.type, sq.maxTroops, sq.formationCols);
      for (let i = 0; i < agents.length && i < slots.length; i++) {
        agents[i].slotLocalX = slots[i].x;
        agents[i].slotLocalY = slots[i].y;
      }
      manager.formationKeys.set(sq.id, fKey);
    }

    // Sync alive count with authoritative squad.troops
    let livingCount = 0;
    for (const a of agents) {
      if (a.alive) livingCount++;
    }
    if (livingCount > sq.troops) {
      let toKill = livingCount - sq.troops;
      for (const a of agents) {
        if (toKill <= 0) break;
        if (a.alive) {
          a.alive = false;
          a.inMelee = false;
          a.deathTime = manager.time;
          toKill--;
        }
      }
    } else if (livingCount < sq.troops && isPrep) {
      let toRevive = sq.troops - livingCount;
      for (let i = agents.length - 1; i >= 0 && toRevive > 0; i--) {
        if (!agents[i].alive) {
          agents[i].alive = true;
          agents[i].deathTime = -1;
          toRevive--;
        }
      }
    }

    const engagedEnemy = sq.engagedTargetId ? byId.get(sq.engagedTargetId) : null;
    const enemyAgents = engagedEnemy ? manager.squads.get(engagedEnemy.id) : null;
    const isRouting = sq.moraleState === 'routing' || sq.moraleState === 'shattered';
    const cos = Math.cos(sq.facing);
    const sin = Math.sin(sq.facing);

    // Precompute living enemy list for fast distributed 1v1 target assignment across the full battle line
    let livingEnemies: SoldierAgent[] | null = null;
    if (engagedEnemy && enemyAgents) {
      livingEnemies = [];
      for (const ea of enemyAgents) {
        if (ea.alive) livingEnemies.push(ea);
      }
    }

    const clashMidX = engagedEnemy ? (sq.position.x + engagedEnemy.position.x) * 0.5 : sq.position.x;
    const clashMidY = engagedEnemy ? (sq.position.y + engagedEnemy.position.y) * 0.5 : sq.position.y;
    const clashAngle = engagedEnemy
      ? Math.atan2(engagedEnemy.position.y - sq.position.y, engagedEnemy.position.x - sq.position.x)
      : sq.facing;
    const cCos = Math.cos(clashAngle);
    const cSin = Math.sin(clashAngle);

    let livingRankPos = 0;

    for (const a of agents) {
      if (!a.alive) continue;
      a.inMelee = false;

      if (a.knockbackTimer > 0) {
        a.knockbackTimer = Math.max(0, a.knockbackTimer - dt);
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.vx *= 0.88;
        a.vy *= 0.88;
        livingRankPos++;
        continue;
      }

      let tx = sq.position.x + a.slotLocalX * cos - a.slotLocalY * sin;
      let ty = sq.position.y + a.slotLocalX * sin + a.slotLocalY * cos;

      if (isPrep) {
        const lerp = Math.min(1, dt * 18);
        a.x += (tx - a.x) * lerp;
        a.y += (ty - a.y) * lerp;
        a.facing = sq.facing;
        livingRankPos++;
        continue;
      }

      if (isRouting) {
        const scatterAngle = a.phase + Math.sin(manager.time * 2.5 + a.phase) * 0.6;
        const scatterR = 16 + (a.index % 7) * 4.5;
        tx += Math.cos(scatterAngle) * scatterR;
        ty += Math.sin(scatterAngle) * scatterR;
        a.facing = sq.facing;
      } else if (engagedEnemy && livingEnemies && livingEnemies.length > 0) {
        // FULL-REGIMENT INTERLOCKING MELEE:
        // Re-pack living soldiers into compressed battle-line ranks pressing into the clash line
        // and wrapping around the enemy flanks, each dueling its own individual opponent!
        a.inMelee = true;
        const lineCols = Math.max(10, Math.min(22, Math.ceil(Math.sqrt(livingCount * 2.4))));
        const rank = Math.floor(livingRankPos / lineCols);
        const col = livingRankPos % lineCols;
        const lateral = (col - (lineCols - 1) / 2) * 5.8;
        // Edge soldiers curve inward to envelop the enemy flanks!
        const edgeRatio = Math.abs(col - (lineCols - 1) / 2) / Math.max(1, lineCols / 2);
        const wrapForward = edgeRatio > 0.72 ? (edgeRatio - 0.72) * 26 : 0;
        const depthBack = 4.5 + rank * 5.6 - wrapForward;

        // Distributed personal enemy soldier target
        const targetIdx = (a.index * 13 + rank * 3) % livingEnemies.length;
        const opp = livingEnemies[targetIdx];

        const lineX = clashMidX - cCos * depthBack - cSin * lateral;
        const lineY = clashMidY - cSin * depthBack + cCos * lateral;

        // Front 2 ranks actively step into direct 1v1 duels with their assigned opponent
        if (rank <= 1) {
          const duelAng = Math.atan2(opp.y - a.y, opp.x - a.x);
          const lunge = Math.sin(manager.time * 8.5 + a.phase) * 2.6;
          tx = lineX * 0.55 + (opp.x - Math.cos(duelAng) * 6.5) * 0.45 + Math.cos(duelAng) * lunge;
          ty = lineY * 0.55 + (opp.y - Math.sin(duelAng) * 6.5) * 0.45 + Math.sin(duelAng) * lunge;
          a.facing = duelAng;

          // Steel clash sparks at individual sword/spear contact
          const d2 = (opp.x - a.x) * (opp.x - a.x) + (opp.y - a.y) * (opp.y - a.y);
          if (
            d2 < 14 * 14 &&
            manager.particles.length < 140 &&
            Math.sin(manager.time * 19 + a.phase * 13) > 0.965
          ) {
            manager.particles.push({
              x: (a.x + opp.x) * 0.5,
              y: (a.y + opp.y) * 0.5,
              vx: Math.cos(a.phase * 7) * 44,
              vy: Math.sin(a.phase * 7) * 44,
              life: 0,
              maxLife: 0.22,
              size: 2.3,
              kind: 'spark',
            });
          }
        } else {
          // Rear ranks press tightly forward behind their comrades with organic jostling
          const press = Math.sin(manager.time * 5 + a.phase) * 1.8;
          tx = lineX + cCos * press;
          ty = lineY + cSin * press;
          a.facing = Math.atan2(opp.y - a.y, opp.x - a.x);
        }
      } else if (sq.isMoving) {
        const bob = Math.sin(manager.time * 6 + a.phase) * 1.6;
        tx += -sin * bob;
        ty += cos * bob;
        a.facing = sq.facing;

        if (
          sq.type === 'cavalry' &&
          a.index % 4 === 0 &&
          manager.particles.length < 140 &&
          Math.sin(manager.time * 13 + a.phase * 11) > 0.955
        ) {
          manager.particles.push({
            x: a.x - cos * 5,
            y: a.y - sin * 5,
            vx: -cos * 14,
            vy: -sin * 14,
            life: 0,
            maxLife: 0.42,
            size: 4,
            kind: 'dust',
          });
        }
      } else {
        a.facing = sq.facing;
      }

      const stiffness = isRouting ? 4.8 : a.inMelee ? 9.2 : 7.5;
      const damping = 0.8;
      a.vx = (a.vx + (tx - a.x) * stiffness * dt * 10) * damping;
      a.vy = (a.vy + (ty - a.y) * stiffness * dt * 10) * damping;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      livingRankPos++;
    }
  }

  for (let i = manager.particles.length - 1; i >= 0; i--) {
    const p = manager.particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      manager.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}
