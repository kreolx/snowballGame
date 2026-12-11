import type {
  AnyReceiveMethodName,
  AnyRequestMethodName,
  MobileUpdateConfigData,
  ReceiveData,
  VKBridgeEvent,
  VKBridgeSend,
  VKBridgeSubscribeHandler,
  VKUpdateConfigData,
} from '@vkontakte/vk-bridge';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VK_AD_TIMEOUT_MS,
  VK_BANNER_INSET_BOTTOM_VAR,
  VK_INIT_TIMEOUT_MS,
  VK_INTERSTITIAL_SHOW_TIMEOUT_MS,
  VK_SHARE_TIMEOUT_MS,
  VK_SAFE_AREA_INSET_VARS,
  VkPlatform,
} from '../src/platform/VkPlatform';
import type { VkBridgeClient } from '../src/platform/VkPlatform';
import { OK_APP_URL, VK_APP_ID } from '../src/platform/config';
import { VkStorageBackend } from '../src/platform/VkStorageBackend';

function createMobileConfig(insets?: MobileUpdateConfigData['insets']): MobileUpdateConfigData {
  return {
    app_id: VK_APP_ID,
    appearance: 'light',
    scheme: 'bright_light',
    app: 'vkclient',
    ...(insets === undefined ? {} : { insets }),
  };
}

function createWebConfig(apiHost = 'api.vk.ru'): VKUpdateConfigData {
  return {
    app_id: VK_APP_ID,
    appearance: 'dark',
    scheme: 'vkcom_dark',
    viewport_width: 1280,
    viewport_height: 800,
    api_host: apiHost,
    is_layer: false,
  };
}

function createBannerPayload(
  overrides: Record<string, unknown> = {},
): ReceiveData<'VKWebAppShowBannerAd'> {
  return {
    result: true,
    banner_location: 'bottom',
    layout_type: 'overlay',
    banner_height: 80,
    ...overrides,
  } as ReceiveData<'VKWebAppShowBannerAd'>;
}

function createMockBridge(options?: {
  onSend?: (method: AnyRequestMethodName, params?: unknown) => Promise<unknown> | unknown;
  onSubscribe?: () => void;
  onUnsubscribe?: () => void;
}) {
  const listeners = new Set<VKBridgeSubscribeHandler>();
  const calls: string[] = [];

  const send = vi.fn(async (method: AnyRequestMethodName, params?: unknown) => {
    calls.push(`send:${method}`);
    if (options?.onSend) {
      return options.onSend(method, params);
    }
    return { result: true };
  });

  const subscribe = vi.fn((listener: VKBridgeSubscribeHandler) => {
    calls.push('subscribe');
    options?.onSubscribe?.();
    listeners.add(listener);
  });

  const unsubscribe = vi.fn((listener: VKBridgeSubscribeHandler) => {
    calls.push('unsubscribe');
    options?.onUnsubscribe?.();
    listeners.delete(listener);
  });

  const client: VkBridgeClient = {
    send: send as unknown as VKBridgeSend,
    subscribe,
    unsubscribe,
  };

  const dispatch = (event: VKBridgeEvent<AnyReceiveMethodName>): void => {
    for (const listener of [...listeners]) {
      listener(event);
    }
  };

  return {
    client,
    calls,
    send,
    subscribe,
    unsubscribe,
    listenerCount: () => listeners.size,
    emit<M extends AnyReceiveMethodName>(type: M, data: ReceiveData<M>): void {
      dispatch({ detail: { type, data } } as VKBridgeEvent<AnyReceiveMethodName>);
    },
    emitRaw: dispatch,
  };
}

function stubFakeDocument() {
  const properties = new Map<string, string>();
  const style = {
    setProperty: vi.fn((name: string, value: string) => {
      properties.set(name, String(value));
    }),
    removeProperty: vi.fn((name: string) => {
      const previous = properties.get(name) ?? '';
      properties.delete(name);
      return previous;
    }),
    getPropertyValue: vi.fn((name: string) => properties.get(name) ?? ''),
  };
  vi.stubGlobal('document', { documentElement: { style } });
  return { properties, style };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('VkPlatform host', () => {
  it('defaults to the vk host when constructed with only a bridge client', () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    expect(platform.kind).toBe('vk');
    expect(platform.saveBackend).toBeInstanceOf(VkStorageBackend);
    platform.dispose();
  });

  it('sets kind from the second host argument and keeps VK storage and init working for ok', async () => {
    const vkBridge = createMockBridge();
    const vkPlatform = new VkPlatform(vkBridge.client, 'vk');
    expect(vkPlatform.kind).toBe('vk');
    expect(vkPlatform.saveBackend).toBeInstanceOf(VkStorageBackend);
    vkPlatform.dispose();

    const okBridge = createMockBridge();
    const okPlatform = new VkPlatform(okBridge.client, 'ok');

    expect(okPlatform.kind).toBe('ok');
    expect(okPlatform.saveBackend).toBeInstanceOf(VkStorageBackend);

    await expect(okPlatform.init()).resolves.toBeUndefined();
    expect(okBridge.send).toHaveBeenCalledTimes(1);
    expect(okBridge.send).toHaveBeenCalledWith('VKWebAppInit', {});
    okPlatform.dispose();
  });
});

