import type { DuelSnapshot } from '../game/simulation/DuelState';
import './duel.css';

type DuelPhase = DuelSnapshot['phase'];

const URGENT_SECONDS_THRESHOLD = 10;

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatDurationLabel(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    return `${seconds} сек`;
  }
  if (seconds === 0) {
    return `${minutes} мин`;
  }
  return `${minutes} мин ${seconds} сек`;
}

function stopPointerPropagation(event: PointerEvent): void {
  event.stopPropagation();
}

export class DuelHud {
  private readonly element: HTMLDivElement;
  private readonly playerScoreElement: HTMLSpanElement;
  private readonly aiScoreElement: HTMLSpanElement;
  private readonly timerElement: HTMLSpanElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly countdownElement: HTMLDivElement;
  private readonly countdownValueElement: HTMLSpanElement;
  private readonly onPause: () => void;

  private isVisible = false;
  private lastPlayerScore: number | null = null;
  private lastAiScore: number | null = null;
  private lastTimerText = '';
  private lastTimerLabel = '';
  private lastPhase: DuelPhase | null = null;
  private lastUrgent: boolean | null = null;
  private countdownNumber: number | null = null;
  private countdownVisible = false;
  private renderedCountdownNumber: number | null = null;
  private disposed = false;

  constructor(container: HTMLElement, onPause: () => void) {
    this.onPause = onPause;

    this.element = document.createElement('div');
    this.element.className = 'duel-hud';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Показатели дуэли');

    const bar = document.createElement('div');
    bar.className = 'duel-hud__bar';

    const scoreboard = document.createElement('div');
    scoreboard.className = 'duel-hud__scoreboard';

    const player = document.createElement('div');
    player.className = 'duel-hud__participant duel-hud__participant--player';
    const playerName = document.createElement('span');
    playerName.className = 'duel-hud__name';
    playerName.textContent = 'Вы';
    this.playerScoreElement = document.createElement('span');
    this.playerScoreElement.className = 'duel-hud__score';
    this.playerScoreElement.textContent = '0';
    player.append(playerName, this.playerScoreElement);

    const center = document.createElement('div');
    center.className = 'duel-hud__center';
    this.timerElement = document.createElement('span');
    this.timerElement.className = 'duel-hud__timer';
    this.timerElement.textContent = '0:00';
    center.appendChild(this.timerElement);

    const opponent = document.createElement('div');
    opponent.className = 'duel-hud__participant duel-hud__participant--opponent';
    const opponentName = document.createElement('span');
    opponentName.className = 'duel-hud__name';
    opponentName.textContent = 'Соперник';
    this.aiScoreElement = document.createElement('span');
    this.aiScoreElement.className = 'duel-hud__score';
    this.aiScoreElement.textContent = '0';
    opponent.append(opponentName, this.aiScoreElement);

    this.pauseButton = document.createElement('button');
    this.pauseButton.type = 'button';
    this.pauseButton.className = 'duel-button duel-button--secondary duel-hud__pause';
    this.pauseButton.innerHTML = `
      <svg class="duel-hud__pause-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor"/>
        <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor"/>
      </svg>`;
    this.pauseButton.setAttribute('aria-label', 'Пауза');
    this.pauseButton.setAttribute('title', 'Пауза');
    this.pauseButton.addEventListener('click', this.handlePauseClick);
    this.pauseButton.addEventListener('pointerdown', stopPointerPropagation);

    scoreboard.append(player, center, opponent);
    bar.append(scoreboard, this.pauseButton);

    this.countdownElement = document.createElement('div');
    this.countdownElement.className = 'duel-hud__countdown';
    this.countdownElement.setAttribute('aria-live', 'polite');
    this.countdownElement.setAttribute('aria-atomic', 'true');
    this.countdownElement.hidden = true;
    this.countdownElement.setAttribute('aria-hidden', 'true');

    const countdownCard = document.createElement('div');
    countdownCard.className = 'duel-hud__countdown-card';

    const countdownLabel = document.createElement('span');
    countdownLabel.className = 'duel-hud__countdown-label';
    countdownLabel.textContent = 'Приготовьтесь!';

    this.countdownValueElement = document.createElement('span');
    this.countdownValueElement.className = 'duel-hud__countdown-number';

    countdownCard.append(countdownLabel, this.countdownValueElement);
    this.countdownElement.appendChild(countdownCard);

    this.element.append(bar, this.countdownElement);
    container.appendChild(this.element);
    this.setVisible(false);
  }

