import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/game/config/balance';
import { MISSIONS } from '../src/game/config/missions';
import { AiController } from '../src/game/simulation/AiController';
import type { AiTuning, AiUpdateContext } from '../src/game/simulation/AiController';
import type { HitZone, ThrowCommand } from '../src/game/types';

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

    expect(MISSIONS).toHaveLength(12);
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
    ]);
  });

  it('assigns every mission a unique environment', () => {
    const environments = MISSIONS.map((mission) => mission.environment);

    expect(new Set(environments).size).toBe(MISSIONS.length);
    expect(environments).toEqual(MISSIONS.map((mission) => mission.id));
  });

  it('keeps every mission duration within 60-90 seconds', () => {
    for (const mission of MISSIONS) {
      expect(Number.isFinite(mission.durationSeconds)).toBe(true);
      expect(mission.durationSeconds).toBeGreaterThanOrEqual(60);
      expect(mission.durationSeconds).toBeLessThanOrEqual(90);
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
