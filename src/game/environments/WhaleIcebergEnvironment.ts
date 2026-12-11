import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x5ed5e8;
const FOG_COLOR = 0xc9f0f5;

const ICEBERGS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-13.5, -27.0, 3.2, 4.5],
  [13.0, -29.0, 3.6, 5.2],
  [0.0, -36.0, 4.0, 4.2],
  [-6.5, -31.0, 2.2, 2.8],
];

const DRIFTS = [
  { x: -9.8, z: -6.2, sx: 2.6, sy: 0.5, sz: 1.6 },
  { x: 9.8, z: -6.8, sx: 2.7, sy: 0.55, sz: 1.7 },
  { x: -8.8, z: -15.0, sx: 3.2, sy: 0.65, sz: 2.0 },
  { x: 8.8, z: -16.0, sx: 3.2, sy: 0.65, sz: 2.0 },
] as const;

const SPOUT_ORIGIN = { x: -0.05, y: 1.11, z: -23.4 } as const;

// Смещения капель относительно blowhole на спине кита: dx, dy, dz, радиус
const SPOUT_DROPLETS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.9, 2.64, 0.0, 0.14],
  [-0.4, 3.04, -0.1, 0.13],
  [0.3, 2.99, 0.1, 0.14],
  [0.8, 2.59, 0.0, 0.15],
  [-1.05, 1.99, 0.05, 0.1],
];

function createSeal(
  bodyMaterial: MeshStandardMaterial,
  snoutMaterial: MeshStandardMaterial,
  eyeMaterial: MeshStandardMaterial,
): Group {
  const seal = new Group();

  const body = new Mesh(new SphereGeometry(1, 10, 7), bodyMaterial);
  body.scale.set(0.85, 0.38, 0.42);
  body.position.set(0, 0.38, 0);
  body.castShadow = true;
  seal.add(body);

  const head = new Mesh(new SphereGeometry(0.32, 10, 8), bodyMaterial);
  head.position.set(0.72, 0.68, 0);
  head.castShadow = true;
  seal.add(head);

  const snout = new Mesh(new SphereGeometry(0.16, 8, 6), snoutMaterial);
  snout.position.set(0.95, 0.62, 0);
  seal.add(snout);

  const eyeGeometry = new SphereGeometry(0.048, 6, 5);
  for (const eyeZ of [-0.2, 0.2]) {
    const eye = new Mesh(eyeGeometry, eyeMaterial);
    eye.position.set(0.86, 0.78, eyeZ);
    seal.add(eye);
  }

  for (const flipperZ of [-0.15, 0.15]) {
    const flipper = new Mesh(new ConeGeometry(0.16, 0.42, 5), bodyMaterial);
    flipper.position.set(-0.85, 0.3, flipperZ);
    flipper.rotation.z = Math.PI * 0.5 + 0.35;
    flipper.scale.z = 0.45;
    seal.add(flipper);
  }

  return seal;
}

