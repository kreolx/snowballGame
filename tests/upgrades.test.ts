import { describe, expect, it } from 'vitest';
import {
  getHitScore,
  getPlayerModifiers,
  getUpgradeEffectDescription,
  UPGRADES,
} from '../src/game/config/upgrades';
import type { PlayerModifiers, UpgradeId } from '../src/game/config/upgrades';
import { BALANCE, PLAYER_THROW_ORIGIN } from '../src/game/config/balance';
import { createThrowCommand } from '../src/game/simulation/Ballistics';
import type { HitZoneKind, Participant, ThrowParameters } from '../src/game/types';

const FULL_POWER: ThrowParameters = {
  direction: 1,
  power: 1,
  angleRadians: Math.PI / 4,
};

const ALL_IDS: readonly UpgradeId[] = [
  'power',
  'quickHands',
  'trajectory',
  'warmHat',
  'grandmaScarf',
  'woolSocks',
  'snowballMaker',
  'radioMayak',
  'hitCassette',
  'thermosCocoa',
];

const ZONES: readonly HitZoneKind[] = ['head', 'body', 'legs'];
const OWNERS: readonly Participant[] = ['player', 'ai'];
const LEVELS = [0, 1, 2, 3] as const;

function neutralModifiers(): PlayerModifiers {
  return {
    maxSpeedBonus: 0,
    cooldownMultiplier: 1,
    trajectoryDurationBonus: 0,
    snowballRadiusBonus: 0,
    aiIntervalMultiplier: 1,
    aiAimErrorMultiplier: 1,
    playerScoreBonusByZone: { head: 0, body: 0, legs: 0 },
    opponentScoreReductionByZone: { head: 0, body: 0, legs: 0 },
  };
}

function modifierAt(id: UpgradeId, level: number): PlayerModifiers {
  return getPlayerModifiers({ [id]: level });
}

function expectLevelValues(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((expectedValue, index) => {
    expect(actual[index] as number).toBeCloseTo(expectedValue, 10);
  });
}

describe('upgrade catalog', () => {
  it('contains exactly ten unique ids with shared pricing', () => {
    const ids = UPGRADES.map((upgrade) => upgrade.id);
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    expect([...ids].sort()).toEqual([...ALL_IDS].sort());
    for (const upgrade of UPGRADES) {
      expect(upgrade.maxLevel).toBe(3);
      expect(upgrade.costs).toEqual([3, 6, 10]);
      expect(upgrade.title.length).toBeGreaterThan(0);
      expect(upgrade.description.length).toBeGreaterThan(0);
    }
  });

  it('keeps the legacy power id so old saves stay valid', () => {
    expect(UPGRADES.find((upgrade) => upgrade.id === 'power')).toBeDefined();
  });

  it('keeps the legacy quickHands and trajectory ids with unchanged formulas', () => {
    for (const id of ['quickHands', 'trajectory'] as const) {
      expect(UPGRADES.find((upgrade) => upgrade.id === id)).toBeDefined();
    }
    expect(getPlayerModifiers({ quickHands: 1 }).cooldownMultiplier).toBeCloseTo(0.9, 10);
    expect(getPlayerModifiers({ trajectory: 1 }).trajectoryDurationBonus).toBeCloseTo(0.6, 10);
  });
});

