export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export type HitZoneKind = 'head' | 'body' | 'legs';
export type Participant = 'player' | 'ai';

export interface CircleHitZone {
  kind: HitZoneKind;
  shape: 'circle';
  center: Vec3;
  radius: number;
}

export interface BoxHitZone {
  kind: HitZoneKind;
  shape: 'box';
  min: Vec3;
  max: Vec3;
}

export type HitZone = CircleHitZone | BoxHitZone;

export interface HitResult {
  kind: HitZoneKind;
  points: number;
  position: Vec3;
  time: number;
}

export interface ThrowCommand {
  origin: Vec3;
  velocity: Vec3;
}

export interface ThrowParameters {
  direction: -1 | 1;
  power: number;
  angleRadians: number;
}
