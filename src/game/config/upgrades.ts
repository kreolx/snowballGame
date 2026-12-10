export type UpgradeId = 'power' | 'quickHands' | 'trajectory';

export interface UpgradeDefinition {
  id: UpgradeId;
  title: string;
  description: string;
  maxLevel: number;
  costs: readonly number[];
}

export interface PlayerModifiers {
  maxSpeedBonus: number;
  cooldownMultiplier: number;
  trajectoryDurationBonus: number;
}

export const UPGRADES: readonly UpgradeDefinition[] = [
  {
    id: 'power',
    title: 'Сильный бросок',
    description: 'Максимальная скорость снежка +1 м/с за уровень',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'quickHands',
    title: 'Быстрые руки',
    description: 'Подготовка снежка на 10% быстрее за уровень',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'trajectory',
    title: 'Дальний прогноз',
    description: 'Прогноз траектории на 0,6 секунды дольше за уровень',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
] as const;

export function getPlayerModifiers(
  levels: Partial<Record<UpgradeId, number>>,
): PlayerModifiers {
  const power = levels.power ?? 0;
  const quickHands = levels.quickHands ?? 0;
  const trajectory = levels.trajectory ?? 0;

  return {
    maxSpeedBonus: power,
    cooldownMultiplier: Math.max(0.7, 1 - quickHands * 0.1),
    trajectoryDurationBonus: trajectory * 0.6,
  };
}
