import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Points,
  PointsMaterial,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x141a3d;
const FOG_COLOR = 0x252e5c;
const STAR_COUNT = 140;

interface HummockSpec {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  shade: number;
}

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

function pseudoRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

const HUMMOCKS: readonly HummockSpec[] = [
  { x: -7.2, z: -5.8, sx: 1.6, sy: 1.0, sz: 0.9, rx: 0.2, ry: 0.5, rz: 0.38, shade: 0 },
  { x: -9.5, z: -7.8, sx: 2.0, sy: 1.4, sz: 1.0, rx: -0.15, ry: 1.2, rz: -0.42, shade: 1 },
  { x: -7.6, z: -10.5, sx: 1.4, sy: 0.9, sz: 0.8, rx: 0.25, ry: 0.2, rz: 0.45, shade: 2 },
  { x: -11.5, z: -12.0, sx: 2.3, sy: 1.7, sz: 1.1, rx: 0.1, ry: 2.0, rz: -0.35, shade: 0 },
  { x: -8.8, z: -15.5, sx: 1.7, sy: 1.2, sz: 0.9, rx: -0.2, ry: 0.8, rz: 0.4, shade: 1 },
  { x: -12.8, z: -18.0, sx: 2.5, sy: 1.9, sz: 1.2, rx: 0.15, ry: 1.5, rz: -0.3, shade: 2 },
  { x: -9.8, z: -21.5, sx: 1.9, sy: 1.4, sz: 1.0, rx: -0.1, ry: 0.4, rz: 0.36, shade: 0 },
  { x: -14.2, z: -23.5, sx: 2.6, sy: 2.0, sz: 1.3, rx: 0.2, ry: 1.1, rz: -0.4, shade: 1 },
  { x: 7.0, z: -6.2, sx: 1.5, sy: 1.0, sz: 0.9, rx: -0.2, ry: 1.0, rz: -0.4, shade: 1 },
  { x: 9.6, z: -8.2, sx: 2.1, sy: 1.5, sz: 1.0, rx: 0.15, ry: 0.3, rz: 0.38, shade: 2 },
  { x: 7.5, z: -11.0, sx: 1.4, sy: 0.95, sz: 0.8, rx: -0.22, ry: 1.7, rz: -0.44, shade: 0 },
  { x: 11.6, z: -12.8, sx: 2.4, sy: 1.8, sz: 1.1, rx: -0.1, ry: 0.9, rz: 0.34, shade: 1 },
  { x: 8.9, z: -16.0, sx: 1.8, sy: 1.25, sz: 0.9, rx: 0.18, ry: 2.2, rz: -0.4, shade: 2 },
  { x: 12.6, z: -18.5, sx: 2.5, sy: 1.9, sz: 1.2, rx: -0.15, ry: 0.6, rz: 0.32, shade: 0 },
  { x: 9.6, z: -22.0, sx: 1.9, sy: 1.4, sz: 1.0, rx: 0.12, ry: 1.4, rz: -0.36, shade: 1 },
  { x: 14.0, z: -24.0, sx: 2.6, sy: 2.0, sz: 1.3, rx: -0.18, ry: 0.2, rz: 0.38, shade: 2 },
  { x: -5.2, z: -17.5, sx: 1.8, sy: 1.4, sz: 1.0, rx: 0.2, ry: 0.7, rz: 0.42, shade: 2 },
  { x: -2.4, z: -20.5, sx: 2.0, sy: 1.7, sz: 1.1, rx: -0.15, ry: 1.9, rz: -0.36, shade: 0 },
  { x: 0.6, z: -18.5, sx: 1.6, sy: 1.3, sz: 0.9, rx: 0.22, ry: 0.4, rz: 0.4, shade: 1 },
  { x: 3.2, z: -21.5, sx: 2.1, sy: 1.8, sz: 1.1, rx: -0.18, ry: 1.3, rz: -0.42, shade: 2 },
  { x: 5.8, z: -18.0, sx: 1.7, sy: 1.35, sz: 0.95, rx: 0.16, ry: 2.5, rz: 0.38, shade: 0 },
  { x: 0.0, z: -24.5, sx: 2.4, sy: 2.1, sz: 1.2, rx: -0.12, ry: 0.9, rz: -0.34, shade: 1 },
  { x: -6.8, z: -24.0, sx: 1.9, sy: 1.5, sz: 1.0, rx: 0.2, ry: 1.6, rz: 0.36, shade: 0 },
  { x: 6.6, z: -25.0, sx: 2.0, sy: 1.6, sz: 1.05, rx: -0.2, ry: 0.5, rz: -0.38, shade: 2 },
];

const ICE_SHARDS = [
  { x: -6.4, z: -7.0, sy: 1.2, tilt: 0.28 },
  { x: -10.6, z: -9.6, sy: 1.6, tilt: -0.24 },
  { x: -8.0, z: -13.4, sy: 1.1, tilt: 0.32 },
  { x: -11.0, z: -16.8, sy: 1.7, tilt: -0.2 },
  { x: 6.3, z: -7.6, sy: 1.25, tilt: -0.3 },
  { x: 10.5, z: -10.2, sy: 1.55, tilt: 0.22 },
  { x: 7.8, z: -14.2, sy: 1.15, tilt: -0.28 },
  { x: 11.2, z: -17.2, sy: 1.75, tilt: 0.2 },
  { x: -1.2, z: -19.2, sy: 1.5, tilt: 0.24 },
  { x: 2.0, z: -23.0, sy: 1.65, tilt: -0.22 },
] as const;

