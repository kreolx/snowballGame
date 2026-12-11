import {
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x9ad4f5;
const FOG_COLOR = 0xd8f0fc;

interface TowerSpec {
  x: number;
  z: number;
  shaftHeight: number;
  bottomRadius: number;
  topRadius: number;
  spireHeight: number;
  spireRadius: number;
  finial: boolean;
}

const TOWERS: readonly TowerSpec[] = [
  { x: -4.3, z: -19.2, shaftHeight: 6.4, bottomRadius: 1.2, topRadius: 0.95, spireHeight: 3.8, spireRadius: 1.35, finial: true },
  { x: 4.3, z: -19.2, shaftHeight: 6.4, bottomRadius: 1.2, topRadius: 0.95, spireHeight: 3.8, spireRadius: 1.35, finial: true },
  { x: -7.4, z: -23.5, shaftHeight: 8.0, bottomRadius: 1.1, topRadius: 0.85, spireHeight: 4.4, spireRadius: 1.25, finial: false },
  { x: 7.4, z: -23.5, shaftHeight: 8.0, bottomRadius: 1.1, topRadius: 0.85, spireHeight: 4.4, spireRadius: 1.25, finial: false },
];

const STAIR_STEPS = [
  { width: 5.2, height: 0.8, z: -15.45 },
  { width: 5.9, height: 0.64, z: -14.7 },
  { width: 6.6, height: 0.48, z: -13.95 },
  { width: 7.3, height: 0.32, z: -13.2 },
  { width: 8.0, height: 0.16, z: -12.45 },
] as const;

function createArchedWindow(
  width: number,
  rectHeight: number,
  glassMaterial: MeshStandardMaterial,
  trimMaterial: MeshStandardMaterial,
): Group {
  const windowGroup = new Group();

  const glass = new Mesh(new BoxGeometry(width, rectHeight, 0.08), glassMaterial);
  glass.position.y = rectHeight * 0.5;
  windowGroup.add(glass);

  const glassTop = new Mesh(new CircleGeometry(width * 0.5, 8, 0, Math.PI), glassMaterial);
  glassTop.position.set(0, rectHeight, 0.045);
  windowGroup.add(glassTop);

  const archFrame = new Mesh(
    new TorusGeometry(width * 0.5 + 0.03, 0.06, 5, 10, Math.PI),
    trimMaterial,
  );
  archFrame.position.set(0, rectHeight, 0.03);
  windowGroup.add(archFrame);

  return windowGroup;
}

export function buildIceCastleEnvironment(): EnvironmentBuild {
  const root = new Group();

  const iceMaterial = new MeshStandardMaterial({
    color: 0x8fd0f2,
    roughness: 0.35,
    metalness: 0.05,
    flatShading: true,
  });
  const iceLightMaterial = new MeshStandardMaterial({
    color: 0xc8eefc,
    roughness: 0.3,
    metalness: 0.05,
    flatShading: true,
  });
  const iceDeepMaterial = new MeshStandardMaterial({
    color: 0x5ea8d6,
    roughness: 0.45,
    metalness: 0.05,
    flatShading: true,
  });
  const spireMaterial = new MeshStandardMaterial({
    color: 0xb8ecff,
    emissive: 0x2f8fc4,
    emissiveIntensity: 0.22,
    roughness: 0.2,
    metalness: 0.1,
    flatShading: true,
  });
  const windowMaterial = new MeshStandardMaterial({
    color: 0x2b6a9a,
    emissive: 0x9fe8ff,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const snowMaterial = new MeshStandardMaterial({ color: 0xf3fafe, roughness: 0.95 });

  const keep = new Mesh(new BoxGeometry(5.4, 6.2, 3.8), iceMaterial);
  keep.position.set(0, 3.1, -20.5);
  keep.castShadow = true;
  keep.receiveShadow = true;
  root.add(keep);

  const upperKeep = new Mesh(new BoxGeometry(3.8, 2.4, 3.0), iceLightMaterial);
  upperKeep.position.set(0, 7.3, -20.5);
  upperKeep.castShadow = true;
  root.add(upperKeep);

  const keepDrum = new Mesh(new CylinderGeometry(1.15, 1.35, 1.0, 8), iceMaterial);
  keepDrum.position.set(0, 9.0, -20.5);
  keepDrum.castShadow = true;
  root.add(keepDrum);

  const keepSpire = new Mesh(new ConeGeometry(1.45, 4.4, 8), spireMaterial);
  keepSpire.position.set(0, 11.7, -20.5);
  keepSpire.castShadow = true;
  root.add(keepSpire);

  const keepFinial = new Mesh(new OctahedronGeometry(0.4, 0), spireMaterial);
  keepFinial.scale.y = 1.6;
  keepFinial.position.set(0, 14.15, -20.5);
  root.add(keepFinial);

  for (const spec of TOWERS) {
    const shaft = new Mesh(
      new CylinderGeometry(spec.topRadius, spec.bottomRadius, spec.shaftHeight, 8),
      iceMaterial,
    );
    shaft.position.set(spec.x, spec.shaftHeight * 0.5, spec.z);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    root.add(shaft);

    const spire = new Mesh(
      new ConeGeometry(spec.spireRadius, spec.spireHeight, 8),
      spireMaterial,
    );
    spire.position.set(spec.x, spec.shaftHeight + spec.spireHeight * 0.5, spec.z);
    spire.castShadow = true;
    root.add(spire);

    if (spec.finial) {
      const finial = new Mesh(new OctahedronGeometry(0.26, 0), spireMaterial);
      finial.scale.y = 1.5;
      finial.position.set(spec.x, spec.shaftHeight + spec.spireHeight + 0.28, spec.z);
      root.add(finial);
    }
  }

  for (const side of [-1, 1]) {
    const wall = new Mesh(new BoxGeometry(2.6, 4.2, 1.8), iceDeepMaterial);
    wall.position.set(side * 2.7, 2.1, -19.6);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    for (const offset of [-0.85, 0.85]) {
      const spike = new Mesh(new ConeGeometry(0.28, 0.95, 5), spireMaterial);
      spike.position.set(side * 2.7 + offset, 4.65, -19.6);
      spike.castShadow = true;
      root.add(spike);
    }
  }

  const doorway = new Mesh(new BoxGeometry(1.7, 2.5, 0.14), iceDeepMaterial);
  doorway.position.set(0, 2.25, -18.55);
  root.add(doorway);

  const doorArch = new Mesh(new TorusGeometry(0.9, 0.18, 6, 12, Math.PI), iceLightMaterial);
  doorArch.position.set(0, 3.5, -18.5);
  doorArch.castShadow = true;
  root.add(doorArch);

  for (const x of [-1.5, 1.5]) {
    const windowGroup = createArchedWindow(0.62, 1.25, windowMaterial, iceLightMaterial);
    windowGroup.position.set(x, 4.1, -18.56);
    root.add(windowGroup);
  }

  const upperWindow = createArchedWindow(0.7, 1.0, windowMaterial, iceMaterial);
  upperWindow.position.set(0, 6.35, -18.96);
  root.add(upperWindow);

  for (const side of [-1, 1]) {
    const towerWindow = createArchedWindow(0.5, 1.05, windowMaterial, iceLightMaterial);
    towerWindow.position.set(side * 4.3, 3.1, -17.98);
    root.add(towerWindow);
  }

  const terrace = new Mesh(new BoxGeometry(9.0, 1.0, 2.6), iceLightMaterial);
  terrace.position.set(0, 0.5, -17.2);
  terrace.castShadow = true;
  terrace.receiveShadow = true;
  root.add(terrace);

  for (const x of [-3.3, -1.1, 1.1, 3.3]) {
    const pillar = new Mesh(new CylinderGeometry(0.15, 0.2, 2.1, 6), iceMaterial);
    pillar.position.set(x, 2.05, -17.2);
    pillar.castShadow = true;
    root.add(pillar);

    const finial = new Mesh(new ConeGeometry(0.18, 0.55, 5), spireMaterial);
    finial.position.set(x, 3.38, -17.2);
    root.add(finial);
  }

  for (const x of [-2.2, 0, 2.2]) {
    const arch = new Mesh(new TorusGeometry(1.1, 0.14, 6, 12, Math.PI), iceLightMaterial);
    arch.position.set(x, 3.1, -17.2);
    arch.castShadow = true;
    root.add(arch);
  }

  for (const step of STAIR_STEPS) {
    const stair = new Mesh(new BoxGeometry(step.width, step.height, 0.85), snowMaterial);
    stair.position.set(0, step.height * 0.5, step.z);
    stair.castShadow = true;
    stair.receiveShadow = true;
    root.add(stair);
  }

  for (const side of [-1, 1]) {
    const balustrade = new Mesh(new BoxGeometry(0.35, 0.55, 4.2), iceMaterial);
    balustrade.position.set(side * 3.15, 0.62, -14.0);
    balustrade.rotation.x = -0.2;
    balustrade.castShadow = true;
    root.add(balustrade);

    const pedestal = new Mesh(new BoxGeometry(0.6, 0.7, 0.6), iceDeepMaterial);
    pedestal.position.set(side * 4.65, 0.35, -11.9);
    pedestal.castShadow = true;
    root.add(pedestal);

    const crystal = new Mesh(new OctahedronGeometry(0.42, 0), spireMaterial);
    crystal.scale.y = 1.55;
    crystal.position.set(side * 4.65, 1.25, -11.9);
    crystal.rotation.y = side * 0.5;
    crystal.castShadow = true;
    root.add(crystal);
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  const drifts = [
    { x: -8.6, y: -0.28, z: -9.5, sx: 2.6, sy: 0.6, sz: 1.6 },
    { x: 8.8, y: -0.28, z: -10.5, sx: 2.8, sy: 0.6, sz: 1.7 },
    { x: 0, y: -0.35, z: -26.0, sx: 6.5, sy: 0.8, sz: 2.5 },
  ];
  for (const drift of drifts) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, drift.y, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    root.add(mound);
  }

  const shards = [
    { x: -7.4, z: -7.8, height: 1.7, radius: 0.42 },
    { x: 7.6, z: -7.2, height: 1.4, radius: 0.36 },
    { x: -9.4, z: -13.0, height: 2.2, radius: 0.5 },
  ];
  for (const shard of shards) {
    const crystal = new Mesh(new ConeGeometry(shard.radius, shard.height, 5), spireMaterial);
    crystal.position.set(shard.x, shard.height * 0.48, shard.z);
    crystal.rotation.set(0.06, shard.x * 0.4, shard.x > 0 ? -0.08 : 0.08);
    crystal.castShadow = true;
    root.add(crystal);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xdff4ff,
    hemisphereGroundColor: 0x8ec4e0,
    hemisphereIntensity: 1.6,
    sunColor: 0xfff4e0,
    sunIntensity: 1.9,
  };
}
