import { ARENA_HEIGHT, ARENA_WIDTH, FATIGUE_MODIFIERS, UNIT_STATS } from './constants';
import { classifyAttackArc } from './combat';
import { getFormationCombatModifiers, getTerrainModifiers } from './terrain';
import { BattleState, SquadState, Vec2 } from './types';

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function angleTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function rotateToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

export function isActiveCombatant(squad: SquadState): boolean {
  return (
    squad.troops > 0 &&
    !squad.exitedArena &&
    (squad.moraleState === 'steady' || squad.moraleState === 'wavering')
  );
}

export function getEngagementDistance(a: SquadState, b: SquadState): number {
  // Must stay strictly larger than enemy separation minDist so opposing regiments reliably lock into melee
  return a.radius + b.radius + 4;
}

function findNearestActiveEnemy(squad: SquadState, squads: SquadState[]): SquadState | null {
  let nearest: SquadState | null = null;
  let bestDist = Infinity;
  for (const other of squads) {
    if (other.team === squad.team || !isActiveCombatant(other)) continue;
    const d = distance(squad.position, other.position);
    if (d < bestDist) {
      bestDist = d;
      nearest = other;
    }
  }
  return nearest;
}

function findEngagedEnemies(squad: SquadState, squads: SquadState[]): SquadState[] {
  const engaged: SquadState[] = [];
  for (const other of squads) {
    if (other.team === squad.team || other.troops <= 0 || other.exitedArena) continue;
    // Active combatants engage other active combatants (or pursue routing enemies if already colliding)
    if (!isActiveCombatant(other)) continue;
    if (distance(squad.position, other.position) <= getEngagementDistance(squad, other)) {
      engaged.push(other);
    }
  }
  return engaged;
}

