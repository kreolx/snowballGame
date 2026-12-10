import { describe, expect, it } from 'vitest';
import { BALANCE, PLAYER_THROW_ORIGIN } from '../src/game/config/balance';
import {
  createThrowCommand,
  positionAt,
  sampleTrajectory,
  velocityAt,
} from '../src/game/simulation/Ballistics';
import type { Vec3 } from '../src/game/types';

const GRAVITY: Vec3 = { x: 0, y: -BALANCE.gravity, z: 0 };

describe('positionAt and velocityAt', () => {
  it('evaluates the analytic position and velocity formulas in 3D', () => {
    const origin: Vec3 = { x: 1, y: 2, z: 0.5 };
    const initialVelocity: Vec3 = { x: 3, y: 4, z: -1 };
    const acceleration: Vec3 = { x: 0, y: -10, z: 2 };

    expect(positionAt(origin, initialVelocity, acceleration, 0)).toEqual(origin);
    expect(positionAt(origin, initialVelocity, acceleration, 2)).toEqual({
      x: 7,
      y: -10,
      z: 2.5,
    });
    expect(velocityAt(initialVelocity, acceleration, 0)).toEqual(initialVelocity);
    expect(velocityAt(initialVelocity, acceleration, 2)).toEqual({
      x: 3,
      y: -16,
      z: 3,
    });
  });

  it('clamps negative and non-finite time to zero without mutating inputs', () => {
    const origin: Vec3 = { x: -4.35, y: 2.55, z: 0 };
    const initialVelocity: Vec3 = { x: 8, y: 6, z: 0 };
    const originSnapshot = { ...origin };
    const velocitySnapshot = { ...initialVelocity };

    expect(positionAt(origin, initialVelocity, GRAVITY, -1)).toEqual(origin);
    expect(positionAt(origin, initialVelocity, GRAVITY, Number.NaN)).toEqual(origin);
    expect(velocityAt(initialVelocity, GRAVITY, Number.NEGATIVE_INFINITY)).toEqual(initialVelocity);
    expect(origin).toEqual(originSnapshot);
    expect(initialVelocity).toEqual(velocitySnapshot);
  });

  it('falls back safely for non-finite vector components', () => {
    const position = positionAt(
      { x: Number.NaN, y: 1, z: 0 },
      { x: 2, y: Number.POSITIVE_INFINITY, z: 0 },
      { x: 0, y: -10, z: Number.NaN },
      1,
    );

    expect(position).toEqual({ x: 2, y: -4, z: 0 });
  });
});

