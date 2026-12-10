import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  RGBAFormat,
  RingGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from 'three';
import { SeededRandom } from '../simulation/Random';
import type { Material, Object3D } from 'three';
import type { Vec3 } from '../types';

export const HIT_EFFECT_DURATION_SECONDS = 0.45;

const PARTICLE_COUNT = 24;
const REDUCED_PARTICLE_COUNT = 8;
const CHUNK_COUNT = 8;
const PARTICLE_GRAVITY = 6.8;
const CHUNK_GRAVITY = 9.81;
const PARTICLE_DRAG = 1.5;
const PARTICLE_BASE_SIZE = 0.17;
const PARTICLE_END_SIZE = 0.24;
const REDUCED_PARTICLE_SIZE = 0.2;
const PARTICLE_START_ALPHA = 0.95;
const RING_DURATION_SECONDS = 0.35;
const RING_START_SCALE = 0.16;
const RING_END_SCALE = 0.68;
const RING_MAX_OPACITY = 0.6;
const SPRITE_SIZE = 32;
const DEFAULT_SEED = 0x51ed0a7;

const SNOW_WHITE = new Color(0xffffff);
const ICE_BLUE = new Color(0x8fd2f2);

export interface HitEffectViewOptions {
  reducedMotion?: boolean;
}

interface SnowChunk {
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly axis: Vector3;
  angle: number;
  spinSpeed: number;
  baseScale: number;
}

