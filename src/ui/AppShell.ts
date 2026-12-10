export type AppShellStatusKind = 'loading' | 'ready' | 'busy' | 'paused' | 'result' | 'error';

export interface AppShellOptions {
  onUserGesture?: () => void;
  onToggleAudio?: () => boolean;
  onButtonSound?: () => void;
}

export interface AppShell {
  readonly sceneContainer: HTMLElement;
  setStatus(message: string, kind: AppShellStatusKind): void;
  setAudioEnabled(enabled: boolean): void;
  setAudioReady(ready: boolean): void;
  dispose(): void;
}

const INITIAL_STATUS_MESSAGE = 'Загрузка 3D-сцены…';

const STATUS_LABELS: Record<AppShellStatusKind, string> = {
  loading: 'Загрузка',
  ready: 'Готово',
  busy: 'Подождите',
  paused: 'Пауза',
  result: 'Итог',
  error: 'Ошибка',
};

const STATUS_ICONS: Record<AppShellStatusKind, string> = {
  loading: '',
  ready: '✓',
  busy: '…',
  paused: 'Ⅱ',
  result: '=',
  error: '!',
};

export function createAppShell(root: HTMLElement, options: AppShellOptions = {}): AppShell {
  let disposed = false;
  let audioEnabled = true;
  let audioReady = false;

  const onUserGesture = options.onUserGesture ?? ((): void => {});
  const onToggleAudio = options.onToggleAudio ?? ((): boolean => audioEnabled);
  const onButtonSound = options.onButtonSound ?? ((): void => {});

  const shellElement = document.createElement('main');
  shellElement.className = 'app-shell';
  shellElement.dataset.status = 'loading';
  shellElement.setAttribute('aria-busy', 'true');

  const header = document.createElement('header');
  header.className = 'app-shell__header';

  const heading = document.createElement('div');
  heading.className = 'app-shell__heading';

  const title = document.createElement('h1');
  title.className = 'app-shell__title';
  title.textContent = 'Снежный бой';

  const badge = document.createElement('p');
  badge.className = 'app-shell__badge';
  badge.textContent = 'M4 · Зимняя атмосфера';

  const audioToggle = document.createElement('button');
  audioToggle.type = 'button';
  audioToggle.className = 'app-shell__audio-toggle';
  audioToggle.disabled = true;
  audioToggle.setAttribute('aria-label', 'Звук');

  heading.append(title, badge);
  header.append(heading, audioToggle);

  const sceneContainer = document.createElement('div');
  sceneContainer.className = 'app-shell__scene';

  const footer = document.createElement('footer');
  footer.className = 'app-shell__footer';

  const statusElement = document.createElement('div');
  statusElement.className = 'app-shell__status';
  statusElement.dataset.kind = 'loading';
  statusElement.setAttribute('role', 'status');
  statusElement.setAttribute('aria-live', 'polite');
  statusElement.setAttribute('aria-atomic', 'true');

  const statusIcon = document.createElement('span');
  statusIcon.className = 'app-shell__status-icon';
  statusIcon.setAttribute('aria-hidden', 'true');

  const statusText = document.createElement('div');
  statusText.className = 'app-shell__status-text';

  const statusLabel = document.createElement('span');
  statusLabel.className = 'app-shell__status-label';

  const statusMessage = document.createElement('span');
  statusMessage.className = 'app-shell__status-message';

  statusText.append(statusLabel, statusMessage);
  statusElement.append(statusIcon, statusText);
  footer.append(statusElement);
  shellElement.append(header, sceneContainer, footer);
  root.appendChild(shellElement);

  const renderAudioToggle = (): void => {
    audioToggle.textContent = audioEnabled ? 'Звук вкл.' : 'Звук выкл.';
    audioToggle.setAttribute('aria-pressed', audioEnabled ? 'true' : 'false');
  };

  const setStatus = (message: string, kind: AppShellStatusKind): void => {
    if (disposed) {
      return;
    }

    shellElement.dataset.status = kind;
    shellElement.setAttribute('aria-busy', kind === 'loading' ? 'true' : 'false');
    statusElement.dataset.kind = kind;
    statusElement.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    statusElement.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
    statusIcon.textContent = STATUS_ICONS[kind];
    statusLabel.textContent = STATUS_LABELS[kind];
    statusMessage.textContent = message;
  };

  const setAudioEnabled = (enabled: boolean): void => {
    if (disposed || audioEnabled === enabled) {
      return;
    }

    audioEnabled = enabled;
    renderAudioToggle();
  };

  const setAudioReady = (ready: boolean): void => {
    if (disposed || audioReady === ready) {
      return;
    }

    audioReady = ready;
    audioToggle.disabled = !ready;
  };

  const handleAudioToggleClick = (): void => {
    if (disposed || !audioReady) {
      return;
    }

    setAudioEnabled(onToggleAudio());
  };

  const handleShellPointerDown = (): void => {
    if (disposed) {
      return;
    }

    onUserGesture();
  };

  const handleShellClick = (event: MouseEvent): void => {
    if (disposed) {
      return;
    }

    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const button = target.closest('button');
    if (
      !(button instanceof HTMLButtonElement) ||
      !shellElement.contains(button) ||
      button.disabled ||
      button.getAttribute('aria-disabled') === 'true'
    ) {
      return;
    }

    onUserGesture();
    onButtonSound();
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }

    disposed = true;
    shellElement.removeEventListener('pointerdown', handleShellPointerDown, true);
    shellElement.removeEventListener('click', handleShellClick, true);
    audioToggle.removeEventListener('click', handleAudioToggleClick);
    sceneContainer.replaceChildren();
    shellElement.remove();
  };

  audioToggle.addEventListener('click', handleAudioToggleClick);
  shellElement.addEventListener('pointerdown', handleShellPointerDown, true);
  shellElement.addEventListener('click', handleShellClick, true);

  renderAudioToggle();
  setStatus(INITIAL_STATUS_MESSAGE, 'loading');

  return {
    sceneContainer,
    setStatus,
    setAudioEnabled,
    setAudioReady,
    dispose,
  };
}
