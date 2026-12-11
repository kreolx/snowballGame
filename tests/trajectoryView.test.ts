import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasTexture, Color, LinearFilter, Points, SRGBColorSpace } from 'three';
import { TrajectoryView } from '../src/game/view/TrajectoryView';
import type { Vec3 } from '../src/game/types';

interface ArcFill {
  readonly fillStyle: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly startAngle: number;
  readonly endAngle: number;
}

class FakeCanvasContext2D {
  fillStyle: string | CanvasGradient | CanvasPattern = '#000000';
  readonly fills: ArcFill[] = [];
  private currentArc: Omit<ArcFill, 'fillStyle'> | null = null;

  beginPath(): void {
    this.currentArc = null;
  }

  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void {
    this.currentArc = { x, y, radius, startAngle, endAngle };
  }

  fill(): void {
    if (!this.currentArc || typeof this.fillStyle !== 'string') {
      throw new Error('Expected fill() with an active arc and a solid CSS color');
    }
    this.fills.push({ fillStyle: this.fillStyle, ...this.currentArc });
  }
}

class FakeCanvas {
  width = 0;
  height = 0;
  readonly context = new FakeCanvasContext2D();

  getContext(contextId: string): FakeCanvasContext2D | null {
    return contextId === '2d' ? this.context : null;
  }
}

function installFakeDocument(): { canvases: FakeCanvas[] } {
  const canvases: FakeCanvas[] = [];
  vi.stubGlobal('document', {
    createElement(tagName: string): FakeCanvas {
      if (tagName !== 'canvas') {
        throw new Error(`Unexpected element: ${tagName}`);
      }
      const canvas = new FakeCanvas();
      canvases.push(canvas);
      return canvas;
    },
  });
  return { canvases };
}

describe('TrajectoryView', () => {
  let canvases: FakeCanvas[];

  beforeEach(() => {
    ({ canvases } = installFakeDocument());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws a single solid bright red circle without a white rim or mipmap blurring', () => {
    const view = new TrajectoryView();
    const texture = view.object.material.map;

    expect(texture).toBeInstanceOf(CanvasTexture);
    expect(texture?.colorSpace).toBe(SRGBColorSpace);
    expect(texture?.generateMipmaps).toBe(false);
    expect(texture?.minFilter).toBe(LinearFilter);
    expect(texture?.magFilter).toBe(LinearFilter);
    expect(canvases).toHaveLength(1);

    const canvas = canvases[0];
    if (!canvas) {
      throw new Error('Trajectory dot canvas was not created');
    }
    expect(canvas.width).toBe(32);
    expect(canvas.height).toBe(32);
    expect(texture?.image).toBe(canvas);

    const { fills } = canvas.context;
    expect(fills).toHaveLength(1);

    const dot = fills[0];
    if (!dot) {
      throw new Error('Expected a single dot fill');
    }
    expect(dot.fillStyle).toBe(new Color(0xff2626).getStyle());
    expect(dot.x).toBe(16);
    expect(dot.y).toBe(16);
    expect(dot.radius).toBe(14);
    expect(dot.startAngle).toBe(0);
    expect(dot.endAngle).toBe(Math.PI * 2);
  });

  it('uses a readable mobile point size while preserving material settings and single Points draw', () => {
    const view = new TrajectoryView();
    const { material, geometry } = view.object;

    expect(view.object).toBeInstanceOf(Points);
    expect(material.size).toBeCloseTo(0.42, 5);
    expect(material.size).toBeGreaterThanOrEqual(0.38);
    expect(material.size).toBeLessThanOrEqual(0.45);
    expect(material.sizeAttenuation).toBe(true);
    expect(material.transparent).toBe(true);
    expect(material.alphaTest).toBeCloseTo(0.2, 5);
    expect(material.depthWrite).toBe(false);
    expect(material.color.getHex()).toBe(0xffffff);
    expect(geometry.getAttribute('position').itemSize).toBe(3);
  });

  it('keeps empty, growing and visibility behavior intact', () => {
    const view = new TrajectoryView();
    const { geometry } = view.object;

    expect(view.object.visible).toBe(false);
    expect(geometry.drawRange.count).toBe(0);

    view.setVisible(true);
    expect(view.object.visible).toBe(false);

    view.setPoints([
      { x: 1, y: 2, z: 3 },
      { x: 4, y: 5, z: 6 },
    ]);
    expect(view.object.visible).toBe(true);
    expect(geometry.drawRange.count).toBe(2);

    view.setVisible(false);
    expect(view.object.visible).toBe(false);
    view.setVisible(true);
    expect(view.object.visible).toBe(true);

    const grown: Vec3[] = Array.from({ length: 200 }, (_, index) => ({
      x: index * 0.1,
      y: 2 + index * 0.05,
      z: -index * 0.02,
    }));
    view.setPoints(grown);

    const attribute = geometry.getAttribute('position');
    expect(geometry.drawRange.count).toBe(200);
    expect(attribute.count).toBeGreaterThanOrEqual(200);
    for (const index of [0, 127, 128, 199]) {
      const point = grown[index];
      if (!point) {
        throw new Error(`Missing point at index ${index}`);
      }
      expect(attribute.getX(index)).toBeCloseTo(point.x, 5);
      expect(attribute.getY(index)).toBeCloseTo(point.y, 5);
      expect(attribute.getZ(index)).toBeCloseTo(point.z, 5);
    }

    view.setPoints([]);
    expect(geometry.drawRange.count).toBe(0);
    expect(view.object.visible).toBe(false);
    view.setVisible(true);
    expect(view.object.visible).toBe(false);
  });
});
