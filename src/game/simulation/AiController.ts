import { BALANCE } from '../config/balance';
import { createThrowCommand } from './Ballistics';
import { SeededRandom } from './Random';
import type { HitZone, HitZoneKind, ThrowCommand, Vec3 } from '../types';

export interface AiUpdateContext {
  canThrow: boolean;
  origin: Vec3;
  targetZones: readonly HitZone[];
}

export interface AiTuning {
  minIntervalSeconds?: number;
  maxIntervalSeconds?: number;
  aimErrorMeters?: number;
}

interface ResolvedAiTuning {
  minIntervalSeconds: number;
  maxIntervalSeconds: number;
  aimErrorMeters: number;
}

interface BallisticSolution {
  direction: -1 | 1;
  angleRadians: number;
  speed: number;
}

const ZONE_ORDER: readonly HitZoneKind[] = ['head', 'body', 'legs'];
const MIN_PREFERRED_ANGLE = clamp(
  (35 * Math.PI) / 180,
  BALANCE.minAngleRadians,
  BALANCE.maxAngleRadians,
);
const MAX_PREFERRED_ANGLE = clamp(
  (50 * Math.PI) / 180,
  BALANCE.minAngleRadians,
  BALANCE.maxAngleRadians,
);
const MID_PREFERRED_ANGLE = (MIN_PREFERRED_ANGLE + MAX_PREFERRED_ANGLE) / 2;
const MIN_HORIZONTAL_DISTANCE_METERS = 1e-6;
const TIMER_EPSILON_SECONDS = 1e-9;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteVec3(vector: Vec3): boolean {
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z);
}

