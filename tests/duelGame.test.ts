import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MISSIONS } from '../src/game/config/missions';
import { BALANCE } from '../src/game/config/balance';
import { getPlayerModifiers } from '../src/game/config/upgrades';
import type { DuelState } from '../src/game/simulation/DuelState';
import type { Progression } from '../src/game/progression/Progression';
import type { UpgradeId } from '../src/game/config/upgrades';
import type { HitResult, HitZone, Participant, ThrowCommand } from '../src/game/types';
import { DuelGame } from '../src/game/DuelGame';

const mocks = vi.hoisted(() => {
  interface OverlayActions {
    onResume: () => void;
    onRestart: () => void;
    onMissions: () => void;
    onUpgrades: () => void;
  }

  interface MissionActions {
    onStart: (missionId: string) => void;
    onUpgrades: () => void;
  }

  interface UpgradeActions {
    onBuy: (upgradeId: string) => void;
    onBack: () => void;
  }

  class MockWinterScene {
    static instances: MockWinterScene[] = [];
    frameUpdate: ((deltaSeconds: number, elapsedSeconds: number) => void) | null = null;
    readonly start = vi.fn();
    readonly setPaused = vi.fn();
    readonly dispose = vi.fn();
    readonly addObject = vi.fn();
    readonly setEnvironment = vi.fn();

    constructor() {
      MockWinterScene.instances.push(this);
    }

    setFrameUpdate(update: ((deltaSeconds: number, elapsedSeconds: number) => void) | null): void {
      this.frameUpdate = update;
    }
  }

  class MockAudioManager {
    static instances: MockAudioManager[] = [];
    readonly isEnabled = vi.fn(() => true);
    readonly unlock = vi.fn(() => Promise.resolve());
    readonly playClick = vi.fn();
    readonly playSnowballHit = vi.fn();
    readonly setSoundEnabled = vi.fn();
    readonly setMusicEnabled = vi.fn();
    readonly setBackgroundActive = vi.fn();
    readonly setPaused = vi.fn();
    readonly dispose = vi.fn(() => Promise.resolve());

    constructor() {
      MockAudioManager.instances.push(this);
    }
  }

  class MockActorView {
    static instances: MockActorView[] = [];
    readonly object = {};
    readonly getHitZones = vi.fn(() => []);
    readonly reset = vi.fn();
    readonly playThrow = vi.fn();
    readonly playHit = vi.fn();
    readonly update = vi.fn();

    constructor() {
      MockActorView.instances.push(this);
    }
  }

  class MockTrajectoryView {
    static instances: MockTrajectoryView[] = [];
    readonly object = {};
    readonly setVisible = vi.fn();
    readonly setPoints = vi.fn();

    constructor() {
      MockTrajectoryView.instances.push(this);
    }
  }

  class MockSnowballView {
    static instances: MockSnowballView[] = [];
    readonly object = {};
    readonly setVisible = vi.fn();
    readonly setPosition = vi.fn();
    readonly setRadiusMultiplier = vi.fn();

    constructor() {
      MockSnowballView.instances.push(this);
    }
  }

  class MockHitEffectView {
    static instances: MockHitEffectView[] = [];
    readonly object = {};
    readonly reset = vi.fn();
    readonly update = vi.fn();
    readonly play = vi.fn();
    readonly setReducedMotion = vi.fn();

    constructor() {
      MockHitEffectView.instances.push(this);
    }
  }

  class MockAimHud {
    static instances: MockAimHud[] = [];
    readonly update = vi.fn();
    readonly hide = vi.fn();
    readonly dispose = vi.fn();

    constructor() {
      MockAimHud.instances.push(this);
    }
  }

  class MockDuelHud {
    static instances: MockDuelHud[] = [];
    readonly onPause: () => void;
    readonly setVisible = vi.fn();
    readonly update = vi.fn();
    readonly dispose = vi.fn();

    constructor(_container: unknown, onPause: () => void) {
      this.onPause = onPause;
      MockDuelHud.instances.push(this);
    }
  }

  class MockDuelOverlay {
    static instances: MockDuelOverlay[] = [];
    readonly actions: OverlayActions;
    readonly showPause = vi.fn();
    readonly showResult = vi.fn();
    readonly setResultActionsEnabled = vi.fn();
    readonly hide = vi.fn();
    readonly dispose = vi.fn();

    constructor(_container: unknown, actions: OverlayActions) {
      this.actions = actions;
      MockDuelOverlay.instances.push(this);
    }
  }

  class MockMissionScreen {
    static instances: MockMissionScreen[] = [];
    readonly actions: MissionActions;
    readonly show = vi.fn();
    readonly hide = vi.fn();
    readonly dispose = vi.fn();

    constructor(_container: unknown, actions: MissionActions) {
      this.actions = actions;
      MockMissionScreen.instances.push(this);
    }
  }

  class MockUpgradeScreen {
    static instances: MockUpgradeScreen[] = [];
    readonly actions: UpgradeActions;
    readonly show = vi.fn();
    readonly hide = vi.fn();
    readonly setBusy = vi.fn();
    readonly dispose = vi.fn();

    constructor(_container: unknown, actions: UpgradeActions) {
      this.actions = actions;
      MockUpgradeScreen.instances.push(this);
    }
  }

  class MockThrowInputController {
    static instances: MockThrowInputController[] = [];
    readonly setEnabled = vi.fn();
    readonly dispose = vi.fn();

    constructor() {
      MockThrowInputController.instances.push(this);
    }
  }

  return {
    MockWinterScene,
    MockAudioManager,
    MockActorView,
    MockTrajectoryView,
    MockSnowballView,
    MockHitEffectView,
    MockAimHud,
    MockDuelHud,
    MockDuelOverlay,
    MockMissionScreen,
    MockUpgradeScreen,
    MockThrowInputController,
  };
});

