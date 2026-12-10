import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BALANCE } from '../src/game/config/balance';
import { ThrowInputController } from '../src/game/input/ThrowInputController';
import type { ThrowInputEvents } from '../src/game/input/ThrowInputController';
import type { GestureState } from '../src/game/input/ThrowGesture';
import type { ScreenPoint, ThrowParameters } from '../src/game/types';

interface RectInit {
  left: number;
  top: number;
  width: number;
  height: number;
}

class FakeElement extends EventTarget {
  rect: RectInit = { left: 16, top: 80, width: 360, height: 640 };
  readonly capturedPointers = new Set<number>();

  getBoundingClientRect(): DOMRect {
    const { left, top, width, height } = this.rect;
    return {
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    } as DOMRect;
  }

  setPointerCapture(pointerId: number): void {
    this.capturedPointers.add(pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return this.capturedPointers.has(pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    this.capturedPointers.delete(pointerId);
  }
}

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];

  readonly callback: ResizeObserverCallback;
  readonly observedTargets: Element[] = [];
  disconnected = false;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    MockResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observedTargets.push(target);
  }

  unobserve(target: Element): void {
    const index = this.observedTargets.indexOf(target);
    if (index >= 0) {
      this.observedTargets.splice(index, 1);
    }
  }

  disconnect(): void {
    this.disconnected = true;
    this.observedTargets.length = 0;
  }

  emit(entries: Array<{ target?: Element; width: number; height: number }>): void {
    const resizeEntries = entries.map(
      ({ target, width, height }) =>
        ({
          target: target ?? this.observedTargets[0],
          contentRect: { width, height },
        }) as unknown as ResizeObserverEntry,
    );
    this.callback(resizeEntries, this as unknown as ResizeObserver);
  }
}

class FakeDocument extends EventTarget {
  hidden = false;
}

function pointerEvent(type: string, init: Partial<PointerEvent> = {}): Event {
  return Object.assign(new Event(type), {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    clientX: 0,
    clientY: 0,
    ...init,
  });
}

function toClient(element: FakeElement, point: ScreenPoint): { clientX: number; clientY: number } {
  return {
    clientX: element.rect.left + point.x,
    clientY: element.rect.top + point.y,
  };
}

function createHarness() {
  const element = new FakeElement();
  const onGesture = vi.fn<(state: GestureState | null) => void>();
  const onThrow = vi.fn<(parameters: ThrowParameters) => void>();
  const events: ThrowInputEvents = { onGesture, onThrow };
  const controller = new ThrowInputController(element as unknown as HTMLElement, events);
  const observer = MockResizeObserver.instances.at(-1);
  if (!observer) {
    throw new Error('ResizeObserver was not created');
  }
  return { element, onGesture, onThrow, controller, observer };
}

function startDrag(element: FakeElement, start: ScreenPoint, current: ScreenPoint): void {
  element.dispatchEvent(pointerEvent('pointerdown', toClient(element, start)));
  element.dispatchEvent(pointerEvent('pointermove', toClient(element, current)));
}

