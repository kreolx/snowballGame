import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x081320;
const FOG_COLOR = 0x11243a;

interface ArchRockSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotation: number;
  material: number;
}

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

const ARCH_ROCKS: readonly ArchRockSpec[] = [
  { x: -10.4, y: 2.2, z: -5.8, sx: 2.4, sy: 3.4, sz: 2.2, rotation: 0.3, material: 0 },
  { x: -11.6, y: 3.4, z: -10.2, sx: 2.8, sy: 5.2, sz: 2.6, rotation: 1.1, material: 1 },
  { x: -11.2, y: 3.0, z: -15.0, sx: 2.6, sy: 4.6, sz: 2.4, rotation: 2.0, material: 0 },
  { x: -10.0, y: 2.4, z: -19.5, sx: 2.4, sy: 3.8, sz: 2.2, rotation: 0.7, material: 2 },
  { x: 10.6, y: 2.3, z: -6.4, sx: 2.5, sy: 3.5, sz: 2.3, rotation: 1.4, material: 1 },
  { x: 11.8, y: 3.5, z: -11.0, sx: 2.9, sy: 5.4, sz: 2.6, rotation: 0.5, material: 0 },
  { x: 11.2, y: 3.1, z: -16.0, sx: 2.6, sy: 4.8, sz: 2.5, rotation: 2.3, material: 2 },
  { x: 10.2, y: 2.4, z: -20.5, sx: 2.3, sy: 3.7, sz: 2.1, rotation: 1.0, material: 0 },
  { x: -7.6, y: 8.1, z: -13.8, sx: 2.5, sy: 1.8, sz: 2.6, rotation: 0.4, material: 1 },
  { x: -4.4, y: 9.2, z: -14.2, sx: 2.4, sy: 1.7, sz: 2.5, rotation: 1.2, material: 0 },
  { x: -1.4, y: 9.8, z: -14.5, sx: 2.3, sy: 1.6, sz: 2.4, rotation: 2.1, material: 2 },
  { x: 1.6, y: 9.7, z: -14.4, sx: 2.3, sy: 1.6, sz: 2.4, rotation: 0.8, material: 1 },
  { x: 4.6, y: 9.0, z: -14.0, sx: 2.4, sy: 1.7, sz: 2.5, rotation: 1.7, material: 0 },
  { x: 7.6, y: 8.0, z: -13.6, sx: 2.5, sy: 1.8, sz: 2.6, rotation: 2.5, material: 2 },
];

// x, z, длина и радиус свисающих сосулек под аркой
const STALACTITES: ReadonlyArray<readonly [number, number, number, number]> = [
  [-7.8, -13.4, 1.8, 0.42],
  [-5.6, -14.4, 2.5, 0.5],
  [-3.2, -13.8, 1.4, 0.36],
  [-1.0, -14.6, 2.2, 0.46],
  [1.2, -13.9, 1.6, 0.38],
  [3.4, -14.5, 2.6, 0.52],
  [5.8, -13.6, 1.9, 0.44],
  [7.6, -14.2, 1.5, 0.36],
  [-9.6, -10.6, 2.0, 0.48],
  [9.8, -11.4, 2.1, 0.48],
  [-4.2, -12.2, 1.2, 0.3],
  [4.4, -12.4, 1.3, 0.32],
];

// x, z, высота и радиус каменных/ледяных столбов снизу
const STALAGMITES: ReadonlyArray<readonly [number, number, number, number]> = [
  [-9.2, -8.4, 1.6, 0.55],
  [-10.0, -13.2, 2.3, 0.7],
  [-8.9, -18.2, 1.4, 0.5],
  [9.4, -9.2, 1.8, 0.58],
  [10.2, -14.0, 2.4, 0.72],
  [9.0, -19.0, 1.5, 0.52],
];

const CRYSTAL_CLUSTERS: ReadonlyArray<readonly [number, number]> = [
  [-8.8, -7.4],
  [8.8, -10.6],
  [-9.2, -15.2],
  [9.1, -18.0],
];

const CLUSTER_CONES: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 1.5, 0.28],
  [0.42, 0.26, 0.95, 0.2],
  [-0.38, -0.28, 0.65, 0.16],
];

const DRIFTS = [
  { x: -9.6, z: -6.4, sx: 2.6, sy: 0.55, sz: 1.7 },
  { x: 10.0, z: -7.8, sx: 2.8, sy: 0.6, sz: 1.8 },
  { x: -10.6, z: -15.8, sx: 3.0, sy: 0.65, sz: 1.9 },
  { x: 10.6, z: -16.8, sx: 2.9, sy: 0.62, sz: 1.8 },
] as const;

