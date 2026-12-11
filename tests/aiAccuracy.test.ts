import { describe, expect, it } from 'vitest';
import { AI_THROW_ORIGIN, BALANCE, PLAYER_POSITION } from '../src/game/config/balance';
import { MISSIONS } from '../src/game/config/missions';
import { AiController } from '../src/game/simulation/AiController';
import { positionAt } from '../src/game/simulation/Ballistics';
import { findSweptHit } from '../src/game/simulation/HitZones';
import { PALETTE } from '../src/game/palette';
import { ActorView } from '../src/game/view/ActorView';
import type { HitResult, HitZone, HitZoneKind, ThrowCommand, Vec3 } from '../src/game/types';

const GRAVITY: Vec3 = { x: 0, y: -BALANCE.gravity, z: 0 };
const TARGET_HIT_RATE_MIN = 0.45;
const TARGET_HIT_RATE_MAX = 0.6;

interface AccuracySummary {
  total: number;
  hits: number;
  hitRate: number;
  score: number;
  byZone: Record<HitZoneKind, number>;
  clampedLow: number;
  clampedHigh: number;
}

function createPlayerZones(): HitZone[] {
  const player = new ActorView(PLAYER_POSITION, PALETTE.warmRed, 1);
  const zones = player.getHitZones();
  player.object.clear();
  return zones;
}

function getGroundContactTime(previous: Vec3, next: Vec3): number | null {
  const previousClearance = previous.y - BALANCE.snowballRadius;
  const nextClearance = next.y - BALANCE.snowballRadius;

  if (previousClearance >= 0 && nextClearance <= 0 && previousClearance !== nextClearance) {
    return previousClearance / (previousClearance - nextClearance);
  }
  return null;
}

function simulateProjectile(command: ThrowCommand, zones: readonly HitZone[]): HitResult | null {
  let previous = positionAt(command.origin, command.velocity, GRAVITY, 0);
  let elapsedSeconds = 0;

  while (elapsedSeconds < BALANCE.maxFlightSeconds) {
    elapsedSeconds = Math.min(BALANCE.maxFlightSeconds, elapsedSeconds + BALANCE.fixedStepSeconds);
    const next = positionAt(command.origin, command.velocity, GRAVITY, elapsedSeconds);
    const hit = findSweptHit(previous, next, BALANCE.snowballRadius, zones);
    const groundTime = getGroundContactTime(previous, next);

    if (hit && (groundTime === null || hit.time <= groundTime)) {
      return hit;
    }
    if (
      groundTime !== null ||
      next.x < BALANCE.arenaMinX ||
      next.x > BALANCE.arenaMaxX ||
      next.y > BALANCE.arenaMaxY ||
      elapsedSeconds >= BALANCE.maxFlightSeconds
    ) {
      return null;
    }
    previous = next;
  }
  return null;
}

function createEmptySummary(): AccuracySummary {
  return {
    total: 0,
    hits: 0,
    hitRate: 0,
    score: 0,
    byZone: { head: 0, body: 0, legs: 0 },
    clampedLow: 0,
    clampedHigh: 0,
  };
}

function recordCommand(summary: AccuracySummary, command: ThrowCommand, zones: readonly HitZone[]): void {
  summary.total += 1;
  const speed = Math.hypot(command.velocity.x, command.velocity.y, command.velocity.z);

  expect(Number.isFinite(speed)).toBe(true);
  expect(speed).toBeGreaterThanOrEqual(BALANCE.minSpeed - 1e-9);
  expect(speed).toBeLessThanOrEqual(BALANCE.maxSpeed + 1e-9);
  expect(command.velocity.z).toBe(0);

  if (speed <= BALANCE.minSpeed + 1e-6) summary.clampedLow += 1;
  if (speed >= BALANCE.maxSpeed - 1e-6) summary.clampedHigh += 1;

  const hit = simulateProjectile(command, zones);
  if (hit) {
    summary.hits += 1;
    summary.score += BALANCE.scoreByZone[hit.kind];
    summary.byZone[hit.kind] += 1;
  }
}

function finishSummary(summary: AccuracySummary): AccuracySummary {
  summary.hitRate = summary.hits / summary.total;
  return summary;
}