describe('player upgrades', () => {
  it('keeps base modifiers neutral across every field', () => {
    expect(getPlayerModifiers({})).toEqual(neutralModifiers());
  });

  it('adds maximum throw speed per power level', () => {
    expect(LEVELS.map((level) => modifierAt('power', level).maxSpeedBonus)).toEqual([0, 1, 2, 3]);
  });

  it('speeds up snowball preparation per quickHands level with a bounded cooldown', () => {
    const multipliers = LEVELS.map((level) => modifierAt('quickHands', level).cooldownMultiplier);
    expectLevelValues(multipliers, [1, 0.9, 0.8, 0.7]);
    expect(getPlayerModifiers({ quickHands: 10 }).cooldownMultiplier).toBe(0.7);
  });

  it('extends the trajectory preview per trajectory level', () => {
    const bonuses = LEVELS.map((level) => modifierAt('trajectory', level).trajectoryDurationBonus);
    expectLevelValues(bonuses, [0, 0.6, 1.2, 1.8]);
  });

  it('shrinks opponent zone scores per defensive level', () => {
    const reductions = LEVELS.map(
      (level) =>
        modifierAt('warmHat', level).opponentScoreReductionByZone,
    );
    expect(reductions).toEqual([
      { head: 0, body: 0, legs: 0 },
      { head: 3, body: 0, legs: 0 },
      { head: 6, body: 0, legs: 0 },
      { head: 9, body: 0, legs: 0 },
    ]);
    expect(LEVELS.map((level) => modifierAt('grandmaScarf', level).opponentScoreReductionByZone.body)).toEqual([
      0, 2, 4, 6,
    ]);
    expect(LEVELS.map((level) => modifierAt('woolSocks', level).opponentScoreReductionByZone.legs)).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it('grows snowball radius per snowballMaker level', () => {
    const bonuses = LEVELS.map((level) => modifierAt('snowballMaker', level).snowballRadiusBonus);
    expectLevelValues(bonuses, [0, 0.04, 0.08, 0.12]);
  });

  it('slows and scatters the opponent per radioMayak and hitCassette level', () => {
    const intervals = LEVELS.map((level) => modifierAt('radioMayak', level).aiIntervalMultiplier);
    expectLevelValues(intervals, [1, 1.08, 1.16, 1.24]);
    const errors = LEVELS.map((level) => modifierAt('hitCassette', level).aiAimErrorMultiplier);
    expectLevelValues(errors, [1, 1.1, 1.2, 1.3]);
  });

  it('raises only the player body score per thermosCocoa level', () => {
    expect(LEVELS.map((level) => modifierAt('thermosCocoa', level).playerScoreBonusByZone)).toEqual([
      { head: 0, body: 0, legs: 0 },
      { head: 0, body: 2, legs: 0 },
      { head: 0, body: 4, legs: 0 },
      { head: 0, body: 6, legs: 0 },
    ]);
  });

  it('clamps and floors levels and treats junk values as zero', () => {
    expect(getPlayerModifiers({ power: -2 }).maxSpeedBonus).toBe(0);
    expect(getPlayerModifiers({ power: 99 }).maxSpeedBonus).toBe(3);
    expect(getPlayerModifiers({ power: 2.9 }).maxSpeedBonus).toBe(2);
    expect(getPlayerModifiers({ power: Number.NaN }).maxSpeedBonus).toBe(0);
    expect(getPlayerModifiers({ power: Number.POSITIVE_INFINITY }).maxSpeedBonus).toBe(0);
    expect(getPlayerModifiers({ power: Number.NEGATIVE_INFINITY }).maxSpeedBonus).toBe(0);
    expect(getPlayerModifiers({ power: '3' as unknown as number }).maxSpeedBonus).toBe(0);
    expect(
      getPlayerModifiers({ power: undefined } as unknown as Partial<Record<UpgradeId, number>>)
        .maxSpeedBonus,
    ).toBe(0);
    expect(getPlayerModifiers({ thermosCocoa: 99 }).playerScoreBonusByZone.body).toBe(6);
    expect(getPlayerModifiers({ warmHat: -1 }).opponentScoreReductionByZone.head).toBe(0);
  });

  it('increases only the player maximum speed when the power upgrade is present', () => {
    const base = createThrowCommand(PLAYER_THROW_ORIGIN, FULL_POWER);
    const upgraded = createThrowCommand(PLAYER_THROW_ORIGIN, FULL_POWER, 3);

    expect(Math.hypot(base.velocity.x, base.velocity.y)).toBeCloseTo(BALANCE.maxSpeed, 10);
    expect(Math.hypot(upgraded.velocity.x, upgraded.velocity.y)).toBeCloseTo(
      BALANCE.maxSpeed + 3,
      10,
    );
  });

  it('keeps the default throw unchanged and sanitizes invalid bonuses', () => {
    const base = createThrowCommand(PLAYER_THROW_ORIGIN, FULL_POWER);

    expect(createThrowCommand(PLAYER_THROW_ORIGIN, FULL_POWER, -5)).toEqual(base);
    expect(createThrowCommand(PLAYER_THROW_ORIGIN, FULL_POWER, Number.NaN)).toEqual(base);
  });
});

describe('getHitScore', () => {
  it('returns the base zone scores for both participants without modifiers', () => {
    for (const owner of OWNERS) {
      for (const zone of ZONES) {
        expect(getHitScore(owner, zone, neutralModifiers())).toBe(BALANCE.scoreByZone[zone]);
      }
    }
  });

  it('applies the thermosCocoa bonus only to the player body', () => {
    const modifiers = getPlayerModifiers({ thermosCocoa: 2 });

    expect(getHitScore('player', 'body', modifiers)).toBe(24);
    expect(getHitScore('ai', 'body', modifiers)).toBe(20);
    expect(getHitScore('player', 'head', modifiers)).toBe(30);
    expect(getHitScore('player', 'legs', modifiers)).toBe(10);
  });

  it('applies defensive reductions only to the opponent hits', () => {
    const modifiers = getPlayerModifiers({ warmHat: 1, grandmaScarf: 1, woolSocks: 1 });

    expect(getHitScore('ai', 'head', modifiers)).toBe(27);
    expect(getHitScore('ai', 'body', modifiers)).toBe(18);
    expect(getHitScore('ai', 'legs', modifiers)).toBe(9);
    expect(getHitScore('player', 'head', modifiers)).toBe(30);
    expect(getHitScore('player', 'body', modifiers)).toBe(20);
    expect(getHitScore('player', 'legs', modifiers)).toBe(10);
  });

  it('covers every participant and zone combination', () => {
    const modifiers = getPlayerModifiers({ thermosCocoa: 3, warmHat: 3, grandmaScarf: 3, woolSocks: 3 });

    expect(getHitScore('player', 'head', modifiers)).toBe(30);
    expect(getHitScore('player', 'body', modifiers)).toBe(26);
    expect(getHitScore('player', 'legs', modifiers)).toBe(10);
    expect(getHitScore('ai', 'head', modifiers)).toBe(21);
    expect(getHitScore('ai', 'body', modifiers)).toBe(14);
    expect(getHitScore('ai', 'legs', modifiers)).toBe(7);
  });

  it('never goes below zero and always returns an integer', () => {
    const crushed: PlayerModifiers = {
      ...neutralModifiers(),
      opponentScoreReductionByZone: { head: 100, body: 0, legs: 0 },
    };
    expect(getHitScore('ai', 'head', crushed)).toBe(0);

    const fractional: PlayerModifiers = {
      ...neutralModifiers(),
      playerScoreBonusByZone: { head: 0, body: 0.6, legs: 0 },
    };
    expect(getHitScore('player', 'body', fractional)).toBe(21);

    const fractionalDown: PlayerModifiers = {
      ...neutralModifiers(),
      opponentScoreReductionByZone: { head: 0, body: 0, legs: 0.4 },
    };
    expect(getHitScore('ai', 'legs', fractionalDown)).toBe(10);
  });
});

describe('getUpgradeEffectDescription', () => {
  const EXPECTED_DESCRIPTIONS: Record<UpgradeId, readonly string[]> = {
    power: [
      'Максимальная скорость снежка: 16 м/с',
      'Максимальная скорость снежка: 17 м/с',
      'Максимальная скорость снежка: 18 м/с',
      'Максимальная скорость снежка: 19 м/с',
    ],
    quickHands: [
      'Подготовка снежка: 1,2 с',
      'Подготовка снежка: 1,08 с',
      'Подготовка снежка: 0,96 с',
      'Подготовка снежка: 0,84 с',
    ],
    trajectory: [
      'Прогноз траектории: 2,4 с',
      'Прогноз траектории: 3 с',
      'Прогноз траектории: 3,6 с',
      'Прогноз траектории: 4,2 с',
    ],
    warmHat: [
      'Попадания соперника в голову: 30 очков',
      'Попадания соперника в голову: 27 очков',
      'Попадания соперника в голову: 24 очка',
      'Попадания соперника в голову: 21 очко',
    ],
    grandmaScarf: [
      'Попадания соперника в корпус: 20 очков',
      'Попадания соперника в корпус: 18 очков',
      'Попадания соперника в корпус: 16 очков',
      'Попадания соперника в корпус: 14 очков',
    ],
    woolSocks: [
      'Попадания соперника в ноги: 10 очков',
      'Попадания соперника в ноги: 9 очков',
      'Попадания соперника в ноги: 8 очков',
      'Попадания соперника в ноги: 7 очков',
    ],
    snowballMaker: [
      'Радиус снежка: 14 см',
      'Радиус снежка: 18 см',
      'Радиус снежка: 22 см',
      'Радиус снежка: 26 см',
    ],
    radioMayak: [
      'Интервалы между бросками соперника: ×1',
      'Интервалы между бросками соперника: ×1,08',
      'Интервалы между бросками соперника: ×1,16',
      'Интервалы между бросками соперника: ×1,24',
    ],
    hitCassette: [
      'Разброс прицеливания соперника: ×1',
      'Разброс прицеливания соперника: ×1,1',
      'Разброс прицеливания соперника: ×1,2',
      'Разброс прицеливания соперника: ×1,3',
    ],
    thermosCocoa: [
      'Ваши попадания в корпус: 20 очков',
      'Ваши попадания в корпус: 22 очка',
      'Ваши попадания в корпус: 24 очка',
      'Ваши попадания в корпус: 26 очков',
    ],
  };

  it('describes the factual effect at every level without ui prefixes', () => {
    for (const id of ALL_IDS) {
      LEVELS.forEach((level, index) => {
        const description = getUpgradeEffectDescription(id, level);
        expect(description).toBe(EXPECTED_DESCRIPTIONS[id][index]);
        expect(description).not.toContain('Сейчас');
        expect(description).not.toContain('Следующий');
        expect(description).not.toContain('После покупки');
      });
    }
  });

  it('keeps current and next level descriptions numerically consistent with the modifiers', () => {
    for (const id of ALL_IDS) {
      for (const level of [0, 1, 2]) {
        const current = getUpgradeEffectDescription(id, level);
        const next = getUpgradeEffectDescription(id, level + 1);
        expect(current).not.toBe(next);
      }
    }

    const powerModifiers = getPlayerModifiers({ power: 2 });
    expect(getUpgradeEffectDescription('power', 2)).toContain(
      String(BALANCE.maxSpeed + powerModifiers.maxSpeedBonus),
    );

    const quickHandsModifiers = getPlayerModifiers({ quickHands: 1 });
    expect(getUpgradeEffectDescription('quickHands', 1)).toContain(
      (BALANCE.throwCooldownSeconds * quickHandsModifiers.cooldownMultiplier)
        .toFixed(2)
        .replace('.', ','),
    );

    const trajectoryModifiers = getPlayerModifiers({ trajectory: 1 });
    expect(getUpgradeEffectDescription('trajectory', 1)).toContain(
      (BALANCE.trajectoryDurationSeconds + trajectoryModifiers.trajectoryDurationBonus)
        .toFixed(1)
        .replace(/0+$/, '')
        .replace(/\.$/, '')
        .replace('.', ','),
    );

    const warmHatModifiers = getPlayerModifiers({ warmHat: 1 });
    expect(getUpgradeEffectDescription('warmHat', 1)).toContain(
      String(BALANCE.scoreByZone.head - warmHatModifiers.opponentScoreReductionByZone.head),
    );

    const thermosModifiers = getPlayerModifiers({ thermosCocoa: 1 });
    expect(getUpgradeEffectDescription('thermosCocoa', 1)).toContain(
      String(BALANCE.scoreByZone.body + thermosModifiers.playerScoreBonusByZone.body),
    );

    const snowballModifiers = getPlayerModifiers({ snowballMaker: 1 });
    expect(getUpgradeEffectDescription('snowballMaker', 1)).toContain(
      String(
        Math.round((BALANCE.snowballRadius + snowballModifiers.snowballRadiusBonus) * 100),
      ),
    );

    const radioModifiers = getPlayerModifiers({ radioMayak: 1 });
    expect(getUpgradeEffectDescription('radioMayak', 1)).toContain(
      radioModifiers.aiIntervalMultiplier.toFixed(2).replace('.', ','),
    );

    const cassetteModifiers = getPlayerModifiers({ hitCassette: 1 });
    expect(getUpgradeEffectDescription('hitCassette', 1)).toContain(
      cassetteModifiers.aiAimErrorMultiplier.toFixed(2).replace(/0+$/, '').replace('.', ','),
    );
  });

  it('sanitizes invalid levels the same way as the modifiers', () => {
    expect(getUpgradeEffectDescription('power', 99)).toBe(getUpgradeEffectDescription('power', 3));
    expect(getUpgradeEffectDescription('power', -1)).toBe(getUpgradeEffectDescription('power', 0));
    expect(getUpgradeEffectDescription('power', Number.NaN)).toBe(
      getUpgradeEffectDescription('power', 0),
    );
    expect(getUpgradeEffectDescription('warmHat', 2.9)).toBe(
      getUpgradeEffectDescription('warmHat', 2),
    );
  });
});
