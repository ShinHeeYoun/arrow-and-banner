import { FATIGUE_MODIFIERS, MORALE_CONFIG } from './constants';
import { distance, isActiveCombatant } from './movement';
import { getFormationCombatModifiers } from './terrain';
import { BattleState, SquadState, Team } from './types';

function computeActiveTeamPower(state: BattleState, team: Team): number {
  let power = 0;
  for (const s of state.squads) {
    if (s.team === team && isActiveCombatant(s)) {
      power += s.troops;
    }
  }
  return power;
}

function nearestEnemyDistance(squad: SquadState, squads: SquadState[]): number {
  let best = Infinity;
  for (const other of squads) {
    if (other.team === squad.team || !isActiveCombatant(other)) continue;
    const d = distance(squad.position, other.position);
    if (d < best) best = d;
  }
  return best;
}

export function updateMorale(state: BattleState, dt: number): void {
  const teams: Team[] = ['player', 'enemy'];
  for (const team of teams) {
    const initial = Math.max(1, state.initialPower[team]);
    const active = computeActiveTeamPower(state, team);
    if (
      !state.armyLossesTriggered[team] &&
      active > 0 &&
      active / initial <= MORALE_CONFIG.armyLossesThreshold
    ) {
      state.armyLossesTriggered[team] = true;
      state.events.push({
        time: state.elapsed,
        type: 'army_losses',
        squadId: team,
        team,
      });
    }
  }

  for (const squad of state.squads) {
    if (squad.troops <= 0 || squad.exitedArena || squad.moraleState === 'shattered') {
      continue;
    }

    const fatiguePenalty = FATIGUE_MODIFIERS[squad.fatigueState].moralePenalty;
    const troopRatio = squad.troops / Math.max(1, squad.maxTroops);
    const casualtyRatioPenalty = (1 - troopRatio) * 34;
    const recentCasualtyRatio = squad.recentCasualties / Math.max(1, squad.maxTroops);
    const recentCasualtyPenalty = Math.min(35, recentCasualtyRatio * 140);

    const formMod = getFormationCombatModifiers(squad.type, squad.maxTroops, squad.order.formationCols);
    let tacticalPenalty = 0;
    if (squad.flankedThisTick) tacticalPenalty += MORALE_CONFIG.flankPenalty * formMod.flankMoraleMult;
    if (squad.rearedThisTick) tacticalPenalty += MORALE_CONFIG.rearPenalty * formMod.flankMoraleMult;
    if (squad.engagedCount >= 2) tacticalPenalty += MORALE_CONFIG.outnumberedPenalty;
    if (state.armyLossesTriggered[squad.team]) {
      // Scale Army Losses penalty with maxMorale so even Lv.5 veterans break decisively
      tacticalPenalty += Math.max(MORALE_CONFIG.armyLossesPenalty, squad.maxMorale * 0.92);
    }

    // Nearby friendly routs (chain rout) & nearby friendly support
    let nearbyRoutCount = 0;
    let nearbySupportCount = 0;
    for (const ally of state.squads) {
      if (ally.id === squad.id || ally.team !== squad.team || ally.exitedArena) continue;
      const d = distance(squad.position, ally.position);
      if ((ally.moraleState === 'routing' || ally.moraleState === 'shattered') && d <= MORALE_CONFIG.nearbyRoutRadius) {
        nearbyRoutCount++;
      } else if (isActiveCombatant(ally) && d <= MORALE_CONFIG.friendlySupportRadius) {
        nearbySupportCount++;
      }
    }

    const chainRoutPenalty = Math.min(30, nearbyRoutCount * MORALE_CONFIG.nearbyRoutPenalty);
    const supportBonus = Math.min(12, nearbySupportCount * MORALE_CONFIG.friendlySupportBonus);

    const targetMorale = Math.max(
      0,
      Math.min(
        squad.maxMorale,
        squad.maxMorale +
          supportBonus -
          fatiguePenalty -
          casualtyRatioPenalty -
          recentCasualtyPenalty -
          tacticalPenalty -
          chainRoutPenalty,
      ),
    );

    // Apply instantaneous charge shock immediately, then drift morale toward target
    if (squad.chargeShockThisTick > 0) {
      squad.morale = Math.max(0, squad.morale - squad.chargeShockThisTick);
    }

    const driftRate = targetMorale < squad.morale ? 11 : 6.0;
    const diff = targetMorale - squad.morale;
    const step = Math.sign(diff) * Math.min(Math.abs(diff), driftRate * dt);
    squad.morale = Math.max(0, Math.min(squad.maxMorale, squad.morale + step));

    // Decay recent casualties memory over time (scaled to regiment size)
    squad.recentCasualties = Math.max(0, squad.recentCasualties - squad.maxTroops * 0.045 * dt);

    // State transitions
    if (squad.moraleState === 'routing') {
      const safeDist = nearestEnemyDistance(squad, state.squads);
      if (safeDist >= MORALE_CONFIG.rallySafeDistance && !state.armyLossesTriggered[squad.team]) {
        squad.morale = Math.min(squad.maxMorale, squad.morale + 10 * dt);
        if (
          squad.morale >= MORALE_CONFIG.rallyThreshold &&
          squad.rallyCount < MORALE_CONFIG.maxRallies &&
          troopRatio >= MORALE_CONFIG.shatterTroopRatio
        ) {
          squad.moraleState = 'steady';
          squad.rallyCount += 1;
          state.events.push({
            time: state.elapsed,
            type: 'rally',
            squadId: squad.id,
            team: squad.team,
          });
        }
      }
      // Shatter if badly depleted while routing
      if (troopRatio < MORALE_CONFIG.shatterTroopRatio || squad.rallyCount >= MORALE_CONFIG.maxRallies) {
        if (squad.morale <= MORALE_CONFIG.routingThreshold * 0.5) {
          squad.moraleState = 'shattered';
          state.events.push({
            time: state.elapsed,
            type: 'shatter',
            squadId: squad.id,
            team: squad.team,
          });
        }
      }
    } else {
      if (squad.morale < MORALE_CONFIG.routingThreshold) {
        if (
          squad.rallyCount >= MORALE_CONFIG.maxRallies ||
          troopRatio < MORALE_CONFIG.shatterTroopRatio ||
          state.armyLossesTriggered[squad.team]
        ) {
          squad.moraleState = 'shattered';
          state.events.push({
            time: state.elapsed,
            type: 'shatter',
            squadId: squad.id,
            team: squad.team,
          });
        } else {
          squad.moraleState = 'routing';
          state.events.push({
            time: state.elapsed,
            type: 'rout',
            squadId: squad.id,
            team: squad.team,
          });
        }
      } else if (squad.morale < MORALE_CONFIG.waveringThreshold) {
        squad.moraleState = 'wavering';
      } else {
        squad.moraleState = 'steady';
      }
    }
  }
}
