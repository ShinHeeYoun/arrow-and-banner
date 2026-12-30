import { ARENA_HEIGHT } from './constants';
import { SquadOrder, SquadSetup } from './types';

/**
 * Rule-based tactical AI that generates pre-battle arrow orders for enemy squads.
 * - Heavy Infantry: advance toward player center and engage on sight
 * - Infantry: advance along their lane and engage
 * - Cavalry: swing wide along the top or bottom flank to strike player rear/flank
 */
export function generateEnemyOrders(
  enemySquads: SquadSetup[],
  playerSquads: SquadSetup[],
): Record<string, SquadOrder> {
  const orders: Record<string, SquadOrder> = {};

  let avgPlayerX = 240;
  let avgPlayerY = ARENA_HEIGHT / 2;
  if (playerSquads.length > 0) {
    avgPlayerX = playerSquads.reduce((acc, s) => acc + s.position.x, 0) / playerSquads.length;
    avgPlayerY = playerSquads.reduce((acc, s) => acc + s.position.y, 0) / playerSquads.length;
  }

  for (const enemy of enemySquads) {
    if (enemy.type === 'cavalry') {
      const goTop = enemy.position.y < ARENA_HEIGHT / 2;
      const flankY = goTop ? 70 : ARENA_HEIGHT - 70;
      const midX = Math.max(120, avgPlayerX - 40);
      orders[enemy.id] = {
        waypoints: [
          { x: (enemy.position.x + midX) * 0.5, y: flankY },
          { x: midX, y: flankY },
          { x: avgPlayerX, y: avgPlayerY },
        ],
        pathMode: 'follow_path',
        postPathMode: 'auto_engage',
      };
    } else if (enemy.type === 'heavy_infantry') {
      const targetX = Math.max(180, avgPlayerX + 60);
      orders[enemy.id] = {
        waypoints: [{ x: targetX, y: (enemy.position.y + avgPlayerY) * 0.5 }],
        pathMode: 'engage_on_sight',
        postPathMode: 'auto_engage',
      };
    } else {
      const targetX = Math.max(160, avgPlayerX + 30);
      orders[enemy.id] = {
        waypoints: [{ x: targetX, y: enemy.position.y }],
        pathMode: 'engage_on_sight',
        postPathMode: 'auto_engage',
      };
    }
  }

  return orders;
}
