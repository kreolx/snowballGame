import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../src/game/simulation/Random';

describe('SeededRandom', () => {
  it('produces the same sequence for the same seed', () => {
    const first = new SeededRandom(0x5f3759df);
    const second = new SeededRandom(0x5f3759df);

    const firstSequence = Array.from({ length: 32 }, () => first.next());
    const secondSequence = Array.from({ length: 32 }, () => second.next());

    expect(secondSequence).toEqual(firstSequence);
  });

  it('produces different sequences for different seeds', () => {
    const first = new SeededRandom(1);
    const second = new SeededRandom(2);

    const firstSequence = Array.from({ length: 16 }, () => first.next());
    const secondSequence = Array.from({ length: 16 }, () => second.next());

    expect(secondSequence).not.toEqual(firstSequence);
  });

  it.each([0, 1, -1, 0x5f3759df, 0xffffffff, Number.NaN, Number.POSITIVE_INFINITY])(
    'keeps next() within [0, 1) for seed %s',
    (seed) => {
      const random = new SeededRandom(seed);

      for (let index = 0; index < 1000; index += 1) {
        const value = random.next();
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    },
  );

  it('restores the sequence on reset with the same seed and switches with a new seed', () => {
    const random = new SeededRandom(42);
    const initial = Array.from({ length: 8 }, () => random.next());

    random.reset(42);
    expect(Array.from({ length: 8 }, () => random.next())).toEqual(initial);

    random.reset(43);
    expect(Array.from({ length: 8 }, () => random.next())).not.toEqual(initial);

    random.reset(42);
    expect(Array.from({ length: 8 }, () => random.next())).toEqual(initial);
  });

  it('samples range(min, max) within bounds and covers both halves of the interval', () => {
    const random = new SeededRandom(7);
    let belowMidpoint = 0;
    let aboveMidpoint = 0;

    for (let index = 0; index < 1000; index += 1) {
      const value = random.range(2.4, 3.2);
      expect(value).toBeGreaterThanOrEqual(2.4);
      expect(value).toBeLessThan(3.2);
      if (value < 2.8) {
        belowMidpoint += 1;
      } else {
        aboveMidpoint += 1;
      }
    }

    expect(belowMidpoint).toBeGreaterThan(400);
    expect(aboveMidpoint).toBeGreaterThan(400);
  });

  it('handles reversed, equal and non-finite range bounds safely', () => {
    const random = new SeededRandom(11);

    for (let index = 0; index < 100; index += 1) {
      const reversed = random.range(5, 2);
      expect(reversed).toBeGreaterThanOrEqual(2);
      expect(reversed).toBeLessThan(5);
    }

    expect(random.range(3, 3)).toBe(3);
    expect(random.range(Number.NaN, 5)).toBe(0);
    expect(random.range(1, Number.POSITIVE_INFINITY)).toBe(0);
    expect(Number.isFinite(random.next())).toBe(true);
  });

  it('has a mean close to 0.5 over a large sample', () => {
    const random = new SeededRandom(2026);
    const sampleSize = 10000;
    let sum = 0;

    for (let index = 0; index < sampleSize; index += 1) {
      sum += random.next();
    }

    expect(sum / sampleSize).toBeGreaterThan(0.48);
    expect(sum / sampleSize).toBeLessThan(0.52);
  });
});
