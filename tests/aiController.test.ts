import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/game/config/balance';
import { AiController } from '../src/game/simulation/AiController';
import type { AiTuning, AiUpdateContext } from '../src/game/simulation/AiController';
import { positionAt } from '../src/game/simulation/Ballistics';
import { findSweptHit } from '../src/game/simulation/HitZones';
import { SeededRandom } from '../src/game/simulation/Random';
import type { HitResult, HitZone, HitZoneKind, ThrowCommand, Vec3 } from '../src/game/types';

const GRAVITY: Vec3 = { x: 0, y: -BALANCE.gravity, z: 0 };
const AI_ORIGIN: Vec3 = { x: 4.35, y: 2.55, z: 0 };

const HEAD_ZONE: HitZone = {
  kind: 'head',
  shape: 'circle',
  center: { x: -5, y: 2.76, z: 0 },
  radius: 0.42,
};

const BODY_ZONE: HitZone = {
  kind: 'body',
  shape: 'box',
  min: { x: -5.38, y: 1, z: -0.46 },
  max: { x: -4.62, y: 2.33, z: 0.46 },
};

const LEGS_ZONE: HitZone = {
  kind: 'legs',
  shape: 'box',
  min: { x: -5.28, y: 0, z: -0.3 },
  max: { x: -4.72, y: 0.99, z: 0.3 },
};

const ALL_ZONES: readonly HitZone[] = [HEAD_ZONE, BODY_ZONE, LEGS_ZONE];

class ZeroErrorAiController extends AiController {
  protected override sampleAimError(): number {
    return 0;
  }
}

class MidpointRandom extends SeededRandom {
  override next(): number {
    return 0.5;
  }

  override range(min: number, max: number): number {
    return (min + max) / 2;
  }
}

class MidpointAiController extends AiController {
  protected override createRandom(seed: number): SeededRandom {
    return new MidpointRandom(seed);
  }
}

class QuarterRandom extends SeededRandom {
  override next(): number {
    return 0.75;
  }
}

class AimProbeAiController extends AiController {
  protected override createRandom(seed: number): SeededRandom {
    return new QuarterRandom(seed);
  }

  probeAimError(): number {
    return this.sampleAimError();
  }
}

function createContext(overrides: Partial<AiUpdateContext> = {}): AiUpdateContext {
  return {
    canThrow: true,
    origin: { ...AI_ORIGIN },
    targetZones: ALL_ZONES,
    ...overrides,
  };
}

function getZoneCenter(zone: HitZone): Vec3 {
  if (zone.shape === 'circle') {
    return zone.center;
  }
  return {
    x: (zone.min.x + zone.max.x) / 2,
    y: (zone.min.y + zone.max.y) / 2,
    z: (zone.min.z + zone.max.z) / 2,
  };
}

function getSpeed(command: ThrowCommand): number {
  return Math.hypot(command.velocity.x, command.velocity.y, command.velocity.z);
}

function simulateHit(command: ThrowCommand, zones: readonly HitZone[]): HitResult | null {
  const step = BALANCE.fixedStepSeconds;
  let previous = positionAt(command.origin, command.velocity, GRAVITY, 0);

  for (let index = 1; index <= 300; index += 1) {
    const next = positionAt(command.origin, command.velocity, GRAVITY, index * step);
    const hit = findSweptHit(previous, next, BALANCE.snowballRadius, zones);
    if (hit) {
      return hit;
    }
    if (next.y < 0 || next.x < BALANCE.arenaMinX || next.x > BALANCE.arenaMaxX) {
      return null;
    }
    previous = next;
  }
  return null;
}

function collectThrows(
  ai: AiController,
  durationSeconds: number,
  context: AiUpdateContext = createContext(),
): Array<{ time: number; command: ThrowCommand }> {
  const result: Array<{ time: number; command: ThrowCommand }> = [];
  const steps = Math.round(durationSeconds / BALANCE.fixedStepSeconds);

  for (let index = 1; index <= steps; index += 1) {
    const command = ai.update(BALANCE.fixedStepSeconds, context);
    if (command) {
      result.push({ time: index * BALANCE.fixedStepSeconds, command });
    }
  }
  return result;
}