const DISTANT_PEAKS = [
  { x: -18, z: -40, height: 8, radius: 5 },
  { x: -6, z: -44, height: 10, radius: 6 },
  { x: 7, z: -42, height: 9, radius: 5.5 },
  { x: 19, z: -38, height: 7, radius: 4.5 },
] as const;

const DRIFTS = [
  { x: -3.5, z: -9.5, sx: 3.2, sy: 0.55, sz: 1.8 },
  { x: 3.8, z: -11.5, sx: 3.5, sy: 0.6, sz: 1.9 },
  { x: -1.5, z: -15.5, sx: 3.8, sy: 0.65, sz: 2.0 },
  { x: 1.8, z: -19.5, sx: 4.0, sy: 0.7, sz: 2.2 },
] as const;

function createStars(): Points<BufferGeometry, PointsMaterial> {
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const palette = [new Color(0xeef4ff), new Color(0xbfd0ff), new Color(0xfff2d8)] as const;

  for (let index = 0; index < STAR_COUNT; index += 1) {
    positions[index * 3] = (pseudoRandom(index * 3 + 1) - 0.5) * 72;
    positions[index * 3 + 1] = 5 + pseudoRandom(index * 3 + 2) * 23;
    positions[index * 3 + 2] = -34 - pseudoRandom(index * 3 + 3) * 24;

    const tint = cycle(palette, Math.floor(pseudoRandom(index * 7 + 5) * palette.length));
    const brightness = 0.55 + pseudoRandom(index * 5 + 9) * 0.45;
    colors[index * 3] = tint.r * brightness;
    colors[index * 3 + 1] = tint.g * brightness;
    colors[index * 3 + 2] = tint.b * brightness;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));

  const material = new PointsMaterial({
    vertexColors: true,
    size: 1.7,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    fog: false,
  });

  const stars = new Points(geometry, material);
  stars.frustumCulled = false;
  return stars;
}

export function buildPolarNightEnvironment(): EnvironmentBuild {
  const root = new Group();

  const hummockMaterials = [
    new MeshStandardMaterial({
      color: 0x3b5a8f,
      emissive: 0x101c38,
      emissiveIntensity: 0.3,
      roughness: 0.55,
      metalness: 0.05,
      flatShading: true,
    }),
    new MeshStandardMaterial({
      color: 0x4f79b0,
      emissive: 0x142448,
      emissiveIntensity: 0.3,
      roughness: 0.5,
      metalness: 0.05,
      flatShading: true,
    }),
    new MeshStandardMaterial({
      color: 0x6f9cc9,
      emissive: 0x182c52,
      emissiveIntensity: 0.28,
      roughness: 0.45,
      metalness: 0.08,
      flatShading: true,
    }),
  ] as const;
  const shardMaterial = new MeshStandardMaterial({
    color: 0x7fb0dd,
    emissive: 0x1a315c,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.1,
    flatShading: true,
  });
  const peakMaterial = new MeshStandardMaterial({
    color: 0x2c3f73,
    roughness: 0.9,
    metalness: 0,
    flatShading: true,
  });
  const driftMaterial = new MeshStandardMaterial({
    color: 0x2a3c6b,
    roughness: 1,
    metalness: 0,
  });

  root.add(createStars());

  const moon = new Mesh(
    new CircleGeometry(1.7, 20),
    new MeshBasicMaterial({ color: 0xe4ebff, fog: false }),
  );
  moon.position.set(-8.5, 13.5, -50);
  root.add(moon);

  const moonHalo = new Mesh(
    new CircleGeometry(2.6, 20),
    new MeshBasicMaterial({
      color: 0x8fa8e8,
      transparent: true,
      opacity: 0.22,
      fog: false,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  moonHalo.position.set(-8.5, 13.5, -50.2);
  root.add(moonHalo);

  const hummockGeometry = new BoxGeometry(1, 1, 1);
  for (const spec of HUMMOCKS) {
    const block = new Mesh(hummockGeometry, cycle(hummockMaterials, spec.shade) as Material);
    block.scale.set(spec.sx, spec.sy, spec.sz);
    block.position.set(spec.x, spec.sy * 0.38, spec.z);
    block.rotation.set(spec.rx, spec.ry, spec.rz);
    block.castShadow = true;
    block.receiveShadow = true;
    root.add(block);
  }

  for (const shardSpec of ICE_SHARDS) {
    const shard = new Mesh(new OctahedronGeometry(1, 0), shardMaterial);
    shard.scale.set(shardSpec.sy * 0.24, shardSpec.sy, shardSpec.sy * 0.24);
    shard.position.set(shardSpec.x, shardSpec.sy * 0.55, shardSpec.z);
    shard.rotation.set(shardSpec.tilt * 0.6, shardSpec.x * 0.4, shardSpec.tilt);
    shard.castShadow = true;
    root.add(shard);
  }

  for (const peak of DISTANT_PEAKS) {
    const mountain = new Mesh(new ConeGeometry(peak.radius, peak.height, 5), peakMaterial);
    mountain.position.set(peak.x, peak.height * 0.48, peak.z);
    mountain.rotation.y = peak.x * 0.15;
    root.add(mountain);
  }

  for (const drift of DRIFTS) {
    const mound = new Mesh(new SphereGeometry(1, 10, 6), driftMaterial);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.position.set(drift.x, -drift.sy * 0.3, drift.z);
    mound.receiveShadow = true;
    root.add(mound);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x5a6db0,
    hemisphereGroundColor: 0x1b2447,
    hemisphereIntensity: 0.95,
    sunColor: 0xb8c8ff,
    sunIntensity: 0.65,
    lightHud: true,
    showClouds: false,
  };
}
