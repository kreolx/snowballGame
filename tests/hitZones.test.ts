import { describe, expect, it } from 'vitest';
import { BALANCE, OPPONENT_POSITION, PLAYER_THROW_ORIGIN } from '../src/game/config/balance';
import { createThrowCommand, positionAt } from '../src/game/simulation/Ballistics';
import { findSweptHit } from '../src/game/simulation/HitZones';
import type { HitZone, Vec3 } from '../src/game/types';

const RADIUS = BALANCE.snowballRadius;
const GRAVITY: Vec3 = { x: 0, y: -BALANCE.gravity, z: 0 };

const HEAD_ZONE: HitZone = {
  kind: 'head',
  shape: 'circle',
  center: { x: OPPONENT_POSITION.x, y: 2.6, z: 0 },
  radius: 0.35,
};

const BODY_ZONE: HitZone = {
  kind: 'body',
  shape: 'box',
  min: { x: 4.65, y: 1.15, z: -0.25 },
  max: { x: 5.35, y: 2.25, z: 0.25 },
};

const LEGS_ZONE: HitZone = {
  kind: 'legs',
  shape: 'box',
  min: { x: 4.7, y: 0, z: -0.2 },
  max: { x: 5.3, y: 1.15, z: 0.2 },
};

const ZONES: readonly HitZone[] = [HEAD_ZONE, BODY_ZONE, LEGS_ZONE];

