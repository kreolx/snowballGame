import { LocalPlatform } from './LocalPlatform';
import type { GamePlatform } from './Platform';
import { VK_APP_ID } from './config';
import { VkPlatform } from './VkPlatform';

export function createGamePlatform(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
): GamePlatform {
  const params = new URLSearchParams(search);
  if (params.get('vk_app_id') === VK_APP_ID && Boolean(params.get('vk_platform'))) {
    return new VkPlatform();
  }
  return new LocalPlatform();
}
