import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/game/audio/AudioManager';
import { AUDIO_ASSET_KINDS, AUDIO_CONFIG } from '../src/game/audio/config';
import type { AudioAssetKind } from '../src/game/audio/config';

const DURATIONS: Record<AudioAssetKind, number> = {
  music: 120,
  laugh: 5,
  footsteps: 3,
  click: 0.025,
  hit: 0.658,
};

class MockAudioParam {
  value: number;

  constructor(value: number) {
    this.value = value;
  }
}

class MockAudioNode {
  connections: MockAudioNode[] = [];
  disconnectCalls = 0;

  connect(target: MockAudioNode): MockAudioNode {
    this.connections.push(target);
    return target;
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    this.connections = [];
  }
}

class MockGainNode extends MockAudioNode {
  readonly gain: MockAudioParam;

  constructor(value = 1) {
    super();
    this.gain = new MockAudioParam(value);
  }
}

class MockAudioBufferSourceNode extends MockAudioNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  onended: ((event: Event) => void) | null = null;
  readonly startCalls: number[] = [];
  readonly stopCalls: number[] = [];
  started = false;
  stopped = false;
  failOnStart = false;

  start(when = 0): void {
    if (this.failOnStart || this.started) {
      throw new Error('InvalidStateError: source cannot be started');
    }
    this.started = true;
    this.startCalls.push(when);
  }

  stop(when = 0): void {
    if (!this.started || this.stopped) {
      throw new Error('InvalidStateError: source cannot be stopped');
    }
    this.stopped = true;
    this.stopCalls.push(when);
  }

  finish(): void {
    this.onended?.(new Event('ended'));
  }
}

interface MockContextOptions {
  initialState?: AudioContextState;
  failOnResume?: boolean;
  failOnSuspend?: boolean;
  failOnClose?: boolean;
  waitForActivation?: boolean;
  decode?: (data: ArrayBuffer) => Promise<AudioBuffer>;
}

class MockAudioContext {
  static instances: MockAudioContext[] = [];

  state: AudioContextState;
  readonly destination = new MockAudioNode();
  readonly gains: MockGainNode[] = [];
  readonly sources: MockAudioBufferSourceNode[] = [];
  readonly decodedData: ArrayBuffer[] = [];
  onstatechange: (() => void) | null = null;
  readonly activationResolvers: Array<() => void> = [];
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;
  failAllStarts = false;
  private readonly options: MockContextOptions;

  constructor(options: MockContextOptions = {}) {
    this.options = options;
    this.state = options.initialState ?? 'suspended';
    MockAudioContext.instances.push(this);
  }

  createGain(): MockGainNode {
    const gain = new MockGainNode();
    this.gains.push(gain);
    return gain;
  }

  createBufferSource(): MockAudioBufferSourceNode {
    const source = new MockAudioBufferSourceNode();
    source.failOnStart = this.failAllStarts;
    this.sources.push(source);
    return source;
  }

  async decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer> {
    this.decodedData.push(data);
    if (this.options.decode) {
      return this.options.decode(data);
    }
    return createMockBuffer(data);
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.options.failOnResume) {
      throw new Error('resume rejected');
    }
    if (this.options.waitForActivation) {
      await new Promise<void>((resolve) => {
        this.activationResolvers.push(resolve);
      });
    }
    this.state = 'running';
    this.onstatechange?.();
  }

  grantActivation(): void {
    for (const resolve of this.activationResolvers.splice(0)) {
      resolve();
    }
  }

  async suspend(): Promise<void> {
    this.suspendCalls += 1;
    if (this.options.failOnSuspend) {
      throw new Error('suspend rejected');
    }
    this.state = 'suspended';
    this.onstatechange?.();
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    if (this.options.failOnClose) {
      throw new Error('close rejected');
    }
    this.state = 'closed';
    this.onstatechange?.();
  }
}

const bufferKinds = new WeakMap<AudioBuffer, AudioAssetKind>();
const urlKinds = new Map<string, AudioAssetKind>();

for (const kind of AUDIO_ASSET_KINDS) {
  urlKinds.set(AUDIO_CONFIG.assets[kind], kind);
}