vi.mock('../src/game/WinterScene', () => ({
  PREFERS_REDUCED_MOTION_QUERY: '(prefers-reduced-motion: reduce)',
  WinterScene: mocks.MockWinterScene,
}));

vi.mock('../src/game/audio/AudioManager', () => ({ AudioManager: mocks.MockAudioManager }));
vi.mock('../src/game/view/ActorView', () => ({ ActorView: mocks.MockActorView }));
vi.mock('../src/game/view/TrajectoryView', () => ({ TrajectoryView: mocks.MockTrajectoryView }));
vi.mock('../src/game/view/SnowballView', () => ({ SnowballView: mocks.MockSnowballView }));
vi.mock('../src/game/view/HitEffectView', () => ({ HitEffectView: mocks.MockHitEffectView }));
vi.mock('../src/ui/AimHud', () => ({ AimHud: mocks.MockAimHud }));
vi.mock('../src/ui/DuelHud', () => ({ DuelHud: mocks.MockDuelHud }));
vi.mock('../src/ui/DuelOverlay', () => ({ DuelOverlay: mocks.MockDuelOverlay }));
vi.mock('../src/ui/MissionScreen', () => ({ MissionScreen: mocks.MockMissionScreen }));
vi.mock('../src/ui/UpgradeScreen', () => ({ UpgradeScreen: mocks.MockUpgradeScreen }));
vi.mock('../src/game/input/ThrowInputController', () => ({
  ThrowInputController: mocks.MockThrowInputController,
}));

const MISSION_ID = MISSIONS[0]!.id;
const activeGames: DuelGame[] = [];

function createMatchMediaStub(query: string): MediaQueryList {
  return {
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  } as unknown as MediaQueryList;
}

