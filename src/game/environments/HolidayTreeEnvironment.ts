import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
} from 'three';
import { createLantern } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0x9bbfe2;
const FOG_COLOR = 0xe0eaf4;
const SNOW_COLOR = 0xf4f3e9;
const BARK_COLOR = 0x493a30;
const TREE_GREEN_COLOR = 0x3f7d55;
const GOLD_COLOR = 0xffd977;
const LANTERN_ROOF_COLOR = 0xa9442d;
const LANTERN_GLOW_COLOR = 0xc58a38;
const RIBBON_COLOR = 0xf6f2e8;

const TREE_Z = -16;

// Ярусы ёлки: высота центра, высота конуса, радиус
const TIERS = [
  { y: 2.7, height: 2.9, radius: 3.9 },
  { y: 4.5, height: 2.7, radius: 3.15 },
  { y: 6.2, height: 2.5, radius: 2.45 },
  { y: 7.8, height: 2.3, radius: 1.8 },
  { y: 9.3, height: 2.1, radius: 1.15 },
] as const;

// Число шаров на каждом ярусе
const ORNAMENT_COUNTS = [3, 3, 2, 2, 2] as const;

const ORNAMENT_COLORS = [0xd9634f, 0xe6b34a, 0x6fa8d8, 0xe8a0b4, 0x8fd0b0] as const;

// Подарки у подножия: x, z, размер, индекс цвета
const GIFTS = [
  { x: -2.7, z: -13.9, size: 0.72, color: 0 },
  { x: -1.3, z: -14.6, size: 0.6, color: 1 },
  { x: 0.1, z: -13.9, size: 0.78, color: 2 },
  { x: 1.5, z: -14.7, size: 0.62, color: 3 },
  { x: 2.8, z: -14.0, size: 0.7, color: 4 },
  { x: -0.6, z: -15.4, size: 0.55, color: 2 },
] as const;

function cycle<T>(items: readonly [T, ...T[]], index: number): T {
  return items[index % items.length] as T;
}

function createStarGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  const outerRadius = 0.55;
  const innerRadius = 0.26;

  for (let point = 0; point < 10; point += 1) {
    const radius = point % 2 === 0 ? outerRadius : innerRadius;
    const angle = (point * Math.PI) / 5 - Math.PI * 0.5;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (point === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }
  shape.closePath();

  return new ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
}

export function buildHolidayTreeEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: SNOW_COLOR, roughness: 0.95, metalness: 0 });
  const barkMaterial = new MeshStandardMaterial({ color: BARK_COLOR, roughness: 0.9, metalness: 0 });
  const treeMaterial = new MeshStandardMaterial({
    color: TREE_GREEN_COLOR,
    roughness: 0.85,
    metalness: 0,
  });
  const starMaterial = new MeshStandardMaterial({
    color: GOLD_COLOR,
    emissive: GOLD_COLOR,
    emissiveIntensity: 0.95,
    roughness: 0.4,
    metalness: 0,
  });
  const garlandMaterial = new MeshStandardMaterial({
    color: GOLD_COLOR,
    emissive: GOLD_COLOR,
    emissiveIntensity: 1.1,
    roughness: 0.5,
    metalness: 0,
  });
  const ornamentMaterials = ORNAMENT_COLORS.map(
    (color) =>
      new MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.22,
        roughness: 0.35,
        metalness: 0,
      }),
  ) as [MeshStandardMaterial, ...MeshStandardMaterial[]];
  const ribbonMaterial = new MeshStandardMaterial({ color: RIBBON_COLOR, roughness: 0.8, metalness: 0 });
  const lanternRoofMaterial = new MeshStandardMaterial({
    color: LANTERN_ROOF_COLOR,
    roughness: 0.8,
    metalness: 0,
  });
  const lanternGlowMaterial = new MeshStandardMaterial({
    color: LANTERN_GLOW_COLOR,
    emissive: LANTERN_GLOW_COLOR,
    emissiveIntensity: 1.1,
    roughness: 0.5,
    metalness: 0,
  });

  // Большая ёлка, смещённая назад от игровой плоскости
  const tree = new Group();

  const trunk = new Mesh(new CylinderGeometry(0.3, 0.42, 1.7, 8), barkMaterial);
  trunk.position.y = 0.85;
  trunk.castShadow = true;
  tree.add(trunk);

  for (const tier of TIERS) {
    const foliage = new Mesh(
      new ConeGeometry(tier.radius, tier.height, 9),
      treeMaterial,
    );
    foliage.position.y = tier.y;
    foliage.castShadow = true;
    tree.add(foliage);

    const snowCap = new Mesh(
      new ConeGeometry(tier.radius * 0.92, tier.height * 0.45, 9),
      snowMaterial,
    );
    snowCap.position.y = tier.y + tier.height * 0.18;
    snowCap.castShadow = true;
    tree.add(snowCap);
  }

  const star = new Mesh(createStarGeometry(), starMaterial);
  star.position.y = 10.9;
  tree.add(star);

  TIERS.forEach((tier, tierIndex) => {
    const count = ORNAMENT_COUNTS[tierIndex] ?? 2;
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + tierIndex * 0.9;
      const ornament = new Mesh(
        new SphereGeometry(0.17, 8, 6),
        cycle(ornamentMaterials, tierIndex * 2 + index),
      );
      ornament.position.set(
        Math.cos(angle) * tier.radius * 0.82,
        tier.y + 0.15,
        Math.sin(angle) * tier.radius * 0.82 * 0.55,
      );
      tree.add(ornament);
    }
  });

  // Гирлянда — спираль светящихся бусин вокруг ярусов
  for (let bead = 0; bead < 20; bead += 1) {
    const y = 1.9 + bead * 0.42;
    const angle = bead * 0.85 + 0.4;
    const radius = 3.7 - (y - 1.9) * 0.33;
    const bulb = new Mesh(new SphereGeometry(0.09, 6, 5), garlandMaterial);
    bulb.position.set(
      Math.cos(angle) * radius,
      y,
      Math.sin(angle) * radius * 0.6,
    );
    tree.add(bulb);
  }

  tree.position.set(0, 0, TREE_Z);
  root.add(tree);

  // Подарки у подножия
  const giftMaterials = ORNAMENT_COLORS.map(
    (color) => new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0 }),
  ) as [MeshStandardMaterial, ...MeshStandardMaterial[]];

  GIFTS.forEach((gift, index) => {
    const s = gift.size;
    const body = new Mesh(new BoxGeometry(s, s * 0.7, s), cycle(giftMaterials, gift.color));
    body.position.set(gift.x, s * 0.35, gift.z);
    body.rotation.y = index * 0.35;
    body.castShadow = true;
    root.add(body);

    const lid = new Mesh(new BoxGeometry(s * 1.08, 0.13, s * 1.08), ribbonMaterial);
    lid.position.set(gift.x, s * 0.7 + 0.065, gift.z);
    lid.rotation.y = body.rotation.y;
    lid.castShadow = true;
    root.add(lid);

    const band = new Mesh(new BoxGeometry(s * 1.12, 0.05, s * 0.24), ribbonMaterial);
    band.position.set(gift.x, s * 0.7 + 0.13, gift.z);
    band.rotation.y = body.rotation.y;
    root.add(band);
  });

  root.add(
    createLantern(-7.6, -4.2, barkMaterial, lanternRoofMaterial, snowMaterial, lanternGlowMaterial),
    createLantern(7.6, -4.2, barkMaterial, lanternRoofMaterial, snowMaterial, lanternGlowMaterial),
  );

  return { root, skyColor: SKY_COLOR, fogColor: FOG_COLOR };
}
