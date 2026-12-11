import defaultBridge from '@vkontakte/vk-bridge';
import type {
  Insets,
  ParentConfigData,
  VKBridge,
  VKBridgeSubscribeHandler,
} from '@vkontakte/vk-bridge';
import type { SaveBackend } from '../game/progression/SaveRepository';
import { OK_APP_URL } from './config';
import { OkApi } from './OkApi';
import type { GamePlatform, PlatformKind, VisibilityChangeListener } from './Platform';
import { VkStorageBackend } from './VkStorageBackend';
import type { VkBridgeClient as VkStorageBridgeClient } from './VkStorageBackend';

export type VkBridgeClient = Omit<VkStorageBridgeClient, 'send'> & {
  send: VKBridge['send'];
  subscribe(listener: VKBridgeSubscribeHandler): void;
  unsubscribe(listener: VKBridgeSubscribeHandler): void;
};

export type VkPlatformHost = Extract<PlatformKind, 'vk' | 'ok'>;

export const VK_INIT_TIMEOUT_MS = 10_000;

export const VK_AD_TIMEOUT_MS = 10_000;

export const VK_INTERSTITIAL_SHOW_TIMEOUT_MS = 30_000;

export const VK_SHARE_TIMEOUT_MS = 30_000;

export const VK_SAFE_AREA_INSET_VARS = {
  top: '--vk-safe-area-inset-top',
  right: '--vk-safe-area-inset-right',
  bottom: '--vk-safe-area-inset-bottom',
  left: '--vk-safe-area-inset-left',
} as const;

