import type { UpgradeId } from './config/upgrades';

export interface MissionViewModel {
  id: string;
  title: string;
  durationSeconds: number;
  unlocked: boolean;
  bestScore: number;
  bestReward: 0 | 1 | 2 | 3;
  plays: number;
}

export interface UpgradeViewModel {
  id: UpgradeId;
  title: string;
  description: string;
  level: number;
  maxLevel: number;
  cost: number | null;
  affordable: boolean;
}

export interface DuelRewardView {
  earned: 0 | 1 | 2 | 3;
  balance: number;
  persisted: boolean;
}