describe('VkPlatform callOkApi', () => {
  it('rejects callOkApi for the default and explicit vk hosts without sending bridge requests', async () => {
    const bridge = createMockBridge();
    const defaultPlatform = new VkPlatform(bridge.client);
    const vkPlatform = new VkPlatform(bridge.client, 'vk');

    await expect(defaultPlatform.callOkApi('users.get')).rejects.toBeInstanceOf(Error);
    await expect(
      vkPlatform.callOkApi('users.get', { user_ids: '9007199254740993' }, 'friends'),
    ).rejects.toBeInstanceOf(Error);

    expect(bridge.send).not.toHaveBeenCalled();
    defaultPlatform.dispose();
    vkPlatform.dispose();
  });

  it('sends only VKWebAppInit on init and lazily runs auth then API call on callOkApi for the ok host', async () => {
    const localToken = 'ok-local-token-abcdef123456';
    const apiResponse = [{ uid: 42, first_name: 'Иван' }];
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppGetAuthToken') {
          return { local_access_token: localToken };
        }
        if (method === 'VKWebAppCallAPIMethod') {
          return { response: apiResponse };
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client, 'ok');

    await expect(platform.init()).resolves.toBeUndefined();
    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppInit', {});

    await expect(
      platform.callOkApi('users.get', { user_ids: '9007199254740993' }, 'friends,photos'),
    ).resolves.toEqual(apiResponse);

    expect(bridge.send).toHaveBeenCalledTimes(3);
    expect(bridge.send).toHaveBeenNthCalledWith(1, 'VKWebAppInit', {});
    expect(bridge.send).toHaveBeenNthCalledWith(2, 'VKWebAppGetAuthToken', {
      app_id: Number(VK_APP_ID),
      scope: 'friends,photos',
      append_local: true,
    });
    expect(bridge.send).toHaveBeenNthCalledWith(3, 'VKWebAppCallAPIMethod', {
      method: 'users.get',
      use_local: true,
      params: { user_ids: '9007199254740993', access_token: localToken },
    });
    platform.dispose();
  });

  it('rejects callOkApi after dispose without new bridge requests for the ok host', async () => {
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppGetAuthToken') {
          return { local_access_token: 'ok-local-token' };
        }
        return method === 'VKWebAppCallAPIMethod' ? { response: [] } : { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client, 'ok');

    await platform.init();
    await expect(platform.callOkApi('users.get')).resolves.toEqual([]);
    expect(bridge.send).toHaveBeenCalledTimes(3);

    platform.dispose();

    await expect(platform.callOkApi('users.get')).rejects.toThrow(
      'OK API is available only inside Odnoklassniki',
    );
    expect(bridge.send).toHaveBeenCalledTimes(3);
  });
});

describe('VkPlatform init', () => {
  it('subscribes before sending VKWebAppInit once and awaits its completion', async () => {
    let resolveInit: (() => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppInit') {
          return new Promise<void>((resolve) => {
            resolveInit = resolve;
          });
        }
        return { result: true };
      },
    });

    const platform = new VkPlatform(bridge.client);
    expect(bridge.calls).toEqual(['subscribe']);
    expect(bridge.listenerCount()).toBe(1);

    let settled = false;
    const firstInit = platform.init().then(() => {
      settled = true;
    });
    const secondInit = platform.init();

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppInit', {});
    expect(bridge.calls).toEqual(['subscribe', 'send:VKWebAppInit']);

    await Promise.resolve();
    expect(settled).toBe(false);

    resolveInit?.();
    await Promise.all([firstInit, secondInit]);
    expect(settled).toBe(true);

    await platform.init();
    expect(bridge.send).toHaveBeenCalledTimes(1);
    platform.dispose();
  });

  it('completes a hung VKWebAppInit after VK_INIT_TIMEOUT_MS and keeps init idempotent', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = createMockBridge({
      onSend: () => new Promise(() => undefined),
    });
    const platform = new VkPlatform(bridge.client);

    expect(VK_INIT_TIMEOUT_MS).toBe(10_000);
    let settled = false;
    const firstInit = platform.init().then(() => {
      settled = true;
    });
    const secondInit = platform.init();

    expect(bridge.calls).toEqual(['subscribe', 'send:VKWebAppInit']);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppInit', {});
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    expect(platform.initError).toBeNull();
    expect(warn).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await expect(firstInit).resolves.toBeUndefined();
    await expect(secondInit).resolves.toBeUndefined();

    expect(settled).toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(platform.initError).toBeInstanceOf(Error);
    expect((platform.initError as Error).message).toBe('VKWebAppInit timed out after 10000 ms');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('VKWebAppInit failed', platform.initError);
    expect(vi.getTimerCount()).toBe(0);

    await platform.init();
    expect(bridge.send).toHaveBeenCalledTimes(1);
    platform.dispose();
  });

  it('clears the init timer when VKWebAppInit resolves before the deadline', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let resolveInit: (() => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise<void>((resolve) => {
          resolveInit = resolve;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const initPromise = platform.init();
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS - 1);
    resolveInit?.();
    await expect(initPromise).resolves.toBeUndefined();

    expect(platform.initError).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS);
    expect(platform.initError).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    platform.dispose();
  });

  it('clears the init timer when VKWebAppInit rejects before the deadline', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppInitFailed');
    let rejectInit: ((reason: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise((_resolve, reject) => {
          rejectInit = reject;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const initPromise = platform.init();
    expect(vi.getTimerCount()).toBe(1);

    rejectInit?.(failure);
    await expect(initPromise).resolves.toBeUndefined();

    expect(platform.initError).toBe(failure);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS);
    expect(platform.initError).toBe(failure);
    expect(warn).toHaveBeenCalledTimes(1);
    platform.dispose();
  });

  it('ignores a late VKWebAppInit resolve after timeout without changing state', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let lateResolve: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise((resolve) => {
          lateResolve = resolve;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const initPromise = platform.init();
    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS);
    await initPromise;

    const timeoutError = platform.initError;
    expect(timeoutError).toBeInstanceOf(Error);
    expect(warn).toHaveBeenCalledTimes(1);

    lateResolve?.({ result: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(platform.initError).toBe(timeoutError);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    platform.dispose();
  });

  it('handles a late VKWebAppInit reject after timeout without unhandled rejection or state change', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let lateReject: ((reason: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise((_resolve, reject) => {
          lateReject = reject;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const initPromise = platform.init();
    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS);
    await initPromise;

    const timeoutError = platform.initError;
    expect(timeoutError).toBeInstanceOf(Error);
    expect(warn).toHaveBeenCalledTimes(1);

    lateReject?.(new Error('late bridge rejection'));
    await vi.advanceTimersByTimeAsync(0);

    expect(platform.initError).toBe(timeoutError);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    platform.dispose();
  });

  it('clears a pending init timer on dispose without recording a failure', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = createMockBridge({
      onSend: () => new Promise(() => undefined),
    });
    const platform = new VkPlatform(bridge.client);

    const initPromise = platform.init();
    expect(vi.getTimerCount()).toBe(1);

    platform.dispose();
    await expect(initPromise).resolves.toBeUndefined();

    expect(vi.getTimerCount()).toBe(0);
    expect(platform.initError).toBeNull();
    expect(warn).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(VK_INIT_TIMEOUT_MS);
    expect(platform.initError).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('receives VKWebAppUpdateConfig pushed synchronously during VKWebAppInit', async () => {
    const dom = stubFakeDocument();
    let bridge: ReturnType<typeof createMockBridge>;
    bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppInit') {
          bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 59, right: 0, bottom: 34, left: 0 }));
        }
        return { result: true };
      },
    });

    const platform = new VkPlatform(bridge.client);
    await platform.init();

    expect(platform.config?.app_id).toBe(VK_APP_ID);
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.top)).toBe('59px');
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.bottom)).toBe('34px');
    platform.dispose();
  });

  it('never sends API requests during init or config updates', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    await platform.init();
    bridge.emit('VKWebAppUpdateConfig', createWebConfig('api.vk.com'));
    bridge.emit('VKWebAppViewHide', {});
    bridge.emit('VKWebAppViewRestore', {});

    const methods = bridge.send.mock.calls.map(([method]) => method);
    expect(methods).toEqual(['VKWebAppInit']);
    expect(methods).not.toContain('VKWebAppCallAPIMethod');
    platform.dispose();
  });
});

