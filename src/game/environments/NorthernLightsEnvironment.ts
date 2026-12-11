import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SphereGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x0d1f38;
const FOG_COLOR = 0x16294a;
const SNOW_CAP_COLOR = 0x2e4a63;
const PINE_SILHOUETTE_COLOR = 0x182b3d;
const DRIFT_COLOR = 0x22374e;

const RIBBON_CONFIGS = [
  { color: 0x59f2a6, opacity: 0.32, y: 10.5, z: -32, phase: 0.4, tilt: -0.06 },
  { color: 0x4fd8d0, opacity: 0.26, y: 12.5, z: -40, phase: 2.1, tilt: 0.05 },
  { color: 0xa07fe8, opacity: 0.22, y: 14.5, z: -48, phase: 4.2, tilt: -0.03 },
];

const TREES = [
  { x: -8.2, z: -8.5, height: 4.4 },
  { x: -10.6, z: -13, height: 5.6 },
  { x: -6.8, z: -16, height: 4.0 },
  { x: 8.6, z: -9, height: 4.8 },
  { x: 11, z: -14.5, height: 5.8 },
  { x: 6.6, z: -17.5, height: 3.8 },
];

function pseudoRandom(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function createAuroraRibbon(
  color: number,
  opacity: number,
  phase: number,
): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const geometry = new PlaneGeometry(30, 2.4, 28, 1);
  const position = geometry.attributes.position as BufferAttribute;

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    position.setY(index, position.getY(index) + Math.sin(x * 0.32 + phase) * 1.4);
    position.setZ(index, -Math.cos(x * 0.11 + phase * 0.7) * 5);
  }
  position.needsUpdate = true;

  const material = new MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: DoubleSide,
    depthWrite: false,
    fog: false,
    blending: AdditiveBlending,
  });

  return new Mesh(geometry, material);
}

function createStars(): Points<BufferGeometry, PointsMaterial> {
  const STAR_COUNT = 110;
  const positions = new Float32Array(STAR_COUNT * 3);

  for (let index = 0; index < STAR_COUNT; index += 1) {
    positions[index * 3] = (pseudoRandom(index * 3 + 1) - 0.5) * 70;
    positions[index * 3 + 1] = 5 + pseudoRandom(index * 3 + 2) * 24;
    positions[index * 3 + 2] = -30 - pseudoRandom(index * 3 + 3) * 30;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));

  const material = new PointsMaterial({
    color: 0xeef4ff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
  });

  const stars = new Points(geometry, material);
  stars.frustumCulled = false;
  return stars;
}

export function buildNorthernLightsEnvironment(): EnvironmentBuild {
  const root = new Group();

  for (const config of RIBBON_CONFIGS) {
    const ribbon = createAuroraRibbon(config.color, config.opacity, config.phase);
    ribbon.position.set(0, config.y, config.z);
    ribbon.rotation.z = config.tilt;
    root.add(ribbon);
  }

  root.add(createStars());

  const moon = new Mesh(
    new CircleGeometry(1.5, 24),
    new MeshBasicMaterial({ color: 0xf2ecd4, fog: false }),
  );
  moon.position.set(10.5, 16.5, -54);
  root.add(moon);

  const silhouetteMaterial = new MeshStandardMaterial({
    color: PINE_SILHOUETTE_COLOR,
    roughness: 1,
    metalness: 0,
  });
  const snowCapMaterial = new MeshStandardMaterial({
    color: SNOW_CAP_COLOR,
    roughness: 1,
    metalness: 0,
  });
  const barkMaterial = new MeshStandardMaterial({
    color: PINE_SILHOUETTE_COLOR,
    roughness: 1,
    metalness: 0,
  });
  const driftMaterial = new MeshStandardMaterial({
    color: DRIFT_COLOR,
    roughness: 1,
    metalness: 0,
  });

  for (const tree of TREES) {
    root.add(
      createPineTree(tree.x, tree.z, tree.height, barkMaterial, silhouetteMaterial, snowCapMaterial),
    );
  }

  const driftGeometry = new SphereGeometry(1, 14, 8);
  const drifts = [
    { x: -5, z: -13, sx: 3.2, sy: 0.7, sz: 1.8 },
    { x: 4.5, z: -16, sx: 3.8, sy: 0.8, sz: 2.0 },
    { x: 0, z: -21, sx: 5, sy: 1.0, sz: 2.6 },
  ];
  for (const drift of drifts) {
    const mound = new Mesh(driftGeometry, driftMaterial);
    mound.position.set(drift.x, -0.35, drift.z);
    mound.scale.set(drift.sx, drift.sy, drift.sz);
    root.add(mound);
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x6680aa,
    hemisphereGroundColor: 0x1a2940,
    hemisphereIntensity: 0.85,
    sunColor: 0x9db8e8,
    sunIntensity: 0.55,
    lightHud: true,
    showClouds: false,
  };
}
