import { BALANCE } from '../config/balance';
import type { ThrowCommand, ThrowParameters, Vec3 } from '../types';

const MAX_TRAJECTORY_SAMPLES = 600;

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeVec3(vector: Vec3): Vec3 {
  return {
    x: finiteOrZero(vector.x),
    y: finiteOrZero(vector.y),
    z: finiteOrZero(vector.z),
  };
}

function clampTime(timeSeconds: number): number {
  return Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
}

function positionComponent(
  origin: number,
  velocity: number,
  acceleration: number,
  time: number,
): number {
  const o = finiteOrZero(origin);
  const v = finiteOrZero(velocity);
  const a = finiteOrZero(acceleration);
  return o + v * time + (a === 0 ? 0 : 0.5 * a * time * time);
}

function velocityComponent(velocity: number, acceleration: number, time: number): number {
  const v = finiteOrZero(velocity);
  const a = finiteOrZero(acceleration);
  return v + (a === 0 ? 0 : a * time);
}

export function positionAt(
  origin: Vec3,
  initialVelocity: Vec3,
  acceleration: Vec3,
  timeSeconds: number,
): Vec3 {
  const time = clampTime(timeSeconds);
  return {
    x: positionComponent(origin.x, initialVelocity.x, acceleration.x, time),
    y: positionComponent(origin.y, initialVelocity.y, acceleration.y, time),
    z: positionComponent(origin.z, initialVelocity.z, acceleration.z, time),
  };
}

export function velocityAt(
  initialVelocity: Vec3,
  acceleration: Vec3,
  timeSeconds: number,
): Vec3 {
  const time = clampTime(timeSeconds);
  return {
    x: velocityComponent(initialVelocity.x, acceleration.x, time),
    y: velocityComponent(initialVelocity.y, acceleration.y, time),
    z: velocityComponent(initialVelocity.z, acceleration.z, time),
  };
}

export function createThrowCommand(
  origin: Vec3,
  parameters: ThrowParameters,
  maxSpeedBonus = 0,
): ThrowCommand {
  const power = clamp(finiteOrZero(parameters.power), 0, 1);
  const angle = clamp(
    Number.isFinite(parameters.angleRadians) ? parameters.angleRadians : BALANCE.minAngleRadians,
    BALANCE.minAngleRadians,
    BALANCE.maxAngleRadians,
  );
  const direction = parameters.direction === -1 ? -1 : 1;
  const maxSpeed = BALANCE.maxSpeed + Math.max(0, finiteOrZero(maxSpeedBonus));
  const speed = BALANCE.minSpeed + (maxSpeed - BALANCE.minSpeed) * power;

  return {
    origin: sanitizeVec3(origin),
    velocity: {
      x: direction * speed * Math.cos(angle),
      y: speed * Math.sin(angle),
      z: 0,
    },
  };
}

export function sampleTrajectory(
  command: ThrowCommand,
  durationSeconds: number = BALANCE.trajectoryDurationSeconds,
  sampleSeconds: number = BALANCE.trajectorySampleSeconds,
): Vec3[] {
  const duration = clamp(
    Number.isFinite(durationSeconds) ? durationSeconds : BALANCE.trajectoryDurationSeconds,
    0,
    BALANCE.maxFlightSeconds,
  );
  const step =
    Number.isFinite(sampleSeconds) && sampleSeconds > 0
      ? sampleSeconds
      : BALANCE.trajectorySampleSeconds;
  const effectiveStep = Math.max(step, duration / MAX_TRAJECTORY_SAMPLES);
  const acceleration: Vec3 = { x: 0, y: -BALANCE.gravity, z: 0 };

  if (duration === 0) {
    return [positionAt(command.origin, command.velocity, acceleration, 0)];
  }

  const fullSteps = Math.min(MAX_TRAJECTORY_SAMPLES, Math.floor(duration / effectiveStep));
  const points: Vec3[] = [];
  for (let index = 0; index <= fullSteps; index += 1) {
    points.push(positionAt(command.origin, command.velocity, acceleration, index * effectiveStep));
  }

  if (fullSteps * effectiveStep < duration) {
    points.push(positionAt(command.origin, command.velocity, acceleration, duration));
  }

  return points;
}
