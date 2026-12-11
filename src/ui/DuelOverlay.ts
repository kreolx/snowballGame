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

const STAR_PATH =
  'M12 2.8l2.83 5.9 6.47.83-4.76 4.5 1.22 6.37L12 17.1l-5.76 3.3 1.22-6.37-4.76-4.5 6.47-.83z';

const ICON_SVG_ATTRIBUTES =
  'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';

const REPLAY_ICON_SVG = `<svg ${ICON_SVG_ATTRIBUTES}><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/></svg>`;
const HOME_ICON_SVG = `<svg ${ICON_SVG_ATTRIBUTES}><path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/></svg>`;
const WRENCH_ICON_SVG = `<svg ${ICON_SVG_ATTRIBUTES}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/></svg>`;

function createIconButton(title: string, ariaLabel: string, iconSvg: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'duel-overlay__icon-button';
  button.title = title;
  button.setAttribute('aria-label', ariaLabel);
  button.innerHTML = iconSvg;
  return button;
}

function createStar(): HTMLSpanElement {
  const star = document.createElement('span');
  star.className = 'duel-overlay__star';
  star.setAttribute('aria-hidden', 'true');
  star.innerHTML = `<svg viewBox="0 0 24 24" focusable="false"><path d="${STAR_PATH}"/></svg>`;
  return star;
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
  private readonly rewardStarsRow: HTMLDivElement;
  private readonly rewardStars: HTMLSpanElement[];
  private readonly rewardStatus: HTMLParagraphElement;
  private readonly rewardAnnouncement: HTMLParagraphElement;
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
    this.panel.tabIndex = -1;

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

    this.rewardStarsRow = document.createElement('div');
    this.rewardStarsRow.className = 'duel-overlay__stars';
    this.rewardStarsRow.setAttribute('role', 'group');
    this.rewardStars = [createStar(), createStar(), createStar()];
    this.rewardStarsRow.append(...this.rewardStars);

    this.rewardStatus = document.createElement('p');
    this.rewardStatus.className = 'duel-overlay__reward-status';
    this.rewardStatus.setAttribute('role', 'status');
    this.rewardStatus.hidden = true;

    this.rewardAnnouncement = document.createElement('p');
    this.rewardAnnouncement.className = 'duel-overlay__reward-announcement visually-hidden';
    this.rewardAnnouncement.setAttribute('role', 'status');

    const resultActions = document.createElement('div');
    resultActions.className = 'duel-overlay__icon-actions';
    this.restartButton = createIconButton('Ещё раз', 'Сыграть ещё раз', REPLAY_ICON_SVG);
    this.resultMissionsButton = createIconButton(
      'К миссиям',
      'Вернуться к миссиям',
      HOME_ICON_SVG,
    );
    this.resultUpgradesButton = createIconButton(
      'Улучшения',
      'Открыть улучшения',
      WRENCH_ICON_SVG,
    );
    resultActions.append(
      this.restartButton,
      this.resultMissionsButton,
      this.resultUpgradesButton,
    );
    this.resultView.append(
      this.resultTitle,
      this.rewardStarsRow,
      this.rewardStatus,
      this.rewardAnnouncement,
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
    if (outcome !== this.lastResultKey) {
      this.lastResultKey = outcome;
      this.resultTitle.textContent = OUTCOME_TITLES[outcome];
      this.panel.dataset.outcome = outcome;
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
      this.focusResultDefault();
    }
  }

  setResultActionsEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }
    this.resultView.setAttribute('aria-busy', String(!enabled));
    this.restartButton.disabled = !enabled;
    this.resultMissionsButton.disabled = !enabled;
    this.resultUpgradesButton.disabled = !enabled;

    if (!enabled && this.mode === 'result' && this.resultView.contains(document.activeElement)) {
      this.panel.focus({ preventScroll: true });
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
        this.setEarnedStars(0);
        this.rewardStarsRow.setAttribute('aria-label', 'Награда за дуэль ещё не начислена');
        this.rewardAnnouncement.textContent = '';
        this.rewardStatus.setAttribute('role', 'status');
        this.rewardStatus.hidden = false;
        this.rewardStatus.removeAttribute('data-tone');
        this.rewardStatus.textContent = 'Сохранение награды…';
      }
      return;
    }

    const rewardKey = `${reward.earned}:${reward.persisted}`;
    if (rewardKey === this.lastRewardKey) {
      return;
    }

    this.lastRewardKey = rewardKey;
    this.setEarnedStars(reward.earned);
    this.rewardStarsRow.setAttribute(
      'aria-label',
      `Награда за дуэль: ${reward.earned} из 3 звёзд`,
    );
    this.rewardAnnouncement.textContent = `Награда за дуэль: ${reward.earned} из 3 звёзд`;
    if (reward.persisted === false) {
      this.rewardStatus.setAttribute('role', 'alert');
      this.rewardStatus.hidden = false;
      this.rewardStatus.dataset.tone = 'alert';
      this.rewardStatus.textContent = 'Не сохранено';
    } else {
      this.rewardStatus.setAttribute('role', 'status');
      this.rewardStatus.hidden = true;
      this.rewardStatus.removeAttribute('data-tone');
      this.rewardStatus.textContent = '';
    }
  }

  private setEarnedStars(earned: number): void {
    this.rewardStars.forEach((star, index) => {
      star.dataset.filled = index < earned ? 'true' : 'false';
    });
  }

  private focusResultDefault(): void {
    if (!this.restartButton.disabled) {
      this.restartButton.focus({ preventScroll: true });
    } else {
      this.panel.focus({ preventScroll: true });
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
      event.preventDefault();
      if (document.activeElement !== this.panel) {
        this.panel.focus({ preventScroll: true });
      }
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