describe('AiController timing', () => {
  it('waits for the initial delay before the first throw', () => {
    const ai = new AiController(42);
    const context = createContext();

    expect(ai.update(0.5, context)).toBeNull();
    expect(ai.update(0.49, context)).toBeNull();
    expect(ai.update(0.01, context)).not.toBeNull();
  });

  it('handles decimal fixed-step accumulation at the exact initial delay boundary', () => {
    const ai = new AiController(42);
    const context = createContext();

    for (let index = 0; index < 9; index += 1) {
      expect(ai.update(0.1, context)).toBeNull();
    }
    expect(ai.update(0.1, context)).not.toBeNull();
  });

  it('does not advance time while canThrow is false', () => {
    const ai = new MidpointAiController(1);
    const active = createContext();
    const blocked = createContext({ canThrow: false });

    expect(ai.update(10, blocked)).toBeNull();
    expect(ai.update(0.99, active)).toBeNull();
    expect(ai.update(0.01, active)).not.toBeNull();

    expect(ai.update(30, blocked)).toBeNull();
    expect(ai.update(2.79, active)).toBeNull();
    expect(ai.update(0.01, active)).not.toBeNull();
  });

  it('creates at most one throw per update even for a huge delta', () => {
    const ai = new AiController(5);
    const context = createContext();

    expect(ai.update(30, context)).not.toBeNull();
    expect(ai.update(0, context)).toBeNull();
    expect(ai.update(BALANCE.aiMinThrowIntervalSeconds - 0.01, context)).toBeNull();
    expect(
      ai.update(BALANCE.aiMaxThrowIntervalSeconds - BALANCE.aiMinThrowIntervalSeconds + 0.02, context),
    ).not.toBeNull();
  });

  it('keeps subsequent intervals within 2.4-3.2 seconds with mean near 2.8', () => {
    const ai = new AiController(123);
    const throws = collectThrows(ai, 180);

    expect(throws.length).toBeGreaterThan(50);
    expect(throws[0]!.time).toBeCloseTo(BALANCE.aiInitialDelaySeconds, 1);

    const intervals = throws.slice(1).map((entry, index) => entry.time - throws[index]!.time);
    for (const interval of intervals) {
      expect(interval).toBeGreaterThanOrEqual(BALANCE.aiMinThrowIntervalSeconds - 1e-6);
      expect(interval).toBeLessThanOrEqual(
        BALANCE.aiMaxThrowIntervalSeconds + BALANCE.fixedStepSeconds + 1e-6,
      );
    }

    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    expect(mean).toBeGreaterThan(2.65);
    expect(mean).toBeLessThan(2.95);
  });

  it('uses the midpoint interval 2.8s and midpoint aim (zero error) with a midpoint random', () => {
    const ai = new MidpointAiController(1);
    const throws = collectThrows(ai, 8);

    expect(throws.map((entry) => entry.time)).toEqual([
      60 * BALANCE.fixedStepSeconds,
      228 * BALANCE.fixedStepSeconds,
      396 * BALANCE.fixedStepSeconds,
    ]);
    for (const entry of throws) {
      expect(simulateHit(entry.command, ALL_ZONES)?.kind).toBe('body');
    }
  });

  it('returns null when no valid target zones are available without consuming the ready throw', () => {
    const ai = new AiController(8);

    expect(ai.update(2, createContext({ targetZones: [] }))).toBeNull();
    expect(
      ai.update(0.01, createContext({ targetZones: [BODY_ZONE] })),
    ).not.toBeNull();
  });
});

