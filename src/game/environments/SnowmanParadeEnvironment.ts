import {
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Material } from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x6fb7ee;
const FOG_COLOR = 0xeaf6ff;

interface SnowmanSpec {
  x: number;
  z: number;
  radius: number;
  rotationY: number;
  bucketColor: number;
  scarfColor: number;
}

const SNOWMEN: readonly SnowmanSpec[] = [
  { x: -9.5, z: -7.5, radius: 1.0, rotationY: 0.2, bucketColor: 0x7c8b99, scarfColor: 0xc9504c },
  { x: 9.5, z: -8.2, radius: 0.9, rotationY: -0.2, bucketColor: 0xb85c5c, scarfColor: 0x4f9a94 },
  { x: -5.5, z: -14.2, radius: 1.1, rotationY: 0.15, bucketColor: 0x5c7a5c, scarfColor: 0xe0b44c },
  { x: 5.5, z: -14.8, radius: 0.95, rotationY: -0.15, bucketColor: 0x7c8b99, scarfColor: 0x8e6fb8 },
  { x: 0, z: -10.8, radius: 0.62, rotationY: 0, bucketColor: 0xe0a33c, scarfColor: 0xc9504c },
];

const GARLAND_ZS = [-10.0, -17.0] as const;
const FLAG_COLORS = [0xc9504c, 0xe0b44c, 0x4f9a94, 0x5b8ec4, 0x9a7ab8] as const;

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

function createSnowman(
  spec: SnowmanSpec,
  snowMaterial: Material,
  carrotMaterial: Material,
  bucketMaterial: Material,
  scarfMaterial: Material,
): Group {
  const snowman = new Group();
  const r = spec.radius;

  const bottom = new Mesh(new SphereGeometry(r, 10, 8), snowMaterial);
  bottom.position.y = r * 0.9;
  bottom.castShadow = true;
  snowman.add(bottom);

  const middle = new Mesh(new SphereGeometry(r * 0.72, 10, 8), snowMaterial);
  middle.position.y = r * 1.85;
  middle.castShadow = true;
  snowman.add(middle);

  const head = new Mesh(new SphereGeometry(r * 0.5, 10, 8), snowMaterial);
  head.position.y = r * 2.55;
  head.castShadow = true;
  snowman.add(head);

  const bucket = new Mesh(
    new CylinderGeometry(r * 0.32, r * 0.36, r * 0.42, 8),
    bucketMaterial,
  );
  bucket.position.y = r * 2.98;
  bucket.rotation.set(-0.08, 0, 0.12);
  bucket.castShadow = true;
  snowman.add(bucket);

  const carrot = new Mesh(new ConeGeometry(r * 0.08, r * 0.5, 6), carrotMaterial);
  carrot.position.set(0, r * 2.55, r * 0.68);
  carrot.rotation.x = Math.PI * 0.5;
  snowman.add(carrot);

  const scarf = new Mesh(
    new CylinderGeometry(r * 0.53, r * 0.55, r * 0.14, 10),
    scarfMaterial,
  );
  scarf.position.y = r * 2.32;
  snowman.add(scarf);

  const scarfTail = new Mesh(new SphereGeometry(r * 0.16, 6, 5), scarfMaterial);
  scarfTail.scale.set(0.7, 1.5, 0.45);
  scarfTail.position.set(r * 0.22, r * 2.08, r * 0.48);
  snowman.add(scarfTail);

  snowman.position.set(spec.x, 0, spec.z);
  snowman.rotation.y = spec.rotationY;
  return snowman;
}

export function buildSnowmanParadeEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.9 });
  const carrotMaterial = new MeshStandardMaterial({ color: 0xee7b28, roughness: 0.7 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x493a30, roughness: 0.9 });
  const pineMaterial = new MeshStandardMaterial({ color: 0x3f7d55, roughness: 0.85 });
  const wireMaterial = new MeshStandardMaterial({ color: 0x4a5a6a, roughness: 0.7 });
  const flagMaterials = FLAG_COLORS.map(
    (color) => new MeshStandardMaterial({ color, roughness: 0.75, side: DoubleSide }),
  ) as [MeshStandardMaterial, ...MeshStandardMaterial[]];

  for (const spec of SNOWMEN) {
    const bucketMaterial = new MeshStandardMaterial({
      color: spec.bucketColor,
      roughness: 0.55,
      metalness: 0.15,
    });
    const scarfMaterial = new MeshStandardMaterial({ color: spec.scarfColor, roughness: 0.85 });
    root.add(createSnowman(spec, snowMaterial, carrotMaterial, bucketMaterial, scarfMaterial));
  }

  GARLAND_ZS.forEach((z, garlandIndex) => {
    const curve = new QuadraticBezierCurve3(
      new Vector3(-11.5, 4.6, z),
      new Vector3(0, 3.5, z),
      new Vector3(11.5, 4.6, z),
    );
    const wire = new Mesh(new TubeGeometry(curve, 12, 0.018, 5), wireMaterial);
    root.add(wire);

    for (let i = 1; i <= 7; i += 1) {
      const point = curve.getPoint(i / 8);
      const flag = new Mesh(new ConeGeometry(0.22, 0.48, 3), cycle(flagMaterials, i + garlandIndex * 2));
      flag.position.set(point.x, point.y - 0.22, point.z);
      flag.rotation.x = Math.PI;
      root.add(flag);
    }
  });

  root.add(
    createPineTree(-14.5, -13.5, 4.2, barkMaterial, pineMaterial, snowMaterial),
    createPineTree(14.5, -14.5, 4.5, barkMaterial, pineMaterial, snowMaterial),
  );

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xbfe3ff,
    hemisphereGroundColor: 0xe8f3fa,
    hemisphereIntensity: 1.8,
    sunColor: 0xfff8e7,
    sunIntensity: 2.0,
  };
}
