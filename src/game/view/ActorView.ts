import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../palette';
import type { BufferGeometry, Material } from 'three';
import type { BoxHitZone, CircleHitZone, HitZone, Vec3 } from '../types';

const LEGS_MIN_Y = 0;
const LEGS_MAX_Y = 0.99;
const LEGS_HALF_WIDTH = 0.28;
const LEGS_HALF_DEPTH = 0.3;

const BODY_MIN_Y = 1;
const BODY_MAX_Y = 2.33;
const BODY_HALF_WIDTH = 0.38;
const BODY_HALF_DEPTH = 0.46;

const HEAD_CENTER_Y = 2.76;
const HEAD_RADIUS = 0.42;

const SKIN_COLOR = 0xf2c19e;
const SKIN_SHADE_COLOR = 0xe5a982;
const CHEEK_COLOR = 0xe38d7c;
const FACE_DETAIL_COLOR = 0x3b2a24;

const HIT_REACTION_SECONDS = 0.4;
const THROW_REACTION_SECONDS = 0.3;

const UP_VECTOR = new Vector3(0, 1, 0);

function addMesh(
  parent: Group,
  geometry: BufferGeometry,
  material: Material,
  position: Vec3,
  scale?: Vec3,
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(position.x, position.y, position.z);
  if (scale) {
    mesh.scale.set(scale.x, scale.y, scale.z);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCapsuleBetween(
  parent: Group,
  start: Vector3,
  end: Vector3,
  radius: number,
  material: Material,
): Mesh {
  const direction = new Vector3().subVectors(end, start);
  const mesh = new Mesh(new CapsuleGeometry(radius, direction.length(), 3, 10), material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP_VECTOR, direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export class ActorView {
  readonly object: Group;

  private readonly visualRoot = new Group();
  private readonly headGroup = new Group();
  private readonly leftArm: Group;
  private readonly rightArm: Group;
  private readonly hitZones: readonly HitZone[];
  private readonly baseY: number;
  private hitReactionRemaining = 0;
  private throwReactionRemaining = 0;

  constructor(position: Vec3, jacketColor: number, facing: -1 | 1) {
    this.object = new Group();
    this.object.position.set(position.x, position.y, position.z);
    this.object.rotation.y = facing * Math.PI * 0.5;
    this.object.add(this.visualRoot);
    this.baseY = position.y;

    const jacketMaterial = new MeshStandardMaterial({
      color: jacketColor,
      roughness: 0.85,
      metalness: 0,
      flatShading: true,
    });
    const jacketTrimMaterial = new MeshStandardMaterial({
      color: new Color(jacketColor).multiplyScalar(0.78),
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
    });
    const denimMaterial = new MeshStandardMaterial({
      color: PALETTE.denim,
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
    });
    const bootMaterial = new MeshStandardMaterial({
      color: PALETTE.bark,
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
    });
    const creamMaterial = new MeshStandardMaterial({
      color: PALETTE.snow,
      roughness: 0.95,
      metalness: 0,
      flatShading: true,
    });
    const skinMaterial = new MeshStandardMaterial({
      color: SKIN_COLOR,
      roughness: 0.75,
      metalness: 0,
      flatShading: true,
    });
    const skinShadeMaterial = new MeshStandardMaterial({
      color: SKIN_SHADE_COLOR,
      roughness: 0.8,
      metalness: 0,
      flatShading: true,
    });
    const cheekMaterial = new MeshStandardMaterial({
      color: CHEEK_COLOR,
      roughness: 0.85,
      metalness: 0,
    });
    const faceDetailMaterial = new MeshStandardMaterial({
      color: FACE_DETAIL_COLOR,
      roughness: 0.6,
      metalness: 0,
    });

    const root = this.visualRoot;

    addMesh(
      root,
      new CylinderGeometry(0.33, 0.36, 0.3, 10),
      denimMaterial,
      { x: 0, y: 0.98, z: 0 },
      { x: 1, y: 1, z: 0.8 },
    );

    for (const side of [-1, 1] as const) {
      addCapsuleBetween(
        root,
        new Vector3(side * 0.21, 0.94, 0),
        new Vector3(side * 0.22, 0.3, 0.01),
        0.18,
        denimMaterial,
      );

      const bootFoot = addMesh(
        root,
        new CapsuleGeometry(0.105, 0.22, 3, 10),
        bootMaterial,
        { x: side * 0.22, y: 0.11, z: 0.06 },
      );
      bootFoot.rotation.x = Math.PI * 0.5;

      addMesh(
        root,
        new CylinderGeometry(0.175, 0.19, 0.28, 10),
        bootMaterial,
        { x: side * 0.22, y: 0.22, z: 0 },
      );
    }

    addMesh(
      root,
      new CapsuleGeometry(0.4, 0.56, 4, 12),
      jacketMaterial,
      { x: 0, y: 1.6, z: 0 },
      { x: 1.08, y: 1, z: 0.88 },
    );

    addMesh(
      root,
      new CylinderGeometry(0.432, 0.442, 0.1, 12),
      jacketTrimMaterial,
      { x: 0, y: 1.04, z: 0 },
      { x: 1, y: 1, z: 0.88 },
    );

    addMesh(root, new BoxGeometry(0.07, 0.64, 0.025), creamMaterial, {
      x: 0,
      y: 1.64,
      z: 0.353,
    });

    for (const buttonY of [1.42, 1.64, 1.86]) {
      addMesh(root, new SphereGeometry(0.028, 8, 6), bootMaterial, {
        x: 0,
        y: buttonY,
        z: 0.37,
      });
    }

    const createArm = (side: -1 | 1): Group => {
      const shoulder = new Vector3(side * 0.38, 2.04, 0);
      const arm = new Group();
      arm.position.copy(shoulder);
      root.add(arm);

      const elbow = new Vector3(side * 0.47, 1.82, 0.14).sub(shoulder);
      const wrist = new Vector3(side * 0.4, 1.98, 0.36).sub(shoulder);

      addCapsuleBetween(arm, new Vector3(), elbow, 0.125, jacketMaterial);
      addCapsuleBetween(arm, elbow, wrist, 0.115, jacketMaterial);

      addMesh(
        arm,
        new SphereGeometry(0.12, 10, 8),
        creamMaterial,
        { x: wrist.x, y: wrist.y, z: wrist.z },
        { x: 1, y: 0.7, z: 1 },
      );

      addMesh(
        arm,
        new SphereGeometry(0.14, 10, 8),
        denimMaterial,
        { x: side * 0.39 - shoulder.x, y: 2.02 - shoulder.y, z: 0.43 },
        { x: 0.95, y: 1.1, z: 1.05 },
      );

      addMesh(arm, new SphereGeometry(0.055, 8, 6), denimMaterial, {
        x: side * 0.3 - shoulder.x,
        y: 2.02 - shoulder.y,
        z: 0.44,
      });

      return arm;
    };

    this.leftArm = createArm(-1);
    this.rightArm = createArm(1);

    const scarfWrap = addMesh(
      root,
      new TorusGeometry(0.25, 0.085, 8, 14),
      creamMaterial,
      { x: 0, y: 2.28, z: 0 },
      { x: 1.12, y: 1, z: 1.05 },
    );
    scarfWrap.rotation.x = Math.PI * 0.5;

    const scarfTail = addMesh(root, new BoxGeometry(0.14, 0.38, 0.035), creamMaterial, {
      x: 0.15,
      y: 2.04,
      z: 0.36,
    });
    scarfTail.rotation.set(0.06, 0, -0.1);

    const scarfStripe = addMesh(root, new BoxGeometry(0.145, 0.06, 0.038), denimMaterial, {
      x: 0.169,
      y: 1.891,
      z: 0.371,
    });
    scarfStripe.rotation.set(0.06, 0, -0.1);

    const head = this.headGroup;
    head.position.set(0, HEAD_CENTER_Y, 0);
    root.add(head);

    addMesh(head, new SphereGeometry(HEAD_RADIUS, 14, 10), skinMaterial, {
      x: 0,
      y: 0,
      z: 0,
    });

    for (const side of [-1, 1] as const) {
      addMesh(head, new SphereGeometry(0.07, 8, 6), skinMaterial, {
        x: side * 0.4,
        y: 2.75 - HEAD_CENTER_Y,
        z: 0.01,
      });

      addMesh(
        head,
        new SphereGeometry(0.045, 8, 6),
        faceDetailMaterial,
        { x: side * 0.145, y: 2.81 - HEAD_CENTER_Y, z: 0.382 },
        { x: 1, y: 1.15, z: 0.6 },
      );

      addMesh(
        head,
        new SphereGeometry(0.065, 8, 6),
        cheekMaterial,
        { x: side * 0.21, y: 2.7 - HEAD_CENTER_Y, z: 0.358 },
        { x: 1, y: 0.75, z: 0.45 },
      );
    }

    addMesh(head, new SphereGeometry(0.05, 8, 6), skinShadeMaterial, {
      x: 0,
      y: 2.75 - HEAD_CENTER_Y,
      z: 0.415,
    });

    const smile = addMesh(
      head,
      new TorusGeometry(0.095, 0.016, 6, 12, Math.PI),
      faceDetailMaterial,
      { x: 0, y: 2.68 - HEAD_CENTER_Y, z: 0.4 },
    );
    smile.rotation.set(0.21, 0, Math.PI);

    addMesh(
      head,
      new SphereGeometry(0.38, 14, 8),
      jacketTrimMaterial,
      { x: 0, y: 2.99 - HEAD_CENTER_Y, z: 0 },
      { x: 1.06, y: 0.68, z: 1.06 },
    );

    addMesh(head, new CylinderGeometry(0.425, 0.435, 0.12, 14), creamMaterial, {
      x: 0,
      y: 2.99 - HEAD_CENTER_Y,
      z: 0,
    });

    addMesh(head, new SphereGeometry(0.095, 10, 8), creamMaterial, {
      x: 0,
      y: 3.22 - HEAD_CENTER_Y,
      z: 0,
    });

    const headZone: CircleHitZone = {
      kind: 'head',
      shape: 'circle',
      center: { x: position.x, y: position.y + HEAD_CENTER_Y, z: position.z },
      radius: HEAD_RADIUS,
    };

    const bodyZone: BoxHitZone = {
      kind: 'body',
      shape: 'box',
      min: {
        x: position.x - BODY_HALF_WIDTH,
        y: position.y + BODY_MIN_Y,
        z: position.z - BODY_HALF_DEPTH,
      },
      max: {
        x: position.x + BODY_HALF_WIDTH,
        y: position.y + BODY_MAX_Y,
        z: position.z + BODY_HALF_DEPTH,
      },
    };

    const legsZone: BoxHitZone = {
      kind: 'legs',
      shape: 'box',
      min: {
        x: position.x - LEGS_HALF_WIDTH,
        y: position.y + LEGS_MIN_Y,
        z: position.z - LEGS_HALF_DEPTH,
      },
      max: {
        x: position.x + LEGS_HALF_WIDTH,
        y: position.y + LEGS_MAX_Y,
        z: position.z + LEGS_HALF_DEPTH,
      },
    };

    this.hitZones = [headZone, bodyZone, legsZone];
  }

  reset(): void {
    this.hitReactionRemaining = 0;
    this.throwReactionRemaining = 0;
    this.object.position.y = this.baseY;
    this.object.rotation.z = 0;
    this.visualRoot.rotation.set(0, 0, 0);
    this.visualRoot.scale.set(1, 1, 1);
    this.headGroup.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
    this.rightArm.rotation.set(0, 0, 0);
  }

  playHit(): void {
    this.hitReactionRemaining = HIT_REACTION_SECONDS;
  }

  playThrow(): void {
    this.throwReactionRemaining = THROW_REACTION_SECONDS;
  }

  update(deltaSeconds: number): void {
    const step = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
    this.hitReactionRemaining = Math.max(0, this.hitReactionRemaining - step);
    this.throwReactionRemaining = Math.max(0, this.throwReactionRemaining - step);

    const hitActive = this.hitReactionRemaining > 0;
    const throwActive = this.throwReactionRemaining > 0;
    const hitProgress = 1 - this.hitReactionRemaining / HIT_REACTION_SECONDS;
    const throwProgress = 1 - this.throwReactionRemaining / THROW_REACTION_SECONDS;

    const hitStrength = hitActive ? Math.sin(hitProgress * Math.PI) : 0;
    const throwStrength = throwActive ? Math.sin(throwProgress * Math.PI) : 0;

    this.object.position.y = this.baseY + hitStrength * 0.055;
    this.object.rotation.z = 0;

    this.visualRoot.rotation.x = throwStrength * 0.045 - hitStrength * 0.03;
    this.visualRoot.scale.set(1, 1 + throwStrength * 0.01, 1);

    const shakeDecay = hitActive ? 1 - hitProgress : 0;
    this.headGroup.rotation.x = throwStrength * 0.08;
    this.headGroup.rotation.y = Math.sin(hitProgress * Math.PI * 4) * 0.24 * shakeDecay;
    this.headGroup.rotation.z = Math.sin(hitProgress * Math.PI * 3) * 0.08 * shakeDecay;

    const windup =
      throwActive && throwProgress < 0.25
        ? -Math.sin((throwProgress / 0.25) * Math.PI) * 0.25
        : 0;
    const followThrough =
      throwActive && throwProgress >= 0.2
        ? Math.sin(((throwProgress - 0.2) / 0.8) * Math.PI) * 0.75
        : 0;
    const armSwing = windup + followThrough - hitStrength * 0.2;
    const armFlap = hitStrength * 0.35;

    this.leftArm.rotation.set(armSwing, 0, -armFlap);
    this.rightArm.rotation.set(armSwing, 0, armFlap);
  }

  getHitZones(): HitZone[] {
    return [...this.hitZones];
  }
}
