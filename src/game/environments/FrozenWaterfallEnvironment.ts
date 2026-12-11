import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x7ec8d4;
const FOG_COLOR = 0xd3eef0;

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

interface CliffSpec {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotation: number;
}

const CLIFFS: readonly CliffSpec[] = [
  { x: -7.4, z: -26.5, sx: 3.8, sy: 5.2, sz: 2.6, rotation: 0.4 },
  { x: -2.5, z: -27.2, sx: 4.2, sy: 6.4, sz: 2.8, rotation: 1.3 },
  { x: 2.6, z: -27.0, sx: 4.0, sy: 6.0, sz: 2.7, rotation: 2.2 },
  { x: 7.5, z: -26.2, sx: 3.6, sy: 5.0, sz: 2.5, rotation: 0.9 },
];

interface TierSpec {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  flowCount: number;
  flowMinRatio: number;
  flowRatioSpread: number;
}

const TIERS: readonly TierSpec[] = [
  { x: 0, y: 8.2, z: -24, width: 7.2, height: 3.6, depth: 1.6, flowCount: 4, flowMinRatio: 0.9, flowRatioSpread: 0.1 },
  { x: 0.3, y: 4.8, z: -22, width: 10.6, height: 3.0, depth: 1.8, flowCount: 5, flowMinRatio: 0.96, flowRatioSpread: 0.05 },
  { x: -0.2, y: 1.45, z: -19.8, width: 14.2, height: 3.1, depth: 2.0, flowCount: 6, flowMinRatio: 0.96, flowRatioSpread: 0.05 },
];

interface IcicleSpec {
  x: number;
  y: number;
  z: number;
  length: number;
  radius: number;
}

const ICICLES: readonly IcicleSpec[] = [
  { x: -2.7, y: 9.85, z: -23.15, length: 1.4, radius: 0.16 },
  { x: -0.9, y: 9.85, z: -23.1, length: 1.0, radius: 0.13 },
  { x: 1.1, y: 9.85, z: -23.2, length: 1.6, radius: 0.17 },
  { x: 2.9, y: 9.85, z: -23.1, length: 1.15, radius: 0.14 },
  { x: -4.2, y: 6.15, z: -21.05, length: 1.5, radius: 0.16 },
  { x: -2.1, y: 6.15, z: -21.0, length: 1.05, radius: 0.13 },
  { x: 0.2, y: 6.15, z: -21.1, length: 1.85, radius: 0.18 },
  { x: 2.3, y: 6.15, z: -21.0, length: 1.2, radius: 0.14 },
  { x: 4.4, y: 6.15, z: -21.05, length: 1.6, radius: 0.16 },
  { x: -5.8, y: 2.9, z: -18.75, length: 1.1, radius: 0.13 },
  { x: -3.0, y: 2.9, z: -18.7, length: 1.45, radius: 0.15 },
  { x: -0.5, y: 2.9, z: -18.75, length: 0.9, radius: 0.12 },
  { x: 2.2, y: 2.9, z: -18.7, length: 1.5, radius: 0.16 },
  { x: 5.2, y: 2.9, z: -18.75, length: 1.2, radius: 0.14 },
];

interface BoulderSpec {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotation: number;
  snow: boolean;
}

const BOULDERS: readonly BoulderSpec[] = [
  { x: -9.8, z: -6.5, sx: 2.2, sy: 1.6, sz: 1.8, rotation: 0.5, snow: true },
  { x: -12.5, z: -10.5, sx: 2.8, sy: 2.1, sz: 2.4, rotation: 1.4, snow: true },
  { x: -10.2, z: -14.5, sx: 1.8, sy: 1.4, sz: 1.6, rotation: 2.3, snow: false },
  { x: -14.5, z: -18.5, sx: 3.0, sy: 2.4, sz: 2.6, rotation: 0.8, snow: true },
  { x: 9.6, z: -7.5, sx: 2.0, sy: 1.5, sz: 1.7, rotation: 1.9, snow: true },
  { x: 12.2, z: -11.5, sx: 2.6, sy: 2.0, sz: 2.2, rotation: 0.2, snow: true },
  { x: 10.0, z: -16.0, sx: 1.9, sy: 1.5, sz: 1.8, rotation: 2.7, snow: false },
  { x: 14.2, z: -20.0, sx: 2.9, sy: 2.3, sz: 2.5, rotation: 1.1, snow: false },
];

const POOL_SHARDS = [
  { x: -4.4, z: -15.2, height: 1.1, radius: 0.34, tilt: 0.22 },
  { x: -2.1, z: -13.8, height: 0.8, radius: 0.26, tilt: -0.18 },
  { x: 0.6, z: -16.8, height: 1.35, radius: 0.38, tilt: 0.12 },
  { x: 2.8, z: -14.4, height: 0.95, radius: 0.3, tilt: -0.24 },
  { x: 4.6, z: -16.0, height: 1.2, radius: 0.32, tilt: 0.16 },
] as const;

