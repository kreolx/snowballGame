import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { PALETTE } from '../palette';
import { createFence, createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

export function buildSchoolYardEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: PALETTE.snow, roughness: 0.95, metalness: 0 });
  const packedSnowMaterial = new MeshStandardMaterial({ color: PALETTE.snowShadow, roughness: 1, metalness: 0 });
  const barkMaterial = new MeshStandardMaterial({ color: PALETTE.bark, roughness: 0.9, metalness: 0 });
  const foliageMaterial = new MeshStandardMaterial({ color: PALETTE.denim, roughness: 0.85, metalness: 0 });
  const wallMaterial = new MeshStandardMaterial({ color: 0xead9b4, roughness: 0.9, metalness: 0 });
  const trimMaterial = new MeshStandardMaterial({ color: 0xd8c096, roughness: 0.9, metalness: 0 });
  const roofMaterial = new MeshStandardMaterial({ color: PALETTE.warmRed, roughness: 0.8, metalness: 0 });
  const doorMaterial = new MeshStandardMaterial({ color: 0x6b4a34, roughness: 0.85, metalness: 0 });
  const windowMaterial = new MeshStandardMaterial({
    color: 0xf6e3b8,
    emissive: 0xffc978,
    emissiveIntensity: 0.85,
    roughness: 0.6,
    metalness: 0,
  });
  const goalMaterial = new MeshStandardMaterial({ color: 0xeef2f1, roughness: 0.7, metalness: 0 });
  const ballMaterial = new MeshStandardMaterial({ color: 0xc96a50, roughness: 0.8, metalness: 0 });

  const block = new Mesh(new BoxGeometry(16, 5.4, 3.2), wallMaterial);
  block.position.set(0, 2.7, -19.6);
  block.castShadow = true;
  block.receiveShadow = true;
  root.add(block);

  const roof = new Mesh(new BoxGeometry(16.8, 0.3, 4.0), roofMaterial);
  roof.position.set(0, 5.55, -19.6);
  roof.castShadow = true;
  root.add(roof);

  const roofSnow = new Mesh(new BoxGeometry(17.0, 0.16, 4.2), snowMaterial);
  roofSnow.position.set(0, 5.78, -19.6);
  root.add(roofSnow);

  const windowGeometry = new BoxGeometry(1.15, 1.25, 0.1);
  for (const y of [2.1, 4.0]) {
    for (const x of [-6.2, -3.4, 3.4, 6.2]) {
      const windowMesh = new Mesh(windowGeometry, windowMaterial);
      windowMesh.position.set(x, y, -17.94);
      root.add(windowMesh);
    }
  }

  const entranceTrim = new Mesh(new BoxGeometry(2.0, 2.6, 0.35), trimMaterial);
  entranceTrim.position.set(0, 1.3, -17.95);
  root.add(entranceTrim);

  const door = new Mesh(new BoxGeometry(1.3, 2.1, 0.12), doorMaterial);
  door.position.set(0, 1.35, -17.7);
  root.add(door);

  const sign = new Mesh(new BoxGeometry(2.4, 0.5, 0.12), roofMaterial);
  sign.position.set(0, 3.15, -17.9);
  root.add(sign);

  const signSnow = new Mesh(new BoxGeometry(2.5, 0.09, 0.16), snowMaterial);
  signSnow.position.set(0, 3.44, -17.9);
  root.add(signSnow);

  const canopy = new Mesh(new BoxGeometry(2.6, 0.14, 1.3), roofMaterial);
  canopy.position.set(0, 2.6, -17.2);
  canopy.castShadow = true;
  root.add(canopy);

  const canopySnow = new Mesh(new BoxGeometry(2.7, 0.09, 1.4), snowMaterial);
  canopySnow.position.set(0, 2.72, -17.2);
  root.add(canopySnow);

  const platform = new Mesh(new BoxGeometry(2.6, 0.24, 1.6), packedSnowMaterial);
  platform.position.set(0, 0.12, -16.9);
  platform.receiveShadow = true;
  root.add(platform);

  const step = new Mesh(new BoxGeometry(3.0, 0.12, 0.7), packedSnowMaterial);
  step.position.set(0, 0.06, -15.95);
  step.receiveShadow = true;
  root.add(step);

  const flagPole = new Mesh(new CylinderGeometry(0.05, 0.07, 6.2, 8), goalMaterial);
  flagPole.position.set(8.9, 3.1, -17.2);
  flagPole.castShadow = true;
  root.add(flagPole);

  const flag = new Mesh(new BoxGeometry(1.15, 0.72, 0.05), roofMaterial);
  flag.position.set(9.5, 5.55, -17.2);
  flag.castShadow = true;
  root.add(flag);

  const goalPostGeometry = new CylinderGeometry(0.05, 0.05, 1.5, 6);
  const goalLeft = new Mesh(goalPostGeometry, goalMaterial);
  goalLeft.position.set(-7.4, 0.75, -8.2);
  goalLeft.castShadow = true;
  root.add(goalLeft);

  const goalRight = new Mesh(goalPostGeometry, goalMaterial);
  goalRight.position.set(-5.4, 0.75, -8.2);
  goalRight.castShadow = true;
  root.add(goalRight);

  const goalRearGeometry = new CylinderGeometry(0.04, 0.04, 0.8, 6);
  const goalRearLeft = new Mesh(goalRearGeometry, goalMaterial);
  goalRearLeft.position.set(-7.4, 0.4, -9.0);
  root.add(goalRearLeft);

  const goalRearRight = new Mesh(goalRearGeometry, goalMaterial);
  goalRearRight.position.set(-5.4, 0.4, -9.0);
  root.add(goalRearRight);

  const crossbar = new Mesh(new CylinderGeometry(0.05, 0.05, 2.0, 6), goalMaterial);
  crossbar.rotation.z = Math.PI * 0.5;
  crossbar.position.set(-6.4, 1.5, -8.2);
  crossbar.castShadow = true;
  root.add(crossbar);

  const ball = new Mesh(new SphereGeometry(0.22, 10, 8), ballMaterial);
  ball.position.set(-5.6, 0.22, -6.6);
  ball.castShadow = true;
  root.add(ball);

  root.add(
    createPineTree(-10.6, -12.0, 4.4, barkMaterial, foliageMaterial, snowMaterial),
    createPineTree(10.8, -13.0, 4.7, barkMaterial, foliageMaterial, snowMaterial),
  );

  root.add(createFence(barkMaterial, snowMaterial));

  const pathGeometry = new CircleGeometry(0.9, 14);
  for (const z of [-16.4, -13.4, -10.4, -7.4]) {
    const disc = new Mesh(pathGeometry, packedSnowMaterial);
    disc.rotation.x = -Math.PI * 0.5;
    disc.scale.set(1, 1.35, 1);
    disc.position.set(0, 0.02, z);
    disc.receiveShadow = true;
    root.add(disc);
  }

  return {
    root,
    skyColor: 0x93bfd2,
    fogColor: 0xdfe9e9,
  };
}
