import { BALANCE } from '../game/config/balance';
import { getPlayerModifiers } from '../game/config/upgrades';
import type { UpgradeId } from '../game/config/upgrades';
import type { UpgradeViewModel } from '../game/uiTypes';
import './duel.css';

export interface UpgradeScreenActions {
  onBuy: (id: UpgradeId) => void;
  onBack: () => void;
}

type UpgradeBuyState = 'max' | 'busy' | 'insufficient' | 'affordable';

interface UpgradeCardRefs {
  root: HTMLLIElement;
  card: HTMLElement;
  title: HTMLHeadingElement;
  level: HTMLSpanElement;
  pipsContainer: HTMLDivElement;
  pips: HTMLSpanElement[];
  description: HTMLParagraphElement;
  effect: HTMLParagraphElement;
  price: HTMLSpanElement;
  buyButton: HTMLButtonElement;
  lastTitle: string;
  lastDescription: string;
  lastLevel: number | null;
  lastMaxLevel: number | null;
  lastEffect: string;
  lastCost: number | null;
  lastState: UpgradeBuyState | null;
}

let nextUpgradeScreenId = 1;

function stopPointerPropagation(event: PointerEvent): void {
  event.stopPropagation();
}

function getFocusableButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter(
    (button) => !button.hidden && button.closest('[hidden]') === null,
  );
}

function formatSeconds(value: number, fractionDigits: number): string {
  return `${value.toFixed(fractionDigits).replace('.', ',')} с`;
}

function resolveBuyState(upgrade: UpgradeViewModel, busy: boolean): UpgradeBuyState {
  if (upgrade.cost === null || upgrade.level >= upgrade.maxLevel) {
    return 'max';
  }
  if (busy) {
    return 'busy';
  }
  return upgrade.affordable ? 'affordable' : 'insufficient';
}

function canPurchase(upgrade: UpgradeViewModel | undefined): upgrade is UpgradeViewModel {
  return (
    upgrade !== undefined &&
    upgrade.cost !== null &&
    upgrade.level < upgrade.maxLevel &&
    upgrade.affordable
  );
}

function describeEffect(upgrade: UpgradeViewModel): string {
  const level = Math.max(0, Math.floor(upgrade.level));
  const isMax = upgrade.cost === null || level >= upgrade.maxLevel;
  let current: string;
  let next: string;

  switch (upgrade.id) {
    case 'power':
      current = level > 0 ? `+${level} м/с к скорости` : 'базовая скорость';
      next = `+${level + 1} м/с к скорости`;
      break;
    case 'quickHands': {
      const currentSeconds =
        BALANCE.throwCooldownSeconds * getPlayerModifiers({ quickHands: level }).cooldownMultiplier;
      const nextSeconds =
        BALANCE.throwCooldownSeconds * getPlayerModifiers({ quickHands: level + 1 }).cooldownMultiplier;
      current = `подготовка ${formatSeconds(currentSeconds, 2)}`;
      next = `подготовка ${formatSeconds(nextSeconds, 2)}`;
      break;
    }
    case 'trajectory': {
      const currentSeconds =
        BALANCE.trajectoryDurationSeconds +
        getPlayerModifiers({ trajectory: level }).trajectoryDurationBonus;
      const nextSeconds =
        BALANCE.trajectoryDurationSeconds +
        getPlayerModifiers({ trajectory: level + 1 }).trajectoryDurationBonus;
      current = `прогноз ${formatSeconds(currentSeconds, 1)}`;
      next = `прогноз ${formatSeconds(nextSeconds, 1)}`;
      break;
    }
    default:
      return upgrade.description;
  }

  if (isMax) {
    return `Текущий эффект: ${current}.`;
  }
  return level > 0
    ? `Сейчас: ${current}. Следующий уровень: ${next}.`
    : `Сейчас: ${current}. После покупки: ${next}.`;
}

export class UpgradeScreen {
  private readonly element: HTMLElement;
  private readonly panel: HTMLDivElement;
  private readonly title: HTMLHeadingElement;
  private readonly balanceValue: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly backButton: HTMLButtonElement;
  private readonly statusElement: HTMLParagraphElement;
  private readonly actions: UpgradeScreenActions;
  private readonly cards = new Map<string, UpgradeCardRefs>();