function createProgressionMock(
  upgradeLevels: Partial<Record<UpgradeId, number>> = {},
): Progression {
  return {
    getSnapshot: vi.fn(() => ({
      settings: { soundEnabled: true, musicEnabled: true },
      upgradeLevels: { ...upgradeLevels },
      rewardPoints: 0,
    })),
    hasLoadFailure: vi.fn(() => false),
    hasUnsavedChanges: vi.fn(() => false),
    retryLoad: vi.fn(() => Promise.resolve(true)),
    retrySave: vi.fn(() => Promise.resolve(true)),
    setAudioEnabled: vi.fn(() => Promise.resolve(true)),
    isMissionUnlocked: vi.fn(() => true),
    getMissionViews: vi.fn(() => []),
    getUpgradeViews: vi.fn(() => []),
    completeDuel: vi.fn(() =>
      Promise.resolve({ reward: 2, applied: true, persisted: true, balance: 2 }),
    ),
    purchase: vi.fn(() =>
      Promise.resolve({ ok: true, reason: null, persisted: true, balance: 0, level: 1 }),
    ),
  } as unknown as Progression;
}

function createAdsMock() {
  return {
    showInterstitial: vi.fn(() => Promise.resolve(true)),
    showBanner: vi.fn(() => Promise.resolve(true)),
    hideBanner: vi.fn(() => Promise.resolve(true)),
  };
}

type AdsMock = ReturnType<typeof createAdsMock>;
type OverlayMock = InstanceType<typeof mocks.MockDuelOverlay>;
type MissionScreenMock = InstanceType<typeof mocks.MockMissionScreen>;
type UpgradeScreenMock = InstanceType<typeof mocks.MockUpgradeScreen>;
type DuelHudMock = InstanceType<typeof mocks.MockDuelHud>;

interface Harness {
  game: DuelGame;
  ads: AdsMock;
  progression: Progression;
  overlay: OverlayMock;
  missionScreen: MissionScreenMock;
  upgradeScreen: UpgradeScreenMock;
  hud: DuelHudMock;
}

function createHarness(
  upgradeLevels: Partial<Record<UpgradeId, number>> = {},
): Harness {
  const ads = createAdsMock();
  const progression = createProgressionMock(upgradeLevels);
  const game = new DuelGame(
    {} as HTMLElement,
    () => undefined,
    progression,
    () => undefined,
    ads,
  );
  activeGames.push(game);

  const overlay = mocks.MockDuelOverlay.instances[0];
  const missionScreen = mocks.MockMissionScreen.instances[0];
  const upgradeScreen = mocks.MockUpgradeScreen.instances[0];
  const hud = mocks.MockDuelHud.instances[0];
  if (!overlay || !missionScreen || !upgradeScreen || !hud) {
    throw new Error('UI mocks were not registered');
  }

  return { game, ads, progression, overlay, missionScreen, upgradeScreen, hud };
}

async function flushAsync(): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

type OutcomeKind = 'win' | 'loss' | 'draw';

// Test-only bridge to the private duel state: steps the real DuelState to the
// result phase, then drives the real frame update so DuelGame shows the result.
function finishDuelWithOutcome(game: DuelGame, outcome: OutcomeKind): void {
  const state = (game as unknown as { state: DuelState | null }).state;
  if (!state) {
    throw new Error('Expected an active duel');
  }

  while (state.getSnapshot().phase === 'countdown') {
    state.step(1, 0);
  }
  if (outcome === 'win') {
    state.addScore('player', 30);
  } else if (outcome === 'loss') {
    state.addScore('ai', 30);
  }
  while (state.getSnapshot().phase !== 'result') {
    state.step(1, 0);
  }

  const winter = mocks.MockWinterScene.instances[0];
  if (!winter?.frameUpdate) {
    throw new Error('Frame update was not registered');
  }
  winter.frameUpdate(0.05, 0.05);
}

function deferInterstitial(ads: AdsMock): (shown: boolean) => void {
  let resolveAd!: (shown: boolean) => void;
  ads.showInterstitial.mockReturnValue(
    new Promise<boolean>((resolve) => {
      resolveAd = resolve;
    }),
  );
  return (shown: boolean) => resolveAd(shown);
}

