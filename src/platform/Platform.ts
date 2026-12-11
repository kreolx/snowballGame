import type { SaveBackend } from '../game/progression/SaveRepository';

export type PlatformKind = 'local' | 'vk' | 'ok';

export type VisibilityChangeListener = (hidden: boolean) => void;

export interface GamePlatform {
  readonly kind: PlatformKind;
  readonly saveBackend: SaveBackend;
  init(): Promise<void>;
  isHidden(): boolean;
  onVisibilityChange(listener: VisibilityChangeListener): () => void;
  callOkApi(
    method: string,
    params?: Record<string, string | number>,
    scope?: string,
  ): Promise<unknown>;
  share(): Promise<boolean>;
  showInterstitial(): Promise<boolean>;
  prepareInterstitial(): Promise<boolean>;
  showBanner(): Promise<boolean>;
  hideBanner(): Promise<boolean>;
  dispose(): void;
}
