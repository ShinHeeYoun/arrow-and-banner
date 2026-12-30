import { useEffect, useRef, useState } from 'react';
import { ARENA_HEIGHT, ARENA_WIDTH, TICK_DT, UNIT_STATS } from '../engine/constants';
import { generateEnemyOrders } from '../engine/ai';
import { buildBattleSummary, createBattle, stepBattle } from '../engine/simulation';
import {
  BattleState,
  BattleSummary,
  PathMode,
  PostPathMode,
  SquadSetup,
  Vec2,
} from '../engine/types';
import { SettlementReport } from '../campaign/types';
import { renderBattlefield } from '../renderer/canvasRenderer';
import { PrepToolMode, attachCanvasInput } from '../renderer/inputController';
import { BattlePhase, canMutateOrders } from '../renderer/inputHelpers';
import { isActiveCombatant } from '../engine/movement';

interface BattleViewProps {
  title: string;
  initialPlayerSquads: SquadSetup[];
  initialEnemySquads: SquadSetup[];
  mode: 'campaign' | 'skirmish';
  settlementReport: SettlementReport | null;
  onBattleFinished: (summary: BattleSummary) => void;
  onExit: () => void;
  onRematch?: () => void;
}

export function BattleView({
  title,
  initialPlayerSquads,
  initialEnemySquads,
  mode,
  settlementReport,
  onBattleFinished,
  onExit,
  onRematch,
}: BattleViewProps) {
  const [phase, setPhase] = useState<BattlePhase>('prep');
  const [toolMode, setToolMode] = useState<PrepToolMode>('arrow');
  const [playerSquads, setPlayerSquads] = useState<SquadSetup[]>(initialPlayerSquads);
  const [selectedSquadId, setSelectedSquadId] = useState<string | null>(
    initialPlayerSquads[0]?.id ?? null,
  );
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [hudStats, setHudStats] = useState({
    playerActive: initialPlayerSquads.length,
    enemyActive: initialEnemySquads.length,
    elapsed: 0,
  });
  const [localSummary, setLocalSummary] = useState<BattleSummary | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleRef = useRef<BattleState | null>(null);
  const phaseRef = useRef<BattlePhase>(phase);
  const toolModeRef = useRef<PrepToolMode>(toolMode);
  const playerSquadsRef = useRef<SquadSetup[]>(playerSquads);
  const selectedRef = useRef<string | null>(selectedSquadId);
  const dragPreviewRef = useRef<{ squadId: string | null; points: Vec2[] | null }>({
    squadId: null,
    points: null,
  });
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const finishedSentRef = useRef(false);

  phaseRef.current = phase;
  toolModeRef.current = toolMode;
  playerSquadsRef.current = playerSquads;
  selectedRef.current = selectedSquadId;
  pausedRef.current = paused;
  speedRef.current = speed;

  // Attach pre-battle canvas pointer input
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return attachCanvasInput(canvas, {
      getPhase: () => phaseRef.current,
      getToolMode: () => toolModeRef.current,
      getPlayerSquads: () => playerSquadsRef.current,
      onSelectSquad: (id) => setSelectedSquadId(id),
      onMoveSquad: (id, pos) => {
        if (!canMutateOrders(phaseRef.current)) return;
        setPlayerSquads((prev) =>
          prev.map((s) => (s.id === id ? { ...s, position: pos } : s)),
        );
      },
      onSetWaypoints: (id, waypoints) => {
        if (!canMutateOrders(phaseRef.current)) return;
        setPlayerSquads((prev) =>
          prev.map((s) => (s.id === id ? { ...s, order: { ...s.order, waypoints } } : s)),
        );
      },
      onDragPreview: (squadId, points) => {
        dragPreviewRef.current = { squadId, points };
      },
    });
  }, []);

  // Main render + fixed-timestep battle loop
  useEffect(() => {
    let animId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastHudUpdate = 0;

    const frame = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (phaseRef.current === 'battle' && battleRef.current && !pausedRef.current) {
        accumulator += dtSec * speedRef.current;
        while (accumulator >= TICK_DT && battleRef.current.winner === null) {
          stepBattle(battleRef.current, TICK_DT);
          accumulator -= TICK_DT;
        }

        const b = battleRef.current;
        if (now - lastHudUpdate >= 180 || b.winner !== null) {
          lastHudUpdate = now;
          const playerActive = b.squads.filter((s) => s.team === 'player' && isActiveCombatant(s)).length;
          const enemyActive = b.squads.filter((s) => s.team === 'enemy' && isActiveCombatant(s)).length;
          setHudStats({ playerActive, enemyActive, elapsed: b.elapsed });
        }

        if (b.winner !== null && !finishedSentRef.current) {
          finishedSentRef.current = true;
          const summary = buildBattleSummary(b);
          setLocalSummary(summary);
          setPhase('ended');
          onBattleFinished(summary);
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderBattlefield(ctx, {
          phase: phaseRef.current,
          prepPlayerSquads: playerSquadsRef.current,
          prepEnemySquads: initialEnemySquads,
          battleState: battleRef.current,
          selectedSquadId: selectedRef.current,
          activeDragPath: dragPreviewRef.current.points,
          activeDragSquadId: dragPreviewRef.current.squadId,
        });
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [initialEnemySquads, onBattleFinished]);

  const selectedSquad = playerSquads.find((s) => s.id === selectedSquadId) ?? null;

  const updateOrderField = (patch: Partial<{ pathMode: PathMode; postPathMode: PostPathMode; waypoints: Vec2[] }>) => {
    if (!canMutateOrders(phase) || !selectedSquadId) return;
    setPlayerSquads((prev) =>
      prev.map((s) =>
        s.id === selectedSquadId ? { ...s, order: { ...s.order, ...patch } } : s,
      ),
    );
  };

  const rotateSelectedFacing = (deltaDeg: number) => {
    if (!canMutateOrders(phase) || !selectedSquadId) return;
    const deltaRad = (deltaDeg * Math.PI) / 180;
    setPlayerSquads((prev) =>
      prev.map((s) => (s.id === selectedSquadId ? { ...s, facing: s.facing + deltaRad } : s)),
    );
  };

  const resetSelectedFacing = () => {
    if (!canMutateOrders(phase) || !selectedSquadId) return;
    setPlayerSquads((prev) =>
      prev.map((s) => (s.id === selectedSquadId ? { ...s, facing: 0 } : s)),
    );
  };

  const clearAllArrows = () => {
    if (!canMutateOrders(phase)) return;
    setPlayerSquads((prev) =>
      prev.map((s) => ({ ...s, order: { ...s.order, waypoints: [] } })),
    );
  };

  const startBattle = () => {
    if (phase !== 'prep') return;
    const enemyOrders = generateEnemyOrders(initialEnemySquads, playerSquads);
    const enemyWithOrders = initialEnemySquads.map((e) => ({
      ...e,
      order: enemyOrders[e.id] ?? e.order,
    }));

    const seed = Math.floor(Date.now() % 1_000_000);
    battleRef.current = createBattle({
      seed,
      playerSquads,
      enemySquads: enemyWithOrders,
    });
    finishedSentRef.current = false;
    setPaused(false);
    setPhase('battle');
  };

  return (
    <div>
      <div className="battle-layout">
        <div className="canvas-wrap">
          <div className="hud-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <strong>{title}</strong>
              <span className="badge">
                {phase === 'prep'
                  ? '작전 수립 (명령 가능)'
                  : phase === 'battle'
                    ? '전투 진행 중 (명령 잠금)'
                    : '전투 종료'}
              </span>
            </div>

            {phase === 'prep' ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className={toolMode === 'arrow' ? 'active-tab' : ''}
                  onClick={() => setToolMode('arrow')}
                >
                  화살표 그리기
                </button>
                <button
                  className={toolMode === 'move' ? 'active-tab' : ''}
                  onClick={() => setToolMode('move')}
                >
                  배치 이동
                </button>
                <button onClick={clearAllArrows}>전체 화살표 지우기</button>
                <button className="success" onClick={startBattle}>
                  전투 시작 ⚔
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="subtext">
                  아군 {hudStats.playerActive} vs 적군 {hudStats.enemyActive} ·{' '}
                  {hudStats.elapsed.toFixed(1)}s
                </span>
                {phase === 'battle' && (
                  <>
                    <button onClick={() => setPaused((p) => !p)}>
                      {paused ? '재개' : '일시정지'}
                    </button>
                    <button
                      className={speed === 2 ? 'active-tab' : ''}
                      onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
                    >
                      {speed}x 배속
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <canvas
            ref={canvasRef}
            width={ARENA_WIDTH}
            height={ARENA_HEIGHT}
            className={`battle-canvas ${phase === 'prep' ? '' : 'locked'}`}
          />

          <div className="legend-row">
            <span>■ 중보병 (정면 최강·기병 저지)</span>
            <span>● 보병 (균형·지구력 우수)</span>
            <span>▲ 기병 (측후면 돌격 특화)</span>
            <span style={{ color: '#38bdf8' }}>━ 경로 우선</span>
            <span style={{ color: '#f59e0b' }}>┅ 교전 우선</span>
          </div>
        </div>

        <aside className="side-panel">
          <div className="card">
            <h2>부대 사전 전술 설정</h2>
            {phase !== 'prep' ? (
              <p className="subtext">
                전투가 시작되어 명령을 변경할 수 없습니다. 사전에 지시한 화살표와 교전 성향대로
                부대가 자율 교전합니다.
              </p>
            ) : !selectedSquad ? (
              <p className="subtext">전장에서 아군 부대를 클릭해 선택하세요.</p>
            ) : (
              <div>
                <div className="squad-title" style={{ marginBottom: 4 }}>
                  <span>{selectedSquad.name}</span>
                  <span className="badge level">Lv.{selectedSquad.level}</span>
                </div>
                <div className="subtext" style={{ marginBottom: 12 }}>
                  {UNIT_STATS[selectedSquad.type].description}
                </div>

                <div style={{ marginBottom: 12 }}>
                  <div className="subtext">1. 이동 중 교전 성향</div>
                  <div className="toggle-row">
                    <button
                      className={selectedSquad.order.pathMode === 'follow_path' ? 'active-tab' : ''}
                      onClick={() => updateOrderField({ pathMode: 'follow_path' })}
                    >
                      경로 우선
                    </button>
                    <button
                      className={
                        selectedSquad.order.pathMode === 'engage_on_sight' ? 'active-tab' : ''
                      }
                      onClick={() => updateOrderField({ pathMode: 'engage_on_sight' })}
                    >
                      교전 우선
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <div className="subtext">2. 화살표 없음 / 완료 후 행동</div>
                  <div className="toggle-row">
                    <button
                      className={selectedSquad.order.postPathMode === 'hold' ? 'active-tab' : ''}
                      onClick={() => updateOrderField({ postPathMode: 'hold' })}
                    >
                      대기 (방어)
                    </button>
                    <button
                      className={
                        selectedSquad.order.postPathMode === 'auto_engage' ? 'active-tab' : ''
                      }
                      onClick={() => updateOrderField({ postPathMode: 'auto_engage' })}
                    >
                      자동 교전
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <div className="subtext">
                    3. 초기 바라보는 방향 ({Math.round(((selectedSquad.facing * 180) / Math.PI + 360) % 360)}°)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 6 }}>
                    <button onClick={() => rotateSelectedFacing(-30)}>↺ -30°</button>
                    <button onClick={resetSelectedFacing}>정면 0°</button>
                    <button onClick={() => rotateSelectedFacing(30)}>↻ +30°</button>
                  </div>
                </div>

                <button
                  style={{ width: '100%' }}
                  onClick={() => updateOrderField({ waypoints: [] })}
                >
                  선택 부대 화살표 지우기
                </button>
              </div>
            )}
          </div>

          <div className="card">
            <h2>조작 안내</h2>
            <div className="subtext" style={{ lineHeight: 1.6 }}>
              • <strong>부대 위에서 드래그</strong>: 화살표 이동 경로 그리기
              <br />• <strong>배치 이동 모드 (또는 Shift+드래그)</strong>: 아군 구역 내 위치 조정
              <br />• 적의 <strong>측면·후면</strong>을 노려 사기 붕괴와 연쇄 패주를 유도하세요.
            </div>
            <button style={{ width: '100%', marginTop: 12 }} onClick={onExit}>
              {mode === 'campaign' ? '허브로 돌아가기' : '편성 화면으로'}
            </button>
          </div>
        </aside>
      </div>

      {phase === 'ended' && localSummary && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h2>{localSummary.winner === 'player' ? '승리!' : '패배...'}</h2>
            <div className="subtext" style={{ marginBottom: 14 }}>
              전투 시간 {localSummary.elapsed.toFixed(1)}초
              {localSummary.timedOut ? ' (시간 종료 판정)' : ' (적 사기 완전 붕괴)'}
            </div>

            {mode === 'campaign' && settlementReport && (
              <div style={{ marginBottom: 16 }}>
                <div className="stat-line">
                  <span>획득 골드</span>
                  <strong style={{ color: 'var(--gold)' }}>
                    +{settlementReport.goldEarned}G
                    {settlementReport.wasReplay ? ' (재도전 보상)' : ''}
                  </strong>
                </div>
                <div className="stat-line">
                  <span>아군 총 전사자</span>
                  <span>{settlementReport.totalCasualties}명</span>
                </div>
                <div className="stat-line">
                  <span>전멸 (영구 소멸)</span>
                  <span style={{ color: settlementReport.destroyedSquadNames.length ? 'var(--danger)' : 'inherit' }}>
                    {settlementReport.destroyedSquadNames.length > 0
                      ? settlementReport.destroyedSquadNames.join(', ')
                      : '없음'}
                  </span>
                </div>
                <div className="stat-line">
                  <span>레벨업 부대</span>
                  <span style={{ color: 'var(--success)' }}>
                    {settlementReport.leveledUpSquadNames.length > 0
                      ? settlementReport.leveledUpSquadNames.join(', ')
                      : '없음'}
                  </span>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              {mode === 'skirmish' && onRematch && (
                <button className="primary" onClick={onRematch}>
                  다시 싸우기
                </button>
              )}
              <button className="success" onClick={onExit}>
                {mode === 'campaign' ? '용병단 허브로' : '편성으로 돌아가기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