interface TestProjectile {
  owner: Participant;
  command: ThrowCommand;
  elapsedSeconds: number;
  view: InstanceType<typeof mocks.MockSnowballView>;
}

interface DuelGameInternals {
  state: DuelState | null;
  ai: {
    tuning: {
      minIntervalSeconds: number;
      maxIntervalSeconds: number;
      aimErrorMeters: number;
    };
  } | null;
  opponentZones: HitZone[];
  activeProjectiles: TestProjectile[];
  resolveHit(owner: Participant, hit: HitResult): void;
  spawnProjectile(owner: Participant, command: ThrowCommand): boolean;
  stepProjectile(projectile: TestProjectile, deltaSeconds: number): 'hit' | 'miss' | null;
  getGroundContactTime(previous: HitResult['position'], next: HitResult['position'], radius: number): number | null;
}

function getInternals(game: DuelGame): DuelGameInternals {
  return game as unknown as DuelGameInternals;
}

function startActiveDuel(harness: Harness): DuelGameInternals {
  harness.game.start();
  harness.missionScreen.actions.onStart(MISSION_ID);
  const internals = getInternals(harness.game);
  while (internals.state?.getSnapshot().phase === 'countdown') {
    internals.state.step(1, 0);
  }
  return internals;
}

function createHit(kind: HitResult['kind']): HitResult {
  return {
    kind,
    points: 0,
    position: { x: 0, y: 0, z: 0 },
    time: 0,
  };
}