function sanitizePositiveFinite(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function sanitizeNonNegativeFinite(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function resolveAiTuning(tuning?: AiTuning): ResolvedAiTuning {
  const min = sanitizePositiveFinite(tuning?.minIntervalSeconds, BALANCE.aiMinThrowIntervalSeconds);
  const max = sanitizePositiveFinite(tuning?.maxIntervalSeconds, BALANCE.aiMaxThrowIntervalSeconds);
  return {
    minIntervalSeconds: Math.min(min, max),
    maxIntervalSeconds: Math.max(min, max),
    aimErrorMeters: sanitizeNonNegativeFinite(tuning?.aimErrorMeters, BALANCE.aiAimErrorMeters),
  };
}

function getZoneCenter(zone: HitZone): Vec3 | null {
  if (zone.shape === 'circle') {
    return isFiniteVec3(zone.center) ? { ...zone.center } : null;
  }
  if (!isFiniteVec3(zone.min) || !isFiniteVec3(zone.max)) {
    return null;
  }
  return {
    x: (zone.min.x + zone.max.x) / 2,
    y: (zone.min.y + zone.max.y) / 2,
    z: (zone.min.z + zone.max.z) / 2,
  };
}

function compareAngleCandidates(candidate: number, current: number): number {
  const score = (angle: number): readonly [number, number, number] => {
    const outsidePreferred =
      angle < MIN_PREFERRED_ANGLE || angle > MAX_PREFERRED_ANGLE ? 1 : 0;
    const outsideAllowed =
      angle < BALANCE.minAngleRadians || angle > BALANCE.maxAngleRadians ? 1 : 0;
    const preferenceError =
      outsidePreferred === 0
        ? Math.abs(angle - MID_PREFERRED_ANGLE)
        : angle < MIN_PREFERRED_ANGLE
          ? MIN_PREFERRED_ANGLE - angle
          : angle - MAX_PREFERRED_ANGLE;
    return [outsidePreferred, outsideAllowed, preferenceError];
  };

  const a = score(candidate);
  const b = score(current);
  for (let index = 0; index < 3; index += 1) {
    const left = a[index]!;
    const right = b[index]!;
    if (left !== right) {
      return left - right;
    }
  }
  return 0;
}

function solveBallistics(origin: Vec3, target: Vec3): BallisticSolution {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const direction: -1 | 1 = dx < 0 ? -1 : 1;
  const distance = Math.abs(dx);
  const gravity = BALANCE.gravity;

  if (distance < MIN_HORIZONTAL_DISTANCE_METERS) {
    return {
      direction,
      angleRadians: MID_PREFERRED_ANGLE,
      speed: clamp(Math.sqrt(Math.max(0, dy) * gravity), BALANCE.minSpeed, BALANCE.maxSpeed),
    };
  }

  const cosMid = Math.cos(MID_PREFERRED_ANGLE);
  const denominatorMid =
    Math.sin(2 * MID_PREFERRED_ANGLE) - ((2 * dy) / distance) * cosMid * cosMid;

  let speed: number;
  if (denominatorMid > 0) {
    const preferredSpeed = Math.sqrt((gravity * distance) / denominatorMid);
    if (preferredSpeed >= BALANCE.minSpeed && preferredSpeed <= BALANCE.maxSpeed) {
      return { direction, angleRadians: MID_PREFERRED_ANGLE, speed: preferredSpeed };
    }
    speed = preferredSpeed < BALANCE.minSpeed ? BALANCE.minSpeed : BALANCE.maxSpeed;
  } else {
    speed = BALANCE.maxSpeed;
  }

  const speedSquared = speed * speed;
  const discriminant =
    speedSquared * speedSquared -
    gravity * gravity * distance * distance -
    2 * gravity * dy * speedSquared;

  if (discriminant < 0) {
    const optimalAngle = Math.PI / 4 + Math.atan2(dy, distance) / 2;
    return {
      direction,
      angleRadians:
        speed === BALANCE.minSpeed
          ? MID_PREFERRED_ANGLE
          : clamp(optimalAngle, BALANCE.minAngleRadians, BALANCE.maxAngleRadians),
      speed,
    };
  }

  const root = Math.sqrt(discriminant);
  const candidates = [
    Math.atan((speedSquared - root) / (gravity * distance)),
    Math.atan((speedSquared + root) / (gravity * distance)),
  ].filter((angle) => Number.isFinite(angle));

  let bestAngle = MID_PREFERRED_ANGLE;
  for (const angle of candidates) {
    if (compareAngleCandidates(angle, bestAngle) < 0) {
      bestAngle = angle;
    }
  }

  return {
    direction,
    angleRadians: clamp(bestAngle, BALANCE.minAngleRadians, BALANCE.maxAngleRadians),
    speed,
  };
}

export class AiController {
  protected random: SeededRandom;
  private seed: number;
  private readonly tuning: ResolvedAiTuning;
  private elapsedSeconds = 0;
  private nextThrowDelaySeconds: number = BALANCE.aiInitialDelaySeconds;

  constructor(seed: number = BALANCE.aiSeed, tuning?: AiTuning) {
    this.seed = seed;
    this.tuning = resolveAiTuning(tuning);
    this.random = this.createRandom(seed);
    this.reset(seed);
  }

  reset(seed?: number): void {
    if (seed !== undefined) {
      this.seed = seed;
    }
    this.random.reset(this.seed);
    this.elapsedSeconds = 0;
    this.nextThrowDelaySeconds = BALANCE.aiInitialDelaySeconds;
  }

  update(deltaSeconds: number, context: AiUpdateContext): ThrowCommand | null {
    if (!context.canThrow) {
      return null;
    }

    const delta = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
    this.elapsedSeconds += delta;
    if (this.elapsedSeconds + TIMER_EPSILON_SECONDS < this.nextThrowDelaySeconds) {
      return null;
    }

    const command = this.createThrow(context);
    if (command === null) {
      return null;
    }

    this.elapsedSeconds = 0;
    this.nextThrowDelaySeconds = this.random.range(
      this.tuning.minIntervalSeconds,
      this.tuning.maxIntervalSeconds,
    );
    return command;
  }

  protected createRandom(seed: number): SeededRandom {
    return new SeededRandom(seed);
  }

  protected sampleAimError(): number {
    return this.random.range(-this.tuning.aimErrorMeters, this.tuning.aimErrorMeters);
  }

  private createThrow(context: AiUpdateContext): ThrowCommand | null {
    if (!isFiniteVec3(context.origin)) {
      return null;
    }

    const zone = this.selectZone(context.targetZones);
    if (zone === null) {
      return null;
    }

    const center = getZoneCenter(zone);
    if (center === null) {
      return null;
    }

    const direction: -1 | 1 = center.x < context.origin.x ? -1 : 1;
    const rawAimX = center.x + this.sampleAimError();
    const forwardDistance = Math.max(
      MIN_HORIZONTAL_DISTANCE_METERS,
      direction * (rawAimX - context.origin.x),
    );
    const aimPoint: Vec3 = {
      x: context.origin.x + direction * forwardDistance,
      y: center.y + this.sampleAimError(),
      z: center.z,
    };
    if (!isFiniteVec3(aimPoint)) {
      return null;
    }

    const solution = solveBallistics(context.origin, aimPoint);
    if (!Number.isFinite(solution.speed) || !Number.isFinite(solution.angleRadians)) {
      return null;
    }

    const speedRange = BALANCE.maxSpeed - BALANCE.minSpeed;
    const power = speedRange > 0 ? (solution.speed - BALANCE.minSpeed) / speedRange : 0;
    return createThrowCommand(context.origin, {
      direction: solution.direction,
      power,
      angleRadians: solution.angleRadians,
    });
  }

  private selectZone(zones: readonly HitZone[]): HitZone | null {
    const available: Array<{ zone: HitZone; weight: number }> = [];
    let totalWeight = 0;

    for (const kind of ZONE_ORDER) {
      const zone = zones.find((candidate) => candidate.kind === kind);
      if (!zone || getZoneCenter(zone) === null) {
        continue;
      }
      const weight = BALANCE.aiTargetWeights[kind];
      if (!Number.isFinite(weight) || weight <= 0) {
        continue;
      }
      available.push({ zone, weight });
      totalWeight += weight;
    }

    if (available.length === 0 || totalWeight <= 0) {
      return null;
    }

    let roll = this.random.next() * totalWeight;
    for (let index = 0; index < available.length; index += 1) {
      const entry = available[index]!;
      if (index === available.length - 1 || roll < entry.weight) {
        return entry.zone;
      }
      roll -= entry.weight;
    }
    return null;
  }
}
