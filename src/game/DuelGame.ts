import {
  AI_THROW_ORIGIN,
  BALANCE,
  OPPONENT_POSITION,
  PLAYER_POSITION,
  PLAYER_THROW_ORIGIN,
} from './config/balance';
import { PREFERS_REDUCED_MOTION_QUERY, WinterScene } from './WinterScene';
import { AudioManager } from './audio/AudioManager';
import { createThrowCommand, positionAt, sampleTrajectory } from './simulation/Ballistics';
import { findSweptHit } from './simulation/HitZones';
import { DuelState } from './simulation/DuelState';
import { AiController } from './simulation/AiController';
import { ThrowInputController } from './input/ThrowInputController';
import { ActorView } from './view/ActorView';
import { SnowballView } from './view/SnowballView';
import { TrajectoryView } from './view/TrajectoryView';
import { HitEffectView } from './view/HitEffectView';
import { AimHud } from '../ui/AimHud';
import { ThrowTutorial } from '../ui/ThrowTutorial';
import { DuelHud } from '../ui/DuelHud';
import { DuelOverlay } from '../ui/DuelOverlay';
import { MissionScreen } from '../ui/MissionScreen';
import { PALETTE } from './palette';
import { MISSIONS } from './config/missions';
import { getHitScore, getPlayerModifiers } from './config/upgrades';
import type { Progression } from './progression/Progression';
import { UpgradeScreen } from '../ui/UpgradeScreen';
import type { MissionDefinition } from './config/missions';
import type { PlayerModifiers, UpgradeId } from './config/upgrades';
import type { GestureState } from './input/ThrowGesture';
import type {
  HitResult,
  HitZone,
  Participant,
  ThrowCommand,
  ThrowParameters,
  Vec3,
} from './types';
import type { DuelSnapshot } from './simulation/DuelState';
import type { GamePlatform } from '../platform/Platform';

type GameServices = Pick<
  GamePlatform,
  'share' | 'showInterstitial' | 'prepareInterstitial' | 'showBanner' | 'hideBanner'
>;

export type DuelStatusKind = 'ready' | 'busy' | 'paused' | 'result' | 'error';

interface ActiveProjectile {
  id: number;
  owner: Participant;
  command: ThrowCommand;
  elapsedSeconds: number;
  view: SnowballView;
}

const ACCELERATION: Vec3 = { x: 0, y: -BALANCE.gravity, z: 0 };
const READY_MESSAGE = 'Потяните и отпустите';
const ZONE_LABELS = {
  head: 'Голова',
  body: 'Туловище',
  legs: 'Ноги',
} as const;

const NO_SERVICES: GameServices = {
  share: () => Promise.resolve(false),
  showInterstitial: () => Promise.resolve(false),
  prepareInterstitial: () => Promise.resolve(false),
  showBanner: () => Promise.resolve(false),
  hideBanner: () => Promise.resolve(false),
};

export class DuelGame {
  private readonly winter: WinterScene;
  private readonly audio: AudioManager;
  private readonly hitEffect: HitEffectView;
  private readonly reducedMotionQuery: MediaQueryList;
  private readonly input: ThrowInputController;
  private readonly trajectory: TrajectoryView;
  private readonly aimHud: AimHud;
  private readonly tutorial: ThrowTutorial;
  private readonly hud: DuelHud;
  private readonly overlay: DuelOverlay;
  private readonly missionScreen: MissionScreen;
  private readonly upgradeScreen: UpgradeScreen;
  private readonly progression: Progression;
  private readonly player: ActorView;
  private readonly opponent: ActorView;
  private readonly snowballPool: SnowballView[];
  private readonly playerZones: HitZone[];
  private readonly opponentZones: HitZone[];
  private readonly onStatus: (message: string, kind: DuelStatusKind) => void;
  private readonly onAudioChange: (enabled: boolean) => void;
  private readonly services: GameServices;

