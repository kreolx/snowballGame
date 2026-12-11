import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createLantern, createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x2e3558;
const FOG_COLOR = 0x7a5c6e;
const TRAIN_Z = -20.5;
const FRONT_RAIL_Z = -19.65;
const RAIL_HEAD_Y = 0.31;
const PLATFORM_TOP = 0.58;

const TRAIN_OFFSET_X = 4.2;
const CAR_XS = [-1.8 + TRAIN_OFFSET_X, 6.8 + TRAIN_OFFSET_X] as const;
const SLEEPER_XS = [-12, -6, 0, 6, 12] as const;
const WINDOW_OFFSETS = [-2.4, 0, 2.4] as const;

export function buildSnowyStationEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xbcc8de, roughness: 0.95 });
  const platformMaterial = new MeshStandardMaterial({ color: 0x6d7387, roughness: 0.95 });
  const edgeMaterial = new MeshStandardMaterial({ color: 0xd9c9a3, roughness: 0.9 });
  const gravelMaterial = new MeshStandardMaterial({ color: 0x4c4a58, roughness: 1 });
  const railMaterial = new MeshStandardMaterial({ color: 0x8a8f9e, roughness: 0.4, metalness: 0.5 });
  const woodMaterial = new MeshStandardMaterial({ color: 0x5b3d2e, roughness: 0.9 });
  const benchMaterial = new MeshStandardMaterial({ color: 0x8f5e3c, roughness: 0.85 });
  const signMaterial = new MeshStandardMaterial({ color: 0x2f4a5e, roughness: 0.8 });
  const signFaceMaterial = new MeshStandardMaterial({
    color: 0xe9dfc8,
    emissive: 0x8a7a58,
    emissiveIntensity: 0.35,
    roughness: 0.7,
  });
  const trainBodyMaterial = new MeshStandardMaterial({ color: 0x252838, roughness: 0.85 });
  const trainRoofMaterial = new MeshStandardMaterial({ color: 0x1b1e2b, roughness: 0.9 });
  const trainWindowMaterial = new MeshStandardMaterial({
    color: 0x8a5a2a,
    emissive: 0xffb84d,
    emissiveIntensity: 1.9,
    roughness: 0.4,
  });
  const headlightMaterial = new MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffe28a,
    emissiveIntensity: 2.6,
    roughness: 0.3,
  });
  const lanternRoofMaterial = new MeshStandardMaterial({ color: 0x3a3240, roughness: 0.85 });
  const glowMaterial = new MeshStandardMaterial({
    color: 0xffc06a,
    emissive: 0xffb85a,
    emissiveIntensity: 1.8,
    roughness: 0.4,
  });
  const foliageMaterial = new MeshStandardMaterial({ color: 0x2f4a52, roughness: 0.9 });

  const boiler = new Mesh(new CylinderGeometry(1.05, 1.05, 4.8, 10), trainBodyMaterial);
  boiler.rotation.z = Math.PI * 0.5;
  boiler.position.set(-10.8 + TRAIN_OFFSET_X, 1.65, TRAIN_Z);
  root.add(boiler);

  const smokestack = new Mesh(new CylinderGeometry(0.28, 0.42, 1.0, 8), trainBodyMaterial);
  smokestack.position.set(-12.4 + TRAIN_OFFSET_X, 2.95, TRAIN_Z);
  root.add(smokestack);

  const cab = new Mesh(new BoxGeometry(2.3, 2.5, 2.4), trainBodyMaterial);
  cab.position.set(-8.0 + TRAIN_OFFSET_X, 1.75, TRAIN_Z);
  root.add(cab);

  const cabRoof = new Mesh(new BoxGeometry(2.7, 0.22, 2.7), trainRoofMaterial);
  cabRoof.position.set(-8.0 + TRAIN_OFFSET_X, 3.1, TRAIN_Z);
  root.add(cabRoof);

  const plow = new Mesh(new BoxGeometry(0.6, 0.7, 2.2), trainBodyMaterial);
  plow.rotation.z = -0.35;
  plow.position.set(-13.35 + TRAIN_OFFSET_X, 0.65, TRAIN_Z);
  root.add(plow);

  const headlight = new Mesh(new SphereGeometry(0.24, 8, 6), headlightMaterial);
  headlight.position.set(-13.25 + TRAIN_OFFSET_X, 2.2, TRAIN_Z);
  root.add(headlight);

  const locoWheelGeometry = new CylinderGeometry(0.55, 0.55, 0.14, 10);
  for (const x of [-11.8 + TRAIN_OFFSET_X, -9.6 + TRAIN_OFFSET_X]) {
    const wheel = new Mesh(locoWheelGeometry, trainRoofMaterial);
    wheel.rotation.x = Math.PI * 0.5;
    wheel.position.set(x, RAIL_HEAD_Y + 0.55, FRONT_RAIL_Z);
    root.add(wheel);
  }

  const carWheelGeometry = new CylinderGeometry(0.45, 0.45, 0.12, 8);
  for (const carX of CAR_XS) {
    const carBody = new Mesh(new BoxGeometry(7.8, 2.1, 2.3), trainBodyMaterial);
    carBody.position.set(carX, 1.7, TRAIN_Z);
    root.add(carBody);

    const carRoof = new Mesh(new BoxGeometry(8.1, 0.28, 2.5), trainRoofMaterial);
    carRoof.position.set(carX, 2.89, TRAIN_Z);
    root.add(carRoof);

    for (const offset of WINDOW_OFFSETS) {
      const windowMesh = new Mesh(new BoxGeometry(1.15, 0.75, 0.06), trainWindowMaterial);
      windowMesh.position.set(carX + offset, 1.95, TRAIN_Z + 1.18);
      root.add(windowMesh);
    }

    for (const offset of [-2.5, 2.5]) {
      const wheel = new Mesh(carWheelGeometry, trainRoofMaterial);
      wheel.rotation.x = Math.PI * 0.5;
      wheel.position.set(carX + offset, RAIL_HEAD_Y + 0.45, FRONT_RAIL_Z);
      root.add(wheel);
    }
  }

  const gravelBed = new Mesh(new BoxGeometry(36, 0.2, 4.2), gravelMaterial);
  gravelBed.position.set(0, 0.1, -20.5);
  gravelBed.receiveShadow = true;
  root.add(gravelBed);

  for (const z of [-19.65, -21.35]) {
    const rail = new Mesh(new BoxGeometry(36, 0.1, 0.09), railMaterial);
    rail.position.set(0, 0.26, z);
    root.add(rail);
  }

  for (const x of SLEEPER_XS) {
    const sleeper = new Mesh(new BoxGeometry(0.32, 0.1, 2.4), woodMaterial);
    sleeper.position.set(x, 0.19, -20.5);
    root.add(sleeper);
  }

  const platformBase = new Mesh(new BoxGeometry(24, 0.5, 5.8), platformMaterial);
  platformBase.position.set(0, 0.25, -9.9);
  platformBase.castShadow = true;
  platformBase.receiveShadow = true;
  root.add(platformBase);

  const platformTop = new Mesh(new BoxGeometry(24, 0.08, 5.8), platformMaterial);
  platformTop.position.set(0, 0.54, -9.9);
  platformTop.receiveShadow = true;
  root.add(platformTop);

  const safetyLine = new Mesh(new BoxGeometry(24, 0.04, 0.32), edgeMaterial);
  safetyLine.position.set(0, 0.6, -7.25);
  root.add(safetyLine);

  for (const side of [-1, 1]) {
    const drift = new Mesh(new SphereGeometry(1, 10, 6), snowMaterial);
    drift.scale.set(2.4, 0.28, 1.1);
    drift.position.set(side * 9.6, 0.56, -11.6);
    drift.receiveShadow = true;
    root.add(drift);
  }

  for (const x of [-1.7, 1.7]) {
    const post = new Mesh(new CylinderGeometry(0.07, 0.09, 2.5, 6), woodMaterial);
    post.position.set(x, PLATFORM_TOP + 1.25, -11.2);
    post.castShadow = true;
    root.add(post);
  }

  const signBoard = new Mesh(new BoxGeometry(4.1, 0.8, 0.12), signMaterial);
  signBoard.position.set(0, PLATFORM_TOP + 1.77, -11.2);
  signBoard.castShadow = true;
  root.add(signBoard);

  const signFace = new Mesh(new BoxGeometry(3.8, 0.54, 0.04), signFaceMaterial);
  signFace.position.set(0, PLATFORM_TOP + 1.77, -11.12);
  root.add(signFace);

  const signSnow = new Mesh(new BoxGeometry(4.25, 0.1, 0.2), snowMaterial);
  signSnow.position.set(0, PLATFORM_TOP + 2.22, -11.2);
  root.add(signSnow);

  const bench = new Group();
  for (const z of [-0.18, 0.18]) {
    const slat = new Mesh(new BoxGeometry(2.5, 0.09, 0.3), benchMaterial);
    slat.position.set(0, 0.44, z);
    slat.castShadow = true;
    bench.add(slat);
  }
  for (const y of [0.8, 1.1]) {
    const backSlat = new Mesh(new BoxGeometry(2.5, 0.24, 0.08), benchMaterial);
    backSlat.position.set(0, y, -0.38);
    backSlat.castShadow = true;
    bench.add(backSlat);
  }
  for (const x of [-1.0, 1.0]) {
    const leg = new Mesh(new BoxGeometry(0.12, 0.44, 0.6), woodMaterial);
    leg.position.set(x, 0.22, 0);
    leg.castShadow = true;
    bench.add(leg);
  }
  const benchSnow = new Mesh(new BoxGeometry(2.4, 0.05, 0.55), snowMaterial);
  benchSnow.position.set(0, 0.515, 0);
  bench.add(benchSnow);
  bench.position.set(4.8, PLATFORM_TOP, -10.6);
  root.add(bench);

  for (const x of [-8.2, -5.4]) {
    const post = new Mesh(new CylinderGeometry(0.08, 0.1, 2.4, 6), woodMaterial);
    post.position.set(x, PLATFORM_TOP + 1.2, -11.8);
    post.castShadow = true;
    root.add(post);
  }

  const canopy = new Mesh(new BoxGeometry(3.8, 0.14, 2.4), signMaterial);
  canopy.rotation.x = 0.18;
  canopy.position.set(-6.8, PLATFORM_TOP + 2.47, -11.2);
  canopy.castShadow = true;
  root.add(canopy);

  const canopySnow = new Mesh(new BoxGeometry(3.9, 0.1, 2.3), snowMaterial);
  canopySnow.rotation.x = 0.18;
  canopySnow.position.set(-6.8, PLATFORM_TOP + 2.59, -11.2);
  root.add(canopySnow);

  for (const [x, z] of [
    [-9.5, -7.6],
    [8.8, -7.6],
    [2.2, -12.2],
  ] as const) {
    const lantern = createLantern(x, z, woodMaterial, lanternRoofMaterial, snowMaterial, glowMaterial);
    lantern.position.y = PLATFORM_TOP;
    root.add(lantern);
  }

  root.add(createPineTree(-15.5, -25, 5.2, woodMaterial, foliageMaterial, snowMaterial));

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x6674a8,
    hemisphereGroundColor: 0x4a3b4e,
    hemisphereIntensity: 1.15,
    sunColor: 0xffb37a,
    sunIntensity: 1.0,
    lightHud: true,
    showClouds: false,
  };
}
