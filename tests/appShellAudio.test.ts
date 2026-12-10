import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppShell } from '../src/ui/AppShell';
import type { AppShellOptions, AppShellStatusKind } from '../src/ui/AppShell';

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
  textContent = '';
  innerHTML = '';
  hidden = false;
  readonly dataset: Record<string, string> = {};
  private readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<string, FakeListenerRecord[]>();

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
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

  replaceChildren(...nodes: FakeElement[]): void {
    for (const child of [...this.children]) {
      child.remove();
    }
    this.append(...nodes);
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
    const setPhase = (value: number): void => {
      Object.defineProperty(mutableEvent, 'eventPhase', { configurable: true, value });
    };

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

    setPhase(1);
    for (let index = path.length - 1; index > 0 && !event.cancelBubble; index -= 1) {
      const element = path[index];
      if (element) {
        invoke(element, true);
      }
    }

    if (!event.cancelBubble) {
      setPhase(2);
      invoke(this, true);
      if (!event.cancelBubble) {
        invoke(this, false);
      }
    }

    if (event.bubbles) {
      setPhase(3);
      for (let index = 1; index < path.length && !event.cancelBubble; index += 1) {
        const element = path[index];
        if (element) {
          invoke(element, false);
        }
      }
    }

    setPhase(0);
    Object.defineProperty(mutableEvent, 'currentTarget', { configurable: true, value: null });
    return !event.defaultPrevented;
  }
}

class FakeHtmlElement extends FakeElement {}

class FakeHtmlButtonElement extends FakeHtmlElement {
  type = 'submit';
  disabled = false;

  click(): void {
    if (this.disabled) {
      return;
    }
    this.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
  }
}

function pointerEvent(type = 'pointerdown'): Event {
  return new Event(type, { bubbles: true, cancelable: true });
}

function createHarness(options?: AppShellOptions) {
  const root = new FakeHtmlElement('div');
  const shell =
    options === undefined
      ? createAppShell(root as unknown as HTMLElement)
      : createAppShell(root as unknown as HTMLElement, options);
  const shellElement = root.querySelector('.app-shell');
  const header = root.querySelector('header.app-shell__header');
  const toggle = root.querySelector<FakeHtmlButtonElement>('button.app-shell__audio-toggle');
  const scene = shell.sceneContainer as unknown as FakeElement;

  if (!shellElement || !header || !toggle) {
    throw new Error('AppShell header or audio toggle was not rendered');
  }

  return { root, shell, shellElement, header, toggle, scene };
}