describe('DuelGame integration', () => {
  beforeEach(() => {
    mocks.MockWinterScene.instances.length = 0;
    mocks.MockAudioManager.instances.length = 0;
    mocks.MockActorView.instances.length = 0;
    mocks.MockTrajectoryView.instances.length = 0;
    mocks.MockSnowballView.instances.length = 0;
    mocks.MockHitEffectView.instances.length = 0;
    mocks.MockAimHud.instances.length = 0;
    mocks.MockDuelHud.instances.length = 0;
    mocks.MockDuelOverlay.instances.length = 0;
    mocks.MockMissionScreen.instances.length = 0;
    mocks.MockUpgradeScreen.instances.length = 0;
    mocks.MockThrowInputController.instances.length = 0;
    vi.stubGlobal('window', { matchMedia: createMatchMediaStub });
  });

  afterEach(() => {
    while (activeGames.length > 0) {
      activeGames.pop()!.dispose();
    }
    vi.unstubAllGlobals();
  });

  it('shows the banner on the mission screen and hides it when a duel starts', () => {
    const { game, ads, missionScreen } = createHarness();

    game.start();
    expect(ads.showBanner).toHaveBeenCalledTimes(1);

    missionScreen.actions.onStart(MISSION_ID);
    expect(ads.hideBanner).toHaveBeenCalledTimes(1);
    expect(ads.showInterstitial).not.toHaveBeenCalled();
  });

  it('win → missions waits for the interstitial and only then shows missions with the banner', async () => {
    const { game, ads, overlay, missionScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'win');
    await flushAsync();

    const resolveAd = deferInterstitial(ads);
    overlay.actions.onMissions();

    expect(ads.showInterstitial).toHaveBeenCalledTimes(1);
    expect(overlay.setResultActionsEnabled).toHaveBeenLastCalledWith(false);
    expect(missionScreen.show).toHaveBeenCalledTimes(1);
    expect(ads.showBanner).toHaveBeenCalledTimes(1);

    resolveAd(true);
    await flushAsync();

    expect(missionScreen.show).toHaveBeenCalledTimes(2);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('win → upgrades waits for the interstitial and then opens upgrades with the banner', async () => {
    const { game, ads, overlay, missionScreen, upgradeScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'win');
    await flushAsync();

    const resolveAd = deferInterstitial(ads);
    overlay.actions.onUpgrades();

    expect(ads.showInterstitial).toHaveBeenCalledTimes(1);
    expect(upgradeScreen.show).not.toHaveBeenCalled();

    resolveAd(true);
    await flushAsync();

    expect(upgradeScreen.show).toHaveBeenCalledTimes(1);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('ignores repeated overlay clicks while the result ad is pending', async () => {
    const { game, ads, overlay, missionScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'win');
    await flushAsync();

    const resolveAd = deferInterstitial(ads);
    overlay.actions.onMissions();
    overlay.actions.onMissions();
    overlay.actions.onUpgrades();
    overlay.actions.onRestart();

    expect(ads.showInterstitial).toHaveBeenCalledTimes(1);
    expect(missionScreen.show).toHaveBeenCalledTimes(1);
    expect(ads.hideBanner).toHaveBeenCalledTimes(1);

    resolveAd(false);
    await flushAsync();

    expect(missionScreen.show).toHaveBeenCalledTimes(2);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('resolves the missions transition even when the interstitial rejects', async () => {
    const { game, ads, overlay, missionScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'win');
    await flushAsync();

    ads.showInterstitial.mockImplementation(() => Promise.reject(new Error('no ad fill')));
    overlay.actions.onMissions();
    await flushAsync();

    expect(ads.showInterstitial).toHaveBeenCalledTimes(1);
    expect(missionScreen.show).toHaveBeenCalledTimes(2);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('resolves the upgrades transition even when the interstitial resolves false', async () => {
    const { game, ads, overlay, missionScreen, upgradeScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'win');
    await flushAsync();

    ads.showInterstitial.mockResolvedValue(false);
    overlay.actions.onUpgrades();
    await flushAsync();

    expect(ads.showInterstitial).toHaveBeenCalledTimes(1);
    expect(upgradeScreen.show).toHaveBeenCalledTimes(1);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('restart after a result shows no interstitial, hides the banner and restarts the duel', () => {
    const { game, ads, overlay, missionScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'win');
    expect(overlay.showResult).toHaveBeenCalled();

    overlay.actions.onRestart();

    expect(ads.showInterstitial).not.toHaveBeenCalled();
    expect(ads.hideBanner).toHaveBeenCalledTimes(2);

    finishDuelWithOutcome(game, 'win');
    expect(overlay.showResult).toHaveBeenCalledTimes(2);
  });

  it('loss → missions shows no interstitial and goes straight to missions', async () => {
    const { game, ads, overlay, missionScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'loss');
    await flushAsync();

    overlay.actions.onMissions();
    await flushAsync();

    expect(ads.showInterstitial).not.toHaveBeenCalled();
    expect(missionScreen.show).toHaveBeenCalledTimes(2);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('draw → upgrades shows no interstitial and opens upgrades directly', async () => {
    const { game, ads, overlay, missionScreen, upgradeScreen } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);
    finishDuelWithOutcome(game, 'draw');
    await flushAsync();

    overlay.actions.onUpgrades();
    await flushAsync();

    expect(ads.showInterstitial).not.toHaveBeenCalled();
    expect(upgradeScreen.show).toHaveBeenCalledTimes(1);
  });

  it('leaving a paused duel for missions shows no interstitial', async () => {
    const { game, ads, overlay, missionScreen, hud } = createHarness();
    game.start();
    missionScreen.actions.onStart(MISSION_ID);

    hud.onPause();
    expect(overlay.showPause).toHaveBeenCalledTimes(1);

    overlay.actions.onMissions();
    await flushAsync();

    expect(ads.showInterstitial).not.toHaveBeenCalled();
    expect(missionScreen.show).toHaveBeenCalledTimes(2);
    expect(ads.showBanner).toHaveBeenCalledTimes(2);
  });

  it('dispose hides the banner', () => {
    const { game, ads } = createHarness();
    game.start();

    game.dispose();

    expect(ads.hideBanner).toHaveBeenCalledTimes(1);
  });

  it('applies radio and cassette levels to the actual AI tuning', () => {
    const harness = createHarness({ radioMayak: 3, hitCassette: 2 });
    const internals = startActiveDuel(harness);
    const mission = MISSIONS[0]!;

    expect(internals.ai?.tuning.minIntervalSeconds).toBeCloseTo(
      mission.ai.minIntervalSeconds * 1.24,
      10,
    );
    expect(internals.ai?.tuning.maxIntervalSeconds).toBeCloseTo(
      mission.ai.maxIntervalSeconds * 1.24,
      10,
    );
    expect(internals.ai?.tuning.aimErrorMeters).toBeCloseTo(
      mission.ai.aimErrorMeters * 1.2,
      10,
    );
  });

  it('uses upgraded zone scores for both participants in the live duel state', () => {
    const harness = createHarness({
      warmHat: 3,
      grandmaScarf: 2,
      woolSocks: 1,
      thermosCocoa: 3,
    });
    const internals = startActiveDuel(harness);

    internals.resolveHit('ai', createHit('head'));
    internals.resolveHit('ai', createHit('body'));
    internals.resolveHit('ai', createHit('legs'));
    internals.resolveHit('player', createHit('body'));

    expect(internals.state?.getSnapshot().aiScore).toBe(46);
    expect(internals.state?.getSnapshot().playerScore).toBe(26);
  });

  it('scales only the player snowball and uses its upgraded radius for collisions', () => {
    const harness = createHarness({ snowballMaker: 3 });
    const internals = startActiveDuel(harness);
    const command: ThrowCommand = {
      origin: { x: 0, y: 2, z: 0 },
      velocity: { x: 1, y: 0, z: 0 },
    };

    expect(internals.spawnProjectile('player', command)).toBe(true);
    expect(internals.spawnProjectile('ai', command)).toBe(true);
    const playerProjectile = internals.activeProjectiles[0]!;
    const aiProjectile = internals.activeProjectiles[1]!;
    const radiusBonus = getPlayerModifiers({ snowballMaker: 3 }).snowballRadiusBonus;
    expect(playerProjectile.view.setRadiusMultiplier).toHaveBeenCalledWith(
      (BALANCE.snowballRadius + radiusBonus) / BALANCE.snowballRadius,
    );
    expect(aiProjectile.view.setRadiusMultiplier).toHaveBeenCalledWith(1);

    internals.opponentZones = [
      {
        kind: 'head',
        shape: 'circle',
        center: { x: 0.3, y: 2, z: 0 },
        radius: 0,
      },
    ];
    expect(internals.stepProjectile(playerProjectile, 0.1)).toBe('hit');
    expect(internals.state?.getSnapshot().playerScore).toBe(30);
  });

  it('keeps the same collision as a miss without the snowball maker', () => {
    const harness = createHarness();
    const internals = startActiveDuel(harness);
    const command: ThrowCommand = {
      origin: { x: 0, y: 2, z: 0 },
      velocity: { x: 1, y: 0, z: 0 },
    };

    expect(internals.spawnProjectile('player', command)).toBe(true);
    const projectile = internals.activeProjectiles[0]!;
    internals.opponentZones = [
      {
        kind: 'head',
        shape: 'circle',
        center: { x: 0.3, y: 2, z: 0 },
        radius: 0,
      },
    ];
    expect(internals.stepProjectile(projectile, 0.1)).toBeNull();
    expect(internals.state?.getSnapshot().playerScore).toBe(0);
  });

  it('uses the upgraded snowball radius for ground contact', () => {
    const harness = createHarness({ snowballMaker: 3 });
    const internals = startActiveDuel(harness);
    const radius = BALANCE.snowballRadius +
      getPlayerModifiers({ snowballMaker: 3 }).snowballRadiusBonus;
    const previous = { x: 0, y: 0.27, z: 0 };
    const next = { x: 0, y: 0.15, z: 0 };

    expect(internals.getGroundContactTime(previous, next, radius)).toBeCloseTo(
      (previous.y - radius) / (previous.y - next.y),
      10,
    );
    expect(
      internals.getGroundContactTime(previous, next, BALANCE.snowballRadius),
    ).toBeNull();
  });
});
