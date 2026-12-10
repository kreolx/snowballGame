import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createFence, createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x8fb4d6;
const FOG_COLOR = 0xdbe7ef;
const SNOW_COLOR = 0xf4f3e9;
const ROCK_NEAR_COLOR = 0x97a3b8;
const ROCK_FAR_COLOR = 0xaeb9cc;
const SNOW_CAP_COLOR = 0xf8fbfd;
const PATH_COLOR = 0xe7dfc8;
const STONE_COLOR = 0xb7c0cb;
const BARK_COLOR = 0x493a30;
const FOLIAGE_COLOR = 0x4a7561;
const BOARD_COLOR = 0xb98a5e;

// Слоистые горы: x, z, высота, радиус основания, индекс материала скал
const MOUNTAINS = [
  { x: 0, z: -24, height: 15, radius: 12.5, far: false },
  { x: -13.5, z: -21, height: 11, radius: 9, far: true },
  { x: 13.5, z: -21, height: 12, radius: 9.5, far: true },
] as const;

// Сегменты поднимающейся тропы
const PATH_SEGMENTS = [
  { x: 2.8, z: -5, y: 0.06 },
  { x: 1.44, z: -8, y: 0.28 },
  { x: 0.08, z: -11, y: 0.5 },
  { x: -1.28, z: -14, y: 0.72 },
  { x: -2.64, z: -17, y: 0.94 },
] as const;

// Камни вдоль тропы: x, y, z, размер
const STONES = [
  { x: 0.9, y: 0.1, z: -6.3, size: 0.26 },
  { x: 4.3, y: 0.08, z: -7.6, size: 0.22 },
  { x: 1.0, y: 0.24, z: -10.4, size: 0.3 },
  { x: 3.2, y: 0.3, z: -12.8, size: 0.24 },
  { x: -1.5, y: 0.42, z: -14.8, size: 0.28 },
  { x: 1.8, y: 0.54, z: -16.8, size: 0.22 },
] as const;

const PINES = [
  [-7.5, -9, 3.6],
  [-8.5, -14, 4.6],
  [7.5, -16, 4.0],
] as const;

function createMountain(
  x: number,
  z: number,
  height: number,
  radius: number,
  rockMaterial: MeshStandardMaterial,
  capMaterial: MeshStandardMaterial,
): Group {
  const mountain = new Group();
  const rotation = x * 0.13 + z * 0.07;

  const base = new Mesh(new ConeGeometry(radius, height, 6), rockMaterial);
  base.position.y = height * 0.5;
  base.rotation.y = rotation;
  base.castShadow = true;
  base.receiveShadow = true;
  mountain.add(base);

  const shoulder = new Mesh(new ConeGeometry(radius * 0.62, height * 0.5, 6), rockMaterial);
  shoulder.position.y = height * 0.42;
  shoulder.rotation.y = rotation + 0.35;
  shoulder.castShadow = true;
  mountain.add(shoulder);

  const cap = new Mesh(new ConeGeometry(radius * 0.428, height * 0.42, 6), capMaterial);
  cap.position.y = height - height * 0.21 + 0.015;
  cap.rotation.y = rotation;
  cap.castShadow = true;
  mountain.add(cap);

  mountain.position.set(x, 0, z);
  return mountain;
}

function createSignpost(
  barkMaterial: MeshStandardMaterial,
  boardMaterial: MeshStandardMaterial,
  snowMaterial: MeshStandardMaterial,
): Group {
  const signpost = new Group();

  const post = new Mesh(new CylinderGeometry(0.07, 0.09, 2.1, 7), barkMaterial);
  post.position.y = 1.05;
  post.castShadow = true;
  signpost.add(post);

  const boards = [
    { y: 1.72, width: 0.95, rotation: 0.35 },
    { y: 1.42, width: 0.8, rotation: -0.28 },
  ];
  for (const board of boards) {
    const plank = new Mesh(new BoxGeometry(board.width, 0.2, 0.07), boardMaterial);
    plank.position.y = board.y;
    plank.rotation.y = board.rotation;
    plank.castShadow = true;
    signpost.add(plank);

    const plankSnow = new Mesh(new BoxGeometry(board.width * 0.9, 0.06, 0.08), snowMaterial);
    plankSnow.position.y = board.y + 0.13;
    plankSnow.rotation.y = board.rotation;
    signpost.add(plankSnow);
  }

  const cap = new Mesh(new SphereGeometry(0.12, 8, 6), snowMaterial);
  cap.scale.y = 0.55;
  cap.position.y = 2.12;
  signpost.add(cap);

  return signpost;
}

export function buildMountainTrailEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: SNOW_COLOR, roughness: 0.95, metalness: 0 });
  const rockNearMaterial = new MeshStandardMaterial({
    color: ROCK_NEAR_COLOR,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const rockFarMaterial = new MeshStandardMaterial({
    color: ROCK_FAR_COLOR,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const snowCapMaterial = new MeshStandardMaterial({
    color: SNOW_CAP_COLOR,
    roughness: 0.9,
    metalness: 0,
    flatShading: true,
  });
  const pathMaterial = new MeshStandardMaterial({ color: PATH_COLOR, roughness: 1, metalness: 0 });
  const stoneMaterial = new MeshStandardMaterial({
    color: STONE_COLOR,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const barkMaterial = new MeshStandardMaterial({ color: BARK_COLOR, roughness: 0.9, metalness: 0 });
  const foliageMaterial = new MeshStandardMaterial({
    color: FOLIAGE_COLOR,
    roughness: 0.85,
    metalness: 0,
  });
  const boardMaterial = new MeshStandardMaterial({ color: BOARD_COLOR, roughness: 0.85, metalness: 0 });

  for (const mountain of MOUNTAINS) {
    root.add(
      createMountain(
        mountain.x,
        mountain.z,
        mountain.height,
        mountain.radius,
        mountain.far ? rockFarMaterial : rockNearMaterial,
        snowCapMaterial,
      ),
    );
  }

  // Тропа, поднимающаяся в гору за ареной
  const pathTilt = Math.atan2(-6.8, -15) + Math.PI;
  const pathGeometry = new BoxGeometry(3.2, 0.12, 3.4);
  for (const segment of PATH_SEGMENTS) {
    const slab = new Mesh(pathGeometry, pathMaterial);
    slab.position.set(segment.x, segment.y, segment.z);
    slab.rotation.y = pathTilt;
    slab.receiveShadow = true;
    root.add(slab);
  }

  const stoneGeometry = new IcosahedronGeometry(1, 0);
  for (const stone of STONES) {
    const rock = new Mesh(stoneGeometry, stoneMaterial);
    rock.position.set(stone.x, stone.y, stone.z);
    rock.scale.setScalar(stone.size);
    rock.rotation.set(stone.z * 0.4, stone.x, stone.z * 0.2);
    rock.castShadow = true;
    root.add(rock);
  }

  const signpost = createSignpost(barkMaterial, boardMaterial, snowMaterial);
  signpost.position.set(4.9, 0, -6.4);
  signpost.rotation.y = -0.2;
  root.add(signpost);

  // Ограждение вдоль правого края тропы
  const fence = createFence(barkMaterial, snowMaterial);
  fence.position.set(4.5, 0, -13);
  fence.rotation.y = -0.9;
  root.add(fence);

  for (const [x, z, height] of PINES) {
    root.add(createPineTree(x, z, height, barkMaterial, foliageMaterial, snowMaterial));
  }

  return { root, skyColor: SKY_COLOR, fogColor: FOG_COLOR };
}