  private upgrades: readonly UpgradeViewModel[] = [];
  private lastBalance: number | null = null;
  private lastAnnouncement = '';
  private isBusy = false;
  private isBuying = false;
  private isVisible = false;
  private disposed = false;
  private previousFocus: HTMLElement | null = null;

  constructor(container: HTMLElement, actions: UpgradeScreenActions) {
    this.actions = actions;
    const titleId = `upgrade-screen-title-${nextUpgradeScreenId++}`;

    this.element = document.createElement('section');
    this.element.className = 'upgrade-screen';
    this.element.setAttribute('aria-hidden', 'true');

    this.panel = document.createElement('div');
    this.panel.className = 'upgrade-screen__panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-labelledby', titleId);
    this.panel.setAttribute('aria-busy', 'false');

    const header = document.createElement('div');
    header.className = 'upgrade-screen__header';

    this.title = document.createElement('h2');
    this.title.className = 'upgrade-screen__title';
    this.title.id = titleId;
    this.title.tabIndex = -1;
    this.title.textContent = 'Улучшения';

    const balance = document.createElement('p');
    balance.className = 'upgrade-screen__balance';
    balance.append('Очки награды: ');
    this.balanceValue = document.createElement('strong');
    this.balanceValue.className = 'upgrade-screen__balance-value';
    balance.appendChild(this.balanceValue);

    header.append(this.title, balance);

    this.list = document.createElement('ul');
    this.list.className = 'upgrade-screen__list';
    this.list.setAttribute('aria-label', 'Доступные улучшения');

    this.backButton = document.createElement('button');
    this.backButton.type = 'button';
    this.backButton.className = 'duel-button duel-button--secondary upgrade-screen__back';
    this.backButton.textContent = 'Назад';
    this.backButton.setAttribute('aria-label', 'Назад');

    this.statusElement = document.createElement('p');
    this.statusElement.className = 'upgrade-screen__status visually-hidden';
    this.statusElement.setAttribute('role', 'status');
    this.statusElement.setAttribute('aria-live', 'polite');
    this.statusElement.setAttribute('aria-atomic', 'true');

    this.panel.append(header, this.list, this.backButton, this.statusElement);
    this.element.appendChild(this.panel);

    this.element.addEventListener('pointerdown', stopPointerPropagation);
    this.element.addEventListener('keydown', this.handleKeyDown);
    this.list.addEventListener('click', this.handleListClick);
    this.backButton.addEventListener('click', this.handleBackClick);

