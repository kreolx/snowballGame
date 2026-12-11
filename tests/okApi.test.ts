import bridge from '@vkontakte/vk-bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_OK_API_TIMEOUT_MS, OkApi } from '../src/platform/OkApi';
import type { OkApiMethod, OkApiRequestMap, OkBridgeClient } from '../src/platform/OkApi';
import { VK_APP_ID } from '../src/platform/config';

const LOCAL_TOKEN = 'ok-local-token-abcdef123456';
const USER_ID_64 = '9007199254740993';

type SendHandler = (
  method: OkApiMethod,
  props: OkApiRequestMap[OkApiMethod],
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
  const client: OkBridgeClient = { send: send as unknown as OkBridgeClient['send'] };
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

function createHappyBridge(callResponse: unknown = [{ uid: 42 }]) {
  return createBridgeMock(async (method) =>
    method === 'VKWebAppGetAuthToken'
      ? { local_access_token: LOCAL_TOKEN, access_token: 'vk-token', scope: '' }
      : { response: callResponse },
  );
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

describe('OkApi configuration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exposes the documented 10s default timeout and validates positive finite timeoutMs', () => {
    const { client } = createHappyBridge();

    expect(DEFAULT_OK_API_TIMEOUT_MS).toBe(10_000);
    expect(() => new OkApi({ bridge: client, timeoutMs: 250 })).not.toThrow();

    for (const invalid of [
      0,
      -1,
      -0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(() => new OkApi({ bridge: client, timeoutMs: invalid })).toThrow(RangeError);
    }
  });

  it('accepts defaultBridge and a standard VKBridge send directly without an external cast', async () => {
    const handler = async (method: string): Promise<unknown> =>
      method === 'VKWebAppGetAuthToken'
        ? { local_access_token: LOCAL_TOKEN }
        : { response: [{ uid: 42 }] };
    const sendSpy = vi
      .spyOn(bridge, 'send')
      .mockImplementation(handler as unknown as typeof bridge.send);

    const fromDefaultBridge = new OkApi({ bridge });
    const fromStandardSend = new OkApi({ bridge: { send: bridge.send } });

    await expect(fromDefaultBridge.call('users.get')).resolves.toEqual([{ uid: 42 }]);
    await expect(fromStandardSend.call('users.get')).resolves.toEqual([{ uid: 42 }]);
    expect(sendSpy).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserves the bridge receiver when calling an injected send method', async () => {
    class StatefulBridge {
      readonly methods: OkApiMethod[] = [];

      async send(method: OkApiMethod, _props: OkApiRequestMap[OkApiMethod]): Promise<unknown> {
        this.methods.push(method);
        return method === 'VKWebAppGetAuthToken'
          ? { local_access_token: LOCAL_TOKEN }
          : { response: [{ uid: 42 }] };
      }
    }

    const client = new StatefulBridge();
    const api = new OkApi({ bridge: client as unknown as OkBridgeClient });

    await expect(api.call('users.get')).resolves.toEqual([{ uid: 42 }]);
    expect(client.methods).toEqual(['VKWebAppGetAuthToken', 'VKWebAppCallAPIMethod']);
  });

  it('uses @vkontakte/vk-bridge by default when no client is injected', async () => {
    const handler = async (method: string): Promise<unknown> =>
      method === 'VKWebAppGetAuthToken'
        ? { local_access_token: LOCAL_TOKEN }
        : { response: [{ uid: 42 }] };
    const sendSpy = vi
      .spyOn(bridge, 'send')
      .mockImplementation(handler as unknown as typeof bridge.send);
    const api = new OkApi();

    await expect(api.call('users.get')).resolves.toEqual([{ uid: 42 }]);
    expect(sendSpy).toHaveBeenNthCalledWith(1, 'VKWebAppGetAuthToken', {
      app_id: Number(VK_APP_ID),
      scope: '',
      append_local: true,
    });
    expect(sendSpy).toHaveBeenNthCalledWith(2, 'VKWebAppCallAPIMethod', {
      method: 'users.get',
      use_local: true,
      params: { access_token: LOCAL_TOKEN },
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('OkApi.call auth and API flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('requests a local token for the linked VK app_id, calls OK API with use_local and returns response', async () => {
    const response = [{ uid: 42, first_name: 'Иван', last_name: 'Петров' }];
    const { client, send } = createHappyBridge(response);
    const api = new OkApi({ bridge: client });

    const pending = api.call('users.get', { user_ids: USER_ID_64 }, 'friends,photos');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenNthCalledWith(1, 'VKWebAppGetAuthToken', {
      app_id: Number(VK_APP_ID),
      scope: 'friends,photos',
      append_local: true,
    });
    expect(vi.getTimerCount()).toBe(1);

    await expect(pending).resolves.toEqual(response);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(2, 'VKWebAppCallAPIMethod', {
      method: 'users.get',
      use_local: true,
      params: { user_ids: USER_ID_64, access_token: LOCAL_TOKEN },
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('defaults scope to an empty string and params to an empty object', async () => {
    const { client, send } = createHappyBridge({ uid: 7 });
    const api = new OkApi({ bridge: client });

    await expect(api.call('users.get')).resolves.toEqual({ uid: 7 });
    expect(send).toHaveBeenNthCalledWith(1, 'VKWebAppGetAuthToken', {
      app_id: Number(VK_APP_ID),
      scope: '',
      append_local: true,
    });
    expect(send).toHaveBeenNthCalledWith(2, 'VKWebAppCallAPIMethod', {
      method: 'users.get',
      use_local: true,
      params: { access_token: LOCAL_TOKEN },
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('omits v, application_secret_key and sig, overwrites caller access_token and keeps input intact', async () => {
    const { client, send } = createHappyBridge([]);
    const api = new OkApi({ bridge: client });
    const params = {
      user_ids: USER_ID_64,
      count: 5,
      access_token: 'caller-supplied-token',
      v: '5.131',
      application_secret_key: 'client-secret-must-not-leak',
      sig: 'client-signature',
    };
    const snapshot = { ...params };

    await expect(api.call('users.get', params)).resolves.toEqual([]);

    const authProps = send.mock.calls[0]?.[1];
    const callProps = send.mock.calls[1]?.[1];
    expect(authProps).toEqual({
      app_id: Number(VK_APP_ID),
      scope: '',
      append_local: true,
    });
    expect(callProps).toEqual({
      method: 'users.get',
      use_local: true,
      params: { user_ids: USER_ID_64, count: 5, access_token: LOCAL_TOKEN },
    });

    if (!callProps || !('use_local' in callProps)) {
      throw new Error('Expected VKWebAppCallAPIMethod props');
    }
    expect(callProps.params.access_token).toBe(LOCAL_TOKEN);
    expect('v' in callProps.params).toBe(false);
    expect('application_secret_key' in callProps.params).toBe(false);
    expect('sig' in callProps.params).toBe(false);
    expect(params).toEqual(snapshot);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['zero', 0],
    ['false', false],
    ['null', null],
    ['empty string', ''],
    ['empty array', []],
    ['object', { uid: 42 }],
  ] as const)('returns falsy and structured response (%s) unchanged', async (_label, response) => {
    const { client } = createHappyBridge(response);
    const api = new OkApi({ bridge: client });

    await expect(api.call('users.get')).resolves.toEqual(response);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('OkApi.call argument validation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([['empty string', ''], ['whitespace only', '  \t\n ']])(
    'rejects %s method before calling the bridge',
    async (_label, method) => {
      const { client, send } = createHappyBridge();
      const api = new OkApi({ bridge: client });

      await expect(api.call(method)).rejects.toThrow('OK API method must be a non-empty string');
      expect(send).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('rejects non-string method before calling the bridge', async () => {
    const { client, send } = createHappyBridge();
    const api = new OkApi({ bridge: client });

    await expect(api.call(42 as unknown as string)).rejects.toThrow(
      'OK API method must be a non-empty string',
    );
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['number', 123],
    ['null', null],
    ['object', { scope: 'friends' }],
  ])('rejects non-string scope (%s) before calling the bridge', async (_label, scope) => {
    const { client, send } = createHappyBridge();
    const api = new OkApi({ bridge: client });

    await expect(api.call('users.get', undefined, scope as unknown as string)).rejects.toThrow(
      'OK API scope must be a string',
    );
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['null', null],
    ['array', []],
    ['string', 'user_ids=1'],
    ['number', 42],
  ])('rejects non-object params (%s) before calling the bridge', async (_label, params) => {
    const { client, send } = createHappyBridge();
    const api = new OkApi({ bridge: client });

    await expect(
      api.call('users.get', params as unknown as Record<string, string | number>),
    ).rejects.toThrow('OK API params must be an object');
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['boolean', true],
    ['null', null],
    ['undefined', undefined],
    ['nested object', { nested: 1 }],
    ['array', [1]],
  ])('rejects invalid param value (%s) before calling the bridge', async (_label, value) => {
    const { client, send } = createHappyBridge();
    const api = new OkApi({ bridge: client });
    const params = { user_ids: value } as unknown as Record<string, string | number>;

    await expect(api.call('users.get', params)).rejects.toThrow(
      'OK API params must contain only string or finite number values',
    );
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('OkApi.call response validation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['null data', null],
    ['undefined data', undefined],
    ['array data', []],
    ['empty object', {}],
    ['VK access_token without local_access_token', { access_token: 'vk-only-token', scope: '' }],
    ['empty local_access_token', { local_access_token: '' }],
    ['numeric local_access_token', { local_access_token: 42 }],
    ['null local_access_token', { local_access_token: null }],
  ])(
    'rejects malformed auth response (%s) without calling the API method and clears the timer',
    async (_label, authResponse) => {
      const { client, send } = createBridgeMock(async () => authResponse);
      const api = new OkApi({ bridge: client });

      const error: unknown = await api.call('users.get').catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Invalid OK API auth token response');
      expect(send).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledWith('VKWebAppGetAuthToken', {
        app_id: Number(VK_APP_ID),
        scope: '',
        append_local: true,
      });
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each([
    ['null data', null],
    ['undefined data', undefined],
    ['array data', []],
    ['missing response', {}],
    ['error payload instead of response', { error: { error_code: 15 } }],
  ])('rejects malformed call response (%s) and clears the timer', async (_label, callResponse) => {
    const { client, send } = createBridgeMock(async (method) =>
      method === 'VKWebAppGetAuthToken' ? { local_access_token: LOCAL_TOKEN } : callResponse,
    );
    const api = new OkApi({ bridge: client });

    await expect(api.call('users.get')).rejects.toThrow('Invalid OK API call response');
    expect(send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('OkApi.call bridge errors and timeouts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sanitizes async auth rejections without exposing cause and skips the API call', async () => {
    const bridgeError = {
      error_type: 'api_error',
      error_data: {
        error_code: 15,
        error_msg: `Access denied for token=${LOCAL_TOKEN} user_id=${USER_ID_64}`,
        request_params: [{ key: 'access_token', value: LOCAL_TOKEN }],
      },
    };
    const { client, send } = createBridgeMock(async () => {
      throw bridgeError;
    });
    const api = new OkApi({ bridge: client });

    const error: unknown = await api.call('users.get').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe('OK API auth failed (api_error, code 15)');
    expect(message).not.toContain(LOCAL_TOKEN);
    expect(message).not.toContain(USER_ID_64);
    expect(message).not.toContain('access_token');
    expect((error as Error).cause).toBeUndefined();
    expect('cause' in (error as Error)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sanitizes synchronous auth throws without exposing cause and skips the API call', async () => {
    const { client, send } = createBridgeMock(() => {
      throw new Error(`Sync auth failure with token=${LOCAL_TOKEN} user_id=${USER_ID_64}`);
    });
    const api = new OkApi({ bridge: client });

    const error: unknown = await api.call('users.get').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('OK API auth failed');
    expect((error as Error).message).not.toContain(LOCAL_TOKEN);
    expect((error as Error).message).not.toContain(USER_ID_64);
    expect((error as Error).cause).toBeUndefined();
    expect('cause' in (error as Error)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sanitizes async API call rejections without exposing cause, token or PII', async () => {
    const bridgeError = {
      error_type: 'client_error',
      error_data: {
        error_code: 9,
        error_reason: 'Flood control',
        error_description: `token=${LOCAL_TOKEN} user_id=${USER_ID_64}`,
        request_params: [{ key: 'user_ids', value: USER_ID_64 }],
      },
    };
    const { client, send } = createBridgeMock(async (method) => {
      if (method === 'VKWebAppGetAuthToken') {
        return { local_access_token: LOCAL_TOKEN };
      }
      throw bridgeError;
    });
    const api = new OkApi({ bridge: client });

    const error: unknown = await api.call('users.get', { user_ids: USER_ID_64 }).catch(
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe('OK API call failed (client_error, code 9)');
    expect(message).not.toContain(LOCAL_TOKEN);
    expect(message).not.toContain(USER_ID_64);
    expect(message).not.toContain('Flood control');
    expect((error as Error).cause).toBeUndefined();
    expect('cause' in (error as Error)).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sanitizes synchronous API call throws without exposing cause, token or PII', async () => {
    const { client, send } = createBridgeMock((method) => {
      if (method === 'VKWebAppGetAuthToken') {
        return Promise.resolve({ local_access_token: LOCAL_TOKEN });
      }
      throw new Error(`Sync call failure with token=${LOCAL_TOKEN}`);
    });
    const api = new OkApi({ bridge: client });

    const error: unknown = await api.call('users.get').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('OK API call failed');
    expect((error as Error).message).not.toContain(LOCAL_TOKEN);
    expect((error as Error).cause).toBeUndefined();
    expect('cause' in (error as Error)).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects auth on the default 10s timeout, clears the timer and never calls the API method', async () => {
    const { client, send, pending } = createDeferredBridge();
    const api = new OkApi({ bridge: client });

    const request = api.call('users.get');
    const assertion = expect(request).rejects.toThrow('OK API auth timed out after 10000 ms');
    expect(send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(vi.getTimerCount()).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);

    pending[0]!.resolve({ local_access_token: LOCAL_TOKEN });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('rejects API call on the default 10s timeout and clears the timer', async () => {
    const callDeferred = createDeferred<unknown>();
    const { client, send } = createBridgeMock(async (method) =>
      method === 'VKWebAppGetAuthToken' ? { local_access_token: LOCAL_TOKEN } : callDeferred.promise,
    );
    const api = new OkApi({ bridge: client });

    const request = api.call('users.get');
    const assertion = expect(request).rejects.toThrow('OK API call timed out after 10000 ms');
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('applies a custom timeoutMs to both auth and API call requests', async () => {
    const authBridge = createDeferredBridge();
    const authApi = new OkApi({ bridge: authBridge.client, timeoutMs: 500 });
    const authRequest = authApi.call('users.get');
    const authAssertion = expect(authRequest).rejects.toThrow('OK API auth timed out after 500 ms');

    await vi.advanceTimersByTimeAsync(499);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await authAssertion;
    expect(authBridge.send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    const callDeferred = createDeferred<unknown>();
    const callBridge = createBridgeMock(async (method) =>
      method === 'VKWebAppGetAuthToken' ? { local_access_token: LOCAL_TOKEN } : callDeferred.promise,
    );
    const callApi = new OkApi({ bridge: callBridge.client, timeoutMs: 500 });
    const callRequest = callApi.call('users.get');
    const callAssertion = expect(callRequest).rejects.toThrow('OK API call timed out after 500 ms');

    await vi.advanceTimersByTimeAsync(499);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await callAssertion;
    expect(callBridge.send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['resolve', 'reject'] as const)(
    'ignores late auth %s after timeout without unhandled rejections or an API call',
    async (settlement) => {
      const unhandled = captureUnhandledRejections();
      try {
        const { client, send, pending } = createDeferredBridge();
        const api = new OkApi({ bridge: client, timeoutMs: 500 });

        const first = api.call('users.get');
        const assertion = expect(first).rejects.toThrow('OK API auth timed out after 500 ms');
        await vi.advanceTimersByTimeAsync(500);
        await assertion;
        expect(vi.getTimerCount()).toBe(0);

        if (settlement === 'resolve') {
          pending[0]!.resolve({ local_access_token: LOCAL_TOKEN });
        } else {
          pending[0]!.reject({
            error_type: 'client_error',
            error_data: { error_code: 9, error_reason: 'late' },
          });
        }
        await vi.advanceTimersByTimeAsync(10_000);

        expect(send).toHaveBeenCalledTimes(1);
        expect(unhandled.reasons).toEqual([]);
      } finally {
        unhandled.stop();
      }
    },
  );

  it.each(['resolve', 'reject'] as const)(
    'ignores late API call %s after timeout without unhandled rejections and allows a later call',
    async (settlement) => {
      const unhandled = captureUnhandledRejections();
      try {
        const callDeferred = createDeferred<unknown>();
        let hangNextCall = true;
        const { client, send } = createBridgeMock(async (method) => {
          if (method === 'VKWebAppGetAuthToken') {
            return { local_access_token: LOCAL_TOKEN };
          }
          if (hangNextCall) {
            hangNextCall = false;
            return callDeferred.promise;
          }
          return { response: [{ uid: 42 }] };
        });
        const api = new OkApi({ bridge: client, timeoutMs: 500 });

        const first = api.call('users.get');
        const assertion = expect(first).rejects.toThrow('OK API call timed out after 500 ms');
        await vi.advanceTimersByTimeAsync(500);
        await assertion;
        expect(vi.getTimerCount()).toBe(0);

        if (settlement === 'resolve') {
          callDeferred.resolve({ response: [{ uid: 999 }] });
        } else {
          callDeferred.reject({
            error_type: 'client_error',
            error_data: { error_code: 9, error_reason: 'late' },
          });
        }
        await vi.advanceTimersByTimeAsync(10_000);

        await expect(api.call('users.get')).resolves.toEqual([{ uid: 42 }]);
        expect(send).toHaveBeenCalledTimes(4);
        expect(vi.getTimerCount()).toBe(0);
        expect(unhandled.reasons).toEqual([]);
      } finally {
        unhandled.stop();
      }
    },
  );

  it('never writes tokens or PII to the console on failures', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let mode: 'auth-reject' | 'auth-malformed' | 'call-reject' | 'call-malformed' = 'auth-reject';
    const { client } = createBridgeMock(async (method) => {
      if (mode === 'auth-reject') {
        throw new Error(`auth failed token=${LOCAL_TOKEN} user=${USER_ID_64}`);
      }
      if (mode === 'auth-malformed') {
        return { local_access_token: 123, user_id: USER_ID_64 };
      }
      if (method === 'VKWebAppGetAuthToken') {
        return { local_access_token: LOCAL_TOKEN };
      }
      if (mode === 'call-reject') {
        throw { error_type: 'api_error', error_data: { error_code: 15, error_msg: LOCAL_TOKEN } };
      }
      return { payload: LOCAL_TOKEN };
    });
    const api = new OkApi({ bridge: client });

    await expect(api.call('users.get', { user_ids: USER_ID_64 })).rejects.toThrow();
    mode = 'auth-malformed';
    await expect(api.call('users.get', { user_ids: USER_ID_64 })).rejects.toThrow();
    mode = 'call-reject';
    await expect(api.call('users.get', { user_ids: USER_ID_64 })).rejects.toThrow();
    mode = 'call-malformed';
    await expect(api.call('users.get', { user_ids: USER_ID_64 })).rejects.toThrow();

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
