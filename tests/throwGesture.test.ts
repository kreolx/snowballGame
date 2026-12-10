import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/game/config/balance';
import { resolveThrowGesture } from '../src/game/input/ThrowGesture';
import type { ScreenViewport } from '../src/game/input/ThrowGesture';

const PORTRAIT_VIEWPORT: ScreenViewport = { width: 360, height: 740 };
const MAX_DRAG_PORTRAIT = 126;
const MAX_VERTICAL_PORTRAIT = 90;
const HALF_ANGLE =
  BALANCE.minAngleRadians + (BALANCE.maxAngleRadians - BALANCE.minAngleRadians) * 0.5;

describe('resolveThrowGesture', () => {
  it('depends only on start, current and viewport without hold time', () => {
    expect(resolveThrowGesture).toHaveLength(3);
  });

  it('converts a medium horizontal drag into proportional power', () => {
    const state = resolveThrowGesture(
      { x: 100, y: 300 },
      { x: 100 + MAX_DRAG_PORTRAIT / 2, y: 300 },
      PORTRAIT_VIEWPORT,
    );

    expect(state.start).toEqual({ x: 100, y: 300 });
    expect(state.current).toEqual({ x: 163, y: 300 });
    expect(state.distanceCssPx).toBe(63);
    expect(state.canThrow).toBe(true);
    expect(state.parameters.direction).toBe(1);
    expect(state.parameters.power).toBeCloseTo(0.5, 10);
    expect(state.parameters.angleRadians).toBe(BALANCE.minAngleRadians);
  });

  it('uses euclidean distance for diagonal drags', () => {
    const state = resolveThrowGesture(
      { x: 100, y: 300 },
      { x: 136, y: 252 },
      PORTRAIT_VIEWPORT,
    );

    expect(state.distanceCssPx).toBeCloseTo(60, 10);
    expect(state.parameters.power).toBeCloseTo(60 / MAX_DRAG_PORTRAIT, 10);
    expect(state.parameters.angleRadians).toBeCloseTo(
      BALANCE.minAngleRadians +
        (48 / MAX_VERTICAL_PORTRAIT) * (BALANCE.maxAngleRadians - BALANCE.minAngleRadians),
      10,
    );
    expect(state.canThrow).toBe(true);
  });

  it('rejects drags below the dead zone and allows the exact threshold', () => {
    const start = { x: 50, y: 50 };
    const threshold = BALANCE.minDragCssPx;

    expect(threshold).toBe(12);

    const tap = resolveThrowGesture(start, { x: 50, y: 50 }, PORTRAIT_VIEWPORT);
    expect(tap.canThrow).toBe(false);
    expect(tap.distanceCssPx).toBe(0);
    expect(tap.parameters.power).toBe(0);

    const insideDeadZone = resolveThrowGesture(
      start,
      { x: 50 + threshold - 0.1, y: 50 },
      PORTRAIT_VIEWPORT,
    );
    expect(insideDeadZone.canThrow).toBe(false);
    expect(insideDeadZone.parameters.power).toBeCloseTo((threshold - 0.1) / MAX_DRAG_PORTRAIT, 10);

    const atThreshold = resolveThrowGesture(
      start,
      { x: 50 + threshold, y: 50 },
      PORTRAIT_VIEWPORT,
    );
    expect(atThreshold.canThrow).toBe(true);
    expect(atThreshold.parameters.power).toBeCloseTo(threshold / MAX_DRAG_PORTRAIT, 10);
  });

  it('clamps power at the maximum drag distance', () => {
    const start = { x: 200, y: 400 };

    const atMax = resolveThrowGesture(
      start,
      { x: 200 + MAX_DRAG_PORTRAIT, y: 400 },
      PORTRAIT_VIEWPORT,
    );
    expect(atMax.parameters.power).toBe(1);
    expect(atMax.canThrow).toBe(true);

    const beyondMax = resolveThrowGesture(start, { x: 200 + 500, y: 400 }, PORTRAIT_VIEWPORT);
    expect(beyondMax.distanceCssPx).toBe(500);
    expect(beyondMax.parameters.power).toBe(1);
    expect(beyondMax.parameters.direction).toBe(1);

    const beyondMaxLeft = resolveThrowGesture(start, { x: 200 - 500, y: 400 }, PORTRAIT_VIEWPORT);
    expect(beyondMaxLeft.parameters.power).toBe(1);
    expect(beyondMaxLeft.parameters.direction).toBe(-1);
  });

  it('maps horizontal drag direction directly without inversion', () => {
    const start = { x: 180, y: 300 };

    expect(
      resolveThrowGesture(start, { x: 220, y: 300 }, PORTRAIT_VIEWPORT).parameters.direction,
    ).toBe(1);
    expect(
      resolveThrowGesture(start, { x: 140, y: 300 }, PORTRAIT_VIEWPORT).parameters.direction,
    ).toBe(-1);
    expect(
      resolveThrowGesture(start, { x: 180, y: 260 }, PORTRAIT_VIEWPORT).parameters.direction,
    ).toBe(1);
  });

  it('maps upward vertical drag to the angle range and clamps to min and max', () => {
    const start = { x: 180, y: 300 };

    const cases: Array<[number, number]> = [
      [0, BALANCE.minAngleRadians],
      [-60, BALANCE.minAngleRadians],
      [MAX_VERTICAL_PORTRAIT / 2, HALF_ANGLE],
      [MAX_VERTICAL_PORTRAIT, BALANCE.maxAngleRadians],
      [400, BALANCE.maxAngleRadians],
    ];

    for (const [dyUp, expectedAngle] of cases) {
      const state = resolveThrowGesture(
        start,
        { x: 180, y: 300 - dyUp },
        PORTRAIT_VIEWPORT,
      );
      expect(state.parameters.angleRadians).toBeCloseTo(expectedAngle, 10);
    }
  });

  it('keeps angle independent from horizontal power clamping', () => {
    const state = resolveThrowGesture(
      { x: 100, y: 400 },
      { x: 600, y: 400 - MAX_VERTICAL_PORTRAIT / 2 },
      PORTRAIT_VIEWPORT,
    );

    expect(state.parameters.power).toBe(1);
    expect(state.parameters.angleRadians).toBeCloseTo(HALF_ANGLE, 10);
  });

  it('scales drag limits with the short side of different viewports', () => {
    const landscape: ScreenViewport = { width: 800, height: 400 };
    const tallPortrait: ScreenViewport = { width: 400, height: 800 };
    const maxDrag = 0.35 * 400;
    const maxVertical = 0.25 * 400;

    for (const viewport of [landscape, tallPortrait]) {
      const halfHorizontal = resolveThrowGesture(
        { x: 0, y: 200 },
        { x: maxDrag / 2, y: 200 },
        viewport,
      );
      expect(halfHorizontal.parameters.power).toBeCloseTo(0.5, 10);

      const halfVertical = resolveThrowGesture(
        { x: 0, y: 200 },
        { x: 0, y: 200 - maxVertical / 2 },
        viewport,
      );
      expect(halfVertical.parameters.angleRadians).toBeCloseTo(HALF_ANGLE, 10);

      const fullHorizontal = resolveThrowGesture(
        { x: 0, y: 200 },
        { x: maxDrag * 2, y: 200 },
        viewport,
      );
      expect(fullHorizontal.parameters.power).toBe(1);

      const fullVertical = resolveThrowGesture(
        { x: 0, y: 200 },
        { x: 0, y: 200 - maxVertical },
        viewport,
      );
      expect(fullVertical.parameters.angleRadians).toBeCloseTo(BALANCE.maxAngleRadians, 10);
    }

    const tiny = resolveThrowGesture(
      { x: 0, y: 0 },
      { x: 12, y: -5 },
      { width: 20, height: 20 },
    );
    expect(tiny.canThrow).toBe(true);
    expect(tiny.parameters.power).toBe(1);
    expect(tiny.parameters.angleRadians).toBeCloseTo(BALANCE.maxAngleRadians, 10);
  });

  it.each([
    [{ width: 0, height: 400 }],
    [{ width: -100, height: 400 }],
    [{ width: 400, height: 0 }],
    [{ width: 400, height: -20 }],
    [{ width: Number.NaN, height: 400 }],
    [{ width: 400, height: Number.NaN }],
    [{ width: Number.POSITIVE_INFINITY, height: 400 }],
    [{ width: 400, height: Number.POSITIVE_INFINITY }],
  ])('rejects invalid viewport without producing NaN: %o', (viewport) => {
    const state = resolveThrowGesture({ x: 10, y: 200 }, { x: 110, y: 100 }, viewport);

    expect(state.canThrow).toBe(false);
    expect(state.distanceCssPx).toBeCloseTo(Math.sqrt(100 ** 2 + 100 ** 2), 10);
    expect(state.parameters.power).toBe(0);
    expect(state.parameters.angleRadians).toBe(BALANCE.minAngleRadians);
  });

  it.each([
    [
      { x: Number.NaN, y: 200 },
      { x: 110, y: 100 },
    ],
    [
      { x: 10, y: 200 },
      { x: 110, y: Number.NaN },
    ],
    [
      { x: Number.NEGATIVE_INFINITY, y: 200 },
      { x: 110, y: 100 },
    ],
    [
      { x: 10, y: 200 },
      { x: 110, y: Number.POSITIVE_INFINITY },
    ],
  ])('rejects non-finite pointer coordinates safely: %o -> %o', (start, current) => {
    const state = resolveThrowGesture(start, current, PORTRAIT_VIEWPORT);

    expect(state.canThrow).toBe(false);
    expect(state.distanceCssPx).toBe(0);
    expect(state.parameters).toEqual({
      direction: 1,
      power: 0,
      angleRadians: BALANCE.minAngleRadians,
    });
  });

  it('does not mutate inputs and returns independent point copies', () => {
    const start = Object.freeze({ x: 100, y: 300 });
    const current = Object.freeze({ x: 150, y: 250 });
    const viewport = Object.freeze({ width: 360, height: 740 });

    const first = resolveThrowGesture(start, current, viewport);
    first.start.x = 999;
    first.current.y = 999;

    const second = resolveThrowGesture(start, current, viewport);
    expect(second.start).toEqual({ x: 100, y: 300 });
    expect(second.current).toEqual({ x: 150, y: 250 });
    expect(second).not.toBe(first);
    expect(second.start).not.toBe(first.start);
  });
});
