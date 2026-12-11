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

describe('createMissionPath count 0', () => {
  it('returns empty points and path with a reasonable height', () => {
    const layout = createMissionPath(0);

    expect(layout.width).toBe(360);
    expect(layout.height).toBeGreaterThan(0);
    expect(Number.isFinite(layout.height)).toBe(true);
    expect(layout.viewBox).toBe(`0 0 360 ${layout.height}`);
    expect(layout.points).toEqual([]);
    expect(layout.path).toBe('');
  });
});

describe('createMissionPath count 1', () => {
  it('centers the single mission vertically inside the viewBox', () => {
    const layout = createMissionPath(1);

    expect(layout.points.length).toBe(1);
    const point = layout.points[0]!;
    expect(point.x).toBe(180);
    expect(point.y).toBeGreaterThanOrEqual(Math.floor(layout.height / 2) - 1);
    expect(point.y).toBeLessThanOrEqual(layout.height);
    expect(layout.path).toBe(`M ${point.x} ${point.y}`);
    expectPointsWithinBounds(layout);
  });
});

describe('createMissionPath full mission catalog', () => {
  const layout = createMissionPath(MISSIONS.length);
  const segmentCount = MISSIONS.length - 1;

  it('produces all 32 points ordered from bottom to top with even spacing', () => {
    expect(MISSIONS).toHaveLength(32);
    expect(layout.points.length).toBe(MISSIONS.length);
    expect(layout.width).toBe(360);

    for (let i = 0; i < layout.points.length - 1; i += 1) {
      expect(layout.points[i]!.y).toBeGreaterThan(layout.points[i + 1]!.y);
      expect(layout.points[i]!.y - layout.points[i + 1]!.y).toBe(
        layout.points[0]!.y - layout.points[1]!.y,
      );
    }
    expect(layout.points[0]!.y).toBeGreaterThan(layout.height - 120);
    expect(layout.points[segmentCount]!.y).toBeLessThan(120);
  });

  it('is tall enough to scroll but not excessively huge', () => {
    expect(layout.height).toBeGreaterThan(3000);
    expect(layout.height).toBeLessThan(4000);
  });

  it('keeps every point inside the viewBox with room for round nodes', () => {
    expectPointsWithinBounds(layout);
  });

  it('winds sideways in a pronounced S shape instead of a straight line', () => {
    const xs = layout.points.map((point) => point.x);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    expect(maxX - minX).toBeGreaterThanOrEqual(150);
    expect(new Set(xs).size).toBeGreaterThan(3);

    let reversals = 0;
    let previousSign = 0;
    for (let i = 1; i < xs.length; i += 1) {
      const dx = xs[i]! - xs[i - 1]!;
      expect(Math.abs(dx)).toBeGreaterThan(0);
      const sign = Math.sign(dx);
      if (previousSign !== 0 && sign !== previousSign) {
        reversals += 1;
      }
      previousSign = sign;
    }
    expect(reversals).toBeGreaterThanOrEqual(3);
  });

  it('builds a valid SVG path that passes through every point in order', () => {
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

describe('missionPath node spacing at small viewport', () => {
  it('keeps the scaled vertical step above the node stack with headroom', () => {
    const layout = createMissionPath(12);
    const contentWidth = 276; // 320px viewport минус padding экрана
    const scale = contentWidth / layout.width;
    const nodeStackHeight = 56 + 4 + 20; // кнопка + отступ + звёзды
    const step = (layout.points[0]!.y - layout.points[1]!.y) * scale;

    expect(step).toBeGreaterThan(nodeStackHeight);
    expect(step - nodeStackHeight).toBeGreaterThanOrEqual(8);
  });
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
