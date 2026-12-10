import type { DuelSnapshot } from '../game/simulation/DuelState';
import type { DuelRewardView } from '../game/uiTypes';
import './duel.css';

export interface DuelOverlayActions {
  onResume: () => void;
  onRestart: () => void;
  onMissions: () => void;
  onUpgrades: () => void;
}

type OverlayMode = 'pause' | 'result';
type DuelOutcome = NonNullable<DuelSnapshot['outcome']>;

const OUTCOME_TITLES: Record<DuelOutcome, string> = {
  win: 'Победа!',
  loss: 'Поражение',
  draw: 'Ничья',
};

let nextOverlayId = 1;

function stopPointerPropagation(event: PointerEvent): void {
  event.stopPropagation();
}

function createButton(variantClass: string, label: string, ariaLabel: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `duel-button ${variantClass}`;
  button.textContent = label;
  button.setAttribute('aria-label', ariaLabel);
  return button;
}

function resolveOutcome(snapshot: DuelSnapshot): DuelOutcome {
  if (snapshot.outcome !== null) {
    return snapshot.outcome;
  }
  if (snapshot.playerScore > snapshot.aiScore) {
    return 'win';
  }
  if (snapshot.playerScore < snapshot.aiScore) {
    return 'loss';
  }
  return 'draw';
}

function getFocusableButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(
    (button) => !button.hidden && button.closest('[hidden]') === null,
  );
}

export class DuelOverlay {
  private readonly element: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  private readonly pauseView: HTMLDivElement;
  private readonly resultView: HTMLDivElement;
  private readonly resultTitle: HTMLHeadingElement;
  private readonly playerScoreElement: HTMLSpanElement;
  private readonly aiScoreElement: HTMLSpanElement;
  private readonly scoreSummary: HTMLDivElement;
  private readonly rewardSummary: HTMLDivElement;
  private readonly rewardEarned: HTMLParagraphElement;
  private readonly rewardBalance: HTMLParagraphElement;
  private readonly rewardWarning: HTMLParagraphElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly restartButton: HTMLButtonElement;
  private readonly resultUpgradesButton: HTMLButtonElement;
  private readonly pauseMissionsButton: HTMLButtonElement;
  private readonly resultMissionsButton: HTMLButtonElement;
  private readonly actions: DuelOverlayActions;
  private readonly pauseTitleId: string;
  private readonly resultTitleId: string;

  private mode: OverlayMode = 'pause';
  private isVisible = false;
  private disposed = false;
  private previousFocus: HTMLElement | null = null;
  private lastResultKey = '';
  private lastRewardKey = '';

  constructor(container: HTMLElement, actions: DuelOverlayActions) {
    this.actions = actions;
    const id = nextOverlayId++;
    this.pauseTitleId = `duel-overlay-pause-title-${id}`;
    this.resultTitleId = `duel-overlay-result-title-${id}`;

    this.element = document.createElement('div');
    this.element.className = 'duel-overlay';
    this.element.setAttribute('aria-hidden', 'true');

    this.panel = document.createElement('div');
    this.panel.className = 'duel-overlay__panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-labelledby', this.pauseTitleId);

    this.pauseView = document.createElement('div');
    this.pauseView.className = 'duel-overlay__view duel-overlay__view--pause';
    const pauseTitle = document.createElement('h2');
    pauseTitle.className = 'duel-overlay__title';
    pauseTitle.id = this.pauseTitleId;
    pauseTitle.textContent = 'Пауза';
    const pauseActions = document.createElement('div');
    pauseActions.className = 'duel-overlay__actions';
    this.resumeButton = createButton(
      'duel-button--primary',
      'Продолжить',
      'Продолжить дуэль',
    );
    this.pauseMissionsButton = createButton(
      'duel-button--secondary',
      'К миссиям',
      'Вернуться к миссиям',
    );
    pauseActions.append(this.resumeButton, this.pauseMissionsButton);
    this.pauseView.append(pauseTitle, pauseActions);

    this.resultView = document.createElement('div');
    this.resultView.className = 'duel-overlay__view duel-overlay__view--result';
    this.resultView.hidden = true;
    this.resultTitle = document.createElement('h2');
    this.resultTitle.className = 'duel-overlay__title';
    this.resultTitle.id = this.resultTitleId;

    this.scoreSummary = document.createElement('div');
    this.scoreSummary.className = 'duel-overlay__score';
    this.scoreSummary.setAttribute('role', 'group');
    const playerSide = document.createElement('div');
    playerSide.className = 'duel-overlay__score-side';
    const playerLabel = document.createElement('span');
    playerLabel.className = 'duel-overlay__score-label';
    playerLabel.textContent = 'Вы';
    this.playerScoreElement = document.createElement('span');
    this.playerScoreElement.className = 'duel-overlay__score-value';
    playerSide.append(playerLabel, this.playerScoreElement);

