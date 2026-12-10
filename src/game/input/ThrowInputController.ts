import type { ScreenPoint, ThrowParameters } from '../types';
import { resolveThrowGesture } from './ThrowGesture';
import type { GestureState, ScreenViewport } from './ThrowGesture';

export interface ThrowInputEvents {
  onGesture(state: GestureState | null): void;
  onThrow(parameters: ThrowParameters): void;
}

const RESIZE_THRESHOLD_CSS_PX = 1;

export class ThrowInputController {
  private readonly element: HTMLElement;
  private readonly events: ThrowInputEvents;
  private readonly resizeObserver?: ResizeObserver;

  private enabled = true;
  private disposed = false;
  private activePointerId: number | null = null;
  private startPoint: ScreenPoint | null = null;
  private lastObservedSize: ScreenViewport | null = null;

  constructor(element: HTMLElement, events: ThrowInputEvents) {
    this.element = element;
    this.events = events;

    this.element.addEventListener('pointerdown', this.handlePointerDown);
    this.element.addEventListener('pointermove', this.handlePointerMove);
    this.element.addEventListener('pointerup', this.handlePointerUp);
    this.element.addEventListener('pointercancel', this.handlePointerCancel);
    this.element.addEventListener('lostpointercapture', this.handleLostPointerCapture);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResizeObserver);
      this.resizeObserver.observe(this.element);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.handleWindowBlur);
      window.addEventListener('resize', this.handleWindowResize);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }

    this.enabled = enabled;
    if (!enabled) {
      this.cancelActiveGesture();
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.enabled = false;
    this.cancelActiveGesture();
    this.lastObservedSize = null;

    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    this.element.removeEventListener('pointermove', this.handlePointerMove);
    this.element.removeEventListener('pointerup', this.handlePointerUp);
    this.element.removeEventListener('pointercancel', this.handlePointerCancel);
    this.element.removeEventListener('lostpointercapture', this.handleLostPointerCapture);
    this.resizeObserver?.disconnect();

    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.handleWindowBlur);
      window.removeEventListener('resize', this.handleWindowResize);
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.disposed || !this.enabled || this.activePointerId !== null) {
      return;
    }

    if (!event.isPrimary || event.button !== 0) {
      return;
    }

    const startPoint = this.toLocalPoint(event);
    this.activePointerId = event.pointerId;
    this.startPoint = startPoint;
    if (this.lastObservedSize === null) {
      this.lastObservedSize = this.getViewport();
    }
    this.capturePointer(event.pointerId);
    this.events.onGesture(resolveThrowGesture(startPoint, startPoint, this.getViewport()));
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (
      this.disposed ||
      !this.enabled ||
      event.pointerId !== this.activePointerId ||
      this.startPoint === null
    ) {
      return;
    }

    this.events.onGesture(
      resolveThrowGesture(this.startPoint, this.toLocalPoint(event), this.getViewport()),
    );
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (this.disposed || event.pointerId !== this.activePointerId) {
      return;
    }

    const state =
      this.startPoint === null
        ? null
        : resolveThrowGesture(this.startPoint, this.toLocalPoint(event), this.getViewport());

    this.resetActivePointer();
    this.events.onGesture(null);

    if (state?.canThrow && this.enabled && !this.disposed) {
      this.events.onThrow(state.parameters);
    }
  };

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.activePointerId) {
      this.cancelActiveGesture();
    }
  };

  private readonly handleLostPointerCapture = (event: PointerEvent): void => {
    if (event.pointerId === this.activePointerId) {
      this.cancelActiveGesture();
    }
  };

  private readonly handleWindowBlur = (): void => {
    this.cancelActiveGesture();
  };

  private readonly handleWindowResize = (): void => {
    this.cancelActiveGesture();
  };

  private readonly handleResizeObserver = (entries: ResizeObserverEntry[]): void => {
    if (this.disposed) {
      return;
    }

    for (const entry of entries) {
      if (entry.target && entry.target !== this.element) {
        continue;
      }

      const nextSize: ScreenViewport = {
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      };
      const previousSize = this.lastObservedSize;
      this.lastObservedSize = nextSize;

      if (previousSize === null || !this.hasSizeChanged(previousSize, nextSize)) {
        continue;
      }

      this.cancelActiveGesture();
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.cancelActiveGesture();
    }
  };

  private hasSizeChanged(previous: ScreenViewport, next: ScreenViewport): boolean {
    if (!Number.isFinite(next.width) || !Number.isFinite(next.height)) {
      return true;
    }

    return (
      Math.abs(next.width - previous.width) > RESIZE_THRESHOLD_CSS_PX ||
      Math.abs(next.height - previous.height) > RESIZE_THRESHOLD_CSS_PX
    );
  }

  private toLocalPoint(event: PointerEvent): ScreenPoint {
    const rect = this.element.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  private getViewport(): ScreenViewport {
    const rect = this.element.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
    };
  }

  private capturePointer(pointerId: number): void {
    if (typeof this.element.setPointerCapture !== 'function') {
      return;
    }

    try {
      this.element.setPointerCapture(pointerId);
    } catch {
      // Synthetic or already released pointers cannot always be captured.
    }
  }

  private resetActivePointer(): void {
    const pointerId = this.activePointerId;
    this.activePointerId = null;
    this.startPoint = null;

    if (pointerId === null || typeof this.element.releasePointerCapture !== 'function') {
      return;
    }

    try {
      if (
        typeof this.element.hasPointerCapture !== 'function' ||
        this.element.hasPointerCapture(pointerId)
      ) {
        this.element.releasePointerCapture(pointerId);
      }
    } catch {
      // The browser may have already released capture for this pointer.
    }
  }

  private cancelActiveGesture(): void {
    if (this.activePointerId === null) {
      return;
    }

    this.resetActivePointer();
    this.events.onGesture(null);
  }
}
