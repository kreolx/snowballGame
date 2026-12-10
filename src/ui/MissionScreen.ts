import type { MissionViewModel } from '../game/uiTypes';
import './duel.css';

export interface MissionScreenActions {
  onStart: (missionId: string) => void;
  onUpgrades: () => void;
}

interface MissionCardRefs {
  root: HTMLLIElement;
  card: HTMLElement;
  title: HTMLHeadingElement;
  duration: HTMLSpanElement;
  stats: HTMLDivElement;
  bestScoreValue: HTMLElement;
  bestRewardValue: HTMLElement;
  playsValue: HTMLElement;
  lockedReason: HTMLParagraphElement;
  startButton: HTMLButtonElement;
  lastTitle: string;
  lastDurationSeconds: number | null;
  lastUnlocked: boolean | null;
  lastBestScore: number | null;
  lastBestReward: number | null;
  lastPlays: number | null;
  lastLockedReason: string;
}

let nextMissionScreenId = 1;

function stopPointerPropagation(event: PointerEvent): void {
  event.stopPropagation();
}

function formatDuration(totalSeconds: number): string {
  const seconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.round(totalSeconds)) : 0;
  return `${seconds} сек`;
}

function getFocusableButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(
    (button) => !button.hidden && button.closest('[hidden]') === null,
  );
}

function createStat(label: string): { root: HTMLSpanElement; value: HTMLElement } {
  const root = document.createElement('span');
  root.className = 'mission-card__stat';
  root.append(`${label}: `);
  const value = document.createElement('strong');
  value.className = 'mission-card__stat-value';
  root.appendChild(value);
  return { root, value };
}

export class MissionScreen {
  private readonly element: HTMLElement;
  private readonly panel: HTMLDivElement;
  private readonly title: HTMLHeadingElement;
  private readonly balanceValue: HTMLElement;
  private readonly upgradesButton: HTMLButtonElement;
  private readonly list: HTMLUListElement;
  private readonly actions: MissionScreenActions;
  private readonly cards = new Map<string, MissionCardRefs>();

  private missions: readonly MissionViewModel[] = [];
  private lastRewardPoints: number | null = null;
  private isVisible = false;
  private disposed = false;
  private previousFocus: HTMLElement | null = null;

  constructor(container: HTMLElement, actions: MissionScreenActions) {
    this.actions = actions;
    const titleId = `mission-screen-title-${nextMissionScreenId++}`;

    this.element = document.createElement('section');
    this.element.className = 'mission-screen';
    this.element.setAttribute('aria-hidden', 'true');

    this.panel = document.createElement('div');
    this.panel.className = 'mission-screen__panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-labelledby', titleId);

    const header = document.createElement('div');
    header.className = 'mission-screen__header';

    this.title = document.createElement('h2');
    this.title.className = 'mission-screen__title';
    this.title.id = titleId;
    this.title.tabIndex = -1;
    this.title.textContent = 'Выбор миссии';

    const toolbar = document.createElement('div');
    toolbar.className = 'mission-screen__toolbar';

    const balance = document.createElement('p');
    balance.className = 'mission-screen__balance';
    balance.append('Очки награды: ');
    this.balanceValue = document.createElement('strong');
    this.balanceValue.className = 'mission-screen__balance-value';
    balance.appendChild(this.balanceValue);

    this.upgradesButton = document.createElement('button');
    this.upgradesButton.type = 'button';
    this.upgradesButton.className = 'duel-button duel-button--secondary mission-screen__upgrades';
    this.upgradesButton.textContent = 'Улучшения';
    this.upgradesButton.setAttribute('aria-label', 'Открыть улучшения');

    toolbar.append(balance, this.upgradesButton);

    const hint = document.createElement('p');
    hint.className = 'mission-screen__hint';
    hint.textContent = 'Потяните и отпустите, чтобы бросить снежок';

    header.append(this.title, toolbar, hint);

