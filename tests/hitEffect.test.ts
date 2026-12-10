import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Mesh, Points, SphereGeometry, Vector3 } from 'three';
import { BALANCE, OPPONENT_POSITION, PLAYER_POSITION } from '../src/game/config/balance';
import { PALETTE } from '../src/game/palette';
import { ActorView } from '../src/game/view/ActorView';
import { HIT_EFFECT_DURATION_SECONDS, HitEffectView } from '../src/game/view/HitEffectView';
import type { BufferGeometry, Object3D } from 'three';
import type { PointsMaterial } from 'three';
import type { Vec3 } from '../src/game/types';

interface EffectParts {
  points: Points<BufferGeometry, PointsMaterial>;
  chunks: InstancedMesh;
  ring: Mesh;
}

function getEffectParts(object: Object3D): EffectParts {
  let points: Points<BufferGeometry, PointsMaterial> | undefined;
  let chunks: InstancedMesh | undefined;
  let ring: Mesh | undefined;

  object.traverse((child) => {
    if (child instanceof Points) {
      points = child;
    } else if (child instanceof InstancedMesh) {
      chunks = child;
    } else if (child instanceof Mesh) {
      ring = child;
    }
  });

  if (!points || !chunks || !ring) {
    throw new Error('HitEffectView is missing expected primitive layers');
  }
  return { points, chunks, ring };
}

function getParticleSnapshot(points: Points<BufferGeometry, PointsMaterial>): number[][] {
  const position = points.geometry.getAttribute('position');
  const color = points.geometry.getAttribute('color');
  const snapshot: number[][] = [];

  for (let index = 0; index < position.count; index += 1) {
    snapshot.push([
      position.getX(index),
      position.getY(index),
      position.getZ(index),
      color.getW(index),
    ]);
  }
  return snapshot;
}

function findHeadMesh(actor: ActorView): Mesh<SphereGeometry> {
  let head: Mesh<SphereGeometry> | undefined;
  actor.object.traverse((child) => {
    if (
      child instanceof Mesh &&
      child.geometry instanceof SphereGeometry &&
      child.geometry.parameters.radius === 0.42
    ) {
      head = child;
    }
  });
  if (!head) {
    throw new Error('ActorView head sphere not found');
  }
  return head;
}

function getHeadWorldPosition(actor: ActorView): Vector3 {
  actor.object.updateMatrixWorld(true);
  return findHeadMesh(actor).getWorldPosition(new Vector3());
}

