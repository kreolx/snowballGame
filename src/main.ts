import './style.css';
import { DuelGame } from './game/DuelGame';
import { createProgression } from './game/progression/Progression';
import { createGamePlatform } from './platform/factory';
import { createAppShell } from './ui/AppShell';

const root = document.querySelector<HTMLElement>('#app');

if (!root) {
  throw new Error('Root element #app was not found');
}

const platform = createGamePlatform();
const shell = createAppShell(root, {
  onUserGesture: () => scene?.unlockAudio(),
  onToggleAudio: () => {
    const enabled = scene?.toggleAudio() ?? false;
    shell.setAudioEnabled(enabled);
    return enabled;
  },
  onButtonSound: () => scene?.playUiClick(),
});

let scene: DuelGame | undefined;
let disposed = false;

const handleVisibilityChange = (): void => {
  scene?.setPaused(document.hidden || platform.isHidden());
};

document.addEventListener('visibilitychange', handleVisibilityChange);
const unsubscribePlatformVisibility = platform.onVisibilityChange(handleVisibilityChange);

async function bootstrap(): Promise<void> {
  try {
    await platform.init();
    if (disposed) {
      return;
    }

    const progression = await createProgression(platform.saveBackend);
    if (disposed) {
      return;
    }

    scene = new DuelGame(shell.sceneContainer, (message, kind) => {
      shell.setStatus(message, kind);
    }, progression, (enabled) => {
      shell.setAudioEnabled(enabled);
    }, platform);
    handleVisibilityChange();
    scene.start();
    shell.setAudioEnabled(scene.isAudioEnabled());
    shell.setAudioReady(true);
  } catch (error) {
    console.error('Unable to initialize the game', error);
    platform.dispose();
    shell.setStatus('Не удалось запустить игру. Попробуйте обновить страницу.', 'error');
  }
}

void bootstrap();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposed = true;
    unsubscribePlatformVisibility();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    scene?.dispose();
    platform.dispose();
    shell.dispose();
  });
}
