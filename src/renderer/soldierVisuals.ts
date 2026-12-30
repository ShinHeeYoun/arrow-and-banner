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
  deathTime: number;
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'dust';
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

/**
 * Generates formation local offsets (+x forward along facing, +y lateral right)
 * sized for 80-120 soldier regiments.
 */
export function computeFormationSlots(
  type: UnitType,
  count: number,
  formationCols?: number,
): Vec2[] {
  const slots: Vec2[] = [];
  if (count <= 0) return slots;

  if (type === 'cavalry' && (!formationCols || formationCols <= 0)) {
    // Grand cavalry wedge for 80 riders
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
    const enemyStep = enemyAgents ? Math.max(1, Math.floor(enemyAgents.length / 10)) : 1;

    for (const a of agents) {
      if (!a.alive) continue;
      a.inMelee = false;

      let tx = sq.position.x + a.slotLocalX * cos - a.slotLocalY * sin;
      let ty = sq.position.y + a.slotLocalX * sin + a.slotLocalY * cos;

      if (isPrep) {
        const lerp = Math.min(1, dt * 18);
        a.x += (tx - a.x) * lerp;
        a.y += (ty - a.y) * lerp;
        a.facing = sq.facing;
        continue;
      }

      if (isRouting) {
        const scatterAngle = a.phase + Math.sin(manager.time * 2.5 + a.phase) * 0.6;
        const scatterR = 14 + (a.index % 7) * 4;
        tx += Math.cos(scatterAngle) * scatterR;
        ty += Math.sin(scatterAngle) * scatterR;
        a.facing = sq.facing;
      } else if (engagedEnemy && enemyAgents) {
        a.inMelee = true;
        // Sampled nearest living enemy soldier for fast 60fps clashing
        let nearestX = engagedEnemy.position.x;
        let nearestY = engagedEnemy.position.y;
        let bestD2 = Infinity;
        for (let k = a.index % enemyStep; k < enemyAgents.length; k += enemyStep) {
          const ea = enemyAgents[k];
          if (!ea.alive) continue;
          const dx = ea.x - a.x;
          const dy = ea.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            nearestX = ea.x;
            nearestY = ea.y;
          }
        }
        if (bestD2 < 110 * 110) {
          const pull = a.index < 24 ? 0.45 : 0.2;
          const lunge = Math.sin(manager.time * 8 + a.phase) * 2.8;
          const ang = Math.atan2(nearestY - a.y, nearestX - a.x);
          tx = tx * (1 - pull) + nearestX * pull + Math.cos(ang) * lunge;
          ty = ty * (1 - pull) + nearestY * pull + Math.sin(ang) * lunge;
          a.facing = ang;

          if (
            bestD2 < 16 * 16 &&
            manager.particles.length < 110 &&
            Math.sin(manager.time * 17 + a.phase * 13) > 0.975
          ) {
            manager.particles.push({
              x: (a.x + nearestX) * 0.5,
              y: (a.y + nearestY) * 0.5,
              vx: Math.cos(a.phase * 7) * 42,
              vy: Math.sin(a.phase * 7) * 42,
              life: 0,
              maxLife: 0.22,
              kind: 'spark',
            });
          }
        }
      } else if (sq.isMoving) {
        const bob = Math.sin(manager.time * 6 + a.phase) * 1.6;
        tx += -sin * bob;
        ty += cos * bob;
        a.facing = sq.facing;

        if (
          sq.type === 'cavalry' &&
          a.index % 4 === 0 &&
          manager.particles.length < 110 &&
          Math.sin(manager.time * 13 + a.phase * 11) > 0.96
        ) {
          manager.particles.push({
            x: a.x - cos * 5,
            y: a.y - sin * 5,
            vx: -cos * 12,
            vy: -sin * 12,
            life: 0,
            maxLife: 0.42,
            kind: 'dust',
          });
        }
      } else {
        a.facing = sq.facing;
      }

      const stiffness = isRouting ? 4.8 : 7.5;
      const damping = 0.82;
      a.vx = (a.vx + (tx - a.x) * stiffness * dt * 10) * damping;
      a.vy = (a.vy + (ty - a.y) * stiffness * dt * 10) * damping;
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
