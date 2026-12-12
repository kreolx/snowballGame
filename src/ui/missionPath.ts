export interface MissionPathPoint {
  readonly x: number;
  readonly y: number;
}

export interface MissionPathOptions {
  readonly width?: number;
  readonly height?: number;
}

export interface MissionPathLayout {
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly path: string;
  readonly points: readonly MissionPathPoint[];
}

// Редактируемые параметры раскладки тропы.
const DEFAULT_WIDTH = 360;
const HORIZONTAL_MARGIN = 40;
const VERTICAL_MARGIN = 48;
const MIN_ROW_GAP = 88;
const MIN_COLUMN_GAP = 72;
// Должен оставаться синхронизирован с desktop-точкой @media (min-width: 600px) в duel.css.
const WIDE_BREAKPOINT = 600;
const WIDE_MIN_COLUMNS = 4;
const MOBILE_COLUMNS = 2;
// Минимальная ширина, при которой две колонки ещё держат MIN_COLUMN_GAP.
// Уже этого порога тропа уходит в одну центрированную колонку, а ширина
// не ужимается ниже фактической, чтобы узкий контейнер не сжимал узлы.
const MIN_TWO_COLUMN_WIDTH = HORIZONTAL_MARGIN * 2 + MIN_COLUMN_GAP;

function normalizeCount(count: number): number {
  const n = Math.floor(Number(count));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeWidth(width: number | undefined): number {
  if (width === undefined) {
    return DEFAULT_WIDTH;
  }
  const value = Number(width);
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_WIDTH;
  }
  return Math.max(1, Math.round(value));
}

function normalizeHeight(height: number | undefined): number | undefined {
  if (height === undefined) {
    return undefined;
  }
  const value = Number(height);
  if (!Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return value;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// Число колонок: уже MIN_TWO_COLUMN_WIDTH — одна центрированная колонка;
// мобильная тропа — фиксированные 2 колонки; wide — минимум 4,
// с ростом колонок до тех пор, пока ряды помещаются в заданную высоту с gap >= MIN_ROW_GAP.
// Колонки ограничены доступной шириной с gap >= MIN_COLUMN_GAP.
function resolveColumns(count: number, width: number, height: number | undefined): number {
  if (width < MIN_TWO_COLUMN_WIDTH) {
    return 1;
  }
  if (width < WIDE_BREAKPOINT) {
    return Math.min(MOBILE_COLUMNS, count);
  }

  const maxColumnsByWidth = Math.max(
    1,
    Math.floor((width - HORIZONTAL_MARGIN * 2) / MIN_COLUMN_GAP) + 1,
  );
  let columns = Math.min(WIDE_MIN_COLUMNS, count);

  if (height !== undefined) {
    const maxRowsByHeight =
      Math.floor((height - VERTICAL_MARGIN * 2) / MIN_ROW_GAP) + 1;
    const columnsForHeight = Math.ceil(count / Math.max(1, maxRowsByHeight));
    columns = Math.max(columns, columnsForHeight);
  }

  return Math.min(columns, count, maxColumnsByWidth);
}

// Catmull-Rom -> cubic Bezier: каждый сегмент проходит через точки p1 -> p2.
// Контрольные точки зажимаются в viewBox, чтобы линия не вылезала за карту.
function buildSmoothPath(
  points: readonly MissionPathPoint[],
  width: number,
  height: number,
): string {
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
    const c1x = round1(clamp(p1.x + (p2.x - p0.x) / 6, 0, width));
    const c1y = round1(clamp(p1.y + (p2.y - p0.y) / 6, 0, height));
    const c2x = round1(clamp(p2.x - (p3.x - p1.x) / 6, 0, width));
    const c2y = round1(clamp(p2.y - (p3.y - p1.y) / 6, 0, height));
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return d;
}

export function createMissionPath(count: number, options: MissionPathOptions = {}): MissionPathLayout {
  const n = normalizeCount(count);
  const width = normalizeWidth(options.width);
  const preferredHeight = normalizeHeight(options.height);

  if (n === 0) {
    const height = VERTICAL_MARGIN * 2;
    return {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      path: '',
      points: [],
    };
  }

  const columns = resolveColumns(n, width, preferredHeight);
  const rows = Math.ceil(n / columns);
  const naturalHeight = VERTICAL_MARGIN * 2 + Math.max(0, rows - 1) * MIN_ROW_GAP;
  // Если высоты контейнера хватает — используем её и растягиваем ряды равномерно,
  // иначе тропа естественно растёт, и остаётся вертикальная прокрутка.
  const height =
    preferredHeight !== undefined && preferredHeight >= naturalHeight
      ? preferredHeight
      : naturalHeight;
  const rowGap = rows > 1 ? (height - VERTICAL_MARGIN * 2) / (rows - 1) : 0;
  const columnGap = columns > 1 ? (width - HORIZONTAL_MARGIN * 2) / (columns - 1) : 0;

  const points: MissionPathPoint[] = [];
  for (let i = 0; i < n; i += 1) {
    const row = Math.floor(i / columns);
    let column = i % columns;
    if (row % 2 === 1) {
      column = columns - 1 - column;
    }
    const x =
      columns > 1
        ? Math.round(HORIZONTAL_MARGIN + column * columnGap)
        : Math.round(width / 2);
    const y = rows > 1 ? Math.round(height - VERTICAL_MARGIN - row * rowGap) : Math.round(height / 2);
    points.push({ x, y });
  }

  return {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    path: buildSmoothPath(points, width, height),
    points,
  };
}
