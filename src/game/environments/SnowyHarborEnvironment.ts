import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import { createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xb8c9d9;
const FOG_COLOR = 0xc9d4de;

interface CrateSpec {
  x: number;
  y: number;
  z: number;
  size: number;
  rotation: number;
}

const CRATES: readonly CrateSpec[] = [
  { x: -6.3, y: 0.54, z: -15.0, size: 0.8, rotation: 0.12 },
  { x: -6.3, y: 1.34, z: -15.0, size: 0.68, rotation: -0.2 },
  { x: -5.9, y: 0.54, z: -18.2, size: 0.75, rotation: 0.28 },
  { x: 6.3, y: 0.54, z: -16.2, size: 0.85, rotation: -0.15 },
  { x: 6.3, y: 1.39, z: -16.2, size: 0.7, rotation: 0.22 },
  { x: 5.9, y: 0.54, z: -19.4, size: 0.8, rotation: -0.3 },
];

const SHORE_HILLS = [
  { x: -14, y: -0.7, z: -42, sx: 9, sy: 1.7, sz: 4 },
  { x: 2, y: -0.8, z: -45, sx: 12, sy: 2.1, sz: 5 },
  { x: 16, y: -0.6, z: -40, sx: 8, sy: 1.5, sz: 4 },
] as const;

interface PierMaterials {
  deck: Material;
  post: Material;
  snow: Material;
}

function createPier(x: number, z: number, length: number, materials: PierMaterials): Group {
  const pier = new Group();

  const deck = new Mesh(new BoxGeometry(3.4, 0.24, length), materials.deck);
  deck.position.y = 0.42;
  deck.castShadow = true;
  deck.receiveShadow = true;
  pier.add(deck);

  for (const side of [-1, 1]) {
    const snowEdge = new Mesh(new BoxGeometry(0.48, 0.08, length * 0.96), materials.snow);
    snowEdge.position.set(side * 1.36, 0.58, 0);
    pier.add(snowEdge);
  }

  for (const postX of [-1.35, 1.35]) {
    for (const postZ of [-length * 0.38, length * 0.38]) {
      const post = new Mesh(new CylinderGeometry(0.14, 0.17, 1.1, 7), materials.post);
      post.position.set(postX, 0, postZ);
      post.castShadow = true;
      pier.add(post);
    }
  }

  const bollard = new Mesh(new CylinderGeometry(0.12, 0.15, 0.45, 7), materials.post);
  bollard.position.set(-Math.sign(x) * 1.2, 0.72, length * 0.28);
  bollard.castShadow = true;
  pier.add(bollard);

  pier.position.set(x, 0, z);
  return pier;
}

function createCrate(spec: CrateSpec, woodMaterial: Material, snowMaterial: Material): Group {
  const crate = new Group();

  const box = new Mesh(new BoxGeometry(spec.size, spec.size, spec.size), woodMaterial);
  box.position.y = spec.size * 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  crate.add(box);

  const lidSnow = new Mesh(
    new BoxGeometry(spec.size * 1.04, 0.07, spec.size * 1.04),
    snowMaterial,
  );
  lidSnow.position.y = spec.size + 0.02;
  crate.add(lidSnow);

  crate.position.set(spec.x, spec.y, spec.z);
  crate.rotation.y = spec.rotation;
  return crate;
}

interface ShipMaterials {
  hull: Material;
  trim: Material;
  cabin: Material;
  roof: Material;
  sail: Material;
  snow: Material;
  glow: Material;
}

function createShip(materials: ShipMaterials): Group {
  const ship = new Group();

  const hull = new Mesh(new BoxGeometry(5.6, 1.25, 2.3), materials.hull);
  hull.position.y = 0.65;
  hull.castShadow = true;
  hull.receiveShadow = true;
  ship.add(hull);

  const bowPivot = new Group();
  bowPivot.position.set(2.8, 0.65, 0);
  bowPivot.rotation.z = -Math.PI * 0.5;
  const bow = new Mesh(new ConeGeometry(1, 2.2, 4), materials.hull);
  bow.rotation.y = Math.PI * 0.25;
  bow.scale.set(0.88, 1, 1.62);
  bow.position.y = 1.1;
  bow.castShadow = true;
  bowPivot.add(bow);
  ship.add(bowPivot);

  const sternPivot = new Group();
  sternPivot.position.set(-2.8, 0.65, 0);
  sternPivot.rotation.z = Math.PI * 0.5;
  const stern = new Mesh(new ConeGeometry(1, 1.3, 4), materials.hull);
  stern.rotation.y = Math.PI * 0.25;
  stern.scale.set(0.88, 1, 1.62);
  stern.position.y = 0.65;
  stern.castShadow = true;
  sternPivot.add(stern);
  ship.add(sternPivot);

  const gunwale = new Mesh(new BoxGeometry(5.8, 0.2, 2.5), materials.trim);
  gunwale.position.y = 1.34;
  gunwale.castShadow = true;
  ship.add(gunwale);

  for (const side of [-1, 1]) {
    const railSnow = new Mesh(new BoxGeometry(5.5, 0.07, 0.34), materials.snow);
    railSnow.position.set(0, 1.48, side * 1.05);
    ship.add(railSnow);
  }

  const cabin = new Mesh(new BoxGeometry(1.7, 1.0, 1.5), materials.cabin);
  cabin.position.set(-1.4, 1.92, 0);
  cabin.castShadow = true;
  ship.add(cabin);

  const cabinRoof = new Mesh(new BoxGeometry(2.0, 0.16, 1.8), materials.roof);
  cabinRoof.position.set(-1.4, 2.48, 0);
  cabinRoof.castShadow = true;
  ship.add(cabinRoof);

  const roofSnow = new Mesh(new BoxGeometry(1.95, 0.08, 1.75), materials.snow);
  roofSnow.position.set(-1.4, 2.6, 0);
  ship.add(roofSnow);

  const mast = new Mesh(new CylinderGeometry(0.08, 0.13, 6.2, 7), materials.trim);
  mast.position.set(0.6, 4.3, 0);
  mast.castShadow = true;
  ship.add(mast);

  const yard = new Mesh(new CylinderGeometry(0.045, 0.045, 2.8, 6), materials.trim);
  yard.rotation.z = Math.PI * 0.5;
  yard.position.set(0.6, 5.6, 0);
  yard.castShadow = true;
  ship.add(yard);

  const sail = new Mesh(new BoxGeometry(2.5, 1.7, 0.1), materials.sail);
  sail.position.set(0.6, 4.65, 0.02);
  sail.rotation.x = 0.06;
  sail.castShadow = true;
  ship.add(sail);

  const crowNest = new Mesh(new CylinderGeometry(0.3, 0.24, 0.32, 7), materials.hull);
  crowNest.position.set(0.6, 6.35, 0);
  crowNest.castShadow = true;
  ship.add(crowNest);

  const bowsprit = new Mesh(new CylinderGeometry(0.045, 0.07, 2.4, 6), materials.trim);
  bowsprit.rotation.z = -1.15;
  bowsprit.position.set(4.55, 1.75, 0);
  bowsprit.castShadow = true;
  ship.add(bowsprit);

  const sternLight = new Mesh(new SphereGeometry(0.16, 8, 6), materials.glow);
  sternLight.position.set(-2.85, 2.1, 0);
  ship.add(sternLight);

  ship.position.set(0.2, 0.04, -27.5);
  ship.rotation.y = 0.22;
  return ship;
}

export function buildSnowyHarborEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf2f6fa, roughness: 0.95, metalness: 0 });
  const waterMaterial = new MeshStandardMaterial({
    color: 0x46657c,
    roughness: 0.25,
    metalness: 0.15,
  });
  const deckMaterial = new MeshStandardMaterial({ color: 0x8a684d, roughness: 0.9, metalness: 0 });
  const darkWoodMaterial = new MeshStandardMaterial({ color: 0x5d4536, roughness: 0.95, metalness: 0 });
  const crateMaterial = new MeshStandardMaterial({ color: 0xa87e56, roughness: 0.9, metalness: 0 });
  const barrelMaterial = new MeshStandardMaterial({ color: 0x6e4f3a, roughness: 0.9, metalness: 0 });
  const cabinMaterial = new MeshStandardMaterial({ color: 0xc9b59a, roughness: 0.85, metalness: 0 });
  const roofMaterial = new MeshStandardMaterial({ color: 0x7d4a3c, roughness: 0.85, metalness: 0 });
  const sailMaterial = new MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.95, metalness: 0 });
  const hillMaterial = new MeshStandardMaterial({
    color: 0xb8c9d8,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const lanternRoofMaterial = new MeshStandardMaterial({ color: 0x5a463c, roughness: 0.85 });
  const glowMaterial = new MeshStandardMaterial({
    color: 0x8a6a3a,
    emissive: 0xffd98a,
    emissiveIntensity: 1.3,
    roughness: 0.4,
  });

  const water = new Mesh(new BoxGeometry(44, 0.1, 28), waterMaterial);
  water.position.set(0, 0.06, -20);
  water.receiveShadow = true;
  root.add(water);

  const pierMaterials: PierMaterials = {
    deck: deckMaterial,
    post: darkWoodMaterial,
    snow: snowMaterial,
  };
  root.add(createPier(-6.2, -16.5, 8.5, pierMaterials));
  root.add(createPier(6.2, -17.5, 8.5, pierMaterials));

  for (const spec of CRATES) {
    root.add(createCrate(spec, crateMaterial, snowMaterial));
  }

  for (const barrelSpec of [
    { x: -5.8, z: -13.6 },
    { x: 5.8, z: -14.6 },
  ]) {
    const barrel = new Mesh(new CylinderGeometry(0.34, 0.34, 0.78, 9), barrelMaterial);
    barrel.position.set(barrelSpec.x, 0.93, barrelSpec.z);
    barrel.castShadow = true;
    root.add(barrel);

    const barrelSnow = new Mesh(new CylinderGeometry(0.35, 0.35, 0.06, 9), snowMaterial);
    barrelSnow.position.set(barrelSpec.x, 1.35, barrelSpec.z);
    root.add(barrelSnow);
  }

  root.add(
    createShip({
      hull: darkWoodMaterial,
      trim: deckMaterial,
      cabin: cabinMaterial,
      roof: roofMaterial,
      sail: sailMaterial,
      snow: snowMaterial,
      glow: glowMaterial,
    }),
  );

  for (const lanternSpec of [
    { x: -6.2, z: -13.2 },
    { x: 6.2, z: -14.2 },
  ]) {
    const lantern = createLantern(
      lanternSpec.x,
      lanternSpec.z,
      darkWoodMaterial,
      lanternRoofMaterial,
      snowMaterial,
      glowMaterial,
    );
    lantern.position.y = 0.54;
    root.add(lantern);
  }

  for (const hill of SHORE_HILLS) {
    const mound = new Mesh(new SphereGeometry(1, 10, 6), hillMaterial);
    mound.scale.set(hill.sx, hill.sy, hill.sz);
    mound.position.set(hill.x, hill.y, hill.z);
    root.add(mound);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xd6e2ec,
    hemisphereGroundColor: 0x9fb3c4,
    hemisphereIntensity: 1.4,
    sunColor: 0xfff0dd,
    sunIntensity: 1.15,
  };
}
