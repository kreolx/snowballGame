import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x9cc8e2;
const FOG_COLOR = 0xd9edf5;
const SNOW_COLOR = 0xf4f3e9;
const SNOW_SHADE_COLOR = 0xa9c9d5;
const BARK_COLOR = 0x493a30;
const FOLIAGE_COLOR = 0x5c7f92;
const DOOR_COLOR = 0x7fb6d9;

const FLAG_PINK = 0xf6a9bd;
const FLAG_BLUE = 0xa8d4f0;
const FLAG_YELLOW = 0xfbe6a2;
const FLAG_MINT = 0xb5e3c3;
const WALL_Z = -16;

function createPennant(material: MeshStandardMaterial): Mesh {
  const pennant = new Mesh(new ConeGeometry(0.18, 0.6, 3), material);
  pennant.rotation.z = -Math.PI * 0.5;
  pennant.scale.z = 0.35;
  return pennant;
}

export function buildSnowFortressEnvironment(): EnvironmentBuild {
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
  const foliageMaterial = new MeshStandardMaterial({
    color: FOLIAGE_COLOR,
    roughness: 0.85,
    metalness: 0,
  });
  const doorMaterial = new MeshStandardMaterial({
    color: DOOR_COLOR,
    roughness: 0.7,
    metalness: 0,
  });
  const flagPink = new MeshStandardMaterial({ color: FLAG_PINK, roughness: 0.65, metalness: 0 });
  const flagBlue = new MeshStandardMaterial({ color: FLAG_BLUE, roughness: 0.65, metalness: 0 });
  const flagYellow = new MeshStandardMaterial({ color: FLAG_YELLOW, roughness: 0.65, metalness: 0 });
  const flagMint = new MeshStandardMaterial({ color: FLAG_MINT, roughness: 0.65, metalness: 0 });

  const plinth = new Mesh(new BoxGeometry(21.5, 0.6, 1.8), snowShadeMaterial);
  plinth.position.set(0, 0.3, WALL_Z);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  const wall = new Mesh(new BoxGeometry(20, 2.1, 1.3), snowMaterial);
  wall.position.set(0, 1.65, WALL_Z);
  wall.castShadow = true;
  wall.receiveShadow = true;
  root.add(wall);

  for (let index = 0; index < 15; index += 1) {
    const merlon = new Mesh(new BoxGeometry(0.72, 0.62, 1.3), snowMaterial);
    merlon.position.set(-9.8 + index * 1.4, 3.01, WALL_Z);
    merlon.castShadow = true;
    root.add(merlon);
  }

  const door = new Mesh(new BoxGeometry(1.3, 1.5, 0.18), doorMaterial);
  door.position.set(0, 1.35, WALL_Z + 0.72);
  root.add(door);

  const doorLintel = new Mesh(new BoxGeometry(1.7, 0.24, 0.34), snowMaterial);
  doorLintel.position.set(0, 2.22, WALL_Z + 0.72);
  root.add(doorLintel);

  for (const side of [-1, 1]) {
    const towerX = side * 10.2;

    const tower = new Mesh(new CylinderGeometry(1.45, 1.7, 3.6, 10), snowMaterial);
    tower.position.set(towerX, 1.8, WALL_Z + 0.4);
    tower.castShadow = true;
    tower.receiveShadow = true;
    root.add(tower);

    const towerFlagMaterial = side < 0 ? flagPink : flagBlue;

    const roof = new Mesh(new ConeGeometry(2.0, 1.5, 10), towerFlagMaterial);
    roof.position.set(towerX, 4.35, WALL_Z + 0.4);
    roof.castShadow = true;
    root.add(roof);

    const roofSnow = new Mesh(new ConeGeometry(1.7, 0.7, 10), snowMaterial);
    roofSnow.position.set(towerX, 4.9, WALL_Z + 0.4);
    root.add(roofSnow);

    const pole = new Mesh(new CylinderGeometry(0.035, 0.035, 0.95, 6), barkMaterial);
    pole.position.set(towerX, 5.6, WALL_Z + 0.4);
    root.add(pole);

    const pennant = createPennant(towerFlagMaterial);
    pennant.position.set(towerX + 0.33, 5.78, WALL_Z + 0.4);
    root.add(pennant);
  }

  const wallFlagXs = [-6, 0, 6];
  const wallFlagMaterials = [flagPink, flagBlue, flagYellow, flagMint];
  wallFlagXs.forEach((x, index) => {
    const pole = new Mesh(new CylinderGeometry(0.03, 0.03, 1.0, 6), barkMaterial);
    pole.position.set(x, 3.2, WALL_Z);
    root.add(pole);

    const pennant = createPennant(wallFlagMaterials[index % wallFlagMaterials.length] ?? flagPink);
    pennant.position.set(x + 0.3, 3.52, WALL_Z);
    root.add(pennant);
  });

  const driftGeometry = new SphereGeometry(1, 14, 8);
  const drifts = [
    { x: -4.2, z: WALL_Z + 1.4, sx: 1.8, sy: 0.45, sz: 1.1 },
    { x: 4.4, z: WALL_Z + 1.3, sx: 1.6, sy: 0.4, sz: 1.0 },
    { x: -7.6, z: WALL_Z + 1.1, sx: 1.4, sy: 0.38, sz: 0.9 },
    { x: 7.8, z: WALL_Z + 1.2, sx: 1.5, sy: 0.4, sz: 0.95 },
  ];
  for (const drift of drifts) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, -0.12, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    mound.castShadow = true;
    root.add(mound);
  }

  root.add(
    createPineTree(-9.5, -12, 4.2, barkMaterial, foliageMaterial, snowMaterial),
    createPineTree(9.5, -12.5, 3.6, barkMaterial, foliageMaterial, snowMaterial),
  );

  return { root, skyColor: SKY_COLOR, fogColor: FOG_COLOR };
}
