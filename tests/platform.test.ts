import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_SAVE_KEY, LocalStorageBackend } from '../src/game/progression/SaveRepository';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import type { GamePlatform } from '../src/platform/Platform';
import { VkPlatform } from '../src/platform/VkPlatform';
import { VkStorageBackend } from '../src/platform/VkStorageBackend';
import { VK_APP_ID } from '../src/platform/config';
import { createGamePlatform } from '../src/platform/factory';

function createFakeStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries.clear();
    },
    getItem(key: string) {
      return entries.get(key) ?? null;
    },
    key(index: number) {
      return [...entries.keys()][index] ?? null;
    },
    removeItem(key: string) {
      entries.delete(key);
    },
    setItem(key: string, value: string) {
      entries.set(key, String(value));
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createGamePlatform', () => {
  it('exposes the public VK application id without secrets', () => {
    expect(VK_APP_ID).toBe('54956369');
  });

  it.each([
    ['empty search', ''],
    ['question mark only', '?'],
    ['unrelated params', '?foo=bar&baz=1'],
    ['missing vk_platform', `?vk_app_id=${VK_APP_ID}`],
    ['empty vk_platform', `?vk_app_id=${VK_APP_ID}&vk_platform=`],
    ['missing vk_app_id', '?vk_platform=mobile_web'],
    ['empty vk_app_id', `?vk_app_id=&vk_platform=mobile_web`],
    ['different vk_app_id', `?vk_app_id=123456&vk_platform=mobile_web`],
    ['prefixed vk_app_id', `?vk_app_id=1${VK_APP_ID}&vk_platform=mobile_web`],
    ['suffixed vk_app_id', `?vk_app_id=${VK_APP_ID}0&vk_platform=web`],
    ['whitespace-padded vk_app_id', `?vk_app_id=%20${VK_APP_ID}&vk_platform=web`],
  ])('selects LocalPlatform for %s', (_label, search) => {
    const platform = createGamePlatform(search);

    expect(platform).toBeInstanceOf(LocalPlatform);
    expect(platform.kind).toBe('local');
    expect(platform.saveBackend).toBeInstanceOf(LocalStorageBackend);
    platform.dispose();
  });

  it.each([
    ['mobile_web', `?vk_app_id=${VK_APP_ID}&vk_platform=mobile_web`],
    ['mobile_ios', `?vk_platform=mobile_ios&vk_app_id=${VK_APP_ID}`],
    ['mobile_android', `?vk_app_id=${VK_APP_ID}&vk_platform=mobile_android&vk_user_id=9007199254740993`],
    ['desktop_web', `vk_app_id=${VK_APP_ID}&vk_platform=desktop_web`],
  ])('selects VkPlatform with VK storage for %s', (_label, search) => {
    const platform = createGamePlatform(search);

    expect(platform).toBeInstanceOf(VkPlatform);
    expect(platform.kind).toBe('vk');
    expect(platform.saveBackend).toBeInstanceOf(VkStorageBackend);
    expect(platform.saveBackend).not.toBeInstanceOf(LocalStorageBackend);
    platform.dispose();
  });

  it('reads window.location.search by default and falls back safely without window', () => {
    vi.stubGlobal('window', {
      location: { search: `?vk_app_id=${VK_APP_ID}&vk_platform=mobile_web` },
    });
    const vkPlatform: GamePlatform = createGamePlatform();
    expect(vkPlatform.kind).toBe('vk');
    vkPlatform.dispose();

    vi.stubGlobal('window', {
      location: { search: '?vk_app_id=54956369' },
    });
    const localPlatform = createGamePlatform();
    expect(localPlatform.kind).toBe('local');
    localPlatform.dispose();

    vi.stubGlobal('window', undefined);
    expect(createGamePlatform().kind).toBe('local');
  });
});

describe('LocalPlatform', () => {
  it('initializes without side effects and is never hidden', async () => {
    const platform = new LocalPlatform();

    expect(platform.kind).toBe('local');
    expect(platform.saveBackend).toBeInstanceOf(LocalStorageBackend);
    expect(platform.isHidden()).toBe(false);
    await expect(platform.init()).resolves.toBeUndefined();
    expect(platform.isHidden()).toBe(false);
    platform.dispose();
  });

  it('uses the local save key separate from VK storage when given a storage', async () => {
    const storage = createFakeStorage();
    const platform = new LocalPlatform(storage);

    await platform.saveBackend.write('{"schemaVersion":1}');

    expect(storage.getItem(LOCAL_SAVE_KEY)).toBe('{"schemaVersion":1}');
    expect(storage.getItem('snowball_save')).toBeNull();
    await expect(platform.saveBackend.read()).resolves.toBe('{"schemaVersion":1}');
    platform.dispose();
  });

  it('supports safe listener subscription, idempotent unsubscribe and idempotent dispose', () => {
    const platform = new LocalPlatform();
    const listener = vi.fn();

    const unsubscribe = platform.onVisibilityChange(listener);
    expect(() => {
      unsubscribe();
      unsubscribe();
      platform.dispose();
      platform.dispose();
    }).not.toThrow();

    const lateUnsubscribe = platform.onVisibilityChange(listener);
    expect(() => {
      lateUnsubscribe();
      lateUnsubscribe();
      platform.dispose();
    }).not.toThrow();
    expect(listener).not.toHaveBeenCalled();
    expect(platform.isHidden()).toBe(false);
  });

  it('treats sharing and advertising calls as unsupported no-ops before and after dispose', async () => {
    const platform = new LocalPlatform();

    await expect(platform.share()).resolves.toBe(false);
    await expect(platform.showInterstitial()).resolves.toBe(false);
    await expect(platform.prepareInterstitial()).resolves.toBe(false);
    await expect(platform.showBanner()).resolves.toBe(false);
    await expect(platform.hideBanner()).resolves.toBe(false);

    platform.dispose();

    await expect(platform.share()).resolves.toBe(false);
    await expect(platform.showInterstitial()).resolves.toBe(false);
    await expect(platform.prepareInterstitial()).resolves.toBe(false);
    await expect(platform.showBanner()).resolves.toBe(false);
    await expect(platform.hideBanner()).resolves.toBe(false);
    expect(platform.isHidden()).toBe(false);
  });
});
