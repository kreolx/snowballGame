import type { MissionViewModel } from '../game/uiTypes';
import { createMissionPath } from './missionPath';
import type { MissionPathLayout, MissionPathOptions } from './missionPath';
import { SHOP_ICON_SVG } from './navigationIcons';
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
  badge: HTMLSpanElement;
  playIcon: HTMLSpanElement;
  lockIcon: HTMLSpanElement;
  startButton: HTMLButtonElement;
  starsRow: HTMLDivElement;
  stars: HTMLElement[];
  lastTitle: string;
  lastDurationSeconds: number | null;
  lastUnlocked: boolean | null;
  lastBestScore: number | null;
  lastBestReward: number | null;
  lastPlays: number | null;
  lastLockedReason: string;
  lastBadgeNumber: number;
  lastCurrent: boolean | null;
  lastLeft: string;
  lastTop: string;
}

let nextMissionScreenId = 1;

const STAR_PATH =
  'M12 2.8l2.83 5.9 6.47.83-4.76 4.5 1.22 6.37L12 17.1l-5.76 3.3 1.22-6.37-4.76-4.5 6.47-.83z';

const PLAY_ICON_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8.5 5.2v13.6L19 12z" fill="currentColor"/></svg>';

const LOCK_ICON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg>';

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

function getCurrentMissionIndex(missions: readonly MissionViewModel[]): number {
  let currentIndex = 0;
  missions.forEach((mission, index) => {
    if (mission.unlocked) {
      currentIndex = index;
    }
  });
  return currentIndex;
}

function getCurrentMissionId(missions: readonly MissionViewModel[]): string | null {
  return missions[getCurrentMissionIndex(missions)]?.id ?? null;
}

export class MissionScreen {
  private readonly element: HTMLElement;
  private readonly panel: HTMLDivElement;
  private readonly title: HTMLHeadingElement;
  private readonly shopButton: HTMLButtonElement;
  private readonly pathScroll: HTMLDivElement;
  private readonly list: HTMLUListElement;
  private readonly pathSvg: SVGSVGElement;
  private readonly pathUnderlay: SVGPathElement;
  private readonly pathStroke: SVGPathElement;
  private readonly actions: MissionScreenActions;
  private readonly cards = new Map<string, MissionCardRefs>();

  private missions: readonly MissionViewModel[] = [];
  private currentMissionId: string | null = null;
  private pathLayout: MissionPathLayout | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeListenerAttached = false;
  private isVisible = false;
  private disposed = false;
  private previousFocus: HTMLElement | null = null;
  private scrollFrame = 0;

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

    const hint = document.createElement('p');
    hint.className = 'mission-screen__hint';
    hint.textContent = 'Пройденные миссии — внизу';

    header.append(this.title, hint);

    this.shopButton = document.createElement('button');
    this.shopButton.type = 'button';
    this.shopButton.className =
      'duel-button duel-button--secondary screen-nav-button mission-screen__shop';
    this.shopButton.title = 'Открыть улучшения';
    this.shopButton.setAttribute('aria-label', 'Открыть улучшения');
    this.shopButton.innerHTML = SHOP_ICON_SVG;

    this.pathScroll = document.createElement('div');
    this.pathScroll.className = 'mission-screen__path-scroll';

    this.list = document.createElement('ul');
    this.list.className = 'mission-screen__list';
    this.list.setAttribute('aria-label', 'Миссии');

    const svgNamespace = 'http://www.w3.org/2000/svg';
    this.pathSvg = document.createElementNS(svgNamespace, 'svg');
    this.pathSvg.setAttribute('class', 'mission-path__line');
    this.pathSvg.setAttribute('aria-hidden', 'true');
    this.pathSvg.setAttribute('focusable', 'false');

