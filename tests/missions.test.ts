import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/game/config/balance';
import { MISSIONS } from '../src/game/config/missions';
import { AiController } from '../src/game/simulation/AiController';
import type { AiTuning, AiUpdateContext } from '../src/game/simulation/AiController';
import type { HitZone, ThrowCommand } from '../src/game/types';

const AI_TUNING_EPSILON = 1e-9;

const BODY_ZONE: HitZone = {
  kind: 'body',
  shape: 'box',
  min: { x: -5.38, y: 1, z: -0.46 },
  max: { x: -4.62, y: 2.33, z: 0.46 },
};

function collectThrowTimes(ai: AiController, durationSeconds: number): number[] {
  const context: AiUpdateContext = {
    canThrow: true,
    origin: { x: 4.35, y: 2.55, z: 0 },
    targetZones: [BODY_ZONE],
  };
  const times: number[] = [];
  const steps = Math.round(durationSeconds / BALANCE.fixedStepSeconds);

  for (let index = 1; index <= steps; index += 1) {
    const command: ThrowCommand | null = ai.update(BALANCE.fixedStepSeconds, context);
    if (command) {
      times.push(index * BALANCE.fixedStepSeconds);
    }
  }
  return times;
}

describe('missions catalog', () => {
  it('defines a non-empty catalog with unique stable IDs', () => {
    const ids = MISSIONS.map((mission) => mission.id);

    expect(MISSIONS).toHaveLength(32);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(typeof id).toBe('string');
      expect(id.trim().length).toBeGreaterThan(0);
    }
    expect(ids).toEqual([
      'winter-yard',
      'snowy-park',
      'school-yard',
      'forest-clearing',
      'frozen-lake',
      'mountain-trail',
      'holiday-tree',
      'snow-fortress',
      'village-street',
      'northern-lights',
      'ice-canyon',
      'festival-town',
      'frozen-waterfall',
      'snowy-harbor',
      'birch-grove',
      'geyser-valley',
      'polar-night',
      'ice-castle',
      'snowy-station',
      'covered-bridge',
      'mountain-village',
      'old-mill',
      'winter-market',
      'candy-land',
      'toy-workshop',
      'snowman-parade',
      'lantern-festival',
      'ice-cave',
      'dinosaur-park',
      'space-observatory',
      'cloud-kingdom',
      'whale-iceberg',
    ]);
  });

  it('assigns every mission a unique environment', () => {
    const environments = MISSIONS.map((mission) => mission.environment);

    expect(new Set(environments).size).toBe(MISSIONS.length);
    expect(environments).toEqual(MISSIONS.map((mission) => mission.id));
  });

  it('gives every mission a unique title and sequential deterministic seed', () => {
    expect(new Set(MISSIONS.map((mission) => mission.title)).size).toBe(MISSIONS.length);
    expect(MISSIONS.map((mission) => mission.seedOffset)).toEqual(
      MISSIONS.map((_mission, index) => index * 1000),
    );
  });

  it('limits absolute AI tuning jumps across the whole catalog', () => {
    for (let index = 1; index < MISSIONS.length; index += 1) {
      const previous = MISSIONS[index - 1]!;
      const current = MISSIONS[index]!;

      expect(
        Math.abs(current.ai.minIntervalSeconds - previous.ai.minIntervalSeconds),
      ).toBeLessThanOrEqual(0.1 + AI_TUNING_EPSILON);
      expect(
        Math.abs(current.ai.maxIntervalSeconds - previous.ai.maxIntervalSeconds),
      ).toBeLessThanOrEqual(0.2 + AI_TUNING_EPSILON);
      expect(
        Math.abs(current.ai.aimErrorMeters - previous.ai.aimErrorMeters),
      ).toBeLessThanOrEqual(0.25 + AI_TUNING_EPSILON);
    }
  });

  it('raises difficulty monotonically and smoothly from mission 11 through the twenty new missions', () => {
    const endgameMissions = MISSIONS.slice(11);

    expect(endgameMissions).toHaveLength(21);
    for (let offset = 1; offset < endgameMissions.length; offset += 1) {
      const previous = endgameMissions[offset - 1]!;
      const current = endgameMissions[offset]!;
      const minStep = previous.ai.minIntervalSeconds - current.ai.minIntervalSeconds;
      const maxStep = previous.ai.maxIntervalSeconds - current.ai.maxIntervalSeconds;
      const aimStep = previous.ai.aimErrorMeters - current.ai.aimErrorMeters;
      const maxIntervalStep = offset === 1 ? 0.03 : 0.02;
      const maxAimStep = offset === 1 ? 0.05 : 0.02;
      const intervalSpread = current.ai.maxIntervalSeconds - current.ai.minIntervalSeconds;

      expect(minStep).toBeGreaterThanOrEqual(-AI_TUNING_EPSILON);
      expect(maxStep).toBeGreaterThanOrEqual(-AI_TUNING_EPSILON);
      expect(aimStep).toBeGreaterThanOrEqual(-AI_TUNING_EPSILON);
      expect(minStep).toBeLessThanOrEqual(maxIntervalStep + AI_TUNING_EPSILON);
      expect(maxStep).toBeLessThanOrEqual(maxIntervalStep + AI_TUNING_EPSILON);
      expect(aimStep).toBeLessThanOrEqual(maxAimStep + AI_TUNING_EPSILON);

      expect(current.ai.minIntervalSeconds).toBeGreaterThanOrEqual(1.6 - AI_TUNING_EPSILON);
      expect(current.ai.maxIntervalSeconds).toBeGreaterThanOrEqual(2.3 - AI_TUNING_EPSILON);
      expect(intervalSpread).toBeGreaterThanOrEqual(0.6 - AI_TUNING_EPSILON);
      expect(intervalSpread).toBeLessThanOrEqual(0.8 + AI_TUNING_EPSILON);
    }

    const anchor = endgameMissions[0]!;
    const last = endgameMissions.at(-1)!;

    expect(last.ai.minIntervalSeconds).toBeLessThan(anchor.ai.minIntervalSeconds - AI_TUNING_EPSILON);
    expect(last.ai.maxIntervalSeconds).toBeLessThan(anchor.ai.maxIntervalSeconds - AI_TUNING_EPSILON);
    expect(last.ai.aimErrorMeters).toBeLessThan(anchor.ai.aimErrorMeters - AI_TUNING_EPSILON);
    expect(last.ai.minIntervalSeconds).toBeGreaterThanOrEqual(1.6 - AI_TUNING_EPSILON);
    expect(last.ai.aimErrorMeters).toBeGreaterThanOrEqual(1.45 - AI_TUNING_EPSILON);
  });

  it('sets every mission duration to 40 seconds', () => {
    expect(BALANCE.duelDurationSeconds).toBe(40);
    for (const mission of MISSIONS) {
      expect(mission.durationSeconds).toBe(40);
    }
  });

  it('defines positive finite AI intervals with min <= max and non-negative finite aim error', () => {
    for (const mission of MISSIONS) {
      const { minIntervalSeconds, maxIntervalSeconds, aimErrorMeters } = mission.ai;

      expect(Number.isFinite(minIntervalSeconds)).toBe(true);
      expect(minIntervalSeconds).toBeGreaterThan(0);
      expect(Number.isFinite(maxIntervalSeconds)).toBe(true);
      expect(maxIntervalSeconds).toBeGreaterThan(0);
      expect(minIntervalSeconds).toBeLessThanOrEqual(maxIntervalSeconds);
      expect(Number.isFinite(aimErrorMeters)).toBe(true);
      expect(aimErrorMeters).toBeGreaterThanOrEqual(0);
    }
  });

  it('matches BALANCE for the first mission configuration', () => {
    const first = MISSIONS[0];

    expect(first).toBeDefined();
    expect(first!.durationSeconds).toBe(BALANCE.duelDurationSeconds);
    expect(first!.ai.minIntervalSeconds).toBe(BALANCE.aiMinThrowIntervalSeconds);
    expect(first!.ai.maxIntervalSeconds).toBe(BALANCE.aiMaxThrowIntervalSeconds);
    expect(first!.ai.aimErrorMeters).toBe(BALANCE.aiAimErrorMeters);
  });

  it('passes MissionAiTuning directly to AiController and respects each mission interval', () => {
    for (const mission of MISSIONS) {
      const tuning: AiTuning = mission.ai;
      const ai = new AiController(123, tuning);
      const times = collectThrowTimes(ai, 180);

      expect(times.length).toBeGreaterThan(20);
      expect(times[0]).toBeCloseTo(BALANCE.aiInitialDelaySeconds, 1);

      const intervals = times.slice(1).map((time, index) => time - times[index]!);
      for (const interval of intervals) {
        expect(interval).toBeGreaterThanOrEqual(mission.ai.minIntervalSeconds - 1e-6);
        expect(interval).toBeLessThanOrEqual(
          mission.ai.maxIntervalSeconds + BALANCE.fixedStepSeconds + 1e-6,
        );
      }
    }
  });
});
