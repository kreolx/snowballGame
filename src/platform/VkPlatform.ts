import defaultBridge from '@vkontakte/vk-bridge';
import type {
  Insets,
  ParentConfigData,
  VKBridge,
  VKBridgeSubscribeHandler,
} from '@vkontakte/vk-bridge';
import type { SaveBackend } from '../game/progression/SaveRepository';
import type { GamePlatform, VisibilityChangeListener } from './Platform';
import { VkStorageBackend } from './VkStorageBackend';
import type { VkBridgeClient as VkStorageBridgeClient } from './VkStorageBackend';

export type VkBridgeClient = Omit<VkStorageBridgeClient, 'send'> & {
  send: VKBridge['send'];
  subscribe(listener: VKBridgeSubscribeHandler): void;
  unsubscribe(listener: VKBridgeSubscribeHandler): void;
};

export const VK_INIT_TIMEOUT_MS = 10_000;

export const VK_SAFE_AREA_INSET_VARS = {
  top: '--vk-safe-area-inset-top',
  right: '--vk-safe-area-inset-right',
  bottom: '--vk-safe-area-inset-bottom',
  left: '--vk-safe-area-inset-left',
} as const;

const INSET_SIDES = ['top', 'right', 'bottom', 'left'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isParentConfigData(value: unknown): value is ParentConfigData {
  if (
    !isRecord(value) ||
    typeof value.app_id !== 'string' ||
    (value.appearance !== 'light' && value.appearance !== 'dark') ||
    typeof value.scheme !== 'string'
  ) {
    return false;
  }
  if ('insets' in value && value.insets != null && !isRecord(value.insets)) {
    return false;
  }
  if ('api_host' in value && value.api_host !== undefined && typeof value.api_host !== 'string') {
    return false;
  }
  return true;
}

export class VkPlatform implements GamePlatform {
  readonly kind = 'vk';
  readonly saveBackend: SaveBackend;

  private readonly bridge: VkBridgeClient;
  private readonly listeners = new Set<VisibilityChangeListener>();
  private subscribed = false;
  private disposed = false;
  private hidden = false;
  private initPromise: Promise<void> | null = null;
  private initFailure: unknown = null;
  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private finishInit: (() => void) | null = null;
  private latestConfig: ParentConfigData | null = null;
  private latestApiHost: string | null = null;
  private hasAppliedInsets = false;

  constructor(bridge: VkBridgeClient = defaultBridge) {
    this.bridge = bridge;
    this.saveBackend = new VkStorageBackend({ bridge });
    this.subscribeToBridge();
  }

  get config(): ParentConfigData | null {
    return this.latestConfig;
  }

  get apiHost(): string | null {
    return this.latestApiHost;
  }

  get initError(): unknown {
    return this.initFailure;
  }

  init(): Promise<void> {
    if (this.disposed) {
      return Promise.resolve();
    }
    this.initPromise ??= this.sendInit();
    return this.initPromise;
  }

  isHidden(): boolean {
    return this.hidden;
  }

  onVisibilityChange(listener: VisibilityChangeListener): () => void {
    if (this.disposed) {
      return () => undefined;
    }

    this.listeners.add(listener);
    let subscribed = true;
    return () => {
      if (!subscribed) {
        return;
      }
      subscribed = false;
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.finishInit?.();
    this.unsubscribeFromBridge();
    this.listeners.clear();
    if (this.hasAppliedInsets) {
      this.clearInsets();
    }
  }

  private sendInit(): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;

      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        if (this.initTimer !== null) {
          clearTimeout(this.initTimer);
          this.initTimer = null;
        }
        this.finishInit = null;
        resolve();
      };

      this.finishInit = finish;
      this.initTimer = setTimeout(() => {
        if (settled) {
          return;
        }
        const error = new Error(`VKWebAppInit timed out after ${VK_INIT_TIMEOUT_MS} ms`);
        this.initFailure = error;
        console.warn('VKWebAppInit failed', error);
        finish();
      }, VK_INIT_TIMEOUT_MS);

      let request: Promise<unknown>;
      try {
        request = Promise.resolve(this.bridge.send('VKWebAppInit', {}));
      } catch (error) {
        if (!settled) {
          this.initFailure = error;
          console.warn('VKWebAppInit failed', error);
        }
        finish();
        return;
      }

      request.then(
        () => {
          finish();
        },
        (error: unknown) => {
          if (!settled) {
            this.initFailure = error;
            console.warn('VKWebAppInit failed', error);
          }
          finish();
        },
      );
    });
  }

  private subscribeToBridge(): void {
    if (this.subscribed || this.disposed) {
      return;
    }
    try {
      this.bridge.subscribe(this.handleBridgeEvent);
      this.subscribed = true;
    } catch (error) {
      console.warn('Unable to subscribe to VK Bridge events', error);
    }
  }

  private unsubscribeFromBridge(): void {
    if (!this.subscribed) {
      return;
    }
    this.subscribed = false;
    try {
      this.bridge.unsubscribe(this.handleBridgeEvent);
    } catch (error) {
      console.warn('Unable to unsubscribe from VK Bridge events', error);
    }
  }

  private readonly handleBridgeEvent: VKBridgeSubscribeHandler = (event) => {
    if (this.disposed || !event?.detail) {
      return;
    }

    try {
      switch (event.detail.type) {
        case 'VKWebAppViewHide':
          this.setHidden(true);
          break;
        case 'VKWebAppViewRestore':
          this.setHidden(false);
          break;
        case 'VKWebAppUpdateConfig':
          if (isParentConfigData(event.detail.data)) {
            this.applyConfig(event.detail.data);
          }
          break;
      }
    } catch (error) {
      console.warn('Unable to handle VK Bridge event', error);
    }
  };

  private setHidden(hidden: boolean): void {
    if (this.disposed || this.hidden === hidden) {
      return;
    }

    this.hidden = hidden;
    for (const listener of [...this.listeners]) {
      try {
        listener(hidden);
      } catch (error) {
        console.error('Visibility change listener failed', error);
      }
    }
  }

  private applyConfig(data: ParentConfigData): void {
    this.latestConfig = data;
    this.latestApiHost =
      'api_host' in data && typeof data.api_host === 'string' && data.api_host.length > 0
        ? data.api_host
        : null;

    if ('insets' in data && data.insets) {
      this.applyInsets(data.insets);
    } else if (this.hasAppliedInsets) {
      this.clearInsets();
    }
  }

  private applyInsets(insets: Insets): void {
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (!root) {
      return;
    }

    this.hasAppliedInsets = true;
    for (const side of INSET_SIDES) {
      const value = insets[side];
      const px = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
      root.style.setProperty(VK_SAFE_AREA_INSET_VARS[side], `${px}px`);
    }
  }

  private clearInsets(): void {
    this.hasAppliedInsets = false;
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (!root) {
      return;
    }

    for (const side of INSET_SIDES) {
      root.style.removeProperty(VK_SAFE_AREA_INSET_VARS[side]);
    }
  }
}
