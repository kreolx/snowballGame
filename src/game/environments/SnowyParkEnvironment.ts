import {
  BoxGeometry,
  CircleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import type { Material } from 'three';
import { PALETTE } from '../palette';
import { createLantern, createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

function createBench(legMaterial: Material, woodMaterial: Material, snowMaterial: Material): Group {
  const bench = new Group();

  const legGeometry = new BoxGeometry(0.12, 0.46, 0.5);
  for (const x of [-0.68, 0.68]) {
    const leg = new Mesh(legGeometry, legMaterial);
    leg.position.set(x, 0.23, 0);
    leg.castShadow = true;
    bench.add(leg);
  }

  const seat = new Mesh(new BoxGeometry(1.7, 0.08, 0.52), woodMaterial);
  seat.position.set(0, 0.5, 0);
  seat.castShadow = true;
  bench.add(seat);

  const back = new Mesh(new BoxGeometry(1.7, 0.42, 0.07), woodMaterial);
  back.position.set(0, 0.8, -0.22);
  back.castShadow = true;
  bench.add(back);

  const seatSnow = new Mesh(new BoxGeometry(1.6, 0.05, 0.44), snowMaterial);
  seatSnow.position.set(0, 0.565, 0);
  bench.add(seatSnow);

  return bench;
}

export function buildSnowyParkEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: PALETTE.snow, roughness: 0.95, metalness: 0 });
  const packedSnowMaterial = new MeshStandardMaterial({ color: PALETTE.snowShadow, roughness: 1, metalness: 0 });
  const barkMaterial = new MeshStandardMaterial({ color: PALETTE.bark, roughness: 0.9, metalness: 0 });
  const foliageMaterial = new MeshStandardMaterial({ color: PALETTE.denim, roughness: 0.85, metalness: 0 });
  const benchWoodMaterial = new MeshStandardMaterial({ color: 0x9a6a48, roughness: 0.85, metalness: 0 });
  const lanternRoofMaterial = new MeshStandardMaterial({ color: PALETTE.warmRed, roughness: 0.8, metalness: 0 });
  const lanternGlowMaterial = new MeshStandardMaterial({
    color: PALETTE.warmGold,
    emissive: PALETTE.warmGold,
    emissiveIntensity: 1.1,
    roughness: 0.5,
    metalness: 0,
  });

  const pathGeometry = new CircleGeometry(1.05, 14);
  const pathTiles = [
    { x: -1.4, z: -4.0, rotation: 0.15 },
    { x: 0.3, z: -6.6, rotation: -0.2 },
    { x: 1.8, z: -9.4, rotation: -0.35 },
    { x: 0.8, z: -12.2, rotation: 0.25 },
    { x: -1.2, z: -14.6, rotation: 0.35 },
    { x: -0.2, z: -17.4, rotation: 0.05 },
  ];

  for (const tile of pathTiles) {
    const disc = new Mesh(pathGeometry, packedSnowMaterial);
    disc.rotation.x = -Math.PI * 0.5;
    disc.rotation.z = tile.rotation;
    disc.scale.set(1, 1.5, 1);
    disc.position.set(tile.x, 0.02, tile.z);
    disc.receiveShadow = true;
    root.add(disc);
  }

  const trees = [
    { x: -7.4, z: -4.4, height: 3.2 },
    { x: -10.8, z: -8.8, height: 4.7 },
    { x: -8.2, z: -13.4, height: 3.5 },
    { x: 7.6, z: -4.6, height: 3.4 },
    { x: 11.0, z: -10.0, height: 5.0 },
    { x: 8.8, z: -15.2, height: 3.0 },
    { x: 0.2, z: -20.4, height: 4.6 },
  ];

  for (const tree of trees) {
    root.add(createPineTree(tree.x, tree.z, tree.height, barkMaterial, foliageMaterial, snowMaterial));
  }

  const benchWest = createBench(barkMaterial, benchWoodMaterial, snowMaterial);
  benchWest.position.set(-3.9, 0, -6.6);
  benchWest.rotation.y = Math.PI * 0.5 - 0.25;
  root.add(benchWest);

  const benchEast = createBench(barkMaterial, benchWoodMaterial, snowMaterial);
  benchEast.position.set(4.3, 0, -12.4);
  benchEast.rotation.y = -Math.PI * 0.5 + 0.3;
  root.add(benchEast);

  root.add(
    createLantern(-2.2, -8.2, barkMaterial, lanternRoofMaterial, snowMaterial, lanternGlowMaterial),
    createLantern(2.6, -14.2, barkMaterial, lanternRoofMaterial, snowMaterial, lanternGlowMaterial),
  );

  return {
    root,
    skyColor: PALETTE.sky,
    fogColor: PALETTE.skyLight,
  };
}