  private state: DuelState | null = null;
  private ai: AiController | null = null;
  private currentMission: MissionDefinition = MISSIONS[0]!;
  private currentDuelId: string | null = null;
  private activeProjectiles: ActiveProjectile[] = [];
  private playerModifiers: PlayerModifiers = getPlayerModifiers({});
  private playerCooldownRemaining = 0;
  private hasPlayerThrown = false;
  private gestureActive = false;
  private accumulatorSeconds = 0;
  private nextProjectileId = 1;
  private attempt = 0;
  private mode: 'mission' | 'duel' | 'upgrades' = 'mission';
  private externalPaused = false;
  private userPaused = false;
  private resultShown = false;
  private resultAdPending = false;
  private shareRequest: object | null = null;
  private pauseAdPending = false;
  private interstitialPreloadInFlight = false;
  private disposed = false;
  private lastStatus = '';
  private lastStatusKind: DuelStatusKind = 'ready';

  constructor(
    container: HTMLElement,
    onStatus: (message: string, kind: DuelStatusKind) => void,
    progression: Progression,
    onAudioChange: (enabled: boolean) => void = () => undefined,
    services: GameServices = NO_SERVICES,
  ) {
    this.onStatus = onStatus;
    this.onAudioChange = onAudioChange;
    this.services = services;
    this.progression = progression;
    const winter = new WinterScene(container);
    let input: ThrowInputController | undefined;
    let aimHud: AimHud | undefined;
    let tutorial: ThrowTutorial | undefined;
    let hud: DuelHud | undefined;
    let overlay: DuelOverlay | undefined;
    let missionScreen: MissionScreen | undefined;
    let upgradeScreen: UpgradeScreen | undefined;
    let audio: AudioManager | undefined;

    try {
      const player = new ActorView(PLAYER_POSITION, PALETTE.warmRed, 1);
      const opponent = new ActorView(OPPONENT_POSITION, PALETTE.warmGold, -1);
      const trajectory = new TrajectoryView();
      const snowballPool: SnowballView[] = [];

      winter.addObject(player.object);
      winter.addObject(opponent.object);
      winter.addObject(trajectory.object);
      trajectory.setVisible(false);

      for (let index = 0; index < BALANCE.snowballPoolSize; index += 1) {
        const snowball = new SnowballView();
        snowball.setVisible(false);
        snowballPool.push(snowball);
        winter.addObject(snowball.object);
      }

      const reducedMotionQuery = window.matchMedia(PREFERS_REDUCED_MOTION_QUERY);
      const hitEffect = new HitEffectView({ reducedMotion: reducedMotionQuery.matches });
      winter.addObject(hitEffect.object);
      audio = new AudioManager(progression.getSnapshot().settings);

      aimHud = new AimHud(container);
      tutorial = new ThrowTutorial(container);
      hud = new DuelHud(container, this.handlePause);
      overlay = new DuelOverlay(container, {
        onResume: this.handleResume,
        onRestart: this.handleRestart,
        onMissions: this.handleMissions,
        onUpgrades: this.handleUpgrades,
        onShare: this.handleShare,
      });
      missionScreen = new MissionScreen(container, {
        onStart: this.handleStart,
        onUpgrades: this.handleUpgrades,
      });
      upgradeScreen = new UpgradeScreen(container, {
        onBuy: this.handleBuy,
        onBack: this.handleMissions,
      });
      input = new ThrowInputController(container, {
        onGesture: this.handleGesture,
        onThrow: this.handleThrow,
      });

      this.winter = winter;
      this.audio = audio;
      this.hitEffect = hitEffect;
      this.reducedMotionQuery = reducedMotionQuery;
      this.input = input;
      this.trajectory = trajectory;
      this.aimHud = aimHud;
      this.tutorial = tutorial;
      this.hud = hud;
      this.overlay = overlay;
      this.missionScreen = missionScreen;
      this.upgradeScreen = upgradeScreen;
      this.player = player;
      this.opponent = opponent;
      this.snowballPool = snowballPool;
      this.playerZones = player.getHitZones();
      this.opponentZones = opponent.getHitZones();
      winter.setFrameUpdate(this.handleFrame);
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', this.handleReducedMotionChange);
      } else {
        reducedMotionQuery.addListener(this.handleReducedMotionChange);
      }
    } catch (error) {
      input?.dispose();
      aimHud?.dispose();
      tutorial?.dispose();
      hud?.dispose();
      overlay?.dispose();
      missionScreen?.dispose();
      upgradeScreen?.dispose();
      void audio?.dispose();
      winter.setFrameUpdate(null);
      winter.dispose();
      throw error;
    }
  }

  start(): void {
    if (this.disposed) {
      return;
    }

    this.requestInterstitialPreload();
    this.winter.start();
    this.showMission();
  }

  isAudioEnabled(): boolean {
    return this.audio.isEnabled();
  }

  unlockAudio(): void {
    if (!this.disposed) {
      void this.audio.unlock();
    }
  }

  playUiClick(): void {
    if (!this.disposed) {
      this.audio.playClick();
    }
  }

  toggleAudio(): boolean {
    const enabled = !this.audio.isEnabled();
    this.audio.setSoundEnabled(enabled);
    this.audio.setMusicEnabled(enabled);
    void this.progression.setAudioEnabled(enabled).then((persisted) => {
      if (!persisted && !this.disposed) {
        this.emitStatus('Настройка звука не сохранена', 'error');
      }
    });
    return enabled;
  }

  setPaused(paused: boolean): void {
    if (this.disposed) {
      return;
    }

    this.externalPaused = paused;
    this.updatePausedState();
    if (!this.isPaused() && this.canAcceptThrow()) {
      this.emitStatus(READY_MESSAGE, 'ready');
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.shareRequest = null;
    if (typeof this.reducedMotionQuery.removeEventListener === 'function') {
      this.reducedMotionQuery.removeEventListener('change', this.handleReducedMotionChange);
    } else {
      this.reducedMotionQuery.removeListener(this.handleReducedMotionChange);
    }
    this.input.dispose();
    this.aimHud.dispose();
    this.tutorial.dispose();
    this.hud.dispose();
    this.overlay.dispose();
    this.missionScreen.dispose();
    this.upgradeScreen.dispose();
    this.audio.setBackgroundActive(false);
    void this.services.hideBanner();
    void this.audio.dispose();
    this.hitEffect.reset();
    this.winter.setFrameUpdate(null);
    this.winter.dispose();
    this.activeProjectiles = [];
    this.state = null;
    this.ai = null;
  }

  private readonly handleStart = (missionId: string): void => {
    if (this.disposed || this.mode !== 'mission') {
      return;
    }
    this.startMission(missionId);
  };

  private startMission(missionId: string): void {
    const mission = MISSIONS.find((candidate) => candidate.id === missionId);
    if (!mission || !this.progression.isMissionUnlocked(missionId)) {
      return;
    }

    this.audio.setBackgroundActive(false);
    void this.services.hideBanner();
    this.winter.setEnvironment(mission.environment);
    this.currentMission = mission;
    this.currentDuelId = this.createDuelId(mission.id);
    this.playerModifiers = getPlayerModifiers(this.progression.getSnapshot().upgradeLevels);
    this.attempt += 1;
    this.state = new DuelState(mission.durationSeconds);
    this.ai = new AiController(BALANCE.aiSeed + mission.seedOffset + this.attempt, {
      minIntervalSeconds: mission.ai.minIntervalSeconds * this.playerModifiers.aiIntervalMultiplier,
      maxIntervalSeconds: mission.ai.maxIntervalSeconds * this.playerModifiers.aiIntervalMultiplier,
      aimErrorMeters: mission.ai.aimErrorMeters * this.playerModifiers.aiAimErrorMultiplier,
    });
    this.mode = 'duel';
    this.audio.setBackgroundActive(true);
    this.resultShown = false;
    this.shareRequest = null;
    this.userPaused = false;
    this.gestureActive = false;
    this.playerCooldownRemaining = 0;
    this.accumulatorSeconds = 0;
    this.clearProjectiles();
    this.player.reset();
    this.opponent.reset();
    this.hitEffect.reset();
    this.missionScreen.hide();
    this.upgradeScreen.hide();
    this.overlay.setSharePending(false);
    this.overlay.setResultActionsEnabled(true);
    this.overlay.hide();
    this.hud.setVisible(true);
    this.hud.update(this.state.getSnapshot());
    this.trajectory.setVisible(false);
    this.aimHud.hide();
    this.emitStatus('Приготовьтесь…', 'busy');
    this.updatePausedState();
  }

  private readonly handleRestart = (): void => {
    if (this.resultAdPending) {
      return;
    }
    if (this.shouldShowResultAd()) {
      this.startResultAdTransition('restart');
      return;
    }
    if (this.resultShown || this.userPaused) {
      this.startMission(this.currentMission.id);
    }
  };

  private readonly handleMissions = (): void => {
    if (this.shouldShowResultAd()) {
      this.startResultAdTransition('missions');
      return;
    }
    if (this.shouldShowPauseAd()) {
      this.startPauseAdTransition('missions');
      return;
    }
    this.showMission();
  };

  private readonly handleUpgrades = (): void => {
    if (this.shouldShowResultAd()) {
      this.startResultAdTransition('upgrades');
      return;
    }
    this.showUpgrades();
  };

  private readonly handleShare = (): void => {
    if (
      this.disposed ||
      this.resultAdPending ||
      this.shareRequest !== null ||
      !this.shouldShowResultAd()
    ) {
      return;
    }

    const request = {};
    this.shareRequest = request;
    this.overlay.setSharePending(true);
    let shared: Promise<boolean>;
    try {
      shared = Promise.resolve(this.services.share());
    } catch {
      shared = Promise.resolve(false);
    }
    void shared.catch(() => false).then((succeeded) => {
      if (this.shareRequest !== request) {
        return;
      }
      this.shareRequest = null;
      if (this.disposed || !this.shouldShowResultAd()) {
        return;
      }
      this.overlay.setSharePending(false);
      if (!succeeded) {
        this.emitStatus('Не удалось поделиться', 'error');
      }
    });
  };

  private shouldShowResultAd(): boolean {
    if (this.disposed || this.mode !== 'duel' || !this.resultShown) {
      return false;
    }
    const snapshot = this.state?.getSnapshot();
    return snapshot?.outcome === 'win';
  }

  private shouldShowPauseAd(): boolean {
    return !this.disposed && this.mode === 'duel' && this.userPaused && !this.resultShown;
  }

  private startResultAdTransition(target: 'restart' | 'missions' | 'upgrades'): void {
    if (this.resultAdPending) {
      return;
    }

    this.resultAdPending = true;
    this.overlay.setResultActionsEnabled(false);
    this.runInterstitialTransition(() => {
      this.resultAdPending = false;
      if (this.disposed || this.mode !== 'duel' || !this.resultShown) {
        return;
      }
      if (target === 'restart') {
        this.startMission(this.currentMission.id);
        return;
      }
      if (target === 'missions') {
        this.showMission();
        return;
      }
      this.showUpgrades();
    });
  }

  private startPauseAdTransition(target: 'resume' | 'missions'): void {
    if (this.pauseAdPending) {
      return;
    }

    this.pauseAdPending = true;
    this.overlay.setPauseActionsEnabled(false);
    this.runInterstitialTransition(() => {
      this.pauseAdPending = false;
      this.overlay.setPauseActionsEnabled(true);
      if (target === 'resume') {
        if (!this.disposed && this.userPaused) {
          this.resumeDuel();
        }
        return;
      }
      if (!this.shouldShowPauseAd()) {
        return;
      }
      this.showMission();
    });
  }

  private runInterstitialTransition(after: () => void): void {
    let shown: Promise<boolean>;
    try {
      shown = Promise.resolve(this.services.showInterstitial());
    } catch {
      shown = Promise.resolve(false);
    }
    void shown.catch(() => false).then(() => {
      this.requestInterstitialPreload();
      after();
    });
  }

  private requestInterstitialPreload(): void {
    if (this.disposed || this.interstitialPreloadInFlight) {
      return;
    }

    this.interstitialPreloadInFlight = true;
    let prepared: Promise<boolean>;
    try {
      prepared = Promise.resolve(this.services.prepareInterstitial());
    } catch {
      prepared = Promise.resolve(false);
    }
    void prepared.then(
      () => {
        this.interstitialPreloadInFlight = false;
      },
      () => {
        this.interstitialPreloadInFlight = false;
      },
    );
  }

  private showUpgrades(): void {
    if (
      this.disposed ||
      this.mode === 'upgrades' ||
      (this.mode === 'duel' && !this.resultShown)
    ) {
      return;
    }

    this.mode = 'upgrades';
    this.audio.setBackgroundActive(false);
    this.input.setEnabled(false);
    this.trajectory.setVisible(false);
    this.aimHud.hide();
    this.missionScreen.hide();
    this.overlay.hide();
    this.hud.setVisible(false);
    this.upgradeScreen.show(
      this.progression.getUpgradeViews(),
      this.progression.getSnapshot().rewardPoints,
    );
    void this.services.showBanner();
    const issue = this.getPersistenceIssue();
    this.emitStatus(
      issue === 'load'
        ? 'Не удалось загрузить сохранение'
        : issue === 'write'
          ? 'Есть несохранённые изменения'
          : 'Магазин улучшений',
      issue ? 'error' : 'ready',
    );
    this.updatePausedState();
    void this.retryPersistence();
  };

  private readonly handleBuy = async (upgradeId: UpgradeId): Promise<void> => {
    if (this.disposed || this.mode !== 'upgrades') {
      return;
    }

    this.upgradeScreen.setBusy(true);
    try {
      const result = await this.progression.purchase(upgradeId);
      if (this.disposed || this.mode !== 'upgrades') {
        return;
      }

      this.playerModifiers = getPlayerModifiers(this.progression.getSnapshot().upgradeLevels);
      this.upgradeScreen.show(
        this.progression.getUpgradeViews(),
        this.progression.getSnapshot().rewardPoints,
      );

      if (result.ok) {
        this.emitStatus(
          result.persisted ? 'Улучшение куплено' : 'Куплено, но не сохранено',
          result.persisted ? 'ready' : 'error',
        );
      } else if (result.reason === 'load-failed') {
        this.emitStatus('Не удалось загрузить сохранение', 'error');
      } else {
        this.emitStatus('Покупка сейчас недоступна', 'ready');
      }
    } finally {
      if (!this.disposed && this.mode === 'upgrades') {
        this.upgradeScreen.setBusy(false);
      }
    }
  };

  private readonly handlePause = (): void => {
    if (
      this.disposed ||
      this.mode !== 'duel' ||
      !this.state ||
      this.state.getSnapshot().phase === 'result' ||
      this.userPaused
    ) {
      return;
    }

    this.userPaused = true;
    this.input.setEnabled(false);
    this.overlay.showPause();
    this.emitStatus('Пауза', 'paused');
    this.updatePausedState();
  };

  private readonly handleResume = (): void => {
    if (this.disposed || !this.userPaused || this.pauseAdPending) {
      return;
    }

    this.startPauseAdTransition('resume');
  };

  private resumeDuel(): void {
    this.userPaused = false;
    this.overlay.hide();
    const canThrow = this.canAcceptThrow();
    const phase = this.state?.getSnapshot().phase;
    const message = canThrow
      ? READY_MESSAGE
      : phase === 'playing'
        ? 'Снежок готовится…'
        : phase === 'finishing'
          ? 'Завершаем полёт снежков…'
          : 'Приготовьтесь…';
    this.emitStatus(message, canThrow ? 'ready' : 'busy');
    this.updatePausedState();
  }

  private readonly handleGesture = (state: GestureState | null): void => {
    this.aimHud.hide();
    this.trajectory.setVisible(false);
    this.gestureActive = state !== null;
    this.updateTutorialVisibility();

    if (this.disposed || this.isPaused()) {
      return;
    }

    if (!state) {
      if (this.canAcceptThrow()) {
        this.emitStatus(READY_MESSAGE, 'ready');
      }
      return;
    }

    if (!this.canAcceptThrow()) {
      return;
    }

    const command = this.createPlayerCommand(state.parameters);
    const points = sampleTrajectory(
      command,
      BALANCE.trajectoryDurationSeconds + this.playerModifiers.trajectoryDurationBonus,
    );
    this.trajectory.setPoints(points);
    this.trajectory.setVisible(points.length > 1);
    this.aimHud.update(state);
    this.emitStatus('Отпустите, чтобы бросить', 'ready');
  };

  private readonly handleThrow = (parameters: ThrowParameters): void => {
    if (!this.canAcceptThrow()) {
      return;
    }

    const command = this.createPlayerCommand(parameters);
    if (!this.spawnProjectile('player', command)) {
      return;
    }

    this.hasPlayerThrown = true;
    this.gestureActive = false;
    this.updateTutorialVisibility();
    this.playerCooldownRemaining =
      BALANCE.throwCooldownSeconds * this.playerModifiers.cooldownMultiplier;
    this.player.playThrow();
    this.trajectory.setVisible(false);
    this.aimHud.hide();
    this.input.setEnabled(false);
    this.emitStatus('Снежок летит…', 'busy');
  };

  private readonly handleFrame = (deltaSeconds: number): void => {
    if (this.disposed || this.isPaused() || this.mode !== 'duel') {
      return;
    }

    this.accumulatorSeconds += deltaSeconds;
    let steps = 0;

    while (
      this.accumulatorSeconds >= BALANCE.fixedStepSeconds &&
      steps < BALANCE.maxSimulationStepsPerFrame
    ) {
      this.step(BALANCE.fixedStepSeconds);
      this.accumulatorSeconds -= BALANCE.fixedStepSeconds;
      steps += 1;
    }

    if (steps === BALANCE.maxSimulationStepsPerFrame) {
      this.accumulatorSeconds = Math.min(this.accumulatorSeconds, BALANCE.fixedStepSeconds);
    }
  };

  private step(deltaSeconds: number): void {
    if (!this.state || this.resultShown) {
      return;
    }

    const previousPhase = this.state.getSnapshot().phase;
    this.state.step(deltaSeconds, this.activeProjectiles.length);
    if (
      previousPhase === 'countdown' &&
      this.state.canThrow() &&
      this.playerCooldownRemaining <= 0
    ) {
      this.emitStatus(READY_MESSAGE, 'ready');
    }
    const wasCoolingDown = this.playerCooldownRemaining > 0;
    this.playerCooldownRemaining = Math.max(0, this.playerCooldownRemaining - deltaSeconds);

    if (this.state.canThrow() && this.ai) {
      const command = this.ai.update(deltaSeconds, {
        canThrow: this.activeProjectiles.length < this.snowballPool.length,
        origin: AI_THROW_ORIGIN,
        targetZones: this.playerZones,
      });
      if (command && this.spawnProjectile('ai', command)) {
        this.opponent.playThrow();
      }
    }

    this.stepProjectiles(deltaSeconds);
    this.player.update(deltaSeconds);
    this.opponent.update(deltaSeconds);
    this.hitEffect.update(deltaSeconds);

    const snapshot = this.state.getSnapshot();
    this.hud.update(snapshot);
    this.updateTutorialVisibility();

    if (snapshot.phase === 'result') {
      this.showResult(snapshot);
      return;
    }

    if (wasCoolingDown && this.playerCooldownRemaining === 0 && snapshot.phase === 'playing') {
      this.emitStatus(READY_MESSAGE, 'ready');
    }

    if (snapshot.phase === 'finishing') {
      this.emitStatus('Завершаем полёт снежков…', 'busy');
    }

    this.input.setEnabled(this.canAcceptThrow());
  }

  private stepProjectiles(deltaSeconds: number): void {
    for (const projectile of [...this.activeProjectiles]) {
      const outcome = this.stepProjectile(projectile, deltaSeconds);
      if (outcome) {
        projectile.view.setVisible(false);
        this.activeProjectiles = this.activeProjectiles.filter((entry) => entry.id !== projectile.id);
      }
    }
  }

  private stepProjectile(projectile: ActiveProjectile, deltaSeconds: number): 'hit' | 'miss' | null {
    const previous = positionAt(
      projectile.command.origin,
      projectile.command.velocity,
      ACCELERATION,
      projectile.elapsedSeconds,
    );
    projectile.elapsedSeconds = Math.min(
      BALANCE.maxFlightSeconds,
      projectile.elapsedSeconds + deltaSeconds,
    );
    const next = positionAt(
      projectile.command.origin,
      projectile.command.velocity,
      ACCELERATION,
      projectile.elapsedSeconds,
    );

    const zones = projectile.owner === 'player' ? this.opponentZones : this.playerZones;
    const snowballRadius = this.getSnowballRadius(projectile.owner);
    const hit = findSweptHit(previous, next, snowballRadius, zones);
    const groundTime = this.getGroundContactTime(previous, next, snowballRadius);

    if (hit && (groundTime === null || hit.time <= groundTime)) {
      this.resolveHit(projectile.owner, hit);
      return 'hit';
    }

    if (groundTime !== null) {
      this.resolveMiss(projectile.owner);
      return 'miss';
    }

    if (
      next.x < BALANCE.arenaMinX ||
      next.x > BALANCE.arenaMaxX ||
      next.y > BALANCE.arenaMaxY ||
      projectile.elapsedSeconds >= BALANCE.maxFlightSeconds
    ) {
      this.resolveMiss(projectile.owner);
      return 'miss';
    }

    projectile.view.setPosition(next);
    return null;
  }

  private resolveHit(owner: Participant, hit: HitResult): void {
    if (!this.state) {
      return;
    }

    const points = getHitScore(owner, hit.kind, this.playerModifiers);
    this.state.addScore(owner, points);
    this.audio.playSnowballHit();
    this.hitEffect.play(hit.position);
    if (owner === 'player') {
      this.opponent.playHit();
      this.emitStatus(
        `${ZONE_LABELS[hit.kind]}: +${points} баллов`,
        this.canAcceptThrow() ? 'ready' : 'busy',
      );
    } else {
      this.player.playHit();
      this.emitStatus(
        `Соперник: +${points} баллов`,
        this.canAcceptThrow() ? 'ready' : 'busy',
      );
    }
  }

  private resolveMiss(owner: Participant): void {
    if (owner === 'player') {
      this.emitStatus(
        'Промах. Измените силу или угол',
        this.canAcceptThrow() ? 'ready' : 'busy',
      );
    }
  }

  private spawnProjectile(owner: Participant, command: ThrowCommand): boolean {
    const view = this.snowballPool.find(
      (candidate) => !this.activeProjectiles.some((projectile) => projectile.view === candidate),
    );
    if (!view) {
      return false;
    }

    view.setPosition(command.origin);
    view.setRadiusMultiplier(this.getSnowballRadius(owner) / BALANCE.snowballRadius);
    view.setVisible(true);
    this.activeProjectiles.push({
      id: this.nextProjectileId,
      owner,
      command,
      elapsedSeconds: 0,
      view,
    });
    this.nextProjectileId += 1;
    return true;
  }

  private showMission(): void {
    if (this.disposed) {
      return;
    }

    this.mode = 'mission';
    this.audio.setBackgroundActive(false);
    this.state = null;
    this.ai = null;
    this.currentDuelId = null;
    this.userPaused = false;
    this.resultShown = false;
    this.resultAdPending = false;
    this.clearProjectiles();
    this.player.reset();
    this.opponent.reset();
    this.hitEffect.reset();
    this.input.setEnabled(false);
    this.trajectory.setVisible(false);
    this.aimHud.hide();
    this.hud.setVisible(false);
    this.overlay.hide();
    this.upgradeScreen.hide();
    this.missionScreen.show(
      this.progression.getMissionViews(),
      this.progression.getSnapshot().rewardPoints,
    );
    void this.services.showBanner();
    const issue = this.getPersistenceIssue();
    this.emitStatus(
      issue === 'load'
        ? 'Не удалось загрузить сохранение'
        : issue === 'write'
          ? 'Есть несохранённые изменения'
          : 'Выберите миссию',
      issue ? 'error' : 'ready',
    );
    this.updatePausedState();
    void this.retryPersistence();
  }

  private showResult(snapshot: DuelSnapshot): void {
    if (this.resultShown) {
      return;
    }

    this.resultShown = true;
    this.audio.setBackgroundActive(false);
    this.input.setEnabled(false);
    this.trajectory.setVisible(false);
    this.aimHud.hide();
    this.updateTutorialVisibility();
    this.clearProjectiles();
    this.overlay.showResult(snapshot);
    this.emitStatus('Дуэль завершена', 'result');
    void this.presentResult(snapshot);
  }

  private async presentResult(snapshot: DuelSnapshot): Promise<void> {
    const duelId = this.currentDuelId;
    if (!duelId) {
      return;
    }

    const result = await this.progression.completeDuel({
      duelId,
      missionId: this.currentMission.id,
      playerScore: snapshot.playerScore,
      aiScore: snapshot.aiScore,
    });

    if (
      this.disposed ||
      this.mode !== 'duel' ||
      !this.resultShown ||
      this.currentDuelId !== duelId
    ) {
      return;
    }

    this.overlay.showResult(snapshot, {
      earned: result.reward,
      balance: result.balance,
      persisted: result.persisted,
    });
    if (!result.persisted) {
      this.emitStatus('Результат не сохранён', 'error');
    }
  }

  private clearProjectiles(): void {
    this.activeProjectiles = [];
    for (const view of this.snowballPool) {
      view.setVisible(false);
    }
  }

  private updatePausedState(): void {
    const paused = this.isPaused();
    this.input.setEnabled(!paused && this.canAcceptThrow());
    this.audio.setPaused(paused);
    this.winter.setPaused(paused);
    this.updateTutorialVisibility();
  }

  private updateTutorialVisibility(): void {
    if (!this.hasPlayerThrown && !this.gestureActive && this.canAcceptThrow()) {
      this.tutorial.show();
    } else {
      this.tutorial.hide();
    }
  }

  private isPaused(): boolean {
    return this.externalPaused || this.userPaused;
  }

  private createDuelId(missionId: string): string {
    const uuid = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return `${missionId}:${this.attempt + 1}:${uuid}`;
  }

  private createPlayerCommand(parameters: ThrowParameters): ThrowCommand {
    return createThrowCommand(
      PLAYER_THROW_ORIGIN,
      parameters,
      this.playerModifiers.maxSpeedBonus,
    );
  }

  private canAcceptThrow(): boolean {
    return (
      !this.disposed &&
      !this.isPaused() &&
      this.mode === 'duel' &&
      this.state?.canThrow() === true &&
      this.playerCooldownRemaining <= 0 &&
      this.activeProjectiles.length < this.snowballPool.length
    );
  }

  private getSnowballRadius(owner: Participant): number {
    return BALANCE.snowballRadius +
      (owner === 'player' ? this.playerModifiers.snowballRadiusBonus : 0);
  }

  private getGroundContactTime(previous: Vec3, next: Vec3, snowballRadius: number): number | null {
    const previousClearance = previous.y - snowballRadius;
    const nextClearance = next.y - snowballRadius;

    if (previousClearance >= 0 && nextClearance <= 0 && previousClearance !== nextClearance) {
      return previousClearance / (previousClearance - nextClearance);
    }

    return null;
  }

  private getPersistenceIssue(): 'load' | 'write' | null {
    if (this.progression.hasLoadFailure()) {
      return 'load';
    }
    return this.progression.hasUnsavedChanges() ? 'write' : null;
  }

  private async retryPersistence(): Promise<void> {
    const loadFailed = this.progression.hasLoadFailure();
    if (this.disposed || (!loadFailed && !this.progression.hasUnsavedChanges())) {
      return;
    }

    const recovered = loadFailed
      ? await this.progression.retryLoad()
      : await this.progression.retrySave();
    if (!recovered || this.disposed) {
      return;
    }

    const issue = this.getPersistenceIssue();
    if (issue) {
      this.emitStatus(
        issue === 'load' ? 'Не удалось загрузить сохранение' : 'Есть несохранённые изменения',
        'error',
      );
      return;
    }

    if (loadFailed) {
      this.applyLoadedProgression();
    }

    if (this.mode === 'mission') {
      this.emitStatus('Выберите миссию', 'ready');
    } else if (this.mode === 'upgrades') {
      this.emitStatus(loadFailed ? 'Сохранение загружено' : 'Все изменения сохранены', 'ready');
    }
  }

  private applyLoadedProgression(): void {
    const snapshot = this.progression.getSnapshot();
    this.audio.setSoundEnabled(snapshot.settings.soundEnabled);
    this.audio.setMusicEnabled(snapshot.settings.musicEnabled);
    this.onAudioChange(this.audio.isEnabled());

    if (this.mode === 'mission') {
      this.missionScreen.show(this.progression.getMissionViews(), snapshot.rewardPoints);
    } else if (this.mode === 'upgrades') {
      this.playerModifiers = getPlayerModifiers(snapshot.upgradeLevels);
      this.upgradeScreen.show(this.progression.getUpgradeViews(), snapshot.rewardPoints);
    }
  }

  private readonly handleReducedMotionChange = (event: MediaQueryListEvent): void => {
    if (!this.disposed) {
      this.hitEffect.setReducedMotion(event.matches);
    }
  };

  private emitStatus(message: string, kind: DuelStatusKind): void {
    if (message !== this.lastStatus || kind !== this.lastStatusKind) {
      this.lastStatus = message;
      this.lastStatusKind = kind;
      this.onStatus(message, kind);
    }
  }
}
