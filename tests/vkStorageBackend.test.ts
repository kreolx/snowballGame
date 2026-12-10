import bridge from '@vkontakte/vk-bridge';
import type { RequestProps } from '@vkontakte/vk-bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VK_STORAGE_TIMEOUT_MS,
  VK_SAVE_KEY,
  VK_STORAGE_MAX_VALUE_LENGTH,
  VkStorageBackend,
} from '../src/platform/VkStorageBackend';
import type { VkBridgeClient, VkStorageMethod } from '../src/platform/VkStorageBackend';
import {
  SaveRepository,
  createDefaultSaveData,
} from '../src/game/progression/SaveRepository';
import { Progression } from '../src/game/progression/Progression';

type SendHandler = (
  method: VkStorageMethod,
  props: RequestProps<VkStorageMethod>,
) => Promise<unknown>;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createBridgeMock(handler: SendHandler) {
  const send = vi.fn(handler);
  const client: VkBridgeClient = { send };
  return { client, send };
}

function createDeferredBridge() {
  const pending: Array<Deferred<unknown>> = [];
  const { client, send } = createBridgeMock(() => {
    const deferred = createDeferred<unknown>();
    pending.push(deferred);
    return deferred.promise;
  });
  return { client, send, pending };
}

function captureUnhandledRejections() {
  const reasons: unknown[] = [];
  const listener = (reason: unknown): void => {
    reasons.push(reason);
  };
  const nodeProcess = (
    globalThis as typeof globalThis & {
      process?: {
        on(event: 'unhandledRejection', handler: (reason: unknown) => void): void;
        off(event: 'unhandledRejection', handler: (reason: unknown) => void): void;
      };
    }
  ).process;
  nodeProcess?.on('unhandledRejection', listener);
  return {
    reasons,
    stop: () => {
      nodeProcess?.off('unhandledRejection', listener);
    },
  };
}

describe('VkStorageBackend configuration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exposes documented defaults and supports an editable validated timeout', () => {
    const { client } = createBridgeMock(async () => ({ keys: [] }));
    const backend = new VkStorageBackend({ bridge: client });

    expect(VK_SAVE_KEY).toBe('snowball_save');
    expect(VK_STORAGE_MAX_VALUE_LENGTH).toBe(2236);
    expect(DEFAULT_VK_STORAGE_TIMEOUT_MS).toBe(10_000);
    expect(backend.key).toBe('snowball_save');
    expect(backend.timeoutMs).toBe(10_000);

    backend.timeoutMs = 250;
    expect(backend.timeoutMs).toBe(250);

    for (const invalid of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => new VkStorageBackend({ bridge: client, timeoutMs: invalid })).toThrow(RangeError);
      expect(() => {
        backend.timeoutMs = invalid;
      }).toThrow(RangeError);
    }
    expect(backend.timeoutMs).toBe(250);
  });

  it('uses @vkontakte/vk-bridge by default when no client is injected', async () => {
    const sendSpy = vi.spyOn(bridge, 'send').mockResolvedValue({ keys: [] });
    const backend = new VkStorageBackend();

    await expect(backend.read()).resolves.toBeNull();
    expect(sendSpy).toHaveBeenCalledWith('VKWebAppStorageGet', { keys: ['snowball_save'] });
  });

  it('supports a custom storage key', async () => {
    const { client, send } = createBridgeMock(async (method) =>
      method === 'VKWebAppStorageGet'
        ? { keys: [{ key: 'custom_save', value: '{"schemaVersion":1}' }] }
        : { result: true },
    );
    const backend = new VkStorageBackend({ bridge: client, key: 'custom_save' });

    await expect(backend.read()).resolves.toBe('{"schemaVersion":1}');
    expect(send).toHaveBeenCalledWith('VKWebAppStorageGet', { keys: ['custom_save'] });

    await backend.write('{"schemaVersion":1}');
    expect(send).toHaveBeenLastCalledWith('VKWebAppStorageSet', {
      key: 'custom_save',
      value: '{"schemaVersion":1}',
    });
  });
});