function measureMissionAccuracy(missionIndex: number, duelCount = 100) {
  const mission = MISSIONS[missionIndex]!;
  const zones = createPlayerZones();
  const stepsPerDuel = Math.round(mission.durationSeconds / BALANCE.fixedStepSeconds);
  const overall = createEmptySummary();

  for (let attempt = 1; attempt <= duelCount; attempt += 1) {
    const ai = new AiController(BALANCE.aiSeed + mission.seedOffset + attempt, mission.ai);
    const context = { canThrow: true, origin: AI_THROW_ORIGIN, targetZones: zones };
    for (let step = 0; step < stepsPerDuel; step += 1) {
      const command = ai.update(BALANCE.fixedStepSeconds, context);
      if (command) {
        recordCommand(overall, command, zones);
      }
    }
  }

  finishSummary(overall);
  return {
    hitRate: overall.hitRate,
    meanScore: overall.score / duelCount,
    total: overall.total,
  };
}

describe('AiController accuracy balance', () => {
  it('keeps overall hit rate within 45-60% across 20,000 seeded throws without speed-cap saturation', () => {
    const zones = createPlayerZones();
    const ai = new AiController(BALANCE.aiSeed);
    const context = { canThrow: true, origin: AI_THROW_ORIGIN, targetZones: zones };
    const summary = createEmptySummary();

    while (summary.total < 20000) {
      const command = ai.update(BALANCE.fixedStepSeconds, context);
      if (command) {
        recordCommand(summary, command, zones);
      }
    }
    finishSummary(summary);

    expect(summary.hitRate).toBeGreaterThanOrEqual(TARGET_HIT_RATE_MIN);
    expect(summary.hitRate).toBeLessThanOrEqual(TARGET_HIT_RATE_MAX);
    expect(summary.hits).toBeGreaterThan(9000);
    expect(summary.total - summary.hits).toBeGreaterThan(8000);
    expect(summary.byZone.head).toBeGreaterThan(0);
    expect(summary.byZone.body).toBeGreaterThan(0);
    expect(summary.byZone.legs).toBeGreaterThan(0);
    expect(summary.clampedHigh).toBe(0);
    expect(summary.clampedLow / summary.total).toBeLessThan(0.001);
  });

  it('keeps hit rate within 45-60% across full 40-second duels with production duel seeds', () => {
    const zones = createPlayerZones();
    const duelCount = 500;
    const stepsPerDuel = Math.round(BALANCE.duelDurationSeconds / BALANCE.fixedStepSeconds);
    const overall = createEmptySummary();
    const duelHitRates: number[] = [];

    for (let attempt = 1; attempt <= duelCount; attempt += 1) {
      const ai = new AiController(BALANCE.aiSeed + attempt);
      const duel = createEmptySummary();
      const context = { canThrow: true, origin: AI_THROW_ORIGIN, targetZones: zones };

      for (let step = 0; step < stepsPerDuel; step += 1) {
        const command = ai.update(BALANCE.fixedStepSeconds, context);
        if (command) {
          recordCommand(duel, command, zones);
          recordCommand(overall, command, zones);
        }
      }

      finishSummary(duel);
      duelHitRates.push(duel.hitRate);
    }
    finishSummary(overall);

    expect(overall.total).toBeGreaterThan(2000);
    expect(overall.hitRate).toBeGreaterThanOrEqual(TARGET_HIT_RATE_MIN);
    expect(overall.hitRate).toBeLessThanOrEqual(TARGET_HIT_RATE_MAX);

    const meanDuelHitRate = duelHitRates.reduce((sum, value) => sum + value, 0) / duelCount;
    expect(meanDuelHitRate).toBeGreaterThanOrEqual(TARGET_HIT_RATE_MIN);
    expect(meanDuelHitRate).toBeLessThanOrEqual(TARGET_HIT_RATE_MAX);
    expect(duelHitRates.some((rate) => rate < TARGET_HIT_RATE_MIN)).toBe(true);
    expect(duelHitRates.some((rate) => rate > TARGET_HIT_RATE_MAX)).toBe(true);
  });

  it.each([0, 11, 12, 20, 31])(
    'keeps production mission %i challenging but not nearly perfect',
    (missionIndex) => {
      const summary = measureMissionAccuracy(missionIndex);

      expect(summary.total).toBeGreaterThan(1000);
      expect(summary.hitRate).toBeGreaterThanOrEqual(TARGET_HIT_RATE_MIN);
      expect(summary.hitRate).toBeLessThanOrEqual(0.85);
      expect(summary.meanScore).toBeLessThanOrEqual(400);
    },
  );
});
