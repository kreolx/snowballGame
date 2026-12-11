import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_SAVE_KEY, LocalStorageBackend } from '../src/game/progression/SaveRepository';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import type { GamePlatform, PlatformKind } from '../src/platform/Platform';
import { VkPlatform } from '../src/platform/VkPlatform';
import { VkStorageBackend } from '../src/platform/VkStorageBackend';
import { OK_APP_ID, OK_APP_URL, VK_APP_ID } from '../src/platform/config';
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

  it('exposes the public OK application constants', () => {
    expect(OK_APP_ID).toBe('512005303575');
    expect(OK_APP_URL).toBe('https://ok.ru/app/512005303575');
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

  it.each([
    [
      'desktop_web_ok',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_client=ok&vk_platform=desktop_web_ok`,
    ],
    [
      'mobile_android_ok',
      `?vk_platform=mobile_android_ok&vk_ok_app_id=${OK_APP_ID}&vk_app_id=${VK_APP_ID}&vk_client=ok`,
    ],
    [
      'mobile_iphone_ok',
      `?vk_app_id=${VK_APP_ID}&vk_client=ok&vk_platform=mobile_iphone_ok&vk_ok_app_id=${OK_APP_ID}`,
    ],
    [
      'mobile_web_ok',
      `vk_ok_app_id=${OK_APP_ID}&vk_platform=mobile_web_ok&vk_app_id=${VK_APP_ID}&vk_client=ok`,
    ],
  ])('selects VkPlatform with kind ok and VK storage for %s', (_label, search) => {
    const platform: GamePlatform = createGamePlatform(search);
    const kind: PlatformKind = platform.kind;

    expect(platform).toBeInstanceOf(VkPlatform);
    expect(kind).toBe('ok');
    expect(platform.saveBackend).toBeInstanceOf(VkStorageBackend);
    expect(platform.saveBackend).not.toBeInstanceOf(LocalStorageBackend);
    platform.dispose();
  });

  it.each([
    [
      'vk_client=ok without an _ok platform suffix',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_client=ok&vk_platform=mobile_web`,
    ],
    [
      'an _ok platform suffix without vk_client',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=desktop_web_ok`,
    ],
  ])('detects the OK host from %s', (_label, search) => {
    const platform = createGamePlatform(search);

    expect(platform).toBeInstanceOf(VkPlatform);
    expect(platform.kind).toBe('ok');
    expect(platform.saveBackend).toBeInstanceOf(VkStorageBackend);
    platform.dispose();
  });

  it.each([
    [
      'large vk_ok_user_id and vk_user_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=mobile_web_ok&vk_client=ok&vk_ok_user_id=900719925474099312345&vk_user_id=9007199254740993`,
    ],
    [
      'uint64-sized user ids',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok&vk_ok_user_id=18446744073709551615&vk_user_id=18446744073709551614`,
    ],
  ])('selects VkPlatform with kind ok for %s', (_label, search) => {
    const platform = createGamePlatform(search);

    expect(platform).toBeInstanceOf(VkPlatform);
    expect(platform.kind).toBe('ok');
    expect(platform.saveBackend).toBeInstanceOf(VkStorageBackend);
    platform.dispose();
  });

  it.each([
    [
      'OK launch with vk_app_id set to OK_APP_ID instead of the linked VK_APP_ID',
      `?vk_app_id=${OK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'OK launch with only vk_app_id set to OK_APP_ID',
      `?vk_app_id=${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'vk_ok_app_id without an OK host',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=mobile_web`,
    ],
    [
      'vk_ok_app_id alone on a VK platform',
      `?vk_ok_app_id=${OK_APP_ID}&vk_platform=desktop_web`,
    ],
    [
      'vk_client=ok without vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_client=ok&vk_platform=mobile_web`,
    ],
    [
      'an _ok platform without vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_platform=mobile_web_ok`,
    ],
    [
      'an _ok platform with an empty vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'an unknown vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=123456&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'VK_APP_ID in place of vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${VK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'a prefixed vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=1${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'a suffixed vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}0&vk_platform=mobile_web_ok&vk_client=ok`,
    ],
    [
      'a whitespace-padded vk_ok_app_id',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=%20${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'missing vk_app_id on an OK host',
      `?vk_ok_app_id=${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'a different vk_app_id on an OK host',
      `?vk_app_id=123456&vk_ok_app_id=${OK_APP_ID}&vk_platform=mobile_iphone_ok&vk_client=ok`,
    ],
    [
      'a prefixed vk_app_id on an OK host',
      `?vk_app_id=1${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=mobile_web_ok&vk_client=ok`,
    ],
    [
      'a suffixed vk_app_id on an OK host',
      `?vk_app_id=${VK_APP_ID}0&vk_ok_app_id=${OK_APP_ID}&vk_platform=mobile_android_ok&vk_client=ok`,
    ],
    [
      'a whitespace-padded vk_app_id on an OK host',
      `?vk_app_id=%20${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=desktop_web_ok&vk_client=ok`,
    ],
    [
      'vk_client=ok with an empty vk_platform',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_client=ok&vk_platform=`,
    ],
    [
      'vk_client=ok without vk_platform',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_client=ok`,
    ],
    [
      'an unknown platform without OK host markers',
      `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_platform=unknown`,
    ],
  ])('selects LocalPlatform for invalid or conflicting OK launch: %s', (_label, search) => {
    const platform = createGamePlatform(search);

    expect(platform).toBeInstanceOf(LocalPlatform);
    expect(platform.kind).toBe('local');
    expect(platform.saveBackend).toBeInstanceOf(LocalStorageBackend);
    expect(platform.saveBackend).not.toBeInstanceOf(VkStorageBackend);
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

  it('detects OK from window.location.search by default', () => {
    vi.stubGlobal('window', {
      location: {
        search: `?vk_app_id=${VK_APP_ID}&vk_ok_app_id=${OK_APP_ID}&vk_client=ok&vk_platform=mobile_web_ok`,
      },
    });

    const platform: GamePlatform = createGamePlatform();

    expect(platform).toBeInstanceOf(VkPlatform);
    expect(platform.kind).toBe('ok');
    expect(platform.saveBackend).toBeInstanceOf(VkStorageBackend);
    platform.dispose();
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

  it('rejects callOkApi without side effects before and after dispose', async () => {
    const storage = createFakeStorage();
    const platform = new LocalPlatform(storage);

    await expect(
      platform.callOkApi('users.get', { user_ids: '9007199254740993' }, 'friends'),
    ).rejects.toBeInstanceOf(Error);
    expect(storage.length).toBe(0);

    platform.dispose();

    await expect(platform.callOkApi('users.get')).rejects.toBeInstanceOf(Error);
    expect(storage.length).toBe(0);
  });
});