describe('HitEffectView', () => {
  it('starts hidden and ignores updates before the first play', () => {
    const effect = new HitEffectView();
    const { points, chunks } = getEffectParts(effect.object);

    expect(effect.object).toBeInstanceOf(Group);
    expect(effect.object.visible).toBe(false);
    expect(points.geometry.drawRange.count).toBe(0);
    expect(chunks.count).toBe(0);

    effect.update(0.2);
    expect(effect.object.visible).toBe(false);
    expect(points.geometry.drawRange.count).toBe(0);
  });

  it('exposes a friendly burst duration within 0.35-0.5 seconds', () => {
    expect(HIT_EFFECT_DURATION_SECONDS).toBeGreaterThanOrEqual(0.35);
    expect(HIT_EFFECT_DURATION_SECONDS).toBeLessThanOrEqual(0.5);

    const effect = new HitEffectView();
    effect.play({ x: 4.5, y: 2.7, z: 0 });
    expect(effect.object.visible).toBe(true);

    effect.update(0.34);
    expect(effect.object.visible).toBe(true);

    effect.update(HIT_EFFECT_DURATION_SECONDS - 0.34 - 0.001);
    expect(effect.object.visible).toBe(true);

    effect.update(0.002);
    expect(effect.object.visible).toBe(false);
  });

  it('spawns at the hit position, moves particles outward, fades alpha and applies gravity', () => {
    const effect = new HitEffectView();
    const { points } = getEffectParts(effect.object);
    const origin: Vec3 = { x: 4.5, y: 2.7, z: 0 };

    effect.play(origin);
    expect(effect.object.position.x).toBeCloseTo(origin.x, 10);
    expect(effect.object.position.y).toBeCloseTo(origin.y, 10);
    expect(effect.object.position.z).toBeCloseTo(origin.z, 10);
    expect(points.geometry.drawRange.count).toBeGreaterThan(0);

    const initial = getParticleSnapshot(points);
    const highestInitialY = Math.max(...initial.map((entry) => entry[1] ?? 0));
    expect(highestInitialY).toBeLessThan(0.1);
    for (const entry of initial.slice(0, points.geometry.drawRange.count)) {
      expect(entry[3]).toBeCloseTo(0.95, 5);
    }

    effect.update(0.05);
    const early = getParticleSnapshot(points);
    const risingIndex = early.reduce(
      (best, entry, index) => ((entry[1] ?? 0) > (early[best]?.[1] ?? 0) ? index : best),
      0,
    );

    effect.update(0.1);
    const mid = getParticleSnapshot(points);
    const distanceFromCenter = (entry: number[]): number =>
      Math.hypot(entry[0] ?? 0, entry[1] ?? 0, entry[2] ?? 0);
    const averageDistance = (snapshot: number[][]): number =>
      snapshot
        .slice(0, points.geometry.drawRange.count)
        .reduce((sum, entry) => sum + distanceFromCenter(entry), 0) /
      points.geometry.drawRange.count;

    expect(averageDistance(mid)).toBeGreaterThan(averageDistance(early) + 0.1);
    for (let index = 0; index < points.geometry.drawRange.count; index += 1) {
      expect(mid[index]?.[3] ?? 1).toBeLessThan(early[index]?.[3] ?? 0);
    }

    const risingEarlyVy = ((mid[risingIndex]?.[1] ?? 0) - (early[risingIndex]?.[1] ?? 0)) / 0.1;
    effect.update(0.1);
    const late = getParticleSnapshot(points);
    const risingLateVy = ((late[risingIndex]?.[1] ?? 0) - (mid[risingIndex]?.[1] ?? 0)) / 0.1;
    expect(risingLateVy).toBeLessThan(risingEarlyVy - 0.3);
  });

  it('restarts cleanly on repeated play without allocating new GPU resources', () => {
    const effect = new HitEffectView();
    const { points, chunks, ring } = getEffectParts(effect.object);
    const geometry = points.geometry;
    const material = points.material;
    const texture = material.map;
    const chunkGeometry = chunks.geometry;
    const chunkMaterial = chunks.material;

    effect.play({ x: -4.5, y: 1.6, z: 0 });
    effect.update(0.2);
    const fadedAlpha = getParticleSnapshot(points)[0]?.[3] ?? 1;
    expect(fadedAlpha).toBeLessThan(0.8);

    effect.play({ x: 4.6, y: 2.75, z: 0 });
    expect(effect.object.visible).toBe(true);
    expect(effect.object.position.x).toBeCloseTo(4.6, 10);
    expect(effect.object.position.y).toBeCloseTo(2.75, 10);
    expect(getParticleSnapshot(points)[0]?.[3]).toBeCloseTo(0.95, 5);
    expect(ring.visible).toBe(true);

    effect.update(0.3);
    expect(effect.object.visible).toBe(true);

    effect.update(HIT_EFFECT_DURATION_SECONDS - 0.3 + 0.001);
    expect(effect.object.visible).toBe(false);

    expect(points.geometry).toBe(geometry);
    expect(points.material).toBe(material);
    expect(points.material.map).toBe(texture);
    expect(chunks.geometry).toBe(chunkGeometry);
    expect(chunks.material).toBe(chunkMaterial);
  });

  it('stays frozen when update is not called (pause) and ignores zero or invalid deltas', () => {
    const effect = new HitEffectView();
    const { points } = getEffectParts(effect.object);

    effect.play({ x: 5, y: 2.2, z: 0 });
    effect.update(0.12);
    const frozen = getParticleSnapshot(points);

    effect.update(0);
    effect.update(-0.5);
    effect.update(Number.NaN);
    effect.update(Number.POSITIVE_INFINITY);
    expect(getParticleSnapshot(points)).toEqual(frozen);
    expect(effect.object.visible).toBe(true);

    effect.update(0.12);
    expect(getParticleSnapshot(points)).not.toEqual(frozen);
  });

  it('clears all particles and ring on reset and can be played again', () => {
    const effect = new HitEffectView();
    const { points, chunks, ring } = getEffectParts(effect.object);

    effect.play({ x: 5, y: 0.6, z: 0 });
    effect.update(0.15);
    expect(chunks.count).toBeGreaterThan(0);

    effect.reset();
    expect(effect.object.visible).toBe(false);
    expect(points.geometry.drawRange.count).toBe(0);
    expect(chunks.count).toBe(0);
    expect(ring.visible).toBe(false);
    for (const entry of getParticleSnapshot(points)) {
      expect(entry).toEqual([0, 0, 0, 0]);
    }

    effect.update(1);
    expect(effect.object.visible).toBe(false);

    effect.play({ x: -5, y: 2.76, z: 0 });
    expect(effect.object.visible).toBe(true);
    expect(effect.object.position.x).toBeCloseTo(-5, 10);
    expect(points.geometry.drawRange.count).toBeGreaterThan(0);
    expect(getParticleSnapshot(points)[0]?.[3]).toBeCloseTo(0.95, 5);
  });

  it('offers a reduced-motion mode with a gentle fade and no flying chunks', () => {
    const effect = new HitEffectView({ reducedMotion: true });
    const { points, chunks } = getEffectParts(effect.object);

    effect.play({ x: 5, y: 1.7, z: 0 });
    const fullCount = points.geometry.drawRange.count;
    expect(fullCount).toBeGreaterThan(0);
    expect(chunks.count).toBe(0);

    effect.update(0.15);
    const reducedSnapshot = getParticleSnapshot(points);
    const maxDrift = Math.max(
      ...reducedSnapshot
        .slice(0, fullCount)
        .map((entry) => Math.hypot(entry[0] ?? 0, entry[1] ?? 0, entry[2] ?? 0)),
    );
    expect(maxDrift).toBeLessThan(0.15);

    effect.update(HIT_EFFECT_DURATION_SECONDS - 0.15 + 0.01);
    expect(effect.object.visible).toBe(false);

    effect.setReducedMotion(false);
    effect.play({ x: 5, y: 1.7, z: 0 });
    expect(points.geometry.drawRange.count).toBeGreaterThan(fullCount);
    expect(chunks.count).toBeGreaterThan(0);
  });

  it('ignores non-finite play positions and stays inert after dispose', () => {
    const effect = new HitEffectView();
    const parent = new Group();
    parent.add(effect.object);

    effect.play({ x: Number.NaN, y: 1, z: 0 });
    expect(effect.object.visible).toBe(false);

    effect.play({ x: 1, y: 1, z: 0 });
    expect(effect.object.visible).toBe(true);

    effect.dispose();
    expect(effect.object.visible).toBe(false);
    expect(effect.object.parent).toBeNull();

    effect.play({ x: 1, y: 1, z: 0 });
    effect.update(0.1);
    expect(effect.object.visible).toBe(false);
    effect.dispose();
  });
});

