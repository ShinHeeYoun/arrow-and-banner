import { CampaignStage } from './types';

// Vertical battlefield (1200 x 800): Enemies deploy along the North (top, y: 110..250)
export const CAMPAIGN_STAGES: CampaignStage[] = [
  {
    id: 'stage-1',
    index: 1,
    title: '1. 산적 척후대',
    description: '북쪽 능선에서 산적 보병 둘이 내려옵니다. 기본 화살표 진격과 측면 우회를 익히세요.',
    difficulty: '쉬움',
    winGold: 130,
    loseGold: 45,
    enemies: [
      { id: 's1-e1', name: '산적 보병 I', type: 'infantry', position: { x: 480, y: 190 }, level: 1, troops: 20 },
      { id: 's1-e2', name: '산적 보병 II', type: 'infantry', position: { x: 720, y: 190 }, level: 1, troops: 20 },
    ],
  },
  {
    id: 'stage-2',
    index: 2,
    title: '2. 방패벽 돌파',
    description: '적 중보병이 중앙을 틀어막고 보병이 양옆을 호위합니다. 정면은 버티고 옆구리를 노리세요.',
    difficulty: '쉬움',
    winGold: 170,
    loseGold: 55,
    enemies: [
      { id: 's2-e1', name: '철벽 중보병', type: 'heavy_infantry', position: { x: 600, y: 210 }, level: 1 },
      { id: 's2-e2', name: '경비 보병 I', type: 'infantry', position: { x: 410, y: 160 }, level: 1 },
      { id: 's2-e3', name: '경비 보병 II', type: 'infantry', position: { x: 790, y: 160 }, level: 1 },
    ],
  },
  {
    id: 'stage-3',
    index: 3,
    title: '3. 기병 매복',
    description: '좌우 외곽에서 적 기병이 크게 돌아 아군 후면을 노립니다. 중보병 방향을 틀어 돌격을 막아내세요.',
    difficulty: '보통',
    winGold: 220,
    loseGold: 70,
    enemies: [
      { id: 's3-e1', name: '수비 보병 I', type: 'infantry', position: { x: 510, y: 200 }, level: 1 },
      { id: 's3-e2', name: '수비 보병 II', type: 'infantry', position: { x: 690, y: 200 }, level: 1 },
      { id: 's3-e3', name: '약탈 기병 I', type: 'cavalry', position: { x: 220, y: 140 }, level: 1 },
      { id: 's3-e4', name: '약탈 기병 II', type: 'cavalry', position: { x: 980, y: 140 }, level: 1 },
    ],
  },
  {
    id: 'stage-4',
    index: 4,
    title: '4. 양익 포위',
    description: '왕실 중보병 2개 대대가 중앙을 누르고, 양 날개에서 기병이 포위망을 좁혀옵니다.',
    difficulty: '보통',
    winGold: 270,
    loseGold: 85,
    enemies: [
      { id: 's4-e1', name: '왕실 중보병 I', type: 'heavy_infantry', position: { x: 520, y: 220 }, level: 2 },
      { id: 's4-e2', name: '왕실 중보병 II', type: 'heavy_infantry', position: { x: 680, y: 220 }, level: 2 },
      { id: 's4-e3', name: '측면 보병', type: 'infantry', position: { x: 350, y: 170 }, level: 1 },
      { id: 's4-e4', name: '추격 기병 I', type: 'cavalry', position: { x: 180, y: 130 }, level: 2 },
      { id: 's4-e5', name: '추격 기병 II', type: 'cavalry', position: { x: 1020, y: 130 }, level: 2 },
    ],
  },
  {
    id: 'stage-5',
    index: 5,
    title: '5. 철갑 군단',
    description: '숙련된 중보병 3개 대대와 정예 기병대가 전장을 압박합니다. 연쇄 패주를 유도해야 승산이 있습니다.',
    difficulty: '어려움',
    winGold: 340,
    loseGold: 105,
    enemies: [
      { id: 's5-e1', name: '철갑 중보병 I', type: 'heavy_infantry', position: { x: 440, y: 220 }, level: 2 },
      { id: 's5-e2', name: '철갑 중보병 II', type: 'heavy_infantry', position: { x: 600, y: 220 }, level: 2 },
      { id: 's5-e3', name: '철갑 중보병 III', type: 'heavy_infantry', position: { x: 760, y: 220 }, level: 2 },
      { id: 's5-e4', name: '정예 보병', type: 'infantry', position: { x: 920, y: 170 }, level: 2 },
      { id: 's5-e5', name: '정예 기병 I', type: 'cavalry', position: { x: 180, y: 120 }, level: 2 },
      { id: 's5-e6', name: '정예 기병 II', type: 'cavalry', position: { x: 1040, y: 120 }, level: 2 },
    ],
  },
  {
    id: 'stage-6',
    index: 6,
    title: '6. 대장군 결전',
    description: '제국 주력군과의 최종 결전입니다. 정예 용병단의 모든 화살표 전술을 쏟아부어 적 사기를 무너뜨리세요.',
    difficulty: '최상',
    winGold: 460,
    loseGold: 130,
    enemies: [
      { id: 's6-e1', name: '근위 중보병 I', type: 'heavy_infantry', position: { x: 430, y: 230 }, level: 3 },
      { id: 's6-e2', name: '근위 중보병 II', type: 'heavy_infantry', position: { x: 600, y: 230 }, level: 3 },
      { id: 's6-e3', name: '근위 중보병 III', type: 'heavy_infantry', position: { x: 770, y: 230 }, level: 3 },
      { id: 's6-e4', name: '베테랑 보병 I', type: 'infantry', position: { x: 290, y: 170 }, level: 3 },
      { id: 's6-e5', name: '베테랑 보병 II', type: 'infantry', position: { x: 910, y: 170 }, level: 3 },
      { id: 's6-e6', name: '근위 기병 I', type: 'cavalry', position: { x: 140, y: 115 }, level: 3 },
      { id: 's6-e7', name: '근위 기병 II', type: 'cavalry', position: { x: 1060, y: 115 }, level: 3 },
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