describe('createThrowCommand', () => {
  it('maps zero power and minimum angle to the balance lower bounds', () => {
    const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
      direction: 1,
      power: 0,
      angleRadians: BALANCE.minAngleRadians,
    });
    const speed = Math.hypot(command.velocity.x, command.velocity.y, command.velocity.z);

    expect(speed).toBeCloseTo(BALANCE.minSpeed, 10);
    expect(command.velocity.x).toBeCloseTo(BALANCE.minSpeed * Math.cos(BALANCE.minAngleRadians), 10);
    expect(command.velocity.y).toBeCloseTo(BALANCE.minSpeed * Math.sin(BALANCE.minAngleRadians), 10);
    expect(command.velocity.z).toBe(0);
    expect(command.origin).toEqual(PLAYER_THROW_ORIGIN);
  });

  it('maps full power, maximum angle and left direction to the balance upper bounds', () => {
    const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
      direction: -1,
      power: 1,
      angleRadians: BALANCE.maxAngleRadians,
    });
    const speed = Math.hypot(command.velocity.x, command.velocity.y, command.velocity.z);

    expect(speed).toBeCloseTo(BALANCE.maxSpeed, 10);
    expect(command.velocity.x).toBeCloseTo(-BALANCE.maxSpeed * Math.cos(BALANCE.maxAngleRadians), 10);
    expect(command.velocity.y).toBeCloseTo(BALANCE.maxSpeed * Math.sin(BALANCE.maxAngleRadians), 10);
    expect(command.velocity.z).toBe(0);
  });

  it('interpolates speed linearly for intermediate power', () => {
    const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
      direction: 1,
      power: 0.5,
      angleRadians: Math.PI / 6,
    });
    const expectedSpeed = (BALANCE.minSpeed + BALANCE.maxSpeed) / 2;

    expect(Math.hypot(command.velocity.x, command.velocity.y)).toBeCloseTo(expectedSpeed, 10);
    expect(command.velocity.x).toBeCloseTo(expectedSpeed * Math.cos(Math.PI / 6), 10);
    expect(command.velocity.y).toBeCloseTo(expectedSpeed * Math.sin(Math.PI / 6), 10);
  });

  it.each([
    [-0.5, BALANCE.minSpeed],
    [1.5, BALANCE.maxSpeed],
    [Number.NaN, BALANCE.minSpeed],
  ])('clamps power %s to the valid speed %s', (power, expectedSpeed) => {
    const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
      direction: 1,
      power,
      angleRadians: 0.5,
    });

    expect(Math.hypot(command.velocity.x, command.velocity.y)).toBeCloseTo(expectedSpeed, 10);
  });

  it.each([
    [0, BALANCE.minAngleRadians],
    [-0.5, BALANCE.minAngleRadians],
    [Math.PI, BALANCE.maxAngleRadians],
    [Number.NaN, BALANCE.minAngleRadians],
  ])('clamps angle %s to the valid angle %s', (angleRadians, expectedAngle) => {
    const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
      direction: 1,
      power: 0.5,
      angleRadians,
    });
    const speed = (BALANCE.minSpeed + BALANCE.maxSpeed) / 2;

    expect(command.velocity.x).toBeCloseTo(speed * Math.cos(expectedAngle), 10);
    expect(command.velocity.y).toBeCloseTo(speed * Math.sin(expectedAngle), 10);
  });

  it('copies the origin and keeps constant Z in the launch plane', () => {
    const origin: Vec3 = { x: 2, y: 1.5, z: 0.25 };
    const command = createThrowCommand(origin, {
      direction: 1,
      power: 0.5,
      angleRadians: 0.5,
    });

    command.origin.x = 99;

    expect(origin.x).toBe(2);
    expect(command.origin.z).toBe(0.25);
    expect(command.velocity.z).toBe(0);
  });
});

describe('sampleTrajectory', () => {
  const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
    direction: 1,
    power: 0.7,
    angleRadians: Math.PI / 5,
  });

  it('samples the shared ballistic function with balance defaults', () => {
    const points = sampleTrajectory(command);
    const expectedCount =
      Math.ceil(BALANCE.trajectoryDurationSeconds / BALANCE.trajectorySampleSeconds) + 1;

    expect(points).toHaveLength(expectedCount);
    expect(points[0]).toEqual(command.origin);
    expect(points[10]).toEqual(
      positionAt(command.origin, command.velocity, GRAVITY, 10 * BALANCE.trajectorySampleSeconds),
    );
    expect(points.at(-1)).toEqual(
      positionAt(command.origin, command.velocity, GRAVITY, BALANCE.trajectoryDurationSeconds),
    );
    expect(points.every((point) => point.z === command.origin.z)).toBe(true);
  });

  it('includes the exact end time when duration is not a multiple of the sample step', () => {
    const points = sampleTrajectory(command, 0.1, 0.06);

    expect(points).toHaveLength(3);
    expect(points[1]).toEqual(positionAt(command.origin, command.velocity, GRAVITY, 0.06));
    expect(points[2]).toEqual(positionAt(command.origin, command.velocity, GRAVITY, 0.1));
  });

  it('returns a single origin point for zero duration', () => {
    expect(sampleTrajectory(command, 0, 0.06)).toEqual([command.origin]);
  });

  it('falls back safely for invalid sampling inputs and caps excessive work', () => {
    const fallbackPoints = sampleTrajectory(command, Number.NaN, 0);
    expect(fallbackPoints).toHaveLength(
      Math.ceil(BALANCE.trajectoryDurationSeconds / BALANCE.trajectorySampleSeconds) + 1,
    );

    const cappedDuration = sampleTrajectory(command, 100, 0.06);
    expect(cappedDuration.at(-1)).toEqual(
      positionAt(command.origin, command.velocity, GRAVITY, BALANCE.maxFlightSeconds),
    );

    const densePoints = sampleTrajectory(command, 2, 1e-9);
    expect(densePoints.length).toBeLessThanOrEqual(601);
    expect(densePoints.at(-1)).toEqual(positionAt(command.origin, command.velocity, GRAVITY, 2));
  });
});