describe('VkPlatform visibility', () => {
  it('tracks VKWebAppViewHide and VKWebAppViewRestore and notifies listeners once per change', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.init();

    const listener = vi.fn();
    const secondListener = vi.fn();
    platform.onVisibilityChange(listener);
    platform.onVisibilityChange(secondListener);

    expect(platform.isHidden()).toBe(false);

    bridge.emit('VKWebAppViewHide', {});
    expect(platform.isHidden()).toBe(true);
    expect(listener).toHaveBeenLastCalledWith(true);

    bridge.emit('VKWebAppViewHide', {});
    expect(listener).toHaveBeenCalledTimes(1);

    bridge.emit('VKWebAppViewRestore', {});
    expect(platform.isHidden()).toBe(false);
    expect(listener).toHaveBeenLastCalledWith(false);
    expect(listener).toHaveBeenCalledTimes(2);

    bridge.emit('VKWebAppViewRestore', {});
    expect(listener).toHaveBeenCalledTimes(2);
    expect(secondListener).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('supports independent unsubscribe and isolates listener errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.init();

    const failing = vi.fn(() => {
      throw new Error('listener boom');
    });
    const removed = vi.fn();
    const active = vi.fn();

    platform.onVisibilityChange(failing);
    const unsubscribeRemoved = platform.onVisibilityChange(removed);
    platform.onVisibilityChange(active);
    unsubscribeRemoved();
    unsubscribeRemoved();

    expect(() => bridge.emit('VKWebAppViewHide', {})).not.toThrow();
    expect(failing).toHaveBeenCalledTimes(1);
    expect(removed).not.toHaveBeenCalled();
    expect(active).toHaveBeenCalledWith(true);
    platform.dispose();
  });
});

describe('VkPlatform config and safe area insets', () => {
  it('stores mobile config and applies insets as px CSS variables on documentElement', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.init();

    expect(dom.properties.size).toBe(0);
    const config = createMobileConfig({ top: 47.5, right: 2, bottom: 34, left: 1 });
    bridge.emit('VKWebAppUpdateConfig', config);

    expect(platform.config).toEqual(config);
    expect(platform.apiHost).toBeNull();
    expect(dom.properties.get('--vk-safe-area-inset-top')).toBe('47.5px');
    expect(dom.properties.get('--vk-safe-area-inset-right')).toBe('2px');
    expect(dom.properties.get('--vk-safe-area-inset-bottom')).toBe('34px');
    expect(dom.properties.get('--vk-safe-area-inset-left')).toBe('1px');

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 0, right: 0, bottom: 20, left: 0 }));
    expect(dom.properties.get('--vk-safe-area-inset-top')).toBe('0px');
    expect(dom.properties.get('--vk-safe-area-inset-bottom')).toBe('20px');
    platform.dispose();
  });

  it('sanitizes negative and non-finite inset values to 0px', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    bridge.emit(
      'VKWebAppUpdateConfig',
      createMobileConfig({
        top: -10,
        right: Number.NaN,
        bottom: Number.POSITIVE_INFINITY,
        left: 12,
      }),
    );

    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.top)).toBe('0px');
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.right)).toBe('0px');
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.bottom)).toBe('0px');
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.left)).toBe('12px');
    platform.dispose();
  });

  it('stores web config and api_host without touching CSS vars when insets are absent', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    const config = createWebConfig('api.vk.ru');
    bridge.emit('VKWebAppUpdateConfig', config);

    expect(platform.config).toEqual(config);
    expect(platform.apiHost).toBe('api.vk.ru');
    expect(dom.properties.size).toBe(0);
    expect(dom.style.setProperty).not.toHaveBeenCalled();

    bridge.emit('VKWebAppUpdateConfig', createWebConfig(''));
    expect(platform.apiHost).toBeNull();
    platform.dispose();
  });

  it('removes applied CSS vars when a later config omits insets or sets insets to null', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.init();

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 47, right: 0, bottom: 34, left: 0 }));
    expect(dom.properties.size).toBe(4);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig());
    expect(dom.properties.size).toBe(0);
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(4);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 20, right: 1, bottom: 10, left: 2 }));
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.top)).toBe('20px');
    expect(dom.properties.size).toBe(4);

    bridge.emit(
      'VKWebAppUpdateConfig',
      { ...createMobileConfig(), insets: null } as unknown as MobileUpdateConfigData,
    );
    expect(dom.properties.size).toBe(0);
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(8);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 44, right: 0, bottom: 0, left: 0 }));
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.top)).toBe('44px');

    platform.dispose();
    expect(dom.properties.size).toBe(0);
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(12);
  });

  it('does not touch CSS vars when insets were never applied', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    bridge.emit('VKWebAppUpdateConfig', createWebConfig());
    bridge.emit('VKWebAppUpdateConfig', createMobileConfig());
    bridge.emit(
      'VKWebAppUpdateConfig',
      { ...createMobileConfig(), insets: null } as unknown as MobileUpdateConfigData,
    );
    platform.dispose();

    expect(dom.properties.size).toBe(0);
    expect(dom.style.setProperty).not.toHaveBeenCalled();
    expect(dom.style.removeProperty).not.toHaveBeenCalled();
  });

  it('clears applied insets once and does not remove them again on later configs or dispose', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 30, right: 0, bottom: 10, left: 0 }));
    expect(dom.properties.size).toBe(4);

    bridge.emit('VKWebAppUpdateConfig', createWebConfig());
    expect(dom.properties.size).toBe(0);
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(4);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig());
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(4);

    expect(() => platform.dispose()).not.toThrow();
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(4);
  });

  it('ignores malformed config payloads without breaking later events', async () => {
    const dom = stubFakeDocument();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    expect(() => {
      bridge.emitRaw({ detail: { type: 'VKWebAppUpdateConfig', data: null } } as never);
      bridge.emitRaw({ detail: { type: 'VKWebAppUpdateConfig', data: 42 } } as never);
      bridge.emitRaw({
        detail: { type: 'VKWebAppUpdateConfig', data: { insets: 'none' } },
      } as never);
    }).not.toThrow();

    expect(platform.config).toBeNull();
    expect(dom.properties.size).toBe(0);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 10, right: 0, bottom: 0, left: 0 }));
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.top)).toBe('10px');
    expect(warn).not.toHaveBeenCalled();
    platform.dispose();
  });

  it('works when document is unavailable', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    expect(() => {
      bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 44, right: 0, bottom: 34, left: 0 }));
      platform.dispose();
    }).not.toThrow();
    expect(platform.config?.app_id).toBe(VK_APP_ID);
  });

  it('keeps config null after ok init until UpdateConfig and never triggers OK API requests on view or config events', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client, 'ok');

    await platform.init();
    expect(platform.config).toBeNull();

    bridge.emit('VKWebAppViewHide', {});
    expect(platform.isHidden()).toBe(true);
    bridge.emit('VKWebAppViewRestore', {});
    expect(platform.isHidden()).toBe(false);

    bridge.emit(
      'VKWebAppUpdateConfig',
      createMobileConfig({ top: 24, right: 0, bottom: 16, left: 0 }),
    );
    expect(platform.config?.app_id).toBe(VK_APP_ID);
    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.top)).toBe('24px');

    const methods = bridge.send.mock.calls.map(([method]) => method);
    expect(methods).not.toContain('VKWebAppGetAuthToken');
    expect(methods).not.toContain('VKWebAppCallAPIMethod');
    platform.dispose();
  });
});