  update(snapshot: DuelSnapshot): void {
    if (this.disposed) {
      return;
    }

    if (snapshot.playerScore !== this.lastPlayerScore) {
      this.lastPlayerScore = snapshot.playerScore;
      this.playerScoreElement.textContent = String(snapshot.playerScore);
    }

    if (snapshot.aiScore !== this.lastAiScore) {
      this.lastAiScore = snapshot.aiScore;
      this.aiScoreElement.textContent = String(snapshot.aiScore);
    }

    if (snapshot.phase !== this.lastPhase) {
      this.lastPhase = snapshot.phase;
      this.element.dataset.phase = snapshot.phase;
      const canPause = snapshot.phase !== 'result';
      this.pauseButton.hidden = !canPause;
      this.pauseButton.disabled = !canPause;
    }

    if (snapshot.phase === 'countdown') {
      this.countdownNumber = Math.max(1, Math.ceil(snapshot.countdownRemainingSeconds));
    } else {
      this.countdownNumber = null;
    }
    this.syncCountdown();

    const remainingSeconds = Math.max(0, Math.ceil(snapshot.duelRemainingSeconds));
    const urgent =
      snapshot.phase === 'playing' && remainingSeconds <= URGENT_SECONDS_THRESHOLD;
    if (urgent !== this.lastUrgent) {
      this.lastUrgent = urgent;
      this.element.dataset.urgent = String(urgent);
    }

    let timerText: string;
    let timerLabel: string;

    switch (snapshot.phase) {
      case 'countdown': {
        const countdown = Math.max(1, Math.ceil(snapshot.countdownRemainingSeconds));
        timerText = String(countdown);
        timerLabel = `До начала дуэли: ${countdown}`;
        break;
      }
      case 'playing':
        timerText = formatClock(remainingSeconds);
        timerLabel = `Оставшееся время: ${formatDurationLabel(remainingSeconds)}`;
        break;
      case 'finishing':
        timerText = '0:00';
        timerLabel = 'Основное время вышло, снежки завершают полёт';
        break;
      case 'result':
        timerText = '0:00';
        timerLabel = 'Дуэль завершена';
        break;
    }

    if (timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      this.timerElement.textContent = timerText;
    }

    if (timerLabel !== this.lastTimerLabel) {
      this.lastTimerLabel = timerLabel;
      this.timerElement.setAttribute('aria-label', timerLabel);
    }
  }

  setVisible(visible: boolean): void {
    if (this.disposed) {
      return;
    }

    if (!visible && this.element.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }

    this.isVisible = visible;
    this.element.hidden = !visible;
    this.element.dataset.visible = String(visible);
    if (visible) {
      this.element.removeAttribute('aria-hidden');
    } else {
      this.element.setAttribute('aria-hidden', 'true');
    }
    this.syncCountdown();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.setVisible(false);
    this.disposed = true;
    this.pauseButton.removeEventListener('click', this.handlePauseClick);
    this.pauseButton.removeEventListener('pointerdown', stopPointerPropagation);
    this.element.remove();
  }

  private syncCountdown(): void {
    const countdownNumber = this.lastPhase === 'countdown' ? this.countdownNumber : null;
    const shouldShow = this.isVisible && countdownNumber !== null;

    if (shouldShow !== this.countdownVisible) {
      this.countdownVisible = shouldShow;
      this.countdownElement.hidden = !shouldShow;
      if (shouldShow) {
        this.countdownElement.removeAttribute('aria-hidden');
      } else {
        this.countdownElement.setAttribute('aria-hidden', 'true');
      }
    }

    if (!shouldShow) {
      this.renderedCountdownNumber = null;
      return;
    }

    if (countdownNumber !== this.renderedCountdownNumber) {
      this.renderedCountdownNumber = countdownNumber;
      this.countdownValueElement.textContent = String(countdownNumber);
    }
  }

  private readonly handlePauseClick = (): void => {
    if (!this.disposed) {
      this.onPause();
    }
  };
}