    const separator = document.createElement('span');
    separator.className = 'duel-overlay__score-separator';
    separator.setAttribute('aria-hidden', 'true');
    separator.textContent = ':';

    const aiSide = document.createElement('div');
    aiSide.className = 'duel-overlay__score-side';
    const aiLabel = document.createElement('span');
    aiLabel.className = 'duel-overlay__score-label';
    aiLabel.textContent = 'Соперник';
    this.aiScoreElement = document.createElement('span');
    this.aiScoreElement.className = 'duel-overlay__score-value';
    aiSide.append(aiLabel, this.aiScoreElement);
    this.scoreSummary.append(playerSide, separator, aiSide);

    this.rewardSummary = document.createElement('div');
    this.rewardSummary.className = 'duel-overlay__reward';
    this.rewardSummary.setAttribute('role', 'group');
    this.rewardSummary.setAttribute('aria-label', 'Награда за дуэль');
    this.rewardSummary.setAttribute('aria-live', 'polite');
    this.rewardSummary.hidden = true;
    this.rewardEarned = document.createElement('p');
    this.rewardEarned.className = 'duel-overlay__reward-earned';
    this.rewardBalance = document.createElement('p');
    this.rewardBalance.className = 'duel-overlay__reward-balance';
    this.rewardWarning = document.createElement('p');
    this.rewardWarning.className = 'duel-overlay__reward-warning';
    this.rewardWarning.setAttribute('role', 'alert');
    this.rewardWarning.hidden = true;
    this.rewardSummary.append(this.rewardEarned, this.rewardBalance, this.rewardWarning);

    const resultActions = document.createElement('div');
    resultActions.className = 'duel-overlay__actions';
    this.restartButton = createButton(
      'duel-button--primary',
      'Ещё раз',
      'Сыграть ещё раз',
    );
    this.resultUpgradesButton = createButton(
      'duel-button--secondary',
      'Улучшения',
      'Открыть улучшения',
    );
    this.resultMissionsButton = createButton(
      'duel-button--secondary',
      'К миссиям',
      'Вернуться к миссиям',
    );
    resultActions.append(
      this.restartButton,
      this.resultUpgradesButton,
      this.resultMissionsButton,
    );
    this.resultView.append(
      this.resultTitle,
      this.scoreSummary,
      this.rewardSummary,
      resultActions,
    );

    this.panel.append(this.pauseView, this.resultView);
    this.element.appendChild(this.panel);

    this.element.addEventListener('keydown', this.handleKeyDown);
    this.element.addEventListener('pointerdown', stopPointerPropagation);
    this.resumeButton.addEventListener('click', this.handleResumeClick);
    this.restartButton.addEventListener('click', this.handleRestartClick);
    this.resultUpgradesButton.addEventListener('click', this.handleUpgradesClick);
    this.pauseMissionsButton.addEventListener('click', this.handleMissionsClick);
    this.resultMissionsButton.addEventListener('click', this.handleMissionsClick);

