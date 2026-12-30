import {
  ARC_DEFENSE_MULTIPLIER,
  ARC_THRESHOLDS,
  FATIGUE_MODIFIERS,
  LEVEL_BONUS_PER_LEVEL,
  UNIT_STATS,
} from './constants';
import { angleTo, getEngagementDistance, isActiveCombatant, normalizeAngle, distance } from './movement';
import { applyChargeImpactToSoldiers, syncSquadCountsFromSoldiers } from './soldiers';
import { getFormationCombatModifiers, getTerrainModifiers } from './terrain';
import { AttackArc, BattleState, SquadState, Vec2 } from './types';

export function classifyAttackArc(attackerPos: Vec2, defenderPos: Vec2, defenderFacing: number): AttackArc {
  const angleFromDefenderToAttacker = angleTo(defenderPos, attackerPos);
  const rel = Math.abs(normalizeAngle(angleFromDefenderToAttacker - defenderFacing));
  if (rel <= ARC_THRESHOLDS.frontMaxRad) return 'front';
  if (rel <= ARC_THRESHOLDS.flankMaxRad) return 'flank';
  return 'rear';
}

function applyDamage(target: SquadState, damage: number): number {
  if (damage <= 0 || target.troops <= 0) return 0;
  // If squad has individual soldiers, distribute damage across living soldiers (front/outer first)
  if (target.soldiers && target.soldiers.length > 0) {
    let remaining = damage;
    let lost = 0;
    for (const s of target.soldiers) {
      if (!s.alive || remaining <= 0) continue;
      if (s.hp <= remaining) {
        remaining -= s.hp;
        s.hp = 0;
        s.alive = false;
        s.inMelee = false;
        lost++;
      } else {
        s.hp -= remaining;
        remaining = 0;
      }
    }
    syncSquadCountsFromSoldiers(target, lost);
    return lost;
  }

  const stats = UNIT_STATS[target.type];
  const prevTroops = target.troops;
  target.totalHp = Math.max(0, target.totalHp - damage);
  target.troops = target.totalHp <= 0 ? 0 : Math.ceil(target.totalHp / stats.hpPerTroop);
  target.currentTroopHp =
    target.troops === 0
      ? 0
      : target.totalHp - (target.troops - 1) * stats.hpPerTroop;
  const lost = Math.max(0, prevTroops - target.troops);
  target.recentCasualties += lost;
  return lost;
}

