import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Material } from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x5c4d7d;
const FOG_COLOR = 0x9c7b94;

interface StallSpec {
  x: number;
  z: number;
  rotationY: number;
  stripe: 0 | 1;
  scale: number;
}

const STALLS: readonly StallSpec[] = [
  { x: -4.6, z: -8.4, rotationY: 0.38, stripe: 0, scale: 1.0 },
  { x: -3.1, z: -14.2, rotationY: 0.24, stripe: 1, scale: 1.15 },
  { x: -1.8, z: -20.0, rotationY: 0.14, stripe: 0, scale: 1.25 },
  { x: 4.6, z: -9.0, rotationY: -0.38, stripe: 1, scale: 1.0 },
  { x: 3.1, z: -14.8, rotationY: -0.24, stripe: 0, scale: 1.15 },
  { x: 1.8, z: -20.6, rotationY: -0.14, stripe: 1, scale: 1.25 },
];

const CRATES = [
  { x: -3.5, z: -7.3, rotationY: 0.2 },
  { x: -1.6, z: -12.5, rotationY: -0.15 },
  { x: 3.5, z: -7.9, rotationY: -0.2 },
  { x: 1.6, z: -13.1, rotationY: 0.15 },
] as const;

const GARLAND_ZS = [-10.5, -16.8] as const;

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

function createMarketStall(
  spec: StallSpec,
  woodMaterial: Material,
  snowMaterial: Material,
  barkMaterial: Material,
  stripeA: Material,
  stripeB: Material,
): Group {
  const stall = new Group();

  const counter = new Mesh(new BoxGeometry(2.7, 1.0, 1.5), woodMaterial);
  counter.position.y = 0.5;
  counter.castShadow = true;
  counter.receiveShadow = true;
  stall.add(counter);

  const counterTop = new Mesh(new BoxGeometry(2.85, 0.12, 1.65), snowMaterial);
  counterTop.position.y = 1.06;
  counterTop.castShadow = true;
  stall.add(counterTop);

  const postGeometry = new CylinderGeometry(0.055, 0.07, 2.25, 6);
  for (const postX of [-1.25, 1.25]) {
    const post = new Mesh(postGeometry, barkMaterial);
    post.position.set(postX, 1.125, 0.65);
    post.castShadow = true;
    stall.add(post);
  }

  const stripeMaterials = spec.stripe === 0 ? [stripeA, stripeB, stripeA] : [stripeB, stripeA, stripeB];
  const stripeGeometry = new BoxGeometry(0.94, 0.08, 2.0);
  stripeMaterials.forEach((material, index) => {
    const stripe = new Mesh(stripeGeometry, material);
    stripe.position.set((index - 1) * 0.94, 2.28, 0.1);
    stripe.rotation.x = -0.22;
    stripe.castShadow = true;
    stall.add(stripe);
  });

  stall.position.set(spec.x, 0, spec.z);
  stall.rotation.y = spec.rotationY;
  stall.scale.setScalar(spec.scale);
  return stall;
}

function createTangerineCrate(
  x: number,
  z: number,
  rotationY: number,
  crateMaterial: Material,
  tangerineMaterial: Material,
): Group {
  const crate = new Group();

  const box = new Mesh(new BoxGeometry(0.9, 0.42, 0.68), crateMaterial);
  box.position.y = 0.21;
  box.castShadow = true;
  crate.add(box);

  const tangerineGeometry = new SphereGeometry(0.14, 7, 5);
  const offsets = [
    { x: -0.22, y: 0.46, z: -0.12 },
    { x: 0.05, y: 0.47, z: 0.1 },
    { x: 0.25, y: 0.46, z: -0.1 },
  ] as const;

  for (const offset of offsets) {
    const tangerine = new Mesh(tangerineGeometry, tangerineMaterial);
    tangerine.position.set(offset.x, offset.y, offset.z);
    tangerine.castShadow = true;
    crate.add(tangerine);
  }

  crate.position.set(x, 0, z);
  crate.rotation.y = rotationY;
  return crate;
}

export function buildWinterMarketEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf7f3ee, roughness: 0.95 });
  const woodMaterial = new MeshStandardMaterial({ color: 0x8a5c3e, roughness: 0.85 });
  const crateMaterial = new MeshStandardMaterial({ color: 0xa9794f, roughness: 0.9 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x4a352b, roughness: 0.9 });
  const redStripeMaterial = new MeshStandardMaterial({ color: 0xc94f4f, roughness: 0.8 });
  const creamStripeMaterial = new MeshStandardMaterial({ color: 0xf6e6c8, roughness: 0.8 });
  const tealStripeMaterial = new MeshStandardMaterial({ color: 0x4f8f8a, roughness: 0.8 });
  const tangerineMaterial = new MeshStandardMaterial({ color: 0xf28c28, roughness: 0.55 });
  const wireMaterial = new MeshStandardMaterial({ color: 0x3d3048, roughness: 0.75 });
  const bulbMaterials = [
    new MeshStandardMaterial({
      color: 0x8a5a2a,
      emissive: 0xffc46b,
      emissiveIntensity: 1.4,
      roughness: 0.4,
    }),
    new MeshStandardMaterial({
      color: 0x7a3a3a,
      emissive: 0xff9a7a,
      emissiveIntensity: 1.2,
      roughness: 0.4,
    }),
  ] as const;

  for (const spec of STALLS) {
    root.add(
      createMarketStall(
        spec,
        woodMaterial,
        snowMaterial,
        barkMaterial,
        spec.stripe === 0 ? redStripeMaterial : tealStripeMaterial,
        creamStripeMaterial,
      ),
    );
  }

  for (const crate of CRATES) {
    root.add(createTangerineCrate(crate.x, crate.z, crate.rotationY, crateMaterial, tangerineMaterial));
  }

  for (const z of GARLAND_ZS) {
    const curve = new QuadraticBezierCurve3(
      new Vector3(-6.4, 4.2, z),
      new Vector3(0, 3.4, z),
      new Vector3(6.4, 4.2, z),
    );
    const wire = new Mesh(new TubeGeometry(curve, 12, 0.02, 5), wireMaterial);
    root.add(wire);

    for (let i = 1; i <= 4; i += 1) {
      const point = curve.getPoint(i / 5);
      const bulb = new Mesh(new SphereGeometry(0.1, 6, 5), cycle(bulbMaterials, i - 1));
      bulb.position.set(point.x, point.y - 0.14, point.z);
      root.add(bulb);
    }
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x8a7bb8,
    hemisphereGroundColor: 0xe8c9a8,
    hemisphereIntensity: 1.35,
    sunColor: 0xffb37a,
    sunIntensity: 1.5,
    lightHud: true,
    showClouds: false,
  };
}