describe('VkStorageBackend read', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads an existing string value via VKWebAppStorageGet and clears the timer', async () => {
    const serialized = JSON.stringify({ schemaVersion: 1, revision: 3, rewardPoints: 7 });
    const { client, send } = createBridgeMock(async () => ({
      keys: [{ key: 'snowball_save', value: serialized }],
    }));
    const backend = new VkStorageBackend({ bridge: client });

    const pending = backend.read();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('VKWebAppStorageGet', { keys: ['snowball_save'] });
    expect(vi.getTimerCount()).toBe(1);

    await expect(pending).resolves.toBe(serialized);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['empty keys array', { keys: [] }],
    ['only unrelated keys', { keys: [{ key: 'other_key', value: 'ignored' }] }],
  ])('resolves null when the key is missing (%s)', async (_label, response) => {
    const { client } = createBridgeMock(async () => response);
    const backend = new VkStorageBackend({ bridge: client });

    await expect(backend.read()).resolves.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes an empty stored string through to SaveRepository as a default save', async () => {
    const { client } = createBridgeMock(async () => ({
      keys: [{ key: 'snowball_save', value: '' }],
    }));
    const backend = new VkStorageBackend({ bridge: client });

    await expect(backend.read()).resolves.toBe('');
    await expect(new SaveRepository(backend).load()).resolves.toEqual(createDefaultSaveData());
  });

  it.each([
    ['null data', null],
    ['undefined data', undefined],
    ['array data', []],
    ['missing keys', {}],
    ['null keys', { keys: null }],
    ['non-array keys', { keys: 'snowball_save' }],
    ['null entry', { keys: [null] }],
    ['non-string entry key', { keys: [{ key: 42, value: '{}' }] }],
    ['missing entry value', { keys: [{ key: 'snowball_save' }] }],
    ['non-string entry value', { keys: [{ key: 'snowball_save', value: { schemaVersion: 1 } }] }],
  ])('rejects malformed read response (%s) and clears the timer', async (_label, response) => {
    const { client } = createBridgeMock(async () => response);
    const backend = new VkStorageBackend({ bridge: client });
    const repository = new SaveRepository(backend);

    await expect(backend.read()).rejects.toThrow('Invalid VK storage read response');
    await expect(repository.load()).rejects.toThrow('Invalid VK storage read response');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects bridge errors as sanitized Error instances with cause and no personal data', async () => {
    const bridgeError = {
      error_type: 'client_error',
      error_data: {
        error_code: 9,
        error_reason: 'Flood control',
        error_description: 'token=secret-token user_id=123456789012',
        request_params: [{ key: 'snowball_save', value: 'private-save-payload' }],
      },
    };
    const { client } = createBridgeMock(async () => {
      throw bridgeError;
    });
    const backend = new VkStorageBackend({ bridge: client });

    const error: unknown = await backend.read().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe('VK storage read failed (client_error, code 9)');
    expect(message).not.toContain('secret-token');
    expect(message).not.toContain('123456789012');
    expect(message).not.toContain('private-save-payload');
    expect((error as Error).cause).toBe(bridgeError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects when bridge.send throws synchronously and clears the timer', async () => {
    const { client } = createBridgeMock(() => {
      throw new Error('Sync bridge failure with token=secret');
    });
    const backend = new VkStorageBackend({ bridge: client });

    await expect(backend.read()).rejects.toThrow('VK storage read failed');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects read on the default 10s timeout and clears the timer', async () => {
    const { client } = createDeferredBridge();
    const backend = new VkStorageBackend({ bridge: client });

    const pending = backend.read();
    const assertion = expect(pending).rejects.toThrow('VK storage read timed out after 10000 ms');
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['resolve', 'reject'] as const)(
    'ignores late read %s after timeout without unhandled rejections',
    async (settlement) => {
      const unhandled = captureUnhandledRejections();
      try {
        const { client, pending } = createDeferredBridge();
        const backend = new VkStorageBackend({ bridge: client, timeoutMs: 500 });

        const first = backend.read();
        const assertion = expect(first).rejects.toThrow('VK storage read timed out after 500 ms');
        await vi.advanceTimersByTimeAsync(500);
        await assertion;
        expect(vi.getTimerCount()).toBe(0);

        if (settlement === 'resolve') {
          pending[0]!.resolve({ keys: [{ key: 'snowball_save', value: 'late-value' }] });
        } else {
          pending[0]!.reject({
            error_type: 'client_error',
            error_data: { error_code: 9, error_reason: 'late' },
          });
        }
        await vi.advanceTimersByTimeAsync(10_000);

        const second = backend.read();
        pending[1]!.resolve({ keys: [{ key: 'snowball_save', value: 'fresh-value' }] });
        await expect(second).resolves.toBe('fresh-value');
        expect(vi.getTimerCount()).toBe(0);
        expect(unhandled.reasons).toEqual([]);
      } finally {
        unhandled.stop();
      }
    },
  );
});

