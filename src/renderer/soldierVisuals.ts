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
  kind: 'dust';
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
 * Grounded, weighty physical shove on cavalry charge impact (no arcade explosions or screen shake).
 * Pushes only the frontmost colliding defender soldiers back slightly as the horsemen wedge in.
 */
export function triggerChargeImpact(
  manager: SoldierVisualManager,
  attackerPos: Vec2,
  defenderSquadId: string,
  power = 1.0,
): void {
  const defenders = manager.squads.get(defenderSquadId);
  if (!defenders) return;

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

  for (const d of defenders) {
    if (!d.alive) continue;
    const dist = Math.hypot(d.x - impactX, d.y - impactY);
    if (dist < 52) {
      const falloff = Math.max(0.2, 1 - dist / 52);
      const scatter = Math.sin(d.phase * 7) * 0.35;
      const ang = baseAngle + scatter;
      const push = (28 + falloff * 32) * power;
      d.vx += Math.cos(ang) * push;
      d.vy += Math.sin(ang) * push;
      d.knockbackTimer = 0.25 * falloff;
    }
  }
}

export function syncAndStepSoldiers(
  manager: SoldierVisualManager,
  squads: SquadVisualSnapshot[],
  dt: number,
  isPrep: boolean,
): void {
  manager.time += dt;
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

    // Sync alive count with authoritative squad.troops (front-rank falls first)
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

    // Build list of living enemy soldiers when engaged
    let livingEnemies: SoldierAgent[] | null = null;
    if (engagedEnemy && enemyAgents) {
      livingEnemies = [];
      for (const ea of enemyAgents) {
        if (ea.alive) livingEnemies.push(ea);
      }
    }

    const towardEnemyAng = engagedEnemy
      ? Math.atan2(engagedEnemy.position.y - sq.position.y, engagedEnemy.position.x - sq.position.x)
      : sq.facing;
    const eCos = Math.cos(towardEnemyAng);
    const eSin = Math.sin(towardEnemyAng);

    // Gently shift formation center slightly forward into enemy during melee so lines genuinely overlap & tangle
    const meleeAdvance = engagedEnemy && !isRouting ? 18 : 0;

    for (const a of agents) {
      if (!a.alive) continue;
      a.inMelee = false;

      if (a.knockbackTimer > 0) {
        a.knockbackTimer = Math.max(0, a.knockbackTimer - dt);
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.vx *= 0.85;
        a.vy *= 0.85;
        continue;
      }

      // Preserve the regiment's real N×M formation slot, pressing steadily forward when engaged
      let tx = sq.position.x + eCos * meleeAdvance + a.slotLocalX * cos - a.slotLocalY * sin;
      let ty = sq.position.y + eSin * meleeAdvance + a.slotLocalX * sin + a.slotLocalY * cos;

      if (isPrep) {
        const lerp = Math.min(1, dt * 16);
        a.x += (tx - a.x) * lerp;
        a.y += (ty - a.y) * lerp;
        a.facing = sq.facing;
        continue;
      }

      if (isRouting) {
        // Gradual disordered retreat scatter
        const scatterAngle = a.phase + Math.sin(manager.time * 1.8 + a.phase) * 0.4;
        const scatterR = 12 + (a.index % 6) * 3.5;
        tx += Math.cos(scatterAngle) * scatterR;
        ty += Math.sin(scatterAngle) * scatterR;
        a.facing = sq.facing;
      } else if (engagedEnemy && livingEnemies && livingEnemies.length > 0) {
        // Authentic Total War melee tangling:
        // Each soldier keeps its formation weight, slowly steps toward the nearest opposing soldier
        // within local reach (~36px), and locks into a steady 1-on-1 duel without snapping or teleporting.
        let nearest: SoldierAgent | null = null;
        let bestD2 = 42 * 42;
        const step = Math.max(1, Math.floor(livingEnemies.length / 24));
        for (let k = a.index % step; k < livingEnemies.length; k += step) {
          const ea = livingEnemies[k];
          const dx = ea.x - a.x;
          const dy = ea.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            nearest = ea;
          }
        }

        if (nearest) {
          a.inMelee = true;
          const ang = Math.atan2(nearest.y - a.y, nearest.x - a.x);
          // Gradually intermingle into weapon distance (~6px) while staying tethered to formation
          const duelX = nearest.x - Math.cos(ang) * 6.0;
          const duelY = nearest.y - Math.sin(ang) * 6.0;
          tx = tx * 0.35 + duelX * 0.65;
          ty = ty * 0.35 + duelY * 0.65;
          a.facing = ang;
        } else {
          // Rear-rank soldiers steadily press forward behind the fighting front line
          const drift = Math.sin(manager.time * 2.2 + a.phase) * 2.0;
          tx += eCos * (8 + drift);
          ty += eSin * (8 + drift);
          a.facing = towardEnemyAng;
        }
      } else if (sq.isMoving) {
        const bob = Math.sin(manager.time * 4.5 + a.phase) * 1.1;
        tx += -sin * bob;
        ty += cos * bob;
        a.facing = sq.facing;

        // Very subtle hoof dust for galloping cavalry only
        if (
          sq.type === 'cavalry' &&
          a.index % 7 === 0 &&
          manager.particles.length < 45 &&
          Math.sin(manager.time * 9 + a.phase * 11) > 0.975
        ) {
          manager.particles.push({
            x: a.x - cos * 5,
            y: a.y - sin * 5,
            vx: -cos * 8,
            vy: -sin * 8,
            life: 0,
            maxLife: 0.45,
            size: 3.2,
            kind: 'dust',
          });
        }
      } else {
        a.facing = sq.facing;
      }

      // Weighty, grounded medieval steering (slow & natural, never twitchy)
      const maxSpeed = isRouting ? 55 : sq.type === 'cavalry' ? 68 : 34;
      const dx = tx - a.x;
      const dy = ty - a.y;
      const desiredVx = dx * 2.4;
      const desiredVy = dy * 2.4;
      const spd = Math.hypot(desiredVx, desiredVy);
      const clampedVx = spd > maxSpeed ? (desiredVx / spd) * maxSpeed : desiredVx;
      const clampedVy = spd > maxSpeed ? (desiredVy / spd) * maxSpeed : desiredVy;

      const blend = Math.min(1, dt * 4.5);
      a.vx += (clampedVx - a.vx) * blend;
      a.vy += (clampedVy - a.vy) * blend;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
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
