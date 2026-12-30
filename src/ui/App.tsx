import { useCallback, useEffect, useState } from 'react';
import { ARENA_HEIGHT, UNIT_STATS } from '../engine/constants';
import { BattleSummary, SquadSetup, UnitType } from '../engine/types';
import {
  applyBattleSettlement,
  recruitSquad,
  replenishSquad,
} from '../campaign/roster';
import { loadCampaign, resetCampaign, saveCampaign } from '../campaign/storage';
import { CampaignStage, CampaignState, SettlementReport } from '../campaign/types';
import { BattleView } from './BattleView';
import { CampaignHub } from './CampaignHub';
import { SkirmishSetup } from './SkirmishSetup';
import './styles.css';

type ScreenMode =
  | { kind: 'campaign_hub' }
  | {
      kind: 'campaign_battle';
      stage: CampaignStage;
      playerSquads: SquadSetup[];
      enemySquads: SquadSetup[];
    }
  | { kind: 'skirmish_setup' }
  | {
      kind: 'skirmish_battle';
      battleKey: number;
      playerSquads: SquadSetup[];
      enemySquads: SquadSetup[];
    };

function buildCampaignDeploy(campaign: CampaignState, stage: CampaignStage) {
  const count = campaign.roster.length;
  const spacing = Math.min(82, (ARENA_HEIGHT - 120) / Math.max(1, count));
  const startY = ARENA_HEIGHT / 2 - ((count - 1) * spacing) / 2;

  const playerSquads: SquadSetup[] = campaign.roster.map((sq, idx) => ({
    id: sq.id,
    name: sq.name,
    team: 'player',
    type: sq.type,
    position: { x: 200, y: Math.round(startY + idx * spacing) },
    facing: 0,
    troops: sq.troops,
    maxTroops: sq.maxTroops,
    level: sq.level,
    order: {
      waypoints: [],
      pathMode: sq.type === 'cavalry' ? 'follow_path' : 'engage_on_sight',
      postPathMode: sq.type === 'heavy_infantry' ? 'hold' : 'auto_engage',
    },
  }));

  const enemySquads: SquadSetup[] = stage.enemies.map((e) => {
    const stats = UNIT_STATS[e.type];
    return {
      id: e.id,
      name: e.name,
      team: 'enemy',
      type: e.type,
      position: { ...e.position },
      facing: Math.PI,
      troops: e.troops ?? stats.maxTroops,
      maxTroops: stats.maxTroops,
      level: e.level,
      order: {
        waypoints: [],
        pathMode: 'engage_on_sight',
        postPathMode: 'auto_engage',
      },
    };
  });

  return { playerSquads, enemySquads };
}

export function App() {
  const [campaign, setCampaign] = useState<CampaignState>(() => loadCampaign());
  const [screen, setScreen] = useState<ScreenMode>({ kind: 'campaign_hub' });
  const [settlementReport, setSettlementReport] = useState<SettlementReport | null>(null);

  useEffect(() => {
    saveCampaign(campaign);
  }, [campaign]);

  const handleRecruit = (type: UnitType) => {
    setCampaign((prev) => recruitSquad(prev, type));
  };

  const handleReplenish = (squadId: string) => {
    setCampaign((prev) => replenishSquad(prev, squadId));
  };

  const handleReset = () => {
    const fresh = resetCampaign();
    setCampaign(fresh);
  };

  const handleSelectStage = (stage: CampaignStage) => {
    const { playerSquads, enemySquads } = buildCampaignDeploy(campaign, stage);
    setSettlementReport(null);
    setScreen({ kind: 'campaign_battle', stage, playerSquads, enemySquads });
  };

  const handleCampaignBattleFinished = useCallback(
    (summary: BattleSummary) => {
      if (screen.kind !== 'campaign_battle') return;
      const { nextState, report } = applyBattleSettlement(campaign, screen.stage.id, summary);
      setCampaign(nextState);
      setSettlementReport(report);
    },
    [campaign, screen],
  );

  const navigateTab = (target: 'campaign_hub' | 'skirmish_setup') => {
    const inBattle = screen.kind === 'campaign_battle' || screen.kind === 'skirmish_battle';
    if (inBattle && !settlementReport) {
      const ok = window.confirm('진행 중인 전장을 나가시겠습니까? 현재 배치와 전투가 종료됩니다.');
      if (!ok) return;
    }
    setSettlementReport(null);
    setScreen({ kind: target });
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <h1>Arrow &amp; Banner</h1>
          <span>전투 전 화살표 명령 · 토탈워식 사기 전술 시뮬레이션</span>
        </div>
        <nav className="nav-tabs">
          <button
            className={
              screen.kind === 'campaign_hub' || screen.kind === 'campaign_battle' ? 'active-tab' : ''
            }
            onClick={() => navigateTab('campaign_hub')}
          >
            용병단 캠페인
          </button>
          <button
            className={
              screen.kind === 'skirmish_setup' || screen.kind === 'skirmish_battle'
                ? 'active-tab'
                : ''
            }
            onClick={() => navigateTab('skirmish_setup')}
          >
            자유 전투 (스커미시)
          </button>
        </nav>
      </header>

      {screen.kind === 'campaign_hub' && (
        <CampaignHub
          campaign={campaign}
          onRecruit={handleRecruit}
          onReplenish={handleReplenish}
          onSelectStage={handleSelectStage}
          onResetCampaign={handleReset}
        />
      )}

      {screen.kind === 'campaign_battle' && (
        <BattleView
          key={screen.stage.id}
          title={screen.stage.title}
          initialPlayerSquads={screen.playerSquads}
          initialEnemySquads={screen.enemySquads}
          mode="campaign"
          settlementReport={settlementReport}
          onBattleFinished={handleCampaignBattleFinished}
          onExit={() => {
            setSettlementReport(null);
            setScreen({ kind: 'campaign_hub' });
          }}
        />
      )}

      {screen.kind === 'skirmish_setup' && (
        <SkirmishSetup
          onLaunch={(playerSquads, enemySquads) =>
            setScreen({
              kind: 'skirmish_battle',
              battleKey: Date.now(),
              playerSquads,
              enemySquads,
            })
          }
        />
      )}

      {screen.kind === 'skirmish_battle' && (
        <BattleView
          key={screen.battleKey}
          title="자유 전투 (스커미시)"
          initialPlayerSquads={screen.playerSquads}
          initialEnemySquads={screen.enemySquads}
          mode="skirmish"
          settlementReport={null}
          onBattleFinished={() => {}}
          onRematch={() =>
            setScreen((prev) =>
              prev.kind === 'skirmish_battle'
                ? { ...prev, battleKey: Date.now() }
                : prev,
            )
          }
          onExit={() => setScreen({ kind: 'skirmish_setup' })}
        />
      )}
    </div>
  );
}
