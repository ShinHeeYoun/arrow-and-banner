import type { CSSProperties } from 'react';
import { UNIT_STATS } from '../engine/constants';
import { UnitType } from '../engine/types';
import {
  MAX_ROSTER_SIZE,
  MAX_SQUAD_LEVEL,
  XP_PER_LEVEL,
  getReplenishCost,
  isCampaignBankrupt,
} from '../campaign/roster';
import { CAMPAIGN_STAGES } from '../campaign/stages';
import { CampaignStage, CampaignState } from '../campaign/types';

const SHAPE_ICON: Record<UnitType, string> = {
  heavy_infantry: '■',
  infantry: '●',
  cavalry: '▲',
};

const UNIT_TYPES: UnitType[] = ['heavy_infantry', 'infantry', 'cavalry'];

export type CampaignStepId = 'roster' | 'stage_select' | 'shop' | 'battle';

const STEPS: Array<{ id: CampaignStepId; label: string }> = [
  { id: 'roster', label: '1. 병력' },
  { id: 'stage_select', label: '2. 전투 선택' },
  { id: 'shop', label: '3. 구매 · 보급' },
  { id: 'battle', label: '4. 배치 · 전투' },
];

export function CampaignHeader({
  currentStep,
  gold,
  onReturnTitle,
}: {
  currentStep: CampaignStepId;
  gold: number;
  onReturnTitle: () => void;
}) {
  const curIdx = STEPS.findIndex((s) => s.id === currentStep);
  return (
    <header className="step-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={onReturnTitle} style={{ padding: '6px 10px' }}>
          ← 타이틀
        </button>
        <div className="stepper">
          {STEPS.map((st, idx) => (
            <div key={st.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className={`step-node ${idx === curIdx ? 'active' : idx < curIdx ? 'done' : ''}`}
              >
                {st.label}
              </span>
              {idx < STEPS.length - 1 && <span className="step-arrow">▸</span>}
            </div>
          ))}
        </div>
      </div>
      <span className="gold-pill">{gold} G</span>
    </header>
  );
}

export function TitleScreen({
  hasProgress,
  onStartCampaign,
  onStartSkirmish,
}: {
  hasProgress: boolean;
  onStartCampaign: () => void;
  onStartSkirmish: () => void;
}) {
  return (
    <main className="title-screen">
      <div className="title-emblem">■  ●  ▲</div>
      <h1>ARROW &amp; BANNER</h1>
      <p className="title-subtitle">
        전투가 시작되면 사령관의 명령은 전장에 닿지 않습니다.
        <br />
        사전에 그린 화살표 작전과 측후면 포위로 적의 사기를 붕괴시키십시오.
      </p>
      <div className="title-actions">
        <button className="war-cta" onClick={onStartCampaign}>
          {hasProgress ? '용병단 캠페인 이어하기 ⚔' : '용병단 캠페인 시작 ⚔'}
        </button>
        <button className="primary" onClick={onStartSkirmish}>
          자유 전투 (스커미시)
        </button>
      </div>
    </main>
  );
}

export function RosterStep({
  campaign,
  onReplenish,
  onResetCampaign,
  onNextStageSelect,
  onReturnTitle,
}: {
  campaign: CampaignState;
  onReplenish: (squadId: string) => void;
  onResetCampaign: () => void;
  onNextStageSelect: () => void;
  onReturnTitle: () => void;
}) {
  const bankrupt = isCampaignBankrupt(campaign);

  return (
    <div className="step-shell">
      <CampaignHeader currentStep="roster" gold={campaign.gold} onReturnTitle={onReturnTitle} />

      {bankrupt && (
        <div className="bankrupt-banner">
          <div>
            <strong>용병단 파산</strong>
            <div className="subtext">모든 부대가 전멸했고 새 병력을 고용할 골드가 부족합니다.</div>
          </div>
          <button className="war-cta" onClick={onResetCampaign}>
            새 용병단 창설
          </button>
        </div>
      )}

      <section className="war-card">
        <div className="step-title-row">
          <div>
            <h2>용병단 병력 현황</h2>
            <div className="subtext">
              보유 부대 {campaign.roster.length} / {MAX_ROSTER_SIZE} · 전적 {campaign.victories}승{' '}
              {campaign.battlesFought - campaign.victories}패 · 전사한 병력은 자동 부활하지 않습니다.
            </div>
          </div>
          <button onClick={onResetCampaign}>캠페인 초기화</button>
        </div>

        {campaign.roster.length === 0 ? (
          <p className="subtext">보유 부대가 없습니다. 전투 선택 후 구매 단계에서 새 부대를 고용하세요.</p>
        ) : (
          <div className="list-stack">
            {campaign.roster.map((sq) => {
              const cost = getReplenishCost(sq);
              const damaged = sq.troops < sq.maxTroops;
              return (
                <div key={sq.id} className="item-row">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                      <span style={{ color: 'var(--gold-bright)', fontSize: '1.1rem' }}>
                        {SHAPE_ICON[sq.type]}
                      </span>
                      <span>{sq.name}</span>
                      <span className="badge">Lv.{sq.level}</span>
                    </div>
                    <div className="subtext" style={{ marginTop: 4 }}>
                      병력 {sq.troops}/{sq.maxTroops}명 · 누적 처치 {sq.totalKills} ·{' '}
                      {sq.level >= MAX_SQUAD_LEVEL
                        ? '최고 숙련도'
                        : `경험치 ${sq.xp}/${XP_PER_LEVEL}`}
                    </div>
                  </div>
                  {damaged ? (
                    <button
                      className="primary"
                      disabled={campaign.gold < cost}
                      onClick={() => onReplenish(sq.id)}
                    >
                      손실 충원 ({cost} G)
                    </button>
                  ) : (
                    <span className="badge cleared">만편제</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="step-footer">
          <span className="subtext">다음 단계에서 출전할 전장을 선택합니다.</span>
          <button className="gold-cta" disabled={bankrupt} onClick={onNextStageSelect}>
            전투 선택으로 →
          </button>
        </div>
      </section>
    </div>
  );
}

const PAPER_LAYOUT = [
  { tilt: '-3.2deg', tx: '4px', ty: '6px', z: 2 },
  { tilt: '2.1deg', tx: '-6px', ty: '-4px', z: 3 },
  { tilt: '-1.8deg', tx: '-4px', ty: '10px', z: 2 },
  { tilt: '2.8deg', tx: '6px', ty: '-8px', z: 4 },
  { tilt: '-2.5deg', tx: '-2px', ty: '4px', z: 3 },
  { tilt: '1.6deg', tx: '-8px', ty: '-6px', z: 5 },
];

export function StageSelectStep({
  campaign,
  selectedStageId,
  onPickStage,
  onBack,
  onNextShop,
  onReturnTitle,
}: {
  campaign: CampaignState;
  selectedStageId: string;
  onPickStage: (stage: CampaignStage) => void;
  onBack: () => void;
  onNextShop: () => void;
  onReturnTitle: () => void;
}) {
  return (
    <div className="step-shell">
      <CampaignHeader
        currentStep="stage_select"
        gold={campaign.gold}
        onReturnTitle={onReturnTitle}
      />

      <section className="notice-board">
        <div className="notice-board-plaque">
          <h2>용 병 의 뢰 게 시 판</h2>
        </div>

        <div className="notice-board-grid">
          {CAMPAIGN_STAGES.map((stage, idx) => {
            const cleared = campaign.clearedStageIds.includes(stage.id);
            const unlocked =
              idx === 0 || campaign.clearedStageIds.includes(CAMPAIGN_STAGES[idx - 1].id);
            const selected = stage.id === selectedStageId;
            const replayGold = Math.round(stage.winGold * 0.6);
            const layout = PAPER_LAYOUT[idx % PAPER_LAYOUT.length];

            const enemySummary = stage.enemies
              .map((e) => `${SHAPE_ICON[e.type]}${UNIT_STATS[e.type].label}`)
              .join(' · ');

            return (
              <article
                key={stage.id}
                className={`contract-paper ${unlocked ? '' : 'locked'} ${selected ? 'selected' : ''}`}
                style={
                  {
                    '--tilt': layout.tilt,
                    '--tx': layout.tx,
                    '--ty': layout.ty,
                    '--base-z': layout.z,
                  } as CSSProperties
                }
                onClick={() => unlocked && onPickStage(stage)}
              >
                <div className="paper-pin" />
                <div>
                  <div className="contract-title">
                    {stage.title}
                    <span
                      style={{
                        float: 'right',
                        fontSize: '0.72rem',
                        color: '#7c2d12',
                        fontWeight: 700,
                      }}
                    >
                      [{stage.difficulty}]
                    </span>
                  </div>
                  <div className="contract-body">
                    {unlocked ? stage.description : '이전 의뢰를 완수해야 봉인이 해제됩니다.'}
                  </div>
                  {unlocked && (
                    <div className="contract-enemies">
                      적군 {stage.enemies.length}부대: {enemySummary}
                    </div>
                  )}
                </div>

                <div className="contract-reward">
                  보수: +{cleared ? `${replayGold}G (재의뢰)` : `${stage.winGold}G`}
                  <div style={{ fontSize: '0.74rem', fontWeight: 400, color: '#5c4028' }}>
                    패전 회수금 +{stage.loseGold}G
                  </div>
                </div>

                {selected && <div className="wax-seal">수락</div>}
                {!selected && cleared && (
                  <div
                    className="wax-seal"
                    style={{
                      background: 'radial-gradient(circle at 35% 30%, #2f6f3e 0%, #1d4a28 100%)',
                      borderColor: '#14331b',
                    }}
                  >
                    완수
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <div
          className="step-footer"
          style={{ borderTopColor: 'rgba(212, 168, 83, 0.25)', marginTop: 18 }}
        >
          <button onClick={onBack}>← 병력 화면</button>
          <button className="gold-cta" onClick={onNextShop}>
            선택한 의뢰 수락 · 보급으로 →
          </button>
        </div>
      </section>
    </div>
  );
}

export function ShopStep({
  campaign,
  stage,
  onRecruit,
  onReplenish,
  onBack,
  onDeploy,
  onReturnTitle,
}: {
  campaign: CampaignState;
  stage: CampaignStage;
  onRecruit: (type: UnitType) => void;
  onReplenish: (squadId: string) => void;
  onBack: () => void;
  onDeploy: () => void;
  onReturnTitle: () => void;
}) {
  const damagedSquads = campaign.roster.filter((s) => s.troops < s.maxTroops);

  return (
    <div className="step-shell">
      <CampaignHeader currentStep="shop" gold={campaign.gold} onReturnTitle={onReturnTitle} />

      <section className="war-card">
        <div className="step-title-row">
          <div>
            <h2>출전 전 구매 · 보급</h2>
            <div className="subtext">
              선택한 전장: <strong style={{ color: 'var(--gold-bright)' }}>{stage.title}</strong> ·
              현재 부대 {campaign.roster.length}/{MAX_ROSTER_SIZE}
            </div>
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 18 }}>
          {UNIT_TYPES.map((type) => {
            const stats = UNIT_STATS[type];
            const canBuy =
              campaign.gold >= stats.cost && campaign.roster.length < MAX_ROSTER_SIZE;
            return (
              <div key={type} className="unit-card">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="unit-shape-big">{SHAPE_ICON[type]}</span>
                    <span className="badge">{stats.maxTroops}명 편제</span>
                  </div>
                  <h3 style={{ margin: '8px 0 6px', color: 'var(--gold-bright)' }}>{stats.label}</h3>
                  <div className="subtext" style={{ lineHeight: 1.5, minHeight: 62 }}>
                    {stats.description}
                  </div>
                  <div className="subtext" style={{ marginTop: 8 }}>
                    공격 {stats.attack} · 방어 {stats.defense} · 사기 {stats.baseMorale} · 속도{' '}
                    {stats.speed}
                  </div>
                </div>
                <button
                  className="primary"
                  disabled={!canBuy}
                  onClick={() => onRecruit(type)}
                  style={{ width: '100%' }}
                >
                  신규 고용 ({stats.cost} G)
                </button>
              </div>
            );
          })}
        </div>

        {damagedSquads.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="subtext" style={{ marginBottom: 8 }}>
              손실 부대 긴급 충원
            </div>
            <div className="list-stack">
              {damagedSquads.map((sq) => {
                const cost = getReplenishCost(sq);
                return (
                  <div key={sq.id} className="item-row">
                    <span>
                      {SHAPE_ICON[sq.type]} {sq.name} (Lv.{sq.level}) — {sq.troops}/{sq.maxTroops}명
                    </span>
                    <button
                      disabled={campaign.gold < cost}
                      onClick={() => onReplenish(sq.id)}
                    >
                      충원 ({cost} G)
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="step-footer">
          <button onClick={onBack}>← 전투 선택</button>
          <button
            className="war-cta"
            disabled={campaign.roster.length === 0}
            onClick={onDeploy}
            style={{ padding: '11px 24px' }}
          >
            전장 배치로 출진 ⚔
          </button>
        </div>
      </section>
    </div>
  );
}
