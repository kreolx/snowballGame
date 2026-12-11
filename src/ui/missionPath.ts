export interface MissionPathPoint {
  readonly x: number;
  readonly y: number;
}

export interface MissionPathLayout {
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly path: string;
  readonly points: readonly MissionPathPoint[];
}

// Редактируемые параметры раскладки тропы.
const PATH_WIDTH = 360;
const NODE_DIAMETER = 64;
const STAR_AREA_BELOW_NODE = 32;
// Вертикальный шаг между миссиями. Тропа рендерится с масштабом contentWidth/360
// (на 320px viewport контент ≈ 276px, масштаб ≈ 0.77), поэтому шаг берётся с запасом
// над стеком узла (кнопка 56 + отступ 4 + звёзды 20 = 80): 120 * 0.77 ≈ 92.
const SEGMENT_HEIGHT = 120;
const TOP_MARGIN = 64;
const BOTTOM_MARGIN = NODE_DIAMETER / 2 + STAR_AREA_BELOW_NODE + 24;
const CENTER_X = PATH_WIDTH / 2;
const AMPLITUDE_X = 105;
const SINE_PERIODS = 2;

function normalizeCount(count: number): number {
  const n = Math.floor(Number(count));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

// Catmull-Rom -> cubic Bezier: каждый сегмент проходит через точки p1 -> p2.
function buildSmoothPath(points: readonly MissionPathPoint[]): string {
  if (points.length === 0) {
    return '';
  }
  if (points.length === 1) {
    return `M ${points[0]!.x} ${points[0]!.y}`;
  }
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const c1x = round1(p1.x + (p2.x - p0.x) / 6);
    const c1y = round1(p1.y + (p2.y - p0.y) / 6);
    const c2x = round1(p2.x - (p3.x - p1.x) / 6);
    const c2y = round1(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return d;
}

export function createMissionPath(count: number): MissionPathLayout {
  const n = normalizeCount(count);
  const height = TOP_MARGIN + Math.max(0, n - 1) * SEGMENT_HEIGHT + BOTTOM_MARGIN;

  const points: MissionPathPoint[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = n > 1 ? i / (n - 1) : 0;
    const x = Math.round(CENTER_X + AMPLITUDE_X * Math.sin(SINE_PERIODS * 2 * Math.PI * t));
    const y = n === 1 ? Math.round(height / 2) : Math.round(height - BOTTOM_MARGIN - i * SEGMENT_HEIGHT);
    points.push({ x, y });
  }

  return {
    width: PATH_WIDTH,
    height,
    viewBox: `0 0 ${PATH_WIDTH} ${height}`,
    path: buildSmoothPath(points),
    points,
  };
}
