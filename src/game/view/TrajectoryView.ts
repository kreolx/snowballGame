import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Points,
  PointsMaterial,
  SRGBColorSpace,
} from 'three';
import { PALETTE } from '../palette';
import type { Vec3 } from '../types';

const INITIAL_CAPACITY = 128;
const SPRITE_SIZE = 32;
const MAX_POINT_SIZE = 14;
const CORE_POINT_SIZE = 10;

function createDotTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas context is unavailable for the trajectory dot');
  }

  const center = SPRITE_SIZE * 0.5;
  context.fillStyle = new Color(PALETTE.warmRed).getStyle();
  context.beginPath();
  context.arc(center, center, MAX_POINT_SIZE, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = '#ffffff';
  context.beginPath();
  context.arc(center, center, CORE_POINT_SIZE, 0, Math.PI * 2);
  context.fill();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export class TrajectoryView {
  readonly object: Points<BufferGeometry, PointsMaterial>;

  private readonly geometry: BufferGeometry;
  private positionAttribute: BufferAttribute;
  private capacity = INITIAL_CAPACITY;

  constructor() {
    this.geometry = new BufferGeometry();
    this.positionAttribute = new BufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.positionAttribute.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positionAttribute);
    this.geometry.setDrawRange(0, 0);

    const material = new PointsMaterial({
      color: 0xffffff,
      map: createDotTexture(),
      size: 0.2,
      sizeAttenuation: true,
      transparent: true,
      alphaTest: 0.2,
      depthWrite: false,
    });

    this.object = new Points(this.geometry, material);
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  setPoints(points: readonly Vec3[]): void {
    if (points.length === 0) {
      this.geometry.setDrawRange(0, 0);
      this.object.visible = false;
      return;
    }

    if (points.length > this.capacity) {
      this.growCapacity(points.length);
    }

    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      if (!point) {
        continue;
      }
      this.positionAttribute.setXYZ(index, point.x, point.y, point.z);
    }

    this.positionAttribute.clearUpdateRanges();
    this.positionAttribute.addUpdateRange(0, points.length * 3);
    this.positionAttribute.needsUpdate = true;
    this.geometry.setDrawRange(0, points.length);
    this.object.visible = true;
  }

  setVisible(visible: boolean): void {
    this.object.visible = visible && this.geometry.drawRange.count > 0;
  }

  private growCapacity(required: number): void {
    const nextCapacity = Math.max(required, Math.ceil(this.capacity * 1.5));
    const nextAttribute = new BufferAttribute(new Float32Array(nextCapacity * 3), 3);
    nextAttribute.setUsage(DynamicDrawUsage);
    nextAttribute.copyArray(this.positionAttribute.array);
    this.capacity = nextCapacity;
    this.positionAttribute = nextAttribute;
    this.geometry.setAttribute('position', nextAttribute);
  }
}
