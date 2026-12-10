import { SeededRandom } from '../simulation/Random';
import { AUDIO_ASSET_KINDS, AUDIO_CONFIG } from './config';
import type { AmbientAssetKind, AudioAssetKind, SfxAssetKind } from './config';

export interface AudioSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
}

type TimerHandle = ReturnType<typeof setTimeout>;

const AMBIENT_KINDS: readonly AmbientAssetKind[] = ['laugh', 'footsteps'];

function resolveAudioContextConstructor(): typeof AudioContext | null {
  const scope = globalThis as typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

export class AudioManager {
  private soundEnabled: boolean;
  private musicEnabled: boolean;
  private backgroundActive = false;
  private paused = false;
  private unlocked = false;
  private disposed = false;

  private context: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private readonly buffers = new Map<AudioAssetKind, AudioBuffer>();
  private loadPromise: Promise<void> | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private readonly activeSources = new Set<AudioBufferSourceNode>();
  private readonly ambientSources = new Set<AudioBufferSourceNode>();
  private readonly sfxSources = new Set<AudioBufferSourceNode>();
  private readonly clipGains = new Map<AudioBufferSourceNode, GainNode>();
  private readonly ambientTimers: Record<AmbientAssetKind, TimerHandle | null> = {
    laugh: null,
    footsteps: null,
  };
  private readonly random = new SeededRandom(AUDIO_CONFIG.randomSeed);

  constructor(settings: AudioSettings) {
    this.soundEnabled = Boolean(settings?.soundEnabled);
    this.musicEnabled = Boolean(settings?.musicEnabled);
  }

  unlock(): Promise<void> {
    if (this.disposed) {
      return Promise.resolve();
    }

    if (!this.context) {
      const ContextConstructor = resolveAudioContextConstructor();
      if (!ContextConstructor) {
        return Promise.resolve();
      }

      let context: AudioContext;
      try {
        context = new ContextConstructor();
      } catch {
        return Promise.resolve();
      }

      this.context = context;
      this.musicBus = this.createBus(context, this.musicEnabled ? AUDIO_CONFIG.mix.music : 0);
      this.ambientBus = this.createBus(context, this.musicEnabled ? 1 : 0);
      this.sfxBus = this.createBus(context, this.soundEnabled ? 1 : 0);
      context.onstatechange = this.handleContextStateChange;
    }

    const context = this.context;
    if (!this.loadPromise) {
      this.loadPromise = this.loadAssets(context);
    }

    return this.finishUnlock(context);
  }

  playClick(): void {
    this.playSfx('click');
  }

  playSnowballHit(): void {
    this.playSfx('hit');
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) {
      return;
    }

    this.paused = paused;
    const context = this.context;

    if (paused) {
      this.stopAmbient();
      if (context && context.state === 'running') {
        void context.suspend().catch(() => undefined);
      }
      return;
    }

    if (context && this.unlocked && context.state === 'suspended') {
      void context.resume().catch(() => undefined);
    }
    this.syncPlayback();
  }

  setSoundEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }

    this.soundEnabled = enabled;
    if (this.sfxBus) {
      this.sfxBus.gain.value = enabled ? 1 : 0;
    }
    if (!enabled) {
      this.stopSources(this.sfxSources);
    }
  }

  setMusicEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }

    this.musicEnabled = enabled;
    if (this.musicBus) {
      this.musicBus.gain.value = enabled ? AUDIO_CONFIG.mix.music : 0;
    }
    if (this.ambientBus) {
      this.ambientBus.gain.value = enabled ? 1 : 0;
    }

    if (enabled) {
      this.syncPlayback();
    } else {
      this.stopMusic();
      this.stopAmbient();
    }
  }

  setBackgroundActive(active: boolean): void {
    if (this.disposed) {
      return;
    }

    this.backgroundActive = active;
    if (active) {
      this.syncPlayback();
    } else {
      this.stopMusic();
      this.stopAmbient();
    }
  }

  isEnabled(): boolean {
    return this.soundEnabled || this.musicEnabled;
  }

  async dispose(): Promise<void> {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.unlocked = false;
    this.backgroundActive = false;
    this.stopAmbient();
    this.stopMusic();
    this.stopSources(this.sfxSources);
    this.stopSources(this.activeSources);
    this.buffers.clear();
    this.loadPromise = null;

    const context = this.context;
    this.context = null;
    if (context) {
      context.onstatechange = null;
    }
    for (const bus of [this.musicBus, this.ambientBus, this.sfxBus]) {
      try {
        bus?.disconnect();
      } catch {
        // Already disconnected nodes are safe to ignore during teardown.
      }
    }
    this.musicBus = null;
    this.ambientBus = null;
    this.sfxBus = null;

    if (context && context.state !== 'closed') {
      try {
        await context.close();
      } catch {
        // Closing an interrupted or already closed context must not reject.
      }
    }
  }

  private createBus(context: AudioContext, level: number): GainNode {
    const bus = context.createGain();
    bus.gain.value = level;
    bus.connect(context.destination);
    return bus;
  }

  private async finishUnlock(context: AudioContext): Promise<void> {
    if (this.disposed || this.context !== context) {
      return;
    }

    this.unlocked = true;
    if (this.paused && context.state === 'running') {
      void context.suspend().catch(() => undefined);
    } else if (!this.paused && context.state === 'suspended') {
      // Chrome keeps resume() pending until user activation; do not block asset loading on it.
      void context.resume().catch(() => undefined);
    }
    this.syncPlayback();

    await this.loadPromise;
    if (this.disposed || this.context !== context) {
      return;
    }

    this.syncPlayback();
  }

  private async loadAssets(context: AudioContext): Promise<void> {
    const fetcher = globalThis.fetch;
    if (typeof fetcher !== 'function') {
      return;
    }

    await Promise.all(
      AUDIO_ASSET_KINDS.map(async (kind) => {
        try {
          const response = await fetcher(AUDIO_CONFIG.assets[kind]);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          const data = await response.arrayBuffer();
          const buffer = await context.decodeAudioData(data);
          if (!this.disposed && this.context === context) {
            this.buffers.set(kind, buffer);
          }
        } catch (error) {
          console.warn(`[AudioManager] Unable to load audio asset "${kind}"`, error);
        }
      }),
    );
  }

  private syncPlayback(): void {
    if (
      this.disposed ||
      this.paused ||
      !this.backgroundActive ||
      !this.unlocked ||
      !this.context ||
      this.context.state !== 'running'
    ) {
      return;
    }

    if (!this.musicEnabled) {
      this.stopMusic();
      this.stopAmbient();
      return;
    }

    this.startMusic();
    for (const kind of AMBIENT_KINDS) {
      this.scheduleAmbient(kind);
    }
  }

  private startMusic(): void {
    if (
      this.disposed ||
      this.paused ||
      !this.backgroundActive ||
      !this.unlocked ||
      !this.musicEnabled ||
      this.musicSource ||
      !this.context ||
      !this.musicBus
    ) {
      return;
    }

    const buffer = this.buffers.get('music');
    if (!buffer) {
      return;
    }

    const source = this.startSource(buffer, this.musicBus, null, this.activeSources, true);
    if (!source) {
      return;
    }

    this.musicSource = source;
  }

  private stopMusic(): void {
    const source = this.musicSource;
    this.musicSource = null;
    if (source) {
      this.stopSource(source);
    }
  }

  private scheduleAmbient(kind: AmbientAssetKind): void {
    if (
      this.disposed ||
      this.paused ||
      !this.backgroundActive ||
      !this.unlocked ||
      !this.musicEnabled ||
      !this.context ||
      !this.ambientBus ||
      this.ambientTimers[kind] !== null ||
      !this.buffers.has(kind)
    ) {
      return;
    }

    const range = AUDIO_CONFIG.ambientIntervals[kind];
    const delayMs = this.random.range(range.minSeconds, range.maxSeconds) * 1000;
    this.ambientTimers[kind] = setTimeout(() => {
      this.ambientTimers[kind] = null;
      if (this.disposed || this.paused || !this.backgroundActive || !this.musicEnabled) {
        return;
      }
      this.playAmbient(kind);
      this.scheduleAmbient(kind);
    }, delayMs);
  }

  private playAmbient(kind: AmbientAssetKind): void {
    if (this.disposed || this.paused || !this.backgroundActive || !this.musicEnabled) {
      return;
    }

    const buffer = this.buffers.get(kind);
    if (!buffer || !this.context || !this.ambientBus) {
      return;
    }

    const source = this.startSource(
      buffer,
      this.ambientBus,
      AUDIO_CONFIG.mix[kind],
      this.ambientSources,
    );
    if (!source) {
      return;
    }
    this.activeSources.add(source);
  }

  private stopAmbient(): void {
    for (const kind of AMBIENT_KINDS) {
      const timer = this.ambientTimers[kind];
      if (timer !== null) {
        clearTimeout(timer);
        this.ambientTimers[kind] = null;
      }
    }
    this.stopSources(this.ambientSources);
  }

  private playSfx(kind: SfxAssetKind): void {
    if (this.disposed || this.paused || !this.soundEnabled) {
      return;
    }

    const buffer = this.buffers.get(kind);
    if (!buffer) {
      return;
    }

    if (this.unlocked && this.context?.state === 'suspended') {
      void this.context.resume().catch(() => undefined);
    }

    this.startSfx(kind, buffer);
  }

  private startSfx(kind: SfxAssetKind, buffer: AudioBuffer): void {
    if (!this.unlocked || !this.context || !this.sfxBus) {
      return;
    }

    const source = this.startSource(
      buffer,
      this.sfxBus,
      AUDIO_CONFIG.mix[kind],
      this.sfxSources,
    );
    if (!source) {
      return;
    }
    this.activeSources.add(source);
  }

  private startSource(
    buffer: AudioBuffer,
    destination: GainNode,
    level: number | null,
    group: Set<AudioBufferSourceNode>,
    loop = false,
  ): AudioBufferSourceNode | null {
    if (!this.context) {
      return null;
    }

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    let clipGain: GainNode | null = null;

    if (level !== null) {
      clipGain = this.context.createGain();
      clipGain.gain.value = level;
      this.clipGains.set(source, clipGain);
      source.connect(clipGain);
      clipGain.connect(destination);
    } else {
      source.connect(destination);
    }

    group.add(source);
    source.onended = () => {
      group.delete(source);
      this.activeSources.delete(source);
      this.clipGains.delete(source);
      if (this.musicSource === source) {
        this.musicSource = null;
      }
      source.onended = null;
      this.disconnectSource(source, clipGain);
    };

    try {
      source.start(0);
    } catch {
      group.delete(source);
      this.activeSources.delete(source);
      this.clipGains.delete(source);
      source.onended = null;
      this.disconnectSource(source, clipGain);
      return null;
    }

    return source;
  }

  private stopSources(sources: Set<AudioBufferSourceNode>): void {
    for (const source of [...sources]) {
      this.stopSource(source);
    }
  }

  private stopSource(source: AudioBufferSourceNode): void {
    source.onended = null;
    this.activeSources.delete(source);
    this.ambientSources.delete(source);
    this.sfxSources.delete(source);
    const clipGain = this.clipGains.get(source) ?? null;
    this.clipGains.delete(source);
    if (this.musicSource === source) {
      this.musicSource = null;
    }

    try {
      source.stop(0);
    } catch {
      // stop() throws if the source was never started or already stopped.
    }
    this.disconnectSource(source, clipGain);
  }

  private disconnectSource(source: AudioBufferSourceNode, clipGain: GainNode | null): void {
    try {
      source.disconnect();
    } catch {
      // Ignore double disconnect.
    }
    try {
      clipGain?.disconnect();
    } catch {
      // Ignore double disconnect.
    }
  }

  private readonly handleContextStateChange = (): void => {
    if (this.disposed || !this.context) {
      return;
    }

    if (this.context.state === 'running') {
      if (this.paused) {
        void this.context.suspend().catch(() => undefined);
        return;
      }
      this.syncPlayback();
    } else if (this.context.state === 'closed') {
      this.stopAmbient();
      this.stopMusic();
      this.stopSources(this.activeSources);
    }
  };
}