export const VK_BANNER_INSET_BOTTOM_VAR = '--vk-banner-inset-bottom';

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
  readonly kind: VkPlatformHost;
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
  private hasAppliedBannerInset = false;
  private bannerChain: Promise<unknown> = Promise.resolve();
  private bannerInFlight: { kind: 'show' | 'hide'; promise: Promise<boolean> } | null = null;
  private bannerVisible = false;
  private bannerShowInFlight = false;
  private bannerHideInFlight = false;
  private bannerRevision = 0;
  private bannerInsetRevision: number | null = null;
  private okApi: OkApi | null = null;

  constructor(bridge: VkBridgeClient = defaultBridge, host: VkPlatformHost = 'vk') {
    this.bridge = bridge;
    this.kind = host;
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

  callOkApi(
    method: string,
    params?: Record<string, string | number>,
    scope?: string,
  ): Promise<unknown> {
    if (this.disposed || this.kind !== 'ok') {
      return Promise.reject(new Error('OK API is available only inside Odnoklassniki'));
    }

    this.okApi ??= new OkApi({ bridge: this.bridge });
    return this.okApi.call(method, params, scope);
  }

  share(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }

    const props = this.kind === 'ok' ? { link: OK_APP_URL } : {};
    return this.requestWithTimeout(
      'VKWebAppShare',
      () => this.bridge.send('VKWebAppShare', props),
      VK_SHARE_TIMEOUT_MS,
    ).then((response) => response !== null);
  }

  showInterstitial(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }

    return this.requestWithTimeout(
      'VKWebAppShowNativeAds',
      () => this.bridge.send('VKWebAppShowNativeAds', { ad_format: 'interstitial' }),
      VK_INTERSTITIAL_SHOW_TIMEOUT_MS,
    ).then((response) => this.resolveAdResult('VKWebAppShowNativeAds', response));
  }

  prepareInterstitial(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }

    return this.requestWithTimeout(
      'VKWebAppCheckNativeAds',
      () => this.bridge.send('VKWebAppCheckNativeAds', { ad_format: 'interstitial' }),
      VK_AD_TIMEOUT_MS,
      // { result: false } означает «материалов нет» — штатный ответ, не ошибка.
    ).then((response) => this.resolveAdResult('VKWebAppCheckNativeAds', response, false));
  }

  showBanner(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }

    const inFlight = this.bannerInFlight;
    if (inFlight) {
      if (inFlight.kind === 'show') {
        return inFlight.promise;
      }
      return this.enqueueBannerOp('show');
    }
    if (this.bannerVisible) {
      return Promise.resolve(true);
    }
    return this.enqueueBannerOp('show');
  }

  hideBanner(): Promise<boolean> {
    if (this.disposed) {
      return Promise.resolve(false);
    }

    const inFlight = this.bannerInFlight;
    if (inFlight) {
      if (inFlight.kind === 'hide') {
        return inFlight.promise;
      }
      return this.enqueueBannerOp('hide');
    }
    if (!this.bannerVisible) {
      return Promise.resolve(true);
    }
    return this.enqueueBannerOp('hide');
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.okApi = null;
    this.finishInit?.();
    this.unsubscribeFromBridge();
    this.listeners.clear();
    if (this.hasAppliedInsets) {
      this.clearInsets();
    }
    this.resetBannerInset();
    if (!this.bannerHideInFlight && (this.bannerVisible || this.bannerShowInFlight)) {
      this.bannerVisible = false;
      this.hideBannerOnDispose();
    }
  }

  private async requestWithTimeout<T>(
    operation: string,
    send: () => Promise<T>,
    timeoutMs: number,
  ): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await new Promise<T | null>((resolve) => {
        let settled = false;
        const finish = (value: T | null): void => {
          if (settled) {
            return;
          }
          settled = true;
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          resolve(value);
        };

        timer = setTimeout(() => {
          console.warn(`${operation} timed out after ${timeoutMs} ms`);
          finish(null);
        }, timeoutMs);

        let request: Promise<T>;
        try {
          request = Promise.resolve(send());
        } catch (error) {
          console.warn(`${operation} failed`, error);
          finish(null);
          return;
        }
        request.then(
          (response) => finish(response),
          (error: unknown) => {
            if (!settled) {
              console.warn(`${operation} failed`, error);
            }
            finish(null);
          },
        );
      });
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }
  }

  private resolveAdResult(operation: string, response: unknown, warnOnFailure = true): boolean {
    if (response === null) {
      return false;
    }

    const succeeded = isRecord(response) && response.result === true;
    if (!succeeded && warnOnFailure) {
      console.warn(`${operation} failed`, response);
    }
    return succeeded;
  }

  private enqueueBannerOp(kind: 'show' | 'hide'): Promise<boolean> {
    if (kind === 'show') {
      this.bannerInsetRevision = this.bannerRevision;
    }
    const promise = this.bannerChain.then(() => this.performBannerOp(kind));
    this.bannerChain = promise.then(
      () => undefined,
      () => undefined,
    );

    const inFlight = { kind, promise };
    this.bannerInFlight = inFlight;
    void promise.then(() => {
      if (this.bannerInFlight === inFlight) {
        this.bannerInFlight = null;
      }
    });
    return promise;
  }

  private async performBannerOp(kind: 'show' | 'hide'): Promise<boolean> {
    if (this.disposed) {
      return false;
    }
    if (kind === 'show' ? this.bannerVisible : !this.bannerVisible) {
      return true;
    }

    const method = kind === 'show' ? 'VKWebAppShowBannerAd' : 'VKWebAppHideBannerAd';
    const inFlightFlag = kind === 'show' ? 'bannerShowInFlight' : 'bannerHideInFlight';
    const revision = this.bannerRevision;
    if (kind === 'show') {
      this.bannerInsetRevision = revision;
    }
    let response: unknown;
    try {
      this[inFlightFlag] = true;
      response = await this.requestWithTimeout(
        method,
        () =>
          kind === 'show'
            ? this.bridge.send('VKWebAppShowBannerAd', { banner_location: 'bottom' })
            : this.bridge.send('VKWebAppHideBannerAd', {}),
        VK_AD_TIMEOUT_MS,
      );
    } finally {
      this[inFlightFlag] = false;
    }

    if (response === null) {
      if (kind === 'show' && !this.disposed) {
        this.bannerInsetRevision = null;
        this.resetBannerInset();
      }
      return false;
    }

    const succeeded = isRecord(response) && response.result === true;
    if (!succeeded) {
      console.warn(`${method} failed`, response);
      if (kind === 'show' && !this.disposed) {
        this.bannerInsetRevision = null;
        this.resetBannerInset();
      }
      return false;
    }

    if (!this.disposed && this.bannerRevision === revision) {
      this.bannerVisible = kind === 'show';
      if (kind === 'show') {
        this.applyBannerInsetData(response);
      } else {
        this.bannerInsetRevision = null;
        this.resetBannerInset();
      }
    }
    return true;
  }

  private handleBannerAdUpdated(data: unknown): void {
    if (
      this.disposed ||
      this.bannerInsetRevision === null ||
      this.bannerInsetRevision !== this.bannerRevision ||
      (!this.bannerVisible && !this.bannerShowInFlight && this.bannerInFlight?.kind !== 'show')
    ) {
      return;
    }
    this.applyBannerInsetData(data);
  }

  private handleBannerClosedByUser(): void {
    this.bannerRevision += 1;
    this.bannerVisible = false;
    this.bannerInsetRevision = null;
    this.resetBannerInset();
  }

  private hideBannerOnDispose(): void {
    try {
      Promise.resolve(this.bridge.send('VKWebAppHideBannerAd', {})).then(undefined, () => undefined);
    } catch {
      // Best-effort cleanup: a failing hide during dispose must not break disposal.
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
        case 'VKWebAppBannerAdUpdated':
          this.handleBannerAdUpdated(event.detail.data);
          break;
        case 'VKWebAppBannerAdClosedByUser':
          this.handleBannerClosedByUser();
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

  private applyBannerInsetData(data: unknown): void {
    if (!isRecord(data) || data.result !== true || data.banner_location !== 'bottom') {
      return;
    }
    if (data.layout_type === 'resize') {
      this.resetBannerInset();
      return;
    }
    if (
      data.layout_type === 'overlay' &&
      typeof data.banner_height === 'number' &&
      Number.isFinite(data.banner_height) &&
      data.banner_height >= 0
    ) {
      if (data.banner_height === 0) {
        this.resetBannerInset();
      } else {
        this.applyBannerInset(data.banner_height);
      }
    }
  }

  private applyBannerInset(height: number): void {
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (!root) {
      return;
    }

    this.hasAppliedBannerInset = true;
    root.style.setProperty(VK_BANNER_INSET_BOTTOM_VAR, `${height}px`);
  }

  private resetBannerInset(): void {
    if (!this.hasAppliedBannerInset) {
      return;
    }
    this.hasAppliedBannerInset = false;
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (!root) {
      return;
    }

    root.style.removeProperty(VK_BANNER_INSET_BOTTOM_VAR);
  }
}