export function buildWhaleIcebergEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf6fcff, roughness: 0.95 });
  const waterMaterial = new MeshStandardMaterial({
    color: 0x3ba6c4,
    roughness: 0.18,
    metalness: 0.25,
  });
  const icebergMaterial = new MeshStandardMaterial({
    color: 0xb8e6f5,
    roughness: 0.45,
    metalness: 0.05,
    flatShading: true,
  });
  const whaleMaterial = new MeshStandardMaterial({
    color: 0x365b78,
    roughness: 0.65,
    flatShading: true,
  });
  const spoutMaterial = new MeshStandardMaterial({
    color: 0xf4fdff,
    emissive: 0xe8f8ff,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    transparent: true,
    opacity: 0.88,
  });
  const blowholeMaterial = new MeshStandardMaterial({ color: 0x1d3548, roughness: 0.7 });
  const mistMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const sealMaterial = new MeshStandardMaterial({
    color: 0x8a9aa8,
    roughness: 0.8,
    flatShading: true,
  });
  const snoutMaterial = new MeshStandardMaterial({ color: 0xdce4ea, roughness: 0.8 });
  const eyeMaterial = new MeshStandardMaterial({ color: 0x16202a, roughness: 0.5 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x4c423c, roughness: 0.9 });
  const pineMaterial = new MeshStandardMaterial({ color: 0x4e8a96, roughness: 0.85, flatShading: true });

  const channel = new Mesh(new BoxGeometry(42, 0.08, 16), waterMaterial);
  channel.position.set(0, 0.04, -24);
  channel.receiveShadow = true;
  root.add(channel);

  for (const [x, z, radius, height] of ICEBERGS) {
    const peak = new Mesh(new ConeGeometry(radius, height, 5), icebergMaterial);
    peak.position.set(x, height * 0.5, z);
    peak.rotation.y = x * 0.3;
    peak.castShadow = true;
    peak.receiveShadow = true;
    root.add(peak);

    const shoulder = new Mesh(new DodecahedronGeometry(radius * 0.55, 0), snowMaterial);
    shoulder.position.set(x + radius * 0.45, height * 0.26, z + radius * 0.2);
    shoulder.scale.set(1.25, 0.55, 1.0);
    shoulder.rotation.y = z * 0.2;
    shoulder.castShadow = true;
    root.add(shoulder);
  }

  const tailX = 4.8;
  const tailZ = -23.2;

  const stalk = new Mesh(new CylinderGeometry(0.22, 0.44, 1.5, 8), whaleMaterial);
  stalk.position.set(tailX, 0.85, tailZ);
  stalk.rotation.z = -0.15;
  stalk.castShadow = true;
  root.add(stalk);

  const flukeGeometry = new ConeGeometry(0.55, 1.55, 6);
  const leftFluke = new Mesh(flukeGeometry, whaleMaterial);
  leftFluke.position.set(tailX - 0.58, 1.9, tailZ);
  leftFluke.rotation.z = 0.85;
  leftFluke.scale.z = 0.26;
  leftFluke.castShadow = true;
  root.add(leftFluke);

  const rightFluke = new Mesh(flukeGeometry, whaleMaterial);
  rightFluke.position.set(tailX + 0.62, 1.95, tailZ);
  rightFluke.rotation.z = -0.95;
  rightFluke.scale.z = 0.26;
  rightFluke.castShadow = true;
  root.add(rightFluke);

  const tailRipple = new Mesh(new TorusGeometry(0.72, 0.05, 5, 18), spoutMaterial);
  tailRipple.rotation.x = Math.PI * 0.5;
  tailRipple.position.set(tailX, 0.1, tailZ);
  root.add(tailRipple);

  const whaleHead = new Mesh(new SphereGeometry(1, 12, 8), whaleMaterial);
  whaleHead.scale.set(1.45, 0.72, 0.75);
  whaleHead.position.set(0.4, 0.42, -23.4);
  whaleHead.castShadow = true;
  root.add(whaleHead);

  const dorsalFin = new Mesh(new ConeGeometry(0.26, 0.6, 5), whaleMaterial);
  dorsalFin.position.set(1.25, 0.88, -23.4);
  dorsalFin.rotation.z = -0.5;
  dorsalFin.scale.z = 0.3;
  dorsalFin.castShadow = true;
  root.add(dorsalFin);

  const whaleEye = new Mesh(new SphereGeometry(0.07, 6, 5), eyeMaterial);
  whaleEye.position.set(-0.55, 0.72, -22.96);
  root.add(whaleEye);

  const blowhole = new Mesh(new CylinderGeometry(0.13, 0.17, 0.08, 8), blowholeMaterial);
  blowhole.position.set(SPOUT_ORIGIN.x, SPOUT_ORIGIN.y, SPOUT_ORIGIN.z);
  root.add(blowhole);

  const headRipple = new Mesh(new TorusGeometry(1.35, 0.06, 5, 22), spoutMaterial);
  headRipple.rotation.x = Math.PI * 0.5;
  headRipple.position.set(0.4, 0.1, -23.4);
  root.add(headRipple);

  const spoutColumn = new Mesh(new CylinderGeometry(0.12, 0.24, 2.2, 7), spoutMaterial);
  spoutColumn.position.set(SPOUT_ORIGIN.x, SPOUT_ORIGIN.y + 1.1, SPOUT_ORIGIN.z);
  spoutColumn.rotation.z = 0.06;
  root.add(spoutColumn);

  const mist = new Mesh(new SphereGeometry(0.85, 10, 7), mistMaterial);
  mist.position.set(SPOUT_ORIGIN.x - 0.05, SPOUT_ORIGIN.y + 2.34, SPOUT_ORIGIN.z);
  mist.scale.set(1.35, 0.7, 1.0);
  root.add(mist);

  for (const [dx, dy, dz, size] of SPOUT_DROPLETS) {
    const droplet = new Mesh(new SphereGeometry(size, 6, 5), spoutMaterial);
    droplet.position.set(SPOUT_ORIGIN.x + dx, SPOUT_ORIGIN.y + dy, SPOUT_ORIGIN.z + dz);
    root.add(droplet);
  }

  const floeSpecs = [
    { x: -5.2, z: -8.8, radius: 1.7, height: 0.2, sealRotation: -0.4, sealScale: 1.0 },
    { x: 6.0, z: -10.5, radius: 1.9, height: 0.22, sealRotation: 2.5, sealScale: 0.9 },
  ] as const;

  for (const spec of floeSpecs) {
    const floe = new Mesh(new CylinderGeometry(spec.radius, spec.radius * 1.08, spec.height, 9), snowMaterial);
    floe.position.set(spec.x, spec.height * 0.5 + 0.02, spec.z);
    floe.receiveShadow = true;
    floe.castShadow = true;
    root.add(floe);

    const seal = createSeal(sealMaterial, snoutMaterial, eyeMaterial);
    seal.position.set(spec.x - 0.15, spec.height + 0.02, spec.z);
    seal.rotation.y = spec.sealRotation;
    seal.scale.setScalar(spec.sealScale);
    root.add(seal);
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  for (const drift of DRIFTS) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, -drift.sy * 0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    root.add(mound);
  }

  root.add(createPineTree(-10.5, -8.5, 4.0, barkMaterial, pineMaterial, snowMaterial));
  root.add(createPineTree(10.8, -9.5, 4.3, barkMaterial, pineMaterial, snowMaterial));

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xdcf9ff,
    hemisphereGroundColor: 0xa8d8e2,
    hemisphereIntensity: 1.5,
    sunColor: 0xfff6e0,
    sunIntensity: 2.0,
  };
}