describe('VkPlatform dispose', () => {
  it('unsubscribes the bridge handler, clears listeners and removes CSS vars idempotently', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.init();

    const listener = vi.fn();
    platform.onVisibilityChange(listener);
    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 47, right: 0, bottom: 34, left: 0 }));
    expect(dom.properties.size).toBe(4);

    const subscribedHandler = bridge.subscribe.mock.calls[0]?.[0];
    expect(subscribedHandler).toBeDefined();

    platform.dispose();
    platform.dispose();

    expect(bridge.unsubscribe).toHaveBeenCalledTimes(1);
    expect(bridge.unsubscribe).toHaveBeenCalledWith(subscribedHandler);
    expect(bridge.listenerCount()).toBe(0);
    expect(dom.properties.size).toBe(0);
    expect(dom.style.removeProperty).toHaveBeenCalledTimes(4);

    bridge.emit('VKWebAppViewHide', {});
    expect(listener).not.toHaveBeenCalled();
    expect(platform.isHidden()).toBe(false);
  });

  it('keeps late subscriptions and init calls safe no-ops after dispose', async () => {
    stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    const listener = vi.fn();

    platform.dispose();
    const unsubscribe = platform.onVisibilityChange(listener);

    await expect(platform.init()).resolves.toBeUndefined();
    expect(() => unsubscribe()).not.toThrow();
    expect(bridge.send).not.toHaveBeenCalled();
    expect(bridge.listenerCount()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('VkPlatform Bridge errors', () => {
  it('handles VKWebAppInit rejection without unhandled rejection or blocked startup', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppInitFailed');
    const bridge = createMockBridge({
      onSend: () => Promise.reject(failure),
    });
    const platform = new VkPlatform(bridge.client);

    void platform.init();
    await new Promise((resolve) => setTimeout(resolve, 0));

    await expect(platform.init()).resolves.toBeUndefined();
    expect(platform.initError).toBe(failure);
    expect(warn).toHaveBeenCalledWith('VKWebAppInit failed', failure);
    expect(bridge.send).toHaveBeenCalledTimes(1);

    expect(() => platform.dispose()).not.toThrow();
    expect(bridge.listenerCount()).toBe(0);
  });

  it('handles synchronous bridge.send errors', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('bridge unavailable');
    const bridge = createMockBridge({
      onSend: () => {
        throw failure;
      },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.init()).resolves.toBeUndefined();
    expect(platform.initError).toBe(failure);
    platform.dispose();
  });

  it('survives subscribe and unsubscribe failures', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = createMockBridge();
    bridge.subscribe.mockImplementation(() => {
      throw new Error('subscribe failed');
    });
    const platform = new VkPlatform(bridge.client);

    bridge.subscribe.mockImplementation((listener: VKBridgeSubscribeHandler) => {
      bridge.client.subscribe(listener);
    });

    expect(() => platform.dispose()).not.toThrow();

    const failingUnsubscribe = createMockBridge({
      onUnsubscribe: () => {
        throw new Error('unsubscribe failed');
      },
    });
    const second = new VkPlatform(failingUnsubscribe.client);
    expect(() => second.dispose()).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});

describe('VkPlatform sharing', () => {
  it('sends VKWebAppShare without an explicit link and resolves true on the VK result', async () => {
    const bridge = createMockBridge({
      onSend: () => [{ type: 'message', users: [] }],
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.share()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShare', {});
    platform.dispose();
  });

  it('sends VKWebAppShare without an explicit link for an explicit vk host', async () => {
    const bridge = createMockBridge({
      onSend: () => [{ type: 'message', users: [] }],
    });
    const platform = new VkPlatform(bridge.client, 'vk');

    await expect(platform.share()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShare', {});
    platform.dispose();
  });

  it('sends VKWebAppShare with the OK app link for the ok host and resolves true on success', async () => {
    const bridge = createMockBridge({
      onSend: () => [{ type: 'message', users: [] }],
    });
    const platform = new VkPlatform(bridge.client, 'ok');

    await expect(platform.share()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShare', { link: OK_APP_URL });
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShare', {
      link: 'https://ok.ru/app/512005303575',
    });
    platform.dispose();
  });

  it('returns false and warns when sharing rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppShareFailed');
    const bridge = createMockBridge({
      onSend: () => Promise.reject(failure),
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.share()).resolves.toBe(false);

    expect(warn).toHaveBeenCalledWith('VKWebAppShare failed', failure);
    platform.dispose();
  });

  it('resolves false without a bridge call after dispose', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    platform.dispose();

    await expect(platform.share()).resolves.toBe(false);
    expect(bridge.send).not.toHaveBeenCalled();
  });

  it('times out a silent share request and allows a later attempt', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let shareCalls = 0;
    const bridge = createMockBridge({
      onSend: () => {
        shareCalls += 1;
        return shareCalls === 1
          ? new Promise(() => undefined)
          : Promise.resolve([{ type: 'link' }]);
      },
    });
    const platform = new VkPlatform(bridge.client);

    const firstShare = platform.share();
    let settled = false;
    void firstShare.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(VK_SHARE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await expect(firstShare).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(`VKWebAppShare timed out after ${VK_SHARE_TIMEOUT_MS} ms`);
    expect(vi.getTimerCount()).toBe(0);

    await expect(platform.share()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });
});

describe('VkPlatform interstitial ads', () => {
  it('sends VKWebAppShowNativeAds with interstitial format and reports success', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showInterstitial()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShowNativeAds', { ad_format: 'interstitial' });
    platform.dispose();
  });

  it('returns false and warns when the interstitial reports result false', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = createMockBridge({
      onSend: () => ({ result: false }),
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showInterstitial()).resolves.toBe(false);

    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShowNativeAds', { ad_format: 'interstitial' });
    expect(warn).toHaveBeenCalledWith('VKWebAppShowNativeAds failed', { result: false });
    platform.dispose();
  });

  it('returns false and warns when the interstitial promise rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppShowNativeAdsFailed');
    const bridge = createMockBridge({
      onSend: () => Promise.reject(failure),
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showInterstitial()).resolves.toBe(false);

    expect(warn).toHaveBeenCalledWith('VKWebAppShowNativeAds failed', failure);
    platform.dispose();
  });

  it('catches synchronous bridge.send throws and keeps later calls working', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('bridge unavailable');
    const bridge = createMockBridge();
    bridge.send.mockImplementationOnce(() => {
      throw failure;
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showInterstitial()).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith('VKWebAppShowNativeAds failed', failure);

    await expect(platform.showInterstitial()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('resolves false without new bridge sends after dispose', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    platform.dispose();

    await expect(platform.showInterstitial()).resolves.toBe(false);
    expect(bridge.send).not.toHaveBeenCalled();
  });
});

describe('VkPlatform interstitial preload', () => {
  it('sends VKWebAppCheckNativeAds with interstitial format and reports success', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    await expect(platform.prepareInterstitial()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppCheckNativeAds', { ad_format: 'interstitial' });
    platform.dispose();
  });

  it('returns false without warning when the preload reports no ad fill', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = createMockBridge({
      onSend: () => ({ result: false }),
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.prepareInterstitial()).resolves.toBe(false);

    expect(bridge.send).toHaveBeenCalledWith('VKWebAppCheckNativeAds', { ad_format: 'interstitial' });
    expect(warn).not.toHaveBeenCalled();
    platform.dispose();
  });

  it('returns false and warns when the preload promise rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppCheckNativeAdsFailed');
    const bridge = createMockBridge({
      onSend: () => Promise.reject(failure),
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.prepareInterstitial()).resolves.toBe(false);

    expect(warn).toHaveBeenCalledWith('VKWebAppCheckNativeAds failed', failure);
    platform.dispose();
  });

  it('catches synchronous bridge.send throws and keeps later calls working', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('bridge unavailable');
    const bridge = createMockBridge();
    bridge.send.mockImplementationOnce(() => {
      throw failure;
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.prepareInterstitial()).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith('VKWebAppCheckNativeAds failed', failure);

    await expect(platform.prepareInterstitial()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('resolves false without new bridge sends after dispose', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    platform.dispose();

    await expect(platform.prepareInterstitial()).resolves.toBe(false);
    expect(bridge.send).not.toHaveBeenCalled();
  });

  it('times out a silent preload client and recovers for the next call', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let preloadCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method !== 'VKWebAppCheckNativeAds') {
          return { result: true };
        }
        preloadCalls += 1;
        return preloadCalls === 1 ? new Promise(() => undefined) : Promise.resolve({ result: true });
      },
    });
    const platform = new VkPlatform(bridge.client);

    const preload = platform.prepareInterstitial();
    let settled = false;
    void preload.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(VK_AD_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    await expect(preload).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(`VKWebAppCheckNativeAds timed out after ${VK_AD_TIMEOUT_MS} ms`);
    expect(vi.getTimerCount()).toBe(0);

    await expect(platform.prepareInterstitial()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('ignores a late preload resolve after the timeout', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let resolveAd: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise((resolve) => {
          resolveAd = resolve;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const preload = platform.prepareInterstitial();
    await vi.advanceTimersByTimeAsync(VK_AD_TIMEOUT_MS);
    await expect(preload).resolves.toBe(false);

    resolveAd?.({ result: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    platform.dispose();
  });
});

describe('VkPlatform banner ads', () => {
  it('sends VKWebAppShowBannerAd with bottom location and reports success', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showBanner()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShowBannerAd', { banner_location: 'bottom' });
    platform.dispose();
  });

  it('sends VKWebAppHideBannerAd without params once the banner is visible', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    await platform.showBanner();
    await expect(platform.hideBanner()).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(2);
    expect(bridge.send).toHaveBeenNthCalledWith(1, 'VKWebAppShowBannerAd', { banner_location: 'bottom' });
    expect(bridge.send).toHaveBeenNthCalledWith(2, 'VKWebAppHideBannerAd', {});
    platform.dispose();
  });

  it('is idempotent while the banner is visible or hidden and skips hide before first show', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(bridge.send).not.toHaveBeenCalled();

    await expect(platform.showBanner()).resolves.toBe(true);
    await expect(platform.showBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(1);

    await expect(platform.hideBanner()).resolves.toBe(true);
    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);

    await expect(platform.showBanner()).resolves.toBe(true);
    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(4);
    expect(bridge.send.mock.calls.map(([method]) => method)).toEqual([
      'VKWebAppShowBannerAd',
      'VKWebAppHideBannerAd',
      'VKWebAppShowBannerAd',
      'VKWebAppHideBannerAd',
    ]);
    platform.dispose();
  });

  it('deduplicates parallel showBanner calls into a single bridge request', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    const first = platform.showBanner();
    const second = platform.showBanner();
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShowBannerAd', { banner_location: 'bottom' });
    platform.dispose();
  });

  it('serializes a hide requested while a show is still pending', async () => {
    let resolveShow: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppShowBannerAd') {
          return new Promise((resolve) => {
            resolveShow = resolve;
          });
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    const hidePromise = platform.hideBanner();
    await Promise.resolve();
    expect(bridge.send).toHaveBeenCalledTimes(1);

    resolveShow?.({ result: true });
    await expect(showPromise).resolves.toBe(true);
    await expect(hidePromise).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(2);
    expect(bridge.send).toHaveBeenNthCalledWith(1, 'VKWebAppShowBannerAd', { banner_location: 'bottom' });
    expect(bridge.send).toHaveBeenNthCalledWith(2, 'VKWebAppHideBannerAd', {});
    platform.dispose();
  });

  it('returns false and warns when a banner request fails, then retries on the next show', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bannerResponses: Array<{ result: boolean }> = [{ result: false }, { result: true }];
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? (bannerResponses.shift() ?? { result: true }) : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showBanner()).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith('VKWebAppShowBannerAd failed', { result: false });

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('returns false and warns when the banner request rejects, keeping the banner hidden', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppShowBannerAdFailed');
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? Promise.reject(failure) : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showBanner()).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith('VKWebAppShowBannerAd failed', failure);

    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(1);
    platform.dispose();
  });

  it('resolves false for banner calls after dispose without new bridge sends', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    platform.dispose();

    await expect(platform.showBanner()).resolves.toBe(false);
    await expect(platform.hideBanner()).resolves.toBe(false);
    expect(bridge.send).not.toHaveBeenCalled();
  });

  it('exports the banner inset variable and applies valid bottom overlay heights from show and Updated', async () => {
    expect(VK_BANNER_INSET_BOTTOM_VAR).toBe('--vk-banner-inset-bottom');
    const dom = stubFakeDocument();
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? createBannerPayload() : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    await expect(platform.showBanner()).resolves.toBe(true);
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 120 }));
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('120px');

    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 60 }));
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('60px');

    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    platform.dispose();
  });

  it('combines safe-area and banner insets and clears them independently', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? createBannerPayload() : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    bridge.emit('VKWebAppUpdateConfig', createMobileConfig({ top: 0, right: 0, bottom: 34, left: 0 }));
    await platform.showBanner();

    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.bottom)).toBe('34px');
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    await platform.hideBanner();

    expect(dom.properties.get(VK_SAFE_AREA_INSET_VARS.bottom)).toBe('34px');
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    platform.dispose();
    expect(dom.properties.has(VK_SAFE_AREA_INSET_VARS.bottom)).toBe(false);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
  });

  it('keeps a valid Updated received while showBanner is still pending', async () => {
    const dom = stubFakeDocument();
    let resolveShow: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd'
          ? new Promise((resolve) => {
              resolveShow = resolve;
            })
          : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    await Promise.resolve();
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload());
    resolveShow?.({ result: true });

    await expect(showPromise).resolves.toBe(true);
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');
    platform.dispose();
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
  });

  it('clears the inset when the banner layout becomes resize', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? createBannerPayload() : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    await platform.showBanner();
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    bridge.emit(
      'VKWebAppBannerAdUpdated',
      createBannerPayload({ layout_type: 'resize', banner_height: 50 }),
    );
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR) ?? '0px').toBe('0px');

    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload());
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');
    await platform.hideBanner();

    dom.style.setProperty.mockClear();
    bridge.send.mockResolvedValueOnce(createBannerPayload({ layout_type: 'resize', banner_height: 50 }));
    await expect(platform.showBanner()).resolves.toBe(true);
    expect(dom.style.setProperty).not.toHaveBeenCalled();
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR) ?? '0px').toBe('0px');
    platform.dispose();
  });

  it('leaves no inset after a failed show', async () => {
    const dom = stubFakeDocument();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let rejectShow: ((reason: unknown) => void) | undefined;
    let showCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method !== 'VKWebAppShowBannerAd') {
          return { result: true };
        }
        showCalls += 1;
        if (showCalls === 1) {
          return createBannerPayload({ result: false });
        }
        return new Promise((_resolve, reject) => {
          rejectShow = reject;
        });
      },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showBanner()).resolves.toBe(false);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    const secondShow = platform.showBanner();
    await Promise.resolve();
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload());
    rejectShow?.(new Error('VKWebAppShowBannerAdFailed'));
    await expect(secondShow).resolves.toBe(false);

    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('keeps the visible banner inset when hideBanner fails', async () => {
    const dom = stubFakeDocument();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let hideCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppShowBannerAd') {
          return createBannerPayload();
        }
        hideCalls += 1;
        if (hideCalls === 1) {
          return { result: false };
        }
        if (hideCalls === 2) {
          return Promise.reject(new Error('VKWebAppHideBannerAdFailed'));
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    await expect(platform.hideBanner()).resolves.toBe(false);
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    await expect(platform.hideBanner()).resolves.toBe(false);
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    platform.dispose();
  });

  it('ignores malformed banner heights and non-bottom locations', async () => {
    const dom = stubFakeDocument();
    const invalidPayloads = [
      createBannerPayload({ banner_height: -10 }),
      createBannerPayload({ banner_height: Number.NaN }),
      createBannerPayload({ banner_height: Number.POSITIVE_INFINITY }),
      createBannerPayload({ banner_height: '80' }),
      createBannerPayload({ banner_height: undefined }),
      createBannerPayload({ banner_location: 'top' }),
    ];
    let showIndex = 0;
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd'
          ? (invalidPayloads[showIndex++] ?? { result: true })
          : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    for (let i = 0; i < invalidPayloads.length; i += 1) {
      await expect(platform.showBanner()).resolves.toBe(true);
      expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
      await expect(platform.hideBanner()).resolves.toBe(true);
    }

    await expect(platform.showBanner()).resolves.toBe(true);
    for (const payload of invalidPayloads) {
      bridge.emit('VKWebAppBannerAdUpdated', payload);
      expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    }
    expect(dom.style.setProperty).not.toHaveBeenCalled();
    platform.dispose();
  });

  it('clears a zero overlay height and preserves the last valid height for malformed updates', async () => {
    const dom = stubFakeDocument();
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.showBanner();

    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 80 }));
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 0 }));
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 80 }));
    for (const payload of [
      createBannerPayload({ banner_height: -10 }),
      createBannerPayload({ banner_height: Number.NaN }),
      createBannerPayload({ banner_height: Number.POSITIVE_INFINITY }),
      createBannerPayload({ banner_height: '80' }),
      createBannerPayload({ banner_height: undefined }),
    ]) {
      bridge.emit('VKWebAppBannerAdUpdated', payload);
      expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');
    }

    platform.dispose();
  });

  it('does not restore the inset from late Updated events around a successful hide', async () => {
    const dom = stubFakeDocument();
    let resolveHide: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd'
          ? createBannerPayload()
          : new Promise((resolve) => {
              resolveHide = resolve;
            }),
    });
    const platform = new VkPlatform(bridge.client);

    await platform.showBanner();
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    const hidePromise = platform.hideBanner();
    await Promise.resolve();
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 100 }));
    resolveHide?.({ result: true });
    await expect(hidePromise).resolves.toBe(true);

    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 100 }));
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    platform.dispose();
  });

  it('does not apply an inset when a pending show is followed by a queued hide', async () => {
    const dom = stubFakeDocument();
    let resolveShow: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd'
          ? new Promise((resolve) => {
              resolveShow = resolve;
            })
          : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    const hidePromise = platform.hideBanner();
    await Promise.resolve();
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload());
    resolveShow?.(createBannerPayload());

    await expect(showPromise).resolves.toBe(true);
    await expect(hidePromise).resolves.toBe(true);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
    platform.dispose();
  });

  it('handles banner inset updates safely when document is unavailable', async () => {
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? createBannerPayload() : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(() => {
      bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 100 }));
      bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ layout_type: 'resize' }));
    }).not.toThrow();
    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(() => platform.dispose()).not.toThrow();
  });

  it('clears the inset on dispose and performs no further DOM writes from late events', async () => {
    const dom = stubFakeDocument();
    let resolveShow: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd'
          ? new Promise((resolve) => {
              resolveShow = resolve;
            })
          : { result: true },
    });
    const platform = new VkPlatform(bridge.client);
    const subscribedHandler = bridge.subscribe.mock.calls[0]?.[0];
    expect(subscribedHandler).toBeDefined();

    const showPromise = platform.showBanner();
    await Promise.resolve();
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload());
    platform.dispose();

    const bannerMutations = () =>
      [...dom.style.setProperty.mock.calls, ...dom.style.removeProperty.mock.calls].filter(
        ([name]) => name === VK_BANNER_INSET_BOTTOM_VAR,
      );
    const mutationsAtDispose = bannerMutations().length;
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    resolveShow?.(createBannerPayload());
    await expect(showPromise).resolves.toBe(true);
    subscribedHandler?.({
      detail: { type: 'VKWebAppBannerAdUpdated', data: createBannerPayload({ banner_height: 120 }) },
    });
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 120 }));
    platform.dispose();

    expect(bannerMutations()).toHaveLength(mutationsAtDispose);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
  });
});

