import { useCallback, useEffect, useState } from 'react';
import { ARENA_WIDTH, UNIT_STATS } from '../engine/constants';
import { BattleSummary, SquadSetup, TerrainZone, UnitType } from '../engine/types';
import {
  applyBattleSettlement,
  recruitSquad,
  replenishSquad,
} from '../campaign/roster';
import { CAMPAIGN_STAGES } from '../campaign/stages';
import { loadCampaign, resetCampaign, saveCampaign } from '../campaign/storage';
import { CampaignStage, CampaignState, SettlementReport } from '../campaign/types';
import { BattleView } from './BattleView';
import {
  RosterStep,
  ShopStep,
  StageSelectStep,
  TitleScreen,
} from './CampaignSteps';
import { SkirmishSetup } from './SkirmishSetup';
import './styles.css';

type AppScreen =
  | { kind: 'title' }
  | { kind: 'campaign_roster' }
  | { kind: 'campaign_stage_select' }
  | { kind: 'campaign_shop'; stage: CampaignStage }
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

const SKIRMISH_TERRAINS: TerrainZone[] = [
  { id: 'sk-h1', kind: 'hill', x: 800, y: 460, rx: 200, ry: 105, label: '중앙 고지' },
  { id: 'sk-f1', kind: 'forest', x: 300, y: 490, rx: 155, ry: 110, label: '서쪽 숲' },
  { id: 'sk-f2', kind: 'forest', x: 1300, y: 490, rx: 155, ry: 110, label: '동쪽 숲' },
];

// Vertical 1600x960 battlefield: Player Bottom (y=790, facing North -PI/2), Enemy Top (facing South +PI/2)
function buildCampaignDeploy(campaign: CampaignState, stage: CampaignStage) {
  const count = campaign.roster.length;
  const spacing = Math.min(180, (ARENA_WIDTH - 320) / Math.max(1, count));
  const startX = ARENA_WIDTH / 2 - ((count - 1) * spacing) / 2;

  const playerSquads: SquadSetup[] = campaign.roster.map((sq, idx) => ({
    id: sq.id,
    name: sq.name,
    team: 'player',
    type: sq.type,
    position: { x: Math.round(startX + idx * spacing), y: 790 },
    facing: -Math.PI / 2,
    troops: sq.troops,
    maxTroops: sq.maxTroops,
    level: sq.level,
    traits: sq.traits ?? [],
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
      facing: Math.PI / 2,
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

function getDefaultUnlockedStage(campaign: CampaignState): CampaignStage {
  for (let i = 0; i < CAMPAIGN_STAGES.length; i++) {
    if (!campaign.clearedStageIds.includes(CAMPAIGN_STAGES[i].id)) {
      return CAMPAIGN_STAGES[i];
    }
  }
  return CAMPAIGN_STAGES[CAMPAIGN_STAGES.length - 1];
}

export function App() {
  const [campaign, setCampaign] = useState<CampaignState>(() => loadCampaign());
  const [selectedStage, setSelectedStage] = useState<CampaignStage>(() =>
    getDefaultUnlockedStage(loadCampaign()),
  );
  const [screen, setScreen] = useState<AppScreen>({ kind: 'title' });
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
    setSelectedStage(CAMPAIGN_STAGES[0]);
  };

  const handleDeployStage = (stage: CampaignStage) => {
    const { playerSquads, enemySquads } = buildCampaignDeploy(campaign, stage);
    setSettlementReport(null);
    setScreen({ kind: 'campaign_battle', stage, playerSquads, enemySquads });
  };

  const handleCampaignBattleFinished = useCallback(
    (summary: BattleSummary) => {
      if (screen.kind !== 'campaign_battle') return;
      const { nextState, report } = applyBattleSettlement(campaign, screen.stage.id, summary);
      setCampaign(nextState);
      setSelectedStage(getDefaultUnlockedStage(nextState));
      setSettlementReport(report);
    },
    [campaign, screen],
  );

  if (screen.kind === 'title') {
    return (
      <TitleScreen
        hasProgress={campaign.battlesFought > 0}
        onStartCampaign={() => setScreen({ kind: 'campaign_roster' })}
        onStartSkirmish={() => setScreen({ kind: 'skirmish_setup' })}
      />
    );
  }

  if (screen.kind === 'campaign_roster') {
    return (
      <RosterStep
        campaign={campaign}
        onReplenish={handleReplenish}
        onResetCampaign={handleReset}
        onNextStageSelect={() => setScreen({ kind: 'campaign_stage_select' })}
        onReturnTitle={() => setScreen({ kind: 'title' })}
      />
    );
  }

  if (screen.kind === 'campaign_stage_select') {
    return (
      <StageSelectStep
        campaign={campaign}
        selectedStageId={selectedStage.id}
        onPickStage={setSelectedStage}
        onBack={() => setScreen({ kind: 'campaign_roster' })}
        onNextShop={() => setScreen({ kind: 'campaign_shop', stage: selectedStage })}
        onReturnTitle={() => setScreen({ kind: 'title' })}
      />
    );
  }

  if (screen.kind === 'campaign_shop') {
    return (
      <ShopStep
        campaign={campaign}
        stage={screen.stage}
        onRecruit={handleRecruit}
        onReplenish={handleReplenish}
        onBack={() => setScreen({ kind: 'campaign_stage_select' })}
        onDeploy={() => handleDeployStage(screen.stage)}
        onReturnTitle={() => setScreen({ kind: 'title' })}
      />
    );
  }

  if (screen.kind === 'campaign_battle') {
    return (
      <BattleView
        key={screen.stage.id}
        title={screen.stage.title}
        initialPlayerSquads={screen.playerSquads}
        initialEnemySquads={screen.enemySquads}
        terrains={screen.stage.terrains}
        mode="campaign"
        settlementReport={settlementReport}
        onBattleFinished={handleCampaignBattleFinished}
        onExit={() => {
          setSettlementReport(null);
          setScreen({ kind: 'campaign_roster' });
        }}
      />
    );
  }

  if (screen.kind === 'skirmish_setup') {
    return (
      <SkirmishSetup
        onBackTitle={() => setScreen({ kind: 'title' })}
        onLaunch={(playerSquads, enemySquads) =>
          setScreen({
            kind: 'skirmish_battle',
            battleKey: Date.now(),
            playerSquads,
            enemySquads,
          })
        }
      />
    );
  }

  return (
    <BattleView
      key={screen.battleKey}
      title="자유 전투 (스커미시)"
      initialPlayerSquads={screen.playerSquads}
      initialEnemySquads={screen.enemySquads}
      terrains={SKIRMISH_TERRAINS}
      mode="skirmish"
      settlementReport={null}
      onBattleFinished={() => {}}
      onRematchWithPlan={(savedPlayerSquads) =>
        setScreen((prev) =>
          prev.kind === 'skirmish_battle'
            ? { ...prev, battleKey: Date.now(), playerSquads: savedPlayerSquads }
            : prev,
        )
      }
      onExit={() => setScreen({ kind: 'skirmish_setup' })}
    />
  );
}
