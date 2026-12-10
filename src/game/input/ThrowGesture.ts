import { BALANCE } from '../config/balance';
import type { ScreenPoint, ThrowParameters } from '../types';

export interface ScreenViewport {
  width: number;
  height: number;
}

export interface GestureState {
  start: ScreenPoint;
  current: ScreenPoint;
  distanceCssPx: number;
  canThrow: boolean;
  parameters: ThrowParameters;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isFinitePoint(point: ScreenPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function resolveThrowGesture(
  start: ScreenPoint,
  current: ScreenPoint,
  viewport: ScreenViewport,
): GestureState {
  const hasValidViewport =
    isPositiveFinite(viewport.width) && isPositiveFinite(viewport.height);
  const hasValidPoints = isFinitePoint(start) && isFinitePoint(current);

  const dx = hasValidPoints ? current.x - start.x : 0;
  const dyUp = hasValidPoints ? start.y - current.y : 0;
  const distanceCssPx = Math.sqrt(dx * dx + dyUp * dyUp);

  const shortSide = hasValidViewport ? Math.min(viewport.width, viewport.height) : 0;
  const maxDragDistance = BALANCE.maxDragShortSideRatio * shortSide;
  const maxVerticalDrag = BALANCE.maxVerticalShortSideRatio * shortSide;

  const normalizedPower =
    maxDragDistance > 0 ? clamp(distanceCssPx / maxDragDistance, 0, 1) : 0;
  const power = normalizedPower ** BALANCE.powerExponent;

  const angleRatio = maxVerticalDrag > 0 ? clamp(dyUp / maxVerticalDrag, 0, 1) : 0;
  const angleRadians =
    BALANCE.minAngleRadians + angleRatio * (BALANCE.maxAngleRadians - BALANCE.minAngleRadians);

  return {
    start: { x: start.x, y: start.y },
    current: { x: current.x, y: current.y },
    distanceCssPx,
    canThrow: hasValidViewport && hasValidPoints && distanceCssPx >= BALANCE.minDragCssPx,
    parameters: {
      direction: dx < 0 ? -1 : 1,
      power,
      angleRadians,
    },
  };
}
