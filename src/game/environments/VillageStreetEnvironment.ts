import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { createFence, createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xacc6d8;
const FOG_COLOR = 0xe4ddcd;
const SNOW_COLOR = 0xf4f3e9;
const SNOW_SHADE_COLOR = 0xa9c9d5;
const BARK_COLOR = 0x493a30;

interface HouseConfig {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: number;
  roofColor: number;
}

const HOUSES: HouseConfig[] = [
  { x: -7.2, z: -9.5, width: 3.2, depth: 2.7, height: 2.0, color: 0xe3cda8, roofColor: 0xa9553f },
  { x: -2.4, z: -14.5, width: 2.6, depth: 2.3, height: 1.7, color: 0xb3c6a0, roofColor: 0x6d7b8a },
  { x: 2.4, z: -10.8, width: 3.5, depth: 2.9, height: 2.3, color: 0xd8a8a0, roofColor: 0x8a5a44 },
  { x: 7.4, z: -15.8, width: 2.8, depth: 2.4, height: 1.85, color: 0xa9bdd0, roofColor: 0x59636f },
  { x: -6.0, z: -20.0, width: 2.5, depth: 2.2, height: 1.6, color: 0xd6c2de, roofColor: 0x74566b },
];

function createHouse(
  config: HouseConfig,
  snowMaterial: MeshStandardMaterial,
  windowMaterial: MeshStandardMaterial,
  barkMaterial: MeshStandardMaterial,
): Group {
  const house = new Group();
  const { width, depth, height } = config;

  const bodyMaterial = new MeshStandardMaterial({
    color: config.color,
    roughness: 0.85,
    metalness: 0,
  });
  const roofMaterial = new MeshStandardMaterial({
    color: config.roofColor,
    roughness: 0.8,
    metalness: 0,
  });

  const body = new Mesh(new BoxGeometry(width, height, depth), bodyMaterial);
  body.position.y = height * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  const roofRadius = (width * 0.5 + 0.3) / 0.866;
  const roofGeometry = new CylinderGeometry(roofRadius, roofRadius, depth + 0.5, 3);
  roofGeometry.rotateX(-Math.PI * 0.5);

  const roof = new Mesh(roofGeometry, roofMaterial);
  roof.position.y = height + roofRadius * 0.5;
  roof.castShadow = true;
  house.add(roof);

  const snowRoofGeometry = new CylinderGeometry(
    roofRadius * 1.05,
    roofRadius * 1.05,
    (depth + 0.5) * 1.04,
    3,
  );
  snowRoofGeometry.rotateX(-Math.PI * 0.5);

  const roofSnow = new Mesh(snowRoofGeometry, snowMaterial);
  roofSnow.position.y = height + roofRadius * 0.5 + 0.07;
  roofSnow.castShadow = true;
  house.add(roofSnow);

  const door = new Mesh(new BoxGeometry(0.55, 0.95, 0.08), barkMaterial);
  door.position.set(0, 0.48, depth * 0.5 + 0.03);
  house.add(door);

  for (const side of [-1, 1]) {
    const window = new Mesh(new PlaneGeometry(0.42, 0.5), windowMaterial);
    window.position.set(side * width * 0.26, height * 0.62, depth * 0.5 + 0.02);
    house.add(window);
  }

  const chimney = new Mesh(new BoxGeometry(0.32, 0.7, 0.32), bodyMaterial);
  const chimneyX = width * 0.2;
  chimney.position.set(chimneyX, height + roofRadius * 1.5 - chimneyX * 1.732 - 0.1, 0);
  chimney.castShadow = true;
  house.add(chimney);

  const chimneySnow = new Mesh(new BoxGeometry(0.42, 0.12, 0.42), snowMaterial);
  chimneySnow.position.set(chimneyX, chimney.position.y + 0.4, 0);
  house.add(chimneySnow);

  house.position.set(config.x, 0, config.z);
  return house;
}

export function buildVillageStreetEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({
    color: SNOW_COLOR,
    roughness: 0.95,
    metalness: 0,
  });
  const snowShadeMaterial = new MeshStandardMaterial({
    color: SNOW_SHADE_COLOR,
    roughness: 1,
    metalness: 0,
  });
  const barkMaterial = new MeshStandardMaterial({
    color: BARK_COLOR,
    roughness: 0.9,
    metalness: 0,
  });
  const windowMaterial = new MeshStandardMaterial({
    color: 0x5a4632,
    emissive: 0xffb45e,
    emissiveIntensity: 1.6,
    roughness: 0.6,
    metalness: 0,
  });
  const glowMaterial = new MeshStandardMaterial({
    color: 0xc58a38,
    emissive: 0xffc46b,
    emissiveIntensity: 1.3,
    roughness: 0.5,
    metalness: 0,
  });
  const logEndMaterial = new MeshStandardMaterial({
    color: 0x6b543c,
    roughness: 0.95,
    metalness: 0,
  });

  for (const config of HOUSES) {
    root.add(createHouse(config, snowMaterial, windowMaterial, barkMaterial));
  }

  root.add(createFence(barkMaterial, snowShadeMaterial));

  const woodpile = new Group();
  const logGeometry = new CylinderGeometry(0.16, 0.16, 1.1, 7);
  const logOffsets = [
    { x: -0.36, y: 0.16 },
    { x: 0, y: 0.16 },
    { x: 0.36, y: 0.16 },
    { x: -0.18, y: 0.44 },
    { x: 0.18, y: 0.44 },
    { x: 0, y: 0.72 },
  ];
  for (const offset of logOffsets) {
    const log = new Mesh(logGeometry, logEndMaterial);
    log.rotation.x = Math.PI * 0.5;
    log.position.set(offset.x, offset.y, 0);
    log.castShadow = true;
    woodpile.add(log);
  }
  woodpile.position.set(8.8, 0, -8.2);
  woodpile.rotation.y = 0.25;
  root.add(woodpile);

  root.add(createLantern(-9.6, -7.2, barkMaterial, logEndMaterial, snowMaterial, glowMaterial));

  return { root, skyColor: SKY_COLOR, fogColor: FOG_COLOR };
}