export function resolveCombatTick(state: BattleState, dt: number, rng: () => number): void {
  const squadMap = new Map<string, SquadState>();
  for (const s of state.squads) {
    squadMap.set(s.id, s);
    s.flankedThisTick = false;
    s.rearedThisTick = false;
    s.chargeShockThisTick = 0;
    if (s.chargeCooldown > 0) {
      s.chargeCooldown = Math.max(0, s.chargeCooldown - dt);
    }
  }

  // Accumulate damages first so simultaneous melee exchanges are order-independent
  const pendingDamage = new Map<string, number>();
  const pendingKillCredit = new Map<string, { attacker: SquadState; damage: number }[]>();

  for (const attacker of state.squads) {
    if (!isActiveCombatant(attacker) || !attacker.engagedTargetId) continue;
    const defender = squadMap.get(attacker.engagedTargetId);
    if (!defender || defender.troops <= 0 || defender.exitedArena) continue;
    if (distance(attacker.position, defender.position) > getEngagementDistance(attacker, defender) + 12) {
      continue;
    }

    const aStats = UNIT_STATS[attacker.type];
    const dStats = UNIT_STATS[defender.type];
    const aFatigue = FATIGUE_MODIFIERS[attacker.fatigueState];
    const dFatigue = FATIGUE_MODIFIERS[defender.fatigueState];

    const aLevelMult = 1 + (attacker.level - 1) * LEVEL_BONUS_PER_LEVEL.attackMultiplier;
    const dLevelMult = 1 + (defender.level - 1) * LEVEL_BONUS_PER_LEVEL.defenseMultiplier;

    const aTerrain = getTerrainModifiers(attacker.position, attacker.type, state.terrains);
    const dTerrain = getTerrainModifiers(defender.position, defender.type, state.terrains);
    const aForm = getFormationCombatModifiers(attacker.type, attacker.maxTroops, attacker.order.formationCols);
    const dForm = getFormationCombatModifiers(defender.type, defender.maxTroops, defender.order.formationCols);

    const aTraitCharge = attacker.traits.includes('shock_charge') ? 1.25 : 1.0;
    const dTraitDefense = defender.traits.includes('shield_master') ? 1.15 : 1.0;

    const arc = classifyAttackArc(attacker.position, defender.position, defender.facing);
    if (arc === 'flank') defender.flankedThisTick = true;
    if (arc === 'rear') defender.rearedThisTick = true;

    const effectiveAttack = aStats.attack * aLevelMult * aFatigue.attack * aForm.attackMult;
    const effectiveDefense =
      dStats.defense *
      dLevelMult *
      dFatigue.defense *
      dTerrain.defenseMult *
      dTraitDefense *
      ARC_DEFENSE_MULTIPLIER[arc];

    // Check charge impact (especially cavalry)
    const speed = Math.hypot(attacker.velocity.x, attacker.velocity.y);
    const isCharging = attacker.chargeCooldown <= 0 && speed >= aStats.speed * 0.55;
    let chargeDamage = 0;

    if (isCharging) {
      attacker.chargeCooldown = 6.0;
      attacker.lastChargeImpactTime = state.elapsed;
      const defenderSpeed = Math.hypot(defender.velocity.x, defender.velocity.y);
      const isBraced = !defender.isMoving && defenderSpeed < 5;
      const bracedAntiCharge =
        dStats.antiChargeFront && arc === 'front' && isBraced && attacker.type === 'cavalry';

      if (bracedAntiCharge) {
        // Braced heavy infantry negates frontal cavalry charge and reflects recoil damage
        const recoilDamage =
          dStats.defense * 6.5 * dForm.chargeResistMult * (defender.troops / defender.maxTroops);
        defender.damageDealt += recoilDamage;
        pendingDamage.set(attacker.id, (pendingDamage.get(attacker.id) ?? 0) + recoilDamage);
        const list = pendingKillCredit.get(attacker.id) ?? [];
        list.push({ attacker: defender, damage: recoilDamage });
        pendingKillCredit.set(attacker.id, list);
        attacker.chargeShockThisTick += 14;
        state.events.push({
          time: state.elapsed,
          type: 'charge',
          squadId: attacker.id,
          team: attacker.team,
          detail: 'braced_recoil',
        });
      } else {
        const arcChargeMult = arc === 'rear' ? 1.85 : arc === 'flank' ? 1.45 : 1.0;
        const troopScale = Math.sqrt(attacker.troops / attacker.maxTroops);
        const resistDivisor = Math.max(0.75, dForm.chargeResistMult);
        chargeDamage =
          (aStats.chargeBonus *
            aFatigue.charge *
            aTerrain.chargeMult *
            aTraitCharge *
            arcChargeMult *
            troopScale *
            4.8) /
          resistDivisor;
        const shockBase = attacker.type === 'cavalry' ? 16 : 6;
        defender.chargeShockThisTick +=
          (shockBase * arcChargeMult * aFatigue.charge * aTraitCharge) / resistDivisor;
        attacker.stamina = Math.max(0, attacker.stamina - (attacker.type === 'cavalry' ? 10 : 4));

        // Apply physical charge shove & burst casualties directly to impacted front soldiers
        if (defender.soldiers && defender.soldiers.length > 0 && chargeDamage > 0) {
          const pushPower = arc === 'rear' ? 1.3 : arc === 'flank' ? 1.1 : 0.85;
          const chargeKills = applyChargeImpactToSoldiers(attacker, defender, chargeDamage, pushPower);
          attacker.kills += chargeKills;
          attacker.damageDealt += chargeDamage;
          chargeDamage = 0; // already applied directly to soldiers
        }

        state.events.push({
          time: state.elapsed,
          type: 'charge',
          squadId: attacker.id,
          team: attacker.team,
          detail: `${arc}:${defender.id}`,
        });
      }
    }

    // Continuous melee damage: when individual soldiers are active in live simulation,
    // stepIndividualSoldiers handles 1-on-1 soldier combat; keep fallback for soldier-less unit tests.
    const hasSoldiers = attacker.soldiers && attacker.soldiers.length > 0 && defender.soldiers && defender.soldiers.length > 0;
    const troopFactor = Math.max(0.25, Math.sqrt(attacker.troops / aStats.maxTroops));
    const ratio = (effectiveAttack + 4) / (effectiveDefense + 6);
    const variance = 0.9 + rng() * 0.2;
    const arcDamageBonus = arc === 'rear' ? 1.4 : arc === 'flank' ? 1.18 : 1.0;
    const meleeDamage = hasSoldiers
      ? 0
      : effectiveAttack * ratio * troopFactor * arcDamageBonus * variance * 2.4 * dt;
    const totalDmg = meleeDamage + chargeDamage;

    attacker.damageDealt += totalDmg;
    pendingDamage.set(defender.id, (pendingDamage.get(defender.id) ?? 0) + totalDmg);
    const list = pendingKillCredit.get(defender.id) ?? [];
    list.push({ attacker, damage: totalDmg });
    pendingKillCredit.set(defender.id, list);
  }

  // Pursuit casualties: active combatants colliding with routing/shattered enemies inflict one-sided pursuit damage
  for (const pursuer of state.squads) {
    if (!isActiveCombatant(pursuer)) continue;
    const pStats = UNIT_STATS[pursuer.type];
    const pLevelMult = 1 + (pursuer.level - 1) * LEVEL_BONUS_PER_LEVEL.attackMultiplier;
    const pursuitMult = pursuer.type === 'cavalry' ? 2.4 : 1.35;

    for (const fleeing of state.squads) {
      if (
        fleeing.team === pursuer.team ||
        fleeing.troops <= 0 ||
        fleeing.exitedArena ||
        isActiveCombatant(fleeing)
      ) {
        continue;
      }
      if (distance(pursuer.position, fleeing.position) <= getEngagementDistance(pursuer, fleeing) + 14) {
        const troopFactor = Math.max(0.3, Math.sqrt(pursuer.troops / pStats.maxTroops));
        const pursuitDmg = pStats.attack * pLevelMult * troopFactor * pursuitMult * 4.5 * dt;
        pursuer.damageDealt += pursuitDmg;
        pendingDamage.set(fleeing.id, (pendingDamage.get(fleeing.id) ?? 0) + pursuitDmg);
        const list = pendingKillCredit.get(fleeing.id) ?? [];
        list.push({ attacker: pursuer, damage: pursuitDmg });
        pendingKillCredit.set(fleeing.id, list);
      }
    }
  }

  for (const [targetId, dmg] of pendingDamage.entries()) {
    const target = squadMap.get(targetId);
    if (!target) continue;
    const casualties = applyDamage(target, dmg);
    if (casualties > 0) {
      const credits = pendingKillCredit.get(targetId) ?? [];
      if (credits.length > 0) {
        // Credit kills to the attacker who dealt the largest share this tick
        credits.sort((a, b) => b.damage - a.damage);
        credits[0].attacker.kills += casualties;
      }
    }
    if (target.troops === 0) {
      target.moraleState = 'shattered';
      target.morale = 0;
      state.events.push({
        time: state.elapsed,
        type: 'eliminated',
        squadId: target.id,
        team: target.team,
      });
    }
  }
}
