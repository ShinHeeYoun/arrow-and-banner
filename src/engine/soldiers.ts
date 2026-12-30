import {
  ARC_DEFENSE_MULTIPLIER,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  FATIGUE_MODIFIERS,
  LEVEL_BONUS_PER_LEVEL,
  UNIT_STATS,
} from './constants';
import { classifyAttackArc } from './combat';
import { isActiveCombatant } from './movement';
import { getFormationCombatModifiers, getTerrainModifiers } from './terrain';
import { BattleState, SoldierEntity, SquadState, UnitType, Vec2 } from './types';

/**
 * Generates formation local offsets (+x forward along facing, +y lateral right)
 * sized for 80-120 soldier regiments.
 */
export function computeEngineFormationSlots(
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

function hashPhase(str: string, idx: number): number {
  let h = 2166136261 ^ idx;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (((h >>> 0) % 1000) / 1000) * Math.PI * 2;
}

export function createSquadSoldiers(
  squadId: string,
  team: 'player' | 'enemy',
  type: UnitType,
  position: Vec2,
  facing: number,
  troops: number,
  maxTroops: number,
  formationCols?: number,
): SoldierEntity[] {
  const stats = UNIT_STATS[type];
  const slots = computeEngineFormationSlots(type, maxTroops, formationCols);
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);

  return slots.map((slot, idx) => {
    const alive = idx < troops;
    const phase = hashPhase(squadId, idx);
    return {
      id: idx,
      squadId,
      team,
      x: position.x + slot.x * cos - slot.y * sin,
      y: position.y + slot.x * sin + slot.y * cos,
      vx: 0,
      vy: 0,
      facing,
      hp: alive ? stats.hpPerTroop : 0,
      maxHp: stats.hpPerTroop,
      alive,
      inMelee: false,
      attackCooldown: (idx % 7) * 0.14,
      slotLocalX: slot.x,
      slotLocalY: slot.y,
      phase,
      knockbackTimer: 0,
    };
  });
}

/**
 * Applies a weighted physical shove to the frontmost defender soldiers on charge impact
 * and distributes burst charge damage directly onto those impacted soldiers!
 */
export function applyChargeImpactToSoldiers(
  attacker: SquadState,
  defender: SquadState,
  totalChargeDamage: number,
  pushPower: number,
): number {
  const impacted: Array<{ s: SoldierEntity; dist: number }> = [];
  for (const s of defender.soldiers) {
    if (!s.alive) continue;
    const d = Math.hypot(s.x - attacker.position.x, s.y - attacker.position.y);
    impacted.push({ s, dist: d });
  }
  if (impacted.length === 0) return 0;

  impacted.sort((a, b) => a.dist - b.dist);
  const hitCount = Math.min(impacted.length, Math.max(8, Math.round(attacker.troops * 0.25)));
  const dmgPerSoldier = totalChargeDamage / hitCount;
  const baseAngle = Math.atan2(
    defender.position.y - attacker.position.y,
    defender.position.x - attacker.position.x,
  );

  let casualties = 0;
  for (let i = 0; i < hitCount; i++) {
    const { s } = impacted[i];
    const scatter = Math.sin(s.phase * 7) * 0.35;
    const ang = baseAngle + scatter;
    const shove = (30 + (1 - i / hitCount) * 34) * pushPower;
    s.vx += Math.cos(ang) * shove;
    s.vy += Math.sin(ang) * shove;
    s.knockbackTimer = 0.25;

    s.hp -= dmgPerSoldier;
    if (s.hp <= 0) {
      s.hp = 0;
      s.alive = false;
      s.inMelee = false;
      casualties++;
    }
  }

  syncSquadCountsFromSoldiers(defender, casualties);
  return casualties;
}

export function syncSquadCountsFromSoldiers(squad: SquadState, newCasualties = 0): void {
  let alive = 0;
  let totalHp = 0;
  for (const s of squad.soldiers) {
    if (s.alive) {
      alive++;
      totalHp += s.hp;
    }
  }
  squad.troops = alive;
  squad.totalHp = totalHp;
  const hpPer = UNIT_STATS[squad.type].hpPerTroop;
  squad.currentTroopHp = alive === 0 ? 0 : Math.min(hpPer, totalHp - (alive - 1) * hpPer);
  if (newCasualties > 0) {
    squad.recentCasualties += newCasualties;
  }
}

const CELL_SIZE = 26;

function cellKey(cx: number, cy: number): number {
  return ((cx + 512) << 12) ^ (cy + 512);
}

/**
 * Authoritative individual-soldier simulation tick:
 * - Spatial hash grid (O(N)) for 800+ soldiers at 30Hz
 * - Each soldier marches in its true N×M formation slot, wraps around flanks,
 *   steps into gaps left by fallen comrades, and fights the actual enemy soldier in front of it!
 * - Flank/rear hits kill the actual soldiers on that flank/rear!
 */
