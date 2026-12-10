import { describe, expect, it } from 'vitest';
import { getCanvasViewport, MAX_DEVICE_PIXEL_RATIO } from '../src/game/viewport';

describe('getCanvasViewport', () => {
  it('uses the available portrait size and caps excessive pixel ratio', () => {
    expect(getCanvasViewport(360, 740, 3)).toEqual({
      width: 360,
      height: 740,
      pixelRatio: MAX_DEVICE_PIXEL_RATIO,
    });
  });

  it('rounds fractional CSS dimensions', () => {
    expect(getCanvasViewport(360.4, 740.6, 1.5)).toEqual({
      width: 360,
      height: 741,
      pixelRatio: 1.5,
    });
  });

  it('prevents zero-sized render targets', () => {
    expect(getCanvasViewport(0, -100, 1)).toEqual({
      width: 1,
      height: 1,
      pixelRatio: 1,
    });
  });

  it.each([
    [Number.NaN, Number.POSITIVE_INFINITY, Number.NaN],
    [-10, Number.NaN, -2],
  ])('falls back safely for invalid input: %s, %s, %s', (width, height, ratio) => {
    const viewport = getCanvasViewport(width, height, ratio);

    expect(viewport.width).toBeGreaterThanOrEqual(1);
    expect(viewport.height).toBeGreaterThanOrEqual(1);
    expect(viewport.pixelRatio).toBe(1);
  });
});
