import { useEffect, useRef, useState } from 'react';
import { ARENA_HEIGHT, ARENA_WIDTH, TICK_DT } from '../engine/constants';
import { generateEnemyOrders } from '../engine/ai';
import { isActiveCombatant } from '../engine/movement';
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
import { tacticalAudio } from '../renderer/audio';
import { renderBattlefield } from '../renderer/canvasRenderer';
import { PrepToolMode, attachCanvasInput } from '../renderer/inputController';
import { BattlePhase, canMutateOrders } from '../renderer/inputHelpers';
import {
  SquadVisualSnapshot,
  createSoldierVisualManager,
  syncAndStepSoldiers,
} from '../renderer/soldierVisuals';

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
  const [muted, setMuted] = useState(tacticalAudio.muted);

  const initialPlayerTroops = initialPlayerSquads.reduce((acc, s) => acc + s.troops, 0);
  const initialEnemyTroops = initialEnemySquads.reduce((acc, s) => acc + s.troops, 0);

  const [hudStats, setHudStats] = useState({
    playerTroops: initialPlayerTroops,
    enemyTroops: initialEnemyTroops,
    playerActive: initialPlayerSquads.length,
    enemyActive: initialEnemySquads.length,
    elapsed: 0,
  });
  const [localSummary, setLocalSummary] = useState<BattleSummary | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleRef = useRef<BattleState | null>(null);
  const soldierMgrRef = useRef(createSoldierVisualManager());
  const lastAudioEventIdxRef = useRef(0);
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

  useEffect(() => {
    let animId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastHudUpdate = 0;

    const frame = (now: number) => {
      const dtSec = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;

      if (phaseRef.current === 'battle' && battleRef.current && !pausedRef.current) {
        accumulator += dtSec * speedRef.current;
        while (accumulator >= TICK_DT && battleRef.current.winner === null) {
          stepBattle(battleRef.current, TICK_DT);
          accumulator -= TICK_DT;
        }

        const b = battleRef.current;
        // Trigger procedural audio for new battle events
        while (lastAudioEventIdxRef.current < b.events.length) {
          const ev = b.events[lastAudioEventIdxRef.current++];
          if (ev.type === 'charge') tacticalAudio.playChargeHorn();
          else if (ev.type === 'rout' || ev.type === 'army_losses') tacticalAudio.playRoutAlert();
        }
        // Subtle steel clangs while squads are locked in melee
        if (b.squads.some((s) => s.engagedTargetId !== null && isActiveCombatant(s))) {
          tacticalAudio.playSteelClash();
        }

        if (now - lastHudUpdate >= 180 || b.winner !== null) {
          lastHudUpdate = now;
          const playerActiveSquads = b.squads.filter((s) => s.team === 'player' && isActiveCombatant(s));
          const enemyActiveSquads = b.squads.filter((s) => s.team === 'enemy' && isActiveCombatant(s));
          setHudStats({
            playerTroops: playerActiveSquads.reduce((acc, s) => acc + s.troops, 0),
            enemyTroops: enemyActiveSquads.reduce((acc, s) => acc + s.troops, 0),
            playerActive: playerActiveSquads.length,
            enemyActive: enemyActiveSquads.length,
            elapsed: b.elapsed,
          });
        }

        if (b.winner !== null && !finishedSentRef.current) {
          finishedSentRef.current = true;
          const summary = buildBattleSummary(b);
          tacticalAudio.playOutcome(summary.winner === 'player');
          setLocalSummary(summary);
          setPhase('ended');
          onBattleFinished(summary);
        }
      }

      // Update individual soldier cluster visuals
      const isPrep = phaseRef.current === 'prep';
      const snapshots: SquadVisualSnapshot[] =
        isPrep || !battleRef.current
          ? [...playerSquadsRef.current, ...initialEnemySquads].map((s) => ({
              id: s.id,
              team: s.team,
              type: s.type,
              position: s.position,
              facing: s.facing,
              troops: s.troops,
              maxTroops: s.maxTroops,
              moraleState: 'steady',
              engagedTargetId: null,
              isMoving: false,
              exitedArena: false,
              formationCols: s.order.formationCols,
            }))
          : battleRef.current.squads.map((s) => ({
              id: s.id,
              team: s.team,
              type: s.type,
              position: s.position,
              facing: s.facing,
              troops: s.troops,
              maxTroops: s.maxTroops,
              moraleState: s.moraleState,
              engagedTargetId: s.engagedTargetId,
              isMoving: s.isMoving,
              exitedArena: s.exitedArena,
              formationCols: s.order.formationCols,
            }));

      const visualDt = pausedRef.current && !isPrep ? 0 : dtSec * (isPrep ? 1 : speedRef.current);
      syncAndStepSoldiers(soldierMgrRef.current, snapshots, visualDt, isPrep);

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
          soldierManager: soldierMgrRef.current,
        });
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [initialEnemySquads, onBattleFinished]);

  const selectedSquad = playerSquads.find((s) => s.id === selectedSquadId) ?? null;

  const updateOrderField = (
    patch: Partial<{
      pathMode: PathMode;
      postPathMode: PostPathMode;
      waypoints: Vec2[];
      formationCols: number;
    }>,
  ) => {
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
      prev.map((s) => (s.id === selectedSquadId ? { ...s, facing: -Math.PI / 2 } : s)),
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
    lastAudioEventIdxRef.current = 0;
    finishedSentRef.current = false;
    setPaused(false);
    tacticalAudio.playWarDrum();
    setPhase('battle');
  };

  const toggleMute = () => {
    const next = !muted;
    tacticalAudio.muted = next;
    setMuted(next);
  };

  const handleBackClick = () => {
    if (phase === 'battle') {
      const ok = window.confirm('전투가 진행 중입니다. 정말 퇴각하고 전장을 나가시겠습니까?');
      if (!ok) return;
    }
    onExit();
  };

  const totalPower = Math.max(1, hudStats.playerTroops + hudStats.enemyTroops);
  const playerRatioPct = Math.round((hudStats.playerTroops / totalPower) * 100);

  return (
    <div className="battle-viewport">
      {/* Top Floating War HUD */}
      <header className="battle-top-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={handleBackClick} style={{ padding: '6px 10px' }}>
            ← 나가기
          </button>
          <strong className="serif" style={{ color: 'var(--gold-bright)' }}>
            {title}
          </strong>
          <span className="badge">
            {phase === 'prep' ? '배치 · 화살표 작전' : phase === 'battle' ? '교전 중 (명령 잠금)' : '전투 종료'}
          </span>
        </div>

        {/* Total War Balance of Power Bar */}
        <div className="balance-bar-wrap">
          <div className="balance-bar-labels">
            <span style={{ color: '#93c5fd' }}>
              아군 {hudStats.playerTroops}명 ({hudStats.playerActive}부대)
            </span>
            <span style={{ color: 'var(--muted)' }}>
              {phase === 'prep' ? '전력 균형' : `${hudStats.elapsed.toFixed(1)}s`}
            </span>
            <span style={{ color: '#fca5a5' }}>
              적군 {hudStats.enemyTroops}명 ({hudStats.enemyActive}부대)
            </span>
          </div>
          <div className="balance-bar-track">
            <div className="balance-bar-player" style={{ width: `${playerRatioPct}%` }} />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          {phase === 'battle' && (
            <>
              <button onClick={() => setPaused((p) => !p)}>{paused ? '▶ 재개' : '⏸ 정지'}</button>
              <button
                className={speed === 2 ? 'active-tab' : ''}
                onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
              >
                {speed}x
              </button>
            </>
          )}
          <button onClick={toggleMute} title="효과음 켜기/끄기">
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      {/* Main Full-Viewport Canvas Area */}
      <div className="battle-stage-area">
        <canvas
          ref={canvasRef}
          width={ARENA_WIDTH}
          height={ARENA_HEIGHT}
          className={`battle-canvas-full ${phase === 'prep' ? '' : 'locked'}`}
        />
      </div>

      {/* Bottom Prep Command Dock (completely hidden once battle begins for pure immersion) */}
      {phase === 'prep' && (
        <footer className="battle-bottom-dock">
          <div className="dock-group">
            <button
              className={toolMode === 'arrow' ? 'active-tab' : ''}
              onClick={() => setToolMode('arrow')}
            >
              ↗ 화살표 그리기
            </button>
            <button
              className={toolMode === 'move' ? 'active-tab' : ''}
              onClick={() => setToolMode('move')}
            >
              ✥ 배치 이동
            </button>
            <button onClick={clearAllArrows}>전체 지우기</button>
          </div>

          <div className="dock-divider" />

          {selectedSquad ? (
            <div className="dock-group">
              <strong style={{ color: 'var(--gold-bright)', marginRight: 4 }}>
                {selectedSquad.name}
              </strong>
              <span className="dock-label">이동중:</span>
              <button
                className={selectedSquad.order.pathMode === 'follow_path' ? 'active-tab' : ''}
                onClick={() => updateOrderField({ pathMode: 'follow_path' })}
              >
                경로 우선
              </button>
              <button
                className={selectedSquad.order.pathMode === 'engage_on_sight' ? 'active-tab' : ''}
                onClick={() => updateOrderField({ pathMode: 'engage_on_sight' })}
              >
                교전 우선
              </button>

              <span className="dock-label" style={{ marginLeft: 6 }}>
                완료후:
              </span>
              <button
                className={selectedSquad.order.postPathMode === 'hold' ? 'active-tab' : ''}
                onClick={() => updateOrderField({ postPathMode: 'hold' })}
              >
                대기
              </button>
              <button
                className={selectedSquad.order.postPathMode === 'auto_engage' ? 'active-tab' : ''}
                onClick={() => updateOrderField({ postPathMode: 'auto_engage' })}
              >
                자동 교전
              </button>

              <span className="dock-label" style={{ marginLeft: 6 }}>
                진형:
              </span>
              {(() => {
                const maxCols = Math.min(12, selectedSquad.maxTroops);
                const curCols =
                  selectedSquad.order.formationCols ??
                  (selectedSquad.type === 'cavalry' ? 0 : 5);
                const curRows = curCols > 0 ? Math.ceil(selectedSquad.maxTroops / curCols) : 0;
                const wideCols = Math.min(maxCols, Math.max(6, Math.ceil(selectedSquad.maxTroops / 2)));
                const deepCols = 2;
                const squareCols = Math.round(Math.sqrt(selectedSquad.maxTroops));
                return (
                  <>
                    <button
                      onClick={() =>
                        updateOrderField({
                          formationCols: Math.max(2, (curCols || squareCols) - 1),
                        })
                      }
                      title="열 줄이기 (종대)"
                    >
                      −
                    </button>
                    <span className="badge" style={{ minWidth: 52, textAlign: 'center' }}>
                      {curCols === 0 ? '쐐기진' : `${curCols}×${curRows}`}
                    </span>
                    <button
                      onClick={() =>
                        updateOrderField({
                          formationCols: Math.min(maxCols, (curCols || squareCols) + 1),
                        })
                      }
                      title="열 늘리기 (횡대)"
                    >
                      +
                    </button>
                    <button
                      className={curCols === wideCols ? 'active-tab' : ''}
                      onClick={() => updateOrderField({ formationCols: wideCols })}
                    >
                      횡대
                    </button>
                    <button
                      className={curCols === squareCols ? 'active-tab' : ''}
                      onClick={() => updateOrderField({ formationCols: squareCols })}
                    >
                      방진
                    </button>
                    <button
                      className={curCols === deepCols ? 'active-tab' : ''}
                      onClick={() => updateOrderField({ formationCols: deepCols })}
                    >
                      종대
                    </button>
                    {selectedSquad.type === 'cavalry' && (
                      <button
                        className={curCols === 0 ? 'active-tab' : ''}
                        onClick={() => updateOrderField({ formationCols: 0 })}
                      >
                        쐐기
                      </button>
                    )}
                  </>
                );
              })()}

              <span className="dock-label" style={{ marginLeft: 6 }}>
                방향:
              </span>
              <button onClick={() => rotateSelectedFacing(-30)}>↺</button>
              <button onClick={resetSelectedFacing}>북쪽</button>
              <button onClick={() => rotateSelectedFacing(30)}>↻</button>
              <button onClick={() => updateOrderField({ waypoints: [] })}>선 지우기</button>
            </div>
          ) : (
            <span className="subtext">하단 아군 부대를 클릭하거나 드래그해 작전을 지시하세요.</span>
          )}

          <button className="war-cta" onClick={startBattle} style={{ padding: '10px 22px' }}>
            전투 개시 ⚔
          </button>
        </footer>
      )}

      {/* Dramatic Settlement Overlay */}
      {phase === 'ended' && localSummary && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h2
              style={{
                color: localSummary.winner === 'player' ? 'var(--gold-bright)' : '#f87171',
              }}
            >
              {localSummary.winner === 'player' ? '승 리' : '패 배'}
            </h2>
            <div className="subtext" style={{ textAlign: 'center', marginBottom: 18 }}>
              전투 시간 {localSummary.elapsed.toFixed(1)}초 ·{' '}
              {localSummary.timedOut ? '시간 종료 판정' : '적 사기 완전 붕괴'}
            </div>

            {mode === 'campaign' && settlementReport && (
              <div style={{ marginBottom: 20 }}>
                <div className="stat-line">
                  <span>전리품 / 용병 보수</span>
                  <strong style={{ color: 'var(--gold-bright)' }}>
                    +{settlementReport.goldEarned} G
                    {settlementReport.wasReplay ? ' (재도전 보상)' : ''}
                  </strong>
                </div>
                <div className="stat-line">
                  <span>아군 전사자</span>
                  <span>{settlementReport.totalCasualties}명</span>
                </div>
                <div className="stat-line">
                  <span>전멸 (영구 소멸)</span>
                  <span
                    style={{
                      color: settlementReport.destroyedSquadNames.length ? '#f87171' : 'inherit',
                    }}
                  >
                    {settlementReport.destroyedSquadNames.length > 0
                      ? settlementReport.destroyedSquadNames.join(', ')
                      : '없음'}
                  </span>
                </div>
                <div className="stat-line">
                  <span>승급한 부대</span>
                  <span style={{ color: '#86efac' }}>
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
                  재전투
                </button>
              )}
              <button className="gold-cta" onClick={onExit}>
                {mode === 'campaign' ? '병력 화면으로 →' : '편성 화면으로'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
