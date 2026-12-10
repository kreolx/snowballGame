export const MAX_DEVICE_PIXEL_RATIO = 2;

export interface CanvasViewport {
  width: number;
  height: number;
  pixelRatio: number;
}

export function getCanvasViewport(
  width: number,
  height: number,
  devicePixelRatio = 1,
): CanvasViewport {
  return {
    width: Math.max(1, Math.round(Number.isFinite(width) ? width : 1)),
    height: Math.max(1, Math.round(Number.isFinite(height) ? height : 1)),
    pixelRatio: Math.min(
      MAX_DEVICE_PIXEL_RATIO,
      Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1),
    ),
  };
}
