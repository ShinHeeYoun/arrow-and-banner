import { MoraleState, Team, UnitType, Vec2 } from '../engine/types';

export interface SoldierAgent {
  index: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  alive: boolean;
  slotLocalX: number; // local forward (+x) offset in formation
  slotLocalY: number; // local lateral (+y) offset in formation
  phase: number;
  lungeTimer: number;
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
 * Generates formation local offsets (+x is forward along facing, +y is lateral right).
 * - If formationCols >= 1 is provided, arranges in exact cols x rows rectangle (횡대/방진/종대).
 * - Otherwise cavalry defaults to sharp wedge, infantry/heavy to 5-wide block.
 */
export function computeFormationSlots(
  type: UnitType,
  count: number,
  formationCols?: number,
): Vec2[] {
  const slots: Vec2[] = [];
  if (count <= 0) return slots;

  if (type === 'cavalry' && (!formationCols || formationCols <= 0)) {
    // Classic cavalry wedge formation: rows of 1, 2, 3, 3, 3...
    let placed = 0;
    let row = 0;
    while (placed < count) {
      const colsInRow = Math.min(row + 1, 4, count - placed);
      const localX = 14 - row * 11;
      for (let c = 0; c < colsInRow; c++) {
        const localY = (c - (colsInRow - 1) / 2) * 13;
        slots.push({ x: localX, y: localY });
        placed++;
      }
      row++;
    }
    return slots;
  }

  const defaultCols = type === 'cavalry' ? 4 : 5;
  const cols = Math.max(1, Math.min(count, Math.round(formationCols || defaultCols)));
  const rows = Math.ceil(count / cols);
  const colSpacing = type === 'cavalry' ? 12 : type === 'heavy_infantry' ? 9.5 : 10.5;
  const rowSpacing = type === 'cavalry' ? 12 : type === 'heavy_infantry' ? 9 : 10.5;

  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const colsInThisRow = r === rows - 1 ? count - r * cols : cols;
    const localX = ((rows - 1) / 2 - r) * rowSpacing; // front rank has positive localX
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

  // Initialize any unseen squad or update formation slots if formationCols changed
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
          slotLocalX: slot.x,
          slotLocalY: slot.y,
          phase: hashSeed(sq.id, i) * Math.PI * 2,
          lungeTimer: 0,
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

    for (const a of agents) {
      if (!a.alive) continue;

      // Compute desired world slot
      let target = toWorldSlot(sq.position, sq.facing, a.slotLocalX, a.slotLocalY);

      if (isPrep) {
        // Crisp immediate formation snap during prep drag/rotation
        a.x += (target.x - a.x) * Math.min(1, dt * 18);
        a.y += (target.y - a.y) * Math.min(1, dt * 18);
        a.facing = sq.facing;
        continue;
      }

      if (isRouting) {
        // Scatter wildly in panic while fleeing
        const scatterAngle = a.phase + Math.sin(manager.time * 3 + a.phase) * 0.6;
        const scatterR = 10 + (a.index % 5) * 3.5;
        target = {
          x: target.x + Math.cos(scatterAngle) * scatterR,
          y: target.y + Math.sin(scatterAngle) * scatterR,
        };
      } else if (engagedEnemy && enemyAgents) {
        // Individual melee clashing: drift slightly toward nearest living enemy soldier
        let nearestEnemy: SoldierAgent | null = null;
        let bestD = Infinity;
        for (let k = 0; k < enemyAgents.length; k += 2) {
          const ea = enemyAgents[k];
          if (!ea.alive) continue;
          const d = Math.hypot(ea.x - a.x, ea.y - a.y);
          if (d < bestD) {
            bestD = d;
            nearestEnemy = ea;
          }
        }
        if (nearestEnemy && bestD < 75) {
          const pull = a.index < 8 ? 0.52 : 0.25;
          const lunge = Math.sin(manager.time * 9 + a.phase) * 3.5;
          const ang = Math.atan2(nearestEnemy.y - a.y, nearestEnemy.x - a.x);
          target = {
            x: target.x * (1 - pull) + nearestEnemy.x * pull + Math.cos(ang) * lunge,
            y: target.y * (1 - pull) + nearestEnemy.y * pull + Math.sin(ang) * lunge,
          };
          a.facing = ang;

          // Occasional metallic clash spark
          if (bestD < 16 && manager.particles.length < 90 && Math.sin(manager.time * 17 + a.phase * 13) > 0.96) {
            const mx = (a.x + nearestEnemy.x) * 0.5;
            const my = (a.y + nearestEnemy.y) * 0.5;
            manager.particles.push({
              x: mx,
              y: my,
              vx: Math.cos(a.phase * 7) * 45,
              vy: Math.sin(a.phase * 7) * 45,
              life: 0,
              maxLife: 0.24,
              kind: 'spark',
            });
          }
        }
      } else if (sq.isMoving) {
        // Subtle organic march bobbing
        const bob = Math.sin(manager.time * 7 + a.phase) * 2.2;
        target.x += Math.cos(sq.facing + Math.PI / 2) * bob;
        target.y += Math.sin(sq.facing + Math.PI / 2) * bob;
        a.facing = sq.facing;

        // Cavalry hoof dust
        if (
          sq.type === 'cavalry' &&
          manager.particles.length < 90 &&
          Math.sin(manager.time * 13 + a.phase * 11) > 0.94
        ) {
          manager.particles.push({
            x: a.x - Math.cos(sq.facing) * 6,
            y: a.y - Math.sin(sq.facing) * 6,
            vx: -Math.cos(sq.facing) * 14,
            vy: -Math.sin(sq.facing) * 14,
            life: 0,
            maxLife: 0.45,
            kind: 'dust',
          });
        }
      } else {
        a.facing = sq.facing;
      }

      // Spring-damped individual steering
      const stiffness = isRouting ? 5.5 : 8.5;
      const damping = 0.82;
      a.vx = (a.vx + (target.x - a.x) * stiffness * dt * 10) * damping;
      a.vy = (a.vy + (target.y - a.y) * stiffness * dt * 10) * damping;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
    }
  }

  // Update sparks & dust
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
