import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { createPineTree } from './primitives';
import type { EnvironmentBuild } from './types';

const SKY_COLOR = 0xc3ced6;
const FOG_COLOR = 0xd4dce1;
const BRIDGE_Z = -18;

const TRUSS_POST_XS = [-9, -5.4, -1.8, 1.8, 5.4, 9] as const;
const TRUSS_BAYS = [
  { x: -7.2, tilt: 1.18 },
  { x: -3.6, tilt: -1.18 },
  { x: 3.6, tilt: 1.18 },
  { x: 7.2, tilt: -1.18 },
] as const;

const ICE_FLOES = [
  { x: -6.5, z: -15.2, sx: 1.6, sz: 0.9, rotation: 0.3 },
  { x: -1.2, z: -20.6, sx: 2.1, sz: 1.1, rotation: 1.1 },
  { x: 4.2, z: -15.8, sx: 1.3, sz: 0.8, rotation: 0.7 },
  { x: 8.6, z: -21.2, sx: 1.8, sz: 1.0, rotation: 1.8 },
] as const;

export function buildCoveredBridgeEnvironment(): EnvironmentBuild {
  const root = new Group();

  const snowMaterial = new MeshStandardMaterial({ color: 0xedf2f5, roughness: 0.95 });
  const snowShadeMaterial = new MeshStandardMaterial({ color: 0xc6d4de, roughness: 1 });
  const waterMaterial = new MeshStandardMaterial({
    color: 0x6f96a8,
    roughness: 0.25,
    metalness: 0.15,
  });
  const stoneMaterial = new MeshStandardMaterial({
    color: 0x7d848c,
    roughness: 1,
    flatShading: true,
  });
  const bridgeRedMaterial = new MeshStandardMaterial({ color: 0x8e3b2c, roughness: 0.88 });
  const trussDarkMaterial = new MeshStandardMaterial({ color: 0x5f281e, roughness: 0.9 });
  const roofMaterial = new MeshStandardMaterial({ color: 0x4a3630, roughness: 0.95 });
  const barkMaterial = new MeshStandardMaterial({ color: 0x4a3d35, roughness: 0.95 });
  const foliageMaterial = new MeshStandardMaterial({
    color: 0x4b6b62,
    roughness: 0.9,
    flatShading: true,
  });

  const river = new Mesh(new BoxGeometry(44, 0.08, 9.5), waterMaterial);
  river.position.set(0, 0.04, -18.2);
  river.receiveShadow = true;
  root.add(river);

  for (const floe of ICE_FLOES) {
    const ice = new Mesh(new CylinderGeometry(1, 1, 0.06, 7), snowMaterial);
    ice.scale.set(floe.sx, 1, floe.sz);
    ice.position.set(floe.x, 0.1, floe.z);
    ice.rotation.y = floe.rotation;
    root.add(ice);
  }

  const moundGeometry = new SphereGeometry(1, 12, 8);
  const banks = [
    { x: -8.5, y: -0.35, z: -12.3, sx: 5.2, sy: 0.85, sz: 2.1, shaded: false },
    { x: 0.5, y: -0.42, z: -12.5, sx: 5.0, sy: 0.8, sz: 1.9, shaded: true },
    { x: 9.2, y: -0.35, z: -12.2, sx: 5.4, sy: 0.85, sz: 2.2, shaded: false },
    { x: -9.2, y: -0.3, z: -6.6, sx: 3.6, sy: 0.7, sz: 2.0, shaded: false },
    { x: 9.4, y: -0.3, z: -6.8, sx: 3.8, sy: 0.7, sz: 2.1, shaded: true },
    { x: -8.0, y: -0.4, z: -23.9, sx: 6.5, sy: 0.9, sz: 2.4, shaded: true },
    { x: 2.0, y: -0.45, z: -24.1, sx: 6.0, sy: 0.85, sz: 2.3, shaded: false },
    { x: 10.5, y: -0.4, z: -23.8, sx: 6.0, sy: 0.9, sz: 2.4, shaded: true },
  ];
  for (const bank of banks) {
    const mound = new Mesh(moundGeometry, bank.shaded ? snowShadeMaterial : snowMaterial);
    mound.position.set(bank.x, bank.y, bank.z);
    mound.scale.set(bank.sx, bank.sy, bank.sz);
    mound.receiveShadow = true;
    mound.castShadow = true;
    root.add(mound);
  }

  for (const side of [-1, 1]) {
    const abutment = new Mesh(new BoxGeometry(3.2, 2.3, 4.6), stoneMaterial);
    abutment.position.set(side * 11.6, 1.15, BRIDGE_Z);
    abutment.castShadow = true;
    abutment.receiveShadow = true;
    root.add(abutment);

    const cap = new Mesh(new BoxGeometry(3.4, 0.16, 4.8), snowMaterial);
    cap.position.set(side * 11.6, 2.38, BRIDGE_Z);
    root.add(cap);
  }

  const deck = new Mesh(new BoxGeometry(20.6, 0.35, 3.3), trussDarkMaterial);
  deck.position.set(0, 2.3, BRIDGE_Z);
  deck.castShadow = true;
  deck.receiveShadow = true;
  root.add(deck);

  for (const side of [-1, 1]) {
    const faceZ = BRIDGE_Z + side * 1.58;

    const lowerPanel = new Mesh(new BoxGeometry(20.0, 0.7, 0.16), bridgeRedMaterial);
    lowerPanel.position.set(0, 2.8, faceZ);
    lowerPanel.castShadow = true;
    root.add(lowerPanel);

    const eave = new Mesh(new BoxGeometry(20.0, 0.5, 0.16), bridgeRedMaterial);
    eave.position.set(0, 4.9, faceZ);
    eave.castShadow = true;
    root.add(eave);

    const chord = new Mesh(new BoxGeometry(19.6, 0.14, 0.18), trussDarkMaterial);
    chord.position.set(0, 3.9, faceZ);
    root.add(chord);

    for (const x of TRUSS_POST_XS) {
      const post = new Mesh(new BoxGeometry(0.18, 1.6, 0.18), trussDarkMaterial);
      post.position.set(x, 3.9, faceZ);
      post.castShadow = true;
      root.add(post);
    }

    for (const bay of TRUSS_BAYS) {
      const brace = new Mesh(new BoxGeometry(0.14, 3.85, 0.14), trussDarkMaterial);
      brace.rotation.z = bay.tilt;
      brace.position.set(bay.x, 3.9, faceZ);
      brace.castShadow = true;
      root.add(brace);
    }

    const portalX = side * 10.0;
    for (const zOffset of [-1.45, 1.45]) {
      const portalPost = new Mesh(new BoxGeometry(0.24, 2.7, 0.24), bridgeRedMaterial);
      portalPost.position.set(portalX, 3.75, BRIDGE_Z + zOffset);
      portalPost.castShadow = true;
      root.add(portalPost);
    }

    const portalHeader = new Mesh(new BoxGeometry(0.26, 0.38, 3.2), bridgeRedMaterial);
    portalHeader.position.set(portalX, 5.05, BRIDGE_Z);
    portalHeader.castShadow = true;
    root.add(portalHeader);
  }

  for (const side of [-1, 1]) {
    const roofSlab = new Mesh(new BoxGeometry(21.2, 0.16, 2.45), roofMaterial);
    roofSlab.rotation.x = side * 0.53;
    roofSlab.position.set(0, 5.68, BRIDGE_Z + side * 1.03);
    roofSlab.castShadow = true;
    root.add(roofSlab);

    const roofSnow = new Mesh(new BoxGeometry(21.3, 0.1, 2.3), snowMaterial);
    roofSnow.position.set(0, 0.14, 0);
    roofSnow.castShadow = true;
    roofSlab.add(roofSnow);
  }

  const ridgeSnow = new Mesh(new BoxGeometry(21.4, 0.16, 0.36), snowMaterial);
  ridgeSnow.position.set(0, 6.4, BRIDGE_Z);
  root.add(ridgeSnow);

  root.add(
    createPineTree(-15.2, -22.5, 4.6, barkMaterial, foliageMaterial, snowMaterial),
    createPineTree(14.8, -23.5, 5.0, barkMaterial, foliageMaterial, snowMaterial),
  );

  return {
    root,
    skyColor: SKY_COLOR,
    fogColor: FOG_COLOR,
    hemisphereSkyColor: 0xc4ced6,
    hemisphereGroundColor: 0x8d9aa5,
    hemisphereIntensity: 1.5,
    sunColor: 0xdde4ea,
    sunIntensity: 1.05,
  };
}
