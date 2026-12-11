import {
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xc3dde0;
const FOG_COLOR = 0xeff3ee;

interface TerraceStepSpec {
  x: number;
  z: number;
  baseY: number;
  height: number;
  radius: number;
}

const TERRACE_STEPS: readonly TerraceStepSpec[] = [
  { x: -10.8, z: -12.5, baseY: 0, height: 0.55, radius: 4.8 },
  { x: -11.3, z: -14.2, baseY: 0.5, height: 0.6, radius: 3.6 },
  { x: -11.8, z: -15.8, baseY: 1.05, height: 0.65, radius: 2.4 },
  { x: 10.6, z: -13.5, baseY: 0, height: 0.5, radius: 4.5 },
  { x: 11.1, z: -15.0, baseY: 0.45, height: 0.6, radius: 3.3 },
  { x: 11.5, z: -16.4, baseY: 1.0, height: 0.6, radius: 2.1 },
];

const STEAM_PUFFS = [
  { x: 1.2, y: 2.3, z: -20.5, scale: 0.65, dense: true },
  { x: 1.05, y: 3.2, z: -20.6, scale: 0.9, dense: true },
  { x: 1.4, y: 4.2, z: -20.4, scale: 1.2, dense: false },
  { x: 1.1, y: 5.3, z: -20.7, scale: 1.45, dense: false },
  { x: 1.6, y: 6.5, z: -20.3, scale: 1.7, dense: false },
  { x: 1.2, y: 7.8, z: -20.6, scale: 1.95, dense: false },
  { x: -11.8, y: 2.2, z: -15.8, scale: 0.7, dense: true },
  { x: -12.1, y: 3.1, z: -16.0, scale: 0.95, dense: false },
  { x: -11.6, y: 4.1, z: -15.7, scale: 1.2, dense: false },
  { x: 11.5, y: 2.1, z: -16.4, scale: 0.65, dense: true },
  { x: 11.8, y: 3.0, z: -16.6, scale: 0.9, dense: false },
  { x: 11.2, y: 4.0, z: -16.2, scale: 1.15, dense: false },
  { x: -1.5, y: 1.0, z: -17.5, scale: 0.8, dense: false },
  { x: 3.0, y: 1.1, z: -18.0, scale: 0.85, dense: false },
] as const;

const MINERAL_ROCKS = [
  { x: -6.8, z: -7.5, size: 0.9 },
  { x: 6.9, z: -8.2, size: 0.85 },
  { x: -7.5, z: -18.5, size: 1.2 },
  { x: 7.6, z: -20.0, size: 1.1 },
  { x: -4.5, z: -23.5, size: 0.75 },
  { x: 5.2, z: -24.0, size: 0.8 },
  { x: -14.8, z: -10.5, size: 1.3 },
  { x: 14.6, z: -11.5, size: 1.25 },
] as const;

const RUNOFF_POOLS = [
  { x: -6.2, z: -11.5, sx: 1.6, sz: 1.0 },
  { x: 6.3, z: -12.5, sx: 1.5, sz: 0.95 },
  { x: -3.8, z: -16.5, sx: 1.3, sz: 0.8 },
] as const;

function createTerraceStep(
  spec: TerraceStepSpec,
  ochreMaterial: Material,
  poolMaterial: Material,
): Group {
  const step = new Group();

  const rock = new Mesh(
    new CylinderGeometry(spec.radius * 0.92, spec.radius, spec.height, 10),
    ochreMaterial,
  );
  rock.position.y = spec.baseY + spec.height * 0.5;
  rock.castShadow = true;
  rock.receiveShadow = true;
  step.add(rock);

  const pool = new Mesh(
    new CylinderGeometry(spec.radius * 0.78, spec.radius * 0.8, 0.08, 10),
    poolMaterial,
  );
  pool.position.y = spec.baseY + spec.height + 0.02;
  pool.receiveShadow = true;
  step.add(pool);

  step.position.set(spec.x, 0, spec.z);
  return step;
}

export function buildGeyserValleyEnvironment(): EnvironmentBuild {
  const root = new Group();

  const ochreMaterial = new MeshStandardMaterial({
    color: 0xd49a52,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  });
  const paleOchreMaterial = new MeshStandardMaterial({
    color: 0xe4bd7d,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const silicaMaterial = new MeshStandardMaterial({
    color: 0xefe0c3,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const poolMaterial = new MeshStandardMaterial({
    color: 0x3fd2cf,
    roughness: 0.16,
    metalness: 0.12,
  });
  const steamMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    roughness: 1,
    metalness: 0,
    flatShading: true,
    depthWrite: false,
  });
  const denseSteamMaterial = new MeshStandardMaterial({
    color: 0xfbfdfb,
    transparent: true,
    opacity: 0.6,
    roughness: 1,
    metalness: 0,
    flatShading: true,
    depthWrite: false,
  });
  const hillMaterial = new MeshStandardMaterial({
    color: 0xe8dfc9,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });

  TERRACE_STEPS.forEach((spec, index) => {
    root.add(
      createTerraceStep(
        spec,
        index % 2 === 0 ? ochreMaterial : paleOchreMaterial,
        poolMaterial,
      ),
    );
  });

  const poolRim = new Mesh(new CylinderGeometry(5.6, 6.0, 0.22, 14), paleOchreMaterial);
  poolRim.position.set(0.8, 0.02, -18.5);
  poolRim.receiveShadow = true;
  root.add(poolRim);

  const mainPool = new Mesh(new CylinderGeometry(5.0, 5.2, 0.14, 14), poolMaterial);
  mainPool.position.set(0.8, 0.14, -18.5);
  mainPool.receiveShadow = true;
  root.add(mainPool);

  const geyserCone = new Mesh(new ConeGeometry(1.5, 1.7, 9), ochreMaterial);
  geyserCone.position.set(1.2, 0.95, -20.5);
  geyserCone.castShadow = true;
  geyserCone.receiveShadow = true;
  root.add(geyserCone);

  const craterLip = new Mesh(new CylinderGeometry(0.55, 0.75, 0.25, 8), silicaMaterial);
  craterLip.position.set(1.2, 1.82, -20.5);
  craterLip.castShadow = true;
  root.add(craterLip);

  const puffGeometry = new IcosahedronGeometry(1, 0);
  for (const puff of STEAM_PUFFS) {
    const cloud = new Mesh(puffGeometry, puff.dense ? denseSteamMaterial : steamMaterial);
    cloud.scale.set(puff.scale * 1.15, puff.scale * 0.8, puff.scale);
    cloud.position.set(puff.x, puff.y, puff.z);
    cloud.rotation.set(puff.y * 0.2, puff.x * 0.5, puff.z * 0.1);
    root.add(cloud);
  }

  for (const rockSpec of MINERAL_ROCKS) {
    const rock = new Mesh(new DodecahedronGeometry(1, 0), silicaMaterial);
    rock.scale.set(rockSpec.size, rockSpec.size * 0.65, rockSpec.size * 0.85);
    rock.position.set(rockSpec.x, rockSpec.size * 0.3, rockSpec.z);
    rock.rotation.set(rockSpec.x * 0.05, rockSpec.z * 0.2, rockSpec.x * 0.03);
    rock.castShadow = true;
    rock.receiveShadow = true;
    root.add(rock);
  }

  for (const runoff of RUNOFF_POOLS) {
    const pool = new Mesh(new CylinderGeometry(1, 1.05, 0.08, 9), poolMaterial);
    pool.scale.set(runoff.sx, 1, runoff.sz);
    pool.position.set(runoff.x, 0.03, runoff.z);
    pool.receiveShadow = true;
    root.add(pool);
  }

  for (const hill of [
    { x: -15, y: -0.6, z: -36, sx: 10, sy: 2.4, sz: 5 },
    { x: 0, y: -0.8, z: -40, sx: 13, sy: 2.8, sz: 6 },
    { x: 15, y: -0.5, z: -35, sx: 9, sy: 2.2, sz: 4.5 },
  ]) {
    const mound = new Mesh(new SphereGeometry(1, 10, 6), hillMaterial);
    mound.scale.set(hill.sx, hill.sy, hill.sz);
    mound.position.set(hill.x, hill.y, hill.z);
    root.add(mound);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xf2f7f3,
    hemisphereGroundColor: 0xc9b48e,
    hemisphereIntensity: 1.55,
    sunColor: 0xfff3dc,
    sunIntensity: 1.35,
  };
}
