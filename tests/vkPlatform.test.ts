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
  VK_INIT_TIMEOUT_MS,
  VK_SAFE_AREA_INSET_VARS,
  VkPlatform,
} from '../src/platform/VkPlatform';
import type { VkBridgeClient } from '../src/platform/VkPlatform';
import { VK_APP_ID } from '../src/platform/config';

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

function createMockBridge(options?: {
  onSend?: (method: AnyRequestMethodName) => Promise<unknown> | unknown;
  onSubscribe?: () => void;
  onUnsubscribe?: () => void;
}) {
  const listeners = new Set<VKBridgeSubscribeHandler>();
  const calls: string[] = [];

  const send = vi.fn(async (method: AnyRequestMethodName) => {
    calls.push(`send:${method}`);
    if (options?.onSend) {
      return options.onSend(method);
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
