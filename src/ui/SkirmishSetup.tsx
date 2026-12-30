import { useState } from 'react';
import { ARENA_HEIGHT, UNIT_STATS } from '../engine/constants';
import { SquadSetup, UnitType } from '../engine/types';
import { SKIRMISH_PRESETS } from '../campaign/stages';

interface SkirmishSetupProps {
  onLaunch: (playerSquads: SquadSetup[], enemySquads: SquadSetup[]) => void;
}

const BUDGET = 600;
const TYPES: UnitType[] = ['heavy_infantry', 'infantry', 'cavalry'];

function buildSquadsFromTypes(types: UnitType[], team: 'player' | 'enemy'): SquadSetup[] {
  const spacing = Math.min(95, (ARENA_HEIGHT - 140) / Math.max(1, types.length));
  const startY = ARENA_HEIGHT / 2 - ((types.length - 1) * spacing) / 2;
  const x = team === 'player' ? 210 : 790;
  return types.map((type, idx) => {
    const stats = UNIT_STATS[type];
    return {
      id: `${team}-sk-${idx + 1}`,
      name: `${team === 'player' ? '아군' : '적군'} ${stats.label} ${idx + 1}`,
      team,
      type,
      position: { x, y: Math.round(startY + idx * spacing) },
      facing: team === 'player' ? 0 : Math.PI,
      troops: stats.maxTroops,
      maxTroops: stats.maxTroops,
      level: 1,
      order: {
        waypoints: [],
        pathMode: type === 'cavalry' ? 'follow_path' : 'engage_on_sight',
        postPathMode: type === 'heavy_infantry' ? 'hold' : 'auto_engage',
      },
    };
  });
}

export function SkirmishSetup({ onLaunch }: SkirmishSetupProps) {
  const [playerList, setPlayerList] = useState<UnitType[]>(['heavy_infantry', 'infantry', 'cavalry']);
  const [enemyList, setEnemyList] = useState<UnitType[]>(['heavy_infantry', 'infantry', 'infantry', 'cavalry']);

  const playerCost = playerList.reduce((acc, t) => acc + UNIT_STATS[t].cost, 0);
  const enemyCost = enemyList.reduce((acc, t) => acc + UNIT_STATS[t].cost, 0);

  const addUnit = (side: 'player' | 'enemy', type: UnitType) => {
    const cost = UNIT_STATS[type].cost;
    if (side === 'player') {
      if (playerCost + cost > BUDGET || playerList.length >= 8) return;
      setPlayerList((prev) => [...prev, type]);
    } else {
      if (enemyCost + cost > BUDGET || enemyList.length >= 8) return;
      setEnemyList((prev) => [...prev, type]);
    }
  };

  return (
    <div className="grid-2">
      <section className="card">
        <h2>
          <span>아군 편성 (자유 전투)</span>
          <span className="gold-pill">
            {playerCost} / {BUDGET} P
          </span>
        </h2>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {TYPES.map((t) => (
            <button
              key={t}
              disabled={playerCost + UNIT_STATS[t].cost > BUDGET || playerList.length >= 8}
              onClick={() => addUnit('player', t)}
            >
              + {UNIT_STATS[t].label} ({UNIT_STATS[t].cost}P)
            </button>
          ))}
        </div>
        <div className="roster-list">
          {playerList.map((t, idx) => (
            <div key={idx} className="roster-item">
              <span>
                {UNIT_STATS[t].label} ({UNIT_STATS[t].maxTroops}명)
              </span>
              <button onClick={() => setPlayerList((prev) => prev.filter((_, i) => i !== idx))}>
                제거
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>
          <span>적군 편성</span>
          <span className="gold-pill">
            {enemyCost} / {BUDGET} P
          </span>
        </h2>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
          {SKIRMISH_PRESETS.map((p) => (
            <button key={p.id} onClick={() => setEnemyList([...p.units])}>
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {TYPES.map((t) => (
            <button
              key={t}
              disabled={enemyCost + UNIT_STATS[t].cost > BUDGET || enemyList.length >= 8}
              onClick={() => addUnit('enemy', t)}
            >
              + {UNIT_STATS[t].label} ({UNIT_STATS[t].cost}P)
            </button>
          ))}
        </div>
        <div className="roster-list" style={{ marginBottom: 14 }}>
          {enemyList.map((t, idx) => (
            <div key={idx} className="roster-item">
              <span>
                {UNIT_STATS[t].label} ({UNIT_STATS[t].maxTroops}명)
              </span>
              <button onClick={() => setEnemyList((prev) => prev.filter((_, i) => i !== idx))}>
                제거
              </button>
            </div>
          ))}
        </div>

        <button
          className="success"
          style={{ width: '100%' }}
          disabled={playerList.length === 0 || enemyList.length === 0}
          onClick={() =>
            onLaunch(
              buildSquadsFromTypes(playerList, 'player'),
              buildSquadsFromTypes(enemyList, 'enemy'),
            )
          }
        >
          자유 전투 시작 ⚔
        </button>
      </section>
    </div>
  );
}
