import {
  BoxGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

interface BuildingSpec {
  side: -1 | 1;
  z: number;
  width: number;
  height: number;
  depth: number;
  facade: number;
  roof: number;
}

const BUILDINGS: readonly BuildingSpec[] = [
  { side: -1, z: -6.5, width: 3.6, height: 3.0, depth: 3.2, facade: 0, roof: 0 },
  { side: -1, z: -12.5, width: 4.2, height: 3.6, depth: 3.4, facade: 1, roof: 1 },
  { side: -1, z: -19.5, width: 3.4, height: 2.7, depth: 3.0, facade: 2, roof: 2 },
  { side: 1, z: -7.5, width: 3.8, height: 3.3, depth: 3.3, facade: 3, roof: 1 },
  { side: 1, z: -14.0, width: 4.4, height: 3.8, depth: 3.5, facade: 4, roof: 2 },
  { side: 1, z: -21.0, width: 3.5, height: 2.9, depth: 3.1, facade: 5, roof: 0 },
];

// Гирлянды натянуты между фасадами через улицу
const GARLAND_ZS = [-11, -18] as const;

export function buildFestivalTownEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf6fafd, roughness: 0.95 });
  const cobbleMaterial = new MeshStandardMaterial({ color: 0xc9d4e2, roughness: 0.9 });
  const facadeMaterials = [
    new MeshStandardMaterial({ color: 0xf4bcc8, roughness: 0.85 }),
    new MeshStandardMaterial({ color: 0xf7d9ae, roughness: 0.85 }),
    new MeshStandardMaterial({ color: 0xaed6ee, roughness: 0.85 }),
    new MeshStandardMaterial({ color: 0xbde6c8, roughness: 0.85 }),
    new MeshStandardMaterial({ color: 0xd6c2ee, roughness: 0.85 }),
    new MeshStandardMaterial({ color: 0xf5e6c8, roughness: 0.85 }),
  ] as const;
  const roofMaterials = [
    new MeshStandardMaterial({ color: 0x8b7fa8, roughness: 0.8, flatShading: true }),
    new MeshStandardMaterial({ color: 0x7c93aa, roughness: 0.8, flatShading: true }),
    new MeshStandardMaterial({ color: 0xd99a86, roughness: 0.8, flatShading: true }),
  ] as const;
  const windowWarmMaterial = new MeshStandardMaterial({
    color: 0x6b5a45,
    emissive: 0xffd98a,
    emissiveIntensity: 0.9,
    roughness: 0.4,
  });
  const windowCoolMaterial = new MeshStandardMaterial({
    color: 0x4a5568,
    emissive: 0xbfe6ff,
    emissiveIntensity: 0.6,
    roughness: 0.4,
  });
  const doorMaterial = new MeshStandardMaterial({ color: 0x7a5348, roughness: 0.85 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x4f4038, roughness: 0.9 });
  const lanternRoofMaterial = new MeshStandardMaterial({ color: 0x8b5e4a, roughness: 0.85, flatShading: true });
  const glowMaterial = new MeshStandardMaterial({
    color: 0x8a6a3a,
    emissive: 0xffd98a,
    emissiveIntensity: 1.3,
    roughness: 0.4,
  });
  const wireMaterial = new MeshStandardMaterial({ color: 0x4a3f55, roughness: 0.7 });
  const bulbMaterials = [
    new MeshStandardMaterial({ color: 0x8a4a56, emissive: 0xffb3c0, emissiveIntensity: 1.1, roughness: 0.4 }),
    new MeshStandardMaterial({ color: 0x8a7a3a, emissive: 0xfff1a8, emissiveIntensity: 1.1, roughness: 0.4 }),
    new MeshStandardMaterial({ color: 0x3a7a6a, emissive: 0xa8e6d8, emissiveIntensity: 1.1, roughness: 0.4 }),
  ] as const;

  const street = new Mesh(new BoxGeometry(2.4, 0.05, 22), cobbleMaterial);
  street.position.set(0, 0.025, -14.5);
  street.receiveShadow = true;
  root.add(street);

  BUILDINGS.forEach((spec, index) => {
    const building = new Group();
    const facadeMaterial = cycle(facadeMaterials, spec.facade);
    const roofMaterial = cycle(roofMaterials, spec.roof);
    const windowMaterial = index % 2 === 0 ? windowWarmMaterial : windowCoolMaterial;

    const body = new Mesh(new BoxGeometry(spec.width, spec.height, spec.depth), facadeMaterial);
    body.position.y = spec.height * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    building.add(body);

    const roofHeight = 0.85 + spec.width * 0.14;
    const roofRadius = spec.width * 0.74;
    const roofScaleZ = spec.depth / spec.width;
    const roof = new Mesh(new ConeGeometry(roofRadius, roofHeight, 4), roofMaterial);
    roof.rotation.y = Math.PI * 0.25;
    roof.scale.z = roofScaleZ;
    roof.position.y = spec.height + roofHeight * 0.5 - 0.04;
    roof.castShadow = true;
    building.add(roof);

    const roofSnow = new Mesh(new ConeGeometry(roofRadius * 0.8, roofHeight * 0.5, 4), snowMaterial);
    roofSnow.rotation.y = Math.PI * 0.25;
    roofSnow.scale.z = roofScaleZ;
    roofSnow.position.y = spec.height + roofHeight * 0.78;
    building.add(roofSnow);

    const frontZ = spec.depth * 0.5 + 0.03;
    const windowGeometry = new BoxGeometry(0.52, 0.62, 0.06);
    for (const offset of [-spec.width * 0.22, spec.width * 0.22]) {
      const window = new Mesh(windowGeometry, windowMaterial);
      window.position.set(offset, spec.height * 0.74, frontZ);
      building.add(window);
    }
    const centerWindow = new Mesh(new BoxGeometry(0.5, 0.6, 0.06), windowMaterial);
    centerWindow.position.set(0, spec.height * 0.42, frontZ);
    building.add(centerWindow);

    const doorHeight = spec.height * 0.26;
    const door = new Mesh(new BoxGeometry(0.72, doorHeight, 0.08), doorMaterial);
    door.position.set(0, doorHeight * 0.5, frontZ);
    building.add(door);

    building.position.set(spec.side * 7.2, 0, spec.z);
    building.rotation.y = spec.side < 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
    root.add(building);
  });

  for (const z of GARLAND_ZS) {
    const curve = new QuadraticBezierCurve3(
      new Vector3(-8.65, 4.0, z),
      new Vector3(0, 2.9, z),
      new Vector3(8.65, 4.0, z),
    );
    const wire = new Mesh(new TubeGeometry(curve, 12, 0.02, 5), wireMaterial);
    root.add(wire);

    for (let i = 1; i <= 6; i += 1) {
      const t = i / 7;
      const point = curve.getPoint(t);
      const bulb = new Mesh(new SphereGeometry(0.09, 6, 5), cycle(bulbMaterials, i - 1));
      bulb.position.set(point.x, point.y - 0.14, point.z);
      root.add(bulb);
    }
  }

  for (const z of [-6, -13.5]) {
    for (const side of [-1, 1]) {
      root.add(createLantern(side * 5.9, z, barkMaterial, lanternRoofMaterial, snowMaterial, glowMaterial));
    }
  }

  return {
    root,
    skyColor: 0xc6b4e6,
    fogColor: 0xccbde8,
    hemisphereSkyColor: 0xe1d7ff,
    hemisphereGroundColor: 0xa9c9d5,
    hemisphereIntensity: 1.55,
    sunColor: 0xffd5c8,
    sunIntensity: 1.45,
  };
}