describe('AiController reproducibility', () => {
  it('produces identical commands and intervals for the same seed', () => {
    const first = collectThrows(new AiController(777), 60);
    const second = collectThrows(new AiController(777), 60);

    expect(second).toEqual(first);
  });

  it('produces different commands for different seeds', () => {
    const first = collectThrows(new AiController(777), 60);
    const second = collectThrows(new AiController(778), 60);

    expect(second).not.toEqual(first);
  });

  it('replays the stored seed on reset() and switches seed on reset(seed)', () => {
    const ai = new AiController(314);
    const first = collectThrows(ai, 40);

    ai.reset();
    expect(collectThrows(ai, 40)).toEqual(first);

    ai.reset(315);
    expect(ai.update(0.5, createContext())).toBeNull();
    const second = collectThrows(ai, 40);
    expect(second).not.toEqual(first);
  });

  it('does not mutate origin or target zones', () => {
    const ai = new AiController(99);
    const context = createContext();
    const snapshot = structuredClone(context);

    ai.update(2, context);

    expect(context).toEqual(snapshot);
  });
});

describe('AiController aiming and ballistics', () => {
  it('prefers body shots according to the 0.15 / 0.70 / 0.15 weights', () => {
    const ai = new ZeroErrorAiController(2026);
    const throws = collectThrows(ai, 600);
    const counts: Record<HitZoneKind, number> = { head: 0, body: 0, legs: 0 };

    for (const entry of throws) {
      const targetX = getZoneCenter(BODY_ZONE).x;
      const flightTime = Math.abs(targetX - entry.command.origin.x) / Math.abs(entry.command.velocity.x);
      const aimY = positionAt(entry.command.origin, entry.command.velocity, GRAVITY, flightTime).y;

      if (Math.abs(aimY - getZoneCenter(HEAD_ZONE).y) < 1e-6) {
        counts.head += 1;
      } else if (Math.abs(aimY - getZoneCenter(BODY_ZONE).y) < 1e-6) {
        counts.body += 1;
      } else if (Math.abs(aimY - getZoneCenter(LEGS_ZONE).y) < 1e-6) {
        counts.legs += 1;
      } else {
        throw new Error(`Unexpected aim height ${aimY}`);
      }
    }

    const total = throws.length;
    expect(counts.body / total).toBeGreaterThan(0.6);
    expect(counts.body / total).toBeLessThan(0.8);
    expect(counts.head / total).toBeGreaterThan(0.08);
    expect(counts.head / total).toBeLessThan(0.25);
    expect(counts.legs / total).toBeGreaterThan(0.08);
    expect(counts.legs / total).toBeLessThan(0.25);
    expect(counts.body).toBeGreaterThan(counts.head * 3);
    expect(counts.body).toBeGreaterThan(counts.legs * 3);
  });

  it('targets only the zones provided in the context', () => {
    for (const zone of ALL_ZONES) {
      const ai = new ZeroErrorAiController(17);
      const command = ai.update(2, createContext({ targetZones: [zone] }));

      expect(command).not.toBeNull();
      expect(simulateHit(command!, [zone])?.kind).toBe(zone.kind);
    }
  });

  it('hits the exact zone centers when aim error is zero', () => {
    for (const zone of ALL_ZONES) {
      const ai = new ZeroErrorAiController(10);
      const command = ai.update(2, createContext({ targetZones: [zone] }));

      expect(command).not.toBeNull();
      const center = getZoneCenter(zone);
      const flightTime =
        Math.abs(center.x - command!.origin.x) / Math.abs(command!.velocity.x);
      const impact = positionAt(command!.origin, command!.velocity, GRAVITY, flightTime);

      expect(impact.x).toBeCloseTo(center.x, 6);
      expect(impact.y).toBeCloseTo(center.y, 6);
      expect(simulateHit(command!, [zone])?.kind).toBe(zone.kind);
    }
  });

  it('produces finite velocities, valid speed/angle bounds and target-facing direction across scenarios', () => {
    const opponentZones: HitZone[] = [
      {
        kind: 'head',
        shape: 'circle',
        center: { x: 5, y: 2.76, z: 0 },
        radius: 0.42,
      },
      {
        kind: 'body',
        shape: 'box',
        min: { x: 4.62, y: 1, z: -0.46 },
        max: { x: 5.38, y: 2.33, z: 0.46 },
      },
      {
        kind: 'legs',
        shape: 'box',
        min: { x: 4.72, y: 0, z: -0.3 },
        max: { x: 5.28, y: 0.99, z: 0.3 },
      },
    ];
    const farZone: HitZone = {
      kind: 'body',
      shape: 'box',
      min: { x: -20.4, y: 1.2, z: -0.4 },
      max: { x: -19.6, y: 2.4, z: 0.4 },
    };
    const highZone: HitZone = {
      kind: 'head',
      shape: 'circle',
      center: { x: -8, y: 6, z: 0 },
      radius: 0.42,
    };
    const closeZone: HitZone = {
      kind: 'body',
      shape: 'box',
      min: { x: -1.3, y: 0.8, z: -0.3 },
      max: { x: -0.7, y: 1.8, z: 0.3 },
    };
    const overheadZone: HitZone = {
      kind: 'head',
      shape: 'circle',
      center: { x: 0, y: 3, z: 0 },
      radius: 0.42,
    };

    const scenarios: Array<{
      origin: Vec3;
      zones: readonly HitZone[];
      expectedDirection: -1 | 1 | 0;
      duelDistance: boolean;
    }> = [
      { origin: AI_ORIGIN, zones: ALL_ZONES, expectedDirection: -1, duelDistance: true },
      {
        origin: { x: -4.35, y: 2.55, z: 0 },
        zones: opponentZones,
        expectedDirection: 1,
        duelDistance: true,
      },
      { origin: { x: 0, y: 2, z: 0 }, zones: [farZone], expectedDirection: -1, duelDistance: false },
      { origin: { x: 0, y: 1, z: 0 }, zones: [highZone], expectedDirection: -1, duelDistance: false },
      { origin: { x: 0, y: 1.5, z: 0 }, zones: [closeZone], expectedDirection: -1, duelDistance: false },
      { origin: { x: 0, y: 1, z: 0 }, zones: [overheadZone], expectedDirection: 0, duelDistance: false },
    ];

    for (const scenario of scenarios) {
      for (let seed = 1; seed <= 20; seed += 1) {
        const ai = new AiController(seed);
        const command = ai.update(2, createContext({ origin: scenario.origin, targetZones: scenario.zones }));

        expect(command).not.toBeNull();
        const { velocity } = command!;
        expect(Number.isFinite(velocity.x)).toBe(true);
        expect(Number.isFinite(velocity.y)).toBe(true);
        expect(velocity.z).toBe(0);

        const speed = getSpeed(command!);
        expect(speed).toBeGreaterThanOrEqual(BALANCE.minSpeed - 1e-9);
        expect(speed).toBeLessThanOrEqual(BALANCE.maxSpeed + 1e-9);

        const angle = Math.atan2(velocity.y, Math.abs(velocity.x));
        expect(angle).toBeGreaterThanOrEqual(BALANCE.minAngleRadians - 1e-9);
        expect(angle).toBeLessThanOrEqual(BALANCE.maxAngleRadians + 1e-9);

        if (scenario.duelDistance) {
          expect(angle).toBeGreaterThanOrEqual((35 * Math.PI) / 180 - 1e-9);
          expect(angle).toBeLessThanOrEqual((50 * Math.PI) / 180 + 1e-9);
        }

        if (scenario.expectedDirection === -1) {
          expect(velocity.x).toBeLessThan(0);
        } else if (scenario.expectedDirection === 1) {
          expect(velocity.x).toBeGreaterThan(0);
        }
      }
    }
  });

  it('returns null for non-finite origin instead of emitting NaN commands', () => {
    const ai = new AiController(3);

    expect(
      ai.update(2, createContext({ origin: { x: Number.NaN, y: 2.55, z: 0 } })),
    ).toBeNull();
  });
});

