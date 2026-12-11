import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x060d1f;
const FOG_COLOR = 0x101f3a;

const RELAY_POSTS: ReadonlyArray<readonly [number, number]> = [
  [-9.2, -8.5],
  [9.2, -9.5],
  [-10.5, -15.0],
  [10.5, -16.0],
];

const DRIFTS = [
  { x: -5.0, z: -18.5, sx: 3.4, sy: 0.6, sz: 2.0 },
  { x: 4.6, z: -19.5, sx: 3.6, sy: 0.65, sz: 2.1 },
  { x: -9.6, z: -6.4, sx: 2.5, sy: 0.5, sz: 1.6 },
  { x: 9.6, z: -6.8, sx: 2.5, sy: 0.5, sz: 1.6 },
] as const;

const SNOWY_ROCKS: ReadonlyArray<readonly [number, number, number]> = [
  [-10.6, -11.2, 1.1],
  [9.6, -12.6, 1.3],
  [14.6, -19.5, 1.5],
];

function pseudoRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function createStars(): Points<BufferGeometry, PointsMaterial> {
  const STAR_COUNT = 160;
  const positions = new Float32Array(STAR_COUNT * 3);

  for (let index = 0; index < STAR_COUNT; index += 1) {
    positions[index * 3] = (pseudoRandom(index * 3 + 11) - 0.5) * 68;
    positions[index * 3 + 1] = 4.5 + pseudoRandom(index * 3 + 12) * 22;
    positions[index * 3 + 2] = -28 - pseudoRandom(index * 3 + 13) * 28;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));

  const material = new PointsMaterial({
    color: 0xe8f0ff,
    size: 1.8,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    fog: false,
  });

  const stars = new Points(geometry, material);
  stars.frustumCulled = false;
  return stars;
}

function createObservatory(
  whiteMaterial: MeshStandardMaterial,
  trimMaterial: MeshStandardMaterial,
  darkMaterial: MeshStandardMaterial,
  goldMaterial: MeshStandardMaterial,
  snowMaterial: MeshStandardMaterial,
  windowMaterial: MeshStandardMaterial,
): Group {
  const observatory = new Group();

  const pad = new Mesh(new CylinderGeometry(3.9, 4.2, 0.4, 16), snowMaterial);
  pad.position.y = 0.2;
  pad.receiveShadow = true;
  observatory.add(pad);

  const drum = new Mesh(new CylinderGeometry(3.1, 3.4, 3.4, 16), whiteMaterial);
  drum.position.y = 2.0;
  drum.castShadow = true;
  drum.receiveShadow = true;
  observatory.add(drum);

  const dome = new Mesh(
    new SphereGeometry(3.15, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.5),
    whiteMaterial,
  );
  dome.position.y = 3.7;
  dome.castShadow = true;
  observatory.add(dome);

  const snowRim = new Mesh(new TorusGeometry(3.12, 0.16, 6, 24), snowMaterial);
  snowRim.rotation.x = Math.PI * 0.5;
  snowRim.position.y = 3.72;
  observatory.add(snowRim);

  const slit = new Mesh(new BoxGeometry(1.35, 2.1, 0.6), darkMaterial);
  slit.position.set(-1.45, 5.15, 0.85);
  slit.rotation.z = 0.55;
  observatory.add(slit);

  const telescope = new Mesh(new CylinderGeometry(0.4, 0.52, 3.2, 10), trimMaterial);
  telescope.position.set(-1.6, 5.95, 0.85);
  telescope.rotation.z = 0.55;
  telescope.castShadow = true;
  observatory.add(telescope);

  const rim = new Mesh(new CylinderGeometry(0.5, 0.5, 0.32, 10), goldMaterial);
  rim.position.set(-2.44, 7.27, 0.85);
  rim.rotation.z = 0.55;
  observatory.add(rim);

  const door = new Mesh(new BoxGeometry(0.95, 1.8, 0.14), darkMaterial);
  door.position.set(0, 1.25, 3.36);
  observatory.add(door);

  const windowGeometry = new BoxGeometry(0.62, 0.55, 0.12);
  for (const windowX of [-1.75, 1.75]) {
    const window = new Mesh(windowGeometry, windowMaterial);
    window.position.set(windowX, 2.25, 3.22);
    observatory.add(window);
  }

  return observatory;
}

function createAntenna(
  metalMaterial: MeshStandardMaterial,
  dishMaterial: MeshStandardMaterial,
  snowMaterial: MeshStandardMaterial,
  beaconMaterial: MeshStandardMaterial,
): Group {
  const antenna = new Group();

  const base = new Mesh(new CylinderGeometry(1.8, 2.2, 0.4, 10), snowMaterial);
  base.position.y = 0.2;
  base.receiveShadow = true;
  antenna.add(base);

  const mastLower = new Mesh(new CylinderGeometry(0.12, 0.2, 5.0, 6), metalMaterial);
  mastLower.position.y = 2.9;
  mastLower.castShadow = true;
  antenna.add(mastLower);

  const mastUpper = new Mesh(new CylinderGeometry(0.06, 0.12, 4.0, 6), metalMaterial);
  mastUpper.position.y = 7.3;
  mastUpper.castShadow = true;
  antenna.add(mastUpper);

  for (const barY of [4.2, 6.2]) {
    const bar = new Mesh(new CylinderGeometry(0.05, 0.05, 2.1, 5), metalMaterial);
    bar.rotation.z = Math.PI * 0.5;
    bar.position.y = barY;
    antenna.add(bar);
  }

  const dishPivot = new Group();
  dishPivot.position.set(-0.35, 8.1, 0.35);
  dishPivot.rotation.set(-0.45, 0, -0.35);

  const dish = new Mesh(
    new SphereGeometry(1.6, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.34),
    dishMaterial,
  );
  dish.scale.y = 0.65;
  dish.castShadow = true;
  dishPivot.add(dish);

  const feedRod = new Mesh(new CylinderGeometry(0.035, 0.035, 1.25, 5), metalMaterial);
  feedRod.position.y = 0.62;
  dishPivot.add(feedRod);

  const feedTip = new Mesh(new SphereGeometry(0.12, 6, 5), metalMaterial);
  feedTip.position.y = 1.28;
  dishPivot.add(feedTip);
  antenna.add(dishPivot);

  const beacon = new Mesh(new SphereGeometry(0.15, 8, 6), beaconMaterial);
  beacon.position.set(0, 9.38, 0);
  antenna.add(beacon);

  return antenna;
}