describe('VkPlatform banner ads on dispose', () => {
  it('sends a best-effort hide when the banner is visible and swallows a late rejection', async () => {
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppHideBannerAd'
          ? Promise.reject(new Error('VKWebAppHideBannerAdFailed'))
          : { result: true },
    });
    const platform = new VkPlatform(bridge.client);
    await platform.showBanner();
    expect(bridge.send).toHaveBeenCalledTimes(1);

    platform.dispose();

    expect(bridge.send).toHaveBeenCalledTimes(2);
    expect(bridge.send).toHaveBeenLastCalledWith('VKWebAppHideBannerAd', {});

    await Promise.resolve();
    await Promise.resolve();

    platform.dispose();
    expect(bridge.send).toHaveBeenCalledTimes(2);
  });

  it('sends a hide when a dispatched show is still awaiting a response at dispose time', async () => {
    let resolveShow: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppShowBannerAd') {
          return new Promise((resolve) => {
            resolveShow = resolve;
          });
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    await Promise.resolve();
    expect(bridge.send).toHaveBeenCalledTimes(1);

    platform.dispose();

    expect(bridge.send).toHaveBeenCalledTimes(2);
    expect(bridge.send).toHaveBeenLastCalledWith('VKWebAppHideBannerAd', {});

    resolveShow?.({ result: true });
    await expect(showPromise).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
  });

  it('sends nothing on dispose when the queued show was never dispatched', async () => {
    let resolveShow: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppShowBannerAd') {
          return new Promise((resolve) => {
            resolveShow = resolve;
          });
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    platform.dispose();

    expect(bridge.send).not.toHaveBeenCalled();

    resolveShow?.({ result: true });
    await expect(showPromise).resolves.toBe(false);
    expect(bridge.send).not.toHaveBeenCalled();
  });

  it('sends no banner requests on dispose when the banner was never shown', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);

    platform.dispose();

    expect(bridge.send).not.toHaveBeenCalled();
  });
});

