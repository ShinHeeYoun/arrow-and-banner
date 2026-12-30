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
  TerrainZone,
  UnitType,
  Vec2,
} from '../engine/types';
import { SettlementReport } from '../campaign/types';
import { tacticalAudio } from '../renderer/audio';
import { renderBattlefield } from '../renderer/canvasRenderer';
import { attachCanvasInput } from '../renderer/inputController';
import { BattlePhase, CameraState, MarqueeBox, canMutateOrders } from '../renderer/inputHelpers';
import {
  SquadVisualSnapshot,
  createSoldierVisualManager,
  syncAndStepSoldiers,
} from '../renderer/soldierVisuals';

interface BattleViewProps {
  title: string;
  initialPlayerSquads: SquadSetup[];
  initialEnemySquads: SquadSetup[];
  terrains: TerrainZone[];
  mode: 'campaign' | 'skirmish';
  settlementReport: SettlementReport | null;
  onBattleFinished: (summary: BattleSummary) => void;
  onExit: () => void;
  onRematchWithPlan?: (savedPlayerSquads: SquadSetup[]) => void;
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
  startDelay: number;
}

const SHAPE_ICON: Record<UnitType, string> = {
  heavy_infantry: '■',
  infantry: '●',
  cavalry: '▲',
};

const START_DELAYS = [0, 5, 10, 15];

