import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
} from 'three';
import type { Material } from 'three';
import { createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x6e4f45;
const FOG_COLOR = 0xc99b78;

interface BlockSpec {
  x: number;
  y: number;
  z: number;
  size: number;
  rotationY: number;
  color: number;
}

const BLOCKS: readonly BlockSpec[] = [
  { x: -5.6, y: 0.575, z: -7.4, size: 1.15, rotationY: 0.3, color: 0xc9574a },
  { x: -3.1, y: 0.5, z: -11.5, size: 1.0, rotationY: -0.2, color: 0x5b8ec4 },
  { x: -3.1, y: 1.45, z: -11.5, size: 0.9, rotationY: 0.3, color: 0xe0b44c },
  { x: 5.6, y: 0.575, z: -7.6, size: 1.15, rotationY: -0.3, color: 0x6aa878 },
  { x: 3.2, y: 0.55, z: -11.8, size: 1.1, rotationY: 0.25, color: 0xd98a4b },
  { x: -1.2, y: 0.5, z: -19.5, size: 1.0, rotationY: -0.3, color: 0x9a7ab8 },
];

const GIFTS = [
  { x: -2.0, z: -8.2, size: 0.75, rotationY: 0.2, boxColor: 0xc9574a, lidColor: 0xffe3a8 },
  { x: -3.4, z: -9.8, size: 0.6, rotationY: -0.3, boxColor: 0x5b8ec4, lidColor: 0xfff0d0 },
  { x: 2.1, z: -8.6, size: 0.72, rotationY: -0.2, boxColor: 0x6aa878, lidColor: 0xffe3a8 },
  { x: 3.5, z: -10.2, size: 0.6, rotationY: 0.3, boxColor: 0xc9574a, lidColor: 0xfff0d0 },
  { x: 1.6, z: -16.5, size: 0.85, rotationY: 0.15, boxColor: 0x9a7ab8, lidColor: 0xffe3a8 },
] as const;

function createToyBlock(spec: BlockSpec, faceMaterial: Material): Group {
  const block = new Group();

  const cube = new Mesh(
    new BoxGeometry(spec.size, spec.size, spec.size),
    new MeshStandardMaterial({ color: spec.color, roughness: 0.7 }),
  );
  cube.castShadow = true;
  cube.receiveShadow = true;
  block.add(cube);

  const face = new Mesh(
    new BoxGeometry(spec.size * 0.7, spec.size * 0.7, 0.05),
    faceMaterial,
  );
  face.position.z = spec.size * 0.5 + 0.01;
  block.add(face);

  block.position.set(spec.x, spec.y, spec.z);
  block.rotation.y = spec.rotationY;
  return block;
}

function createNutcracker(
  x: number,
  z: number,
  rotationY: number,
  coatMaterial: Material,
  skinMaterial: Material,
  beardMaterial: Material,
  hatMaterial: Material,
  goldMaterial: Material,
): Group {
  const nutcracker = new Group();

  const boots = new Mesh(new BoxGeometry(0.68, 0.5, 0.48), hatMaterial);
  boots.position.y = 0.25;
  boots.castShadow = true;
  nutcracker.add(boots);

  const torso = new Mesh(new BoxGeometry(0.82, 0.85, 0.52), coatMaterial);
  torso.position.y = 0.925;
  torso.castShadow = true;
  nutcracker.add(torso);

  const belt = new Mesh(new BoxGeometry(0.86, 0.14, 0.56), goldMaterial);
  belt.position.y = 0.78;
  nutcracker.add(belt);

  const head = new Mesh(new BoxGeometry(0.56, 0.48, 0.48), skinMaterial);
  head.position.y = 1.59;
  head.castShadow = true;
  nutcracker.add(head);

  const beard = new Mesh(new BoxGeometry(0.44, 0.26, 0.08), beardMaterial);
  beard.position.set(0, 1.46, 0.26);
  nutcracker.add(beard);

  const brim = new Mesh(new CylinderGeometry(0.35, 0.35, 0.08, 8), goldMaterial);
  brim.position.y = 1.86;
  nutcracker.add(brim);

  const hat = new Mesh(new CylinderGeometry(0.28, 0.31, 0.48, 8), hatMaterial);
  hat.position.y = 2.14;
  hat.castShadow = true;
  nutcracker.add(hat);

  nutcracker.position.set(x, 0, z);
  nutcracker.rotation.y = rotationY;
  return nutcracker;
}

function createRockingHorse(woodMaterial: Material, accentMaterial: Material): Group {
  const horse = new Group();

  const body = new Mesh(new BoxGeometry(1.3, 0.52, 0.44), woodMaterial);
  body.position.y = 1.08;
  body.castShadow = true;
  horse.add(body);

  const neck = new Mesh(new BoxGeometry(0.3, 0.62, 0.36), woodMaterial);
  neck.position.set(0.5, 1.42, 0);
  neck.rotation.z = -0.25;
  neck.castShadow = true;
  horse.add(neck);

  const head = new Mesh(new BoxGeometry(0.52, 0.3, 0.32), woodMaterial);
  head.position.set(0.72, 1.72, 0);
  head.rotation.z = -0.1;
  head.castShadow = true;
  horse.add(head);

  const mane = new Mesh(new BoxGeometry(0.12, 0.55, 0.38), accentMaterial);
  mane.position.set(0.34, 1.48, 0);
  mane.rotation.z = -0.25;
  horse.add(mane);

  const tail = new Mesh(new ConeGeometry(0.13, 0.48, 6), accentMaterial);
  tail.position.set(-0.72, 1.08, 0);
  tail.rotation.z = 0.7;
  horse.add(tail);

  const legGeometry = new BoxGeometry(0.13, 0.55, 0.13);
  for (const legX of [-0.42, 0.42]) {
    for (const legZ of [-0.14, 0.14]) {
      const leg = new Mesh(legGeometry, woodMaterial);
      leg.position.set(legX, 0.62, legZ);
      leg.castShadow = true;
      horse.add(leg);
    }
  }

  const rockerGeometry = new TorusGeometry(0.85, 0.06, 6, 12, Math.PI * 0.7);
  for (const rockerZ of [-0.22, 0.22]) {
    const rocker = new Mesh(rockerGeometry, accentMaterial);
    rocker.position.set(0, 0.91, rockerZ);
    rocker.rotation.z = Math.PI * 1.15;
    rocker.castShadow = true;
    horse.add(rocker);
  }

  horse.position.set(0, 0, -13.2);
  horse.rotation.y = -0.25;
  return horse;
}

export function buildToyWorkshopEnvironment(): EnvironmentBuild {
  const root = new Group();

  const faceMaterial = new MeshStandardMaterial({ color: 0xf7ead0, roughness: 0.75 });
  const redCoatMaterial = new MeshStandardMaterial({ color: 0xb83e3e, roughness: 0.7 });
  const tealCoatMaterial = new MeshStandardMaterial({ color: 0x3f7d7a, roughness: 0.7 });
  const skinMaterial = new MeshStandardMaterial({ color: 0xf0c9a6, roughness: 0.8 });
  const beardMaterial = new MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.9 });
  const hatMaterial = new MeshStandardMaterial({ color: 0x2e2a33, roughness: 0.75 });
  const goldMaterial = new MeshStandardMaterial({ color: 0xd9a441, roughness: 0.45 });
  const horseWoodMaterial = new MeshStandardMaterial({ color: 0xb57a4b, roughness: 0.75 });
  const horseAccentMaterial = new MeshStandardMaterial({ color: 0x8f3f35, roughness: 0.8 });
  const lanternRoofMaterial = new MeshStandardMaterial({ color: 0x8f4a32, roughness: 0.8 });
  const lanternGlowMaterial = new MeshStandardMaterial({
    color: 0xc58a38,
    emissive: 0xffbe6b,
    emissiveIntensity: 1.5,
    roughness: 0.4,
  });

  for (const spec of BLOCKS) {
    root.add(createToyBlock(spec, faceMaterial));
  }

  root.add(
    createNutcracker(-4.6, -9.5, 0.35, redCoatMaterial, skinMaterial, beardMaterial, hatMaterial, goldMaterial),
    createNutcracker(4.6, -10.0, -0.35, tealCoatMaterial, skinMaterial, beardMaterial, hatMaterial, goldMaterial),
    createRockingHorse(horseWoodMaterial, horseAccentMaterial),
  );

  for (const gift of GIFTS) {
    const s = gift.size;
    const body = new Mesh(
      new BoxGeometry(s, s * 0.75, s),
      new MeshStandardMaterial({ color: gift.boxColor, roughness: 0.65 }),
    );
    body.position.set(gift.x, s * 0.375, gift.z);
    body.rotation.y = gift.rotationY;
    body.castShadow = true;
    root.add(body);

    const lid = new Mesh(
      new BoxGeometry(s * 1.08, s * 0.16, s * 1.08),
      new MeshStandardMaterial({ color: gift.lidColor, roughness: 0.6 }),
    );
    lid.position.set(gift.x, s * 0.83, gift.z);
    lid.rotation.y = gift.rotationY;
    lid.castShadow = true;
    root.add(lid);
  }

  root.add(
    createLantern(-2.4, -17.5, hatMaterial, lanternRoofMaterial, beardMaterial, lanternGlowMaterial),
    createLantern(2.4, -17.5, hatMaterial, lanternRoofMaterial, beardMaterial, lanternGlowMaterial),
  );

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xffd9b0,
    hemisphereGroundColor: 0x8c6a5a,
    hemisphereIntensity: 1.45,
    sunColor: 0xffc27d,
    sunIntensity: 1.6,
    lightHud: true,
    showClouds: false,
  };
}
