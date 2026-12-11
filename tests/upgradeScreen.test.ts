import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpgradeId } from '../src/game/config/upgrades';
import type { UpgradeViewModel } from '../src/game/uiTypes';
import { HOME_ICON_SVG } from '../src/ui/navigationIcons';
import { UpgradeScreen } from '../src/ui/UpgradeScreen';
import type { UpgradeScreenActions } from '../src/ui/UpgradeScreen';

type FakeEventListener = (event: Event) => void;

interface FakeListenerRecord {
  listener: FakeEventListener;
  capture: boolean;
}

function resolveCapture(options?: boolean | AddEventListenerOptions | EventListenerOptions): boolean {
  if (typeof options === 'boolean') {
    return options;
  }
  return options?.capture ?? false;
}

const ATTRIBUTE_SELECTOR = /\[([^\]=]+)(?:="([^"]*)")?\]/g;

let activeDocument: FakeDocument | null = null;

function toDataAttribute(name: string): string {
  return `data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

class FakeElement {
  readonly tagName: string;
  readonly children: FakeElement[] = [];
  readonly dataset: Record<string, string>;
  parentElement: FakeElement | null = null;
  className = '';
  id = '';
  textContent = '';
  innerHTML = '';
  title = '';
  hidden = false;
  tabIndex = -1;
  private readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<string, FakeListenerRecord[]>();

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
    const attributes = this.attributes;
    this.dataset = new Proxy({} as Record<string, string>, {
      get(_target, property: string) {
        return attributes.get(toDataAttribute(property)) ?? undefined;
      },
      set(_target, property: string, value: string) {
        attributes.set(toDataAttribute(property), String(value));
        return true;
      },
      deleteProperty(_target, property: string) {
        return attributes.delete(toDataAttribute(property));
      },
      has(_target, property: string) {
        return attributes.has(toDataAttribute(property));
      },
    });
  }

  get isConnected(): boolean {
    let current: FakeElement | null = this;
    while (current) {
      if (activeDocument !== null && current === activeDocument.body) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }

  appendChild<T extends FakeElement>(child: T): T {
    child.remove();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore<T extends FakeElement>(child: T, reference: FakeElement | null): T {
    child.remove();
    child.parentElement = this;
    const index = reference ? this.children.indexOf(reference) : -1;
    if (index >= 0) {
      this.children.splice(index, 0, child);
    } else {
      this.children.push(child);
    }
    return child;
  }

  append(...nodes: Array<FakeElement | string>): void {
    for (const node of nodes) {
      if (typeof node === 'string') {
        this.textContent += node;
      } else {
        this.appendChild(node);
      }
    }
  }

  remove(): void {
    const parent = this.parentElement;
    if (!parent) {
      return;
    }
    const index = parent.children.indexOf(this);
    if (index >= 0) {
      parent.children.splice(index, 1);
    }
    this.parentElement = null;
  }

  contains(node: FakeElement | null): boolean {
    let current: FakeElement | null = node;
    while (current) {
      if (current === this) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }

  closest(selector: string): FakeElement | null {
    let current: FakeElement | null = this;
    while (current) {
      if (current.matches(selector)) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  matches(selector: string): boolean {
    return selector.split(',').some((group) => this.matchesGroup(group.trim()));
  }

  private matchesGroup(group: string): boolean {
    const notMatch = /^(.*?):not\((.+)\)$/.exec(group);
    if (notMatch) {
      const [, base, inner] = notMatch;
      return (
        this.matchesGroup((base ?? '*').trim() || '*') &&
        !this.matchesGroup((inner ?? '').trim())
      );
    }

    const attrs: Array<[string, string | undefined]> = [];
    const rest = group.replace(
      ATTRIBUTE_SELECTOR,
      (_match, name: string, value: string | undefined) => {
        attrs.push([name.trim(), value]);
        return '';
      },
    );

    for (const [name, value] of attrs) {
      if (!this.matchesAttribute(name, value)) {
        return false;
      }
    }

    const segments = rest.split('.').filter(Boolean);
    if (segments.length === 0) {
      return rest.trim() === '' || rest.trim() === '*';
    }
    const [first] = segments;
    const tagName = rest.trim().startsWith('.') ? '' : (first ?? '');
    if (tagName && this.tagName !== tagName.toUpperCase()) {
      return false;
    }
    const classes = rest.trim().startsWith('.') ? segments : segments.slice(1);
    const classList = this.className.split(/\s+/);
    return classes.every((cls) => classList.includes(cls));
  }

  private matchesAttribute(name: string, value: string | undefined): boolean {
    if (name === 'hidden' || name === 'disabled') {
      if ((this as unknown as Record<string, unknown>)[name] === true) {
        return true;
      }
    }
    if (value === undefined) {
      return this.attributes.has(name);
    }
    return this.attributes.get(name) === value;
  }

  querySelector<T extends FakeElement = FakeElement>(selector: string): T | null {
    return this.querySelectorAll<T>(selector)[0] ?? null;
  }

  querySelectorAll<T extends FakeElement = FakeElement>(selector: string): T[] {
    const result: T[] = [];
    const visit = (element: FakeElement): void => {
      for (const child of element.children) {
        if (child.matches(selector)) {
          result.push(child as T);
        }
        visit(child);
      }
    };
    visit(this);
    return result;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  addEventListener(
    type: string,
    listener: FakeEventListener,
    options?: boolean | AddEventListenerOptions,
  ): void {
    const capture = resolveCapture(options);
    const records = this.listeners.get(type) ?? [];
    if (records.some((record) => record.listener === listener && record.capture === capture)) {
      return;
    }
    records.push({ listener, capture });
    this.listeners.set(type, records);
  }

  removeEventListener(
    type: string,
    listener: FakeEventListener,
    options?: boolean | EventListenerOptions,
  ): void {
    const capture = resolveCapture(options);
    const records = this.listeners.get(type);
    if (!records) {
      return;
    }
    const index = records.findIndex(
      (record) => record.listener === listener && record.capture === capture,
    );
    if (index >= 0) {
      records.splice(index, 1);
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.length ?? 0;
  }

  dispatchEvent(event: Event): boolean {
    const path: FakeElement[] = [];
    let current: FakeElement | null = this;
    while (current) {
      path.push(current);
      current = current.parentElement;
    }

    const mutableEvent = event as Event & { currentTarget: FakeElement | null };
    Object.defineProperty(mutableEvent, 'target', { configurable: true, value: this });

    const invoke = (element: FakeElement, capture: boolean): void => {
      if (event.cancelBubble) {
        return;
      }
      Object.defineProperty(mutableEvent, 'currentTarget', {
        configurable: true,
        value: element,
      });
      const records = [...(element.listeners.get(event.type) ?? [])];
      for (const record of records) {
        if (record.capture === capture) {
          record.listener.call(element, event);
          if (event.cancelBubble) {
            return;
          }
        }
      }
    };

    for (let index = path.length - 1; index > 0 && !event.cancelBubble; index -= 1) {
      const element = path[index];
      if (element) {
        invoke(element, true);
      }
    }

    if (!event.cancelBubble) {
      invoke(this, true);
      if (!event.cancelBubble) {
        invoke(this, false);
      }
    }

    if (event.bubbles) {
      for (let index = 1; index < path.length && !event.cancelBubble; index += 1) {
        const element = path[index];
        if (element) {
          invoke(element, false);
        }
      }
    }

    Object.defineProperty(mutableEvent, 'currentTarget', { configurable: true, value: null });
    return !event.defaultPrevented;
  }
}

class FakeHtmlElement extends FakeElement {
  focus(_options?: { preventScroll?: boolean }): void {
    if (activeDocument) {
      activeDocument.activeElement = this;
    }
  }

  blur(): void {
    if (activeDocument && activeDocument.activeElement === this) {
      activeDocument.activeElement = null;
    }
  }
}

class FakeHtmlButtonElement extends FakeHtmlElement {
  type = 'submit';
  private disabledValue = false;

  get disabled(): boolean {
    return this.disabledValue;
  }

  set disabled(value: boolean) {
    this.disabledValue = value;
    if (value && activeDocument && activeDocument.activeElement === this) {
      activeDocument.activeElement = null;
    }
  }

  click(): void {
    if (this.disabledValue) {
      return;
    }
    this.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
  }
}

class FakeDocument {
  readonly body = new FakeHtmlElement('body');
  activeElement: FakeElement | null = null;

  createElement(tagName: string): FakeHtmlElement {
    return tagName.toLowerCase() === 'button'
      ? new FakeHtmlButtonElement(tagName)
      : new FakeHtmlElement(tagName);
  }
}

function keydown(key: string, options?: { shiftKey?: boolean }): Event {
  return Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), {
    key,
    shiftKey: options?.shiftKey ?? false,
  });
}

function upgradeView(
  id: UpgradeId = 'power',
  overrides: Partial<UpgradeViewModel> = {},
): UpgradeViewModel {
  return {
    id,
    title: id === 'power' ? 'Свитер с оленями' : 'Кожаные перчатки',
    description: 'Тестовое описание улучшения',
    level: 0,
    maxLevel: 3,
    cost: 3,
    affordable: true,
    ...overrides,
  };
}

function createHarness() {
  const document = activeDocument;
  if (!document) {
    throw new Error('Fake document is not installed');
  }
  const container = new FakeHtmlElement('div');
  document.body.appendChild(container);

  const actions: UpgradeScreenActions = {
    onBuy: vi.fn(),
    onBack: vi.fn(),
  };
  const screen = new UpgradeScreen(container as unknown as HTMLElement, actions);

  const element = container.querySelector('.upgrade-screen') as FakeElement;
  const panel = container.querySelector('.upgrade-screen__panel') as FakeElement;
  const title = container.querySelector('.upgrade-screen__title') as FakeHtmlElement;
  const balance = container.querySelector('.upgrade-screen__balance') as FakeElement;
  const balanceValue = container.querySelector('.upgrade-screen__balance-value') as FakeElement;
  const list = container.querySelector('.upgrade-screen__list') as FakeElement;
  const homeButton = container.querySelector('.upgrade-screen__home') as FakeHtmlButtonElement;

  if (!element || !panel || !title || !balance || !balanceValue || !list || !homeButton) {
    throw new Error('UpgradeScreen did not render expected structure');
  }

  return {
    document,
    container,
    screen,
    actions,
    element,
    panel,
    title,
    balance,
    balanceValue,
    list,
    homeButton,
  };
}

function getBuyButtons(list: FakeElement): FakeHtmlButtonElement[] {
  return list.querySelectorAll<FakeHtmlButtonElement>('button[data-upgrade-id]');
}

describe('UpgradeScreen', () => {
  beforeEach(() => {
    activeDocument = new FakeDocument();
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeHtmlElement);
    vi.stubGlobal('HTMLButtonElement', FakeHtmlButtonElement);
    vi.stubGlobal('document', activeDocument);
  });

  afterEach(() => {
    activeDocument = null;
    vi.unstubAllGlobals();
  });

  it('renders the home icon button first in the panel, removes the bottom back button and shows balance', () => {
    const { screen, container, panel, homeButton, balance, balanceValue } = createHarness();

    expect(container.querySelector('.upgrade-screen__back')).toBeNull();
    expect(
      panel.querySelectorAll('button').some((button) => button.textContent === 'Назад'),
    ).toBe(false);
    expect(panel.contains(homeButton)).toBe(true);
    expect(panel.querySelectorAll('button')[0]).toBe(homeButton);
    expect(panel.children[1]).toBe(homeButton);
    expect(homeButton.type).toBe('button');
    expect(homeButton.className).toBe(
      'duel-button duel-button--secondary screen-nav-button upgrade-screen__home',
    );
    expect(homeButton.title).toBe('К миссиям');
    expect(homeButton.getAttribute('aria-label')).toBe('Вернуться к миссиям');
    expect(homeButton.innerHTML).toBe(HOME_ICON_SVG);
    expect(homeButton.innerHTML).toContain('<path d="M4 11l8-7 8 7"/>');

    expect(panel.contains(balance)).toBe(true);
    expect(balance.textContent).toContain('Очки награды:');
    expect(balanceValue.textContent).toBe('');

    screen.show([upgradeView()], 17);
    expect(balanceValue.textContent).toBe('17');
    expect(homeButton.disabled).toBe(false);

    screen.show([upgradeView()], 4);
    expect(balanceValue.textContent).toBe('4');
    expect(homeButton.disabled).toBe(false);
  });

  it('calls onBack on home click and Escape only while visible', () => {
    const { screen, actions, panel, homeButton } = createHarness();

    homeButton.click();
    const hiddenEscape = keydown('Escape');
    panel.dispatchEvent(hiddenEscape);
    expect(screen.visible).toBe(false);
    expect(actions.onBack).not.toHaveBeenCalled();
    expect(hiddenEscape.defaultPrevented).toBe(false);

    screen.show([upgradeView()], 10);
    expect(screen.visible).toBe(true);

    homeButton.click();
    expect(actions.onBack).toHaveBeenCalledTimes(1);

    const visibleEscape = keydown('Escape');
    homeButton.dispatchEvent(visibleEscape);
    expect(actions.onBack).toHaveBeenCalledTimes(2);
    expect(visibleEscape.defaultPrevented).toBe(true);
    expect(visibleEscape.cancelBubble).toBe(true);

    screen.hide();
    expect(screen.visible).toBe(false);
    homeButton.click();
    const afterHideEscape = keydown('Escape');
    panel.dispatchEvent(afterHideEscape);
    expect(actions.onBack).toHaveBeenCalledTimes(2);
    expect(afterHideEscape.defaultPrevented).toBe(false);
  });

  it('disables home and blocks click and Escape while busy and restores them on setBusy(false)', () => {
    const { document, screen, actions, panel, title, homeButton } = createHarness();
    screen.show([upgradeView()], 10);

    screen.setBusy(true);
    expect(homeButton.disabled).toBe(true);
    expect(panel.getAttribute('aria-busy')).toBe('true');

    homeButton.click();
    homeButton.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    const busyEscape = keydown('Escape');
    panel.dispatchEvent(busyEscape);
    expect(actions.onBack).not.toHaveBeenCalled();
    expect(busyEscape.defaultPrevented).toBe(true);

    homeButton.focus();
    screen.setBusy(true);
    expect(document.activeElement).not.toBe(homeButton);
    expect(panel.contains(document.activeElement)).toBe(true);

    screen.setBusy(false);
    expect(homeButton.disabled).toBe(false);
    expect(panel.getAttribute('aria-busy')).toBe('false');
    expect(document.activeElement).toBe(title);

    homeButton.click();
    expect(actions.onBack).toHaveBeenCalledTimes(1);

    const restoredEscape = keydown('Escape');
    panel.dispatchEvent(restoredEscape);
    expect(actions.onBack).toHaveBeenCalledTimes(2);
    expect(restoredEscape.defaultPrevented).toBe(true);
  });

  it('disables home during onBuy and restores it after purchase completes or throws', () => {
    const { screen, actions, panel, homeButton, list } = createHarness();
    let disabledDuringBuy: boolean | null = null;
    vi.mocked(actions.onBuy).mockImplementation(() => {
      disabledDuringBuy = homeButton.disabled;
      expect(panel.getAttribute('aria-busy')).toBe('true');
      homeButton.click();
      panel.dispatchEvent(keydown('Escape'));
    });

    screen.show([upgradeView('power')], 10);
    const [buyButton] = getBuyButtons(list);
    expect(buyButton).toBeDefined();

    buyButton!.click();
    expect(actions.onBuy).toHaveBeenCalledTimes(1);
    expect(actions.onBuy).toHaveBeenCalledWith('power');
    expect(disabledDuringBuy).toBe(true);
    expect(actions.onBack).not.toHaveBeenCalled();
    expect(homeButton.disabled).toBe(false);
    expect(panel.getAttribute('aria-busy')).toBe('false');

    homeButton.click();
    expect(actions.onBack).toHaveBeenCalledTimes(1);

    vi.mocked(actions.onBuy).mockImplementationOnce(() => {
      expect(homeButton.disabled).toBe(true);
      throw new Error('purchase failed');
    });
    expect(() => buyButton!.click()).toThrow('purchase failed');
    expect(homeButton.disabled).toBe(false);
    expect(panel.getAttribute('aria-busy')).toBe('false');
  });

  it('keeps home first in DOM button order and wraps Tab and Shift+Tab around it', () => {
    const { document, screen, panel, title, list, homeButton } = createHarness();
    screen.show([upgradeView('power'), upgradeView('quickHands', { cost: 6 })], 20);

    const buyButtons = getBuyButtons(list);
    const firstBuy = buyButtons[0]!;
    const lastBuy = buyButtons[1]!;
    const enabledPanelButtons = panel.querySelectorAll<FakeHtmlButtonElement>('button:not([disabled])');
    expect(enabledPanelButtons).toEqual([homeButton, firstBuy, lastBuy]);
    expect(document.activeElement).toBe(title);

    lastBuy.focus();
    const wrapToHome = keydown('Tab');
    lastBuy.dispatchEvent(wrapToHome);
    expect(wrapToHome.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(homeButton);

    const wrapToLast = keydown('Tab', { shiftKey: true });
    homeButton.dispatchEvent(wrapToLast);
    expect(wrapToLast.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastBuy);

    title.focus();
    const shiftTabFromTitle = keydown('Tab', { shiftKey: true });
    title.dispatchEvent(shiftTabFromTitle);
    expect(shiftTabFromTitle.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastBuy);

    homeButton.focus();
    const forwardFromHome = keydown('Tab');
    homeButton.dispatchEvent(forwardFromHome);
    expect(forwardFromHome.defaultPrevented).toBe(false);

    firstBuy.focus();
    const shiftTabToHome = keydown('Tab', { shiftKey: true });
    firstBuy.dispatchEvent(shiftTabToHome);
    expect(shiftTabToHome.defaultPrevented).toBe(false);
  });

  it('traps Tab and Shift+Tab on home when no buy buttons are enabled', () => {
    const { document, screen, homeButton, list } = createHarness();
    screen.show([upgradeView('power', { level: 3, cost: null, affordable: false })], 30);

    expect(getBuyButtons(list)[0]!.disabled).toBe(true);
    expect(homeButton.disabled).toBe(false);

    homeButton.focus();
    const tab = keydown('Tab');
    homeButton.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(homeButton);

    const shiftTab = keydown('Tab', { shiftKey: true });
    homeButton.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(homeButton);
  });

  it('removes the home click listener on dispose and ignores further clicks', () => {
    const { screen, container, element, actions, homeButton } = createHarness();
    screen.show([upgradeView()], 10);
    expect(homeButton.listenerCount('click')).toBe(1);

    screen.dispose();
    screen.dispose();

    expect(homeButton.listenerCount('click')).toBe(0);
    expect(container.contains(element)).toBe(false);

    homeButton.click();
    homeButton.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(actions.onBack).not.toHaveBeenCalled();
  });
});