    this.pathUnderlay = document.createElementNS(svgNamespace, 'path');
    this.pathUnderlay.setAttribute('class', 'mission-path__underlay');
    this.pathStroke = document.createElementNS(svgNamespace, 'path');
    this.pathStroke.setAttribute('class', 'mission-path__stroke');
    this.pathSvg.append(this.pathUnderlay, this.pathStroke);
    this.list.appendChild(this.pathSvg);

    this.pathScroll.appendChild(this.list);
    this.panel.append(header, this.shopButton, this.pathScroll);
    this.element.appendChild(this.panel);

    this.element.addEventListener('pointerdown', stopPointerPropagation);
    this.element.addEventListener('keydown', this.handleKeyDown);
    this.list.addEventListener('click', this.handleListClick);
    this.shopButton.addEventListener('click', this.handleUpgradesClick);

    container.appendChild(this.element);
    this.element.hidden = true;
    this.element.dataset.visible = 'false';
    this.installResizeTracking();
  }

  get visible(): boolean {
    return this.isVisible;
  }

  show(missions: readonly MissionViewModel[]): void {
    if (this.disposed) {
      return;
    }

    const previousCurrentMissionId = this.currentMissionId;
    const currentMissionId = getCurrentMissionId(missions);

    this.missions = missions;
    this.currentMissionId = currentMissionId;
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
      // До show элемент скрыт (display:none) и clientWidth равен нулю — раскладку
      // строим заново уже по реальным размерам контейнера.
      this.rebuildPathLayout();
      this.title.focus({ preventScroll: true });
      this.scheduleScrollToCurrentMission();
      return;
    }

    if (currentMissionId !== previousCurrentMissionId) {
      this.scheduleScrollToCurrentMission();
    }

    this.ensureFocusInside();
  }

  hide(): void {
    if (this.disposed || !this.isVisible) {
      return;
    }

    this.cancelScheduledScroll();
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

    this.cancelScheduledScroll();
    this.uninstallResizeTracking();
    if (this.isVisible) {
      this.isVisible = false;
      this.restoreFocus();
    }
    this.disposed = true;
    this.element.removeEventListener('pointerdown', stopPointerPropagation);
    this.element.removeEventListener('keydown', this.handleKeyDown);
    this.list.removeEventListener('click', this.handleListClick);
    this.shopButton.removeEventListener('click', this.handleUpgradesClick);
    this.cards.clear();
    this.element.remove();
  }

  private renderMissions(missions: readonly MissionViewModel[]): void {
    if (missions.length === 0) {
      this.applyPathLayout(null);
    } else if (!this.pathLayout || this.pathLayout.points.length !== missions.length) {
      if (this.isVisible) {
        this.rebuildPathLayout();
      } else {
        // Пока экран скрыт, размеры контейнера недоступны (display:none -> clientWidth 0),
        // поэтому измерять нечего; первый show пересчитает раскладку после unhide.
        this.applyPathLayout(createMissionPath(missions.length));
      }
    }

    const currentIndex = getCurrentMissionIndex(missions);
    const seenIds = new Set<string>();

    missions.forEach((mission, index) => {
      seenIds.add(mission.id);
      let refs = this.cards.get(mission.id);
      if (!refs) {
        refs = this.createMissionCard(mission.id);
        this.cards.set(mission.id, refs);
      }

      const previousMission = index > 0 ? missions[index - 1] : undefined;
      this.updateMissionCard(refs, mission, index, currentIndex, previousMission);

      if (this.list.children[index + 1] !== refs.root) {
        this.list.insertBefore(refs.root, this.list.children[index + 1] ?? null);
      }
    });

    for (const [id, refs] of this.cards) {
      if (!seenIds.has(id)) {
        refs.root.remove();
        this.cards.delete(id);
      }
    }
  }

  private applyPathLayout(layout: MissionPathLayout | null): void {
    this.pathLayout = layout;
    if (!layout) {
      this.pathSvg.removeAttribute('viewBox');
      this.pathUnderlay.removeAttribute('d');
      this.pathStroke.removeAttribute('d');
      this.list.style.removeProperty('aspect-ratio');
      return;
    }

    this.pathSvg.setAttribute('viewBox', layout.viewBox);
    this.pathUnderlay.setAttribute('d', layout.path);
    this.pathStroke.setAttribute('d', layout.path);
    this.list.style.aspectRatio = `${layout.width} / ${layout.height}`;
  }

  private installResizeTracking(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.pathScroll);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this.handleResize);
      this.resizeListenerAttached = true;
    }
  }

  private uninstallResizeTracking(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.resizeListenerAttached && typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
      this.resizeListenerAttached = false;
    }
  }

  private readonly handleResize = (): void => {
    if (this.disposed || this.missions.length === 0) {
      return;
    }
    // Пересчёт раскладки не трогает scrollTop: auto-scroll только через scheduleScrollToCurrentMission.
    this.rebuildPathLayout();
  };

  private rebuildPathLayout(): void {
    const count = this.missions.length;
    if (count === 0) {
      this.applyPathLayout(null);
      return;
    }

    const width = this.pathScroll.clientWidth;
    const height = this.pathScroll.clientHeight;
    // clientWidth === 0 встречается до первого show и в небраузерных DOM — там
    // используем дефолтную ширину, чтобы раскладка не ломалась.
    const options: MissionPathOptions =
      width > 0 ? { width, ...(height > 0 ? { height } : {}) } : {};
    this.applyPathLayout(createMissionPath(count, options));

    this.missions.forEach((mission, index) => {
      const refs = this.cards.get(mission.id);
      if (refs) {
        this.applyCardPosition(refs, index);
      }
    });
  }

  private applyCardPosition(refs: MissionCardRefs, index: number): void {
    const point = this.pathLayout?.points[index];
    if (!point || !this.pathLayout) {
      return;
    }
    const left = `${(point.x / this.pathLayout.width) * 100}%`;
    const top = `${(point.y / this.pathLayout.height) * 100}%`;
    if (refs.lastLeft !== left) {
      refs.lastLeft = left;
      refs.root.style.left = left;
    }
    if (refs.lastTop !== top) {
      refs.lastTop = top;
      refs.root.style.top = top;
    }
  }

  private createMissionCard(missionId: string): MissionCardRefs {
    const root = document.createElement('li');
    root.className = 'mission-screen__item';

    const card = document.createElement('article');
    card.className = 'mission-card mission-node';

    const startButton = document.createElement('button');
    startButton.type = 'button';
    startButton.className = 'mission-card__start mission-node__start';
    startButton.dataset.missionId = missionId;

    const badge = document.createElement('span');
    badge.className = 'mission-node__badge';
    badge.setAttribute('aria-hidden', 'true');

    const playIcon = document.createElement('span');
    playIcon.className = 'mission-node__icon mission-node__icon--play';
    playIcon.innerHTML = PLAY_ICON_SVG;

    const lockIcon = document.createElement('span');
    lockIcon.className = 'mission-node__icon mission-node__icon--lock';
    lockIcon.innerHTML = LOCK_ICON_SVG;
    lockIcon.hidden = true;

    startButton.append(badge, playIcon, lockIcon);

    const starsRow = document.createElement('div');
    starsRow.className = 'mission-node__stars';
    starsRow.setAttribute('role', 'img');
    const stars: HTMLElement[] = [];
    for (let starIndex = 0; starIndex < 3; starIndex += 1) {
      const star = document.createElement('span');
      star.className = 'mission-node__star';
      star.setAttribute('aria-hidden', 'true');
      star.innerHTML = `<svg viewBox="0 0 24 24" focusable="false"><path d="${STAR_PATH}"/></svg>`;
      starsRow.appendChild(star);
      stars.push(star);
    }

    const details = document.createElement('div');
    details.className = 'mission-node__details visually-hidden';

    const title = document.createElement('h3');
    title.className = 'mission-card__title';

    const duration = document.createElement('span');
    duration.className = 'mission-card__duration';

    const stats = document.createElement('div');
    stats.className = 'mission-card__stats';
    const bestScore = createStat('Лучший счёт');
    const bestReward = createStat('Лучшая награда');
    const plays = createStat('Сыграно');
    stats.append(bestScore.root, bestReward.root, plays.root);

    const lockedReason = document.createElement('p');
    lockedReason.className = 'mission-card__locked-reason';
    lockedReason.hidden = true;

    details.append(title, duration, stats, lockedReason);

    card.append(startButton, starsRow, details);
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
      badge,
      playIcon,
      lockIcon,
      startButton,
      starsRow,
      stars,
      lastTitle: '',
      lastDurationSeconds: null,
      lastUnlocked: null,
      lastBestScore: null,
      lastBestReward: null,
      lastPlays: null,
      lastLockedReason: '',
      lastBadgeNumber: 0,
      lastCurrent: null,
      lastLeft: '',
      lastTop: '',
    };
  }

  private updateMissionCard(
    refs: MissionCardRefs,
    mission: MissionViewModel,
    index: number,
    currentIndex: number,
    previousMission: MissionViewModel | undefined,
  ): void {
    this.applyCardPosition(refs, index);

    const badgeNumber = index + 1;
    if (refs.lastBadgeNumber !== badgeNumber) {
      refs.lastBadgeNumber = badgeNumber;
      refs.badge.textContent = String(badgeNumber);
    }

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
      refs.startButton.disabled = !mission.unlocked;
      refs.playIcon.hidden = !mission.unlocked;
      refs.lockIcon.hidden = mission.unlocked;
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
      ? `Миссия ${badgeNumber}. «${mission.title}», доступна`
      : `Миссия ${badgeNumber}. «${mission.title}», закрыта. ${lockedReason}`;
    if (refs.startButton.getAttribute('aria-label') !== startLabel) {
      refs.startButton.setAttribute('aria-label', startLabel);
    }

    const starsLabel = `Лучшая награда: ${mission.bestReward} из 3`;
    if (refs.starsRow.getAttribute('aria-label') !== starsLabel) {
      refs.starsRow.setAttribute('aria-label', starsLabel);
    }

    refs.stars.forEach((star, starIndex) => {
      const filled = starIndex < mission.bestReward ? 'true' : 'false';
      if (star.dataset.filled !== filled) {
        star.dataset.filled = filled;
      }
    });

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

    const current = index === currentIndex;
    if (refs.lastCurrent !== current) {
      refs.lastCurrent = current;
      refs.card.dataset.current = String(current);
    }
  }

  private scheduleScrollToCurrentMission(): void {
    if (this.missions.length === 0) {
      return;
    }
    this.cancelScheduledScroll();
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = requestAnimationFrame(() => {
        this.scrollFrame = 0;
        if (this.disposed || !this.isVisible) {
          return;
        }
        this.scrollToCurrentMission();
      });
    });
  }

  private cancelScheduledScroll(): void {
    if (this.scrollFrame !== 0) {
      cancelAnimationFrame(this.scrollFrame);
      this.scrollFrame = 0;
    }
  }

  private scrollToCurrentMission(): void {
    const index = getCurrentMissionIndex(this.missions);
    const mission = this.missions[index];
    const refs = mission ? this.cards.get(mission.id) : undefined;
    if (!refs) {
      return;
    }

    // .mission-screen__item сдвинут translate(-50%, -50%), поэтому визуальный центр узла — это его offsetTop.
    const nodeCenter = refs.root.offsetTop;
    const viewportHeight = this.pathScroll.clientHeight;
    const maxScrollTop = Math.max(0, this.pathScroll.scrollHeight - viewportHeight);
    const target = Math.min(maxScrollTop, Math.max(0, nodeCenter - viewportHeight / 2));
    this.pathScroll.scrollTop = target;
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
    (firstStartButton ?? this.shopButton).focus({ preventScroll: true });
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
