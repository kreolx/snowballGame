import { BALANCE } from '../config/balance';
import type {
  BoxHitZone,
  CircleHitZone,
  HitResult,
  HitZone,
  HitZoneKind,
  Vec3,
} from '../types';

const AXES = ['x', 'y', 'z'] as const;
const ZONE_PRIORITY: Readonly<Record<HitZoneKind, number>> = {
  head: 0,
  body: 1,
  legs: 2,
};
const TIME_EPSILON = 1e-9;

function isFiniteVec3(vector: Vec3): boolean {
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z);
}

function findCircleContactTime(
  start: Vec3,
  delta: Vec3,
  radius: number,
  zone: CircleHitZone,
): number | null {
  if (!isFiniteVec3(zone.center) || !Number.isFinite(zone.radius)) {
    return null;
  }

  const combinedRadius = Math.max(0, zone.radius) + radius;
  const mx = start.x - zone.center.x;
  const my = start.y - zone.center.y;
  const mz = start.z - zone.center.z;
  const c = mx * mx + my * my + mz * mz - combinedRadius * combinedRadius;

  if (c <= 0) {
    return 0;
  }

  const a = delta.x * delta.x + delta.y * delta.y + delta.z * delta.z;
  if (a === 0) {
    return null;
  }

  const b = 2 * (mx * delta.x + my * delta.y + mz * delta.z);
  if (b >= 0) {
    return null;
  }

  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) {
    return null;
  }

  const time = (2 * c) / (-b + Math.sqrt(discriminant));
  if (time < 0 || time > 1 + TIME_EPSILON) {
    return null;
  }
  return Math.min(1, time);
}

function findBoxContactTime(
  start: Vec3,
  delta: Vec3,
  radius: number,
  zone: BoxHitZone,
): number | null {
  if (!isFiniteVec3(zone.min) || !isFiniteVec3(zone.max)) {
    return null;
  }

  let enterTime = 0;
  let exitTime = 1;

  for (const axis of AXES) {
    const boundA = zone.min[axis];
    const boundB = zone.max[axis];
    const low = Math.min(boundA, boundB) - radius;
    const high = Math.max(boundA, boundB) + radius;
    const origin = start[axis];
    const direction = delta[axis];

    if (direction === 0) {
      if (origin < low || origin > high) {
        return null;
      }
      continue;
    }

    const inverseDirection = 1 / direction;
    const timeA = (low - origin) * inverseDirection;
    const timeB = (high - origin) * inverseDirection;
    enterTime = Math.max(enterTime, Math.min(timeA, timeB));
    exitTime = Math.min(exitTime, Math.max(timeA, timeB));

    if (enterTime > exitTime) {
      return null;
    }
  }

  return enterTime;
}

function findZoneContactTime(
  start: Vec3,
  delta: Vec3,
  snowballRadius: number,
  zone: HitZone,
): number | null {
  if (zone.shape === 'circle') {
    return findCircleContactTime(start, delta, snowballRadius, zone);
  }
  return findBoxContactTime(start, delta, snowballRadius, zone);
}

export function findSweptHit(
  previousPosition: Vec3,
  nextPosition: Vec3,
  snowballRadius: number,
  zones: readonly HitZone[],
): HitResult | null {
  if (!isFiniteVec3(previousPosition) || !isFiniteVec3(nextPosition)) {
    return null;
  }

  const radius = Number.isFinite(snowballRadius) ? Math.max(0, snowballRadius) : 0;
  const delta: Vec3 = {
    x: nextPosition.x - previousPosition.x,
    y: nextPosition.y - previousPosition.y,
    z: nextPosition.z - previousPosition.z,
  };

  let earliestTime = Number.POSITIVE_INFINITY;
  const candidates: Array<{ result: HitResult; index: number }> = [];

  for (let index = 0; index < zones.length; index += 1) {
    const zone = zones[index];
    if (!zone) {
      continue;
    }
    const time = findZoneContactTime(previousPosition, delta, radius, zone);
    if (time === null) {
      continue;
    }
    earliestTime = Math.min(earliestTime, time);
    candidates.push({
      result: {
        kind: zone.kind,
        points: BALANCE.scoreByZone[zone.kind],
        position: {
          x: previousPosition.x + delta.x * time,
          y: previousPosition.y + delta.y * time,
          z: previousPosition.z + delta.z * time,
        },
        time,
      },
      index,
    });
  }

  let best: { result: HitResult; index: number } | null = null;
  for (const candidate of candidates) {
    if (candidate.result.time > earliestTime + TIME_EPSILON) {
      continue;
    }
    if (best === null) {
      best = candidate;
      continue;
    }
    const priority = ZONE_PRIORITY[candidate.result.kind];
    const bestPriority = ZONE_PRIORITY[best.result.kind];
    if (
      priority < bestPriority ||
      (priority === bestPriority &&
        (candidate.result.time < best.result.time ||
          (candidate.result.time === best.result.time && candidate.index < best.index)))
    ) {
      best = candidate;
    }
  }

  return best === null ? null : best.result;
}
