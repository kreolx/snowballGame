import { LocalPlatform } from './LocalPlatform';
import type { GamePlatform, PlatformKind } from './Platform';
import { OK_APP_ID, VK_APP_ID } from './config';
import { VkPlatform } from './VkPlatform';

export function detectPlatform(search: string): PlatformKind {
  const params = new URLSearchParams(search);
  const vkAppId = params.get('vk_app_id');
  const okAppId = params.get('vk_ok_app_id');
  const vkClient = params.get('vk_client');
  const vkPlatform = params.get('vk_platform') ?? '';
  const hasPlatform = vkPlatform.length > 0;
  const hasOkSigns = vkClient === 'ok' || vkPlatform.endsWith('_ok');

  if (hasOkSigns) {
    return vkAppId === VK_APP_ID && okAppId === OK_APP_ID && hasPlatform ? 'ok' : 'local';
  }

  return vkAppId === VK_APP_ID && okAppId === null && hasPlatform ? 'vk' : 'local';
}

export function createGamePlatform(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
): GamePlatform {
  const kind = detectPlatform(search);
  if (kind === 'ok') {
    return new VkPlatform(undefined, 'ok');
  }
  if (kind === 'vk') {
    return new VkPlatform();
  }
  return new LocalPlatform();
}
