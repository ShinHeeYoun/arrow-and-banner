import { useEffect, useRef, useState } from 'react';
import { ARENA_HEIGHT, ARENA_WIDTH, TICK_DT } from '../engine/constants';
import { generateEnemyOrders } from '../engine/ai';
import { isActiveCombatant } from '../engine/movement';
import { buildBattleSummary, createBattle, stepBattle } from '../engine/simulation';
import {
  BattleState,
  BattleSummary,
  MoraleState,
  PathMode,
  PostPathMode,
  SquadSetup,
  UnitType,
  Vec2,
} from '../engine/types';
import { SettlementReport } from '../campaign/types';
import { tacticalAudio } from '../renderer/audio';
import { renderBattlefield } from '../renderer/canvasRenderer';
import { attachCanvasInput } from '../renderer/inputController';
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

interface UnitCardView {
  id: string;
  name: string;
  type: UnitType;
  troops: number;
  maxTroops: number;
  level: number;
  moralePct: number;
  staminaPct: number;
  moraleState: MoraleState;
  hasArrow: boolean;
}

const SHAPE_ICON: Record<UnitType, string> = {
  heavy_infantry: '■',
  infantry: '●',
  cavalry: '▲',
};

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
  const [liveCards, setLiveCards] = useState<UnitCardView[]>([]);
  const [localSummary, setLocalSummary] = useState<BattleSummary | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleRef = useRef<BattleState | null>(null);
  const soldierMgrRef = useRef(createSoldierVisualManager());
  const lastAudioEventIdxRef = useRef(0);
  const phaseRef = useRef<BattlePhase>(phase);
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
  playerSquadsRef.current = playerSquads;
  selectedRef.current = selectedSquadId;
  pausedRef.current = paused;
  speedRef.current = speed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return attachCanvasInput(canvas, {
      getPhase: () => phaseRef.current,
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
        while (lastAudioEventIdxRef.current < b.events.length) {
          const ev = b.events[lastAudioEventIdxRef.current++];
          if (ev.type === 'charge') tacticalAudio.playChargeHorn();
          else if (ev.type === 'rout' || ev.type === 'army_losses') tacticalAudio.playRoutAlert();
        }
        if (b.squads.some((s) => s.engagedTargetId !== null && isActiveCombatant(s))) {
          tacticalAudio.playSteelClash();
        }

        if (now - lastHudUpdate >= 200 || b.winner !== null) {
          lastHudUpdate = now;
          const playerAll = b.squads.filter((s) => s.team === 'player');
          const playerActiveSquads = playerAll.filter((s) => isActiveCombatant(s));
          const enemyActiveSquads = b.squads.filter((s) => s.team === 'enemy' && isActiveCombatant(s));
          setHudStats({
            playerTroops: playerActiveSquads.reduce((acc, s) => acc + s.troops, 0),
            enemyTroops: enemyActiveSquads.reduce((acc, s) => acc + s.troops, 0),
            playerActive: playerActiveSquads.length,
            enemyActive: enemyActiveSquads.length,
            elapsed: b.elapsed,
          });
          setLiveCards(
            playerAll.map((s) => ({
              id: s.id,
              name: s.name,
              type: s.type,
              troops: s.troops,
              maxTroops: s.maxTroops,
              level: s.level,
              moralePct: Math.round((s.morale / Math.max(1, s.maxMorale)) * 100),
              staminaPct: Math.round(s.stamina),
              moraleState: s.moraleState,
              hasArrow: s.order.waypoints.length > 0,
            })),
          );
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

  const displayCards: UnitCardView[] =
    phase === 'prep'
      ? playerSquads.map((s) => ({
          id: s.id,
          name: s.name,
          type: s.type,
          troops: s.troops,
          maxTroops: s.maxTroops,
          level: s.level,
          moralePct: 100,
          staminaPct: 100,
          moraleState: 'steady',
          hasArrow: s.order.waypoints.length > 0,
        }))
      : liveCards;

  return (
    <div className="battle-viewport">
      {/* Top Floating War HUD */}
      <header className="battle-top-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={handleBackClick} style={{ padding: '6px 12px' }}>
            ← 나가기
          </button>
          <strong className="serif" style={{ color: 'var(--gold-bright)', fontSize: '1.02rem' }}>
            {title}
          </strong>
          <span className="badge">
            {phase === 'prep'
              ? '좌클릭: 이동 · 우클릭: 화살표'
              : phase === 'battle'
                ? '교전 중 (명령 잠금)'
                : '전투 종료'}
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
              <button onClick={() => setPaused((p) => !p)}>
                {paused ? '▶ 재개' : '⏸ 정지'}
              </button>
              <button
                className={speed === 2 ? 'active-tab' : ''}
                onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
              >
                {speed}x 배속
              </button>
            </>
          )}
          <button onClick={toggleMute} title="효과음 켜기/끄기">
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      {/* Spacious Full-Viewport Canvas Area */}
      <div className="battle-stage-area">
        <canvas
          ref={canvasRef}
          width={ARENA_WIDTH}
          height={ARENA_HEIGHT}
          className={`battle-canvas-full ${phase === 'prep' ? '' : 'locked'}`}
        />
      </div>

      {/* Total War Style Bottom Command & Unit Card Panel */}
      <footer className="tw-bottom-hud">
        {/* Left: Prep Command Controls (or Battle Status Legend) */}
        <div className="tw-command-panel">
          {phase === 'prep' && selectedSquad ? (
            <>
              <div className="tw-cmd-row">
                <span className="tw-cmd-title">{selectedSquad.name}</span>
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
                <button
                  className={selectedSquad.order.postPathMode === 'hold' ? 'active-tab' : ''}
                  onClick={() => updateOrderField({ postPathMode: 'hold' })}
                >
                  완료후 대기
                </button>
                <button
                  className={selectedSquad.order.postPathMode === 'auto_engage' ? 'active-tab' : ''}
                  onClick={() => updateOrderField({ postPathMode: 'auto_engage' })}
                >
                  완료후 교전
                </button>
              </div>
              <div className="tw-cmd-row">
                {(() => {
                  const maxCols = Math.min(24, selectedSquad.maxTroops);
                  const defaultCols =
                    selectedSquad.type === 'cavalry'
                      ? 0
                      : selectedSquad.type === 'heavy_infantry'
                        ? 10
                        : 12;
                  const curCols = selectedSquad.order.formationCols ?? defaultCols;
                  const curRows = curCols > 0 ? Math.ceil(selectedSquad.maxTroops / curCols) : 0;
                  const wideCols = Math.min(maxCols, 20);
                  const squareCols = Math.round(Math.sqrt(selectedSquad.maxTroops));
                  const deepCols = 5;
                  return (
                    <>
                      <span className="dock-label">진형</span>
                      <button
                        onClick={() =>
                          updateOrderField({
                            formationCols: Math.max(4, (curCols || squareCols) - 2),
                          })
                        }
                      >
                        −
                      </button>
                      <span className="badge" style={{ minWidth: 58, textAlign: 'center' }}>
                        {curCols === 0 ? '쐐기진' : `${curCols}×${curRows}`}
                      </span>
                      <button
                        onClick={() =>
                          updateOrderField({
                            formationCols: Math.min(maxCols, (curCols || squareCols) + 2),
                          })
                        }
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
                <span className="dock-label" style={{ marginLeft: 4 }}>
                  시선
                </span>
                <button onClick={() => rotateSelectedFacing(-30)}>↺</button>
                <button onClick={resetSelectedFacing}>북쪽</button>
                <button onClick={() => rotateSelectedFacing(30)}>↻</button>
                <button onClick={() => updateOrderField({ waypoints: [] })}>선 지우기</button>
                <button onClick={clearAllArrows}>전체 지우기</button>
              </div>
            </>
          ) : (
            <div className="subtext" style={{ padding: '4px 6px', lineHeight: 1.5 }}>
              {phase === 'prep'
                ? '하단 부대 카드나 전장의 부대를 클릭해 진형과 전술을 설정하세요.'
                : '전투가 시작되어 명령이 잠겼습니다. 부대 카드에서 실시간 병력과 사기를 확인하세요.'}
            </div>
          )}
        </div>

        {/* Center: Total War Unit Cards Tray */}
        <div className="tw-unit-cards">
          {displayCards.map((card) => {
            const isSelected = phase === 'prep' && card.id === selectedSquadId;
            const isRout = card.moraleState === 'routing' || card.moraleState === 'shattered';
            return (
              <div
                key={card.id}
                className={`tw-unit-card ${isSelected ? 'selected' : ''} ${isRout ? 'routing' : ''}`}
                onClick={() => phase === 'prep' && setSelectedSquadId(card.id)}
              >
                <div className="tw-card-top">
                  <span className="tw-card-icon">{SHAPE_ICON[card.type]}</span>
                  <span className="tw-card-lv">Lv{card.level}</span>
                </div>
                <div className="tw-card-troops">
                  {card.troops}
                  <span>/{card.maxTroops}</span>
                </div>
                <div className="tw-card-name">{card.name}</div>
                <div className="tw-card-bars">
                  <div className="tw-bar-bg">
                    <div
                      className="tw-bar-morale"
                      style={{
                        width: `${card.moralePct}%`,
                        background:
                          card.moraleState === 'steady'
                            ? '#22c55e'
                            : card.moraleState === 'wavering'
                              ? '#f59e0b'
                              : '#ef4444',
                      }}
                    />
                  </div>
                  <div className="tw-bar-bg">
                    <div className="tw-bar-stamina" style={{ width: `${card.staminaPct}%` }} />
                  </div>
                </div>
                {phase === 'prep' && card.hasArrow && <span className="tw-arrow-dot">↗</span>}
                {isRout && <div className="tw-rout-stamp">패주</div>}
              </div>
            );
          })}
        </div>

        {/* Right: Prominent Start Battle CTA */}
        <div className="tw-action-panel">
          {phase === 'prep' ? (
            <button className="war-cta tw-start-btn" onClick={startBattle}>
              전투 개시 ⚔
            </button>
          ) : (
            <div className="subtext" style={{ textAlign: 'center', fontWeight: 700 }}>
              {phase === 'battle' ? '교전 진행 중' : '전투 종료'}
            </div>
          )}
        </div>
      </footer>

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
                    {settlementReport.wasReplay ? ' (재의뢰 보상)' : ''}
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