describe('AppShell audio control', () => {
  beforeEach(() => {
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('HTMLElement', FakeHtmlElement);
    vi.stubGlobal('HTMLButtonElement', FakeHtmlButtonElement);
    vi.stubGlobal('document', {
      createElement(tagName: string): FakeHtmlElement {
        return tagName.toLowerCase() === 'button'
          ? new FakeHtmlButtonElement(tagName)
          : new FakeHtmlElement(tagName);
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders an accessible icon toggle disabled by default until audio is ready', () => {
    const { root, header, toggle, shellElement } = createHarness();

    expect(header.contains(toggle)).toBe(true);
    expect(root.querySelector('.app-shell__title')).toBeNull();
    expect(root.querySelector('.app-shell__badge')).toBeNull();
    expect(shellElement.dataset.status).toBe('loading');
    expect(toggle.type).toBe('button');
    expect(toggle.disabled).toBe(true);
    expect(toggle.innerHTML).toContain('app-shell__audio-icon');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Выключить звук');
  });

  it('updates the accessible label and aria-pressed only through setAudioEnabled, even before ready', () => {
    const onToggleAudio = vi.fn(() => false);
    const { shell, toggle } = createHarness({ onToggleAudio });

    shell.setAudioEnabled(false);
    expect(toggle.getAttribute('aria-label')).toBe('Включить звук');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.disabled).toBe(true);

    toggle.click();
    expect(onToggleAudio).not.toHaveBeenCalled();
    expect(toggle.getAttribute('aria-label')).toBe('Включить звук');

    shell.setAudioEnabled(true);
    expect(toggle.getAttribute('aria-label')).toBe('Выключить звук');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('enables toggling via setAudioReady and applies the state returned by onToggleAudio', () => {
    let enabled = false;
    const onToggleAudio = vi.fn(() => {
      enabled = !enabled;
      return enabled;
    });
    const { shell, toggle } = createHarness({ onToggleAudio });

    shell.setAudioEnabled(false);
    shell.setAudioReady(true);
    expect(toggle.disabled).toBe(false);

    toggle.click();
    expect(onToggleAudio).toHaveBeenCalledTimes(1);
    expect(toggle.getAttribute('aria-label')).toBe('Выключить звук');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    toggle.click();
    expect(onToggleAudio).toHaveBeenCalledTimes(2);
    expect(toggle.getAttribute('aria-label')).toBe('Включить звук');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    shell.setAudioReady(false);
    expect(toggle.disabled).toBe(true);
    toggle.click();
    expect(onToggleAudio).toHaveBeenCalledTimes(2);
  });

  it('supports synchronous setAudioEnabled inside onToggleAudio without redundant DOM writes', () => {
    const setAttributeSpy = vi.spyOn(FakeElement.prototype, 'setAttribute');
    const harness = createHarness({
      onToggleAudio: () => {
        harness.shell.setAudioEnabled(false);
        expect(harness.toggle.getAttribute('aria-label')).toBe('Включить звук');
        return false;
      },
    });

    harness.shell.setAudioReady(true);
    setAttributeSpy.mockClear();
    harness.toggle.click();

    expect(harness.toggle.getAttribute('aria-label')).toBe('Включить звук');
    expect(harness.toggle.getAttribute('aria-pressed')).toBe('false');
    expect(
      setAttributeSpy.mock.calls.filter(([name]) => name === 'aria-pressed'),
    ).toHaveLength(1);
    setAttributeSpy.mockRestore();
  });

  it('keeps toggle state unchanged when options are omitted and callbacks are safe no-ops', () => {
    const { shell, shellElement, toggle, scene } = createHarness();

    shell.setAudioReady(true);
    expect(() => {
      scene.dispatchEvent(pointerEvent('pointerdown'));
      toggle.click();
      toggle.click();
    }).not.toThrow();

    expect(toggle.getAttribute('aria-label')).toBe('Выключить звук');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(shellElement.contains(toggle)).toBe(true);
  });

  it('notifies onUserGesture on pointerdown inside shell even when children stop propagation', () => {
    const onUserGesture = vi.fn();
    const { shellElement, scene, toggle } = createHarness({ onUserGesture });

    const overlay = new FakeHtmlElement('div');
    const overlayButton = new FakeHtmlButtonElement('button');
    overlay.appendChild(overlayButton);
    scene.appendChild(overlay);
    overlayButton.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });

    const sceneEvent = pointerEvent('pointerdown');
    scene.dispatchEvent(sceneEvent);
    const overlayEvent = pointerEvent('pointerdown');
    overlayButton.dispatchEvent(overlayEvent);
    const toggleEvent = pointerEvent('pointerdown');
    toggle.dispatchEvent(toggleEvent);

    expect(onUserGesture).toHaveBeenCalledTimes(3);
    expect(sceneEvent.defaultPrevented).toBe(false);
    expect(overlayEvent.defaultPrevented).toBe(false);
    expect(toggleEvent.defaultPrevented).toBe(false);
    expect(shellElement.parentElement).not.toBeNull();
  });

  it('plays button sound for any enabled button activation without preventDefault', () => {
    const onUserGesture = vi.fn();
    const onButtonSound = vi.fn();
    const { shell, scene, toggle } = createHarness({ onUserGesture, onButtonSound });

    shell.setAudioReady(true);
    toggle.click();
    expect(onUserGesture).toHaveBeenCalledTimes(1);
    expect(onButtonSound).toHaveBeenCalledTimes(1);

    const dynamicButton = new FakeHtmlButtonElement('button');
    const innerIcon = new FakeHtmlElement('span');
    dynamicButton.appendChild(innerIcon);
    scene.appendChild(dynamicButton);

    const nestedClick = new Event('click', { bubbles: true, cancelable: true });
    innerIcon.dispatchEvent(nestedClick);
    expect(onUserGesture).toHaveBeenCalledTimes(2);
    expect(onButtonSound).toHaveBeenCalledTimes(2);
    expect(nestedClick.defaultPrevented).toBe(false);

    const keyboardClick = Object.assign(new Event('click', { bubbles: true, cancelable: true }), {
      detail: 0,
    });
    dynamicButton.dispatchEvent(keyboardClick);
    expect(onUserGesture).toHaveBeenCalledTimes(3);
    expect(onButtonSound).toHaveBeenCalledTimes(3);
    expect(keyboardClick.defaultPrevented).toBe(false);

    dynamicButton.disabled = true;
    dynamicButton.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(onUserGesture).toHaveBeenCalledTimes(3);
    expect(onButtonSound).toHaveBeenCalledTimes(3);

    dynamicButton.disabled = false;
    dynamicButton.setAttribute('aria-disabled', 'true');
    dynamicButton.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(onUserGesture).toHaveBeenCalledTimes(3);
    expect(onButtonSound).toHaveBeenCalledTimes(3);

    scene.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(onUserGesture).toHaveBeenCalledTimes(3);
    expect(onButtonSound).toHaveBeenCalledTimes(3);
  });

  it('runs gesture and button sound before target action on keyboard, assistive and pointer clicks', () => {
    const order: string[] = [];
    const onUserGesture = vi.fn(() => {
      order.push('gesture');
    });
    const onToggleAudio = vi.fn(() => {
      order.push('toggle');
      return false;
    });
    const onButtonSound = vi.fn(() => {
      order.push('sound');
    });
    const { shell, scene, toggle } = createHarness({
      onUserGesture,
      onToggleAudio,
      onButtonSound,
    });
    shell.setAudioReady(true);

    const menuButton = new FakeHtmlButtonElement('button');
    menuButton.addEventListener('click', () => {
      order.push('target');
    });
    scene.appendChild(menuButton);
    const keyboardClick = Object.assign(new Event('click', { bubbles: true, cancelable: true }), {
      detail: 0,
    });
    menuButton.dispatchEvent(keyboardClick);

    expect(onUserGesture).toHaveBeenCalledTimes(1);
    expect(onToggleAudio).not.toHaveBeenCalled();
    expect(onButtonSound).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['gesture', 'sound', 'target']);
    expect(keyboardClick.defaultPrevented).toBe(false);

    order.length = 0;
    toggle.dispatchEvent(
      Object.assign(new Event('click', { bubbles: true, cancelable: true }), { detail: 0 }),
    );

    expect(onUserGesture).toHaveBeenCalledTimes(2);
    expect(onToggleAudio).toHaveBeenCalledTimes(1);
    expect(onButtonSound).toHaveBeenCalledTimes(2);
    expect(order).toEqual(['gesture', 'sound', 'toggle']);

    order.length = 0;
    menuButton.dispatchEvent(pointerEvent('pointerdown'));
    expect(order).toEqual(['gesture']);
    menuButton.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(order).toEqual(['gesture', 'gesture', 'sound', 'target']);
    expect(onUserGesture).toHaveBeenCalledTimes(4);
    expect(onButtonSound).toHaveBeenCalledTimes(3);
  });

  it('plays button sound before a target pause action that stops click propagation', () => {
    const order: string[] = [];
    const { scene } = createHarness({
      onUserGesture: () => order.push('gesture'),
      onButtonSound: () => order.push('sound'),
    });

    const pauseButton = new FakeHtmlButtonElement('button');
    pauseButton.addEventListener('click', (event) => {
      order.push('pause-suspend');
      event.stopPropagation();
    });
    scene.appendChild(pauseButton);

    const clickEvent = new Event('click', { bubbles: true, cancelable: true });
    pauseButton.dispatchEvent(clickEvent);

    expect(order).toEqual(['gesture', 'sound', 'pause-suspend']);
    expect(clickEvent.defaultPrevented).toBe(false);
  });

  it('ignores clicks from buttons outside the shell', () => {
    const onUserGesture = vi.fn();
    const onButtonSound = vi.fn();
    createHarness({ onUserGesture, onButtonSound });
    const outsideButton = new FakeHtmlButtonElement('button');

    outsideButton.click();
    expect(onUserGesture).not.toHaveBeenCalled();
    expect(onButtonSound).not.toHaveBeenCalled();
  });

  it('preserves setStatus and sceneContainer contracts across statuses without touching audio state', () => {
    const { shell, shellElement, toggle, scene } = createHarness();
    shell.setAudioEnabled(false);

    const kinds: AppShellStatusKind[] = ['ready', 'busy', 'paused', 'result', 'error', 'loading'];
    for (const kind of kinds) {
      shell.setStatus(`Сообщение ${kind}`, kind);
      const status = shellElement.querySelector('.app-shell__status');
      expect(shellElement.dataset.status).toBe(kind);
      expect(shellElement.getAttribute('aria-busy')).toBe(kind === 'loading' ? 'true' : 'false');
      expect(status?.dataset.kind).toBe(kind);
      expect(status?.getAttribute('role')).toBe(kind === 'error' ? 'alert' : 'status');
      expect(status?.getAttribute('aria-live')).toBe(kind === 'error' ? 'assertive' : 'polite');
      expect(status?.querySelector('.app-shell__status-message')?.textContent).toBe(
        `Сообщение ${kind}`,
      );
      expect(toggle.getAttribute('aria-label')).toBe('Включить звук');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      expect(shell.sceneContainer).toBe(scene as unknown as HTMLElement);
    }
  });

  it('removes all new listeners and ignores further calls after dispose', () => {
    const onUserGesture = vi.fn();
    const onToggleAudio = vi.fn(() => false);
    const onButtonSound = vi.fn();
    const { root, shell, shellElement, toggle, scene } = createHarness({
      onUserGesture,
      onToggleAudio,
      onButtonSound,
    });
    shell.setAudioReady(true);

    shell.dispose();
    shell.dispose();

    expect(root.contains(shellElement)).toBe(false);
    expect(scene.children).toHaveLength(0);
    expect(shellElement.listenerCount('pointerdown')).toBe(0);
    expect(shellElement.listenerCount('click')).toBe(0);
    expect(toggle.listenerCount('click')).toBe(0);

    toggle.dispatchEvent(pointerEvent('pointerdown'));
    toggle.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    scene.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));

    shell.setAudioEnabled(true);
    shell.setAudioReady(false);
    shell.setStatus('Поздно', 'ready');

    expect(onUserGesture).not.toHaveBeenCalled();
    expect(onToggleAudio).not.toHaveBeenCalled();
    expect(onButtonSound).not.toHaveBeenCalled();
    expect(toggle.getAttribute('aria-label')).toBe('Выключить звук');
    expect(toggle.disabled).toBe(false);
    expect(shellElement.dataset.status).toBe('loading');
  });
});