export function stepMovement(state: BattleState, dt: number): void {
  const { squads } = state;

  for (const squad of squads) {
    if (squad.troops <= 0 || squad.exitedArena) {
      squad.isMoving = false;
      squad.velocity = { x: 0, y: 0 };
      squad.engagedTargetId = null;
      squad.engagedCount = 0;
      continue;
    }

    const stats = UNIT_STATS[squad.type];
    const fatigueMod = FATIGUE_MODIFIERS[squad.fatigueState];
    const terrainMod = getTerrainModifiers(squad.position, squad.type, state.terrains);
    const effectiveSpeed = stats.speed * fatigueMod.speed * terrainMod.speedMult;
    const turnRate = squad.type === 'cavalry' ? 4.5 : squad.type === 'infantry' ? 3.2 : 2.0;

    // 1. Routing / Shattered units flee away from threats
    if (squad.moraleState === 'routing' || squad.moraleState === 'shattered') {
      squad.engagedTargetId = null;
      squad.engagedCount = 0;
      const threat = findNearestActiveEnemy(squad, squads);
      let fleeAngle: number;
      if (threat) {
        fleeAngle = angleTo(threat.position, squad.position);
      } else {
        // Flee toward home side (player south +PI/2, enemy north -PI/2)
        fleeAngle = squad.team === 'player' ? Math.PI / 2 : -Math.PI / 2;
      }
      const fleeSpeed = effectiveSpeed * 1.15;
      squad.facing = rotateToward(squad.facing, fleeAngle, turnRate * 1.5 * dt);
      squad.velocity = {
        x: Math.cos(fleeAngle) * fleeSpeed,
        y: Math.sin(fleeAngle) * fleeSpeed,
      };
      squad.position.x += squad.velocity.x * dt;
      squad.position.y += squad.velocity.y * dt;
      squad.isMoving = true;

      if (squad.moraleState === 'shattered') {
        if (
          squad.position.x < -squad.radius ||
          squad.position.x > ARENA_WIDTH + squad.radius ||
          squad.position.y < -squad.radius ||
          squad.position.y > ARENA_HEIGHT + squad.radius
        ) {
          squad.exitedArena = true;
        }
      } else {
        // Routing (non-shattered) units stay near arena edge so they can potentially rally
        squad.position.x = Math.max(squad.radius, Math.min(ARENA_WIDTH - squad.radius, squad.position.x));
        squad.position.y = Math.max(squad.radius, Math.min(ARENA_HEIGHT - squad.radius, squad.position.y));
      }
      continue;
    }

    // 2. Check melee contact engagement
    const engagedEnemies = findEngagedEnemies(squad, squads);
    squad.engagedCount = engagedEnemies.length;
    if (engagedEnemies.length > 0) {
      // Engage nearest colliding enemy
      engagedEnemies.sort(
        (a, b) => distance(squad.position, a.position) - distance(squad.position, b.position),
      );
      const primary = engagedEnemies[0];
      const wasAlreadyEngaged = squad.engagedTargetId !== null;
      squad.engagedTargetId = primary.id;

      // Cavalry Breakthrough (관통 돌파):
      // When cavalry has a follow_path arrow extending past a non-braced-heavy enemy,
      // it can trample/push through at reduced speed instead of stopping dead!
      const hasFurtherWaypoints =
        squad.order.pathMode === 'follow_path' &&
        squad.currentWaypointIndex < squad.order.waypoints.length;
      const hitBracedHeavyFront =
        UNIT_STATS[primary.type].antiChargeFront &&
        !primary.isMoving &&
        classifyAttackArc(squad.position, primary.position, primary.facing) === 'front';

      if (squad.type === 'cavalry' && hasFurtherWaypoints && !hitBracedHeavyFront) {
        const nextWp = squad.order.waypoints[squad.currentWaypointIndex];
        const distWp = distance(squad.position, nextWp);
        if (distWp <= 18) {
          squad.currentWaypointIndex++;
        } else {
          const desiredAngle = angleTo(squad.position, nextWp);
          squad.facing = rotateToward(squad.facing, desiredAngle, turnRate * dt);
          const trampleSpeed = effectiveSpeed * 0.58;
          squad.velocity = {
            x: Math.cos(desiredAngle) * trampleSpeed,
            y: Math.sin(desiredAngle) * trampleSpeed,
          };
          squad.position.x = Math.max(
            squad.radius,
            Math.min(ARENA_WIDTH - squad.radius, squad.position.x + squad.velocity.x * dt),
          );
          squad.position.y = Math.max(
            squad.radius,
            Math.min(ARENA_HEIGHT - squad.radius, squad.position.y + squad.velocity.y * dt),
          );
          squad.isMoving = true;
          continue;
        }
      }

      squad.isMoving = false;
      // Preserve approach velocity on the initial contact tick so combat can resolve charge impact
      if (wasAlreadyEngaged) {
        squad.velocity = { x: 0, y: 0 };
      }
      // Slowly turn toward primary enemy if not overwhelmed (1 enemy)
      if (engagedEnemies.length === 1) {
        const targetAngle = angleTo(squad.position, primary.position);
        squad.facing = rotateToward(squad.facing, targetAngle, turnRate * 0.45 * dt);
      }
      continue;
    }

    squad.engagedTargetId = null;

    // 2.5 Respect pre-battle startDelay (hold position until delay expires)
    const startDelay = squad.order.startDelay ?? 0;
    if (state.elapsed < startDelay) {
      squad.velocity = { x: 0, y: 0 };
      squad.isMoving = false;
      continue;
    }

    // 3. Determine movement target based on waypoints + doctrine modes
    const waypoints = squad.order.waypoints;
    const hasRemainingWaypoints = squad.currentWaypointIndex < waypoints.length;
    let moveTarget: Vec2 | null = null;

    if (hasRemainingWaypoints) {
      // Advance waypoint index if close enough
      while (
        squad.currentWaypointIndex < waypoints.length &&
        distance(squad.position, waypoints[squad.currentWaypointIndex]) <= 14
      ) {
        squad.currentWaypointIndex++;
      }
    }

    const stillHasWaypoints = squad.currentWaypointIndex < waypoints.length;
    const nearestEnemy = findNearestActiveEnemy(squad, squads);

    if (stillHasWaypoints) {
      if (
        squad.order.pathMode === 'engage_on_sight' &&
        nearestEnemy &&
        distance(squad.position, nearestEnemy.position) <= stats.sightRange
      ) {
        moveTarget = nearestEnemy.position;
      } else {
        moveTarget = waypoints[squad.currentWaypointIndex];
      }
    } else {
      // No waypoints or finished all waypoints
      if (squad.order.postPathMode === 'auto_engage' && nearestEnemy) {
        moveTarget = nearestEnemy.position;
      } else {
        // Hold position: stay braced, gently face nearby enemy if approaching
        moveTarget = null;
        if (nearestEnemy && distance(squad.position, nearestEnemy.position) <= stats.sightRange * 0.85) {
          const targetAngle = angleTo(squad.position, nearestEnemy.position);
          squad.facing = rotateToward(squad.facing, targetAngle, turnRate * 0.6 * dt);
        }
      }
    }

    if (moveTarget) {
      const dist = distance(squad.position, moveTarget);
      if (dist > 2) {
        const desiredAngle = angleTo(squad.position, moveTarget);
        squad.facing = rotateToward(squad.facing, desiredAngle, turnRate * dt);
        const step = Math.min(dist, effectiveSpeed * dt);
        const vx = Math.cos(desiredAngle) * (step / dt);
        const vy = Math.sin(desiredAngle) * (step / dt);
        squad.velocity = { x: vx, y: vy };
        squad.position.x += vx * dt;
        squad.position.y += vy * dt;
        squad.isMoving = true;
      } else {
        squad.velocity = { x: 0, y: 0 };
        squad.isMoving = false;
      }
    } else {
      squad.velocity = { x: 0, y: 0 };
      squad.isMoving = false;
    }

    // Clamp active squads inside arena
    squad.position.x = Math.max(squad.radius, Math.min(ARENA_WIDTH - squad.radius, squad.position.x));
    squad.position.y = Math.max(squad.radius, Math.min(ARENA_HEIGHT - squad.radius, squad.position.y));
  }

  // 4. Mass Push (전선 밀어내기) between opposing squads locked in melee
  const squadMap = new Map(squads.map((s) => [s.id, s]));
  for (const a of squads) {
    if (!isActiveCombatant(a) || !a.engagedTargetId) continue;
    const b = squadMap.get(a.engagedTargetId);
    if (!b || !isActiveCombatant(b) || b.engagedTargetId !== a.id || a.id > b.id) continue;

    const aForm = getFormationCombatModifiers(a.type, a.maxTroops, a.order.formationCols);
    const bForm = getFormationCombatModifiers(b.type, b.maxTroops, b.order.formationCols);
    const aPush =
      UNIT_STATS[a.type].mass *
      (a.troops / Math.max(1, a.maxTroops)) *
      (0.5 + 0.5 * (a.morale / Math.max(1, a.maxMorale))) *
      aForm.chargeResistMult;
    const bPush =
      UNIT_STATS[b.type].mass *
      (b.troops / Math.max(1, b.maxTroops)) *
      (0.5 + 0.5 * (b.morale / Math.max(1, b.maxMorale))) *
      bForm.chargeResistMult;

    const ratio = aPush / Math.max(0.01, bPush);
    if (Math.abs(ratio - 1) > 0.12) {
      const dx = b.position.x - a.position.x;
      const dy = b.position.y - a.position.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const nx = dx / dist;
      const ny = dy / dist;
      const pushDir = ratio > 1 ? 1 : -1;
      const pushSpeed = Math.min(9, Math.abs(aPush - bPush) * 3.8);
      const shiftX = nx * pushDir * pushSpeed * dt;
      const shiftY = ny * pushDir * pushSpeed * dt;

      a.position.x = Math.max(a.radius, Math.min(ARENA_WIDTH - a.radius, a.position.x + shiftX * 0.7));
      a.position.y = Math.max(a.radius, Math.min(ARENA_HEIGHT - a.radius, a.position.y + shiftY * 0.7));
      b.position.x = Math.max(b.radius, Math.min(ARENA_WIDTH - b.radius, b.position.x + shiftX));
      b.position.y = Math.max(b.radius, Math.min(ARENA_HEIGHT - b.radius, b.position.y + shiftY));
    }
  }

  // 5. Gentle separation between overlapping squads so geometric shapes stay readable
  for (let i = 0; i < squads.length; i++) {
    const a = squads[i];
    if (a.troops <= 0 || a.exitedArena) continue;
    for (let j = i + 1; j < squads.length; j++) {
      const b = squads[j];
      if (b.troops <= 0 || b.exitedArena) continue;
      // Allow trampling cavalry to pass straight through enemy lines without bouncing back
      if (
        a.team !== b.team &&
        ((a.type === 'cavalry' && a.isMoving && a.engagedTargetId === b.id) ||
          (b.type === 'cavalry' && b.isMoving && b.engagedTargetId === a.id))
      ) {
        continue;
      }
      const dx = b.position.x - a.position.x;
      const dy = b.position.y - a.position.y;
      const dist = Math.hypot(dx, dy);
      // Allies keep readable spacing; opposing squads can press tightly into melee without bouncing out of range
      const minDist =
        a.team === b.team ? a.radius + b.radius - 6 : (a.radius + b.radius) * 0.62;
      if (dist > 0.001 && dist < minDist) {
        const overlap = (minDist - dist) * 0.35;
        const nx = dx / dist;
        const ny = dy / dist;
        a.position.x = Math.max(a.radius, Math.min(ARENA_WIDTH - a.radius, a.position.x - nx * overlap));
        a.position.y = Math.max(a.radius, Math.min(ARENA_HEIGHT - a.radius, a.position.y - ny * overlap));
        b.position.x = Math.max(b.radius, Math.min(ARENA_WIDTH - b.radius, b.position.x + nx * overlap));
        b.position.y = Math.max(b.radius, Math.min(ARENA_HEIGHT - b.radius, b.position.y + ny * overlap));
      }
    }
  }
}