export function stepIndividualSoldiers(state: BattleState, dt: number): void {
  const squadById = new Map<string, SquadState>();
  const grid = new Map<number, SoldierEntity[]>();

  // 1. Index all living soldiers into spatial hash grid
  for (const sq of state.squads) {
    squadById.set(sq.id, sq);
    if (sq.troops <= 0 || sq.exitedArena) continue;
    for (const s of sq.soldiers) {
      if (!s.alive) continue;
      const cx = Math.floor(s.x / CELL_SIZE);
      const cy = Math.floor(s.y / CELL_SIZE);
      const key = cellKey(cx, cy);
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(s);
    }
  }

  // Track casualties per squad for morale/eliminated events
  const casualtiesBySquad = new Map<string, number>();

  // 2. Step each living soldier's movement, personal-space separation, and 1-on-1 melee
  for (const sq of state.squads) {
    if (sq.troops <= 0 || sq.exitedArena) continue;

    const stats = UNIT_STATS[sq.type];
    const fatigue = FATIGUE_MODIFIERS[sq.fatigueState];
    const terrain = getTerrainModifiers(sq.position, sq.type, state.terrains);
    const formMod = getFormationCombatModifiers(sq.type, sq.maxTroops, sq.order.formationCols);
    const active = isActiveCombatant(sq);
    const isRouting = sq.moraleState === 'routing' || sq.moraleState === 'shattered';
    const engagedEnemy = sq.engagedTargetId ? squadById.get(sq.engagedTargetId) : null;
    const cos = Math.cos(sq.facing);
    const sin = Math.sin(sq.facing);
    const towardEnemyAng = engagedEnemy
      ? Math.atan2(engagedEnemy.position.y - sq.position.y, engagedEnemy.position.x - sq.position.x)
      : sq.facing;
    const eCos = Math.cos(towardEnemyAng);
    const eSin = Math.sin(towardEnemyAng);
    const meleePress = engagedEnemy && !isRouting ? 16 : 0;
    const weaponReach = sq.type === 'heavy_infantry' ? 13 : sq.type === 'cavalry' ? 14 : 11;
    const maxSoldierSpeed =
      stats.speed * fatigue.speed * terrain.speedMult * (isRouting ? 1.25 : 1.15);

    const aLevelMult = 1 + (sq.level - 1) * LEVEL_BONUS_PER_LEVEL.attackMultiplier;
    const effectiveAttack = stats.attack * aLevelMult * fatigue.attack * formMod.attackMult;

    for (const s of sq.soldiers) {
      if (!s.alive) continue;
      s.inMelee = false;
      if (s.attackCooldown > 0) s.attackCooldown = Math.max(0, s.attackCooldown - dt);

      if (s.knockbackTimer > 0) {
        s.knockbackTimer = Math.max(0, s.knockbackTimer - dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.86;
        s.vy *= 0.86;
        continue;
      }

      // Query 3x3 spatial cells for nearest enemy soldier & personal-space separation
      const cx = Math.floor(s.x / CELL_SIZE);
      const cy = Math.floor(s.y / CELL_SIZE);
      let nearestEnemy: SoldierEntity | null = null;
      let bestEnemyD2 = (engagedEnemy ? 46 : 24) ** 2;
      let sepX = 0;
      let sepY = 0;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(cellKey(cx + ox, cy + oy));
          if (!bucket) continue;
          for (const other of bucket) {
            if (!other.alive || other === s) continue;
            const dx = other.x - s.x;
            const dy = other.y - s.y;
            const d2 = dx * dx + dy * dy;

            if (other.team !== s.team) {
              if (d2 < bestEnemyD2) {
                bestEnemyD2 = d2;
                nearestEnemy = other;
              }
              if (d2 > 0.01 && d2 < 36) {
                const d = Math.sqrt(d2);
                const push = (6.0 - d) * 0.45;
                sepX -= (dx / d) * push;
                sepY -= (dy / d) * push;
              }
            } else if (d2 > 0.01 && d2 < 25) {
              const d = Math.sqrt(d2);
              const push = (5.0 - d) * 0.35;
              sepX -= (dx / d) * push;
              sepY -= (dy / d) * push;
            }
          }
        }
      }

      // Desired target position
      let tx = sq.position.x + eCos * meleePress + s.slotLocalX * cos - s.slotLocalY * sin;
      let ty = sq.position.y + eSin * meleePress + s.slotLocalX * sin + s.slotLocalY * cos;

      if (isRouting) {
        const scatterAngle = s.phase + Math.sin(state.elapsed * 1.8 + s.phase) * 0.4;
        const scatterR = 12 + (s.id % 6) * 3.5;
        tx += Math.cos(scatterAngle) * scatterR;
        ty += Math.sin(scatterAngle) * scatterR;
        s.facing = sq.facing;
      } else if (active && nearestEnemy) {
        const dist = Math.sqrt(bestEnemyD2);
        const ang = Math.atan2(nearestEnemy.y - s.y, nearestEnemy.x - s.x);
        s.facing = ang;

        if (dist <= weaponReach) {
          // TRUE 1-ON-1 MELEE DUEL
          s.inMelee = true;
          tx = s.x;
          ty = s.y;

          if (s.attackCooldown <= 0) {
            s.attackCooldown = 0.85 + state.rng() * 0.35;
            const defSquad = squadById.get(nearestEnemy.squadId);
            if (defSquad && defSquad.troops > 0) {
              const dStats = UNIT_STATS[defSquad.type];
              const dFatigue = FATIGUE_MODIFIERS[defSquad.fatigueState];
              const dTerrain = getTerrainModifiers(defSquad.position, defSquad.type, state.terrains);
              const dLevelMult = 1 + (defSquad.level - 1) * LEVEL_BONUS_PER_LEVEL.defenseMultiplier;
              const dTraitDefense = defSquad.traits.includes('shield_master') ? 1.15 : 1.0;

              const arc = classifyAttackArc({ x: s.x, y: s.y }, defSquad.position, defSquad.facing);
              if (arc === 'flank') defSquad.flankedThisTick = true;
              if (arc === 'rear') defSquad.rearedThisTick = true;

              const defActive = isActiveCombatant(defSquad);
              const effectiveDef = defActive
                ? dStats.defense *
                  dLevelMult *
                  dFatigue.defense *
                  dTerrain.defenseMult *
                  dTraitDefense *
                  ARC_DEFENSE_MULTIPLIER[arc]
                : dStats.defense * 0.35; // Fleeing soldiers are exposed to pursuit

              const ratio = (effectiveAttack + 4) / (effectiveDef + 6);
              const arcBonus = arc === 'rear' ? 1.45 : arc === 'flank' ? 1.2 : 1.0;
              const pursuitBonus = !defActive ? (sq.type === 'cavalry' ? 2.2 : 1.4) : 1.0;
              const variance = 0.8 + state.rng() * 0.4;
              const dmg = effectiveAttack * ratio * arcBonus * pursuitBonus * variance * 0.46;

              sq.damageDealt += dmg;
              nearestEnemy.hp -= dmg;
              if (nearestEnemy.hp <= 0) {
                nearestEnemy.hp = 0;
                nearestEnemy.alive = false;
                nearestEnemy.inMelee = false;
                sq.kills += 1;
                casualtiesBySquad.set(
                  defSquad.id,
                  (casualtiesBySquad.get(defSquad.id) ?? 0) + 1,
                );
              }
            }
          }
        } else {
          // Gradually step toward this opposing soldier to interlock & envelop flanks
          const duelX = nearestEnemy.x - Math.cos(ang) * 6.5;
          const duelY = nearestEnemy.y - Math.sin(ang) * 6.5;
          tx = tx * 0.3 + duelX * 0.7;
          ty = ty * 0.3 + duelY * 0.7;
        }
      } else if (engagedEnemy && !isRouting) {
        // Rear ranks press steadily forward behind their comrades
        tx += eCos * 10;
        ty += eSin * 10;
        s.facing = towardEnemyAng;
      } else {
        s.facing = sq.facing;
      }

      // Weighty medieval movement steering
      const dx = tx - s.x + sepX * 3.0;
      const dy = ty - s.y + sepY * 3.0;
      const desiredVx = dx * 2.5;
      const desiredVy = dy * 2.5;
      const spd = Math.hypot(desiredVx, desiredVy);
      const clampedVx = spd > maxSoldierSpeed ? (desiredVx / spd) * maxSoldierSpeed : desiredVx;
      const clampedVy = spd > maxSoldierSpeed ? (desiredVy / spd) * maxSoldierSpeed : desiredVy;

      const blend = Math.min(1, dt * 5.0);
      s.vx += (clampedVx - s.vx) * blend;
      s.vy += (clampedVy - s.vy) * blend;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (!isRouting) {
        s.x = Math.max(8, Math.min(ARENA_WIDTH - 8, s.x));
        s.y = Math.max(8, Math.min(ARENA_HEIGHT - 8, s.y));
      }
    }
  }

  // 3. Sync authoritative squad troop counts & emit eliminated events
  for (const [squadId, lost] of casualtiesBySquad.entries()) {
    const sq = squadById.get(squadId);
    if (!sq) continue;
    syncSquadCountsFromSoldiers(sq, lost);
    if (sq.troops === 0 && sq.moraleState !== 'shattered') {
      sq.moraleState = 'shattered';
      sq.morale = 0;
      state.events.push({
        time: state.elapsed,
        type: 'eliminated',
        squadId: sq.id,
        team: sq.team,
      });
    }
  }
}
