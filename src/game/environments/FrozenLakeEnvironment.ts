import {
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xa6cde0;
const FOG_COLOR = 0xd4e8ef;
const SNOW_COLOR = 0xf4f3e9;
const SNOW_SHADE_COLOR = 0xa9c9d5;
const ICE_COLOR = 0x9fd6ea;
const ICE_PATCH_COLOR = 0xc6ecf6;
const BARK_COLOR = 0x493a30;
const FOLIAGE_COLOR = 0x5c8a9c;
const REED_STEM_COLOR = 0xb3a06b;
const REED_HEAD_COLOR = 0x8a6248;

const RINK_CENTER_Z = -12;

// Снежные валы вдоль ближнего берега и на дальнем плане
const DRIFTS = [
  { x: -7.6, z: -5.4, sx: 2.3, sy: 0.5, sz: 1.5, shade: false },
  { x: 7.9, z: -5.9, sx: 2.5, sy: 0.55, sz: 1.6, shade: true },
  { x: -11, z: -12, sx: 3.2, sy: 0.8, sz: 2.1, shade: false },
  { x: 10.6, z: -15.8, sx: 3.4, sy: 0.85, sz: 2.2, shade: true },
  { x: -9, z: -19.8, sx: 2.9, sy: 0.7, sz: 1.9, shade: false },
  { x: 8.2, z: -20.6, sx: 2.7, sy: 0.7, sz: 1.8, shade: false },
] as const;

// Камыши по краю льда: x, z и число стеблей в скоплении
const REED_CLUSTERS = [
  [-9.4, -9.0, 3],
  [9.0, -8.6, 3],
  [-6.0, -17.6, 2],
  [6.6, -7.2, 1],
  [-6.9, -7.8, 1],
] as const;

// Дальняя еловая роща
const PINES = [
  [-12, -20, 4.5],
  [-7.5, -23, 3.4],
  [0.5, -24, 4.2],
  [5, -22, 3.8],
  [8.5, -24, 3.5],
  [12.5, -20, 4.8],
] as const;

function createReedCluster(
  x: number,
  z: number,
  count: number,
  stemMaterial: MeshStandardMaterial,
  headMaterial: MeshStandardMaterial,
): Group {
  const cluster = new Group();

  for (let index = 0; index < count; index += 1) {
    const height = 0.85 + ((index * 29 + count * 7) % 8) * 0.06;
    const spread = index - (count - 1) * 0.5;
    const tilt = (((index * 13 + count * 5) % 7) - 3) * 0.03;
    const stemX = x + spread * 0.16;
    const stemZ = z + (((index * 17 + count * 3) % 5) - 2) * 0.09;

    const stem = new Mesh(new CylinderGeometry(0.02, 0.034, height, 5), stemMaterial);
    stem.position.set(stemX, height * 0.5, stemZ);
    stem.rotation.z = tilt;
    stem.castShadow = true;
    cluster.add(stem);

    const head = new Mesh(new CylinderGeometry(0.04, 0.04, 0.22, 6), headMaterial);
    head.position.set(stemX + tilt * height * 0.5, height + 0.06, stemZ);
    head.castShadow = true;
    cluster.add(head);
  }

  return cluster;
}

export function buildFrozenLakeEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: SNOW_COLOR, roughness: 0.95, metalness: 0 });
  const snowShadeMaterial = new MeshStandardMaterial({
    color: SNOW_SHADE_COLOR,
    roughness: 1,
    metalness: 0,
  });
  const iceMaterial = new MeshStandardMaterial({ color: ICE_COLOR, roughness: 0.3, metalness: 0 });
  const icePatchMaterial = new MeshStandardMaterial({
    color: ICE_PATCH_COLOR,
    roughness: 0.4,
    metalness: 0,
  });
  const barkMaterial = new MeshStandardMaterial({ color: BARK_COLOR, roughness: 0.9, metalness: 0 });
  const foliageMaterial = new MeshStandardMaterial({
    color: FOLIAGE_COLOR,
    roughness: 0.85,
    metalness: 0,
  });
  const reedStemMaterial = new MeshStandardMaterial({
    color: REED_STEM_COLOR,
    roughness: 1,
    metalness: 0,
  });
  const reedHeadMaterial = new MeshStandardMaterial({
    color: REED_HEAD_COLOR,
    roughness: 0.9,
    metalness: 0,
  });

  // Каток: приподнятая снежная кромка и голубой лёд внутри
  const rim = new Mesh(new CircleGeometry(1, 48), snowShadeMaterial);
  rim.rotation.x = -Math.PI * 0.5;
  rim.position.set(0, 0.015, RINK_CENTER_Z);
  rim.scale.set(11, 7.6, 1);
  rim.receiveShadow = true;
  root.add(rim);

  const ice = new Mesh(new CircleGeometry(1, 48), iceMaterial);
  ice.rotation.x = -Math.PI * 0.5;
  ice.position.set(0, 0.03, RINK_CENTER_Z);
  ice.scale.set(10.3, 6.9, 1);
  ice.receiveShadow = true;
  root.add(ice);

  const patchGeometry = new CircleGeometry(1, 24);
  const icePatches = [
    { x: -3.4, z: -9.6, sx: 2.6, sz: 1.7 },
    { x: 4.2, z: -14.2, sx: 1.8, sz: 1.2 },
  ];
  for (const patch of icePatches) {
    const floe = new Mesh(patchGeometry, icePatchMaterial);
    floe.rotation.x = -Math.PI * 0.5;
    floe.position.set(patch.x, 0.045, patch.z);
    floe.scale.set(patch.sx, patch.sz, 1);
    floe.receiveShadow = true;
    root.add(floe);
  }

  const driftGeometry = new SphereGeometry(1, 14, 8);
  for (const drift of DRIFTS) {
    const mound = new Mesh(driftGeometry, drift.shade ? snowShadeMaterial : snowMaterial);
    mound.position.set(drift.x, -drift.sy * 0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    mound.castShadow = true;
    root.add(mound);
  }

  for (const [x, z, count] of REED_CLUSTERS) {
    root.add(createReedCluster(x, z, count, reedStemMaterial, reedHeadMaterial));
  }

  for (const [x, z, height] of PINES) {
    root.add(createPineTree(x, z, height, barkMaterial, foliageMaterial, snowMaterial));
  }

  return { root, skyColor: SKY_COLOR, fogColor: FOG_COLOR };
}
