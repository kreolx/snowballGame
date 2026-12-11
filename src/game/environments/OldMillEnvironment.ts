import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xa9c9dc;
const FOG_COLOR = 0xf2e6c8;

const SACKS = [
  { x: 4.15, y: 0.48, z: -8.6, rotation: 0.3 },
  { x: 4.5, y: 0.46, z: -9.35, rotation: 1.2 },
  { x: 4.0, y: 0.44, z: -9.25, rotation: 2.1 },
  { x: 4.55, y: 0.48, z: -15.9, rotation: 0.6 },
  { x: 5.15, y: 0.46, z: -15.5, rotation: 1.7 },
] as const;

const PATH_STONES = [
  { x: 1.4, z: -5.4, scale: 0.85 },
  { x: 2.8, z: -7.8, scale: 1.0 },
  { x: 4.0, z: -10.4, scale: 0.9 },
  { x: 5.1, z: -13.2, scale: 1.05 },
] as const;

export function buildOldMillEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf8f6ef, roughness: 0.95 });
  const stoneMaterial = new MeshStandardMaterial({
    color: 0xb5a58c,
    roughness: 0.95,
    flatShading: true,
  });
  const stoneTrimMaterial = new MeshStandardMaterial({
    color: 0x8f8472,
    roughness: 1,
    flatShading: true,
  });
  const roofMaterial = new MeshStandardMaterial({
    color: 0x8a5638,
    roughness: 0.85,
    flatShading: true,
  });
  const woodMaterial = new MeshStandardMaterial({ color: 0x6e4f33, roughness: 0.9 });
  const darkWoodMaterial = new MeshStandardMaterial({ color: 0x5c412b, roughness: 0.92 });
  const canvasMaterial = new MeshStandardMaterial({
    color: 0xf3e8d0,
    roughness: 0.85,
    side: DoubleSide,
  });
  const burlapMaterial = new MeshStandardMaterial({
    color: 0xc9b18a,
    roughness: 1,
    flatShading: true,
  });
  const hayMaterial = new MeshStandardMaterial({
    color: 0xd9b45c,
    roughness: 0.95,
    flatShading: true,
  });
  const windowMaterial = new MeshStandardMaterial({
    color: 0x5a4630,
    emissive: 0xffd27a,
    emissiveIntensity: 0.65,
    roughness: 0.5,
  });
  const barkMaterial = new MeshStandardMaterial({ color: 0x4f3d2e, roughness: 0.92 });
  const foliageMaterial = new MeshStandardMaterial({
    color: 0x5c7f5a,
    roughness: 0.88,
    flatShading: true,
  });

  const mill = new Group();
  const tower = new Mesh(new CylinderGeometry(1.65, 2.25, 6.4, 10), stoneMaterial);
  tower.position.y = 3.2;
  tower.castShadow = true;
  tower.receiveShadow = true;
  mill.add(tower);

  for (const band of [
    { y: 2.3, radius: 1.98 },
    { y: 4.5, radius: 1.78 },
  ]) {
    const ring = new Mesh(new CylinderGeometry(band.radius, band.radius, 0.22, 10), stoneTrimMaterial);
    ring.position.y = band.y;
    ring.castShadow = true;
    mill.add(ring);
  }

  const roof = new Mesh(new ConeGeometry(2.15, 2.0, 10), roofMaterial);
  roof.position.y = 7.4;
  roof.castShadow = true;
  mill.add(roof);

  const roofSnow = new Mesh(new ConeGeometry(1.45, 0.9, 10), snowMaterial);
  roofSnow.position.y = 8.1;
  mill.add(roofSnow);

  const door = new Mesh(new BoxGeometry(0.85, 1.5, 0.12), darkWoodMaterial);
  door.position.set(0, 0.75, 2.18);
  mill.add(door);

  const doorstep = new Mesh(new BoxGeometry(1.2, 0.16, 0.6), stoneTrimMaterial);
  doorstep.position.set(0, 0.08, 2.4);
  mill.add(doorstep);

  for (const win of [
    { y: 3.3, z: 1.98 },
    { y: 5.1, z: 1.74 },
  ]) {
    const windowMesh = new Mesh(new BoxGeometry(0.45, 0.65, 0.1), windowMaterial);
    windowMesh.position.set(0, win.y, win.z);
    mill.add(windowMesh);
  }

  const sails = new Group();
  const hub = new Mesh(new CylinderGeometry(0.22, 0.26, 0.45, 8), darkWoodMaterial);
  hub.rotation.x = Math.PI * 0.5;
  hub.position.z = 0.12;
  sails.add(hub);

  for (let index = 0; index < 4; index += 1) {
    const sail = new Group();
    sail.rotation.z = Math.PI * 0.25 + index * Math.PI * 0.5;

    const arm = new Mesh(new BoxGeometry(0.12, 4.4, 0.08), woodMaterial);
    arm.position.y = 2.2;
    arm.castShadow = true;
    sail.add(arm);

    const canvas = new Mesh(new BoxGeometry(0.78, 2.7, 0.05), canvasMaterial);
    canvas.position.set(0.38, 2.65, 0.04);
    canvas.castShadow = true;
    sail.add(canvas);

    sails.add(sail);
  }
  sails.position.set(0, 6.35, 1.95);
  mill.add(sails);

  mill.position.set(6.1, 0, -18.0);
  mill.rotation.y = -0.18;
  root.add(mill);

  const barn = new Group();
  const barnBase = new Mesh(new BoxGeometry(4.2, 1.0, 3.0), stoneMaterial);
  barnBase.position.y = 0.5;
  barnBase.castShadow = true;
  barnBase.receiveShadow = true;
  barn.add(barnBase);

  const barnUpper = new Mesh(new BoxGeometry(4.0, 1.4, 2.9), woodMaterial);
  barnUpper.position.y = 1.7;
  barnUpper.castShadow = true;
  barn.add(barnUpper);

  for (const side of [-1, 1]) {
    const slab = new Mesh(new BoxGeometry(2.5, 0.14, 3.5), roofMaterial);
    slab.rotation.z = side * 0.58;
    slab.position.set(side * 0.95, 3.05, 0);
    slab.castShadow = true;
    barn.add(slab);

    const slabSnow = new Mesh(new BoxGeometry(2.6, 0.1, 3.55), snowMaterial);
    slabSnow.position.set(0, 0.13, 0);
    slab.add(slabSnow);
  }

  const barnDoor = new Mesh(new BoxGeometry(0.95, 1.35, 0.08), darkWoodMaterial);
  barnDoor.position.set(0, 0.68, 1.54);
  barn.add(barnDoor);

  barn.position.set(-6.4, 0, -17.0);
  root.add(barn);

  const cart = new Group();
  const bed = new Mesh(new BoxGeometry(2.3, 0.18, 1.35), woodMaterial);
  bed.position.y = 0.85;
  bed.castShadow = true;
  cart.add(bed);

  for (const side of [-1, 1]) {
    const sideBoard = new Mesh(new BoxGeometry(2.3, 0.42, 0.08), woodMaterial);
    sideBoard.position.set(0, 1.12, side * 0.66);
    sideBoard.castShadow = true;
    cart.add(sideBoard);

    const endBoard = new Mesh(new BoxGeometry(0.08, 0.42, 1.25), woodMaterial);
    endBoard.position.set(side * 1.12, 1.12, 0);
    endBoard.castShadow = true;
    cart.add(endBoard);
  }

  const axle = new Mesh(new CylinderGeometry(0.06, 0.06, 1.7, 6), darkWoodMaterial);
  axle.rotation.x = Math.PI * 0.5;
  axle.position.y = 0.58;
  cart.add(axle);

  for (const side of [-1, 1]) {
    const wheel = new Mesh(new CylinderGeometry(0.58, 0.58, 0.1, 10), darkWoodMaterial);
    wheel.rotation.x = Math.PI * 0.5;
    wheel.position.set(0, 0.58, side * 0.78);
    wheel.castShadow = true;
    cart.add(wheel);

    const hubCap = new Mesh(new CylinderGeometry(0.14, 0.14, 0.16, 6), woodMaterial);
    hubCap.rotation.x = Math.PI * 0.5;
    hubCap.position.set(0, 0.58, side * 0.78);
    cart.add(hubCap);

    const shaft = new Mesh(new CylinderGeometry(0.04, 0.05, 1.8, 5), woodMaterial);
    shaft.rotation.x = 1.25;
    shaft.position.set(side * 0.45, 0.55, 1.45);
    cart.add(shaft);
  }

  const hay = new Mesh(new SphereGeometry(1, 8, 6), hayMaterial);
  hay.scale.set(1.0, 0.45, 0.55);
  hay.position.y = 1.35;
  hay.castShadow = true;
  cart.add(hay);

  cart.position.set(5.4, 0, -9.2);
  cart.rotation.y = -0.35;
  root.add(cart);

  for (const sack of SACKS) {
    const bag = new Mesh(new SphereGeometry(0.45, 8, 6), burlapMaterial);
    bag.scale.set(1, 1.22, 0.85);
    bag.position.set(sack.x, sack.y, sack.z);
    bag.rotation.y = sack.rotation;
    bag.castShadow = true;
    root.add(bag);
  }

  const barrel = new Mesh(new CylinderGeometry(0.32, 0.32, 0.72, 9), woodMaterial);
  barrel.position.set(4.85, 0.36, -8.35);
  barrel.castShadow = true;
  root.add(barrel);

  for (const x of [-4.8, -3.4, -2.0]) {
    const post = new Mesh(new CylinderGeometry(0.07, 0.09, 1.1, 6), woodMaterial);
    post.position.set(x, 0.55, -13.5);
    post.castShadow = true;
    root.add(post);
  }
  for (const y of [0.42, 0.85]) {
    const rail = new Mesh(new BoxGeometry(3.0, 0.09, 0.09), woodMaterial);
    rail.position.set(-3.4, y, -13.5);
    rail.castShadow = true;
    root.add(rail);
  }

  for (const stone of PATH_STONES) {
    const paver = new Mesh(new CylinderGeometry(0.5, 0.5, 0.06, 7), stoneTrimMaterial);
    paver.scale.set(stone.scale, 1, stone.scale * 0.8);
    paver.position.set(stone.x, 0.04, stone.z);
    paver.rotation.y = stone.x * 0.4;
    paver.receiveShadow = true;
    root.add(paver);
  }

  root.add(
    createPineTree(-9.3, -13.2, 3.8, barkMaterial, foliageMaterial, snowMaterial),
    createPineTree(-10.5, -22.5, 4.8, barkMaterial, foliageMaterial, snowMaterial),
  );

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xfff0d0,
    hemisphereGroundColor: 0xc9bfa8,
    hemisphereIntensity: 1.6,
    sunColor: 0xffd98a,
    sunIntensity: 2.3,
  };
}
