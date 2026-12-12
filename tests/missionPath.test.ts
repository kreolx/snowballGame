import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../src/game/config/missions';
import { createMissionPath } from '../src/ui/missionPath';
import type { MissionPathLayout } from '../src/ui/missionPath';

const NODE_RADIUS = 32;

function parseNumbers(d: string): number[] {
  return (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function expectPointsWithinBounds(layout: MissionPathLayout): void {
  for (const point of layout.points) {
    expect(Number.isFinite(point.x)).toBe(true);
    expect(Number.isFinite(point.y)).toBe(true);
    expect(point.x).toBeGreaterThanOrEqual(NODE_RADIUS);
    expect(point.x).toBeLessThanOrEqual(layout.width - NODE_RADIUS);
    expect(point.y).toBeGreaterThanOrEqual(0);
    expect(point.y).toBeLessThanOrEqual(layout.height);
  }
}

function uniqueSorted(values: readonly number[]): number[] {
  return [...new Set(values)].sort((a, b) => a - b);
}

function gaps(sortedValues: number[]): number[] {
  const result: number[] = [];
  for (let i = 1; i < sortedValues.length; i += 1) {
    result.push(sortedValues[i]! - sortedValues[i - 1]!);
  }
  return result;
}

describe('createMissionPath count 0', () => {
  it('returns empty points and path with a reasonable height', () => {
    const layout = createMissionPath(0);

    expect(layout.width).toBe(360);
    expect(Number.isFinite(layout.height)).toBe(true);
    expect(layout.height).toBeGreaterThan(0);
    expect(layout.viewBox).toBe(`0 0 360 ${layout.height}`);
    expect(layout.points).toEqual([]);
    expect(layout.path).toBe('');
  });
});

describe('createMissionPath single mission', () => {
  it('centers the mission inside the default mobile viewport', () => {
    const layout = createMissionPath(1);

    expect(layout.height).toBe(96);
    expect(layout.points[0]).toEqual({ x: 180, y: 48 });
    expect(layout.path).toBe('M 180 48');
    expectPointsWithinBounds(layout);
  });

  it('centers the mission inside an explicit wide size', () => {
    const layout = createMissionPath(1, { width: 1280, height: 600 });

    expect(layout.width).toBe(1280);
    expect(layout.height).toBe(600);
    expect(layout.points[0]).toEqual({ x: 640, y: 300 });
    expectPointsWithinBounds(layout);
  });
});

describe('createMissionPath mobile serpentine (width < 600)', () => {
  const layout = createMissionPath(MISSIONS.length);
  const points = layout.points;

  it('lays 32 missions out as 2 columns x 16 rows with height 1416 = 96 + 15*88', () => {
    expect(MISSIONS).toHaveLength(32);
    expect(layout.width).toBe(360);
    expect(layout.height).toBe(96 + 15 * 88);
    expect(uniqueSorted(points.map((point) => point.x))).toEqual([40, 320]);
    expect(uniqueSorted(points.map((point) => point.y))).toHaveLength(16);
  });

  it('starts at the bottom-left and snakes upward, alternating direction every row', () => {
    expect(points[0]).toEqual({ x: 40, y: 1368 });
    expect(points[1]).toEqual({ x: 320, y: 1368 });
    expect(points[2]).toEqual({ x: 320, y: 1280 });
    expect(points[3]).toEqual({ x: 40, y: 1280 });

    for (let row = 0; row < 16; row += 1) {
      const y = 1368 - row * 88;
      const leftToRight = row % 2 === 0;
      expect(points[row * 2]).toEqual({ x: leftToRight ? 40 : 320, y });
      expect(points[row * 2 + 1]).toEqual({ x: leftToRight ? 320 : 40, y });
    }
  });

  it('reverses horizontal direction on every row instead of a gentle sine wave', () => {
    let reversals = 0;
    let previousSign = 0;
    for (let i = 1; i < points.length; i += 1) {
      const dx = points[i]!.x - points[i - 1]!.x;
      if (dx === 0) {
        continue; // переход на соседнюю строку
      }
      const sign = Math.sign(dx);
      if (previousSign !== 0 && sign !== previousSign) {
        reversals += 1;
      }
      previousSign = sign;
    }
    expect(reversals).toBe(15);
  });

  it('spans almost the full width within the 40px side margins', () => {
    const xs = points.map((point) => point.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(layout.width - 80);
  });

  it('keeps rows at least 88px apart and every point inside the viewBox', () => {
    const ys = uniqueSorted(points.map((point) => point.y));
    for (const gap of gaps(ys)) {
      expect(gap).toBeGreaterThanOrEqual(88);
    }
    expectPointsWithinBounds(layout);
  });
});

describe('createMissionPath width below the two-column minimum (< 152)', () => {
  it('keeps the requested width and centers a single column with natural 88px steps', () => {
    const layout = createMissionPath(32, { width: 120 });

    expect(layout.width).toBe(120);
    expect(layout.height).toBe(96 + 31 * 88);
    expect(uniqueSorted(layout.points.map((point) => point.x))).toEqual([60]);

    const ys = uniqueSorted(layout.points.map((point) => point.y));
    expect(ys).toHaveLength(32);
    for (const gap of gaps(ys)) {
      expect(gap).toBe(88);
    }

    expectPointsWithinBounds(layout);

    const numbers = parseNumbers(layout.path);
    expect(numbers.length).toBeGreaterThan(0);
    for (let i = 0; i < numbers.length; i += 2) {
      expect(numbers[i]!).toBeGreaterThanOrEqual(0);
      expect(numbers[i]!).toBeLessThanOrEqual(layout.width);
      expect(numbers[i + 1]!).toBeGreaterThanOrEqual(0);
      expect(numbers[i + 1]!).toBeLessThanOrEqual(layout.height);
    }
  });

  it('still uses two columns at the 152px boundary and for normal mobile widths', () => {
    expect(
      uniqueSorted(createMissionPath(32, { width: 151 }).points.map((point) => point.x)),
    ).toHaveLength(1);
    expect(
      uniqueSorted(createMissionPath(32, { width: 152 }).points.map((point) => point.x)),
    ).toHaveLength(2);
    expect(uniqueSorted(createMissionPath(32, { width: 360 }).points.map((point) => point.x))).toEqual([
      40,
      320,
    ]);
  });
});

describe('createMissionPath wide layout (width >= 600)', () => {
  it('switches from 2 columns to at least 4 columns at the 600px breakpoint', () => {
    const narrow = createMissionPath(32, { width: 599 });
    expect(uniqueSorted(narrow.points.map((point) => point.x))).toHaveLength(2);

    const wide = createMissionPath(32, { width: 600 });
    expect(uniqueSorted(wide.points.map((point) => point.x))).toHaveLength(4);
  });

  it('uses 4 evenly spread columns and minimal row gaps when no height is given', () => {
    const layout = createMissionPath(32, { width: 1280 });

    expect(layout.width).toBe(1280);
    expect(uniqueSorted(layout.points.map((point) => point.x))).toEqual([40, 440, 840, 1240]);
    expect(layout.height).toBe(96 + 7 * 88);
    expect(uniqueSorted(layout.points.map((point) => point.y))).toHaveLength(8);
    expectPointsWithinBounds(layout);
  });

  it('adds a fifth column so 32 missions fit 1280x632 without extra height', () => {
    const layout = createMissionPath(32, { width: 1280, height: 632 });

    expect(layout.height).toBe(632);

    const xs = uniqueSorted(layout.points.map((point) => point.x));
    expect(xs).toEqual([40, 340, 640, 940, 1240]);
    for (const gap of gaps(xs)) {
      expect(gap).toBeGreaterThanOrEqual(72);
    }

    const ys = uniqueSorted(layout.points.map((point) => point.y));
    expect(ys).toHaveLength(7);
    expect(ys[0]).toBe(48);
    expect(ys[ys.length - 1]).toBe(584);
    const rowGaps = gaps(ys);
    for (const gap of rowGaps) {
      expect(gap).toBeGreaterThanOrEqual(88);
    }
    expect(Math.max(...rowGaps) - Math.min(...rowGaps)).toBeLessThanOrEqual(1.5);

    expect(layout.points[0]).toEqual({ x: 40, y: 584 });
    expect(layout.points[4]!.x).toBe(1240);
    expect(layout.points[5]!.x).toBe(1240);
    expect(layout.points[9]!.x).toBe(40);
    expect(layout.points[10]!.x).toBe(40);
    // верхняя неполная строка (2 из 5 узлов) идёт слева направо
    expect(layout.points[30]).toEqual({ x: 40, y: 48 });
    expect(layout.points[31]).toEqual({ x: 340, y: 48 });
    expectPointsWithinBounds(layout);
  });

  it('grows the height when the requested one cannot fit the missions', () => {
    const mobile = createMissionPath(32, { width: 360, height: 200 });
    expect(mobile.height).toBe(1416);
    expectPointsWithinBounds(mobile);

    const wide = createMissionPath(32, { width: 600, height: 200 });
    expect(wide.height).toBe(96 + 3 * 88);
    const xs = uniqueSorted(wide.points.map((point) => point.x));
    expect(xs).toHaveLength(8);
    for (const gap of gaps(xs)) {
      expect(gap).toBeGreaterThanOrEqual(72);
    }
    expectPointsWithinBounds(wide);
  });
});

describe('createMissionPath smooth SVG path', () => {
  const layout = createMissionPath(MISSIONS.length);
  const segmentCount = MISSIONS.length - 1;

  it('builds a smooth path through every point with all coordinates inside the viewBox', () => {
    const d = layout.path;
    expect(d.startsWith('M')).toBe(true);

    const commands = d.match(/[A-Za-z]/g) ?? [];
    expect(commands[0]).toBe('M');
    expect(commands.slice(1)).toEqual(Array(segmentCount).fill('C'));

    const numbers = parseNumbers(d);
    expect(numbers.length).toBe(2 + 6 * segmentCount);
    for (const value of numbers) {
      expect(Number.isFinite(value)).toBe(true);
    }
    for (let i = 0; i < numbers.length; i += 2) {
      expect(numbers[i]!).toBeGreaterThanOrEqual(0);
      expect(numbers[i]!).toBeLessThanOrEqual(layout.width);
      expect(numbers[i + 1]!).toBeGreaterThanOrEqual(0);
      expect(numbers[i + 1]!).toBeLessThanOrEqual(layout.height);
    }

    expect({ x: numbers[0]!, y: numbers[1]! }).toEqual(layout.points[0]);
    for (let i = 0; i < segmentCount; i += 1) {
      const endX = numbers[2 + i * 6 + 4]!;
      const endY = numbers[2 + i * 6 + 5]!;
      expect({ x: endX, y: endY }).toEqual(layout.points[i + 1]);
    }
  });
});

describe('createMissionPath options normalization', () => {
  it('keeps a valid narrow width instead of clamping it to the two-column minimum', () => {
    expect(createMissionPath(8, { width: 120 }).width).toBe(120);
    expect(createMissionPath(8, { width: 151 }).width).toBe(151);
  });

  it.each([0, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'falls back to the default 360px width when width is %s',
    (width) => {
      const layout = createMissionPath(8, { width });
      expect(layout.width).toBe(360);
    },
  );

  it.each([0, -100, Number.NaN, Number.POSITIVE_INFINITY])(
    'ignores invalid height %s and keeps the default-height layout',
    (height) => {
      const fallback = createMissionPath(8);
      const withHeight = createMissionPath(8, { width: 360, height });
      expect(withHeight.height).toBe(fallback.height);
      expect(withHeight.points).toEqual(fallback.points);
    },
  );
});

describe('createMissionPath count normalization', () => {
  it.each([
    [-5, 0],
    [-0.5, 0],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
    [Number.NEGATIVE_INFINITY, 0],
  ])('normalizes %s to %i missions', (input, expected) => {
    expect(createMissionPath(input).points.length).toBe(expected);
  });

  it('floors fractional counts', () => {
    expect(createMissionPath(2.7).points.length).toBe(2);
    expect(createMissionPath(12.9).points.length).toBe(12);
  });

  it('treats non-numeric input as zero missions', () => {
    expect(createMissionPath('twelve' as unknown as number).points.length).toBe(0);
    expect(createMissionPath(null as unknown as number).points.length).toBe(0);
    expect(createMissionPath(undefined as unknown as number).points.length).toBe(0);
  });
});
