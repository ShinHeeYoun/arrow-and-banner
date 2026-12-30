import { ARENA_HEIGHT, ARENA_WIDTH } from './constants';
import { SquadOrder, SquadSetup } from './types';

/**
 * Rule-based tactical AI for vertical (Enemy Top vs Player Bottom) battlefield:
 * - Heavy Infantry: march south toward player center and engage on sight
 * - Infantry: advance along their vertical lane and engage
 * - Cavalry: swing wide along left or right edge to strike player's south flank/rear
 */
export function generateEnemyOrders(
  enemySquads: SquadSetup[],
  playerSquads: SquadSetup[],
): Record<string, SquadOrder> {
  const orders: Record<string, SquadOrder> = {};

  let avgPlayerX = ARENA_WIDTH / 2;
  let avgPlayerY = ARENA_HEIGHT - 180;
  if (playerSquads.length > 0) {
    avgPlayerX = playerSquads.reduce((acc, s) => acc + s.position.x, 0) / playerSquads.length;
    avgPlayerY = playerSquads.reduce((acc, s) => acc + s.position.y, 0) / playerSquads.length;
  }

  for (const enemy of enemySquads) {
    if (enemy.type === 'cavalry') {
      const goLeft = enemy.position.x < ARENA_WIDTH / 2;
      const flankX = goLeft ? 95 : ARENA_WIDTH - 95;
      const rearY = Math.min(ARENA_HEIGHT - 70, avgPlayerY + 45);
      orders[enemy.id] = {
        waypoints: [
          { x: flankX, y: (enemy.position.y + rearY) * 0.5 },
          { x: flankX, y: rearY },
          { x: avgPlayerX, y: avgPlayerY },
        ],
        pathMode: 'follow_path',
        postPathMode: 'auto_engage',
      };
    } else if (enemy.type === 'heavy_infantry') {
      const targetY = Math.min(ARENA_HEIGHT - 140, avgPlayerY - 50);
      orders[enemy.id] = {
        waypoints: [{ x: (enemy.position.x + avgPlayerX) * 0.5, y: targetY }],
        pathMode: 'engage_on_sight',
        postPathMode: 'auto_engage',
      };
    } else {
      const targetY = Math.min(ARENA_HEIGHT - 120, avgPlayerY - 20);
      orders[enemy.id] = {
        waypoints: [{ x: enemy.position.x, y: targetY }],
        pathMode: 'engage_on_sight',
        postPathMode: 'auto_engage',
      };
    }
  }

  return orders;
}