    container.appendChild(this.element);
    this.element.hidden = true;
    this.element.dataset.visible = 'false';
  }

  get visible(): boolean {
    return this.isVisible;
  }

  show(upgrades: readonly UpgradeViewModel[], balance: number): void {
    if (this.disposed) {
      return;
    }

    const wasVisible = this.isVisible;
    const previousUpgrades = this.upgrades;
    const previousBalance = this.lastBalance;

    this.upgrades = upgrades;
    this.renderBalance(balance);
    this.renderCards();

    if (!wasVisible) {
      this.lastAnnouncement = '';
      this.statusElement.textContent = '';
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

    this.announceChanges(previousUpgrades, previousBalance, upgrades, balance);
    this.ensureFocusInside();
  }

  hide(): void {
    if (this.disposed) {
      return;
    }

    this.resetLockState();

    if (!this.isVisible) {
      return;
    }

    this.isVisible = false;
    this.element.hidden = true;
    this.element.dataset.visible = 'false';
    this.element.setAttribute('aria-hidden', 'true');
    this.restoreFocus();
  }

  setBusy(busy: boolean): void {
    if (this.disposed) {
      return;
    }

    this.isBusy = Boolean(busy);
    this.syncLockState();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    if (this.isVisible) {
      this.isVisible = false;
      this.restoreFocus();
    }
    this.isBusy = false;
    this.isBuying = false;
    this.disposed = true;
    this.element.removeEventListener('pointerdown', stopPointerPropagation);
    this.element.removeEventListener('keydown', this.handleKeyDown);
    this.list.removeEventListener('click', this.handleListClick);
    this.backButton.removeEventListener('click', this.handleBackClick);
    this.cards.clear();
    this.element.remove();
  }

  private renderBalance(balance: number): void {
    if (balance === this.lastBalance) {
      return;
    }
    this.lastBalance = balance;
    this.balanceValue.textContent = String(balance);
  }

  private renderCards(): void {
    const busy = this.isBusy || this.isBuying;
    const seenIds = new Set<string>();

    this.upgrades.forEach((upgrade, index) => {
      seenIds.add(upgrade.id);
      let refs = this.cards.get(upgrade.id);
      if (!refs) {
        refs = this.createUpgradeCard(upgrade.id);
        this.cards.set(upgrade.id, refs);
      }

      this.updateUpgradeCard(refs, upgrade, busy);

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

  private createUpgradeCard(upgradeId: string): UpgradeCardRefs {
    const root = document.createElement('li');
    root.className = 'upgrade-screen__item';

    const card = document.createElement('article');
    card.className = 'upgrade-card';

    const header = document.createElement('div');
    header.className = 'upgrade-card__header';
    const title = document.createElement('h3');
    title.className = 'upgrade-card__title';
    title.tabIndex = -1;
    const level = document.createElement('span');
    level.className = 'upgrade-card__level';
    header.append(title, level);

    const pips = document.createElement('div');
    pips.className = 'upgrade-card__pips';
    pips.setAttribute('aria-hidden', 'true');

    const description = document.createElement('p');
    description.className = 'upgrade-card__description';

    const effect = document.createElement('p');
    effect.className = 'upgrade-card__effect';

    const footer = document.createElement('div');
    footer.className = 'upgrade-card__footer';
    const price = document.createElement('span');
    price.className = 'upgrade-card__price';
    const buyButton = document.createElement('button');
    buyButton.type = 'button';
    buyButton.className = 'duel-button duel-button--primary upgrade-card__buy';
    buyButton.dataset.upgradeId = upgradeId;
    footer.append(price, buyButton);

    card.append(header, pips, description, effect, footer);
    root.appendChild(card);

    return {
      root,
      card,
      title,
      level,
      pipsContainer: pips,
      pips: [],
      description,
      effect,
      price,
      buyButton,
      lastTitle: '',
      lastDescription: '',
      lastLevel: null,
      lastMaxLevel: null,
      lastEffect: '',
      lastCost: null,
      lastState: null,
    };
  }

  private updateUpgradeCard(
    refs: UpgradeCardRefs,
    upgrade: UpgradeViewModel,
    busy: boolean,
  ): void {
    if (refs.lastTitle !== upgrade.title) {
      refs.lastTitle = upgrade.title;
      refs.title.textContent = upgrade.title;
    }

    if (refs.lastDescription !== upgrade.description) {
      refs.lastDescription = upgrade.description;
      refs.description.textContent = upgrade.description;
    }

    const maxLevel = Math.max(0, Math.floor(upgrade.maxLevel));
    const level = Math.max(0, Math.floor(upgrade.level));

    if (refs.lastLevel !== level || refs.lastMaxLevel !== maxLevel) {
      refs.lastLevel = level;
      refs.lastMaxLevel = maxLevel;
      refs.level.textContent = `Уровень ${level} из ${maxLevel}`;
      this.renderPips(refs, level, maxLevel);
    }

    const effect = describeEffect(upgrade);
    if (refs.lastEffect !== effect) {
      refs.lastEffect = effect;
      refs.effect.textContent = effect;
    }

    if (refs.lastCost !== upgrade.cost) {
      refs.lastCost = upgrade.cost;
      refs.price.textContent = upgrade.cost === null ? 'Максимум' : `Цена: ${upgrade.cost}`;
    }

    const state = resolveBuyState(upgrade, busy);
    if (refs.lastState !== state) {
      refs.lastState = state;
      refs.card.dataset.state = state;
      refs.buyButton.disabled = state !== 'affordable';

      let buttonText: string;
      let buttonLabel: string;
      switch (state) {
        case 'max':
          buttonText = 'Максимум';
          buttonLabel = `«${upgrade.title}»: достигнут максимальный уровень`;
          break;
        case 'busy':
          buttonText = 'Покупка…';
          buttonLabel = `Покупка улучшения «${upgrade.title}»…`;
          break;
        case 'insufficient':
          buttonText = 'Не хватает очков';
          buttonLabel = `Не хватает очков награды для «${upgrade.title}». Цена: ${upgrade.cost}`;
          break;
        case 'affordable':
          buttonText = `Купить за ${upgrade.cost}`;
          buttonLabel = `Купить улучшение «${upgrade.title}» за ${upgrade.cost} очков награды`;
          break;
      }
      refs.buyButton.textContent = buttonText;
      refs.buyButton.setAttribute('aria-label', buttonLabel);
    }
  }

  private renderPips(refs: UpgradeCardRefs, level: number, maxLevel: number): void {
    const pipCount = Math.min(maxLevel, 12);
    while (refs.pips.length < pipCount) {
      const pip = document.createElement('span');
      pip.className = 'upgrade-card__pip';
      refs.pips.push(pip);
      refs.pipsContainer.appendChild(pip);
    }
    while (refs.pips.length > pipCount) {
      refs.pips.pop()?.remove();
    }
    refs.pips.forEach((pip, index) => {
      pip.dataset.filled = String(index < level);
    });
  }

  private announceChanges(
    previousUpgrades: readonly UpgradeViewModel[],
    previousBalance: number | null,
    nextUpgrades: readonly UpgradeViewModel[],
    nextBalance: number,
  ): void {
    if (previousBalance === null) {
      return;
    }

    const parts: string[] = [];
    for (const next of nextUpgrades) {
      const previous = previousUpgrades.find((candidate) => candidate.id === next.id);
      if (previous && previous.level !== next.level) {
        parts.push(`${next.title}: уровень ${next.level} из ${next.maxLevel}.`);
      }
    }
    if (previousBalance !== nextBalance) {
      parts.push(`Баланс: ${nextBalance} очков награды.`);
    }

    const message = parts.join(' ');
    if (message && message !== this.lastAnnouncement) {
      this.lastAnnouncement = message;
      this.statusElement.textContent = message;
    }
  }

  private isInteractionLocked(): boolean {
    return this.isBusy || this.isBuying;
  }

  private resetLockState(): void {
    this.isBusy = false;
    this.isBuying = false;
    this.panel.setAttribute('aria-busy', 'false');
    this.backButton.disabled = false;
    this.renderCards();
  }

  private syncLockState(): void {
    const locked = this.isInteractionLocked();
    this.panel.setAttribute('aria-busy', String(locked));
    this.backButton.disabled = locked;
    this.renderCards();
    if (this.isVisible) {
      this.ensureFocusInside();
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

    if (activeElement instanceof HTMLElement && this.list.contains(activeElement)) {
      const cardRoot = activeElement.closest('.upgrade-screen__item');
      const cardTitle = cardRoot?.querySelector<HTMLElement>('.upgrade-card__title');
      if (cardTitle) {
        cardTitle.focus({ preventScroll: true });
        return;
      }
    }

    const firstBuyButton = getFocusableButtons(this.list)[0];
    if (firstBuyButton) {
      firstBuyButton.focus({ preventScroll: true });
      return;
    }

    this.title.focus({ preventScroll: true });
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
    if (this.disposed || !this.isVisible || this.isBusy || this.isBuying) {
      return;
    }

    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const button = target.closest<HTMLButtonElement>('button[data-upgrade-id]');
    if (!button || button.disabled || !this.list.contains(button)) {
      return;
    }

    const upgrade = this.upgrades.find(
      (candidate) => candidate.id === button.dataset.upgradeId,
    );
    if (!canPurchase(upgrade)) {
      return;
    }

    this.isBuying = true;
    this.syncLockState();
    try {
      this.actions.onBuy(upgrade.id);
    } finally {
      this.isBuying = false;
      if (!this.disposed) {
        this.syncLockState();
      }
    }
  };

  private readonly handleBackClick = (): void => {
    if (!this.disposed && this.isVisible && !this.isInteractionLocked()) {
      this.actions.onBack();
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || !this.isVisible) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!this.isInteractionLocked()) {
        this.actions.onBack();
      }
      return;
    }

    if (event.key !== 'Tab') {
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
