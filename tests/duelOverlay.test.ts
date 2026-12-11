import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuelOverlay } from '../src/ui/DuelOverlay';
import type { DuelOverlayActions } from '../src/ui/DuelOverlay';
import type { DuelSnapshot } from '../src/game/simulation/DuelState';
import type { DuelRewardView } from '../src/game/uiTypes';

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
  parentElement: FakeElement | null = null;
  className = '';
  textContent = '';
  innerHTML = '';
  hidden = false;
  tabIndex = -1;
  title = '';
  readonly dataset: Record<string, string>;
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

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      this.appendChild(node);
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
      return this.matchesGroup((base ?? '*').trim() || '*') && !this.matchesGroup((inner ?? '').trim());
    }

    const attrs: Array<[string, string | undefined]> = [];
    const rest = group.replace(ATTRIBUTE_SELECTOR, (_match, name: string, value: string | undefined) => {
      attrs.push([name.trim(), value]);
      return '';
    });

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

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttributeNames(): string[] {
    return [...this.attributes.keys()];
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
  focus(): void {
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

function snapshot(outcome: 'win' | 'loss' | 'draw', playerScore = 3, aiScore = 1): DuelSnapshot {
  return {
    phase: 'result',
    countdownRemainingSeconds: 0,
    duelRemainingSeconds: 0,
    finishingRemainingSeconds: 0,
    playerScore,
    aiScore,
    outcome,
  };
}

function createHarness() {
  const document = activeDocument;
  if (!document) {
    throw new Error('Fake document is not installed');
  }
  const container = new FakeHtmlElement('div');
  document.body.appendChild(container);

  const actions: DuelOverlayActions = {
    onResume: vi.fn(),
    onRestart: vi.fn(),
    onMissions: vi.fn(),
    onUpgrades: vi.fn(),
    onShare: vi.fn(),
  };
  const overlay = new DuelOverlay(container as unknown as HTMLElement, actions);

  const element = container.querySelector('.duel-overlay') as FakeElement;
  const panel = container.querySelector('.duel-overlay__panel') as FakeElement;
  const pauseView = container.querySelector('.duel-overlay__view--pause') as FakeElement;
  const resultView = container.querySelector('.duel-overlay__view--result') as FakeElement;
  const resumeButton = pauseView.querySelector('button.duel-button--primary') as FakeHtmlButtonElement;
  const pauseMissionsButton = pauseView.querySelector(
    'button.duel-button--secondary',
  ) as FakeHtmlButtonElement;
  const resultButtons = resultView.querySelectorAll('button') as FakeHtmlButtonElement[];
  const shareButton = resultView.querySelector('button.duel-overlay__share') as FakeHtmlButtonElement;
  const stars = resultView.querySelectorAll('.duel-overlay__star') as FakeElement[];
  const rewardStatus = resultView.querySelector('.duel-overlay__reward-status') as FakeElement;

  if (
    !element ||
    !panel ||
    !pauseView ||
    !resultView ||
    !resumeButton ||
    !pauseMissionsButton ||
    resultButtons.length !== 4 ||
    !shareButton ||
    stars.length !== 3 ||
    !rewardStatus
  ) {
    throw new Error('DuelOverlay did not render expected structure');
  }

  return {
    document,
    container,
    overlay,
    actions,
    element,
    panel,
    pauseView,
    resultView,
    resumeButton,
    pauseMissionsButton,
    resultButtons,
    shareButton,
    stars,
    rewardStatus,
  };
}

describe('DuelOverlay', () => {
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

  it('calls onResume exactly once per Escape keydown only while the pause view is open', () => {
    const { overlay, actions, resumeButton, panel } = createHarness();
    overlay.showPause();

    const first = keydown('Escape');
    resumeButton.dispatchEvent(first);
    expect(actions.onResume).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);

    const second = keydown('Escape');
    resumeButton.dispatchEvent(second);
    expect(actions.onResume).toHaveBeenCalledTimes(2);
    expect(second.defaultPrevented).toBe(true);

    overlay.showResult(snapshot('win'));
    const ignored = keydown('Escape');
    panel.dispatchEvent(ignored);
    expect(actions.onResume).toHaveBeenCalledTimes(2);
    expect(ignored.defaultPrevented).toBe(false);
  });

  it('disables both pause buttons with aria-busy via setPauseActionsEnabled and showPause restores them', () => {
    const { overlay, document, panel, pauseView, resumeButton, pauseMissionsButton } = createHarness();
    overlay.showPause();
    resumeButton.focus();
    expect(document.activeElement).toBe(resumeButton);

    overlay.setPauseActionsEnabled(false);
    expect(resumeButton.disabled).toBe(true);
    expect(pauseMissionsButton.disabled).toBe(true);
    expect(pauseView.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(panel);

    overlay.showPause();
    expect(resumeButton.disabled).toBe(false);
    expect(pauseMissionsButton.disabled).toBe(false);
    expect(pauseView.getAttribute('aria-busy')).toBe('false');

    resumeButton.click();
    expect(overlay.visible).toBe(true);
  });

  it('animates a fresh result entrance once, keeps it on reward updates, and resets it on hide', () => {
    const { overlay, panel, stars, rewardStatus } = createHarness();

    overlay.showResult(snapshot('win'));
    expect(panel.dataset.outcome).toBe('win');
    expect(panel.dataset.resultEnter).toBe('true');
    expect(panel.dataset.celebrate).toBe('true');
    expect(panel.getAttribute('data-celebrate')).toBe('true');

    const reward: DuelRewardView = { earned: 2, balance: 7, persisted: true };
    overlay.showResult(snapshot('win'), reward);
    expect(panel.dataset.resultEnter).toBe('true');
    expect(panel.dataset.celebrate).toBe('true');
    expect(panel.dataset.outcome).toBe('win');
    expect(stars.map((star) => star.dataset.filled)).toEqual(['true', 'true', 'false']);
    expect(rewardStatus.hidden).toBe(true);

    overlay.hide();
    expect(panel.hasAttribute('data-result-enter')).toBe(false);
    expect(panel.hasAttribute('data-celebrate')).toBe(false);

    overlay.showResult(snapshot('win'));
    expect(panel.dataset.resultEnter).toBe('true');
    expect(panel.dataset.celebrate).toBe('true');
  });

  it('animates loss and draw entrances without showing win confetti', () => {
    const { overlay, panel } = createHarness();

    overlay.showResult(snapshot('loss', 1, 3));
    expect(panel.dataset.outcome).toBe('loss');
    expect(panel.dataset.resultEnter).toBe('true');
    expect(panel.hasAttribute('data-celebrate')).toBe(false);

    overlay.hide();
    overlay.showResult(snapshot('draw', 2, 2));
    expect(panel.dataset.outcome).toBe('draw');
    expect(panel.dataset.resultEnter).toBe('true');
    expect(panel.hasAttribute('data-celebrate')).toBe(false);

    overlay.hide();
    overlay.showResult(snapshot('loss', 0, 3), { earned: 0, balance: 0, persisted: true });
    expect(panel.dataset.resultEnter).toBe('true');
    expect(panel.hasAttribute('data-celebrate')).toBe(false);
  });

  it.each([
    { earned: 0, outcome: 'loss', playerScore: 0, aiScore: 30 },
    { earned: 1, outcome: 'draw', playerScore: 30, aiScore: 30 },
    { earned: 2, outcome: 'win', playerScore: 30, aiScore: 0 },
    { earned: 3, outcome: 'win', playerScore: 60, aiScore: 0 },
  ] as const)(
    'fills $earned of three falling stars for a $outcome result',
    ({ earned, outcome, playerScore, aiScore }) => {
      const { overlay, panel, stars } = createHarness();

      overlay.showResult(snapshot(outcome, playerScore, aiScore), {
        earned,
        balance: 0,
        persisted: true,
      });

      expect(panel.dataset.resultEnter).toBe('true');
      expect(stars).toHaveLength(3);
      expect(stars.map((star) => star.dataset.filled)).toEqual(
        stars.map((_, index) => (index < earned ? 'true' : 'false')),
      );
    },
  );

  it('renders the result upgrades button with the shop cart icon instead of the wrench', () => {
    const { overlay, resultView } = createHarness();
    overlay.showResult(snapshot('win'));

    const upgradesButton = resultView.querySelector('button[aria-label="Открыть улучшения"]');
    expect(upgradesButton).not.toBeNull();
    expect(upgradesButton?.title).toBe('Улучшения');
    expect(upgradesButton?.getAttribute('aria-label')).toBe('Открыть улучшения');
    expect(upgradesButton?.innerHTML).toContain('<circle cx="10" cy="20" r="1.5"/>');
    expect(upgradesButton?.innerHTML).toContain('<circle cx="18" cy="20" r="1.5"/>');
    expect(upgradesButton?.innerHTML).toContain('M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L20.5 7H6');
    expect(upgradesButton?.innerHTML).not.toContain(
      'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z',
    );
  });

  it('renders win confetti clusters hidden from assistive tech with rotated inline svg candies', () => {
    const { resultView } = createHarness();

    const clusters = resultView.querySelectorAll('.duel-overlay__confetti');
    expect(clusters).toHaveLength(2);
    for (const cluster of clusters) {
      expect(cluster.getAttribute('aria-hidden')).toBe('true');
      expect(cluster.className).toContain('duel-overlay__confetti--');
      expect(cluster.innerHTML.match(/<svg/g)).toHaveLength(3);
      expect(cluster.innerHTML).toContain('--confetti-rot');
      expect(cluster.innerHTML).toContain('#a9442d');
    }
  });

  it('shows the share action only for a win and prevents duplicate clicks while pending', () => {
    const { overlay, actions, document, resultButtons, shareButton } = createHarness();

    overlay.showResult(snapshot('loss', 0, 30));
    expect(shareButton.hidden).toBe(true);
    shareButton.click();
    expect(actions.onShare).not.toHaveBeenCalled();

    overlay.hide();
    overlay.showResult(snapshot('win', 60, 0));
    expect(shareButton.hidden).toBe(false);
    expect(shareButton.textContent).toBe('Поделиться');

    shareButton.focus();
    shareButton.click();
    expect(actions.onShare).toHaveBeenCalledTimes(1);

    overlay.setSharePending(true);
    expect(shareButton.disabled).toBe(true);
    expect(shareButton.textContent).toBe('Отправка…');
    expect(shareButton.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(resultButtons[0]);

    shareButton.click();
    expect(actions.onShare).toHaveBeenCalledTimes(1);

    overlay.setSharePending(false);
    expect(shareButton.disabled).toBe(false);
    expect(shareButton.textContent).toBe('Поделиться');
    expect(shareButton.getAttribute('aria-busy')).toBe('false');
  });

  it('moves focus to the panel when result actions are disabled while a result button is focused', () => {
    const { overlay, document, panel, resultButtons } = createHarness();
    overlay.showResult(snapshot('win'));
    expect(document.activeElement).toBe(resultButtons[0]);

    overlay.setResultActionsEnabled(false);
    expect(document.activeElement).toBe(panel);
    expect(resultButtons.every((button) => button.disabled)).toBe(true);
  });

  it('keeps the focus trap working with enabled and disabled result buttons', () => {
    const { overlay, document, panel, resultButtons, shareButton } = createHarness();
    overlay.showResult(snapshot('win'));
    const firstButton = resultButtons[0]!;
    const lastButton = shareButton;

    firstButton.focus();
    const shiftTab = keydown('Tab', { shiftKey: true });
    firstButton.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastButton);

    lastButton.focus();
    const tab = keydown('Tab');
    lastButton.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(firstButton);

    overlay.setResultActionsEnabled(false);
    const trapped = keydown('Tab');
    lastButton.dispatchEvent(trapped);
    expect(trapped.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(panel);
  });

  it('removes listeners and the element on dispose and ignores further calls', () => {
    const { overlay, actions, container, element, resumeButton, pauseMissionsButton } =
      createHarness();
    overlay.showPause();
    const resultButton = element.querySelectorAll('button')[2] as FakeHtmlButtonElement;

    overlay.dispose();
    overlay.dispose();

    expect(container.contains(element)).toBe(false);
    expect(element.listenerCount('keydown')).toBe(0);
    expect(element.listenerCount('pointerdown')).toBe(0);
    expect(resumeButton.listenerCount('click')).toBe(0);
    expect(pauseMissionsButton.listenerCount('click')).toBe(0);
    expect(resultButton.listenerCount('click')).toBe(0);

    overlay.showPause();
    overlay.showResult(snapshot('win'));
    overlay.setPauseActionsEnabled(false);
    overlay.setResultActionsEnabled(false);
    overlay.hide();

    resumeButton.dispatchEvent(keydown('Escape'));
    resumeButton.click();
    expect(actions.onResume).not.toHaveBeenCalled();
    expect(actions.onRestart).not.toHaveBeenCalled();
  });
});
