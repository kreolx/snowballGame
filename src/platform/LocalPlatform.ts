import { LOCAL_SAVE_KEY, LocalStorageBackend } from '../game/progression/SaveRepository';
import type { SaveBackend } from '../game/progression/SaveRepository';
import type { GamePlatform, VisibilityChangeListener } from './Platform';

export class LocalPlatform implements GamePlatform {
  readonly kind = 'local';
  readonly saveBackend: SaveBackend;

  private readonly listeners = new Set<VisibilityChangeListener>();
  private disposed = false;

  constructor(storage?: Storage | null) {
    this.saveBackend =
      storage === undefined
        ? new LocalStorageBackend()
        : new LocalStorageBackend(LOCAL_SAVE_KEY, storage);
  }

  init(): Promise<void> {
    return Promise.resolve();
  }

  isHidden(): boolean {
    return false;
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

  share(): Promise<boolean> {
    return Promise.resolve(false);
  }

  showInterstitial(): Promise<boolean> {
    return Promise.resolve(false);
  }

  prepareInterstitial(): Promise<boolean> {
    return Promise.resolve(false);
  }

  showBanner(): Promise<boolean> {
    return Promise.resolve(false);
  }

  hideBanner(): Promise<boolean> {
    return Promise.resolve(false);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.listeners.clear();
  }
}