    this.list = document.createElement('ul');
    this.list.className = 'mission-screen__list';
    this.list.setAttribute('aria-label', 'Миссии');

    this.panel.append(header, this.list);
    this.element.appendChild(this.panel);

    this.element.addEventListener('pointerdown', stopPointerPropagation);
    this.element.addEventListener('keydown', this.handleKeyDown);
    this.list.addEventListener('click', this.handleListClick);
    this.upgradesButton.addEventListener('click', this.handleUpgradesClick);

    container.appendChild(this.element);
    this.element.hidden = true;
    this.element.dataset.visible = 'false';
  }

  get visible(): boolean {
    return this.isVisible;
  }

  show(missions: readonly MissionViewModel[], rewardPoints: number): void {
    if (this.disposed) {
      return;
    }

    this.missions = missions;
    this.renderBalance(rewardPoints);
    this.renderMissions(missions);

    if (!this.isVisible) {
      const activeElement = document.activeElement;
      this.previousFocus =
        activeElement instanceof HTMLElement && !this.element.contains(activeElement)
          ? activeElement
          : null;
      this.isVisible = true;
      this.element.hidden = false;
      this.element.dataset.visible = 'true';
      this.element.removeAttribute('aria-hidden');
      this.title.focus({ preventScroll: true });
      return;
    }

    this.ensureFocusInside();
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
    this.element.removeEventListener('pointerdown', stopPointerPropagation);
    this.element.removeEventListener('keydown', this.handleKeyDown);
    this.list.removeEventListener('click', this.handleListClick);
    this.upgradesButton.removeEventListener('click', this.handleUpgradesClick);
    this.cards.clear();
    this.element.remove();
  }

  private renderBalance(rewardPoints: number): void {
    if (rewardPoints === this.lastRewardPoints) {
      return;
    }
    this.lastRewardPoints = rewardPoints;
    this.balanceValue.textContent = String(rewardPoints);
  }

  private renderMissions(missions: readonly MissionViewModel[]): void {
    const seenIds = new Set<string>();

    missions.forEach((mission, index) => {
      seenIds.add(mission.id);
      let refs = this.cards.get(mission.id);
      if (!refs) {
        refs = this.createMissionCard(mission.id);
        this.cards.set(mission.id, refs);
      }

      const previousMission = index > 0 ? missions[index - 1] : undefined;
      this.updateMissionCard(refs, mission, previousMission);

      if (this.list.children[index] !== refs.root) {
        this.list.insertBefore(refs.root, this.list.children[index] ?? null);
      }
    });

    for (const [id, refs] of this.cards) {
      if (!seenIds.has(id)) {
        refs.root.remove();
        this.cards.delete(id);
      }
    }
  }

  private createMissionCard(missionId: string): MissionCardRefs {
    const root = document.createElement('li');
    root.className = 'mission-screen__item';

    const card = document.createElement('article');
    card.className = 'mission-card';

    const header = document.createElement('div');
    header.className = 'mission-card__header';
    const title = document.createElement('h3');
    title.className = 'mission-card__title';
    const duration = document.createElement('span');
    duration.className = 'mission-card__duration';
    header.append(title, duration);

    const stats = document.createElement('div');
    stats.className = 'mission-card__stats';
    const bestScore = createStat('Лучший счёт');
    const bestReward = createStat('Лучшая награда');
    const plays = createStat('Сыграно');
    stats.append(bestScore.root, bestReward.root, plays.root);

    const lockedReason = document.createElement('p');
    lockedReason.className = 'mission-card__locked-reason';
    lockedReason.hidden = true;

    const startButton = document.createElement('button');
    startButton.type = 'button';
    startButton.className = 'duel-button duel-button--primary mission-card__start';
    startButton.dataset.missionId = missionId;

    card.append(header, stats, lockedReason, startButton);
    root.appendChild(card);

    return {
      root,
      card,
      title,
      duration,
      stats,
      bestScoreValue: bestScore.value,
      bestRewardValue: bestReward.value,
      playsValue: plays.value,
      lockedReason,
      startButton,
      lastTitle: '',
      lastDurationSeconds: null,
      lastUnlocked: null,
      lastBestScore: null,
      lastBestReward: null,
      lastPlays: null,
      lastLockedReason: '',
    };
  }

  private updateMissionCard(
    refs: MissionCardRefs,
    mission: MissionViewModel,
    previousMission: MissionViewModel | undefined,
  ): void {
    if (refs.lastTitle !== mission.title) {
      refs.lastTitle = mission.title;
      refs.title.textContent = mission.title;
    }

    if (refs.lastDurationSeconds !== mission.durationSeconds) {
      refs.lastDurationSeconds = mission.durationSeconds;
      refs.duration.textContent = formatDuration(mission.durationSeconds);
    }

    if (refs.lastUnlocked !== mission.unlocked) {
      refs.lastUnlocked = mission.unlocked;
      refs.card.dataset.locked = String(!mission.unlocked);
      refs.startButton.disabled = !mission.unlocked;
      refs.startButton.textContent = mission.unlocked ? 'Начать' : 'Закрыто';
      refs.lockedReason.hidden = mission.unlocked;
    }

    const lockedReason = mission.unlocked
      ? ''
      : previousMission
        ? `Завершите миссию «${previousMission.title}», чтобы открыть`
        : 'Миссия пока закрыта';
    if (refs.lastLockedReason !== lockedReason) {
      refs.lastLockedReason = lockedReason;
      refs.lockedReason.textContent = lockedReason;
    }

    const startLabel = mission.unlocked
      ? `Начать миссию «${mission.title}»`
      : `Миссия «${mission.title}» закрыта`;
    if (refs.startButton.getAttribute('aria-label') !== startLabel) {
      refs.startButton.setAttribute('aria-label', startLabel);
    }

    refs.stats.hidden = !mission.unlocked && mission.plays === 0;

    if (refs.lastBestScore !== mission.bestScore) {
      refs.lastBestScore = mission.bestScore;
      refs.bestScoreValue.textContent = String(mission.bestScore);
    }

    if (refs.lastBestReward !== mission.bestReward) {
      refs.lastBestReward = mission.bestReward;
      refs.bestRewardValue.textContent = String(mission.bestReward);
    }

    if (refs.lastPlays !== mission.plays) {
      refs.lastPlays = mission.plays;
      refs.playsValue.textContent = String(mission.plays);
    }
  }

  private ensureFocusInside(): void {
    const activeElement = document.activeElement;
    if (
      activeElement instanceof HTMLElement &&
      this.panel.contains(activeElement) &&
      !(activeElement instanceof HTMLButtonElement && activeElement.disabled)
    ) {
      return;
    }

    const firstStartButton = getFocusableButtons(this.list)[0];
    (firstStartButton ?? this.upgradesButton).focus({ preventScroll: true });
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

  private readonly handleListClick = (event: MouseEvent): void => {
    if (this.disposed || !this.isVisible) {
      return;
    }

    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const button = target.closest<HTMLButtonElement>('button[data-mission-id]');
    if (!button || button.disabled || !this.list.contains(button)) {
      return;
    }

    const mission = this.missions.find(
      (candidate) => candidate.id === button.dataset.missionId,
    );
    if (mission?.unlocked) {
      this.actions.onStart(mission.id);
    }
  };

  private readonly handleUpgradesClick = (): void => {
    if (!this.disposed && this.isVisible) {
      this.actions.onUpgrades();
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || !this.isVisible || event.key !== 'Tab') {
      return;
    }

    const buttons = getFocusableButtons(this.panel);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) {
      event.preventDefault();
      this.title.focus({ preventScroll: true });
      return;
    }

    const activeElement = document.activeElement;
    if (event.shiftKey) {
      if (activeElement === first || activeElement === this.title || !this.panel.contains(activeElement)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
      return;
    }

    if (activeElement === last || !this.panel.contains(activeElement)) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  };
}