describe('VkPlatform ad timeouts', () => {
  it('times out a silent interstitial client and recovers for the next call', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let adCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method !== 'VKWebAppShowNativeAds') {
          return { result: true };
        }
        adCalls += 1;
        return adCalls === 1 ? new Promise(() => undefined) : Promise.resolve({ result: true });
      },
    });
    const platform = new VkPlatform(bridge.client);

    expect(VK_INTERSTITIAL_SHOW_TIMEOUT_MS).toBe(30_000);
    const interstitial = platform.showInterstitial();
    let settled = false;
    void interstitial.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(VK_INTERSTITIAL_SHOW_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    await expect(interstitial).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      `VKWebAppShowNativeAds timed out after ${VK_INTERSTITIAL_SHOW_TIMEOUT_MS} ms`,
    );
    expect(vi.getTimerCount()).toBe(0);

    await expect(platform.showInterstitial()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('ignores a late interstitial resolve after the timeout', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let resolveAd: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise((resolve) => {
          resolveAd = resolve;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const interstitial = platform.showInterstitial();
    await vi.advanceTimersByTimeAsync(VK_INTERSTITIAL_SHOW_TIMEOUT_MS);
    await expect(interstitial).resolves.toBe(false);

    resolveAd?.({ result: true });
    await vi.advanceTimersByTimeAsync(0);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    platform.dispose();
  });

  it('swallows a late interstitial rejection after the timeout without unhandled rejection', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let rejectAd: ((reason: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: () =>
        new Promise((_resolve, reject) => {
          rejectAd = reject;
        }),
    });
    const platform = new VkPlatform(bridge.client);

    const interstitial = platform.showInterstitial();
    await vi.advanceTimersByTimeAsync(VK_INTERSTITIAL_SHOW_TIMEOUT_MS);
    await expect(interstitial).resolves.toBe(false);

    rejectAd?.(new Error('late interstitial rejection'));
    await vi.advanceTimersByTimeAsync(0);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    platform.dispose();
  });

  it('times out a silent banner client, keeps the queue usable and cleans the timer', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let bannerCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method !== 'VKWebAppShowBannerAd') {
          return { result: true };
        }
        bannerCalls += 1;
        return bannerCalls === 1 ? new Promise(() => undefined) : Promise.resolve({ result: true });
      },
    });
    const platform = new VkPlatform(bridge.client);

    const show = platform.showBanner();
    await vi.advanceTimersByTimeAsync(VK_AD_TIMEOUT_MS);
    await expect(show).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(`VKWebAppShowBannerAd timed out after ${VK_AD_TIMEOUT_MS} ms`);
    expect(vi.getTimerCount()).toBe(0);

    await expect(platform.showBanner()).resolves.toBe(true);
    await expect(platform.hideBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(3);
    platform.dispose();
  });

  it('clears ad timers when the bridge responds or rejects without timing out', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('interstitial rejected');
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowNativeAds' ? Promise.reject(failure) : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    await expect(platform.showInterstitial()).resolves.toBe(false);
    await expect(platform.showBanner()).resolves.toBe(true);
    await expect(platform.hideBanner()).resolves.toBe(true);

    expect(vi.getTimerCount()).toBe(0);
    // 20 с > таймаутам баннера/preload (10 с), но < таймаута показа interstitial (30 с)
    await vi.advanceTimersByTimeAsync(VK_AD_TIMEOUT_MS * 2);
    const timeoutWarnings = warn.mock.calls.filter(([message]) => String(message).includes('timed out'));
    expect(timeoutWarnings).toEqual([]);
    platform.dispose();
  });

  it('settles an in-flight interstitial safely when dispose happens mid-request', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('late interstitial failure');
    let rejectAd: ((reason: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowNativeAds'
          ? new Promise((_resolve, reject) => {
              rejectAd = reject;
            })
          : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    const interstitial = platform.showInterstitial();
    expect(bridge.send).toHaveBeenCalledTimes(1);
    platform.dispose();

    rejectAd?.(failure);
    await expect(interstitial).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith('VKWebAppShowNativeAds failed', failure);

    await expect(platform.showInterstitial()).resolves.toBe(false);
    expect(bridge.send).toHaveBeenCalledTimes(1);
  });
});