describe('findSweptHit', () => {
  it('detects a head circle contact accounting for snowball radius', () => {
    const hit = findSweptHit({ x: 0, y: 2.6, z: 0 }, { x: 10, y: 2.6, z: 0 }, RADIUS, ZONES);
    const combinedRadius = 0.35 + RADIUS;
    const expectedX = 5 - combinedRadius;

    expect(hit).not.toBeNull();
    expect(hit?.kind).toBe('head');
    expect(hit?.points).toBe(BALANCE.scoreByZone.head);
    expect(hit?.time).toBeCloseTo(expectedX / 10, 10);
    expect(hit?.position.x).toBeCloseTo(expectedX, 10);
    expect(hit?.position.y).toBeCloseTo(2.6, 10);
    expect(hit?.position.z).toBe(0);
  });

  it('accounts for Z offset when testing the head circle', () => {
    const combinedRadius = 0.35 + RADIUS;
    const offsetZ = 0.4;
    const expectedX = 5 - Math.sqrt(combinedRadius ** 2 - offsetZ ** 2);

    const hit = findSweptHit({ x: 0, y: 2.6, z: offsetZ }, { x: 10, y: 2.6, z: offsetZ }, RADIUS, [
      HEAD_ZONE,
    ]);

    expect(hit?.kind).toBe('head');
    expect(hit?.position.x).toBeCloseTo(expectedX, 10);
    expect(
      findSweptHit({ x: 0, y: 2.6, z: 0.5 }, { x: 10, y: 2.6, z: 0.5 }, RADIUS, [HEAD_ZONE]),
    ).toBeNull();
  });

  it('detects a body box contact on the expanded AABB', () => {
    const hit = findSweptHit({ x: 0, y: 1.7, z: 0 }, { x: 10, y: 1.7, z: 0 }, RADIUS, ZONES);
    const expectedX = 4.65 - RADIUS;

    expect(hit?.kind).toBe('body');
    expect(hit?.points).toBe(BALANCE.scoreByZone.body);
    expect(hit?.time).toBeCloseTo(expectedX / 10, 10);
    expect(hit?.position).toEqual({ x: expect.closeTo(expectedX, 10), y: 1.7, z: 0 });
  });

  it('expands box depth by the snowball radius on Z', () => {
    const insideExpandedZ = findSweptHit(
      { x: 0, y: 1.7, z: 0.35 },
      { x: 10, y: 1.7, z: 0.35 },
      RADIUS,
      ZONES,
    );
    const outsideExpandedZ = findSweptHit(
      { x: 0, y: 1.7, z: 0.45 },
      { x: 10, y: 1.7, z: 0.45 },
      RADIUS,
      ZONES,
    );

    expect(insideExpandedZ?.kind).toBe('body');
    expect(outsideExpandedZ).toBeNull();
  });

  it('detects the earliest box face on a vertical segment', () => {
    const hit = findSweptHit({ x: 5, y: 2.5, z: 0 }, { x: 5, y: 1.5, z: 0 }, RADIUS, [BODY_ZONE]);
    const topY = 2.25 + RADIUS;

    expect(hit?.kind).toBe('body');
    expect(hit?.time).toBeCloseTo(2.5 - topY, 10);
    expect(hit?.position.y).toBeCloseTo(topY, 10);
  });

  it('detects a legs box contact with base points from balance', () => {
    const hit = findSweptHit({ x: 0, y: 0.5, z: 0 }, { x: 10, y: 0.5, z: 0 }, RADIUS, ZONES);
    const expectedX = 4.7 - RADIUS;

    expect(hit?.kind).toBe('legs');
    expect(hit?.points).toBe(BALANCE.scoreByZone.legs);
    expect(hit?.time).toBeCloseTo(expectedX / 10, 10);
    expect(hit?.position.x).toBeCloseTo(expectedX, 10);
  });

  it('prevents high-speed tunneling when both step endpoints are outside a thin zone', () => {
    const thinHead: HitZone = {
      kind: 'head',
      shape: 'circle',
      center: { x: 5, y: 2.6, z: 0 },
      radius: 0.1,
    };

    const hit = findSweptHit({ x: 4.5, y: 2.6, z: 0 }, { x: 5.5, y: 2.6, z: 0 }, 0.05, [thinHead]);

    expect(hit?.kind).toBe('head');
    expect(hit?.time).toBeCloseTo(0.35, 10);
    expect(hit?.position.x).toBeCloseTo(4.85, 10);
  });

  it('hits the opponent during a fixed-step ballistic flight on the analytic trajectory', () => {
    const command = createThrowCommand(PLAYER_THROW_ORIGIN, {
      direction: 1,
      power: 0.5,
      angleRadians: BALANCE.minAngleRadians,
    });
    const step = BALANCE.fixedStepSeconds;
    let previous = positionAt(command.origin, command.velocity, GRAVITY, 0);
    let hit: ReturnType<typeof findSweptHit> = null;
    let hitSegment: { start: Vec3; end: Vec3 } | null = null;

    for (let stepIndex = 1; stepIndex <= 180; stepIndex += 1) {
      const elapsed = stepIndex * step;
      const next = positionAt(command.origin, command.velocity, GRAVITY, elapsed);
      const stepHit = findSweptHit(previous, next, RADIUS, ZONES);
      if (stepHit) {
        hit = stepHit;
        hitSegment = { start: previous, end: next };
        break;
      }
      previous = next;
    }

    expect(hit).not.toBeNull();
    expect(hitSegment).not.toBeNull();
    if (!hit || !hitSegment) {
      return;
    }
    expect(hit.points).toBe(BALANCE.scoreByZone[hit.kind]);
    for (const axis of ['x', 'y', 'z'] as const) {
      const expectedOnSegment =
        hitSegment.start[axis] + (hitSegment.end[axis] - hitSegment.start[axis]) * hit.time;
      expect(hit.position[axis]).toBeCloseTo(expectedOnSegment, 10);
    }
  });

  it.each([
    [
      'above the head',
      { x: 0, y: 4, z: 0 },
      { x: 10, y: 4, z: 0 },
    ],
    [
      'below the legs',
      { x: 0, y: -0.5, z: 0 },
      { x: 10, y: -0.5, z: 0 },
    ],
    [
      'stopping before the expanded head',
      { x: 0, y: 2.6, z: 0 },
      { x: 4.4, y: 2.6, z: 0 },
    ],
    [
      'moving away from the head',
      { x: 6, y: 2.6, z: 0 },
      { x: 10, y: 2.6, z: 0 },
    ],
  ])('returns null for a miss %s', (_label, start, end) => {
    expect(findSweptHit(start, end, RADIUS, ZONES)).toBeNull();
  });

  it('returns null for empty or non-finite inputs', () => {
    expect(findSweptHit({ x: 0, y: 2.6, z: 0 }, { x: 10, y: 2.6, z: 0 }, RADIUS, [])).toBeNull();
    expect(
      findSweptHit({ x: Number.NaN, y: 2.6, z: 0 }, { x: 10, y: 2.6, z: 0 }, RADIUS, ZONES),
    ).toBeNull();
    expect(
      findSweptHit(
        { x: 0, y: 2.6, z: 0 },
        { x: 10, y: 2.6, z: 0 },
        RADIUS,
        [
          {
            kind: 'head',
            shape: 'circle',
            center: { x: 5, y: Number.NaN, z: 0 },
            radius: 0.35,
          },
        ],
      ),
    ).toBeNull();
  });

  it('clamps a negative snowball radius to zero', () => {
    const hit = findSweptHit({ x: 0, y: 2.6, z: 0 }, { x: 10, y: 2.6, z: 0 }, -1, [HEAD_ZONE]);

    expect(hit?.kind).toBe('head');
    expect(hit?.position.x).toBeCloseTo(4.65, 10);
  });

  it.each([
    ['head', { x: 5, y: 2.6, z: 0 }, 'head', BALANCE.scoreByZone.head],
    ['body', { x: 5, y: 1.7, z: 0 }, 'body', BALANCE.scoreByZone.body],
    ['legs', { x: 5, y: 0.5, z: 0 }, 'legs', BALANCE.scoreByZone.legs],
  ] as const)('reports start-inside contact at time 0 for %s', (_label, start, kind, points) => {
    const hit = findSweptHit(start, { x: start.x + 1, y: start.y, z: start.z }, RADIUS, ZONES);

    expect(hit).toEqual({
      kind,
      points,
      position: start,
      time: 0,
    });
  });

  it('handles zero-length segments inside and outside zones', () => {
    const inside = { x: 5, y: 0.5, z: 0 };
    const outside = { x: 0, y: 0.5, z: 0 };

    expect(findSweptHit(inside, inside, RADIUS, ZONES)?.kind).toBe('legs');
    expect(findSweptHit(outside, outside, RADIUS, ZONES)).toBeNull();
  });

  it('returns only the single earliest hit when a segment crosses multiple zones', () => {
    const hit = findSweptHit({ x: 5, y: 3.2, z: 0 }, { x: 5, y: 0.5, z: 0 }, RADIUS, ZONES);

    expect(hit?.kind).toBe('head');
    expect(hit?.points).toBe(BALANCE.scoreByZone.head);
    expect(hit?.position.y).toBeCloseTo(2.6 + 0.35 + RADIUS, 10);
  });

  it('breaks start-inside ties deterministically by head, body, then legs', () => {
    const overlappingBody: HitZone = {
      kind: 'body',
      shape: 'box',
      min: { x: 4.7, y: 2.4, z: -0.2 },
      max: { x: 5.3, y: 2.8, z: 0.2 },
    };
    const overlappingLegs: HitZone = { ...overlappingBody, kind: 'legs' };
    const start = { x: 5, y: 2.6, z: 0 };
    const end = { x: 6, y: 2.6, z: 0 };

    expect(findSweptHit(start, end, RADIUS, [overlappingLegs, overlappingBody, HEAD_ZONE])?.kind).toBe(
      'head',
    );
    expect(findSweptHit(start, end, RADIUS, [HEAD_ZONE, overlappingBody, overlappingLegs])?.kind).toBe(
      'head',
    );
    expect(findSweptHit(start, end, RADIUS, [overlappingLegs, overlappingBody])?.kind).toBe('body');
  });

  it('breaks positive-time boundary ties deterministically regardless of zone order', () => {
    const seamBody: HitZone = {
      kind: 'body',
      shape: 'box',
      min: { x: 4.65, y: 2.4, z: -0.2 },
      max: { x: 5.3, y: 2.8, z: 0.2 },
    };
    const seamLegs: HitZone = { ...seamBody, kind: 'legs' };
    const start = { x: 0, y: 2.6, z: 0 };
    const end = { x: 10, y: 2.6, z: 0 };

    const headHit = findSweptHit(start, end, RADIUS, [seamLegs, seamBody, HEAD_ZONE]);
    expect(headHit?.kind).toBe('head');
    expect(headHit?.time).toBeCloseTo(0.451, 10);

    expect(findSweptHit(start, end, RADIUS, [seamLegs, seamBody])?.kind).toBe('body');
  });

  it('prefers a strictly earlier contact over zone priority', () => {
    const closerBody: HitZone = {
      kind: 'body',
      shape: 'box',
      min: { x: 4.5, y: 2.4, z: -0.2 },
      max: { x: 5.3, y: 2.8, z: 0.2 },
    };

    const hit = findSweptHit(
      { x: 0, y: 2.6, z: 0 },
      { x: 10, y: 2.6, z: 0 },
      RADIUS,
      [HEAD_ZONE, closerBody],
    );

    expect(hit?.kind).toBe('body');
    expect(hit?.position.x).toBeCloseTo(4.5 - RADIUS, 10);
  });
});