function createMockBuffer(data: ArrayBuffer): AudioBuffer {
  const kind = urlKinds.get(new TextDecoder().decode(data)) ?? 'click';
  const buffer = { duration: DURATIONS[kind] } as unknown as AudioBuffer;
  bufferKinds.set(buffer, kind);
  return buffer;
}

function kindOf(source: MockAudioBufferSourceNode): AudioAssetKind | null {
  return source.buffer ? (bufferKinds.get(source.buffer) ?? null) : null;
}

function sourcesOf(context: MockAudioContext, kind: AudioAssetKind): MockAudioBufferSourceNode[] {
  return context.sources.filter((source) => kindOf(source) === kind);
}

interface FetchMockOptions {
  failKinds?: Partial<Record<AudioAssetKind, 'network' | 'http'>>;
  pending?: Map<AudioAssetKind, Promise<void>>;
}

function installFetchMock(options: FetchMockOptions = {}) {
  const calls: string[] = [];
  const mock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    const kind = urlKinds.get(url);
    if (!kind) {
      return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) } as Response;
    }

    await options.pending?.get(kind);

    const failure = options.failKinds?.[kind];
    if (failure === 'network') {
      throw new Error(`network error for ${kind}`);
    }
    if (failure === 'http') {
      return { ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) } as Response;
    }

    const payload = new TextEncoder().encode(url);
    const data = payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength);
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => data,
    } as Response;
  });

  vi.stubGlobal('fetch', mock);
  return { mock, calls };
}

function installAudioContextMock(options: MockContextOptions = {}) {
  MockAudioContext.instances = [];
  const MockClass = class extends MockAudioContext {
    constructor() {
      super(options);
    }
  };
  vi.stubGlobal('AudioContext', MockClass);
  return MockAudioContext.instances;
}

async function advanceMs(ms: number, stepMs = 250): Promise<void> {
  let elapsed = 0;
  while (elapsed < ms) {
    const step = Math.min(stepMs, ms - elapsed);
    await vi.advanceTimersByTimeAsync(step);
    elapsed += step;
  }
}

