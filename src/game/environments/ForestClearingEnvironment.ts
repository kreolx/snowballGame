import {
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { PALETTE } from '../palette';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

export function buildForestClearingEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: PALETTE.snow, roughness: 0.95, metalness: 0 });
  const packedSnowMaterial = new MeshStandardMaterial({ color: PALETTE.snowShadow, roughness: 1, metalness: 0 });
  const barkMaterial = new MeshStandardMaterial({ color: PALETTE.bark, roughness: 0.9, metalness: 0 });
  const foliageMaterial = new MeshStandardMaterial({ color: 0x477a63, roughness: 0.85, metalness: 0 });

  const clearing = new Mesh(new CircleGeometry(3.4, 24), packedSnowMaterial);
  clearing.rotation.x = -Math.PI * 0.5;
  clearing.scale.set(1, 0.72, 1);
  clearing.position.set(0, 0.02, -7);
  clearing.receiveShadow = true;
  root.add(clearing);

  const trees = [
    { x: -7.2, z: -4.2, height: 3.4 },
    { x: -10.2, z: -8.2, height: 4.9 },
    { x: -8.0, z: -12.8, height: 3.2 },
    { x: -11.6, z: -16.2, height: 5.5 },
    { x: -9.0, z: -19.8, height: 4.3 },
    { x: 7.4, z: -4.6, height: 3.6 },
    { x: 10.4, z: -8.8, height: 5.1 },
    { x: 8.2, z: -13.4, height: 3.3 },
    { x: 12.0, z: -16.8, height: 5.7 },
    { x: 9.4, z: -20.2, height: 4.7 },
  ];

  for (const tree of trees) {
    root.add(createPineTree(tree.x, tree.z, tree.height, barkMaterial, foliageMaterial, snowMaterial));
  }

  const fallenLog = new Group();
  const logBody = new Mesh(new CylinderGeometry(0.32, 0.36, 3.0, 8), barkMaterial);
  logBody.rotation.z = Math.PI * 0.5;
  logBody.position.y = 0.28;
  logBody.castShadow = true;
  fallenLog.add(logBody);

  const logSnow = new Mesh(new CylinderGeometry(0.3, 0.3, 2.9, 8), snowMaterial);
  logSnow.rotation.z = Math.PI * 0.5;
  logSnow.scale.set(0.4, 0.96, 0.95);
  logSnow.position.y = 0.55;
  fallenLog.add(logSnow);

  fallenLog.position.set(-5.8, 0, -8.0);
  fallenLog.rotation.y = 0.35;
  root.add(fallenLog);

  const stumpGeometry = new CylinderGeometry(0.3, 0.38, 0.55, 8);
  const stumpSnowGeometry = new CylinderGeometry(0.31, 0.31, 0.09, 8);
  const stumps = [
    { x: 5.7, z: -6.4 },
    { x: -6.3, z: -12.6 },
  ];

  for (const stump of stumps) {
    const trunk = new Mesh(stumpGeometry, barkMaterial);
    trunk.position.set(stump.x, 0.275, stump.z);
    trunk.castShadow = true;
    root.add(trunk);

    const snowCap = new Mesh(stumpSnowGeometry, snowMaterial);
    snowCap.position.set(stump.x, 0.56, stump.z);
    root.add(snowCap);
  }

  return {
    root,
    skyColor: 0x84b2c4,
    fogColor: 0xcfe0e4,
  };
}