export function buildSpaceObservatoryEnvironment(): EnvironmentBuild {
  const root = new Group();

  const whiteMaterial = new MeshStandardMaterial({ color: 0xeef2f8, roughness: 0.55, metalness: 0.1 });
  const trimMaterial = new MeshStandardMaterial({ color: 0x8fa3c0, roughness: 0.4, metalness: 0.35 });
  const darkMaterial = new MeshStandardMaterial({ color: 0x1b263d, roughness: 0.6, metalness: 0.2 });
  const goldMaterial = new MeshStandardMaterial({ color: 0xe8c07a, roughness: 0.35, metalness: 0.5 });
  const snowMaterial = new MeshStandardMaterial({ color: 0xdfe9f5, roughness: 0.95 });
  const windowMaterial = new MeshStandardMaterial({
    color: 0x8a6a3a,
    emissive: 0xffd98a,
    emissiveIntensity: 1.2,
    roughness: 0.4,
  });
  const metalMaterial = new MeshStandardMaterial({ color: 0x9aa8bf, roughness: 0.45, metalness: 0.45 });
  const dishMaterial = new MeshStandardMaterial({
    color: 0xdde6f2,
    roughness: 0.5,
    metalness: 0.2,
    side: DoubleSide,
  });
  const beaconMaterial = new MeshStandardMaterial({
    color: 0xff6b6b,
    emissive: 0xff2d2d,
    emissiveIntensity: 1.6,
    roughness: 0.4,
  });
  const relayGlowMaterial = new MeshStandardMaterial({
    color: 0x9fe8ff,
    emissive: 0x3ec8ff,
    emissiveIntensity: 1.4,
    roughness: 0.35,
  });
  const rockMaterial = new MeshStandardMaterial({
    color: 0x33415c,
    roughness: 0.9,
    flatShading: true,
  });
  const barkMaterial = new MeshStandardMaterial({ color: 0x3d3440, roughness: 0.9 });
  const pineMaterial = new MeshStandardMaterial({ color: 0x3c6275, roughness: 0.85, flatShading: true });

  root.add(createStars());

  const planet = new Mesh(
    new SphereGeometry(1.6, 14, 10),
    new MeshBasicMaterial({ color: 0xd6c4ee, fog: false }),
  );
  planet.position.set(13.5, 15.5, -46);
  root.add(planet);

  const planetRing = new Mesh(
    new TorusGeometry(2.6, 0.16, 6, 32),
    new MeshBasicMaterial({ color: 0x8fc8e0, fog: false }),
  );
  planetRing.position.set(13.5, 15.5, -46);
  planetRing.rotation.set(1.15, 0.25, 0.35);
  root.add(planetRing);

  const observatory = createObservatory(
    whiteMaterial,
    trimMaterial,
    darkMaterial,
    goldMaterial,
    snowMaterial,
    windowMaterial,
  );
  observatory.position.set(11.5, 0, -24);
  observatory.rotation.y = -0.2;
  root.add(observatory);

  const antenna = createAntenna(metalMaterial, dishMaterial, snowMaterial, beaconMaterial);
  antenna.position.set(-12.5, 0, -22);
  antenna.rotation.y = 0.25;
  root.add(antenna);

  const postGeometry = new CylinderGeometry(0.08, 0.13, 1.6, 6);
  const relayGlowGeometry = new SphereGeometry(0.18, 8, 6);
  for (const [x, z] of RELAY_POSTS) {
    const post = new Mesh(postGeometry, metalMaterial);
    post.position.set(x, 0.8, z);
    post.castShadow = true;
    root.add(post);

    const glow = new Mesh(relayGlowGeometry, relayGlowMaterial);
    glow.position.set(x, 1.7, z);
    root.add(glow);
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  for (const drift of DRIFTS) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.position.set(drift.x, -drift.sy * 0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.receiveShadow = true;
    root.add(mound);
  }

  const rockGeometry = new DodecahedronGeometry(1, 0);
  for (const [x, z, size] of SNOWY_ROCKS) {
    const rock = new Mesh(rockGeometry, rockMaterial);
    rock.position.set(x, size * 0.45, z);
    rock.scale.set(size * 1.2, size * 0.75, size);
    rock.rotation.y = x * 0.3;
    rock.castShadow = true;
    rock.receiveShadow = true;
    root.add(rock);

    const cap = new Mesh(new SphereGeometry(1, 10, 6), snowMaterial);
    cap.position.set(x, size * 0.98, z);
    cap.scale.set(size * 0.95, size * 0.28, size * 0.8);
    root.add(cap);
  }

  root.add(createPineTree(15.0, -15.5, 3.8, barkMaterial, pineMaterial, snowMaterial));

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x4c6a9c,
    hemisphereGroundColor: 0x131d30,
    hemisphereIntensity: 0.8,
    sunColor: 0xaec8ff,
    sunIntensity: 0.65,
    lightHud: true,
    showClouds: false,
  };
}