describe('AiController tuning', () => {
  it('keeps default intervals and aim error identical to BALANCE when tuning is omitted or empty', () => {
    const baseline = collectThrows(new AiController(42), 90);

    expect(collectThrows(new AiController(42, {}), 90)).toEqual(baseline);
    expect(
      collectThrows(
        new AiController(42, {
          minIntervalSeconds: BALANCE.aiMinThrowIntervalSeconds,
          maxIntervalSeconds: BALANCE.aiMaxThrowIntervalSeconds,
          aimErrorMeters: BALANCE.aiAimErrorMeters,
        }),
        90,
      ),
    ).toEqual(baseline);
    expect(new AimProbeAiController(1).probeAimError()).toBeCloseTo(
      0.5 * BALANCE.aiAimErrorMeters,
      9,
    );
    expect(new AimProbeAiController(1, {}).probeAimError()).toBeCloseTo(
      0.5 * BALANCE.aiAimErrorMeters,
      9,
    );
  });

  it('respects custom throw interval bounds after the unchanged initial delay', () => {
    const context = createContext();
    const midpoint = new MidpointAiController(1, { minIntervalSeconds: 5, maxIntervalSeconds: 6 });

    expect(midpoint.update(0.99, context)).toBeNull();
    expect(midpoint.update(0.01, context)).not.toBeNull();
    expect(midpoint.update(5.49, context)).toBeNull();
    expect(midpoint.update(0.01, context)).not.toBeNull();

    const fixed = new AiController(9, { minIntervalSeconds: 2.5, maxIntervalSeconds: 2.5 });
    expect(fixed.update(1, context)).not.toBeNull();
    for (let index = 0; index < 149; index += 1) {
      expect(fixed.update(BALANCE.fixedStepSeconds, context)).toBeNull();
    }
    expect(fixed.update(BALANCE.fixedStepSeconds, context)).not.toBeNull();

    const ai = new AiController(123, { minIntervalSeconds: 5, maxIntervalSeconds: 6 });
    const throws = collectThrows(ai, 180);
    expect(throws.length).toBeGreaterThan(25);
    expect(throws[0]!.time).toBeCloseTo(BALANCE.aiInitialDelaySeconds, 1);

    const intervals = throws.slice(1).map((entry, index) => entry.time - throws[index]!.time);
    for (const interval of intervals) {
      expect(interval).toBeGreaterThanOrEqual(5 - 1e-6);
      expect(interval).toBeLessThanOrEqual(6 + BALANCE.fixedStepSeconds + 1e-6);
    }
    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    expect(mean).toBeGreaterThan(5.2);
    expect(mean).toBeLessThan(5.8);
  });

  it('scales sampleAimError with custom aimErrorMeters and hits exact centers at zero error', () => {
    expect(new AimProbeAiController(1, { aimErrorMeters: 1.2 }).probeAimError()).toBeCloseTo(0.6, 9);
    expect(new AimProbeAiController(1, { aimErrorMeters: 4 }).probeAimError()).toBeCloseTo(2, 9);
    expect(new AimProbeAiController(1, { aimErrorMeters: 0 }).probeAimError()).toBe(0);

    for (const zone of ALL_ZONES) {
      const ai = new AiController(10, { aimErrorMeters: 0 });
      const command = ai.update(2, createContext({ targetZones: [zone] }));

      expect(command).not.toBeNull();
      const center = getZoneCenter(zone);
      const flightTime = Math.abs(center.x - command!.origin.x) / Math.abs(command!.velocity.x);
      const impact = positionAt(command!.origin, command!.velocity, GRAVITY, flightTime);

      expect(impact.x).toBeCloseTo(center.x, 6);
      expect(impact.y).toBeCloseTo(center.y, 6);
      expect(simulateHit(command!, [zone])?.kind).toBe(zone.kind);
    }
  });

  it('preserves custom interval and aim error tuning across reset() and reset(seed)', () => {
    const context = createContext();
    const midpoint = new MidpointAiController(1, { minIntervalSeconds: 5, maxIntervalSeconds: 6 });

    midpoint.reset();
    expect(midpoint.update(1, context)).not.toBeNull();
    expect(midpoint.update(5.49, context)).toBeNull();
    expect(midpoint.update(0.01, context)).not.toBeNull();

    midpoint.reset(2);
    expect(midpoint.update(1, context)).not.toBeNull();
    expect(midpoint.update(5.49, context)).toBeNull();
    expect(midpoint.update(0.01, context)).not.toBeNull();

    const probe = new AimProbeAiController(1, { aimErrorMeters: 1.5 });
    probe.reset(99);
    expect(probe.probeAimError()).toBeCloseTo(0.75, 9);

    const seeded = new AiController(10, { minIntervalSeconds: 5, maxIntervalSeconds: 6 });
    const first = collectThrows(seeded, 45);
    seeded.reset(10);
    expect(collectThrows(seeded, 45)).toEqual(first);

    seeded.reset(11);
    const second = collectThrows(seeded, 45);
    expect(second).not.toEqual(first);
    const intervals = second.slice(1).map((entry, index) => entry.time - second[index]!.time);
    for (const interval of intervals) {
      expect(interval).toBeGreaterThanOrEqual(5 - 1e-6);
      expect(interval).toBeLessThanOrEqual(6 + BALANCE.fixedStepSeconds + 1e-6);
    }
  });

  it('falls back to BALANCE defaults for non-positive, non-finite intervals and negative or non-finite aim error', () => {
    const invalidIntervals = [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const baseline = collectThrows(new AiController(7), 60);
    for (const value of invalidIntervals) {
      const ai = new AiController(7, { minIntervalSeconds: value, maxIntervalSeconds: value });
      expect(collectThrows(ai, 60)).toEqual(baseline);
    }

    const invalidErrors = [-0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const value of invalidErrors) {
      const probe = new AimProbeAiController(1, { aimErrorMeters: value });
      expect(probe.probeAimError()).toBeCloseTo(0.5 * BALANCE.aiAimErrorMeters, 9);
    }
  });

  it('normalizes inverted ranges, keeps partial overrides safe and ignores later tuning mutations', () => {
    const context = createContext();
    const inverted = new MidpointAiController(1, { minIntervalSeconds: 6, maxIntervalSeconds: 4 });
    expect(inverted.update(1, context)).not.toBeNull();
    expect(inverted.update(4.99, context)).toBeNull();
    expect(inverted.update(0.01, context)).not.toBeNull();

    const seededInverted = new AiController(5, { minIntervalSeconds: 6, maxIntervalSeconds: 4 });
    const invertedThrows = collectThrows(seededInverted, 120);
    const invertedIntervals = invertedThrows
      .slice(1)
      .map((entry, index) => entry.time - invertedThrows[index]!.time);
    expect(invertedIntervals.length).toBeGreaterThan(15);
    for (const interval of invertedIntervals) {
      expect(interval).toBeGreaterThanOrEqual(4 - 1e-6);
      expect(interval).toBeLessThanOrEqual(6 + BALANCE.fixedStepSeconds + 1e-6);
    }

    const minOnly = new MidpointAiController(1, { minIntervalSeconds: 4 });
    expect(minOnly.update(1, context)).not.toBeNull();
    expect(minOnly.update(3.59, context)).toBeNull();
    expect(minOnly.update(0.01, context)).not.toBeNull();

    const maxOnly = new MidpointAiController(1, { maxIntervalSeconds: 1.5 });
    expect(maxOnly.update(1, context)).not.toBeNull();
    expect(maxOnly.update(1.94, context)).toBeNull();
    expect(maxOnly.update(0.01, context)).not.toBeNull();

    const mutable: AiTuning = { minIntervalSeconds: 5, maxIntervalSeconds: 6, aimErrorMeters: 1 };
    const copied = new MidpointAiController(1, mutable);
    mutable.minIntervalSeconds = 50;
    mutable.maxIntervalSeconds = 60;
    expect(copied.update(1, context)).not.toBeNull();
    expect(copied.update(5.49, context)).toBeNull();
    expect(copied.update(0.01, context)).not.toBeNull();
  });
});
