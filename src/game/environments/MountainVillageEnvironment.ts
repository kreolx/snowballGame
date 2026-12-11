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

const SKY_COLOR = 0xa8cde8;
const FOG_COLOR = 0xd6e4ee;

const PEAKS = [
  { x: 0, z: -40, height: 16, radius: 10, far: true },
  { x: -11.5, z: -34, height: 13, radius: 8, far: false },
  { x: 11.5, z: -35, height: 14, radius: 8.5, far: false },
  { x: -15, z: -38, height: 11, radius: 7, far: true },
] as const;

interface ChaletSpec {
  x: number;
  z: number;
  baseY: number;
  stiltHeight: number;
  width: number;
  wallHeight: number;
  depth: number;
  rotationY: number;
  wallColor: number;
  roofColor: number;
}

interface ChaletMaterials {
  snow: MeshStandardMaterial;
  stilt: MeshStandardMaterial;
  window: MeshStandardMaterial;
  door: MeshStandardMaterial;
}

function createChalet(
  spec: ChaletSpec,
  materials: ChaletMaterials,
): Group {
  const chalet = new Group();
  const { width, wallHeight, depth, baseY, stiltHeight } = spec;

  const wallMaterial = new MeshStandardMaterial({ color: spec.wallColor, roughness: 0.88 });
  const roofMaterial = new MeshStandardMaterial({
    color: spec.roofColor,
    roughness: 0.85,
    flatShading: true,
  });

  if (stiltHeight > 0) {
    const stiltGeometry = new CylinderGeometry(0.11, 0.14, stiltHeight, 6);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const stilt = new Mesh(stiltGeometry, materials.stilt);
        stilt.position.set(sx * width * 0.38, stiltHeight * 0.5, sz * depth * 0.38);
        stilt.castShadow = true;
        chalet.add(stilt);
      }
    }
  }

  const body = new Mesh(new BoxGeometry(width, wallHeight, depth), wallMaterial);
  body.position.y = baseY + wallHeight * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  chalet.add(body);

  const pitch = 0.62;
  const rise = width * 0.5 * Math.tan(pitch);
  const roofY = baseY + wallHeight + rise * 0.5;
  const roofLength = depth + 0.55;

  for (const side of [-1, 1]) {
    const roof = new Mesh(new BoxGeometry(width * 0.68, 0.14, roofLength), roofMaterial);
    roof.rotation.z = side * pitch;
    roof.position.set(side * width * 0.26, roofY, 0);
    roof.castShadow = true;
    chalet.add(roof);

    const snow = new Mesh(new BoxGeometry(width * 0.7, 0.1, roofLength + 0.06), materials.snow);
    snow.position.set(0, 0.13, 0);
    snow.castShadow = true;
    roof.add(snow);
  }

  const balconyY = baseY + wallHeight * 0.52;
  const balcony = new Mesh(new BoxGeometry(width + 0.25, 0.12, 0.85), materials.stilt);
  balcony.position.set(0, balconyY, depth * 0.5 + 0.42);
  balcony.castShadow = true;
  chalet.add(balcony);

  const rail = new Mesh(new BoxGeometry(width + 0.2, 0.08, 0.08), materials.stilt);
  rail.position.set(0, balconyY + 0.55, depth * 0.5 + 0.8);
  chalet.add(rail);

  for (const side of [-1, 1]) {
    const windowMesh = new Mesh(new BoxGeometry(0.55, 0.6, 0.06), materials.window);
    windowMesh.position.set(side * width * 0.25, baseY + wallHeight * 0.74, depth * 0.5 + 0.04);
    chalet.add(windowMesh);
  }

  const door = new Mesh(new BoxGeometry(0.6, 1.05, 0.08), materials.door);
  door.position.set(0, baseY + 0.53, depth * 0.5 + 0.04);
  chalet.add(door);

  const chimney = new Mesh(new BoxGeometry(0.34, 0.95, 0.34), materials.stilt);
  chimney.position.set(width * 0.2, baseY + wallHeight + rise * 0.85, -depth * 0.15);
  chimney.castShadow = true;
  chalet.add(chimney);

  chalet.position.set(spec.x, 0, spec.z);
  chalet.rotation.y = spec.rotationY;
  return chalet;
}

