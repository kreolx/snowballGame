import {
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xf2c4c8;
const FOG_COLOR = 0xfae3c4;

const STRIPE_RATIOS = [0.24, 0.5, 0.76] as const;

const BRANCH_SPECS = [
  { y: 0.56, tilt: 0.95, yaw: 0.2, length: 0.3 },
  { y: 0.72, tilt: -1.05, yaw: 2.3, length: 0.27 },
  { y: 0.86, tilt: 0.9, yaw: 4.4, length: 0.23 },
] as const;

interface BirchSpec {
  x: number;
  z: number;
  height: number;
  lean: number;
  yaw: number;
}

const BIRCHES: readonly BirchSpec[] = [
  { x: -5.4, z: -8.2, height: 5.6, lean: 0.04, yaw: 2.4 },
  { x: 5.6, z: -9.2, height: 6.0, lean: -0.04, yaw: 0.7 },
  { x: -6.0, z: -11.8, height: 6.4, lean: 0.05, yaw: 1.2 },
  { x: 6.1, z: -13.2, height: 6.5, lean: -0.05, yaw: 2.9 },
  { x: -4.8, z: -15.2, height: 5.8, lean: -0.03, yaw: 0.5 },
  { x: 4.6, z: -16.0, height: 6.0, lean: 0.04, yaw: 2.0 },
  { x: -2.2, z: -18.0, height: 6.0, lean: 0.03, yaw: 1.5 },
  { x: 2.1, z: -19.5, height: 6.4, lean: -0.03, yaw: 0.2 },
  { x: -0.2, z: -22.0, height: 6.8, lean: 0.02, yaw: 2.6 },
];

const BUSHES = [
  { x: -4.2, z: -10.5, sx: 1.0, sy: 0.55, sz: 0.85 },
  { x: 4.1, z: -12.0, sx: 1.1, sy: 0.6, sz: 0.9 },
  { x: -6.8, z: -17.5, sx: 1.3, sy: 0.7, sz: 1.0 },
  { x: 6.9, z: -19.0, sx: 1.2, sy: 0.65, sz: 1.0 },
] as const;

function createBirchTree(
  spec: BirchSpec,
  barkMaterial: Material,
  stripeMaterial: Material,
  branchMaterial: Material,
): Group {
  const tree = new Group();
  const trunkHeight = spec.height;
  const bottomRadius = trunkHeight * 0.032;
  const topRadius = trunkHeight * 0.018;

  const trunk = new Mesh(
    new CylinderGeometry(topRadius, bottomRadius, trunkHeight, 7),
    barkMaterial,
  );
  trunk.position.y = trunkHeight * 0.5;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  STRIPE_RATIOS.forEach((ratio, index) => {
    const radius = bottomRadius + (topRadius - bottomRadius) * ratio;
    const bandHeight = 0.05 + (index % 2) * 0.025;
    const stripe = new Mesh(
      new CylinderGeometry(radius * 1.05, radius * 1.06, bandHeight, 7),
      stripeMaterial,
    );
    stripe.position.y = trunkHeight * ratio;
    tree.add(stripe);
  });

  for (const branchSpec of BRANCH_SPECS) {
    const pivot = new Group();
    pivot.position.y = trunkHeight * branchSpec.y;
    pivot.rotation.y = branchSpec.yaw;

    const length = trunkHeight * branchSpec.length;
    const branch = new Mesh(new CylinderGeometry(0.018, 0.042, length, 5), branchMaterial);
    branch.rotation.z = branchSpec.tilt;
    branch.position.set(
      -Math.sin(branchSpec.tilt) * length * 0.32,
      Math.cos(branchSpec.tilt) * length * 0.32,
      0,
    );
    branch.castShadow = true;
    pivot.add(branch);
    tree.add(pivot);
  }

  tree.position.set(spec.x, 0, spec.z);
  tree.rotation.set(0, spec.yaw, spec.lean);
  return tree;
}

export function buildBirchGroveEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xfdf6f2, roughness: 0.95, metalness: 0 });
  const barkMaterial = new MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.85, metalness: 0 });
  const stripeMaterial = new MeshStandardMaterial({ color: 0x3d3739, roughness: 0.95, metalness: 0 });
  const branchMaterial = new MeshStandardMaterial({ color: 0x4a3c3c, roughness: 0.95, metalness: 0 });
  const hillMaterial = new MeshStandardMaterial({
    color: 0xf3dcd2,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });

  for (const spec of BIRCHES) {
    root.add(createBirchTree(spec, barkMaterial, stripeMaterial, branchMaterial));
  }

  for (const bush of BUSHES) {
    const mound = new Mesh(new DodecahedronGeometry(1, 0), snowMaterial);
    mound.scale.set(bush.sx, bush.sy, bush.sz);
    mound.position.set(bush.x, bush.sy * 0.4, bush.z);
    mound.rotation.y = bush.x * 0.3;
    mound.castShadow = true;
    mound.receiveShadow = true;
    root.add(mound);
  }

  for (const hill of [
    { x: -9, y: -0.6, z: -32, sx: 14, sy: 2.2, sz: 5 },
    { x: 10, y: -0.8, z: -35, sx: 15, sy: 2.5, sz: 5.5 },
  ]) {
    const mound = new Mesh(new SphereGeometry(1, 12, 7), hillMaterial);
    mound.scale.set(hill.sx, hill.sy, hill.sz);
    mound.position.set(hill.x, hill.y, hill.z);
    root.add(mound);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xffe6dc,
    hemisphereGroundColor: 0xd9c7d4,
    hemisphereIntensity: 1.65,
    sunColor: 0xffd2a1,
    sunIntensity: 1.6,
  };
}