function createTier(
  spec: TierSpec,
  iceMaterial: Material,
  flowMaterials: readonly [Material, ...Material[]],
  snowMaterial: Material,
): Group {
  const tier = new Group();

  const curtain = new Mesh(new BoxGeometry(spec.width, spec.height, spec.depth), iceMaterial);
  curtain.castShadow = true;
  curtain.receiveShadow = true;
  tier.add(curtain);

  const cornice = new Mesh(
    new BoxGeometry(spec.width + 0.6, 0.38, spec.depth + 0.5),
    snowMaterial,
  );
  cornice.position.set(0, spec.height * 0.5 + 0.12, 0.08);
  cornice.castShadow = true;
  tier.add(cornice);

  const spacing = spec.width / (spec.flowCount + 1);
  for (let index = 0; index < spec.flowCount; index += 1) {
    const variation = (((index * 37 + spec.flowCount * 11) % 24) / 24) * spec.flowRatioSpread;
    const flowHeight = spec.height * (spec.flowMinRatio + variation);
    const flow = new Mesh(
      new BoxGeometry(spacing * 0.68, flowHeight, 0.42),
      cycle(flowMaterials, index),
    );
    flow.position.set(
      -spec.width * 0.5 + spacing * (index + 1),
      spec.height * 0.5 - flowHeight * 0.5 - 0.06,
      spec.depth * 0.5 + 0.12,
    );
    flow.castShadow = true;
    tier.add(flow);
  }

  tier.position.set(spec.x, spec.y, spec.z);
  return tier;
}

export function buildFrozenWaterfallEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf3fafc, roughness: 0.95, metalness: 0 });
  const cliffMaterial = new MeshStandardMaterial({
    color: 0x4c6f86,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  });
  const iceMaterial = new MeshStandardMaterial({
    color: 0x9ed6ec,
    roughness: 0.3,
    metalness: 0.08,
    flatShading: true,
  });
  const flowMaterials = [
    new MeshStandardMaterial({ color: 0xc8edf7, roughness: 0.25, metalness: 0.06, flatShading: true }),
    new MeshStandardMaterial({ color: 0x7cc3e2, roughness: 0.35, metalness: 0.08, flatShading: true }),
    new MeshStandardMaterial({ color: 0xe6f8fc, roughness: 0.22, metalness: 0.04, flatShading: true }),
  ] as const;
  const icicleMaterial = new MeshStandardMaterial({
    color: 0xbfeaf6,
    roughness: 0.2,
    metalness: 0.1,
    flatShading: true,
  });
  const boulderMaterial = new MeshStandardMaterial({
    color: 0x5d7d90,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const poolMaterial = new MeshStandardMaterial({
    color: 0x86cfe6,
    roughness: 0.18,
    metalness: 0.2,
  });

  for (const spec of CLIFFS) {
    const cliff = new Mesh(new DodecahedronGeometry(1, 0), cliffMaterial);
    cliff.scale.set(spec.sx, spec.sy, spec.sz);
    cliff.position.set(spec.x, spec.sy * 0.72, spec.z);
    cliff.rotation.y = spec.rotation;
    cliff.castShadow = true;
    cliff.receiveShadow = true;
    root.add(cliff);
  }

  for (const spec of TIERS) {
    root.add(createTier(spec, iceMaterial, flowMaterials, snowMaterial));
  }

  for (const spec of ICICLES) {
    const icicle = new Mesh(new ConeGeometry(spec.radius, spec.length, 6), icicleMaterial);
    icicle.rotation.x = Math.PI;
    icicle.position.set(spec.x, spec.y - spec.length * 0.5 + 0.08, spec.z);
    icicle.castShadow = true;
    root.add(icicle);
  }

  const pool = new Mesh(new CylinderGeometry(1, 1.06, 0.16, 14), poolMaterial);
  pool.scale.set(7.4, 1, 3.6);
  pool.position.set(0, 0.04, -15.6);
  pool.receiveShadow = true;
  root.add(pool);

  for (const shardSpec of POOL_SHARDS) {
    const shard = new Mesh(new OctahedronGeometry(1, 0), icicleMaterial);
    shard.scale.set(shardSpec.radius, shardSpec.height, shardSpec.radius);
    shard.position.set(shardSpec.x, shardSpec.height * 0.55, shardSpec.z);
    shard.rotation.set(shardSpec.tilt, shardSpec.x * 0.4, shardSpec.tilt * 0.6);
    shard.castShadow = true;
    root.add(shard);
  }

  for (const spec of BOULDERS) {
    const boulder = new Mesh(new DodecahedronGeometry(1, 0), boulderMaterial);
    boulder.scale.set(spec.sx, spec.sy, spec.sz);
    boulder.position.set(spec.x, spec.sy * 0.55, spec.z);
    boulder.rotation.y = spec.rotation;
    boulder.castShadow = true;
    boulder.receiveShadow = true;
    root.add(boulder);

    if (spec.snow) {
      const cap = new Mesh(new SphereGeometry(1, 9, 6), snowMaterial);
      cap.scale.set(spec.sx * 0.86, spec.sy * 0.3, spec.sz * 0.86);
      cap.position.set(spec.x, spec.sy * 1.08, spec.z);
      cap.castShadow = true;
      root.add(cap);
    }
  }

  for (const side of [-1, 1]) {
    const bank = new Mesh(new SphereGeometry(1, 12, 8), snowMaterial);
    bank.scale.set(2.3, 0.7, 6.4);
    bank.position.set(side * 8.2, -0.18, -12.2);
    bank.receiveShadow = true;
    root.add(bank);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xdcf6fa,
    hemisphereGroundColor: 0x8fb8c8,
    hemisphereIntensity: 1.5,
    sunColor: 0xeafcff,
    sunIntensity: 1.35,
  };
}
