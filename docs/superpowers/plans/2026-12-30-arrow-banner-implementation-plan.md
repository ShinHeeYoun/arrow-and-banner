# Arrow & Banner (전술 화살표 웹 게임) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a modular, Total War-inspired top-down 2D web tactical game with pre-battle drag-drawn arrow orders, geometric unit types, morale/routing combat, a permadeath mercenary campaign, skirmish mode, and automated GitHub Pages deployment.

**Architecture:** The app separates pure TypeScript simulation (`src/engine/`) and campaign progression (`src/campaign/`) from HTML5 Canvas 2D rendering/input (`src/renderer/`) and React UI (`src/ui/`). Because `src/engine/` has zero DOM dependencies and uses a seeded PRNG with fixed-timestep ticks, it is fully unit-testable in Vitest and ready for future Node.js PvP synchronization.

**Tech Stack:** TypeScript, Vite, React 18, HTML5 Canvas 2D, Vitest, GitHub Actions + GitHub Pages.

**Spec:** [2026-12-30-tactical-arrow-game-design.md](file:///d:/Antigravity/10_Develop_ownApp/docs/superpowers/specs/2026-12-30-tactical-arrow-game-design.md)

## Global Constraints

- `src/engine/` and `src/campaign/` MUST NOT import any browser/DOM/React/Canvas APIs (`window`, `document`, `HTMLCanvasElement`, etc.); `src/campaign/storage.ts` accepts an injectable `StorageLike` interface with `localStorage` as default.
- Pre-battle commands ONLY: once battle starts (`phase === 'battle'`), unit positions, arrow waypoints, and tactical modes (`pathMode`, `postPathMode`) are strictly immutable.
- Three geometric unit types: Square (`heavy_infantry` / 중보병), Circle (`infantry` / 보병), Triangle (`cavalry` / 기병), each with historical facing, fatigue, charge, and morale mechanics.
- Total War victory condition: a side loses immediately when 0 squads remain in `steady` or `wavering` state (all remaining squads are `routing`, `shattered`, or eliminated).
- Mercenary campaign rules: max 8 squads in roster; all owned squads deploy; dead soldiers do NOT resurrect for free (paid replenishment or new recruitment); wiped-out squads are permanently deleted; surviving squads earn XP and level up (Lv.1–5); win awards more gold than loss; cleared stages are replayable with reduced gold reward.
- Windows PowerShell environment: invoke `npm.cmd` and `npx.cmd` instead of `npm`/`npx` to avoid `.ps1` execution policy errors.
- GitHub Pages deployment: Vite `base` must support repository subpath (`base: './'`) and `.github/workflows/deploy.yml` runs tests + build before deploying.

## Review Focus

1. **Degenerate/jittery drag arrows**: Rapid clicks or <12px drags on a squad must not create bloated waypoint arrays or corrupt paths (covered in Task 7 `simplifyWaypoints` tests).
2. **Mid-battle input leak**: Pointer events or doctrine toggles after battle start must never mutate squad orders or positions (covered in Task 7 `inputController` lock test).
3. **Stalemate / infinite battle**: If all squads hold position and never engage, simulation must still terminate cleanly at `maxSeconds` without hanging (covered in Task 5 `runBattleToCompletion` timeout test).
4. **Permadeath bankruptcy softlock**: If all squads are wiped out and gold is below cheapest unit cost, campaign must flag `isBankrupt` so the UI offers a clean restart (covered in Task 6 bankruptcy test).
5. **Corrupted `localStorage` save**: Malformed or missing-field JSON in storage must fall back safely to a fresh campaign without throwing (covered in Task 6 storage test).

---

### Task 1: Project Scaffold, Vitest Setup & GitHub Pages Workflow

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `src/main.tsx`
- Create: `src/ui/App.tsx`
- Create: `.gitignore`
- Create: `.github/workflows/deploy.yml`
- Test: `src/tests/smoke.test.ts`

**Interfaces:**
- Consumes: none
- Produces: runnable Vite + React + TS project, Vitest test runner (`npm.cmd test`), production build (`npm.cmd run build`), GitHub Actions Pages workflow.

- [ ] **Step 1: Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, and `.github/workflows/deploy.yml`**

Create `package.json` with `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `@types/react`, `@types/react-dom` and scripts: `"dev": "vite"`, `"build": "tsc && vite build"`, `"test": "vitest run"`, `"test:watch": "vitest"`.
Set `base: './'` in `vite.config.ts` so GitHub Pages subpath hosting works without hardcoding repo name.
Configure `.github/workflows/deploy.yml` to run `npm ci`, `npm test`, `npm run build`, and deploy `./dist` via `actions/upload-pages-artifact` + `actions/deploy-pages` on push to `main`.

- [ ] **Step 2: Install dependencies and initialize Git repository**

Run: `git init; npm.cmd install`
Expected: `node_modules` installed with 0 errors and `.git` created.

- [ ] **Step 3: Create minimal `index.html`, `src/main.tsx`, `src/ui/App.tsx`, and smoke test `src/tests/smoke.test.ts`**

```ts
// src/tests/smoke.test.ts
import { describe, it, expect } from 'vitest';

describe('project setup', () => {
  it('runs vitest', () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 4: Verify tests and production build pass**

Run: `npm.cmd test; npm.cmd run build`
Expected: 1 test passed, `dist/` built cleanly with 0 TypeScript errors.

- [ ] **Step 5: Commit scaffold and design/plan docs**

Run: `git add -A; git commit -m "chore: scaffold vite react typescript project and github pages workflow"`

---

### Task 2: Engine Core Types, Historical Unit Constants & Seeded PRNG

**Files:**
- Create: `src/engine/types.ts`
- Create: `src/engine/constants.ts`
- Create: `src/engine/prng.ts`
- Test: `src/tests/engine/constants.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/engine/types.ts`: `Vec2`, `UnitType` (`'heavy_infantry' | 'infantry' | 'cavalry'`), `Team` (`'player' | 'enemy'`), `PathMode` (`'follow_path' | 'engage_on_sight'`), `PostPathMode` (`'hold' | 'auto_engage'`), `MoraleState` (`'steady' | 'wavering' | 'routing' | 'shattered'`), `FatigueState` (`'fresh' | 'winded' | 'tired' | 'exhausted'`), `AttackArc` (`'front' | 'flank' | 'rear'`), `UnitStats`, `SquadOrder`, `SquadSetup`, `SquadState`, `BattleConfig`, `BattleEvent`, `BattleState`, `SquadResult`, `BattleSummary`.
  - `src/engine/constants.ts`: `ARENA_WIDTH = 1000`, `ARENA_HEIGHT = 640`, `TICK_DT = 1 / 30`, `UNIT_STATS: Record<UnitType, UnitStats>`, `FATIGUE_MODIFIERS`, `ARC_THRESHOLDS`, `MORALE_CONFIG`, `LEVEL_BONUS_PER_LEVEL`.
  - `src/engine/prng.ts`: `createPrng(seed: number): () => number` (Mulberry32 deterministic `[0, 1)` generator).

- [ ] **Step 1: Write failing tests in `src/tests/engine/constants.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { UNIT_STATS } from '../../engine/constants';
import { createPrng } from '../../engine/prng';

describe('UNIT_STATS historical relationships', () => {
  it('heavy infantry is slowest, toughest, and tires faster than infantry', () => {
    expect(UNIT_STATS.heavy_infantry.speed).toBeLessThan(UNIT_STATS.infantry.speed);
    expect(UNIT_STATS.infantry.speed).toBeLessThan(UNIT_STATS.cavalry.speed);
    expect(UNIT_STATS.heavy_infantry.defense).toBeGreaterThan(UNIT_STATS.infantry.defense);
    expect(UNIT_STATS.heavy_infantry.moveFatigueRate).toBeGreaterThan(UNIT_STATS.infantry.moveFatigueRate);
    expect(UNIT_STATS.cavalry.chargeBonus).toBeGreaterThan(UNIT_STATS.infantry.chargeBonus);
  });
});

describe('createPrng', () => {
  it('produces identical sequence for identical seed', () => {
    const a = createPrng(42);
    const b = createPrng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- src/tests/engine/constants.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/engine/types.ts`, `src/engine/constants.ts`, and `src/engine/prng.ts`**

Pin key values in `UNIT_STATS`:
- `heavy_infantry`: `maxTroops: 20`, `hpPerTroop: 16`, `attack: 12`, `defense: 18`, `speed: 42`, `chargeBonus: 4`, `baseMorale: 85`, `radius: 22`, `sightRange: 130`, `moveFatigueRate: 5.5`, `fightFatigueRate: 7.0`, `cost: 120`, `antiChargeFront: true`.
- `infantry`: `maxTroops: 25`, `hpPerTroop: 12`, `attack: 11`, `defense: 11`, `speed: 62`, `chargeBonus: 7`, `baseMorale: 70`, `radius: 22`, `sightRange: 145`, `moveFatigueRate: 2.5`, `fightFatigueRate: 4.5`, `cost: 80`, `antiChargeFront: false`.
- `cavalry`: `maxTroops: 12`, `hpPerTroop: 15`, `attack: 13`, `defense: 8`, `speed: 115`, `chargeBonus: 26`, `baseMorale: 68`, `radius: 24`, `sightRange: 170`, `moveFatigueRate: 4.8`, `fightFatigueRate: 8.0`, `cost: 140`, `antiChargeFront: false`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test -- src/tests/engine/constants.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/engine/types.ts src/engine/constants.ts src/engine/prng.ts src/tests/engine/constants.test.ts; git commit -m "feat(engine): add core types, historical unit stats, and deterministic prng"`

---

### Task 3: Movement, Arrow Waypoint Following, Doctrine Modes & Separation

**Files:**
- Create: `src/engine/movement.ts`
- Test: `src/tests/engine/movement.test.ts`

**Interfaces:**
- Consumes: `SquadState`, `BattleState`, `Vec2` from `src/engine/types.ts`; `UNIT_STATS`, `FATIGUE_MODIFIERS`, `ARENA_WIDTH`, `ARENA_HEIGHT` from `src/engine/constants.ts`.
- Produces:
  - `distance(a: Vec2, b: Vec2): number`
  - `angleTo(from: Vec2, to: Vec2): number`
  - `stepMovement(state: BattleState, dt: number): void` (mutates squad positions, facing, velocity, `currentWaypointIndex`, `engagedTargetId`, and `isMoving` in place).

- [ ] **Step 1: Write failing tests in `src/tests/engine/movement.test.ts`**

Test cases:
1. `follow_path` squad ignores an enemy inside `sightRange` (not in contact) and continues toward its next waypoint.
2. `engage_on_sight` squad diverts off its waypoint path to intercept an enemy inside `sightRange`.
3. Squad with empty waypoints and `postPathMode: 'hold'` stays at its position and does not advance toward a distant enemy.
4. Squad with empty waypoints and `postPathMode: 'auto_engage'` moves toward the nearest active enemy.
5. Squad in `routing` state flees away from the nearest enemy toward the nearest arena edge.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- src/tests/engine/movement.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/movement.ts`**

Key rules:
- Dead (`troops <= 0`) or `exitedArena` squads do not move.
- `routing` / `shattered` squads flee away from nearest enemy (or toward closest arena border) at `1.15 * effectiveSpeed`; if `shattered` and outside arena bounds, mark `exitedArena = true`.
- Contact engagement threshold: `distance <= a.radius + b.radius + 6`. Once engaged with an active enemy, hold position in melee (rotate facing slowly toward target if not flanked by multiple enemies).
- While moving along `waypoints[currentWaypointIndex]`, advance index when within `14px`.
- If `pathMode === 'engage_on_sight'` and an active enemy is within `sightRange`, move directly toward that enemy instead of the waypoint.
- After finishing all waypoints (or if `waypoints.length === 0`): `hold` stays stationary (and faces nearest approaching enemy within `sightRange * 0.8` without moving); `auto_engage` moves toward nearest active (`steady`/`wavering`) enemy.
- Apply gentle separation impulse between overlapping friendly squads so shapes remain readable, and clamp non-shattered squads inside arena bounds.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test -- src/tests/engine/movement.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/engine/movement.ts src/tests/engine/movement.test.ts; git commit -m "feat(engine): implement arrow path movement, doctrine modes, and fleeing"`

---

### Task 4: Directional Combat, Cavalry Charge Bonus & Fatigue System

**Files:**
- Create: `src/engine/fatigue.ts`
- Create: `src/engine/combat.ts`
- Test: `src/tests/engine/combat.test.ts`

**Interfaces:**
- Consumes: `SquadState`, `BattleState`, `AttackArc`, `FatigueState` from `src/engine/types.ts`; `UNIT_STATS`, `FATIGUE_MODIFIERS`, `ARC_THRESHOLDS`, `LEVEL_BONUS_PER_LEVEL` from `src/engine/constants.ts`; `distance`, `angleTo` from `src/engine/movement.ts`.
- Produces:
  - `src/engine/fatigue.ts`: `getFatigueState(stamina: number): FatigueState`, `updateFatigue(squad: SquadState, dt: number): void`.
  - `src/engine/combat.ts`: `classifyAttackArc(attackerPos: Vec2, defenderPos: Vec2, defenderFacing: number): AttackArc`, `resolveCombatTick(state: BattleState, dt: number, rng: () => number): void`.

- [ ] **Step 1: Write failing tests in `src/tests/engine/combat.test.ts`**

Test cases:
1. `classifyAttackArc` returns `'front'` for 0°/45°, `'flank'` for 90°, `'rear'` for 180°.
2. Rear attack deals significantly more damage than frontal attack under identical stats and seed.
3. Cavalry charging into a squad's rear deals high burst damage and adds `chargeShock` morale impact, whereas cavalry charging frontally into braced Heavy Infantry (`!isMoving`) has its charge negated and takes counter-charge damage.
4. Heavy Infantry loses stamina faster while moving than regular Infantry, and an `exhausted` squad deals less melee damage than a `fresh` squad.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- src/tests/engine/combat.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/fatigue.ts` and `src/engine/combat.ts`**

Pin rules:
- `stamina` range `0..100`: `>=75` fresh, `>=45` winded, `>=20` tired, `<20` exhausted.
- Moving drains `moveFatigueRate * dt`, fighting drains `fightFatigueRate * dt`, idle recovers `6 * dt` (capped at 100); higher squad level reduces fatigue drain by `6%` per level above 1.
- Directional defense multiplier: `front: 1.0`, `flank: 0.65`, `rear: 0.40`.
- Cavalry charge triggers on fresh melee contact when `speed >= 0.7 * maxSpeed` (cooldown 6s). If defender is `heavy_infantry`, arc is `'front'`, and defender is stationary (`!isMoving`), charge bonus is negated and cavalry suffers braced counter-damage.
- Track `recentCasualties` (decays over time in morale), `flankedThisTick`, `rearedThisTick`, `chargeShockThisTick`, `kills`, and `damageDealt` on each squad for morale & post-battle XP.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test -- src/tests/engine/combat.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/engine/fatigue.ts src/engine/combat.ts src/tests/engine/combat.test.ts; git commit -m "feat(engine): implement directional combat, cavalry charges, and fatigue"`

---

### Task 5: Total War Morale System, Tactical AI & Deterministic Battle Loop

**Files:**
- Create: `src/engine/morale.ts`
- Create: `src/engine/ai.ts`
- Create: `src/engine/simulation.ts`
- Test: `src/tests/engine/moraleAndSim.test.ts`

**Interfaces:**
- Consumes: `src/engine/types.ts`, `src/engine/constants.ts`, `src/engine/prng.ts`, `src/engine/movement.ts`, `src/engine/fatigue.ts`, `src/engine/combat.ts`.
- Produces:
  - `src/engine/morale.ts`: `updateMorale(state: BattleState, dt: number): void`.
  - `src/engine/ai.ts`: `generateEnemyOrders(enemySquads: SquadSetup[], playerSquads: SquadSetup[]): Record<string, SquadOrder>`.
  - `src/engine/simulation.ts`: `createBattle(config: BattleConfig): BattleState`, `stepBattle(state: BattleState, dt?: number): BattleState`, `runBattleToCompletion(config: BattleConfig, maxSeconds?: number): BattleSummary`.

- [ ] **Step 1: Write failing tests in `src/tests/engine/moraleAndSim.test.ts`**

Test cases:
1. Determinism: calling `runBattleToCompletion` twice with the same `BattleConfig` and `seed` produces deeply equal `BattleSummary`.
2. Flank/rear charge shock drops defender morale into `routing`.
3. Routing squad far from enemies rallies back to `steady` up to `MAX_RALLIES` (2), then becomes `shattered` on next rout or when troops `< 25%` of max.
4. Army Losses: when `>= 75%` of a team's initial troop power is dead/routing/shattered, remaining squads receive heavy morale penalty and collapse, triggering victory without needing 100% annihilation.
5. Timeout safety (Review Focus #3): if both sides have `postPathMode: 'hold'` and no arrows, `runBattleToCompletion(config, 15)` finishes cleanly at 15s and returns a valid `BattleSummary` without hanging.
6. `generateEnemyOrders` assigns `follow_path` flanking waypoints for cavalry and front-line advance/engage orders for infantry/heavy infantry.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- src/tests/engine/moraleAndSim.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/morale.ts`, `src/engine/ai.ts`, and `src/engine/simulation.ts`**

Pin rules:
- Morale thresholds: `>= 30` `steady`, `10..29` `wavering`, `< 10` `routing`.
- Army Losses triggers when `(teamRemainingActiveTroops / teamInitialTroops) <= 0.25`, applying `-35` target morale penalty.
- Victory condition checked every tick: if `playerActiveCount === 0` → `winner = 'enemy'`; else if `enemyActiveCount === 0` → `winner = 'player'`. If `elapsed >= maxSeconds`, side with higher remaining active troop ratio wins (`'enemy'` on exact tie).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test -- src/tests/engine/moraleAndSim.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/engine/morale.ts src/engine/ai.ts src/engine/simulation.ts src/tests/engine/moraleAndSim.test.ts; git commit -m "feat(engine): add total war morale system, tactical AI, and battle loop"`

---

### Task 6: Mercenary Campaign Progression, Permadeath, Veterancy & Storage

**Files:**
- Create: `src/campaign/types.ts`
- Create: `src/campaign/stages.ts`
- Create: `src/campaign/roster.ts`
- Create: `src/campaign/storage.ts`
- Test: `src/tests/campaign/campaign.test.ts`

**Interfaces:**
- Consumes: `UnitType`, `SquadSetup`, `BattleSummary` from `src/engine/types.ts`; `UNIT_STATS` from `src/engine/constants.ts`.
- Produces:
  - `src/campaign/types.ts`: `MercenarySquad`, `CampaignStage`, `CampaignState`, `SettlementReport`, `StorageLike`.
  - `src/campaign/stages.ts`: `CAMPAIGN_STAGES: CampaignStage[]` (6 escalating stages: 1. 산적 척후대 → 2. 방패벽 돌파 → 3. 기병 매복 → 4. 양익 포위 → 5. 철갑 군단 → 6. 대장군 결전), `SKIRMISH_PRESETS`.
  - `src/campaign/roster.ts`: `MAX_ROSTER_SIZE = 8`, `MAX_SQUAD_LEVEL = 5`, `createInitialCampaign(): CampaignState`, `recruitSquad(state, type): CampaignState`, `replenishSquad(state, squadId): CampaignState`, `getReplenishCost(squad): number`, `applyBattleSettlement(state, stageId, summary): { nextState: CampaignState; report: SettlementReport }`, `isCampaignBankrupt(state): boolean`.
  - `src/campaign/storage.ts`: `saveCampaign(state, storage?)`, `loadCampaign(storage?)`, `resetCampaign(storage?)`.

- [ ] **Step 1: Write failing tests in `src/tests/campaign/campaign.test.ts`**

Test cases:
1. Permadeath: a squad ending a battle with `survivingTroops === 0` is permanently removed from `nextState.roster` and listed in `report.destroyedSquadIds`.
2. Paid replenishment: a surviving squad with partial casualties retains exact `troops` after battle (no free heal), and `replenishSquad` restores it to `maxTroops` while deducting `getReplenishCost(squad)` gold.
3. Veterancy: surviving squads earn XP and level up (up to `MAX_SQUAD_LEVEL = 5`), recorded in `report.leveledUpSquadIds`.
4. Economy & replayability: winning yields `stage.winGold`, losing yields `stage.loseGold` (`< winGold`); replaying an already-cleared stage yields `Math.round(stage.winGold * 0.6)`.
5. Roster cap: `recruitSquad` refuses to exceed `MAX_ROSTER_SIZE` (8) or spend more gold than available.
6. Bankruptcy check (Review Focus #4): `isCampaignBankrupt` returns `true` when `roster.length === 0` and `gold < cheapestUnitCost`.
7. Corrupted storage fallback (Review Focus #5): `loadCampaign` with `{ getItem: () => '{bad json' }` returns a valid `createInitialCampaign()` without throwing.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- src/tests/campaign/campaign.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/campaign/types.ts`, `src/campaign/stages.ts`, `src/campaign/roster.ts`, and `src/campaign/storage.ts`**

Pin initial campaign: 2 Infantry + 1 Heavy Infantry (3 starter squads) and `100` starting gold.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test -- src/tests/campaign/campaign.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/campaign/ src/tests/campaign/campaign.test.ts; git commit -m "feat(campaign): implement mercenary roster, permadeath, veterancy, stages, and storage"`

---

### Task 7: Canvas 2D Battlefield Renderer & Pre-Battle Drag Arrow Controller

**Files:**
- Create: `src/renderer/inputHelpers.ts`
- Create: `src/renderer/canvasRenderer.ts`
- Create: `src/renderer/inputController.ts`
- Test: `src/tests/renderer/inputHelpers.test.ts`

**Interfaces:**
- Consumes: `BattleState`, `SquadOrder`, `SquadSetup`, `Vec2` from `src/engine/types.ts`; `ARENA_WIDTH`, `ARENA_HEIGHT` from `src/engine/constants.ts`.
- Produces:
  - `src/renderer/inputHelpers.ts`: `PLAYER_DEPLOY_MAX_X = 360`, `simplifyWaypoints(points: Vec2[], minSpacing?: number): Vec2[]`, `clampToDeployZone(pos: Vec2, radius: number): Vec2`, `hitTestSquad(pos: Vec2, squads: Array<{ id: string; position: Vec2; radius: number }>): string | null`, `canMutateOrders(phase: 'prep' | 'battle' | 'ended'): boolean`.
  - `src/renderer/canvasRenderer.ts`: `renderBattlefield(ctx: CanvasRenderingContext2D, opts: RenderOptions): void` — draws parchment/tactical grid field, deployment boundary during `'prep'`, geometric unit tokens (■ Square for `heavy_infantry`, ● Circle for `infantry`, ▲ Triangle for `cavalry`) with facing indicator, troop count, level badge, morale bar/tint, fatigue badge, and player arrow paths (color-coded by `pathMode` + end icon for `postPathMode`); never renders enemy arrows during `'prep'`.
  - `src/renderer/inputController.ts`: `attachCanvasInput(canvas, callbacks): () => void` — left-drag from squad draws arrow path (or Shift+drag / Move-mode drags squad position inside deploy zone), click selects squad, strictly disabled when `phase !== 'prep'`.

- [ ] **Step 1: Write failing tests in `src/tests/renderer/inputHelpers.test.ts`**

Test cases:
1. `simplifyWaypoints` collapses jittery `<12px` drag points and returns `[]` for a sub-threshold tap/drag (Review Focus #1).
2. `clampToDeployZone` keeps squad coordinates inside `[radius, PLAYER_DEPLOY_MAX_X - radius]` and `[radius, ARENA_HEIGHT - radius]`.
3. `canMutateOrders('prep')` is `true`, while `canMutateOrders('battle')` and `canMutateOrders('ended')` are `false` (Review Focus #2).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- src/tests/renderer/inputHelpers.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/renderer/inputHelpers.ts`, `src/renderer/canvasRenderer.ts`, and `src/renderer/inputController.ts`**

Make the Canvas visual design crisp and readable: dark slate/tactical map background with subtle grid, blue/gold player shapes, crimson enemy shapes, glowing dashed/solid arrows with arrowheads, clear facing marker on every shape, and floating morale/fatigue status indicators.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test -- src/tests/renderer/inputHelpers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

Run: `git add src/renderer/ src/tests/renderer/inputHelpers.test.ts; git commit -m "feat(renderer): add canvas 2d battlefield renderer and pre-battle arrow drag input"`

---

### Task 8: React UI (Campaign Hub, Battle View, Skirmish Mode) & GitHub Deployment

**Files:**
- Create: `src/ui/styles.css`
- Create: `src/ui/CampaignHub.tsx`
- Create: `src/ui/BattleView.tsx`
- Create: `src/ui/SkirmishSetup.tsx`
- Modify: `src/ui/App.tsx`
- Modify: `src/main.tsx`

**Interfaces:**
- Consumes: `src/engine/simulation.ts`, `src/engine/ai.ts`, `src/engine/constants.ts`, `src/campaign/roster.ts`, `src/campaign/stages.ts`, `src/campaign/storage.ts`, `src/renderer/canvasRenderer.ts`, `src/renderer/inputController.ts`.
- Produces: Complete playable web application with:
  - Top navigation: 용병단 캠페인 / 자유 전투(스커미시).
  - `CampaignHub`: gold balance, roster cards (shape icon, level, XP bar, troops/max, paid replenish button), recruit shop (■ 중보병 / ● 보병 / ▲ 기병 with historical trait tooltips), 6 campaign stage cards (cleared badge, win/lose gold), bankruptcy game-over reset banner.
  - `BattleView`: interactive Canvas (`1000x640` responsive), prep toolbar (배치 이동 모드 vs 화살표 그리기 모드, 선택 부대의 `경로 우선 / 교전 우선` 토글 & `대기 / 자동 교전` 토글, 화살표 지우기, `전투 시작` 버튼), battle HUD (아군/적군 전투 가능 부대 수, 일시정지, 1x/2x 배속 — 모든 명령 버튼 비활성화), settlement modal (승패, 획득 골드, 전사/생존 병력, 영구 소멸 부대, 레벨업 부대).
  - `SkirmishSetup`: budget-based free army builder (pick player & enemy units or preset), launch straight into `BattleView` without affecting campaign save.

- [ ] **Step 1: Implement `src/ui/styles.css`, `src/ui/CampaignHub.tsx`, `src/ui/BattleView.tsx`, `src/ui/SkirmishSetup.tsx`, and wire `src/ui/App.tsx`**

- [ ] **Step 2: Run full Vitest suite and TypeScript production build**

Run: `npm.cmd test; npm.cmd run build`
Expected: All tests pass, `dist/` builds cleanly with 0 TypeScript or Vite errors.

- [ ] **Step 3: Commit UI implementation**

Run: `git add src/ui/ src/main.tsx; git commit -m "feat(ui): add campaign hub, battle view, and skirmish mode"`

- [ ] **Step 4: Create GitHub repository, push `main`, and verify GitHub Pages workflow**

Run: `gh repo create arrow-banner-tactics --public --source=. --remote=origin --push`
Enable GitHub Pages from GitHub Actions (`gh api` or repo settings) and verify the workflow run starts cleanly.
