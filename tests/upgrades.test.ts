import { describe, expect, it } from 'vitest';
import { getPlayerModifiers } from '../src/game/config/upgrades';
import { BALANCE, PLAYER_THROW_ORIGIN } from '../src/game/config/balance';
import { createThrowCommand } from '../src/game/simulation/Ballistics';
import type { ThrowParameters } from '../src/game/types';

const FULL_POWER: ThrowParameters = {
  direction: 1,
  power: 1,
  angleRadians: Math.PI / 4,
};

describe('player upgrades', () => {
  it('keeps base modifiers neutral', () => {
    expect(getPlayerModifiers({})).toEqual({
      maxSpeedBonus: 0,
      cooldownMultiplier: 1,
      trajectoryDurationBonus: 0,
    });
  });

  it('applies all three levels with a bounded cooldown', () => {
    const modifiers = getPlayerModifiers({ power: 3, quickHands: 3, trajectory: 3 });

    expect(modifiers.maxSpeedBonus).toBe(3);
    expect(modifiers.cooldownMultiplier).toBeCloseTo(0.7, 10);
    expect(modifiers.trajectoryDurationBonus).toBeCloseTo(1.8, 10);
    expect(getPlayerModifiers({ quickHands: 10 }).cooldownMultiplier).toBe(0.7);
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
