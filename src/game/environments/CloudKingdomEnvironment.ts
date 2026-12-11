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
  TorusGeometry,
} from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x8ecdf5;
const FOG_COLOR = 0xd9efff;

const RAINBOW_COLORS = [0xf28b8b, 0xf7b877, 0xf7e68a, 0x8fdcb0, 0x8fbef5] as const;

const CLOUDS = [
  { x: -14.5, y: 4.2, z: -22, scale: 1.3 },
  { x: 14.8, y: 5.0, z: -24, scale: 1.4 },
  { x: -4.5, y: 1.9, z: -40, scale: 1.6 },
  { x: 4.5, y: 1.9, z: -40, scale: 1.6 },
  { x: 0.5, y: 10.0, z: -39, scale: 1.1 },
  { x: -19.0, y: 12.5, z: -36, scale: 1.5 },
  { x: 19.5, y: 14.0, z: -38, scale: 1.4 },
] as const;

const CLOUD_LOBES = [
  { x: -1.1, y: 0, z: 0, sx: 1.1, sy: 0.55, sz: 0.75 },
  { x: 0, y: 0.3, z: 0, sx: 1.4, sy: 0.8, sz: 0.9 },
  { x: 1.15, y: 0.05, z: 0, sx: 1.0, sy: 0.55, sz: 0.75 },
  { x: 0.1, y: -0.18, z: 0, sx: 1.9, sy: 0.42, sz: 0.7 },
] as const;

const ROCKLETS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-5.5, 5.5, -24, 0.6],
  [6.2, 7.8, -27, 0.7],
  [-8.0, 11.5, -36, 0.55],
  [8.5, 4.2, -38, 0.65],
];

const DRIFTS = [
  { x: -6.5, z: -14.0, sx: 3.0, sy: 0.6, sz: 1.9 },
  { x: 6.5, z: -15.5, sx: 3.2, sy: 0.6, sz: 1.9 },
  { x: -10.5, z: -9.0, sx: 2.6, sy: 0.55, sz: 1.6 },
  { x: 10.5, z: -10.0, sx: 2.6, sy: 0.55, sz: 1.6 },
] as const;

function createCloud(
  scale: number,
  lobeGeometry: SphereGeometry,
  cloudMaterial: MeshStandardMaterial,
): Group {
  const cloud = new Group();

  for (const lobe of CLOUD_LOBES) {
    const mesh = new Mesh(lobeGeometry, cloudMaterial);
    mesh.position.set(lobe.x * scale, lobe.y * scale, lobe.z * scale);
    mesh.scale.set(lobe.sx * scale, lobe.sy * scale, lobe.sz * scale);
    cloud.add(mesh);
  }

  return cloud;
}

function createFloatingIsland(
  radius: number,
  columnHeight: number,
  columnCount: number,
  rockMaterial: MeshStandardMaterial,
  snowMaterial: MeshStandardMaterial,
  columnMaterial: MeshStandardMaterial,
  trimMaterial: MeshStandardMaterial,
): Group {
  const island = new Group();

  const depth = radius * 1.35;
  const underside = new Mesh(new ConeGeometry(radius, depth, 7), rockMaterial);
  underside.rotation.x = Math.PI;
  underside.position.y = -depth * 0.5 + 0.05;
  underside.castShadow = true;
  underside.receiveShadow = true;
  island.add(underside);

  const top = new Mesh(new CylinderGeometry(radius * 1.02, radius * 0.92, 0.45, 8), snowMaterial);
  top.position.y = 0.1;
  top.receiveShadow = true;
  island.add(top);

  const spacing = radius * 0.55;
  const span = (columnCount - 1) * spacing;
  const shaftGeometry = new CylinderGeometry(0.2, 0.24, columnHeight, 8);
  const capitalGeometry = new BoxGeometry(0.52, 0.16, 0.52);

  for (let index = 0; index < columnCount; index += 1) {
    const columnX = -span * 0.5 + index * spacing;
    const shaft = new Mesh(shaftGeometry, columnMaterial);
    shaft.position.set(columnX, 0.32 + columnHeight * 0.5, 0);
    shaft.castShadow = true;
    island.add(shaft);

    const capital = new Mesh(capitalGeometry, trimMaterial);
    capital.position.set(columnX, 0.32 + columnHeight + 0.08, 0);
    island.add(capital);
  }

  const architrave = new Mesh(
    new BoxGeometry(span + 0.72, 0.22, 0.48),
    columnMaterial,
  );
  architrave.position.set(0, 0.32 + columnHeight + 0.27, 0);
  architrave.castShadow = true;
  island.add(architrave);

  return island;
}

export function buildCloudKingdomEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf8fcff, roughness: 0.95 });
  const rockMaterial = new MeshStandardMaterial({
    color: 0x9db4cc,
    roughness: 0.9,
    flatShading: true,
  });
  const columnMaterial = new MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.75 });
  const trimMaterial = new MeshStandardMaterial({ color: 0xf2d9a4, roughness: 0.6, metalness: 0.15 });
  const cloudMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  RAINBOW_COLORS.forEach((color, index) => {
    const radius = 8.8 - index * 0.65;
    const arc = new Mesh(
      new TorusGeometry(radius, 0.34, 6, 36, Math.PI),
      new MeshBasicMaterial({ color, fog: false }),
    );
    arc.position.set(0, 2.2, -46);
    root.add(arc);
  });

  const islandSpecs = [
    { x: -10.5, y: 7.2, z: -28, radius: 3.2, columnHeight: 2.2, columnCount: 3, rotation: 0.25 },
    { x: 11.0, y: 9.0, z: -32, radius: 3.5, columnHeight: 2.4, columnCount: 3, rotation: -0.3 },
    { x: 0.5, y: 12.2, z: -42, radius: 2.3, columnHeight: 1.6, columnCount: 2, rotation: 0.1 },
  ] as const;

  for (const spec of islandSpecs) {
    const island = createFloatingIsland(
      spec.radius,
      spec.columnHeight,
      spec.columnCount,
      rockMaterial,
      snowMaterial,
      columnMaterial,
      trimMaterial,
    );
    island.position.set(spec.x, spec.y, spec.z);
    island.rotation.y = spec.rotation;
    root.add(island);
  }

  const lobeGeometry = new SphereGeometry(1, 10, 7);
  for (const spec of CLOUDS) {
    const cloud = createCloud(spec.scale, lobeGeometry, cloudMaterial);
    cloud.position.set(spec.x, spec.y, spec.z);
    root.add(cloud);
  }

  const rockletGeometry = new DodecahedronGeometry(1, 0);
  for (const [x, y, z, size] of ROCKLETS) {
    const rocklet = new Mesh(rockletGeometry, rockMaterial);
    rocklet.position.set(x, y, z);
    rocklet.scale.set(size, size * 1.2, size);
    rocklet.rotation.set(0.3, x * 0.4, 0.2);
    root.add(rocklet);
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  for (const drift of DRIFTS) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, -drift.sy * 0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    root.add(mound);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xe8f6ff,
    hemisphereGroundColor: 0xbddcee,
    hemisphereIntensity: 1.6,
    sunColor: 0xfff8e8,
    sunIntensity: 1.9,
    showClouds: true,
  };
}