export function BattleView({
  title,
  initialPlayerSquads,
  initialEnemySquads,
  terrains,
  mode,
  settlementReport,
  onBattleFinished,
  onExit,
  onRematchWithPlan,
}: BattleViewProps) {
  const [phase, setPhase] = useState<BattlePhase>('prep');
  const [playerSquads, setPlayerSquads] = useState<SquadSetup[]>(initialPlayerSquads);
  const [selectedSquadIds, setSelectedSquadIds] = useState<string[]>(
    initialPlayerSquads[0] ? [initialPlayerSquads[0].id] : [],
  );
  const [camera, setCamera] = useState<CameraState>({ zoom: 1, panX: 0, panY: 0 });
  const [previewSeconds, setPreviewSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [muted, setMuted] = useState(tacticalAudio.muted);
  const [climaxBanner, setClimaxBanner] = useState<'player' | 'enemy' | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);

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
  const lastEventIdxRef = useRef(0);
  const phaseRef = useRef<BattlePhase>(phase);
  const playerSquadsRef = useRef<SquadSetup[]>(playerSquads);
  const selectedIdsRef = useRef<string[]>(selectedSquadIds);
  const cameraRef = useRef<CameraState>(camera);
  const previewSecondsRef = useRef(previewSeconds);
  const dragPreviewRef = useRef<{ squadId: string | null; points: Vec2[] | null }>({
    squadId: null,
    points: null,
  });
  const marqueeRef = useRef<MarqueeBox | null>(null);
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const climaxRef = useRef<{ active: boolean; remaining: number }>({ active: false, remaining: 0 });
  const finishedSentRef = useRef(false);

  phaseRef.current = phase;
  playerSquadsRef.current = playerSquads;
  selectedIdsRef.current = selectedSquadIds;
  cameraRef.current = camera;
  previewSecondsRef.current = previewSeconds;
  pausedRef.current = paused;
  speedRef.current = speed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return attachCanvasInput(canvas, {
      getPhase: () => phaseRef.current,
      getPlayerSquads: () => playerSquadsRef.current,
      getSelectedIds: () => selectedIdsRef.current,
      getCamera: () => cameraRef.current,
      onChangeCamera: (cam) => setCamera(cam),
      onSelectSquads: (ids) => setSelectedSquadIds(ids),
      onMoveSquads: (updates) => {
        if (!canMutateOrders(phaseRef.current)) return;
        const map = new Map(updates.map((u) => [u.id, u.pos]));
        setPlayerSquads((prev) =>
          prev.map((s) => (map.has(s.id) ? { ...s, position: map.get(s.id)! } : s)),
        );
      },
      onSetWaypointsBatch: (updates) => {
        if (!canMutateOrders(phaseRef.current)) return;
        const map = new Map(updates.map((u) => [u.id, u.waypoints]));
        setPlayerSquads((prev) =>
          prev.map((s) =>
            map.has(s.id) ? { ...s, order: { ...s.order, waypoints: map.get(s.id)! } } : s,
          ),
        );
      },
      onSetFacingBatch: (ids, facing) => {
        if (!canMutateOrders(phaseRef.current)) return;
        const set = new Set(ids);
        setPlayerSquads((prev) => prev.map((s) => (set.has(s.id) ? { ...s, facing } : s)));
      },
      onDragPreview: (squadId, points) => {
        dragPreviewRef.current = { squadId, points };
      },
      onMarqueePreview: (box) => {
        marqueeRef.current = box;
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
        const b = battleRef.current;

        if (!climaxRef.current.active) {
          accumulator += dtSec * speedRef.current;
          while (accumulator >= TICK_DT && b.winner === null) {
            stepBattle(b, TICK_DT);
            accumulator -= TICK_DT;
          }

          // Process new battle events for medieval audio cues
          while (lastEventIdxRef.current < b.events.length) {
            const ev = b.events[lastEventIdxRef.current++];
            if (ev.type === 'charge') {
              tacticalAudio.playChargeHorn();
            } else if (ev.type === 'rout' || ev.type === 'army_losses') {
              tacticalAudio.playRoutAlert();
            }
          }

          if (b.squads.some((s) => s.engagedTargetId !== null && isActiveCombatant(s))) {
            tacticalAudio.playSteelClash();
          }

          if (now - lastHudUpdate >= 200 || b.winner !== null) {
            lastHudUpdate = now;
            const playerAll = b.squads.filter((s) => s.team === 'player');
            const playerActiveSquads = playerAll.filter((s) => isActiveCombatant(s));
            const enemyActiveSquads = b.squads.filter(
              (s) => s.team === 'enemy' && isActiveCombatant(s),
            );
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
                startDelay: s.order.startDelay ?? 0,
              })),
            );
          }

          // Enter 1.8s slow-motion climax when a winner is decided!
          if (b.winner !== null && !finishedSentRef.current) {
            finishedSentRef.current = true;
            const summary = buildBattleSummary(b);
            tacticalAudio.playOutcome(summary.winner === 'player');
            setLocalSummary(summary);
            setClimaxBanner(summary.winner);
            climaxRef.current = { active: true, remaining: 1.8 };
            onBattleFinished(summary);
          }
        } else {
          // 1.8s dramatic slow-motion victory/defeat linger before opening result modal
          climaxRef.current.remaining -= dtSec;
          if (climaxRef.current.remaining <= 0) {
            climaxRef.current.active = false;
            setPhase('ended');
            setShowResultModal(true);
          }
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

      const slowFactor = climaxRef.current.active ? 0.25 : speedRef.current;
      const visualDt = pausedRef.current && !isPrep ? 0 : dtSec * (isPrep ? 1 : slowFactor);
      syncAndStepSoldiers(soldierMgrRef.current, snapshots, visualDt, isPrep);

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderBattlefield(ctx, {
          phase: phaseRef.current,
          prepPlayerSquads: playerSquadsRef.current,
          prepEnemySquads: initialEnemySquads,
          terrains,
          battleState: battleRef.current,
          selectedSquadIds: selectedIdsRef.current,
          activeDragPath: dragPreviewRef.current.points,
          activeDragSquadId: dragPreviewRef.current.squadId,
          marqueeBox: marqueeRef.current,
          previewSeconds: previewSecondsRef.current,
          camera: cameraRef.current,
          soldierManager: soldierMgrRef.current,
        });
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [initialEnemySquads, terrains, onBattleFinished]);

  const primarySelected =
    playerSquads.find((s) => selectedSquadIds.includes(s.id)) ?? null;
  const selectedCount = selectedSquadIds.length;

  const updateSelectedOrders = (
    patch: Partial<{
      pathMode: PathMode;
      postPathMode: PostPathMode;
      waypoints: Vec2[];
      formationCols: number;
      startDelay: number;
    }>,
  ) => {
    if (!canMutateOrders(phase) || selectedSquadIds.length === 0) return;
    const set = new Set(selectedSquadIds);
    setPlayerSquads((prev) =>
      prev.map((s) => (set.has(s.id) ? { ...s, order: { ...s.order, ...patch } } : s)),
    );
  };

  const rotateSelectedFacing = (deltaDeg: number) => {
    if (!canMutateOrders(phase) || selectedSquadIds.length === 0) return;
    const deltaRad = (deltaDeg * Math.PI) / 180;
    const set = new Set(selectedSquadIds);
    setPlayerSquads((prev) =>
      prev.map((s) => (set.has(s.id) ? { ...s, facing: s.facing + deltaRad } : s)),
    );
  };

  const resetSelectedFacing = () => {
    if (!canMutateOrders(phase) || selectedSquadIds.length === 0) return;
    const set = new Set(selectedSquadIds);
    setPlayerSquads((prev) =>
      prev.map((s) => (set.has(s.id) ? { ...s, facing: -Math.PI / 2 } : s)),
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
      terrains,
    });
    lastEventIdxRef.current = 0;
    finishedSentRef.current = false;
    climaxRef.current = { active: false, remaining: 0 };
    setClimaxBanner(null);
    setShowResultModal(false);
    setPreviewSeconds(0);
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

  const handleCardClick = (id: string, shiftKey: boolean) => {
    if (phase !== 'prep') return;
    if (shiftKey) {
      setSelectedSquadIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      );
    } else {
      setSelectedSquadIds([id]);
    }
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
          startDelay: s.order.startDelay ?? 0,
        }))
      : liveCards;

  // Compute MVP & per-squad breakdown for result modal
  const playerResults = localSummary
    ? localSummary.squadResults
        .filter((r) => r.team === 'player')
        .map((r) => {
          const sq = playerSquads.find((s) => s.id === r.id);
          return { ...r, name: sq?.name ?? r.id };
        })
        .sort((a, b) => b.kills - a.kills)
    : [];
  const mvpId = playerResults[0] && playerResults[0].kills > 0 ? playerResults[0].id : null;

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
          {camera.zoom > 1.02 && (
            <button
              onClick={() => setCamera({ zoom: 1, panX: 0, panY: 0 })}
              style={{ padding: '4px 9px', fontSize: '0.78rem' }}
            >
              줌 {camera.zoom.toFixed(1)}x (초기화)
            </button>
          )}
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
          {phase === 'prep' && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.8rem',
                color: 'var(--gold-bright)',
                background: 'rgba(212, 168, 83, 0.1)',
                border: '1px solid var(--border)',
                padding: '4px 10px',
                borderRadius: 6,
              }}
            >
              <span>작전 미리보기 {previewSeconds}초</span>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={previewSeconds}
                onChange={(e) => setPreviewSeconds(Number(e.target.value))}
                style={{ width: 95, accentColor: '#d4a853' }}
              />
            </label>
          )}
          {phase === 'battle' && !climaxBanner && (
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

        {/* Dramatic Slow-Motion Victory / Defeat Climax Banner */}
        {climaxBanner && !showResultModal && (
          <div className={`climax-banner ${climaxBanner === 'player' ? 'victory' : 'defeat'}`}>
            <div className="serif">
              {climaxBanner === 'player' ? '승 리 !' : '패 배 . . .'}
            </div>
            <span>
              {climaxBanner === 'player'
                ? '적군의 사기가 완전히 붕괴했습니다!'
                : '아군 전선이 무너졌습니다...'}
            </span>
          </div>
        )}
      </div>

      {/* Total War Style Bottom Command & Unit Card Panel */}
      <footer className="tw-bottom-hud">
        <div className="tw-command-panel">
          {phase === 'prep' && primarySelected ? (
            <>
              <div className="tw-cmd-row">
                <span className="tw-cmd-title">
                  {selectedCount > 1 ? `${selectedCount}개 부대 일괄 명령` : primarySelected.name}
                </span>
                <button
                  className={primarySelected.order.pathMode === 'follow_path' ? 'active-tab' : ''}
                  onClick={() => updateSelectedOrders({ pathMode: 'follow_path' })}
                >
                  경로 우선
                </button>
                <button
                  className={
                    primarySelected.order.pathMode === 'engage_on_sight' ? 'active-tab' : ''
                  }
                  onClick={() => updateSelectedOrders({ pathMode: 'engage_on_sight' })}
                >
                  교전 우선
                </button>
                <button
                  className={primarySelected.order.postPathMode === 'hold' ? 'active-tab' : ''}
                  onClick={() => updateSelectedOrders({ postPathMode: 'hold' })}
                >
                  완료후 대기
                </button>
                <button
                  className={
                    primarySelected.order.postPathMode === 'auto_engage' ? 'active-tab' : ''
                  }
                  onClick={() => updateSelectedOrders({ postPathMode: 'auto_engage' })}
                >
                  완료후 교전
                </button>
                <span className="dock-label" style={{ marginLeft: 4 }}>
                  출발지연
                </span>
                {START_DELAYS.map((sec) => (
                  <button
                    key={sec}
                    className={(primarySelected.order.startDelay ?? 0) === sec ? 'active-tab' : ''}
                    onClick={() => updateSelectedOrders({ startDelay: sec })}
                  >
                    {sec}초
                  </button>
                ))}
              </div>
              <div className="tw-cmd-row">
                {(() => {
                  const maxCols = Math.min(24, primarySelected.maxTroops);
                  const defaultCols =
                    primarySelected.type === 'cavalry'
                      ? 0
                      : primarySelected.type === 'heavy_infantry'
                        ? 10
                        : 12;
                  const curCols = primarySelected.order.formationCols ?? defaultCols;
                  const curRows =
                    curCols > 0 ? Math.ceil(primarySelected.maxTroops / curCols) : 0;
                  const wideCols = Math.min(maxCols, 20);
                  const squareCols = Math.round(Math.sqrt(primarySelected.maxTroops));
                  const deepCols = 5;
                  return (
                    <>
                      <span className="dock-label">진형</span>
                      <button
                        onClick={() =>
                          updateSelectedOrders({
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
                          updateSelectedOrders({
                            formationCols: Math.min(maxCols, (curCols || squareCols) + 2),
                          })
                        }
                      >
                        +
                      </button>
                      <button
                        className={curCols === wideCols ? 'active-tab' : ''}
                        onClick={() => updateSelectedOrders({ formationCols: wideCols })}
                        title="화력 +14%, 돌격 저항 -18%"
                      >
                        횡대
                      </button>
                      <button
                        className={curCols === squareCols ? 'active-tab' : ''}
                        onClick={() => updateSelectedOrders({ formationCols: squareCols })}
                      >
                        방진
                      </button>
                      <button
                        className={curCols === deepCols ? 'active-tab' : ''}
                        onClick={() => updateSelectedOrders({ formationCols: deepCols })}
                        title="돌격 저항 +25%, 측면 사기 저항 +20%"
                      >
                        종대
                      </button>
                      {primarySelected.type === 'cavalry' && (
                        <button
                          className={curCols === 0 ? 'active-tab' : ''}
                          onClick={() => updateSelectedOrders({ formationCols: 0 })}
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
                <button onClick={() => updateSelectedOrders({ waypoints: [] })}>선 지우기</button>
                <button onClick={clearAllArrows}>전체 지우기</button>
              </div>
            </>
          ) : (
            <div className="subtext" style={{ padding: '4px 6px', lineHeight: 1.5 }}>
              {phase === 'prep'
                ? '빈 땅을 좌클릭 드래그해 여러 부대를 일괄 선택하거나, 하단 부대 카드를 클릭하세요.'
                : '마우스 휠로 줌인하고 중클릭(또는 Alt+드래그)으로 이동해 난전을 감상하세요.'}
            </div>
          )}
        </div>

        {/* Center: Total War Unit Cards Tray */}
        <div className="tw-unit-cards">
          {displayCards.map((card) => {
            const isSelected = phase === 'prep' && selectedSquadIds.includes(card.id);
            const isRout = card.moraleState === 'routing' || card.moraleState === 'shattered';
            return (
              <div
                key={card.id}
                className={`tw-unit-card ${isSelected ? 'selected' : ''} ${isRout ? 'routing' : ''}`}
                onClick={(e) => handleCardClick(card.id, e.shiftKey)}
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
                {phase === 'prep' && card.hasArrow && (
                  <span className="tw-arrow-dot">
                    {card.startDelay > 0 ? `${card.startDelay}` : '↗'}
                  </span>
                )}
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

      {/* Dramatic Settlement Overlay with Per-Squad MVP Breakdown */}
      {showResultModal && localSummary && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 600 }}>
            <h2
              style={{
                color: localSummary.winner === 'player' ? 'var(--gold-bright)' : '#f87171',
              }}
            >
              {localSummary.winner === 'player' ? '승 리' : '패 배'}
            </h2>
            <div className="subtext" style={{ textAlign: 'center', marginBottom: 16 }}>
              전투 시간 {localSummary.elapsed.toFixed(1)}초 ·{' '}
              {localSummary.timedOut ? '시간 종료 판정' : '적 사기 완전 붕괴'}
            </div>

            {mode === 'campaign' && settlementReport && (
              <div style={{ marginBottom: 16 }}>
                <div className="stat-line">
                  <span>전리품 / 용병 보수</span>
                  <strong style={{ color: 'var(--gold-bright)' }}>
                    +{settlementReport.goldEarned} G
                    {settlementReport.wasReplay ? ' (재의뢰 보상)' : ''}
                  </strong>
                </div>
                <div className="stat-line">
                  <span>아군 총 전사자 / 전멸 부대</span>
                  <span>
                    {settlementReport.totalCasualties}명 /{' '}
                    <span
                      style={{
                        color: settlementReport.destroyedSquadNames.length ? '#f87171' : 'inherit',
                      }}
                    >
                      {settlementReport.destroyedSquadNames.length > 0
                        ? settlementReport.destroyedSquadNames.join(', ')
                        : '없음'}
                    </span>
                  </span>
                </div>
                {settlementReport.leveledUpSquadNames.length > 0 && (
                  <div className="stat-line">
                    <span>승급 및 특성 해금</span>
                    <strong style={{ color: '#86efac' }}>
                      {settlementReport.leveledUpSquadNames.join(', ')}
                    </strong>
                  </div>
                )}
              </div>
            )}

            {/* Per-Squad Kills, Casualties & MVP Report */}
            <div className="mvp-table">
              <div className="mvp-row mvp-header">
                <span>부대</span>
                <span>처치</span>
                <span>전사</span>
                <span>생존</span>
              </div>
              {playerResults.map((r) => (
                <div key={r.id} className={`mvp-row ${r.id === mvpId ? 'is-mvp' : ''}`}>
                  <span>
                    {r.id === mvpId ? '🏆 ' : ''}
                    {r.name}
                  </span>
                  <strong style={{ color: 'var(--gold-bright)' }}>{r.kills}</strong>
                  <span style={{ color: r.casualties > 0 ? '#fca5a5' : 'var(--muted)' }}>
                    -{r.casualties}
                  </span>
                  <span>
                    {r.survivingTroops}/{r.initialTroops}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
              {mode === 'skirmish' && onRematchWithPlan && (
                <button className="primary" onClick={() => onRematchWithPlan(playerSquads)}>
                  같은 작전으로 재도전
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
