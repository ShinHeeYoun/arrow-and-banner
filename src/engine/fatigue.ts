import { LEVEL_BONUS_PER_LEVEL, UNIT_STATS } from './constants';
import { FatigueState, SquadState } from './types';

export function getFatigueState(stamina: number): FatigueState {
  if (stamina >= 75) return 'fresh';
  if (stamina >= 45) return 'winded';
  if (stamina >= 20) return 'tired';
  return 'exhausted';
}

export function updateFatigue(squad: SquadState, dt: number): void {
  if (squad.troops <= 0 || squad.exitedArena) return;

  const stats = UNIT_STATS[squad.type];
  const traitFactor = squad.traits.includes('tireless') ? 0.75 : 1.0;
  const levelFactor =
    Math.max(0.65, 1 - (squad.level - 1) * LEVEL_BONUS_PER_LEVEL.fatigueReduction) * traitFactor;

  let delta = 0;
  if (squad.engagedTargetId !== null) {
    delta -= stats.fightFatigueRate * levelFactor * dt;
  } else if (squad.isMoving) {
    delta -= stats.moveFatigueRate * levelFactor * dt;
  } else {
    // Recover stamina while stationary and not fighting
    delta += 6.0 * dt;
  }

  squad.stamina = Math.max(0, Math.min(100, squad.stamina + delta));
  squad.fatigueState = getFatigueState(squad.stamina);
}
