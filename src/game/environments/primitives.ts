import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';

export function createPineTree(
  x: number,
  z: number,
  height: number,
  barkMaterial: Material,
  foliageMaterial: Material,
  snowMaterial: Material,
): Group {
  const tree = new Group();
  const trunkHeight = height * 0.28;

  const trunk = new Mesh(new CylinderGeometry(height * 0.035, height * 0.055, trunkHeight, 7), barkMaterial);
  trunk.position.y = trunkHeight * 0.5;
  trunk.castShadow = true;
  tree.add(trunk);

  const tiers = [
    { base: 0.2, radius: 0.3, tierHeight: 0.36 },
    { base: 0.42, radius: 0.23, tierHeight: 0.32 },
    { base: 0.62, radius: 0.16, tierHeight: 0.3 },
  ];

  for (const tier of tiers) {
    const coneHeight = height * tier.tierHeight;
    const coneRadius = height * tier.radius;
    const centerY = height * tier.base + coneHeight * 0.5;

    const foliage = new Mesh(new ConeGeometry(coneRadius, coneHeight, 8), foliageMaterial);
    foliage.position.y = centerY;
    foliage.castShadow = true;
    tree.add(foliage);

    const snowCap = new Mesh(
      new ConeGeometry(coneRadius * 0.94, coneHeight * 0.42, 8),
      snowMaterial,
    );
    snowCap.position.y = centerY + coneHeight * 0.3;
    snowCap.castShadow = true;
    tree.add(snowCap);
  }

  tree.position.set(x, 0, z);
  tree.rotation.y = (x * 0.7 + z * 0.3) % Math.PI;
  return tree;
}

export function createFence(barkMaterial: Material, snowMaterial: Material): Group {
  const fence = new Group();
  const length = 22;
  const postCount = 12;

  for (let index = 0; index < postCount; index += 1) {
    const x = -length * 0.5 + (length / (postCount - 1)) * index;
    const post = new Mesh(new CylinderGeometry(0.06, 0.075, 1, 6), barkMaterial);
    post.position.set(x, 0.5, 0);
    post.castShadow = true;
    fence.add(post);

    const cap = new Mesh(new SphereGeometry(0.09, 8, 6), snowMaterial);
    cap.scale.y = 0.55;
    cap.position.set(x, 1, 0);
    fence.add(cap);
  }

  for (const railY of [0.38, 0.76]) {
    const rail = new Mesh(new CylinderGeometry(0.04, 0.04, length, 6), barkMaterial);
    rail.rotation.z = Math.PI * 0.5;
    rail.position.y = railY;
    rail.castShadow = true;
    fence.add(rail);

    const railSnow = new Mesh(new CylinderGeometry(0.032, 0.032, length, 6), snowMaterial);
    railSnow.rotation.z = Math.PI * 0.5;
    railSnow.position.y = railY + 0.035;
    fence.add(railSnow);
  }

  fence.position.set(0, 0, -6.5);
  return fence;
}

export function createLantern(
  x: number,
  z: number,
  barkMaterial: Material,
  roofMaterial: Material,
  snowMaterial: Material,
  glowMaterial: Material,
): Group {
  const lantern = new Group();

  const post = new Mesh(new CylinderGeometry(0.055, 0.08, 1.75, 8), barkMaterial);
  post.position.y = 0.875;
  post.castShadow = true;
  lantern.add(post);

  const arm = new Mesh(new CylinderGeometry(0.035, 0.035, 0.42, 6), barkMaterial);
  arm.rotation.z = Math.PI * 0.5;
  arm.position.y = 1.72;
  arm.castShadow = true;
  lantern.add(arm);

  const inward = x < 0 ? 1 : -1;
  const lampX = inward * 0.16;

  const glow = new Mesh(new SphereGeometry(0.11, 10, 8), glowMaterial);
  glow.scale.y = 1.25;
  glow.position.set(lampX, 1.52, 0);
  lantern.add(glow);

  const roof = new Mesh(new ConeGeometry(0.19, 0.14, 4), roofMaterial);
  roof.rotation.y = Math.PI * 0.25;
  roof.position.set(lampX, 1.69, 0);
  roof.castShadow = true;
  lantern.add(roof);

  const roofSnow = new Mesh(new ConeGeometry(0.17, 0.07, 4), snowMaterial);
  roofSnow.rotation.y = Math.PI * 0.25;
  roofSnow.position.set(lampX, 1.75, 0);
  lantern.add(roofSnow);

  lantern.position.set(x, 0, z);
  return lantern;
}
