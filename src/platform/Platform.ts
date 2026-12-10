import type { SaveBackend } from '../game/progression/SaveRepository';

export type PlatformKind = 'local' | 'vk';

export type VisibilityChangeListener = (hidden: boolean) => void;

export interface GamePlatform {
  readonly kind: PlatformKind;
  readonly saveBackend: SaveBackend;
  init(): Promise<void>;
  isHidden(): boolean;
  onVisibilityChange(listener: VisibilityChangeListener): () => void;
  dispose(): void;
}
