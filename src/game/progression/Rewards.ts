export type RewardPoints = 0 | 1 | 2 | 3;

export const REWARD_THRESHOLDS = {
  confidentWinDifference: 30,
  bigWinDifference: 60,
} as const;

export function isRewardPoints(value: unknown): value is RewardPoints {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export function calculateRewardPoints(playerScore: number, aiScore: number): RewardPoints {
  if (!Number.isFinite(playerScore) || !Number.isFinite(aiScore)) {
    return 0;
  }
  if (playerScore < 0 || aiScore < 0) {
    return 0;
  }

  const difference = playerScore - aiScore;
  if (difference < 0) {
    return 0;
  }
  if (difference >= REWARD_THRESHOLDS.bigWinDifference) {
    return 3;
  }
  if (difference >= REWARD_THRESHOLDS.confidentWinDifference) {
    return 2;
  }
  return 1;
}