describe('AudioManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not create an AudioContext, fetch assets or schedule timers before unlock()', async () => {
    const contexts = installAudioContextMock();
    const { calls } = installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);

    expect(manager.isEnabled()).toBe(true);
    manager.playClick();
    manager.playSnowballHit();
    manager.setPaused(false);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(contexts).toHaveLength(0);
    expect(calls).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('creates and resumes one context, loads and decodes all five local assets once and loops music on repeated unlock()', async () => {
    const contexts = installAudioContextMock();
    const { calls } = installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);

    await Promise.all([manager.unlock(), manager.unlock()]);
    await manager.unlock();

    expect(contexts).toHaveLength(1);
    const context = contexts[0]!;
    expect(context.resumeCalls).toBe(1);
    expect(context.state).toBe('running');
    expect(calls).toHaveLength(5);
    for (const kind of AUDIO_ASSET_KINDS) {
      expect(calls).toContain(AUDIO_CONFIG.assets[kind]);
      expect(context.decodedData).toHaveLength(5);
    }
    expect(decodeURIComponent(AUDIO_CONFIG.assets.music)).toContain('sounds/фоноваямузыка.ogg');
    expect(decodeURIComponent(AUDIO_CONFIG.assets.laugh)).toContain('sounds/детскийсмех.ogg');
    expect(decodeURIComponent(AUDIO_CONFIG.assets.footsteps)).toContain('sounds/фоновые шаги.ogg');
    expect(decodeURIComponent(AUDIO_CONFIG.assets.click)).toContain('sounds/клик.ogg');
    expect(decodeURIComponent(AUDIO_CONFIG.assets.hit)).toContain('sounds/попадание.ogg');

    const music = sourcesOf(context, 'music');
    expect(music).toHaveLength(1);
    expect(music[0]!.loop).toBe(true);
    expect(music[0]!.startCalls).toEqual([0]);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('builds independent music/ambient/sfx gain buses with the configured relative levels', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    const [musicBus, ambientBus, sfxBus] = context.gains;
    expect(musicBus!.gain.value).toBe(0.16);
    expect(ambientBus!.gain.value).toBe(1);
    expect(sfxBus!.gain.value).toBe(1);
    for (const bus of [musicBus!, ambientBus!, sfxBus!]) {
      expect(bus.connections).toEqual([context.destination]);
    }

    await advanceMs(20_000);
    manager.playClick();
    manager.playSnowballHit();

    const laughGain = sourcesOf(context, 'laugh')[0]!.connections[0] as MockGainNode;
    const footstepsGain = sourcesOf(context, 'footsteps')[0]!.connections[0] as MockGainNode;
    const clickGain = sourcesOf(context, 'click')[0]!.connections[0] as MockGainNode;
    const hitGain = sourcesOf(context, 'hit')[0]!.connections[0] as MockGainNode;

    expect(laughGain.gain.value).toBe(0.22);
    expect(laughGain.connections).toEqual([ambientBus]);
    expect(footstepsGain.gain.value).toBe(0.12);
    expect(footstepsGain.connections).toEqual([ambientBus]);
    expect(clickGain.gain.value).toBe(0.25);
    expect(clickGain.connections).toEqual([sfxBus]);
    expect(hitGain.gain.value).toBe(0.35);
    expect(hitGain.connections).toEqual([sfxBus]);
  });

  it('schedules laughter every 12-20s and footsteps every 7-12s independently without duplicates', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    const laughTimes: number[] = [];
    const footstepTimes: number[] = [];

    for (let elapsed = 0; elapsed < 240_000; elapsed += 100) {
      await vi.advanceTimersByTimeAsync(100);
      const laughs = sourcesOf(context, 'laugh').length;
      if (laughs > laughTimes.length) {
        laughTimes.push(elapsed + 100);
      }
      const steps = sourcesOf(context, 'footsteps').length;
      if (steps > footstepTimes.length) {
        footstepTimes.push(elapsed + 100);
      }
      if (elapsed === 50_000) {
        await manager.unlock();
      }
    }

    expect(laughTimes.length).toBeGreaterThanOrEqual(12);
    expect(footstepTimes.length).toBeGreaterThanOrEqual(20);
    for (let index = 1; index < laughTimes.length; index += 1) {
      const delta = laughTimes[index]! - laughTimes[index - 1]!;
      expect(delta).toBeGreaterThanOrEqual(12_000);
      expect(delta).toBeLessThanOrEqual(20_000);
    }
    for (let index = 1; index < footstepTimes.length; index += 1) {
      const delta = footstepTimes[index]! - footstepTimes[index - 1]!;
      expect(delta).toBeGreaterThanOrEqual(7_000);
      expect(delta).toBeLessThanOrEqual(12_000);
    }
    expect(vi.getTimerCount()).toBe(2);
    expect(sourcesOf(context, 'music')).toHaveLength(1);
  });

  it('drops click and hit before their buffers are ready and plays them immediately once loaded', async () => {
    const contexts = installAudioContextMock();
    let releaseClick: (() => void) | undefined;
    let releaseHit: (() => void) | undefined;
    const clickGate = new Promise<void>((resolve) => {
      releaseClick = resolve;
    });
    const hitGate = new Promise<void>((resolve) => {
      releaseHit = resolve;
    });
    installFetchMock({
      pending: new Map([
        ['click', clickGate],
        ['hit', hitGate],
      ]),
    });

    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    const unlocking = manager.unlock();
    const context = contexts[0]!;

    manager.playClick();
    manager.playClick();
    manager.playSnowballHit();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(0);
    expect(sourcesOf(context, 'hit')).toHaveLength(0);

    releaseHit!();
    await vi.advanceTimersByTimeAsync(0);
    manager.playClick();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(0);
    expect(sourcesOf(context, 'hit')).toHaveLength(1);

    releaseClick!();
    await unlocking;
    await vi.advanceTimersByTimeAsync(0);

    expect(sourcesOf(context, 'click')).toHaveLength(0);
    expect(sourcesOf(context, 'hit')).toHaveLength(1);

    manager.playClick();
    manager.playClick();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(2);
    expect(sourcesOf(context, 'hit')).toHaveLength(2);
  });

  it('lets soundEnabled and musicEnabled control their channels independently', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    const [musicBus, ambientBus, sfxBus] = context.gains;
    manager.playSnowballHit();
    const playingHit = sourcesOf(context, 'hit')[0]!;

    manager.setSoundEnabled(false);
    expect(manager.isEnabled()).toBe(true);
    expect(sfxBus!.gain.value).toBe(0);
    expect(playingHit.stopped).toBe(true);
    manager.playClick();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(0);
    expect(sourcesOf(context, 'hit')).toHaveLength(1);

    await advanceMs(20_000);
    expect(sourcesOf(context, 'laugh').length).toBeGreaterThan(0);
    const playingAmbient = [...sourcesOf(context, 'laugh'), ...sourcesOf(context, 'footsteps')].at(-1)!;

    manager.setMusicEnabled(false);
    expect(manager.isEnabled()).toBe(false);
    expect(musicBus!.gain.value).toBe(0);
    expect(ambientBus!.gain.value).toBe(0);
    expect(sourcesOf(context, 'music')[0]!.stopped).toBe(true);
    expect(playingAmbient.stopped).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    const laughsBefore = sourcesOf(context, 'laugh').length;
    await advanceMs(60_000);
    expect(sourcesOf(context, 'laugh')).toHaveLength(laughsBefore);

    manager.setSoundEnabled(true);
    manager.playClick();
    expect(manager.isEnabled()).toBe(true);
    expect(sourcesOf(context, 'click')).toHaveLength(1);

    manager.setMusicEnabled(true);
    expect(sourcesOf(context, 'music')).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(2);
    await advanceMs(20_000);
    expect(sourcesOf(context, 'laugh').length).toBeGreaterThan(laughsBefore);
  });

  it('suspends on pause and resumes without duplicate music, timers or hidden-time catch-up', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    manager.setPaused(true);
    manager.setPaused(true);
    await vi.advanceTimersByTimeAsync(0);

    expect(context.state).toBe('suspended');
    expect(context.suspendCalls).toBe(1);
    expect(vi.getTimerCount()).toBe(0);

    const laughsBefore = sourcesOf(context, 'laugh').length;
    manager.playClick();
    await advanceMs(60_000);
    expect(sourcesOf(context, 'laugh')).toHaveLength(laughsBefore);
    expect(sourcesOf(context, 'click')).toHaveLength(0);

    manager.setPaused(false);
    manager.setPaused(false);
    await manager.unlock();
    await vi.advanceTimersByTimeAsync(0);

    expect(context.state).toBe('running');
    expect(context.resumeCalls).toBe(2);
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);

    await advanceMs(6_900);
    expect(sourcesOf(context, 'footsteps')).toHaveLength(0);
    await advanceMs(5_100);
    expect(sourcesOf(context, 'footsteps').length).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('keeps the context suspended when unlock() is called while paused', async () => {
    const contexts = installAudioContextMock({ initialState: 'running' });
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    manager.setPaused(true);

    await manager.unlock();

    const context = contexts[0]!;
    expect(context.state).toBe('suspended');
    expect(vi.getTimerCount()).toBe(0);
    expect(sourcesOf(context, 'music')).toHaveLength(0);

    manager.setPaused(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(context.state).toBe('running');
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('cleans up timers, sources, listeners and closes the context on dispose()', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    await advanceMs(13_000);
    manager.playClick();
    manager.playSnowballHit();

    expect(vi.getTimerCount()).toBe(2);
    expect(context.sources.length).toBeGreaterThan(2);

    await manager.dispose();
    await manager.dispose();

    expect(vi.getTimerCount()).toBe(0);
    expect(context.closeCalls).toBe(1);
    expect(context.state).toBe('closed');
    expect(context.onstatechange).toBeNull();
    for (const source of context.sources) {
      expect(source.stopped).toBe(true);
      expect(source.onended).toBeNull();
      expect(source.connections).toHaveLength(0);
    }
    for (const gain of context.gains) {
      expect(gain.connections).toHaveLength(0);
    }

    await manager.unlock();
    manager.playClick();
    manager.setPaused(false);
    manager.setMusicEnabled(true);
    manager.setBackgroundActive(true);
    await advanceMs(30_000);

    expect(contexts).toHaveLength(1);
    expect(context.resumeCalls).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('handles per-asset network, HTTP and decode failures without rejecting or blocking healthy sounds', async () => {
    const contexts = installAudioContextMock({
      decode: async (data) => {
        const kind = urlKinds.get(new TextDecoder().decode(data));
        if (kind === 'laugh') {
          throw new Error('corrupt ogg');
        }
        return createMockBuffer(data);
      },
    });
    installFetchMock({
      failKinds: {
        music: 'network',
        footsteps: 'http',
      },
    });

    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await expect(manager.unlock()).resolves.toBeUndefined();

    const context = contexts[0]!;
    expect(console.warn).toHaveBeenCalledTimes(3);
    expect(sourcesOf(context, 'music')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    manager.playClick();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(1);
    expect(sourcesOf(context, 'hit')).toHaveLength(1);

    await manager.dispose();
    expect(context.state).toBe('closed');
  });

  it('does not reject or create late sources when click and hit fail to load', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    const nodeProcess = (
      globalThis as typeof globalThis & {
        process?: {
          on(event: 'unhandledRejection', listener: (reason: unknown) => void): void;
          off(event: 'unhandledRejection', listener: (reason: unknown) => void): void;
        };
      }
    ).process;
    nodeProcess?.on('unhandledRejection', onUnhandled);

    try {
      const contexts = installAudioContextMock();
      installFetchMock({ failKinds: { click: 'network', hit: 'http' } });
      const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });

      const unlocking = manager.unlock();
      manager.playClick();
      manager.playSnowballHit();
      await expect(unlocking).resolves.toBeUndefined();

      manager.playClick();
      manager.playSnowballHit();
      await manager.dispose();
      await vi.advanceTimersByTimeAsync(0);

      expect(sourcesOf(contexts[0]!, 'click')).toHaveLength(0);
      expect(sourcesOf(contexts[0]!, 'hit')).toHaveLength(0);
      expect(unhandled).toEqual([]);
    } finally {
      nodeProcess?.off('unhandledRejection', onUnhandled);
    }
  });

  it('survives missing Web Audio API, constructor failure and rejected context/source operations', async () => {
    installFetchMock();
    vi.stubGlobal('AudioContext', undefined);
    const unsupported = new AudioManager({ soundEnabled: true, musicEnabled: true });
    await expect(unsupported.unlock()).resolves.toBeUndefined();
    expect(unsupported.isEnabled()).toBe(true);

    const ThrowingContext = class {
      constructor() {
        throw new Error('AudioContext blocked');
      }
    };
    vi.stubGlobal('AudioContext', ThrowingContext);
    const blocked = new AudioManager({ soundEnabled: true, musicEnabled: true });
    await expect(blocked.unlock()).resolves.toBeUndefined();

    const contexts = installAudioContextMock({
      failOnResume: true,
      failOnSuspend: true,
      failOnClose: true,
    });
    const failing = new AudioManager({ soundEnabled: true, musicEnabled: true });
    await expect(failing.unlock()).resolves.toBeUndefined();
    const context = contexts[0]!;
    expect(context.sources).toHaveLength(0);
    failing.setPaused(true);
    await vi.advanceTimersByTimeAsync(0);
    failing.setPaused(false);
    await vi.advanceTimersByTimeAsync(0);
    await expect(failing.dispose()).resolves.toBeUndefined();

    const startFailContexts = installAudioContextMock();
    const startFail = new AudioManager({ soundEnabled: true, musicEnabled: true });
    startFail.setBackgroundActive(true);
    await startFail.unlock();
    const failContext = startFailContexts[0]!;
    const musicCount = failContext.sources.length;
    failContext.failAllStarts = true;
    startFail.playClick();
    startFail.playSnowballHit();
    const attempted = failContext.sources.slice(musicCount);
    expect(attempted.length).toBe(2);
    expect(attempted.every((source) => !source.started)).toBe(true);
    await startFail.dispose();
  });

  it('resolves unlock() and preloads assets while Chrome keeps resume() pending until user activation', async () => {
    const contexts = installAudioContextMock({ waitForActivation: true });
    const { calls } = installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);

    await expect(manager.unlock()).resolves.toBeUndefined();

    const context = contexts[0]!;
    expect(calls).toHaveLength(5);
    expect(context.decodedData).toHaveLength(5);
    expect(context.state).toBe('suspended');
    expect(context.sources).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    context.grantActivation();
    await manager.unlock();
    await vi.advanceTimersByTimeAsync(0);

    expect(context.state).toBe('running');
    expect(contexts).toHaveLength(1);
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('handles dispose() while unlock() is still fetching and decoding assets', async () => {
    const contexts = installAudioContextMock();
    let releaseAll: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseAll = resolve;
    });
    const pending = new Map<AudioAssetKind, Promise<void>>(
      AUDIO_ASSET_KINDS.map((kind) => [kind, gate]),
    );
    const { calls } = installFetchMock({ pending });

    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    const unlocking = manager.unlock();
    manager.playClick();
    await manager.dispose();
    releaseAll!();
    await expect(unlocking).resolves.toBeUndefined();

    const context = contexts[0]!;
    expect(calls).toHaveLength(5);
    expect(context.state).toBe('closed');
    expect(context.sources).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preloads silently when both channels start disabled and plays immediately once enabled', async () => {
    const contexts = installAudioContextMock();
    const { calls } = installFetchMock();
    const manager = new AudioManager({ soundEnabled: false, musicEnabled: false });
    manager.setBackgroundActive(true);

    expect(manager.isEnabled()).toBe(false);
    await manager.unlock();

    const context = contexts[0]!;
    expect(calls).toHaveLength(5);
    expect(context.gains.map((gain) => gain.gain.value)).toEqual([0, 0, 0]);
    expect(sourcesOf(context, 'music')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    manager.setMusicEnabled(true);
    manager.setSoundEnabled(true);
    manager.playClick();

    expect(manager.isEnabled()).toBe(true);
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(sourcesOf(context, 'click')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('releases ended one-shot sources and handles natural source completion', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    await manager.unlock();

    const context = contexts[0]!;
    manager.playClick();
    const click = sourcesOf(context, 'click')[0]!;
    expect(click.onended).not.toBeNull();
    click.finish();

    expect(click.onended).toBeNull();
    expect(click.connections).toHaveLength(0);
    await manager.dispose();
    expect(click.stopped).toBe(false);
    expect(context.state).toBe('closed');
  });

  it('keeps background music and ambient inactive by default after unlock while SFX still play', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });

    await manager.unlock();
    const context = contexts[0]!;

    expect(context.state).toBe('running');
    expect(sourcesOf(context, 'music')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    await advanceMs(30_000);
    expect(sourcesOf(context, 'music')).toHaveLength(0);
    expect(sourcesOf(context, 'laugh')).toHaveLength(0);
    expect(sourcesOf(context, 'footsteps')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    manager.playClick();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(1);
    expect(sourcesOf(context, 'hit')).toHaveLength(1);
    expect(manager.isEnabled()).toBe(true);
  });

  it('stops music, playing ambient and timers on setBackgroundActive(false) without touching SFX or preferences', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    for (let elapsed = 0; elapsed < 20_000 && sourcesOf(context, 'laugh').length === 0; elapsed += 250) {
      await vi.advanceTimersByTimeAsync(250);
    }

    const music = sourcesOf(context, 'music')[0]!;
    const ambient = [...sourcesOf(context, 'laugh'), ...sourcesOf(context, 'footsteps')];
    expect(ambient.length).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(2);

    manager.setBackgroundActive(false);

    expect(music.stopped).toBe(true);
    expect(music.onended).toBeNull();
    expect(music.connections).toHaveLength(0);
    expect(ambient.every((source) => source.stopped)).toBe(true);
    expect(ambient.every((source) => source.connections.length === 0)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(manager.isEnabled()).toBe(true);

    const musicCount = sourcesOf(context, 'music').length;
    const laughCount = sourcesOf(context, 'laugh').length;
    const footstepsCount = sourcesOf(context, 'footsteps').length;
    await advanceMs(40_000);

    expect(sourcesOf(context, 'music')).toHaveLength(musicCount);
    expect(sourcesOf(context, 'laugh')).toHaveLength(laughCount);
    expect(sourcesOf(context, 'footsteps')).toHaveLength(footstepsCount);
    expect(vi.getTimerCount()).toBe(0);

    manager.setMusicEnabled(true);
    expect(sourcesOf(context, 'music')).toHaveLength(musicCount);
    expect(vi.getTimerCount()).toBe(0);

    manager.playClick();
    manager.playSnowballHit();
    expect(sourcesOf(context, 'click')).toHaveLength(1);
    expect(sourcesOf(context, 'hit')).toHaveLength(1);
  });

  it('restarts background with a fresh music source on false→true and ignores repeated true without duplicates', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    const firstMusic = sourcesOf(context, 'music')[0]!;

    manager.setBackgroundActive(true);
    await manager.unlock();
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);

    manager.setBackgroundActive(false);
    expect(firstMusic.stopped).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    manager.setBackgroundActive(true);
    const allMusic = sourcesOf(context, 'music');
    expect(allMusic).toHaveLength(2);
    const secondMusic = allMusic[1]!;
    expect(secondMusic).not.toBe(firstMusic);
    expect(secondMusic.loop).toBe(true);
    expect(secondMusic.stopped).toBe(false);
    expect(secondMusic.startCalls).toEqual([0]);
    expect(vi.getTimerCount()).toBe(2);

    manager.setBackgroundActive(true);
    manager.setBackgroundActive(true);
    expect(sourcesOf(context, 'music')).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(2);

    await advanceMs(60_000);
    expect(sourcesOf(context, 'laugh').length).toBeGreaterThanOrEqual(3);
    expect(sourcesOf(context, 'laugh').length).toBeLessThanOrEqual(5);
    expect(sourcesOf(context, 'footsteps').length).toBeGreaterThanOrEqual(5);
    expect(sourcesOf(context, 'footsteps').length).toBeLessThanOrEqual(8);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('preserves backgroundActive across mute/unmute and pause/resume without playing while paused', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    manager.setMusicEnabled(false);
    manager.setBackgroundActive(true);
    await manager.unlock();

    const context = contexts[0]!;
    expect(sourcesOf(context, 'music')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    manager.setMusicEnabled(true);
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);

    manager.setMusicEnabled(false);
    expect(sourcesOf(context, 'music')[0]!.stopped).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    manager.setBackgroundActive(false);
    manager.setMusicEnabled(true);
    expect(sourcesOf(context, 'music')).toHaveLength(1);

    manager.setBackgroundActive(true);
    expect(sourcesOf(context, 'music')).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(2);

    manager.setPaused(true);
    expect(context.state).toBe('suspended');
    expect(vi.getTimerCount()).toBe(0);

    manager.setBackgroundActive(true);
    expect(sourcesOf(context, 'music')).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);

    manager.setPaused(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(context.state).toBe('running');
    expect(sourcesOf(context, 'music')).toHaveLength(2);
    expect(sourcesOf(context, 'music')[1]!.stopped).toBe(false);
    expect(vi.getTimerCount()).toBe(2);

    manager.setPaused(true);
    manager.setBackgroundActive(false);
    manager.setPaused(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(context.state).toBe('running');
    expect(sourcesOf(context, 'music')[1]!.stopped).toBe(true);
    expect(sourcesOf(context, 'music')).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts background after unpause when activated during pause and stays inert after dispose', async () => {
    const contexts = installAudioContextMock();
    installFetchMock();
    const manager = new AudioManager({ soundEnabled: true, musicEnabled: true });
    await manager.unlock();

    const context = contexts[0]!;
    manager.setPaused(true);
    manager.setBackgroundActive(true);
    expect(sourcesOf(context, 'music')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    manager.setPaused(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2);

    await manager.dispose();
    manager.setBackgroundActive(true);
    manager.setBackgroundActive(false);
    manager.setBackgroundActive(true);
    await manager.unlock();
    await advanceMs(30_000);

    expect(sourcesOf(context, 'music')).toHaveLength(1);
    expect(context.closeCalls).toBe(1);
    expect(context.state).toBe('closed');
    expect(vi.getTimerCount()).toBe(0);
  });
});
