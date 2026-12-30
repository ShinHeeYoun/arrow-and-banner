import { useState } from 'react';
import { ARENA_WIDTH, UNIT_STATS } from '../engine/constants';
import { SquadSetup, UnitType } from '../engine/types';
import { SKIRMISH_PRESETS } from '../campaign/stages';

interface SkirmishSetupProps {
  onLaunch: (playerSquads: SquadSetup[], enemySquads: SquadSetup[]) => void;
  onBackTitle: () => void;
}

const BUDGET = 600;
const TYPES: UnitType[] = ['heavy_infantry', 'infantry', 'cavalry'];

// Vertical 1600x960 battlefield: Player Bottom (y=790, facing North -PI/2), Enemy Top (y=210, facing South +PI/2)
function buildSquadsFromTypes(types: UnitType[], team: 'player' | 'enemy'): SquadSetup[] {
  const spacing = Math.min(180, (ARENA_WIDTH - 320) / Math.max(1, types.length));
  const startX = ARENA_WIDTH / 2 - ((types.length - 1) * spacing) / 2;
  const y = team === 'player' ? 790 : 210;
  return types.map((type, idx) => {
    const stats = UNIT_STATS[type];
    return {
      id: `${team}-sk-${idx + 1}`,
      name: `${team === 'player' ? '아군' : '적군'} ${stats.label} ${idx + 1}`,
      team,
      type,
      position: { x: Math.round(startX + idx * spacing), y },
      facing: team === 'player' ? -Math.PI / 2 : Math.PI / 2,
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

export function SkirmishSetup({ onLaunch, onBackTitle }: SkirmishSetupProps) {
  const [playerList, setPlayerList] = useState<UnitType[]>(['heavy_infantry', 'infantry', 'cavalry']);
  const [enemyList, setEnemyList] = useState<UnitType[]>([
    'heavy_infantry',
    'infantry',
    'infantry',
    'cavalry',
  ]);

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
    <div className="step-shell">
      <header className="step-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onBackTitle} style={{ padding: '6px 10px' }}>
            ← 타이틀
          </button>
          <strong className="serif" style={{ color: 'var(--gold-bright)', fontSize: '1.15rem' }}>
            자유 전투 (스커미시) 편성
          </strong>
        </div>
      </header>

      <div className="grid-2">
        <section className="war-card">
          <div className="step-title-row">
            <h2>아군 편성 (남부)</h2>
            <span className="gold-pill">
              {playerCost} / {BUDGET} P
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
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
          <div className="list-stack">
            {playerList.map((t, idx) => (
              <div key={idx} className="item-row">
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

        <section className="war-card">
          <div className="step-title-row">
            <h2>적군 편성 (북부)</h2>
            <span className="gold-pill">
              {enemyCost} / {BUDGET} P
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
            {SKIRMISH_PRESETS.map((p) => (
              <button key={p.id} onClick={() => setEnemyList([...p.units])}>
                {p.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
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
          <div className="list-stack" style={{ marginBottom: 18 }}>
            {enemyList.map((t, idx) => (
              <div key={idx} className="item-row">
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
            className="war-cta"
            style={{ width: '100%', padding: '12px 20px' }}
            disabled={playerList.length === 0 || enemyList.length === 0}
            onClick={() =>
              onLaunch(
                buildSquadsFromTypes(playerList, 'player'),
                buildSquadsFromTypes(enemyList, 'enemy'),
              )
            }
          >
            전장 배치로 출진 ⚔
          </button>
        </section>
      </div>
    </div>
  );
}
