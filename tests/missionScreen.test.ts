import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MISSIONS } from '../src/game/config/missions';
import { MissionScreen } from '../src/ui/MissionScreen';
import type { MissionScreenActions } from '../src/ui/MissionScreen';
import { createMissionPath } from '../src/ui/missionPath';
import type { MissionViewModel } from '../src/game/uiTypes';

type FakeEventListener = (event: Event) => void;
type FrameCallback = (time: number) => void;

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
let raf: ReturnType<typeof createRafController>;

function toDataAttribute(name: string): string {
  return `data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

class FakeElement {
  readonly tagName: string;
  readonly children: FakeElement[] = [];
  readonly style = {
    aspectRatio: '',
    left: '',
    top: '',
    removeProperty(property: string): void {
      if (property === 'aspect-ratio') {
        this.aspectRatio = '';
      }
    },
  };
  readonly dataset: Record<string, string>;
  parentElement: FakeElement | null = null;
  className = '';
  id = '';
  textContent = '';
  innerHTML = '';
  hidden = false;
  tabIndex = -1;
  clientHeight = 0;
  scrollHeight = 0;
  scrollTop = 0;
  offsetTop = 0;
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
    if (name === 'class') {
      this.className = String(value);
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'class') {
      this.className = '';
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

  createElementNS(_namespace: string, tagName: string): FakeElement {
    return new FakeElement(tagName);
  }
}

function createRafController() {
  let nextHandle = 1;
  const callbacks = new Map<number, FrameCallback>();

  const request = vi.fn((callback: FrameCallback): number => {
    const handle = nextHandle++;
    callbacks.set(handle, callback);
    return handle;
  });

  const cancel = vi.fn((handle: number): void => {
    callbacks.delete(handle);
  });

  const step = (time = 0): void => {
    const current = [...callbacks.values()];
    callbacks.clear();
    for (const callback of current) {
      callback(time);
    }
  };

  return {
    request,
    cancel,
    step,
    pendingCount: () => callbacks.size,
  };
}

function createMissionViews(unlockedCount: number): MissionViewModel[] {
  return MISSIONS.map((mission, index) => ({
    id: mission.id,
    title: mission.title,
    durationSeconds: mission.durationSeconds,
    unlocked: index < unlockedCount,
    bestScore: index < unlockedCount - 1 ? 40 + index * 10 : 0,
    bestReward: index < unlockedCount - 1 ? 2 : 0,
    plays: index < unlockedCount - 1 ? 3 : 0,
  }));
}

function createHarness() {
  const document = activeDocument;
  if (!document) {
    throw new Error('Fake document is not installed');
  }
  const container = new FakeHtmlElement('div');
  document.body.appendChild(container);

  const actions: MissionScreenActions = {
    onStart: vi.fn(),
    onUpgrades: vi.fn(),
  };
  const screen = new MissionScreen(container as unknown as HTMLElement, actions);

  const element = container.querySelector('.mission-screen') as FakeElement;
  const balanceValue = container.querySelector('.mission-screen__balance-value') as FakeElement;
  const pathScroll = container.querySelector('.mission-screen__path-scroll') as FakeElement;
  const list = container.querySelector('.mission-screen__list') as FakeElement;
  const pathSvg = container.querySelector('.mission-path__line') as FakeElement;
  const pathUnderlay = container.querySelector('.mission-path__underlay') as FakeElement;
  const pathStroke = container.querySelector('.mission-path__stroke') as FakeElement;

  if (!element || !balanceValue || !pathScroll || !list || !pathSvg || !pathUnderlay || !pathStroke) {
    throw new Error('MissionScreen did not render expected structure');
  }

  return {
    document,
    container,
    screen,
    actions,
    element,
    balanceValue,
    pathScroll,
    list,
    pathSvg,
    pathUnderlay,
    pathStroke,
  };
}

function getMissionItems(list: FakeElement): FakeElement[] {
  return list.querySelectorAll('.mission-screen__item');
}

describe('MissionScreen', () => {
  beforeEach(() => {
    activeDocument = new FakeDocument();
    raf = createRafController();
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeHtmlElement);
    vi.stubGlobal('HTMLButtonElement', FakeHtmlButtonElement);
    vi.stubGlobal('document', activeDocument);
    vi.stubGlobal('requestAnimationFrame', raf.request);
    vi.stubGlobal('cancelAnimationFrame', raf.cancel);
  });

  afterEach(() => {
    activeDocument = null;
    vi.unstubAllGlobals();
  });

  it('renders all 32 mission nodes on the path with locked missions disabled', () => {
    const { screen, actions, list, pathSvg, pathUnderlay, pathStroke, balanceValue } =
      createHarness();
    const views = createMissionViews(5);
    const layout = createMissionPath(MISSIONS.length);

    screen.show(views, 12);
    const items = getMissionItems(list);

    expect(MISSIONS).toHaveLength(32);
    expect(items).toHaveLength(32);
    expect(balanceValue.textContent).toBe('12');
    expect(pathSvg.getAttribute('viewBox')).toBe(`0 0 ${layout.width} ${layout.height}`);
    expect(pathUnderlay.getAttribute('d')).toBe(layout.path);
    expect(pathStroke.getAttribute('d')).toBe(layout.path);
    expect(list.style.aspectRatio).toBe(`${layout.width} / ${layout.height}`);

    items.forEach((item, index) => {
      const mission = views[index]!;
      const point = layout.points[index]!;
      const button = item.querySelector<FakeHtmlButtonElement>('button[data-mission-id]')!;
      const card = item.querySelector('.mission-node')!;
      const playIcon = item.querySelector('.mission-node__icon--play')!;
      const lockIcon = item.querySelector('.mission-node__icon--lock')!;
      const lockedReason = item.querySelector('.mission-card__locked-reason')!;
      const badge = item.querySelector('.mission-node__badge')!;

      expect(item.style.left).toBe(`${(point.x / layout.width) * 100}%`);
      expect(item.style.top).toBe(`${(point.y / layout.height) * 100}%`);
      expect(badge.textContent).toBe(String(index + 1));
      expect(button.dataset.missionId).toBe(mission.id);
      expect(button.disabled).toBe(!mission.unlocked);
      expect(playIcon.hidden).toBe(!mission.unlocked);
      expect(lockIcon.hidden).toBe(mission.unlocked);
      expect(card.dataset.current).toBe(String(index === 4));

      if (mission.unlocked) {
        expect(lockedReason.hidden).toBe(true);
        expect(lockedReason.textContent).toBe('');
      } else {
        expect(lockedReason.hidden).toBe(false);
        expect(lockedReason.textContent).toBe(
          `Завершите миссию «${views[index - 1]!.title}», чтобы открыть`,
        );
      }
    });

    const lockedButton = items[10]!.querySelector<FakeHtmlButtonElement>('button[data-mission-id]')!;
    lockedButton.click();
    expect(actions.onStart).not.toHaveBeenCalled();

    const unlockedButton = items[4]!.querySelector<FakeHtmlButtonElement>('button[data-mission-id]')!;
    unlockedButton.click();
    expect(actions.onStart).toHaveBeenCalledTimes(1);
    expect(actions.onStart).toHaveBeenCalledWith(MISSIONS[4]!.id);
  });

  it.each([
    { label: 'first', unlockedCount: 1, offsetTop: 3800, expectedScrollTop: 3400 },
    { label: 'middle', unlockedCount: 17, offsetTop: 1800, expectedScrollTop: 1500 },
    { label: 'last', unlockedCount: 32, offsetTop: 80, expectedScrollTop: 0 },
  ])(
    'auto-scrolls to the $label unlocked mission across two animation frames',
    ({ unlockedCount, offsetTop, expectedScrollTop }) => {
      const { screen, pathScroll, list } = createHarness();
      pathScroll.clientHeight = 600;
      pathScroll.scrollHeight = 4000;

      screen.show(createMissionViews(unlockedCount), 0);
      getMissionItems(list).forEach((item, index) => {
        item.offsetTop = index === unlockedCount - 1 ? offsetTop : 2000;
      });

      expect(raf.request).toHaveBeenCalledTimes(1);
      expect(pathScroll.scrollTop).toBe(0);

      raf.step();
      expect(raf.request).toHaveBeenCalledTimes(2);
      expect(pathScroll.scrollTop).toBe(0);

      raf.step();
      expect(raf.pendingCount()).toBe(0);
      expect(pathScroll.scrollTop).toBe(expectedScrollTop);
    },
  );

  it('scrolls to the restored current mission when show is called again on a visible screen', () => {
    const { screen, pathScroll, list } = createHarness();
    pathScroll.clientHeight = 600;
    pathScroll.scrollHeight = 4000;

    screen.show(createMissionViews(1), 0);
    const items = getMissionItems(list);
    items.forEach((item, index) => {
      item.offsetTop = 3800 - index * 120;
    });
    raf.step();
    raf.step();
    expect(pathScroll.scrollTop).toBe(3400);

    raf.request.mockClear();

    screen.show(createMissionViews(9), 30);

    expect(screen.visible).toBe(true);
    expect(items[8]!.querySelector('.mission-node')!.dataset.current).toBe('true');
    expect(raf.request).toHaveBeenCalledTimes(1);
    expect(pathScroll.scrollTop).toBe(3400);

    raf.step();
    raf.step();

    expect(pathScroll.scrollTop).toBe(2540);
  });

  it('still schedules auto-scroll when reopening from hidden with the same current mission', () => {
    const { screen, pathScroll, list } = createHarness();
    pathScroll.clientHeight = 600;
    pathScroll.scrollHeight = 4000;

    screen.show(createMissionViews(3), 0);
    const items = getMissionItems(list);
    items.forEach((item, index) => {
      item.offsetTop = 3800 - index * 120;
    });
    raf.step();
    raf.step();
    expect(pathScroll.scrollTop).toBe(3260);

    screen.hide();
    expect(screen.visible).toBe(false);
    raf.request.mockClear();

    screen.show(createMissionViews(3), 0);

    expect(screen.visible).toBe(true);
    expect(raf.request).toHaveBeenCalledTimes(1);
    raf.step();
    raf.step();
    expect(pathScroll.scrollTop).toBe(3260);
  });

  it('keeps manual scrollTop on balance and reward updates when current mission is unchanged', () => {
    const { screen, pathScroll, balanceValue, list } = createHarness();
    pathScroll.clientHeight = 600;
    pathScroll.scrollHeight = 4000;

    screen.show(createMissionViews(6), 10);
    const items = getMissionItems(list);
    raf.step();
    raf.step();

    pathScroll.scrollTop = 915;
    raf.request.mockClear();
    raf.cancel.mockClear();

    const updated = createMissionViews(6).map((mission, index) =>
      index === 4
        ? { ...mission, bestScore: 120, bestReward: 3 as const, plays: mission.plays + 1 }
        : mission,
    );
    screen.show(updated, 25);

    expect(balanceValue.textContent).toBe('25');
    expect(items[4]!.querySelector('.mission-node__star[data-filled="true"]')).not.toBeNull();
    expect(pathScroll.scrollTop).toBe(915);
    expect(raf.request).not.toHaveBeenCalled();
    expect(raf.cancel).not.toHaveBeenCalled();
    expect(raf.pendingCount()).toBe(0);
  });

  it('does not cancel an already scheduled first-show scroll on an unrelated update', () => {
    const { screen, pathScroll } = createHarness();
    pathScroll.clientHeight = 600;
    pathScroll.scrollHeight = 4000;

    screen.show(createMissionViews(4), 10);
    expect(raf.pendingCount()).toBe(1);

    screen.show(createMissionViews(4), 20);
    expect(raf.cancel).not.toHaveBeenCalled();
    expect(raf.pendingCount()).toBe(1);

    raf.step();
    raf.step();
    expect(pathScroll.scrollTop).toBeGreaterThanOrEqual(0);
    expect(raf.pendingCount()).toBe(0);
  });

  it('cancels the pending animation frame on dispose and ignores subsequent show calls', () => {
    const { screen, container, element, pathScroll } = createHarness();
    pathScroll.clientHeight = 600;
    pathScroll.scrollHeight = 4000;

    screen.show(createMissionViews(32), 0);
    expect(raf.pendingCount()).toBe(1);
    const firstHandle = raf.request.mock.results[0]!.value;

    screen.dispose();
    screen.dispose();

    expect(raf.cancel).toHaveBeenCalledWith(firstHandle);
    expect(raf.pendingCount()).toBe(0);
    expect(container.contains(element)).toBe(false);

    raf.step();
    expect(pathScroll.scrollTop).toBe(0);

    screen.show(createMissionViews(10), 5);
    expect(raf.request).toHaveBeenCalledTimes(1);
  });

  it('cancels the second scheduled frame when disposed between frames', () => {
    const { screen, pathScroll } = createHarness();
    pathScroll.clientHeight = 600;
    pathScroll.scrollHeight = 4000;

    screen.show(createMissionViews(32), 0);
    raf.step();
    expect(raf.pendingCount()).toBe(1);
    const secondHandle = raf.request.mock.results[1]!.value;

    screen.dispose();

    expect(raf.cancel).toHaveBeenCalledWith(secondHandle);
    expect(raf.pendingCount()).toBe(0);

    raf.step();
    expect(pathScroll.scrollTop).toBe(0);
  });
});
