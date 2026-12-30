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

interface CampaignHubProps {
  campaign: CampaignState;
  onRecruit: (type: UnitType) => void;
  onReplenish: (squadId: string) => void;
  onSelectStage: (stage: CampaignStage) => void;
  onResetCampaign: () => void;
}

const SHAPE_ICON: Record<UnitType, string> = {
  heavy_infantry: '■',
  infantry: '●',
  cavalry: '▲',
};

const UNIT_TYPES: UnitType[] = ['heavy_infantry', 'infantry', 'cavalry'];

export function CampaignHub({
  campaign,
  onRecruit,
  onReplenish,
  onSelectStage,
  onResetCampaign,
}: CampaignHubProps) {
  const bankrupt = isCampaignBankrupt(campaign);

  return (
    <div>
      {bankrupt && (
        <div className="bankrupt-banner">
          <div>
            <strong>용병단 파산!</strong>
            <div className="subtext">모든 병력이 전멸했고 신규 부대를 고용할 골드가 부족합니다.</div>
          </div>
          <button className="danger" onClick={onResetCampaign}>
            새 용병단 창설
          </button>
        </div>
      )}

      <div className="grid-2">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="card">
            <h2>
              <span>
                보유 용병단 ({campaign.roster.length}/{MAX_ROSTER_SIZE})
              </span>
              <span className="gold-pill">{campaign.gold} G</span>
            </h2>

            {campaign.roster.length === 0 ? (
              <p className="subtext">보유한 부대가 없습니다. 아래에서 새 병력을 고용하세요.</p>
            ) : (
              <div className="roster-list">
                {campaign.roster.map((sq) => {
                  const replenishCost = getReplenishCost(sq);
                  const isDamaged = sq.troops < sq.maxTroops;
                  return (
                    <div key={sq.id} className="roster-item">
                      <div className="squad-meta">
                        <div className="squad-title">
                          <span>{SHAPE_ICON[sq.type]}</span>
                          <span>{sq.name}</span>
                          <span className="badge level">Lv.{sq.level}</span>
                        </div>
                        <div className="subtext">
                          병력 {sq.troops}/{sq.maxTroops}명 · 누적 처치 {sq.totalKills} ·{' '}
                          {sq.level >= MAX_SQUAD_LEVEL
                            ? '최고 레벨'
                            : `경험치 ${sq.xp}/${XP_PER_LEVEL}`}
                        </div>
                      </div>
                      {isDamaged ? (
                        <button
                          onClick={() => onReplenish(sq.id)}
                          disabled={campaign.gold < replenishCost}
                        >
                          충원 ({replenishCost}G)
                        </button>
                      ) : (
                        <span className="badge cleared">만편제</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card">
            <h2>
              <span>용병 고용 (죽은 병력은 부활하지 않습니다)</span>
            </h2>
            <div className="shop-grid">
              {UNIT_TYPES.map((type) => {
                const stats = UNIT_STATS[type];
                const canAfford =
                  campaign.gold >= stats.cost && campaign.roster.length < MAX_ROSTER_SIZE;
                return (
                  <div key={type} className="shop-item">
                    <div className="squad-title" style={{ marginBottom: 6 }}>
                      <span>{SHAPE_ICON[type]}</span>
                      <span>{stats.label}</span>
                    </div>
                    <div className="subtext" style={{ minHeight: 54, marginBottom: 10 }}>
                      {stats.description}
                    </div>
                    <div className="subtext" style={{ marginBottom: 10 }}>
                      {stats.maxTroops}명 · 사기 {stats.baseMorale} · 속도 {stats.speed}
                    </div>
                    <button
                      className="primary"
                      style={{ width: '100%' }}
                      disabled={!canAfford}
                      onClick={() => onRecruit(type)}
                    >
                      고용 ({stats.cost}G)
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <section className="card">
          <h2>
            <span>출전 스테이지</span>
            <span className="subtext">
              전적 {campaign.victories}승 {campaign.battlesFought - campaign.victories}패
            </span>
          </h2>
          <div className="stage-list">
            {CAMPAIGN_STAGES.map((stage, idx) => {
              const cleared = campaign.clearedStageIds.includes(stage.id);
              const unlocked =
                idx === 0 || campaign.clearedStageIds.includes(CAMPAIGN_STAGES[idx - 1].id);
              const replayGold = Math.round(stage.winGold * 0.6);

              return (
                <div key={stage.id} className={`stage-item ${unlocked ? '' : 'locked'}`}>
                  <div className="squad-meta">
                    <div className="squad-title">
                      <span>{stage.title}</span>
                      <span className="badge">{stage.difficulty}</span>
                      {cleared && <span className="badge cleared">클리어</span>}
                    </div>
                    <div className="subtext">{stage.description}</div>
                    <div className="subtext">
                      적 {stage.enemies.length}부대 · 승리{' '}
                      <strong style={{ color: 'var(--gold)' }}>
                        {cleared ? `${replayGold}G (재도전)` : `${stage.winGold}G`}
                      </strong>{' '}
                      / 패배 {stage.loseGold}G
                    </div>
                  </div>
                  <button
                    className="success"
                    disabled={!unlocked || campaign.roster.length === 0}
                    onClick={() => onSelectStage(stage)}
                  >
                    출전
                  </button>
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: 18, textAlign: 'right' }}>
            <button onClick={onResetCampaign}>캠페인 초기화</button>
          </div>
        </section>
      </div>
    </div>
  );
}
