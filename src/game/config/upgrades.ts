import { BALANCE } from './balance';
import type { HitZoneKind, Participant } from '../types';

export type UpgradeId =
  | 'power'
  | 'quickHands'
  | 'trajectory'
  | 'warmHat'
  | 'grandmaScarf'
  | 'woolSocks'
  | 'snowballMaker'
  | 'radioMayak'
  | 'hitCassette'
  | 'thermosCocoa';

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
  snowballRadiusBonus: number;
  aiIntervalMultiplier: number;
  aiAimErrorMultiplier: number;
  playerScoreBonusByZone: Record<HitZoneKind, number>;
  opponentScoreReductionByZone: Record<HitZoneKind, number>;
}

const UPGRADE_MAX_LEVEL = 3;

export const UPGRADES: readonly UpgradeDefinition[] = [
  {
    id: 'power',
    title: 'Свитер с оленями',
    description:
      'Олени на груди бодаются от радости и подбрасывают снежок сильнее: максимальная скорость +1 м/с за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'quickHands',
    title: 'Кожаные перчатки',
    description:
      'Прощай, мокрая варежка на батарее! Руки сухие и проворные: подготовка снежка на 10% быстрее за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'trajectory',
    title: 'Дедушкин бинокль',
    description:
      'Дедушкин бинокль видит дальше всех на районе: прогноз траектории длиннее на 0,6 с за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'warmHat',
    title: 'Тёплая шапка',
    description:
      'Голова в тепле — голова в облаке: соперник получает на 3 очка меньше за попадание в голову за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'grandmaScarf',
    title: 'Бабушкин шарф',
    description:
      'Связан с любовью и тремя клубками пряжи: соперник получает на 2 очка меньше за попадание в корпус за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'woolSocks',
    title: 'Шерстяные носки',
    description:
      'Бабушка связала, мама одобрила: соперник получает на 1 очко меньше за попадание в ноги за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'snowballMaker',
    title: 'Снежколеп из 90-х',
    description: 'Легенда дворов выдаёт идеальные снежки: радиус снежка +4 см за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'radioMayak',
    title: 'Радио «Маяк»',
    description:
      'Соперник заслушался позывных и бросает реже: интервалы между его бросками +8% за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'hitCassette',
    title: 'Кассета «Зимние хиты»',
    description:
      'Плёнку перемотали карандашом — прицел поехал: разброс прицеливания соперника +10% за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
  {
    id: 'thermosCocoa',
    title: 'Термос с какао',
    description:
      'Глоток тёплого какао — и дворовая лига аплодирует: ваши попадания в корпус приносят на 2 очка больше за уровень.',
    maxLevel: 3,
    costs: [3, 6, 10],
  },
] as const;

function sanitizeUpgradeLevel(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.min(UPGRADE_MAX_LEVEL, Math.max(0, Math.floor(value)));
}

export function getPlayerModifiers(
  levels: Partial<Record<UpgradeId, number>>,
): PlayerModifiers {
  const power = sanitizeUpgradeLevel(levels.power);
  const quickHands = sanitizeUpgradeLevel(levels.quickHands);
  const trajectory = sanitizeUpgradeLevel(levels.trajectory);
  const warmHat = sanitizeUpgradeLevel(levels.warmHat);
  const grandmaScarf = sanitizeUpgradeLevel(levels.grandmaScarf);
  const woolSocks = sanitizeUpgradeLevel(levels.woolSocks);
  const snowballMaker = sanitizeUpgradeLevel(levels.snowballMaker);
  const radioMayak = sanitizeUpgradeLevel(levels.radioMayak);
  const hitCassette = sanitizeUpgradeLevel(levels.hitCassette);
  const thermosCocoa = sanitizeUpgradeLevel(levels.thermosCocoa);

  return {
    maxSpeedBonus: power,
    cooldownMultiplier: Math.max(0.7, 1 - quickHands * 0.1),
    trajectoryDurationBonus: trajectory * 0.6,
    snowballRadiusBonus: snowballMaker * 0.04,
    aiIntervalMultiplier: 1 + radioMayak * 0.08,
    aiAimErrorMultiplier: 1 + hitCassette * 0.1,
    playerScoreBonusByZone: {
      head: 0,
      body: thermosCocoa * 2,
      legs: 0,
    },
    opponentScoreReductionByZone: {
      head: warmHat * 3,
      body: grandmaScarf * 2,
      legs: woolSocks,
    },
  };
}

export function getHitScore(
  owner: Participant,
  kind: HitZoneKind,
  modifiers: PlayerModifiers,
): number {
  const delta =
    owner === 'player'
      ? (modifiers.playerScoreBonusByZone[kind] ?? 0)
      : -(modifiers.opponentScoreReductionByZone[kind] ?? 0);
  const score = BALANCE.scoreByZone[kind] + (Number.isFinite(delta) ? delta : 0);
  return Math.max(0, Math.round(score));
}

function formatDecimal(value: number, fractionDigits: number): string {
  return value
    .toFixed(fractionDigits)
    .replace(/0+$/, '')
    .replace(/\.$/, '')
    .replace('.', ',');
}

function formatPoints(count: number): string {
  const tens = Math.abs(count) % 100;
  const ones = tens % 10;
  if (tens >= 11 && tens <= 19) {
    return `${count} очков`;
  }
  if (ones === 1) {
    return `${count} очко`;
  }
  if (ones >= 2 && ones <= 4) {
    return `${count} очка`;
  }
  return `${count} очков`;
}

export function getUpgradeEffectDescription(id: UpgradeId, level: number): string {
  const modifiers = getPlayerModifiers({ [id]: sanitizeUpgradeLevel(level) });

  switch (id) {
    case 'power':
      return `Максимальная скорость снежка: ${formatDecimal(
        BALANCE.maxSpeed + modifiers.maxSpeedBonus,
        2,
      )} м/с`;
    case 'quickHands':
      return `Подготовка снежка: ${formatDecimal(
        BALANCE.throwCooldownSeconds * modifiers.cooldownMultiplier,
        2,
      )} с`;
    case 'trajectory':
      return `Прогноз траектории: ${formatDecimal(
        BALANCE.trajectoryDurationSeconds + modifiers.trajectoryDurationBonus,
        2,
      )} с`;
    case 'warmHat':
      return `Попадания соперника в голову: ${formatPoints(
        getHitScore('ai', 'head', modifiers),
      )}`;
    case 'grandmaScarf':
      return `Попадания соперника в корпус: ${formatPoints(
        getHitScore('ai', 'body', modifiers),
      )}`;
    case 'woolSocks':
      return `Попадания соперника в ноги: ${formatPoints(
        getHitScore('ai', 'legs', modifiers),
      )}`;
    case 'snowballMaker':
      return `Радиус снежка: ${formatDecimal(
        (BALANCE.snowballRadius + modifiers.snowballRadiusBonus) * 100,
        2,
      )} см`;
    case 'radioMayak':
      return `Интервалы между бросками соперника: ×${formatDecimal(
        modifiers.aiIntervalMultiplier,
        2,
      )}`;
    case 'hitCassette':
      return `Разброс прицеливания соперника: ×${formatDecimal(
        modifiers.aiAimErrorMultiplier,
        2,
      )}`;
    case 'thermosCocoa':
      return `Ваши попадания в корпус: ${formatPoints(
        getHitScore('player', 'body', modifiers),
      )}`;
  }
}