    container.appendChild(this.element);
    this.element.hidden = true;
    this.element.dataset.visible = 'false';
  }

  get visible(): boolean {
    return this.isVisible;
  }

  showPause(): void {
    if (this.disposed) {
      return;
    }

    const shouldMoveFocus = !this.isVisible || this.mode !== 'pause';
    this.mode = 'pause';
    this.element.dataset.mode = 'pause';
    this.panel.setAttribute('aria-labelledby', this.pauseTitleId);
    this.pauseView.hidden = false;
    this.resultView.hidden = true;
    this.open();

    if (shouldMoveFocus) {
      this.resumeButton.focus({ preventScroll: true });
    }
  }

  showResult(snapshot: DuelSnapshot, reward?: DuelRewardView): void {
    if (this.disposed) {
      return;
    }

    const outcome = resolveOutcome(snapshot);
    const resultKey = `${outcome}:${snapshot.playerScore}:${snapshot.aiScore}`;
    if (resultKey !== this.lastResultKey) {
      this.lastResultKey = resultKey;
      this.resultTitle.textContent = OUTCOME_TITLES[outcome];
      this.panel.dataset.outcome = outcome;
      this.playerScoreElement.textContent = String(snapshot.playerScore);
      this.aiScoreElement.textContent = String(snapshot.aiScore);
      this.scoreSummary.setAttribute(
        'aria-label',
        `Итоговый счёт. Вы: ${snapshot.playerScore}. Соперник: ${snapshot.aiScore}.`,
      );
    }

    this.renderReward(reward);

    const shouldMoveFocus = !this.isVisible || this.mode !== 'result';
    this.mode = 'result';
    this.element.dataset.mode = 'result';
    this.panel.setAttribute('aria-labelledby', this.resultTitleId);
    this.pauseView.hidden = true;
    this.resultView.hidden = false;
    this.open();

    if (shouldMoveFocus) {
      this.restartButton.focus({ preventScroll: true });
    }
  }

  hide(): void {
    if (this.disposed || !this.isVisible) {
      return;
    }

    this.isVisible = false;
    this.element.hidden = true;
    this.element.dataset.visible = 'false';
    this.element.setAttribute('aria-hidden', 'true');
    this.restoreFocus();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    if (this.isVisible) {
      this.isVisible = false;
      this.restoreFocus();
    }
    this.disposed = true;

    this.element.removeEventListener('keydown', this.handleKeyDown);
    this.element.removeEventListener('pointerdown', stopPointerPropagation);
    this.resumeButton.removeEventListener('click', this.handleResumeClick);
    this.restartButton.removeEventListener('click', this.handleRestartClick);
    this.resultUpgradesButton.removeEventListener('click', this.handleUpgradesClick);
    this.pauseMissionsButton.removeEventListener('click', this.handleMissionsClick);
    this.resultMissionsButton.removeEventListener('click', this.handleMissionsClick);
    this.element.remove();
  }

  private renderReward(reward: DuelRewardView | undefined): void {
    if (!reward) {
      if (this.lastRewardKey !== 'saving') {
        this.lastRewardKey = 'saving';
        this.rewardSummary.hidden = false;
        this.rewardSummary.dataset.state = 'saving';
        this.rewardEarned.textContent = 'Сохранение…';
        this.rewardBalance.hidden = true;
        this.rewardBalance.textContent = '';
        this.rewardWarning.hidden = true;
        this.rewardWarning.textContent = '';
      }
      return;
    }

    const rewardKey = `${reward.earned}:${reward.balance}:${reward.persisted}`;
    if (rewardKey === this.lastRewardKey) {
      return;
    }

    this.lastRewardKey = rewardKey;
    this.rewardSummary.hidden = false;
    this.rewardSummary.dataset.state = 'resolved';
    this.rewardEarned.textContent = `Получено: ${reward.earned} очков награды`;
    this.rewardBalance.hidden = false;
    this.rewardBalance.textContent = `Новый баланс: ${reward.balance} очков награды`;
    if (reward.persisted === false) {
      this.rewardWarning.hidden = false;
      this.rewardWarning.textContent = 'Не сохранено';
    } else {
      this.rewardWarning.hidden = true;
      this.rewardWarning.textContent = '';
    }
  }

  private open(): void {
    if (this.isVisible) {
      return;
    }

    const activeElement = document.activeElement;
    this.previousFocus =
      activeElement instanceof HTMLElement && !this.element.contains(activeElement)
        ? activeElement
        : null;
    this.isVisible = true;
    this.element.hidden = false;
    this.element.dataset.visible = 'true';
    this.element.removeAttribute('aria-hidden');
  }

  private restoreFocus(): void {
    const target = this.previousFocus;
    this.previousFocus = null;
    if (
      target &&
      target.isConnected &&
      target !== document.body &&
      target.closest('[hidden], [aria-hidden="true"], [inert]') === null &&
      !(target instanceof HTMLButtonElement && target.disabled)
    ) {
      target.focus({ preventScroll: true });
    }
    if (this.element.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }

  private readonly handleResumeClick = (): void => {
    if (!this.disposed && this.isVisible) {
      this.actions.onResume();
    }
  };

  private readonly handleRestartClick = (): void => {
    if (!this.disposed && this.isVisible) {
      this.actions.onRestart();
    }
  };

  private readonly handleUpgradesClick = (): void => {
    if (!this.disposed && this.isVisible) {
      this.actions.onUpgrades();
    }
  };

  private readonly handleMissionsClick = (): void => {
    if (!this.disposed && this.isVisible) {
      this.actions.onMissions();
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || !this.isVisible) {
      return;
    }

    if (event.key === 'Escape' && this.mode === 'pause') {
      event.preventDefault();
      event.stopPropagation();
      this.actions.onResume();
      return;
    }

    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  };

  private trapFocus(event: KeyboardEvent): void {
    const activeView = this.mode === 'pause' ? this.pauseView : this.resultView;
    const buttons = getFocusableButtons(activeView);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) {
      return;
    }

    const activeElement = document.activeElement;
    if (event.shiftKey) {
      if (activeElement === first || !this.panel.contains(activeElement)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
      return;
    }

    if (activeElement === last || !this.panel.contains(activeElement)) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }
}
