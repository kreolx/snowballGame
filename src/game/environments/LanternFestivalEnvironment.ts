import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Material } from 'three';
import { createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x3b245e;
const FOG_COLOR = 0x6e4a8a;

interface PagodaTierSpec {
  baseY: number;
  bodyHeight: number;
  width: number;
  depth: number;
  roofRadius: number;
  roofHeight: number;
  windowWidth: number;
}

const PAGODA_Z = -28;
const PAGODA_TIERS: readonly PagodaTierSpec[] = [
  { baseY: 0.6, bodyHeight: 2.0, width: 5.2, depth: 3.6, roofRadius: 4.3, roofHeight: 1.1, windowWidth: 3.8 },
  { baseY: 3.55, bodyHeight: 1.6, width: 3.9, depth: 2.8, roofRadius: 3.4, roofHeight: 1.0, windowWidth: 2.8 },
  { baseY: 6.0, bodyHeight: 1.4, width: 2.7, depth: 2.0, roofRadius: 2.6, roofHeight: 1.1, windowWidth: 1.9 },
];

const GARLAND_ZS = [-8.5, -15.5] as const;
const POST_POSITIONS = [
  { x: -9.4, z: -5.5 },
  { x: 9.4, z: -5.5 },
  { x: -9.4, z: -19.5 },
  { x: 9.4, z: -19.5 },
] as const;

function createPagoda(
  wallMaterial: Material,
  roofMaterial: Material,
  goldMaterial: Material,
  windowMaterial: Material,
): Group {
  const pagoda = new Group();

  const base = new Mesh(new BoxGeometry(8.5, 0.6, 5.5), roofMaterial);
  base.position.y = 0.3;
  base.receiveShadow = true;
  pagoda.add(base);

  for (const tier of PAGODA_TIERS) {
    const body = new Mesh(new BoxGeometry(tier.width, tier.bodyHeight, tier.depth), wallMaterial);
    body.position.y = tier.baseY + tier.bodyHeight * 0.5;
    body.castShadow = true;
    pagoda.add(body);

    const windows = new Mesh(
      new BoxGeometry(tier.windowWidth, tier.bodyHeight * 0.44, 0.08),
      windowMaterial,
    );
    windows.position.set(0, tier.baseY + tier.bodyHeight * 0.52, tier.depth * 0.5 + 0.02);
    pagoda.add(windows);

    const eaveY = tier.baseY + tier.bodyHeight - 0.04;
    const trim = new Mesh(new ConeGeometry(tier.roofRadius * 1.02, 0.22, 4), goldMaterial);
    trim.rotation.y = Math.PI * 0.25;
    trim.position.y = eaveY;
    pagoda.add(trim);

    const roof = new Mesh(new ConeGeometry(tier.roofRadius, tier.roofHeight, 4), roofMaterial);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = eaveY + 0.11 + tier.roofHeight * 0.5 - 0.06;
    roof.castShadow = true;
    pagoda.add(roof);
  }

  const spire = new Mesh(new CylinderGeometry(0.07, 0.14, 1.3, 6), goldMaterial);
  spire.position.y = 9.05;
  pagoda.add(spire);

  const orb = new Mesh(new SphereGeometry(0.2, 8, 6), windowMaterial);
  orb.position.y = 9.75;
  pagoda.add(orb);

  pagoda.position.set(0, 0, PAGODA_Z);
  return pagoda;
}

function createHangingLantern(
  x: number,
  y: number,
  z: number,
  redMaterial: Material,
  goldMaterial: Material,
): Group {
  const lantern = new Group();

  const body = new Mesh(new SphereGeometry(0.38, 10, 8), redMaterial);
  body.scale.y = 0.85;
  lantern.add(body);

  const cap = new Mesh(new CylinderGeometry(0.16, 0.22, 0.1, 8), goldMaterial);
  cap.position.y = 0.34;
  lantern.add(cap);

  const tassel = new Mesh(new CylinderGeometry(0.14, 0.08, 0.32, 6), goldMaterial);
  tassel.position.y = -0.46;
  lantern.add(tassel);

  lantern.position.set(x, y, z);
  return lantern;
}

export function buildLanternFestivalEnvironment(): EnvironmentBuild {
  const root = new Group();

  const wallMaterial = new MeshStandardMaterial({ color: 0x4a1f33, roughness: 0.85 });
  const roofMaterial = new MeshStandardMaterial({ color: 0x241b38, roughness: 0.85, flatShading: true });
  const goldMaterial = new MeshStandardMaterial({
    color: 0xd9a441,
    emissive: 0x8a5a1a,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });
  const redLanternMaterial = new MeshStandardMaterial({
    color: 0xc22e2e,
    emissive: 0xff4a2a,
    emissiveIntensity: 1.25,
    roughness: 0.45,
  });
  const windowMaterial = new MeshStandardMaterial({
    color: 0x7a4a1a,
    emissive: 0xffc46b,
    emissiveIntensity: 1.5,
    roughness: 0.4,
  });
  const wireMaterial = new MeshStandardMaterial({ color: 0x2a1c3a, roughness: 0.75 });
  const postMaterial = new MeshStandardMaterial({ color: 0x5c1f2a, roughness: 0.8 });
  const snowCapMaterial = new MeshStandardMaterial({ color: 0x6e5585, roughness: 0.85 });

  root.add(createPagoda(wallMaterial, roofMaterial, goldMaterial, windowMaterial));

  for (const z of GARLAND_ZS) {
    const curve = new QuadraticBezierCurve3(
      new Vector3(-11, 4.8, z),
      new Vector3(0, 3.6, z),
      new Vector3(11, 4.8, z),
    );
    const wire = new Mesh(new TubeGeometry(curve, 12, 0.02, 5), wireMaterial);
    root.add(wire);

    for (let i = 1; i <= 5; i += 1) {
      const point = curve.getPoint(i / 6);
      root.add(createHangingLantern(point.x, point.y - 0.15, point.z, redLanternMaterial, goldMaterial));
    }
  }

  for (const pos of POST_POSITIONS) {
    root.add(
      createLantern(pos.x, pos.z, postMaterial, postMaterial, snowCapMaterial, redLanternMaterial),
    );
  }

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0x7a5aa8,
    hemisphereGroundColor: 0x2e1f3d,
    hemisphereIntensity: 1.15,
    sunColor: 0xffb98a,
    sunIntensity: 0.9,
    lightHud: true,
    showClouds: false,
  };
}
