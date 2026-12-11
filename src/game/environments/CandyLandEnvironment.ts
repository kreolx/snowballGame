import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { Material } from 'three';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xf2c6dc;
const FOG_COLOR = 0xc9ecdf;

interface CaneSpec {
  x: number;
  z: number;
  height: number;
  rotationY: number;
}

const CANES: readonly CaneSpec[] = [
  { x: -10.8, z: -7.2, height: 4.8, rotationY: 0.25 },
  { x: 10.8, z: -8.0, height: 4.4, rotationY: Math.PI - 0.25 },
  { x: -6.5, z: -15.5, height: 5.8, rotationY: 0.15 },
  { x: 6.5, z: -16.5, height: 5.4, rotationY: Math.PI - 0.15 },
  { x: 0, z: -25.5, height: 6.8, rotationY: 0.2 },
  { x: 14.5, z: -19.0, height: 5.0, rotationY: Math.PI * 0.75 },
];

const DRIFTS = [
  { x: 0, z: -22.0, sx: 5.5, sy: 1.1, sz: 2.4 },
  { x: -11.5, z: -11.0, sx: 2.6, sy: 0.85, sz: 1.8 },
  { x: 11.5, z: -12.0, sx: 2.8, sy: 0.9, sz: 1.9 },
  { x: -5.5, z: -16.5, sx: 2.2, sy: 0.7, sz: 1.5 },
  { x: 5.8, z: -17.5, sx: 2.4, sy: 0.75, sz: 1.6 },
  { x: -14.5, z: -18.0, sx: 3.0, sy: 1.0, sz: 2.0 },
] as const;

const DRAGEES = [
  { x: -3.2, z: -9.5, color: 0 },
  { x: 3.4, z: -10.2, color: 1 },
  { x: -8.2, z: -12.5, color: 2 },
  { x: 8.4, z: -13.0, color: 3 },
  { x: -1.8, z: -18.5, color: 1 },
  { x: 2.2, z: -19.2, color: 0 },
  { x: -12.8, z: -15.5, color: 3 },
  { x: 12.8, z: -16.0, color: 2 },
] as const;

const GUMDROPS = [
  { x: -5.2, z: -8.2, color: 0xd9638c },
  { x: 5.4, z: -8.6, color: 0x9b7ede },
  { x: -9.8, z: -16.8, color: 0x5ec4a0 },
  { x: 9.8, z: -17.2, color: 0xf2a65a },
  { x: -0.5, z: -13.5, color: 0xf2d15c },
  { x: 11.8, z: -21.0, color: 0xd9638c },
] as const;

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

function createCandyCane(
  spec: CaneSpec,
  poleMaterial: Material,
  stripeMaterial: Material,
): Group {
  const cane = new Group();

  const pole = new Mesh(new CylinderGeometry(0.26, 0.26, spec.height, 10), poleMaterial);
  pole.position.y = spec.height * 0.5;
  pole.castShadow = true;
  cane.add(pole);

  const bandGeometry = new CylinderGeometry(0.275, 0.275, spec.height * 0.11, 10);
  for (const ratio of [0.22, 0.48, 0.74]) {
    const band = new Mesh(bandGeometry, stripeMaterial);
    band.position.y = spec.height * ratio;
    band.castShadow = true;
    cane.add(band);
  }

  const hook = new Mesh(new TorusGeometry(0.72, 0.26, 8, 12, Math.PI), stripeMaterial);
  hook.position.set(0.72, spec.height, 0);
  hook.castShadow = true;
  cane.add(hook);

  cane.position.set(spec.x, 0, spec.z);
  cane.rotation.y = spec.rotationY;
  return cane;
}

export function buildCandyLandEnvironment(): EnvironmentBuild {
  const root = new Group();

  const frostingMaterial = new MeshStandardMaterial({
    color: 0xfdf4fa,
    roughness: 0.55,
    flatShading: true,
  });
  const poleMaterial = new MeshStandardMaterial({ color: 0xfff8f5, roughness: 0.4 });
  const stripeMaterial = new MeshStandardMaterial({ color: 0xe8527a, roughness: 0.4 });
  const drageeMaterials = [
    new MeshStandardMaterial({ color: 0xf48fb1, roughness: 0.35 }),
    new MeshStandardMaterial({ color: 0x80dbc0, roughness: 0.35 }),
    new MeshStandardMaterial({ color: 0xb39ddb, roughness: 0.35 }),
    new MeshStandardMaterial({ color: 0xffe082, roughness: 0.35 }),
  ] as const;

  for (const drift of DRIFTS) {
    const mound = new Mesh(new SphereGeometry(1, 9, 6), frostingMaterial);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    mound.position.set(drift.x, drift.sy * 0.35, drift.z);
    mound.receiveShadow = true;
    root.add(mound);
  }

  for (const spec of CANES) {
    root.add(createCandyCane(spec, poleMaterial, stripeMaterial));
  }

  DRAGEES.forEach((spec, index) => {
    const dragee = new Mesh(
      new SphereGeometry(0.48, 9, 7),
      cycle(drageeMaterials, spec.color),
    );
    dragee.scale.y = 0.85;
    dragee.position.set(spec.x, 0.4, spec.z);
    dragee.rotation.set(index * 0.3, index * 0.7, index * 0.2);
    dragee.castShadow = true;
    root.add(dragee);
  });

  for (const spec of GUMDROPS) {
    const gumdrop = new Mesh(
      new CylinderGeometry(0.26, 0.44, 0.58, 8),
      new MeshStandardMaterial({ color: spec.color, roughness: 0.65, flatShading: true }),
    );
    gumdrop.position.set(spec.x, 0.29, spec.z);
    gumdrop.castShadow = true;
    root.add(gumdrop);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xffe3f0,
    hemisphereGroundColor: 0xd4f3e7,
    hemisphereIntensity: 1.65,
    sunColor: 0xfff0f5,
    sunIntensity: 1.4,
  };
}
