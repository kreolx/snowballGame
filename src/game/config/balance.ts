import type { HitZoneKind, Vec3 } from '../types';

export const BALANCE = {
  gravity: 9.81,
  minSpeed: 6,
  maxSpeed: 16,
  minAngleRadians: (10 * Math.PI) / 180,
  maxAngleRadians: (70 * Math.PI) / 180,
  minDragCssPx: 12,
  maxDragShortSideRatio: 0.35,
  maxVerticalShortSideRatio: 0.25,
  powerExponent: 1,
  throwCooldownSeconds: 1.2,
  duelDurationSeconds: 75,
  countdownSeconds: 3,
  finishingSeconds: 2,
  snowballPoolSize: 16,
  aiSeed: 0x5f3759df,
  aiInitialDelaySeconds: 1,
  aiMinThrowIntervalSeconds: 2.4,
  aiMaxThrowIntervalSeconds: 3.2,
  aiAimErrorMeters: 2.75,
  aiTargetWeights: {
    head: 0.15,
    body: 0.7,
    legs: 0.15,
  },
  fixedStepSeconds: 1 / 60,
  maxSimulationStepsPerFrame: 4,
  snowballRadius: 0.14,
  maxFlightSeconds: 5,
  arenaMinX: -12,
  arenaMaxX: 12,
  arenaMaxY: 20,
  trajectorySampleSeconds: 0.06,
  trajectoryDurationSeconds: 2.4,
  scoreByZone: {
    head: 30,
    body: 20,
    legs: 10,
  } satisfies Record<HitZoneKind, number>,
} as const;

export const PLAYER_THROW_ORIGIN: Vec3 = { x: -4.35, y: 2.55, z: 0 };
export const AI_THROW_ORIGIN: Vec3 = { x: 4.35, y: 2.55, z: 0 };
export const OPPONENT_POSITION: Vec3 = { x: 5, y: 0, z: 0 };
export const PLAYER_POSITION: Vec3 = { x: -5, y: 0, z: 0 };