describe('VkPlatform banner ad queueing', () => {
  it('skips a hide queued behind a failed show without an extra Hide request', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('VKWebAppShowBannerAdFailed');
    const bridge = createMockBridge({
      onSend: (method) =>
        method === 'VKWebAppShowBannerAd' ? Promise.reject(failure) : { result: true },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    const hidePromise = platform.hideBanner();
    await expect(showPromise).resolves.toBe(false);
    await expect(hidePromise).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(1);
    expect(bridge.send).toHaveBeenCalledWith('VKWebAppShowBannerAd', { banner_location: 'bottom' });
    expect(warn).toHaveBeenCalledWith('VKWebAppShowBannerAd failed', failure);
    platform.dispose();
  });

  it('sends a show queued behind an in-flight hide in order', async () => {
    let resolveHide: ((value: unknown) => void) | undefined;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppHideBannerAd') {
          return new Promise((resolve) => {
            resolveHide = resolve;
          });
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client);

    await platform.showBanner();
    const hidePromise = platform.hideBanner();
    const showPromise = platform.showBanner();
    await Promise.resolve();
    expect(bridge.send).toHaveBeenCalledTimes(2);
    expect(bridge.send).toHaveBeenLastCalledWith('VKWebAppHideBannerAd', {});

    resolveHide?.({ result: true });
    await expect(hidePromise).resolves.toBe(true);
    await expect(showPromise).resolves.toBe(true);

    expect(bridge.send).toHaveBeenCalledTimes(3);
    expect(bridge.send).toHaveBeenLastCalledWith('VKWebAppShowBannerAd', { banner_location: 'bottom' });
    platform.dispose();
  });
});