describe('VkStorageBackend write', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('writes serialized data via VKWebAppStorageSet when result is true and clears the timer', async () => {
    const serialized = JSON.stringify(createDefaultSaveData());
    const { client, send } = createBridgeMock(async () => ({ result: true }));
    const backend = new VkStorageBackend({ bridge: client });

    const pending = backend.write(serialized);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('VKWebAppStorageSet', {
      key: 'snowball_save',
      value: serialized,
    });
    expect(vi.getTimerCount()).toBe(1);

    await expect(pending).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects when VKWebAppStorageSet resolves with result false', async () => {
    const { client } = createBridgeMock(async () => ({ result: false }));
    const backend = new VkStorageBackend({ bridge: client });

    await expect(backend.write('{}')).rejects.toThrow('VK storage write failed');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['null data', null],
    ['missing result', {}],
    ['string result', { result: 'true' }],
    ['numeric result', { result: 1 }],
  ])('rejects malformed write response (%s) and clears the timer', async (_label, response) => {
    const { client } = createBridgeMock(async () => response);
    const backend = new VkStorageBackend({ bridge: client });

    await expect(backend.write('{}')).rejects.toThrow('Invalid VK storage write response');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects bridge write errors as sanitized Error instances', async () => {
    const bridgeError = {
      error_type: 'api_error',
      error_data: {
        error_code: 15,
        error_msg: 'Access denied for user_id=123456789012',
        request_params: [{ key: 'value', value: 'private-save-payload' }],
      },
    };
    const { client } = createBridgeMock(async () => {
      throw bridgeError;
    });
    const backend = new VkStorageBackend({ bridge: client });

    const error: unknown = await backend.write('private-save-payload').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe('VK storage write failed (api_error, code 15)');
    expect(message).not.toContain('123456789012');
    expect(message).not.toContain('private-save-payload');
    expect((error as Error).cause).toBe(bridgeError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects values above 2236 characters before calling the bridge', async () => {
    const { client, send } = createBridgeMock(async () => ({ result: true }));
    const backend = new VkStorageBackend({ bridge: client });

    await expect(backend.write('a'.repeat(2_237))).rejects.toThrow(
      'VK storage value exceeds the 2236-character limit',
    );
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('accepts a value at the exact 2236-character boundary', async () => {
    const { client, send } = createBridgeMock(async () => ({ result: true }));
    const backend = new VkStorageBackend({ bridge: client });
    const value = 'a'.repeat(2_236);

    await expect(backend.write(value)).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledWith('VKWebAppStorageSet', { key: 'snowball_save', value });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects write on the default 10s timeout and clears the timer', async () => {
    const { client } = createDeferredBridge();
    const backend = new VkStorageBackend({ bridge: client });

    const pending = backend.write('{}');
    const assertion = expect(pending).rejects.toThrow('VK storage write timed out after 10000 ms');
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses the edited timeout for subsequent write calls', async () => {
    const { client } = createDeferredBridge();
    const backend = new VkStorageBackend({ bridge: client, timeoutMs: 5_000 });
    backend.timeoutMs = 100;

    const pending = backend.write('{}');
    const assertion = expect(pending).rejects.toThrow('VK storage write timed out after 100 ms');

    await vi.advanceTimersByTimeAsync(99);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['resolve', 'reject'] as const)(
    'ignores late write %s after timeout without unhandled rejections',
    async (settlement) => {
      const unhandled = captureUnhandledRejections();
      try {
        const { client, pending } = createDeferredBridge();
        const backend = new VkStorageBackend({ bridge: client, timeoutMs: 500 });

        const first = backend.write('{"revision":1}');
        const assertion = expect(first).rejects.toThrow('VK storage write timed out after 500 ms');
        await vi.advanceTimersByTimeAsync(500);
        await assertion;
        expect(vi.getTimerCount()).toBe(0);

        if (settlement === 'resolve') {
          pending[0]!.resolve({ result: true });
        } else {
          pending[0]!.reject({
            error_type: 'client_error',
            error_data: { error_code: 9, error_reason: 'late' },
          });
        }
        await vi.advanceTimersByTimeAsync(10_000);

        const second = backend.write('{"revision":2}');
        pending[1]!.resolve({ result: true });
        await expect(second).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
        expect(unhandled.reasons).toEqual([]);
      } finally {
        unhandled.stop();
      }
    },
  );
});

describe('VkStorageBackend isolation and queue integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('never falls back to localStorage on success, errors, malformed responses or timeouts', async () => {
    const storageMock = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(() => null),
      length: 0,
    };
    vi.stubGlobal('localStorage', storageMock);

    let mode: 'ok' | 'reject' | 'malformed' | 'hang' = 'ok';
    const { client } = createBridgeMock(() => {
      if (mode === 'reject') {
        return Promise.reject(new Error('VK unavailable'));
      }
      if (mode === 'malformed') {
        return Promise.resolve({ keys: 'broken' });
      }
      if (mode === 'hang') {
        return new Promise<unknown>(() => undefined);
      }
      return Promise.resolve({ keys: [], result: true });
    });
    const backend = new VkStorageBackend({ bridge: client, timeoutMs: 100 });

    await expect(backend.read()).resolves.toBeNull();
    await expect(backend.write('{}')).resolves.toBeUndefined();

    mode = 'reject';
    await expect(backend.read()).rejects.toThrow('VK storage read failed');
    await expect(backend.write('{}')).rejects.toThrow('VK storage write failed');

    mode = 'malformed';
    await expect(backend.read()).rejects.toThrow('Invalid VK storage read response');
    await expect(backend.write('{}')).rejects.toThrow('Invalid VK storage write response');

    mode = 'hang';
    const hangingRead = expect(backend.read()).rejects.toThrow('timed out');
    const hangingWrite = expect(backend.write('{}')).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(100);
    await Promise.all([hangingRead, hangingWrite]);

    await expect(backend.write('x'.repeat(2_237))).rejects.toThrow('exceeds');

    expect(storageMock.getItem).not.toHaveBeenCalled();
    expect(storageMock.setItem).not.toHaveBeenCalled();
    expect(storageMock.removeItem).not.toHaveBeenCalled();
    expect(storageMock.clear).not.toHaveBeenCalled();
    expect(storageMock.key).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not stall the SaveRepository write queue when a VK write times out', async () => {
    const { client, pending } = createDeferredBridge();
    const backend = new VkStorageBackend({ bridge: client, timeoutMs: 1_000 });
    const repository = new SaveRepository(backend);

    const firstSave = repository.save({ ...createDefaultSaveData(), revision: 1 });
    const secondSave = repository.save({ ...createDefaultSaveData(), revision: 2 });
    const firstAssertion = expect(firstSave).rejects.toThrow(
      'VK storage write timed out after 1000 ms',
    );

    await vi.advanceTimersByTimeAsync(1_000);
    await firstAssertion;
    expect(pending).toHaveLength(2);

    pending[1]!.resolve({ result: true });
    await expect(secondSave).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps Progression dirty after a failed VK write and persists on retrySave', async () => {
    let failWrites = true;
    const { client } = createBridgeMock(async (method, props) => {
      if (method === 'VKWebAppStorageGet') {
        return { keys: [] };
      }
      if (!('value' in props)) {
        throw new Error('Unexpected props');
      }
      if (failWrites) {
        throw {
          error_type: 'client_error',
          error_data: { error_code: 9, error_reason: 'Flood control' },
        };
      }
      return { result: true };
    });
    const progression = await Progression.create(
      new SaveRepository(new VkStorageBackend({ bridge: client })),
    );

    await expect(progression.setAudioEnabled(false)).resolves.toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(true);

    failWrites = false;
    await expect(progression.retrySave()).resolves.toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(progression.getSnapshot().settings.soundEnabled).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
