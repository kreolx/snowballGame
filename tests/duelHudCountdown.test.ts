import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuelHud } from '../src/ui/DuelHud';
import { DuelState } from '../src/game/simulation/DuelState';
import type { DuelSnapshot } from '../src/game/simulation/DuelState';
import { ThrowInputController } from '../src/game/input/ThrowInputController';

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

class FakeElement {
  readonly tagName: string;
  readonly children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  className = '';
  innerHTML = '';
  textWrites = 0;
  hiddenWrites = 0;
  setAttributeCalls = 0;
  removeAttributeCalls = 0;
  readonly datasetWrites: Record<string, number> = {};
  readonly dataset: Record<string, string>;
  private ownTextContent = '';
  private ownHidden = false;
  private readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<string, FakeListenerRecord[]>();

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
    this.dataset = new Proxy({} as Record<string, string>, {
      set: (target, prop: string, value: string) => {
        target[prop] = value;
        this.datasetWrites[prop] = (this.datasetWrites[prop] ?? 0) + 1;
        return true;
      },
    });
  }

  get textContent(): string {
    return this.ownTextContent;
  }

  set textContent(value: string) {
    this.ownTextContent = String(value);
    this.textWrites += 1;
  }

  get hidden(): boolean {
    return this.ownHidden;
  }

  set hidden(value: boolean) {
    this.ownHidden = Boolean(value);
    this.hiddenWrites += 1;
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

  getBoundingClientRect(): DOMRect {
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 390,
      height: 700,
      right: 390,
      bottom: 700,
      toJSON: () => ({}),
    } as DOMRect;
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

  matches(selector: string): boolean {
    const [tagPart, ...classParts] = selector.split('.');
    if (tagPart && this.tagName !== tagPart.toUpperCase()) {
      return false;
    }
    const classes = this.className.split(/\s+/);
    return classParts.every((cls) => classes.includes(cls));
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
    this.setAttributeCalls += 1;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    this.removeAttributeCalls += 1;
  }

  focus(): void {
    fakeDocument.activeElement = this;
  }

  blur(): void {
    if (fakeDocument.activeElement === this) {
      fakeDocument.activeElement = null;
    }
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

    const mutableEvent = event as Event & {
      target: FakeElement | null;
      currentTarget: FakeElement | null;
    };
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

  resetMutationCounters(): void {
    this.textWrites = 0;
    this.hiddenWrites = 0;
    this.setAttributeCalls = 0;
    this.removeAttributeCalls = 0;
    for (const key of Object.keys(this.datasetWrites)) {
      delete this.datasetWrites[key];
    }
    for (const child of this.children) {
      child.resetMutationCounters();
    }
  }
}

class FakeHtmlElement extends FakeElement {}

class FakeHtmlButtonElement extends FakeHtmlElement {
  type = 'submit';
  disabled = false;

  click(): void {
    if (this.disabled || this.hidden) {
      return;
    }
    this.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
  }
}

const fakeDocument: { activeElement: FakeElement | null } = { activeElement: null };

function createSnapshot(overrides: Partial<DuelSnapshot> = {}): DuelSnapshot {
  return {
    phase: 'countdown',
    countdownRemainingSeconds: 3,
    duelRemainingSeconds: 75,
    finishingRemainingSeconds: 2,
    playerScore: 0,
    aiScore: 0,
    outcome: null,
    ...overrides,
  };
}

function createHarness(onPause: () => void = () => {}) {
  const container = new FakeHtmlElement('div');
  const hud = new DuelHud(container as unknown as HTMLElement, onPause);
  const root = container.querySelector('div.duel-hud');
  const countdown = root?.querySelector('div.duel-hud__countdown');
  const countdownCard = root?.querySelector('div.duel-hud__countdown-card');
  const countdownLabel = root?.querySelector('.duel-hud__countdown-label');
  const countdownNumber = root?.querySelector('.duel-hud__countdown-number');
  const timer = root?.querySelector('.duel-hud__timer');
  const pauseButton = root?.querySelector<FakeHtmlButtonElement>('button.duel-hud__pause');

  if (
    !root ||
    !countdown ||
    !countdownCard ||
    !countdownLabel ||
    !countdownNumber ||
    !timer ||
    !pauseButton
  ) {
    throw new Error('DuelHud countdown elements were not rendered');
  }

  return {
    container,
    hud,
    root,
    countdown,
    countdownCard,
    countdownLabel,
    countdownNumber,
    timer,
    pauseButton,
  };
}

function pointerEvent(type = 'pointerdown'): Event {
  return new Event(type, { bubbles: true, cancelable: true });
}

describe('DuelHud central countdown', () => {
  beforeEach(() => {
    fakeDocument.activeElement = null;
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeHtmlElement);
    vi.stubGlobal('HTMLButtonElement', FakeHtmlButtonElement);
    vi.stubGlobal('document', {
      get activeElement() {
        return fakeDocument.activeElement;
      },
      createElement(tagName: string): FakeHtmlElement {
        return tagName.toLowerCase() === 'button'
          ? new FakeHtmlButtonElement(tagName)
          : new FakeHtmlElement(tagName);
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows exact 3 → 2 → 1 with "Приготовьтесь!" only during countdown while visible', () => {
    const { hud, root, countdown, countdownLabel, countdownNumber, timer, pauseButton } =
      createHarness();

    expect(countdown.hidden).toBe(true);
    expect(countdown.getAttribute('aria-hidden')).toBe('true');
    expect(countdown.getAttribute('aria-live')).toBe('polite');
    expect(countdown.getAttribute('aria-atomic')).toBe('true');

    hud.setVisible(true);
    hud.update(createSnapshot({ countdownRemainingSeconds: 3 }));

    expect(root.dataset.phase).toBe('countdown');
    expect(countdown.hidden).toBe(false);
    expect(countdown.getAttribute('aria-hidden')).toBeNull();
    expect(countdownLabel.textContent).toBe('Приготовьтесь!');
    expect(countdownNumber.textContent).toBe('3');
    expect(timer.textContent).toBe('3');
    expect(pauseButton.hidden).toBe(false);
    expect(pauseButton.disabled).toBe(false);
    expect(pauseButton.innerHTML).toContain('duel-hud__pause-icon');
    expect(pauseButton.getAttribute('aria-label')).toBe('Пауза');
    expect(pauseButton.getAttribute('title')).toBe('Пауза');

    for (const [remaining, expected] of [
      [2.99, '3'],
      [2.5, '3'],
      [2.01, '3'],
      [2.0, '2'],
      [1.5, '2'],
      [1.0, '1'],
      [0.01, '1'],
    ] as const) {
      hud.update(createSnapshot({ countdownRemainingSeconds: remaining }));
      expect(countdown.hidden).toBe(false);
      expect(countdownNumber.textContent).toBe(expected);
      expect(timer.textContent).toBe(expected);
    }

    for (const phase of ['playing', 'finishing', 'result'] as const) {
      hud.update(createSnapshot({ phase, countdownRemainingSeconds: 0 }));
      expect(countdown.hidden).toBe(true);
      expect(countdown.getAttribute('aria-hidden')).toBe('true');
    }
    expect(timer.textContent).toBe('0:00');
  });

  it('performs no DOM writes on repeated frames within the same countdown second', () => {
    const { hud, root, countdown, countdownNumber, timer, pauseButton } = createHarness();
    hud.setVisible(true);
    hud.update(createSnapshot({ countdownRemainingSeconds: 2.9 }));
    root.resetMutationCounters();

    for (let frame = 1; frame <= 60; frame += 1) {
      const remaining = 2.9 - frame * 0.014;
      hud.update(createSnapshot({ countdownRemainingSeconds: remaining }));
    }

    expect(countdownNumber.textContent).toBe('3');
    expect(root.textWrites).toBe(0);
    expect(root.datasetWrites).toEqual({});
    expect(root.setAttributeCalls).toBe(0);
    expect(root.removeAttributeCalls).toBe(0);
    expect(countdown.hiddenWrites).toBe(0);
    expect(countdown.setAttributeCalls).toBe(0);
    expect(countdown.removeAttributeCalls).toBe(0);
    expect(countdownNumber.textWrites).toBe(0);
    expect(timer.textWrites).toBe(0);
    expect(pauseButton.hiddenWrites).toBe(0);
  });

  it('hides on setVisible(false), restores on setVisible(true) and supports update before show', () => {
    const { hud, root, countdown, countdownNumber } = createHarness();

    hud.update(createSnapshot({ countdownRemainingSeconds: 2.2 }));
    expect(countdown.hidden).toBe(true);

    hud.setVisible(true);
    expect(root.hidden).toBe(false);
    expect(countdown.hidden).toBe(false);
    expect(countdownNumber.textContent).toBe('3');

    hud.update(createSnapshot({ countdownRemainingSeconds: 1.4 }));
    expect(countdownNumber.textContent).toBe('2');

    hud.setVisible(false);
    expect(root.hidden).toBe(true);
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(countdown.hidden).toBe(true);
    expect(countdown.getAttribute('aria-hidden')).toBe('true');

    hud.setVisible(true);
    expect(countdown.hidden).toBe(false);
    expect(countdown.getAttribute('aria-hidden')).toBeNull();
    expect(countdownNumber.textContent).toBe('2');

    hud.update(createSnapshot({ phase: 'playing', countdownRemainingSeconds: 0 }));
    hud.setVisible(false);
    hud.setVisible(true);
    expect(countdown.hidden).toBe(true);
  });

  it('keeps countdown non-interactive and preserves pause button pointer and click behavior', () => {
    const onPause = vi.fn();
    const { container, hud, countdown, countdownCard, pauseButton } = createHarness(onPause);
    const containerPointerDown = vi.fn();
    container.addEventListener('pointerdown', containerPointerDown);

    hud.setVisible(true);
    hud.update(createSnapshot());

    expect(container.children).toHaveLength(1);
    expect(countdown.listenerCount('pointerdown')).toBe(0);
    expect(countdown.listenerCount('click')).toBe(0);
    expect(countdownCard.listenerCount('pointerdown')).toBe(0);

    countdown.dispatchEvent(pointerEvent('pointerdown'));
    expect(containerPointerDown).toHaveBeenCalledTimes(1);

    pauseButton.dispatchEvent(pointerEvent('pointerdown'));
    expect(containerPointerDown).toHaveBeenCalledTimes(1);
    pauseButton.click();
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('hides and detaches countdown on dispose and ignores subsequent calls', () => {
    const onPause = vi.fn();
    const { container, hud, root, countdown, pauseButton } = createHarness(onPause);
    hud.setVisible(true);
    hud.update(createSnapshot());

    hud.dispose();
    hud.dispose();

    expect(container.children).toHaveLength(0);
    expect(countdown.hidden).toBe(true);
    expect(pauseButton.listenerCount('click')).toBe(0);
    expect(pauseButton.listenerCount('pointerdown')).toBe(0);

    root.resetMutationCounters();
    countdown.resetMutationCounters();
    hud.update(createSnapshot({ countdownRemainingSeconds: 1 }));
    hud.setVisible(true);
    pauseButton.click();

    expect(root.textWrites).toBe(0);
    expect(root.hiddenWrites).toBe(0);
    expect(countdown.hiddenWrites).toBe(0);
    expect(countdown.textWrites).toBe(0);
    expect(container.children).toHaveLength(0);
    expect(onPause).not.toHaveBeenCalled();
  });

  it('follows real DuelState steps and keeps throw input gated until playing', () => {
    const { container, hud, countdown, countdownNumber, timer } = createHarness();
    const state = new DuelState(75, 3, 2);
    const onThrow = vi.fn();
    const input = new ThrowInputController(container as unknown as HTMLElement, {
      onGesture: () => {},
      onThrow,
    });
    const drag = (): void => {
      container.dispatchEvent(
        Object.assign(pointerEvent('pointerdown'), {
          pointerId: 1,
          isPrimary: true,
          button: 0,
          clientX: 100,
          clientY: 500,
        }),
      );
      container.dispatchEvent(
        Object.assign(pointerEvent('pointerup'), {
          pointerId: 1,
          isPrimary: true,
          button: 0,
          clientX: 180,
          clientY: 420,
        }),
      );
    };

    hud.setVisible(true);
    hud.update(state.getSnapshot());
    input.setEnabled(state.canThrow());
    expect(state.canThrow()).toBe(false);
    expect(countdownNumber.textContent).toBe('3');

    drag();
    expect(onThrow).not.toHaveBeenCalled();

    state.step(0.5, 0);
    hud.update(state.getSnapshot());
    expect(countdownNumber.textContent).toBe('3');

    state.step(0.5, 0);
    hud.update(state.getSnapshot());
    expect(countdownNumber.textContent).toBe('2');

    state.step(1.0, 0);
    hud.update(state.getSnapshot());
    expect(countdownNumber.textContent).toBe('1');

    drag();
    expect(onThrow).not.toHaveBeenCalled();

    state.step(1.0, 0);
    hud.update(state.getSnapshot());
    input.setEnabled(state.canThrow());

    expect(state.canThrow()).toBe(true);
    expect(countdown.hidden).toBe(true);
    expect(timer.textContent).toBe('1:15');

    drag();
    expect(onThrow).toHaveBeenCalledTimes(1);
    input.dispose();
  });
});