export function buildMountainVillageEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf4f8fb, roughness: 0.95 });
  const rockNearMaterial = new MeshStandardMaterial({
    color: 0x7e8799,
    roughness: 1,
    flatShading: true,
  });
  const rockFarMaterial = new MeshStandardMaterial({
    color: 0x98a2b5,
    roughness: 1,
    flatShading: true,
  });
  const stiltMaterial = new MeshStandardMaterial({ color: 0x543a28, roughness: 0.92 });
  const deckMaterial = new MeshStandardMaterial({ color: 0x7d5a3c, roughness: 0.9 });
  const terraceStoneMaterial = new MeshStandardMaterial({
    color: 0x8d95a3,
    roughness: 1,
    flatShading: true,
  });
  const windowMaterial = new MeshStandardMaterial({
    color: 0x7a5228,
    emissive: 0xffb85c,
    emissiveIntensity: 1.45,
    roughness: 0.5,
  });
  const doorMaterial = new MeshStandardMaterial({ color: 0x4a3222, roughness: 0.9 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x493a30, roughness: 0.9 });
  const foliageMaterial = new MeshStandardMaterial({
    color: 0x466f5e,
    roughness: 0.88,
    flatShading: true,
  });

  const chaletMaterials: ChaletMaterials = {
    snow: snowMaterial,
    stilt: stiltMaterial,
    window: windowMaterial,
    door: doorMaterial,
  };

  for (const peak of PEAKS) {
    const rock = new Mesh(
      new ConeGeometry(peak.radius, peak.height, 6),
      peak.far ? rockFarMaterial : rockNearMaterial,
    );
    rock.position.set(peak.x, peak.height * 0.5, peak.z);
    rock.rotation.y = peak.x * 0.11;
    rock.castShadow = true;
    root.add(rock);

    const capHeight = peak.height * 0.42;
    const cap = new Mesh(new ConeGeometry(peak.radius * 0.43, capHeight, 6), snowMaterial);
    cap.position.set(peak.x, peak.height - capHeight * 0.5 + 0.02, peak.z);
    cap.rotation.y = peak.x * 0.11;
    root.add(cap);
  }

  const leftMound = new Mesh(new SphereGeometry(1, 12, 8), snowMaterial);
  leftMound.scale.set(3.6, 1.0, 3.2);
  leftMound.position.set(-6.6, -0.35, -14.0);
  leftMound.receiveShadow = true;
  root.add(leftMound);

  root.add(
    createChalet(
      {
        x: -6.4,
        z: -13.8,
        baseY: 2.2,
        stiltHeight: 2.2,
        width: 3.6,
        wallHeight: 2.0,
        depth: 2.8,
        rotationY: 0.28,
        wallColor: 0x9c6b43,
        roofColor: 0x4e5a68,
      },
      chaletMaterials,
    ),
  );

  for (const z of [-12.2, -15.2]) {
    const leftRail = new Mesh(new BoxGeometry(3.2, 0.1, 0.1), deckMaterial);
    leftRail.position.set(-6.8, 2.75, z);
    root.add(leftRail);
  }

  const rightTerrace = new Mesh(new BoxGeometry(5.2, 2.4, 5.2), terraceStoneMaterial);
  rightTerrace.position.set(6.4, 1.2, -16.5);
  rightTerrace.castShadow = true;
  rightTerrace.receiveShadow = true;
  root.add(rightTerrace);

  const rightTerraceSnow = new Mesh(new BoxGeometry(5.4, 0.16, 5.4), snowMaterial);
  rightTerraceSnow.position.set(6.4, 2.48, -16.5);
  rightTerraceSnow.receiveShadow = true;
  root.add(rightTerraceSnow);

  root.add(
    createChalet(
      {
        x: 6.5,
        z: -16.8,
        baseY: 2.56,
        stiltHeight: 0,
        width: 3.6,
        wallHeight: 2.1,
        depth: 3.0,
        rotationY: -0.28,
        wallColor: 0xb07a4e,
        roofColor: 0x6e4a38,
      },
      chaletMaterials,
    ),
  );

  const backTerrace = new Mesh(new BoxGeometry(4.4, 3.2, 3.8), terraceStoneMaterial);
  backTerrace.position.set(-3.2, 1.6, -23.0);
  backTerrace.castShadow = true;
  root.add(backTerrace);

  const backBody = new Mesh(new BoxGeometry(2.8, 1.7, 2.3), deckMaterial);
  backBody.position.set(-3.2, 4.05, -23.0);
  backBody.castShadow = true;
  root.add(backBody);

  const backRoof = new Mesh(new ConeGeometry(2.15, 1.4, 4), rockNearMaterial);
  backRoof.rotation.y = Math.PI * 0.25;
  backRoof.position.set(-3.2, 5.55, -23.0);
  backRoof.castShadow = true;
  root.add(backRoof);

  const backRoofSnow = new Mesh(new ConeGeometry(1.8, 0.8, 4), snowMaterial);
  backRoofSnow.rotation.y = Math.PI * 0.25;
  backRoofSnow.position.set(-3.2, 5.9, -23.0);
  root.add(backRoofSnow);

  const backWindow = new Mesh(new BoxGeometry(0.55, 0.55, 0.06), windowMaterial);
  backWindow.position.set(-2.75, 4.15, -21.81);
  root.add(backWindow);

  const backDoor = new Mesh(new BoxGeometry(0.55, 0.95, 0.08), doorMaterial);
  backDoor.position.set(-3.75, 3.68, -21.81);
  root.add(backDoor);

  for (let index = 0; index < 6; index += 1) {
    const t = (index + 0.5) / 6;
    const step = new Mesh(new BoxGeometry(1.25, 0.18, 0.62), deckMaterial);
    step.position.set(-3.9 - 1.6 * t, 0.18 + 2.0 * t, -8.2 - 2.8 * t);
    step.rotation.y = 0.52;
    step.castShadow = true;
    root.add(step);
  }

  for (const [x, y, z] of [
    [-3.35, 0.85, -8.4],
    [-5.0, 2.5, -10.8],
  ] as const) {
    const post = new Mesh(new CylinderGeometry(0.06, 0.07, 1.1, 5), stiltMaterial);
    post.position.set(x, y, z);
    root.add(post);
  }

  for (let index = 0; index < 6; index += 1) {
    const t = (index + 0.5) / 6;
    const step = new Mesh(new BoxGeometry(1.25, 0.18, 0.62), terraceStoneMaterial);
    step.position.set(3.0 + 1.3 * t, 0.2 + 2.28 * t, -10.2 - 3.4 * t);
    step.rotation.y = -0.37;
    step.castShadow = true;
    root.add(step);
  }

  for (const [x, y, z] of [
    [2.45, 0.9, -10.5],
    [3.75, 2.85, -13.4],
  ] as const) {
    const post = new Mesh(new CylinderGeometry(0.06, 0.07, 1.1, 5), stiltMaterial);
    post.position.set(x, y, z);
    root.add(post);
  }

  const driftGeometry = new SphereGeometry(1, 12, 8);
  for (const drift of [
    { x: 6.4, z: -6.8, sx: 2.4, sy: 0.55, sz: 1.5 },
    { x: -2.6, z: -17.5, sx: 2.4, sy: 0.6, sz: 1.8 },
    { x: 1.5, z: -25.0, sx: 5.0, sy: 0.8, sz: 2.4 },
  ]) {
    const mound = new Mesh(driftGeometry, snowMaterial);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.position.set(drift.x, -0.25, drift.z);
    mound.receiveShadow = true;
    root.add(mound);
  }

  root.add(createPineTree(9.4, -20.5, 4.2, barkMaterial, foliageMaterial, snowMaterial));

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xdceeff,
    hemisphereGroundColor: 0x9fb2c8,
    hemisphereIntensity: 1.6,
    sunColor: 0xfff1d6,
    sunIntensity: 2.0,
  };
}