export function buildIceCaveEnvironment(): EnvironmentBuild {
  const root = new Group();

  const caveMaterials = [
    new MeshStandardMaterial({ color: 0x1d3a52, roughness: 0.75, metalness: 0.05, flatShading: true }),
    new MeshStandardMaterial({ color: 0x28506b, roughness: 0.7, metalness: 0.05, flatShading: true }),
    new MeshStandardMaterial({ color: 0x163047, roughness: 0.8, metalness: 0.05, flatShading: true }),
  ] as const;
  const icicleMaterial = new MeshStandardMaterial({
    color: 0x7fc4e8,
    roughness: 0.3,
    metalness: 0.1,
    flatShading: true,
  });
  const crystalMaterial = new MeshStandardMaterial({
    color: 0x8ae8f0,
    emissive: 0x2b9ab0,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.1,
    flatShading: true,
  });
  const snowMaterial = new MeshStandardMaterial({ color: 0xd8e8f2, roughness: 0.95 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x4a382c, roughness: 0.9 });
  const lanternRoofMaterial = new MeshStandardMaterial({ color: 0x8a4f3a, roughness: 0.85, flatShading: true });
  const glowMaterial = new MeshStandardMaterial({
    color: 0xffc57a,
    emissive: 0xffa63d,
    emissiveIntensity: 1.8,
    roughness: 0.35,
  });
  const crateMaterial = new MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.9, flatShading: true });
  const haloMaterial = new MeshBasicMaterial({
    color: 0xffb860,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });

  const rockGeometry = new DodecahedronGeometry(1, 0);
  for (const spec of ARCH_ROCKS) {
    const rock = new Mesh(rockGeometry, cycle(caveMaterials, spec.material));
    rock.position.set(spec.x, spec.y, spec.z);
    rock.scale.set(spec.sx, spec.sy, spec.sz);
    rock.rotation.set(0, spec.rotation, spec.x * 0.01);
    rock.castShadow = true;
    rock.receiveShadow = true;
    root.add(rock);
  }

  for (const [x, z, length, radius] of STALACTITES) {
    const stalactite = new Mesh(new ConeGeometry(radius, length, 6), icicleMaterial);
    stalactite.rotation.x = Math.PI;
    stalactite.rotation.y = x * 0.4 + z * 0.2;
    stalactite.position.set(x, 8.1 - length * 0.5, z);
    stalactite.castShadow = true;
    root.add(stalactite);
  }

  for (const [x, z, height, radius] of STALAGMITES) {
    const stalagmite = new Mesh(new ConeGeometry(radius, height, 6), cycle(caveMaterials, height > 2 ? 1 : 0));
    stalagmite.position.set(x, height * 0.5 - 0.05, z);
    stalagmite.rotation.y = x * 0.3;
    stalagmite.castShadow = true;
    stalagmite.receiveShadow = true;
    root.add(stalagmite);
  }

  for (const [cx, cz] of CRYSTAL_CLUSTERS) {
    CLUSTER_CONES.forEach(([dx, dz, height, radius], index) => {
      const crystal = new Mesh(new ConeGeometry(radius, height, 5), crystalMaterial);
      crystal.position.set(cx + dx, height * 0.5 - 0.04, cz + dz);
      crystal.rotation.set((index - 1) * 0.12, cx + cz + index, (index - 1) * 0.1);
      crystal.castShadow = true;
      root.add(crystal);
    });
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  for (const drift of DRIFTS) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, -drift.sy * 0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    root.add(mound);
  }

  const lanternX = 9.4;
  const lanternZ = -5.8;
  root.add(createLantern(lanternX, lanternZ, barkMaterial, lanternRoofMaterial, snowMaterial, glowMaterial));

  const halo = new Mesh(new SphereGeometry(0.62, 12, 8), haloMaterial);
  halo.position.set(lanternX - 0.16, 1.52, lanternZ);
  root.add(halo);

  const logGeometry = new CylinderGeometry(0.16, 0.16, 1.1, 7);
  for (const [offsetX, offsetZ, height] of [[0, 0, 0.16], [0.12, 0.3, 0.42]] as const) {
    const log = new Mesh(logGeometry, barkMaterial);
    log.rotation.z = Math.PI * 0.5;
    log.rotation.y = 0.35;
    log.position.set(10.6 + offsetX, height, -6.6 + offsetZ);
    log.castShadow = true;
    root.add(log);
  }

  const crate = new Mesh(new BoxGeometry(0.7, 0.6, 0.7), crateMaterial);
  crate.position.set(10.4, 0.3, -7.5);
  crate.rotation.y = 0.4;
  crate.castShadow = true;
  crate.receiveShadow = true;
  root.add(crate);

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x3d6285,
    hemisphereGroundColor: 0x0d1926,
    hemisphereIntensity: 0.7,
    sunColor: 0x8fb8dc,
    sunIntensity: 0.5,
    lightHud: true,
    showClouds: false,
  };
}
