import {
  BoxGeometry,
  ConeGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

interface CliffSpec {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  material: number;
  rotation: number;
  tilt: number;
}

const CLIFFS: readonly CliffSpec[] = [
  { x: -9.5, z: -5.5, sx: 2.6, sy: 4.2, sz: 2.2, material: 0, rotation: 0.4, tilt: 0 },
  { x: -11.5, z: -8.5, sx: 3.2, sy: 6.5, sz: 2.8, material: 1, rotation: 1.2, tilt: 0 },
  { x: -9.0, z: -11.5, sx: 2.4, sy: 3.6, sz: 2.0, material: 2, rotation: 2.1, tilt: 0 },
  { x: -12.0, z: -15.0, sx: 3.6, sy: 7.5, sz: 3.0, material: 0, rotation: 0.9, tilt: 0.08 },
  { x: -9.2, z: -18.5, sx: 2.6, sy: 4.6, sz: 2.2, material: 1, rotation: 1.7, tilt: 0 },
  { x: -11.0, z: -22.5, sx: 3.0, sy: 6.0, sz: 2.6, material: 2, rotation: 2.6, tilt: 0 },
  { x: 9.8, z: -6.5, sx: 2.4, sy: 3.8, sz: 2.1, material: 1, rotation: 0.8, tilt: 0 },
  { x: 12.0, z: -10.0, sx: 3.4, sy: 7.0, sz: 2.9, material: 2, rotation: 1.5, tilt: 0 },
  { x: 9.4, z: -13.0, sx: 2.2, sy: 3.2, sz: 1.9, material: 0, rotation: 2.4, tilt: 0 },
  { x: 12.5, z: -17.0, sx: 3.8, sy: 8.0, sz: 3.2, material: 1, rotation: 0.3, tilt: -0.06 },
  { x: 9.6, z: -20.5, sx: 2.5, sy: 4.4, sz: 2.1, material: 2, rotation: 1.1, tilt: 0 },
  { x: 11.5, z: -24.0, sx: 3.1, sy: 6.2, sz: 2.7, material: 0, rotation: 2.0, tilt: 0 },
];

// x, z для каждого скопления кристаллов у края снежного прохода
const CRYSTAL_CLUSTERS: ReadonlyArray<readonly [number, number]> = [
  [7.0, -5.0],
  [-7.2, -7.0],
  [7.4, -9.5],
  [-7.6, -13.5],
  [7.1, -16.0],
  [-7.3, -20.0],
  [7.6, -21.5],
  [-7.8, -23.5],
];

// dx, dz, высота, радиус для конусных кристаллов внутри скопления
const CLUSTER_CONES: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 2.0, 0.34],
  [0.55, 0.32, 1.25, 0.24],
  [-0.5, -0.34, 0.8, 0.19],
];

const PINES: ReadonlyArray<readonly [number, number, number]> = [
  [-8.6, -8.0, 3.4],
  [8.9, -12.0, 3.8],
  [-9.4, -19.0, 4.2],
  [9.2, -23.5, 3.2],
];

export function buildIceCanyonEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xeef6fb, roughness: 0.95 });
  const bankMaterial = new MeshStandardMaterial({ color: 0xf6fbfe, roughness: 0.95, flatShading: true });
  const cliffMaterials = [
    new MeshStandardMaterial({ color: 0x86ccec, roughness: 0.5, metalness: 0.05, flatShading: true }),
    new MeshStandardMaterial({ color: 0x6fd3cf, roughness: 0.45, metalness: 0.05, flatShading: true }),
    new MeshStandardMaterial({ color: 0xa8ddf0, roughness: 0.55, metalness: 0.05, flatShading: true }),
  ] as const;
  const crystalMaterial = new MeshStandardMaterial({
    color: 0x9ff2ec,
    emissive: 0x2fa39a,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.1,
    flatShading: true,
  });
  const creekMaterial = new MeshStandardMaterial({
    color: 0x9fd8f0,
    roughness: 0.15,
    metalness: 0.25,
    transparent: true,
    opacity: 0.92,
  });
  const barkMaterial = new MeshStandardMaterial({ color: 0x6b5a4d, roughness: 0.9 });
  const foliageMaterial = new MeshStandardMaterial({
    color: 0x7fb8a8,
    roughness: 0.85,
    flatShading: true,
  });

  for (const side of [-1, 1]) {
    const bank = new Mesh(new BoxGeometry(1.2, 0.5, 22), bankMaterial);
    bank.position.set(side * 6.8, 0.16, -15);
    bank.rotation.y = side * 0.04;
    bank.receiveShadow = true;
    bank.castShadow = true;
    root.add(bank);
  }

  const creek = new Mesh(new BoxGeometry(16, 0.08, 2.4), creekMaterial);
  creek.position.set(0, 0.04, -14.5);
  creek.receiveShadow = true;
  root.add(creek);

  CLIFFS.forEach((spec) => {
    const cliff = new Mesh(new DodecahedronGeometry(1, 0), cycle(cliffMaterials, spec.material));
    cliff.scale.set(spec.sx, spec.sy, spec.sz);
    cliff.position.set(spec.x, spec.sy * 0.55, spec.z);
    cliff.rotation.set(0, spec.rotation, spec.tilt);
    cliff.castShadow = true;
    cliff.receiveShadow = true;
    root.add(cliff);
  });

  CRYSTAL_CLUSTERS.forEach(([cx, cz], clusterIndex) => {
    for (const [dx, dz, height, radius] of CLUSTER_CONES) {
      const crystal = new Mesh(new ConeGeometry(radius, height, 5), crystalMaterial);
      crystal.position.set(cx + dx, height * 0.5 - 0.05, cz + dz);
      crystal.rotation.set((cx + dx) * 0.02, cx + cz, (cz + dx) * 0.02);
      crystal.castShadow = true;
      root.add(crystal);
    }

    const gemHeight = 1.1;
    const gem = new Mesh(new OctahedronGeometry(0.42, 0), crystalMaterial);
    gem.scale.set(0.7, gemHeight, 0.7);
    gem.position.set(cx - 0.3, gemHeight * 0.42, cz + 0.5);
    gem.rotation.y = clusterIndex * 0.9;
    gem.castShadow = true;
    root.add(gem);
  });

  for (const [x, z, height] of PINES) {
    root.add(createPineTree(x, z, height, barkMaterial, foliageMaterial, snowMaterial));
  }

  return { root, skyColor: 0xcfeaf7, fogColor: 0xd6eef8 };
}