describe('ThrowInputController', () => {
  let fakeWindow: EventTarget;
  let fakeDocument: FakeDocument;

  beforeEach(() => {
    MockResizeObserver.instances = [];
    fakeWindow = new EventTarget();
    fakeDocument = new FakeDocument();
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the gesture alive across initial and no-op ResizeObserver callbacks until pointerup', () => {
    const { element, onGesture, onThrow, observer } = createHarness();
    const start = { x: 100, y: 300 };
    const current = { x: 163, y: 255 };

    startDrag(element, start, current);
    const callsBeforeObserver = onGesture.mock.calls.length;

    observer.emit([{ width: 360, height: 640 }]);
    observer.emit([{ width: 360.4, height: 639.6 }]);
    observer.emit([{ width: 360.4, height: 639.6 }]);

    expect(onGesture.mock.calls.length).toBe(callsBeforeObserver);
    expect(onGesture.mock.lastCall?.[0]).not.toBeNull();
    expect(onThrow).not.toHaveBeenCalled();
    expect(element.capturedPointers.has(1)).toBe(true);

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));

    expect(onThrow).toHaveBeenCalledTimes(1);
    const parameters = onThrow.mock.calls[0]?.[0];
    const distance = Math.sqrt(63 ** 2 + 45 ** 2);
    expect(parameters?.direction).toBe(1);
    expect(parameters?.power).toBeCloseTo(
      distance / (BALANCE.maxDragShortSideRatio * 360),
      10,
    );
    expect(parameters?.angleRadians).toBeCloseTo(
      BALANCE.minAngleRadians +
        (45 / (BALANCE.maxVerticalShortSideRatio * 360)) *
          (BALANCE.maxAngleRadians - BALANCE.minAngleRadians),
      10,
    );
    expect(onGesture.mock.lastCall?.[0]).toBeNull();
    expect(element.capturedPointers.size).toBe(0);
  });

  it('ignores the initial observer callback even when the drag started before it', () => {
    const { element, onGesture, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    startDrag(element, { x: 100, y: 300 }, current);
    observer.emit([{ width: 360, height: 640 }]);
    observer.emit([{ width: 360, height: 640 }]);

    expect(onGesture.mock.lastCall?.[0]).not.toBeNull();

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    expect(onThrow).toHaveBeenCalledTimes(1);
  });

  it('cancels an active gesture when observed height or width changes beyond 1px', () => {
    for (const resized of [
      { width: 360, height: 616 },
      { width: 340, height: 640 },
      { width: 361.5, height: 640 },
      { width: 360, height: 638.5 },
    ]) {
      const { element, onGesture, onThrow, observer } = createHarness();
      const current = { x: 170, y: 300 };

      observer.emit([{ width: 360, height: 640 }]);
      startDrag(element, { x: 100, y: 300 }, current);
      observer.emit([resized]);

      expect(onGesture.mock.lastCall?.[0]).toBeNull();
      expect(element.capturedPointers.size).toBe(0);

      element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
      expect(onThrow).not.toHaveBeenCalled();
    }
  });

  it('cancels when a real resize arrives before the initial observer callback', () => {
    const { element, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    startDrag(element, { x: 100, y: 300 }, current);
    observer.emit([{ width: 360, height: 600 }]);
    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));

    expect(onThrow).not.toHaveBeenCalled();
  });

  it('processes batched entries and ignores entries for other targets', () => {
    const { element, onThrow, observer } = createHarness();
    const otherTarget = new FakeElement();
    const current = { x: 170, y: 300 };

    observer.emit([{ width: 360, height: 640 }]);
    startDrag(element, { x: 100, y: 300 }, current);

    observer.emit([{ target: otherTarget as unknown as Element, width: 100, height: 100 }]);
    expect(onThrow).not.toHaveBeenCalled();

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    expect(onThrow).toHaveBeenCalledTimes(1);

    startDrag(element, { x: 100, y: 300 }, current);
    observer.emit([
      { width: 360, height: 640 },
      { width: 360, height: 600 },
    ]);
    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    expect(onThrow).toHaveBeenCalledTimes(1);
  });

  it('still cancels the gesture on window resize even without container size change', () => {
    const { element, onGesture, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    observer.emit([{ width: 360, height: 640 }]);
    startDrag(element, { x: 100, y: 300 }, current);
    fakeWindow.dispatchEvent(new Event('resize'));

    expect(onGesture.mock.lastCall?.[0]).toBeNull();
    expect(element.capturedPointers.size).toBe(0);

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    expect(onThrow).not.toHaveBeenCalled();
  });

  it.each([
    ['pointercancel', (element: FakeElement) => element.dispatchEvent(pointerEvent('pointercancel'))],
    [
      'lostpointercapture',
      (element: FakeElement) => element.dispatchEvent(pointerEvent('lostpointercapture')),
    ],
    ['window blur', () => fakeWindow.dispatchEvent(new Event('blur'))],
    [
      'document hidden',
      () => {
        fakeDocument.hidden = true;
        fakeDocument.dispatchEvent(new Event('visibilitychange'));
        fakeDocument.hidden = false;
      },
    ],
  ])('cancels without throwing on %s', (_label, cancel) => {
    const { element, onGesture, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    observer.emit([{ width: 360, height: 640 }]);
    startDrag(element, { x: 100, y: 300 }, current);
    cancel(element);

    expect(onGesture.mock.lastCall?.[0]).toBeNull();
    expect(element.capturedPointers.size).toBe(0);

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    expect(onThrow).not.toHaveBeenCalled();
  });

  it('cancels on setEnabled(false) and ignores new pointers while disabled', () => {
    const { element, controller, onGesture, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    observer.emit([{ width: 360, height: 640 }]);
    startDrag(element, { x: 100, y: 300 }, current);
    controller.setEnabled(false);

    expect(onGesture.mock.lastCall?.[0]).toBeNull();
    expect(element.capturedPointers.size).toBe(0);

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    startDrag(element, { x: 100, y: 300 }, current);
    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    expect(onThrow).not.toHaveBeenCalled();
  });

  it('ignores non-primary pointers, second finger and repeated pointerup', () => {
    const { element, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    observer.emit([{ width: 360, height: 640 }]);
    element.dispatchEvent(pointerEvent('pointerdown', { isPrimary: false }));
    element.dispatchEvent(pointerEvent('pointerdown', { button: 2 }));

    startDrag(element, { x: 100, y: 300 }, current);
    element.dispatchEvent(
      pointerEvent('pointerdown', { pointerId: 2, isPrimary: false, ...toClient(element, { x: 50, y: 50 }) }),
    );
    element.dispatchEvent(
      pointerEvent('pointermove', { pointerId: 2, ...toClient(element, { x: 300, y: 50 }) }),
    );
    element.dispatchEvent(pointerEvent('pointerup', { pointerId: 2 }));

    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));
    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));

    expect(onThrow).toHaveBeenCalledTimes(1);
  });

  it('cancels short drags without throwing', () => {
    const { element, onThrow, observer } = createHarness();

    observer.emit([{ width: 360, height: 640 }]);
    startDrag(element, { x: 100, y: 300 }, { x: 108, y: 300 });
    element.dispatchEvent(pointerEvent('pointerup', toClient(element, { x: 108, y: 300 })));

    expect(onThrow).not.toHaveBeenCalled();
  });

  it('dispose disconnects the observer, releases capture and is idempotent', () => {
    const { element, controller, onGesture, onThrow, observer } = createHarness();
    const current = { x: 170, y: 300 };

    observer.emit([{ width: 360, height: 640 }]);
    startDrag(element, { x: 100, y: 300 }, current);

    controller.dispose();
    controller.dispose();

    expect(observer.disconnected).toBe(true);
    expect(element.capturedPointers.size).toBe(0);
    expect(onGesture.mock.lastCall?.[0]).toBeNull();

    onGesture.mockClear();
    observer.emit([{ width: 360, height: 500 }]);
    fakeWindow.dispatchEvent(new Event('resize'));
    startDrag(element, { x: 100, y: 300 }, current);
    element.dispatchEvent(pointerEvent('pointerup', toClient(element, current)));

    expect(onGesture).not.toHaveBeenCalled();
    expect(onThrow).not.toHaveBeenCalled();
  });
});
