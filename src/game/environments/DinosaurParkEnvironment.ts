import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x9fe2dc;
const FOG_COLOR = 0xd6f1ea;

const FERNS = [
  { x: -9.4, z: -8.6, scale: 1.05, rotation: 0.2 },
  { x: 9.2, z: -7.4, scale: 0.95, rotation: 1.1 },
  { x: -6.4, z: -14.8, scale: 1.2, rotation: 2.0 },
  { x: 6.8, z: -13.2, scale: 1.1, rotation: 0.7 },
] as const;

const DRIFTS = [
  { x: -4.8, z: -19.5, sx: 3.4, sy: 0.65, sz: 2.0 },
  { x: 4.6, z: -21.5, sx: 3.8, sy: 0.7, sz: 2.2 },
  { x: -11.0, z: -10.5, sx: 2.8, sy: 0.55, sz: 1.7 },
  { x: 11.2, z: -9.5, sx: 2.9, sy: 0.6, sz: 1.8 },
] as const;

const PLATE_SIZES = [0.55, 0.85, 1.05, 1.1, 0.9, 0.6] as const;

function createDiplodocus(
  bodyMaterial: MeshStandardMaterial,
  accentMaterial: MeshStandardMaterial,
  snowMaterial: MeshStandardMaterial,
  eyeMaterial: MeshStandardMaterial,
): Group {
  const dino = new Group();

  const body = new Mesh(new SphereGeometry(1, 12, 8), bodyMaterial);
  body.scale.set(2.4, 1.5, 1.35);
  body.position.set(0, 3.0, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  dino.add(body);

  const snowBack = new Mesh(new SphereGeometry(1, 10, 6), snowMaterial);
  snowBack.scale.set(1.7, 0.38, 1.12);
  snowBack.position.set(-0.15, 4.3, 0);
  dino.add(snowBack);

  const legGeometry = new CylinderGeometry(0.34, 0.44, 2.9, 7);
  for (const legX of [-1.35, 1.35]) {
    for (const legZ of [-0.72, 0.72]) {
      const leg = new Mesh(legGeometry, bodyMaterial);
      leg.position.set(legX, 1.45, legZ);
      leg.castShadow = true;
      dino.add(leg);
    }
  }

  const lowerNeck = new Mesh(new CylinderGeometry(0.42, 0.62, 2.4, 8), bodyMaterial);
  lowerNeck.position.set(2.1, 4.6, 0);
  lowerNeck.rotation.z = -0.46;
  lowerNeck.castShadow = true;
  dino.add(lowerNeck);

  const upperNeck = new Mesh(new CylinderGeometry(0.28, 0.42, 2.4, 8), bodyMaterial);
  upperNeck.position.set(2.95, 6.7, 0);
  upperNeck.rotation.z = -0.32;
  upperNeck.castShadow = true;
  dino.add(upperNeck);

  const head = new Mesh(new SphereGeometry(0.48, 10, 8), bodyMaterial);
  head.scale.set(1.35, 0.85, 0.9);
  head.position.set(3.55, 7.95, 0);
  head.castShadow = true;
  dino.add(head);

  const snout = new Mesh(new SphereGeometry(0.3, 8, 6), accentMaterial);
  snout.scale.set(1.25, 0.75, 0.85);
  snout.position.set(4.05, 7.82, 0);
  dino.add(snout);

  const eyeGeometry = new SphereGeometry(0.085, 6, 5);
  for (const eyeZ of [-0.35, 0.35]) {
    const eye = new Mesh(eyeGeometry, eyeMaterial);
    eye.position.set(3.82, 8.1, eyeZ);
    dino.add(eye);
  }

  const tailBase = new Mesh(new CylinderGeometry(0.24, 0.56, 2.5, 7), bodyMaterial);
  tailBase.position.set(-2.5, 2.85, 0);
  tailBase.rotation.z = 1.72;
  tailBase.castShadow = true;
  dino.add(tailBase);

  const tailTip = new Mesh(new CylinderGeometry(0.05, 0.24, 2.3, 6), bodyMaterial);
  tailTip.position.set(-4.45, 2.5, 0);
  tailTip.rotation.z = 1.82;
  tailTip.castShadow = true;
  dino.add(tailTip);

  return dino;
}

function createStegosaurus(
  bodyMaterial: MeshStandardMaterial,
  accentMaterial: MeshStandardMaterial,
  plateMaterial: MeshStandardMaterial,
  eyeMaterial: MeshStandardMaterial,
): Group {
  const dino = new Group();

  const body = new Mesh(new SphereGeometry(1, 12, 8), bodyMaterial);
  body.scale.set(1.9, 1.15, 1.2);
  body.position.set(0, 1.65, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  dino.add(body);

  const head = new Mesh(new SphereGeometry(0.42, 10, 8), bodyMaterial);
  head.scale.set(1.25, 0.85, 0.9);
  head.position.set(1.95, 1.4, 0);
  head.castShadow = true;
  dino.add(head);

  const snout = new Mesh(new SphereGeometry(0.22, 8, 6), accentMaterial);
  snout.scale.set(1.2, 0.75, 0.9);
  snout.position.set(2.35, 1.3, 0);
  dino.add(snout);

  const eyeGeometry = new SphereGeometry(0.075, 6, 5);
  for (const eyeZ of [-0.3, 0.3]) {
    const eye = new Mesh(eyeGeometry, eyeMaterial);
    eye.position.set(2.12, 1.56, eyeZ);
    dino.add(eye);
  }

  const legGeometry = new CylinderGeometry(0.24, 0.31, 1.35, 7);
  for (const legX of [-1.05, 1.05]) {
    for (const legZ of [-0.62, 0.62]) {
      const leg = new Mesh(legGeometry, bodyMaterial);
      leg.position.set(legX, 0.67, legZ);
      leg.castShadow = true;
      dino.add(leg);
    }
  }

  PLATE_SIZES.forEach((size, index) => {
    const plate = new Mesh(new ConeGeometry(size * 0.5, size, 4), plateMaterial);
    plate.position.set(-1.3 + index * 0.52, 2.45 + Math.sin((index / 5) * Math.PI) * 0.42, 0);
    plate.scale.z = 0.28;
    plate.rotation.y = Math.PI * 0.25;
    plate.castShadow = true;
    dino.add(plate);
  });

  const tail = new Mesh(new ConeGeometry(0.38, 1.9, 7), bodyMaterial);
  tail.position.set(-2.3, 1.55, 0);
  tail.rotation.z = 1.78;
  tail.castShadow = true;
  dino.add(tail);

  for (const spikeZ of [-0.2, 0.2]) {
    const spike = new Mesh(new ConeGeometry(0.07, 0.48, 4), accentMaterial);
    spike.position.set(-3.05, 1.68, spikeZ);
    spike.rotation.z = 1.85;
    dino.add(spike);
  }

  return dino;
}

function createFern(
  trunkMaterial: MeshStandardMaterial,
  frondMaterial: MeshStandardMaterial,
): Group {
  const fern = new Group();

  const trunk = new Mesh(new CylinderGeometry(0.08, 0.13, 0.65, 6), trunkMaterial);
  trunk.position.y = 0.32;
  trunk.castShadow = true;
  fern.add(trunk);

  for (let index = 0; index < 4; index += 1) {
    const pivot = new Group();
    pivot.position.y = 0.58;
    pivot.rotation.y = index * Math.PI * 0.5 + 0.35;

    const frond = new Mesh(new ConeGeometry(0.34, 1.55, 5), frondMaterial);
    frond.position.set(0.5, 0.32, 0);
    frond.rotation.z = -1.08;
    frond.scale.set(1, 1, 0.22);
    frond.castShadow = true;
    pivot.add(frond);
    fern.add(pivot);
  }

  return fern;
}

export function buildDinosaurParkEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf4faf8, roughness: 0.95 });
  const diplodocusMaterial = new MeshStandardMaterial({
    color: 0x6fae8e,
    roughness: 0.85,
    flatShading: true,
  });
  const stegosaurusMaterial = new MeshStandardMaterial({
    color: 0x7ba8a0,
    roughness: 0.85,
    flatShading: true,
  });
  const accentMaterial = new MeshStandardMaterial({ color: 0xa8d5b5, roughness: 0.85, flatShading: true });
  const plateMaterial = new MeshStandardMaterial({
    color: 0xe8a37c,
    roughness: 0.8,
    flatShading: true,
  });
  const eyeMaterial = new MeshStandardMaterial({ color: 0x1e2a2a, roughness: 0.5 });
  const trunkMaterial = new MeshStandardMaterial({ color: 0x6e5a44, roughness: 0.9 });
  const frondMaterial = new MeshStandardMaterial({
    color: 0x4e9478,
    roughness: 0.85,
    flatShading: true,
  });
  const barkMaterial = new MeshStandardMaterial({ color: 0x5a4a3c, roughness: 0.9 });
  const pineMaterial = new MeshStandardMaterial({ color: 0x5e9a8a, roughness: 0.85, flatShading: true });

  const diplodocus = createDiplodocus(diplodocusMaterial, accentMaterial, snowMaterial, eyeMaterial);
  diplodocus.position.set(-11.5, 0, -25);
  diplodocus.rotation.y = 0.35;
  root.add(diplodocus);

  const stegosaurus = createStegosaurus(stegosaurusMaterial, accentMaterial, plateMaterial, eyeMaterial);
  stegosaurus.position.set(11.5, 0, -17.5);
  stegosaurus.rotation.y = -2.85;
  root.add(stegosaurus);

  for (const spec of FERNS) {
    const fern = createFern(trunkMaterial, frondMaterial);
    fern.position.set(spec.x, 0, spec.z);
    fern.rotation.y = spec.rotation;
    fern.scale.setScalar(spec.scale);
    root.add(fern);
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  for (const drift of DRIFTS) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, -drift.sy * 0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    root.add(mound);
  }

  root.add(createPineTree(-14.5, -18.5, 4.6, barkMaterial, pineMaterial, snowMaterial));
  root.add(createPineTree(14.5, -20.5, 4.2, barkMaterial, pineMaterial, snowMaterial));

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xdcf8f1,
    hemisphereGroundColor: 0xc4e2da,
    hemisphereIntensity: 1.55,
    sunColor: 0xfff3da,
    sunIntensity: 1.85,
  };
}