function createFlakeTexture(): DataTexture {
  const data = new Uint8Array(SPRITE_SIZE * SPRITE_SIZE * 4);
  const center = (SPRITE_SIZE - 1) * 0.5;
  const radius = SPRITE_SIZE * 0.5;

  for (let y = 0; y < SPRITE_SIZE; y += 1) {
    for (let x = 0; x < SPRITE_SIZE; x += 1) {
      const dx = (x - center) / radius;
      const dy = (y - center) / radius;
      const falloff = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
      const offset = (y * SPRITE_SIZE + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(255 * Math.min(1, falloff * falloff * 1.6));
    }
  }

  const texture = new DataTexture(data, SPRITE_SIZE, SPRITE_SIZE, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function isFiniteVec3(vector: Vec3): boolean {
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z);
}

export class HitEffectView {
  readonly object: Object3D;

  private readonly root = new Group();
  private readonly points: Points<BufferGeometry, PointsMaterial>;
  private readonly pointsGeometry = new BufferGeometry();
  private readonly pointsMaterial: PointsMaterial;
  private readonly flakeTexture: DataTexture;
  private readonly positionAttribute: BufferAttribute;
  private readonly colorAttribute: BufferAttribute;
  private readonly velocities = new Float32Array(PARTICLE_COUNT * 3);

  private readonly chunks: InstancedMesh<IcosahedronGeometry, MeshStandardMaterial>;
  private readonly chunkPool: SnowChunk[] = [];

  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly ringMaterial: MeshBasicMaterial;

  private readonly random = new SeededRandom(DEFAULT_SEED);
  private readonly scratchMatrix = new Matrix4();
  private readonly scratchQuaternion = new Quaternion();
  private readonly scratchScale = new Vector3();

  private reducedMotion: boolean;
  private active = false;
  private disposed = false;
  private elapsedSeconds = 0;
  private activeParticleCount = 0;

  constructor(options: HitEffectViewOptions = {}) {
    this.reducedMotion = options.reducedMotion ?? false;
    this.object = this.root;
    this.root.visible = false;

    this.positionAttribute = new BufferAttribute(new Float32Array(PARTICLE_COUNT * 3), 3);
    this.positionAttribute.setUsage(DynamicDrawUsage);
    this.colorAttribute = new BufferAttribute(new Float32Array(PARTICLE_COUNT * 4), 4);
    this.colorAttribute.setUsage(DynamicDrawUsage);
    this.pointsGeometry.setAttribute('position', this.positionAttribute);
    this.pointsGeometry.setAttribute('color', this.colorAttribute);
    this.pointsGeometry.setDrawRange(0, 0);

    this.flakeTexture = createFlakeTexture();
    this.pointsMaterial = new PointsMaterial({
      color: 0xffffff,
      map: this.flakeTexture,
      size: PARTICLE_BASE_SIZE,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
    });

    this.points = new Points(this.pointsGeometry, this.pointsMaterial);
    this.points.frustumCulled = false;
    this.root.add(this.points);

    this.chunks = new InstancedMesh(
      new IcosahedronGeometry(1, 0),
      new MeshStandardMaterial({
        color: 0xdff2fc,
        roughness: 0.55,
        metalness: 0,
        flatShading: true,
      }),
      CHUNK_COUNT,
    );
    this.chunks.instanceMatrix.setUsage(DynamicDrawUsage);
    this.chunks.frustumCulled = false;
    this.chunks.count = 0;
    this.root.add(this.chunks);

    for (let index = 0; index < CHUNK_COUNT; index += 1) {
      this.chunkPool.push({
        position: new Vector3(),
        velocity: new Vector3(),
        axis: new Vector3(0, 1, 0),
        angle: 0,
        spinSpeed: 0,
        baseScale: 0.06,
      });
    }

    this.ringMaterial = new MeshBasicMaterial({
      color: 0x9adcf7,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      side: DoubleSide,
    });
    this.ring = new Mesh(new RingGeometry(0.74, 1, 24), this.ringMaterial);
    this.ring.position.z = 0.08;
    this.ring.renderOrder = 3;
    this.ring.visible = false;
    this.root.add(this.ring);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  play(position: Vec3): void {
    if (this.disposed || !isFiniteVec3(position)) {
      return;
    }

    this.elapsedSeconds = 0;
    this.active = true;
    this.root.visible = true;
    this.root.position.set(position.x, position.y, position.z);

    const particleCount = this.reducedMotion ? REDUCED_PARTICLE_COUNT : PARTICLE_COUNT;
    this.activeParticleCount = particleCount;

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
      if (index >= particleCount) {
        this.colorAttribute.setXYZW(index, 1, 1, 1, 0);
        this.positionAttribute.setXYZ(index, 0, 0, 0);
        this.setVelocity(index, 0, 0, 0);
        continue;
      }

      const angle = (index / particleCount) * Math.PI * 2 + this.random.range(-0.25, 0.25);
      const speed = this.reducedMotion ? this.random.range(0.12, 0.3) : this.random.range(1.5, 3.4);
      const lift = this.reducedMotion ? 0.08 : 0.7;
      const jitterRadius = this.random.range(0, 0.06);

      this.positionAttribute.setXYZ(
        index,
        Math.cos(angle) * jitterRadius,
        Math.sin(angle) * jitterRadius,
        this.random.range(-0.04, 0.04),
      );
      this.setVelocity(
        index,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed + lift,
        this.reducedMotion ? 0 : this.random.range(-0.5, 0.5),
      );

      const tint = index % 5 < 2 ? ICE_BLUE : SNOW_WHITE;
      this.colorAttribute.setXYZW(index, tint.r, tint.g, tint.b, PARTICLE_START_ALPHA);
    }

    this.pointsGeometry.setDrawRange(0, particleCount);
    this.pointsMaterial.size = this.reducedMotion ? REDUCED_PARTICLE_SIZE : PARTICLE_BASE_SIZE;
    this.markParticlesDirty();

    if (this.reducedMotion) {
      this.chunks.count = 0;
    } else {
      this.chunks.count = CHUNK_COUNT;
      for (const chunk of this.chunkPool) {
        const angle = this.random.range(0, Math.PI * 2);
        const speed = this.random.range(1.8, 3.6);
        chunk.position.set(this.random.range(-0.04, 0.04), this.random.range(-0.04, 0.04), 0);
        chunk.velocity.set(
          Math.cos(angle) * speed,
          Math.sin(angle) * speed + 1.1,
          this.random.range(-0.4, 0.4),
        );
        chunk.axis
          .set(this.random.range(-1, 1), this.random.range(-1, 1), this.random.range(-1, 1))
          .normalize();
        chunk.angle = this.random.range(0, Math.PI * 2);
        chunk.spinSpeed = this.random.range(-9, 9);
        chunk.baseScale = this.random.range(0.045, 0.085);
      }
      this.updateChunks(0, 0);
    }

    this.ring.visible = true;
    this.ring.scale.setScalar(RING_START_SCALE);
    this.ringMaterial.opacity = this.reducedMotion ? RING_MAX_OPACITY * 0.7 : RING_MAX_OPACITY;
  }

  update(deltaSeconds: number): void {
    if (this.disposed || !this.active || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
      return;
    }

    this.elapsedSeconds += deltaSeconds;
    if (this.elapsedSeconds >= HIT_EFFECT_DURATION_SECONDS) {
      this.reset();
      return;
    }

    const progress = this.elapsedSeconds / HIT_EFFECT_DURATION_SECONDS;
    const gravity = this.reducedMotion ? PARTICLE_GRAVITY * 0.12 : PARTICLE_GRAVITY;
    const drag = Math.max(0, 1 - PARTICLE_DRAG * deltaSeconds);
    const alpha = PARTICLE_START_ALPHA * Math.pow(1 - progress, 1.35);

    for (let index = 0; index < this.activeParticleCount; index += 1) {
      const offset = index * 3;
      const vx = (this.velocities[offset] ?? 0) * drag;
      const vy = ((this.velocities[offset + 1] ?? 0) - gravity * deltaSeconds) * drag;
      const vz = (this.velocities[offset + 2] ?? 0) * drag;
      this.setVelocity(index, vx, vy, vz);

      this.positionAttribute.setXYZ(
        index,
        this.positionAttribute.getX(index) + vx * deltaSeconds,
        this.positionAttribute.getY(index) + vy * deltaSeconds,
        this.positionAttribute.getZ(index) + vz * deltaSeconds,
      );
      this.colorAttribute.setW(index, alpha);
    }

    this.pointsMaterial.size = this.reducedMotion
      ? REDUCED_PARTICLE_SIZE
      : PARTICLE_BASE_SIZE + (PARTICLE_END_SIZE - PARTICLE_BASE_SIZE) * progress;
    this.markParticlesDirty();

    if (!this.reducedMotion) {
      this.updateChunks(deltaSeconds, progress);
    }

    const ringProgress = Math.min(1, this.elapsedSeconds / RING_DURATION_SECONDS);
    const eased = 1 - (1 - ringProgress) * (1 - ringProgress);
    const ringScale = RING_START_SCALE + (RING_END_SCALE - RING_START_SCALE) * eased;
    this.ring.scale.setScalar(ringScale);
    this.ringMaterial.opacity =
      (this.reducedMotion ? RING_MAX_OPACITY * 0.7 : RING_MAX_OPACITY) *
      (1 - ringProgress) *
      (1 - ringProgress);
    if (ringProgress >= 1) {
      this.ring.visible = false;
    }
  }

  reset(): void {
    this.active = false;
    this.elapsedSeconds = 0;
    this.activeParticleCount = 0;
    this.root.visible = false;
    this.pointsGeometry.setDrawRange(0, 0);
    this.chunks.count = 0;
    this.ring.visible = false;
    this.ringMaterial.opacity = 0;

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
      this.positionAttribute.setXYZ(index, 0, 0, 0);
      this.colorAttribute.setXYZW(index, 1, 1, 1, 0);
      this.setVelocity(index, 0, 0, 0);
    }
    this.markParticlesDirty();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.reset();
    this.root.removeFromParent();
    this.pointsGeometry.dispose();
    this.pointsMaterial.dispose();
    this.flakeTexture.dispose();
    this.chunks.dispose();
    this.chunks.geometry.dispose();
    (this.chunks.material as Material).dispose();
    this.ring.geometry.dispose();
    this.ringMaterial.dispose();
  }

  private setVelocity(index: number, x: number, y: number, z: number): void {
    const offset = index * 3;
    this.velocities[offset] = x;
    this.velocities[offset + 1] = y;
    this.velocities[offset + 2] = z;
  }

  private markParticlesDirty(): void {
    this.positionAttribute.clearUpdateRanges();
    this.positionAttribute.addUpdateRange(0, PARTICLE_COUNT * 3);
    this.positionAttribute.needsUpdate = true;
    this.colorAttribute.clearUpdateRanges();
    this.colorAttribute.addUpdateRange(0, PARTICLE_COUNT * 4);
    this.colorAttribute.needsUpdate = true;
  }

  private updateChunks(deltaSeconds: number, progress: number): void {
    const shrink = Math.min(1, (1 - progress) * 2.2);

    for (let index = 0; index < this.chunkPool.length; index += 1) {
      const chunk = this.chunkPool[index];
      if (!chunk) {
        continue;
      }

      chunk.velocity.y -= CHUNK_GRAVITY * deltaSeconds;
      chunk.position.addScaledVector(chunk.velocity, deltaSeconds);
      chunk.angle += chunk.spinSpeed * deltaSeconds;

      this.scratchQuaternion.setFromAxisAngle(chunk.axis, chunk.angle);
      this.scratchScale.setScalar(chunk.baseScale * shrink);
      this.scratchMatrix.compose(chunk.position, this.scratchQuaternion, this.scratchScale);
      this.chunks.setMatrixAt(index, this.scratchMatrix);
    }

    this.chunks.instanceMatrix.needsUpdate = true;
  }
}