describe('ActorView reactions', () => {
  it('keeps hit zones and dimensions stable across hits, throws and resets', () => {
    const actor = new ActorView(OPPONENT_POSITION, PALETTE.warmGold, -1);
    const initialZones = actor.getHitZones();

    expect(initialZones).toHaveLength(3);
    const headZone = initialZones.find((zone) => zone.kind === 'head');
    expect(headZone).toEqual({
      kind: 'head',
      shape: 'circle',
      center: { x: OPPONENT_POSITION.x, y: OPPONENT_POSITION.y + 2.76, z: OPPONENT_POSITION.z },
      radius: 0.42,
    });

    const copy = actor.getHitZones();
    copy.length = 0;
    expect(actor.getHitZones()).toHaveLength(3);

    actor.playHit();
    actor.playThrow();
    for (let index = 0; index < 30; index += 1) {
      actor.update(1 / 60);
      expect(actor.getHitZones()).toEqual(initialZones);
    }

    actor.reset();
    expect(actor.getHitZones()).toEqual(initialZones);
  });

  it('leans forward toward the opponent on throw and keeps the head inside its hit radius', () => {
    const player = new ActorView(PLAYER_POSITION, PALETTE.warmRed, 1);
    const opponent = new ActorView(OPPONENT_POSITION, PALETTE.warmGold, -1);
    const playerHeadZone = player.getHitZones().find((zone) => zone.kind === 'head');
    const opponentHeadZone = opponent.getHitZones().find((zone) => zone.kind === 'head');
    if (playerHeadZone?.shape !== 'circle' || opponentHeadZone?.shape !== 'circle') {
      throw new Error('Expected circle head zones');
    }

    const playerRest = getHeadWorldPosition(player);
    const opponentRest = getHeadWorldPosition(opponent);
    expect(playerRest.distanceTo(new Vector3(
      playerHeadZone.center.x,
      playerHeadZone.center.y,
      playerHeadZone.center.z,
    ))).toBeCloseTo(0, 6);
    expect(opponentRest.distanceTo(new Vector3(
      opponentHeadZone.center.x,
      opponentHeadZone.center.y,
      opponentHeadZone.center.z,
    ))).toBeCloseTo(0, 6);

    player.playThrow();
    opponent.playThrow();
    player.update(0.15);
    opponent.update(0.15);

    const playerThrowHead = getHeadWorldPosition(player);
    const opponentThrowHead = getHeadWorldPosition(opponent);
    expect(playerThrowHead.x).toBeGreaterThan(playerRest.x + 0.03);
    expect(opponentThrowHead.x).toBeLessThan(opponentRest.x - 0.03);
    expect(playerThrowHead.distanceTo(playerRest)).toBeLessThan(BALANCE.snowballRadius);
    expect(opponentThrowHead.distanceTo(opponentRest)).toBeLessThan(BALANCE.snowballRadius);

    player.playHit();
    opponent.playHit();
    for (let index = 0; index < 12; index += 1) {
      player.update(1 / 60);
      opponent.update(1 / 60);
      expect(getHeadWorldPosition(player).distanceTo(playerRest)).toBeLessThan(BALANCE.snowballRadius * 1.5);
      expect(getHeadWorldPosition(opponent).distanceTo(opponentRest)).toBeLessThan(
        BALANCE.snowballRadius * 1.5,
      );
    }

    player.update(1);
    opponent.update(1);
    expect(getHeadWorldPosition(player).distanceTo(playerRest)).toBeCloseTo(0, 6);
    expect(getHeadWorldPosition(opponent).distanceTo(opponentRest)).toBeCloseTo(0, 6);
    expect(player.object.position.y).toBe(PLAYER_POSITION.y);
    expect(opponent.object.position.y).toBe(OPPONENT_POSITION.y);
  });

  it('restores the exact rest pose immediately on reset and ignores invalid deltas', () => {
    const actor = new ActorView(PLAYER_POSITION, PALETTE.warmRed, 1);
    const rest = getHeadWorldPosition(actor);

    actor.playHit();
    actor.update(0.1);
    expect(getHeadWorldPosition(actor).distanceTo(rest)).toBeGreaterThan(0.005);

    actor.reset();
    expect(getHeadWorldPosition(actor).distanceTo(rest)).toBeCloseTo(0, 6);
    expect(actor.object.position.y).toBe(PLAYER_POSITION.y);

    actor.update(Number.NaN);
    actor.update(-1);
    expect(getHeadWorldPosition(actor).distanceTo(rest)).toBeCloseTo(0, 6);
  });
});
