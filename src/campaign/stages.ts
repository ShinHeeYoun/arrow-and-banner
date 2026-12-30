import { CampaignStage } from './types';

// Open 6-contract mercenary notice board (1600 x 960 vertical battlefield).
// All contracts are selectable from the start with comparable, distinct tactical challenges!
export const CAMPAIGN_STAGES: CampaignStage[] = [
  {
    id: 'stage-1',
    index: 1,
    title: '검은숲 상단 호위 청부',
    description:
      '상인 조합장 하인리히: 북쪽 숲길에 도적 보병 떼가 진을 쳤다. 교역 마차가 지나갈 수 있게 도적 무리를 쓸어버려 주게.',
    difficulty: '쉬움',
    winGold: 150,
    loseGold: 50,
    terrains: [
      { id: 't1-f1', kind: 'forest', x: 350, y: 470, rx: 165, ry: 110, label: '검은숲' },
      { id: 't1-h1', kind: 'hill', x: 1150, y: 450, rx: 180, ry: 105, label: '동쪽 언덕' },
    ],
    enemies: [
      { id: 's1-e1', name: '검은숲 도적 I', type: 'infantry', position: { x: 640, y: 220 }, level: 1, troops: 100 },
      { id: 's1-e2', name: '검은숲 도적 II', type: 'infantry', position: { x: 960, y: 220 }, level: 1, troops: 100 },
    ],
  },
  {
    id: 'stage-2',
    index: 2,
    title: '밀밭 약탈자 토벌령',
    description:
      '오르덴 남작령 집사: 탈영 중보병과 약탈자들이 수확철 농가를 점거했다. 정면 방패벽을 묶어두고 옆구리를 쳐 쫓아내 주시오.',
    difficulty: '쉬움',
    winGold: 185,
    loseGold: 60,
    terrains: [
      { id: 't2-h1', kind: 'hill', x: 800, y: 440, rx: 210, ry: 105, label: '중앙 구릉' },
      { id: 't2-f1', kind: 'forest', x: 1300, y: 500, rx: 160, ry: 115, label: '과수원 숲' },
    ],
    enemies: [
      { id: 's2-e1', name: '탈영 중보병대', type: 'heavy_infantry', position: { x: 800, y: 240 }, level: 1, troops: 90 },
      { id: 's2-e2', name: '약탈 보병 I', type: 'infantry', position: { x: 540, y: 190 }, level: 1, troops: 100 },
      { id: 's2-e3', name: '약탈 보병 II', type: 'infantry', position: { x: 1060, y: 190 }, level: 1, troops: 100 },
    ],
  },
  {
    id: 'stage-3',
    index: 3,
    title: '국경 초소 기습 저지',
    description:
      '변방 수비대장 발터: 북쪽 초원의 기마 약탈대가 양 날개로 우회해 초소 후방을 노리고 있다. 돌격을 막아낼 용병단을 급히 구함!',
    difficulty: '보통',
    winGold: 220,
    loseGold: 75,
    terrains: [
      { id: 't3-f1', kind: 'forest', x: 300, y: 490, rx: 155, ry: 115, label: '서쪽 숲' },
      { id: 't3-f2', kind: 'forest', x: 1300, y: 490, rx: 155, ry: 115, label: '동쪽 숲' },
    ],
    enemies: [
      { id: 's3-e1', name: '초원 보병 I', type: 'infantry', position: { x: 680, y: 230 }, level: 1, troops: 100 },
      { id: 's3-e2', name: '초원 보병 II', type: 'infantry', position: { x: 920, y: 230 }, level: 1, troops: 100 },
      { id: 's3-e3', name: '기마 약탈대 I', type: 'cavalry', position: { x: 280, y: 170 }, level: 1, troops: 70 },
      { id: 's3-e4', name: '기마 약탈대 II', type: 'cavalry', position: { x: 1320, y: 170 }, level: 1, troops: 70 },
    ],
  },
  {
    id: 'stage-4',
    index: 4,
    title: '회색 성채 앞마당 탈환',
    description:
      '몰락한 영주 루드비히: 반란군 중보병 둘이 내 성채 앞을 틀어막고 있소. 기병과 보병을 동원해 반란군의 사기를 꺾어주면 후히 사례하겠소.',
    difficulty: '보통',
    winGold: 245,
    loseGold: 80,
    terrains: [
      { id: 't4-h1', kind: 'hill', x: 800, y: 370, rx: 230, ry: 110, label: '성채 고지' },
    ],
    enemies: [
      { id: 's4-e1', name: '반란 중보병 I', type: 'heavy_infantry', position: { x: 690, y: 250 }, level: 1, troops: 100 },
      { id: 's4-e2', name: '반란 중보병 II', type: 'heavy_infantry', position: { x: 910, y: 250 }, level: 1, troops: 100 },
      { id: 's4-e3', name: '성채 수비보병', type: 'infantry', position: { x: 460, y: 200 }, level: 1, troops: 110 },
      { id: 's4-e4', name: '반란 기병대', type: 'cavalry', position: { x: 1220, y: 170 }, level: 1, troops: 75 },
    ],
  },
  {
    id: 'stage-5',
    index: 5,
    title: '왕실 세금 마차 호송전',
    description:
      '왕실 재무관 그레고르: 협곡 너머에 적 용병 중보병과 추격 기병이 매복해 있다. 세금 마차가 무사히 통과하도록 적 진형을 와해시켜라.',
    difficulty: '보통',
    winGold: 275,
    loseGold: 90,
    terrains: [
      { id: 't5-f1', kind: 'forest', x: 420, y: 460, rx: 165, ry: 115, label: '매복림' },
      { id: 't5-h1', kind: 'hill', x: 1180, y: 470, rx: 185, ry: 110, label: '협곡 고지' },
    ],
    enemies: [
      { id: 's5-e1', name: '용병 중보병 I', type: 'heavy_infantry', position: { x: 640, y: 240 }, level: 2, troops: 95 },
      { id: 's5-e2', name: '용병 중보병 II', type: 'heavy_infantry', position: { x: 960, y: 240 }, level: 2, troops: 95 },
      { id: 's5-e3', name: '매복 보병', type: 'infantry', position: { x: 800, y: 180 }, level: 1, troops: 110 },
      { id: 's5-e4', name: '추격 기병 I', type: 'cavalry', position: { x: 260, y: 150 }, level: 2, troops: 75 },
      { id: 's5-e5', name: '추격 기병 II', type: 'cavalry', position: { x: 1340, y: 150 }, level: 2, troops: 75 },
    ],
  },
  {
    id: 'stage-6',
    index: 6,
    title: '붉은 계곡 영주군 결전',
    description:
      '대공의 칙령: 반역자 붉은 백작의 주력 군단이 계곡에 포진했다. 정예 중보병과 양익 기병을 꺾는 용병단에게는 막대한 포상을 내리겠다.',
    difficulty: '어려움',
    winGold: 360,
    loseGold: 110,
    terrains: [
      { id: 't6-h1', kind: 'hill', x: 800, y: 460, rx: 220, ry: 110, label: '붉은 능선' },
      { id: 't6-f1', kind: 'forest', x: 260, y: 500, rx: 150, ry: 115, label: '계곡 숲' },
      { id: 't6-f2', kind: 'forest', x: 1340, y: 500, rx: 150, ry: 115, label: '계곡 숲' },
    ],
    enemies: [
      { id: 's6-e1', name: '백작 근위중보병 I', type: 'heavy_infantry', position: { x: 600, y: 250 }, level: 2, troops: 100 },
      { id: 's6-e2', name: '백작 근위중보병 II', type: 'heavy_infantry', position: { x: 800, y: 250 }, level: 2, troops: 100 },
      { id: 's6-e3', name: '백작 근위중보병 III', type: 'heavy_infantry', position: { x: 1000, y: 250 }, level: 2, troops: 100 },
      { id: 's6-e4', name: '정예 보병 I', type: 'infantry', position: { x: 400, y: 190 }, level: 2, troops: 120 },
      { id: 's6-e5', name: '정예 보병 II', type: 'infantry', position: { x: 1200, y: 190 }, level: 2, troops: 120 },
      { id: 's6-e6', name: '근위 기병 I', type: 'cavalry', position: { x: 200, y: 140 }, level: 2, troops: 80 },
      { id: 's6-e7', name: '근위 기병 II', type: 'cavalry', position: { x: 1400, y: 140 }, level: 2, troops: 80 },
    ],
  },
];

export const SKIRMISH_PRESETS = [
  {
    id: 'preset-balanced',
    label: '균형 편제 (중보병1 + 보병2 + 기병1)',
    units: ['heavy_infantry', 'infantry', 'infantry', 'cavalry'] as const,
  },
  {
    id: 'preset-shieldwall',
    label: '철벽 방진 (중보병3 + 보병1)',
    units: ['heavy_infantry', 'heavy_infantry', 'heavy_infantry', 'infantry'] as const,
  },
  {
    id: 'preset-cavalry',
    label: '기병 돌격대 (기병3 + 보병1)',
    units: ['cavalry', 'cavalry', 'cavalry', 'infantry'] as const,
  },
];