describe('VkPlatform banner user close', () => {
  const closedByUserPayload = {
    banner_width: 320,
    banner_height: 50,
    banner_location: 'bottom',
    layout_type: 'resize',
    height_type: 'compact',
  } as const;

  it('re-requests the banner on the next show after VKWebAppBannerAdClosedByUser', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.showBanner();
    expect(bridge.send).toHaveBeenCalledTimes(1);

    bridge.emit('VKWebAppBannerAdClosedByUser', closedByUserPayload);

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    expect(bridge.send).toHaveBeenLastCalledWith('VKWebAppShowBannerAd', { banner_location: 'bottom' });
    platform.dispose();
  });

  it('keeps the banner hidden when ClosedByUser arrives before a late show response', async () => {
    let resolveShow: ((value: unknown) => void) | undefined;
    let showCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method === 'VKWebAppShowBannerAd') {
          showCalls += 1;
          if (showCalls === 1) {
            return new Promise((resolve) => {
              resolveShow = resolve;
            });
          }
        }
        return { result: true };
      },
    });
    const platform = new VkPlatform(bridge.client);

    const showPromise = platform.showBanner();
    await Promise.resolve();
    expect(bridge.send).toHaveBeenCalledTimes(1);

    bridge.emit('VKWebAppBannerAdClosedByUser', closedByUserPayload);
    resolveShow?.({ result: true });
    await expect(showPromise).resolves.toBe(true);

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(2);
    platform.dispose();
  });

  it('does not treat VKWebAppBannerAdUpdated as a banner close', async () => {
    const bridge = createMockBridge();
    const platform = new VkPlatform(bridge.client);
    await platform.showBanner();

    bridge.emit('VKWebAppBannerAdUpdated', {
      result: true,
      ...closedByUserPayload,
    });

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(bridge.send).toHaveBeenCalledTimes(1);
    platform.dispose();
  });

  it('clears the inset on ClosedByUser and ignores late Updated and late show responses', async () => {
    const dom = stubFakeDocument();
    let resolveShow: ((value: unknown) => void) | undefined;
    let showCalls = 0;
    const bridge = createMockBridge({
      onSend: (method) => {
        if (method !== 'VKWebAppShowBannerAd') {
          return { result: true };
        }
        showCalls += 1;
        if (showCalls === 1) {
          return createBannerPayload();
        }
        if (showCalls === 2) {
          return new Promise((resolve) => {
            resolveShow = resolve;
          });
        }
        return createBannerPayload({ banner_height: 90 });
      },
    });
    const platform = new VkPlatform(bridge.client);

    await platform.showBanner();
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('80px');

    bridge.emit('VKWebAppBannerAdClosedByUser', closedByUserPayload);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload({ banner_height: 100 }));
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    const lateShow = platform.showBanner();
    await Promise.resolve();
    bridge.emit('VKWebAppBannerAdClosedByUser', closedByUserPayload);
    bridge.emit('VKWebAppBannerAdUpdated', createBannerPayload());
    resolveShow?.(createBannerPayload());
    await expect(lateShow).resolves.toBe(true);
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);

    await expect(platform.showBanner()).resolves.toBe(true);
    expect(dom.properties.get(VK_BANNER_INSET_BOTTOM_VAR)).toBe('90px');
    platform.dispose();
    expect(dom.properties.has(VK_BANNER_INSET_BOTTOM_VAR)).toBe(false);
  });
});
