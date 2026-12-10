import { describe, expect, it } from 'vitest';
import {
  REWARD_THRESHOLDS,
  calculateRewardPoints,
  isRewardPoints,
} from '../src/game/progression/Rewards';

describe('calculateRewardPoints', () => {
  it('returns 0 for any loss, including a one-point deficit', () => {
    expect(calculateRewardPoints(0, 10)).toBe(0);
    expect(calculateRewardPoints(20, 30)).toBe(0);
    expect(calculateRewardPoints(29, 30)).toBe(0);
    expect(calculateRewardPoints(0, 1000)).toBe(0);
    expect(calculateRewardPoints(Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER)).toBe(0);
  });

  it('returns 1 for a draw and a narrow win up to 29 difference', () => {
    expect(calculateRewardPoints(0, 0)).toBe(1);
    expect(calculateRewardPoints(40, 40)).toBe(1);
    expect(calculateRewardPoints(10, 0)).toBe(1);
    expect(calculateRewardPoints(29, 0)).toBe(1);
    expect(calculateRewardPoints(59, 30)).toBe(1);
    expect(calculateRewardPoints(30, 29)).toBe(1);
  });

  it('returns 2 for a confident win from 30 to 59 difference', () => {
    expect(calculateRewardPoints(30, 0)).toBe(2);
    expect(calculateRewardPoints(50, 20)).toBe(2);
    expect(calculateRewardPoints(59, 0)).toBe(2);
    expect(calculateRewardPoints(89, 30)).toBe(2);
  });

  it('returns 3 for a big win with 60 or more difference', () => {
    expect(calculateRewardPoints(60, 0)).toBe(3);
    expect(calculateRewardPoints(90, 30)).toBe(3);
    expect(calculateRewardPoints(120, 0)).toBe(3);
    expect(calculateRewardPoints(Number.MAX_SAFE_INTEGER, 0)).toBe(3);
    expect(calculateRewardPoints(Number.MAX_VALUE, 0)).toBe(3);
  });

  it('uses the exported editable thresholds', () => {
    expect(REWARD_THRESHOLDS.confidentWinDifference).toBe(30);
    expect(REWARD_THRESHOLDS.bigWinDifference).toBe(60);
    expect(calculateRewardPoints(REWARD_THRESHOLDS.confidentWinDifference - 1, 0)).toBe(1);
    expect(calculateRewardPoints(REWARD_THRESHOLDS.confidentWinDifference, 0)).toBe(2);
    expect(calculateRewardPoints(REWARD_THRESHOLDS.bigWinDifference - 1, 0)).toBe(2);
    expect(calculateRewardPoints(REWARD_THRESHOLDS.bigWinDifference, 0)).toBe(3);
  });

  it('handles fractional finite scores without crossing thresholds early', () => {
    expect(calculateRewardPoints(29.99, 0)).toBe(1);
    expect(calculateRewardPoints(59.99, 0)).toBe(2);
    expect(calculateRewardPoints(0.5, 0.5)).toBe(1);
  });

  it.each([
    [Number.NaN, 0],
    [0, Number.NaN],
    [Number.NaN, Number.NaN],
    [Number.POSITIVE_INFINITY, 0],
    [0, Number.POSITIVE_INFINITY],
    [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
    [Number.NEGATIVE_INFINITY, 0],
    [0, Number.NEGATIVE_INFINITY],
    [-1, 0],
    [0, -1],
    [-30, -60],
    [-10, -100],
  ])('returns 0 safely for invalid scores (%s, %s)', (playerScore, aiScore) => {
    expect(calculateRewardPoints(playerScore, aiScore)).toBe(0);
  });
});

describe('isRewardPoints', () => {
  it('accepts only integer rewards 0..3', () => {
    expect([0, 1, 2, 3].every(isRewardPoints)).toBe(true);

    for (const value of [-1, 4, 1.5, Number.NaN, '1', null, undefined, true, {}, []]) {
      expect(isRewardPoints(value)).toBe(false);
    }
  });
});
