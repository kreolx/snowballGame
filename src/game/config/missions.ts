export interface MissionAiTuning {
  minIntervalSeconds: number;
  maxIntervalSeconds: number;
  aimErrorMeters: number;
}

export type MissionEnvironmentId =
  | 'winter-yard'
  | 'snowy-park'
  | 'school-yard'
  | 'forest-clearing'
  | 'frozen-lake'
  | 'mountain-trail'
  | 'holiday-tree'
  | 'snow-fortress'
  | 'village-street'
  | 'northern-lights'
  | 'ice-canyon'
  | 'festival-town';

export interface MissionDefinition {
  id: string;
  title: string;
  durationSeconds: number;
  seedOffset: number;
  environment: MissionEnvironmentId;
  ai: MissionAiTuning;
}

export const MISSIONS: readonly MissionDefinition[] = [
  {
    id: 'winter-yard',
    title: 'Зимняя площадка',
    durationSeconds: 15,
    seedOffset: 0,
    environment: 'winter-yard',
    ai: {
      minIntervalSeconds: 2.4,
      maxIntervalSeconds: 3.2,
      aimErrorMeters: 2.75,
    },
  },
  {
    id: 'snowy-park',
    title: 'Снежный парк',
    durationSeconds: 15,
    seedOffset: 1000,
    environment: 'snowy-park',
    ai: {
      minIntervalSeconds: 2.3,
      maxIntervalSeconds: 3,
      aimErrorMeters: 2.5,
    },
  },
  {
    id: 'school-yard',
    title: 'Школьный двор',
    durationSeconds: 15,
    seedOffset: 2000,
    environment: 'school-yard',
    ai: {
      minIntervalSeconds: 2.2,
      maxIntervalSeconds: 2.9,
      aimErrorMeters: 2.35,
    },
  },
  {
    id: 'forest-clearing',
    title: 'Лесная поляна',
    durationSeconds: 15,
    seedOffset: 3000,
    environment: 'forest-clearing',
    ai: {
      minIntervalSeconds: 2.2,
      maxIntervalSeconds: 3,
      aimErrorMeters: 2.4,
    },
  },
  {
    id: 'frozen-lake',
    title: 'Замёрзшее озеро',
    durationSeconds: 15,
    seedOffset: 4000,
    environment: 'frozen-lake',
    ai: {
      minIntervalSeconds: 2.15,
      maxIntervalSeconds: 2.95,
      aimErrorMeters: 2.3,
    },
  },
  {
    id: 'mountain-trail',
    title: 'Горная тропа',
    durationSeconds: 15,
    seedOffset: 5000,
    environment: 'mountain-trail',
    ai: {
      minIntervalSeconds: 2.1,
      maxIntervalSeconds: 2.9,
      aimErrorMeters: 2.2,
    },
  },
  {
    id: 'holiday-tree',
    title: 'Новогодняя ёлка',
    durationSeconds: 15,
    seedOffset: 6000,
    environment: 'holiday-tree',
    ai: {
      minIntervalSeconds: 2.05,
      maxIntervalSeconds: 2.85,
      aimErrorMeters: 2.1,
    },
  },
  {
    id: 'snow-fortress',
    title: 'Снежная крепость',
    durationSeconds: 15,
    seedOffset: 7000,
    environment: 'snow-fortress',
    ai: {
      minIntervalSeconds: 2,
      maxIntervalSeconds: 2.8,
      aimErrorMeters: 2,
    },
  },
  {
    id: 'village-street',
    title: 'Деревенская улица',
    durationSeconds: 15,
    seedOffset: 8000,
    environment: 'village-street',
    ai: {
      minIntervalSeconds: 2,
      maxIntervalSeconds: 2.75,
      aimErrorMeters: 1.95,
    },
  },
  {
    id: 'northern-lights',
    title: 'Северное сияние',
    durationSeconds: 15,
    seedOffset: 9000,
    environment: 'northern-lights',
    ai: {
      minIntervalSeconds: 1.95,
      maxIntervalSeconds: 2.7,
      aimErrorMeters: 1.9,
    },
  },
  {
    id: 'ice-canyon',
    title: 'Ледяной каньон',
    durationSeconds: 15,
    seedOffset: 10000,
    environment: 'ice-canyon',
    ai: {
      minIntervalSeconds: 1.9,
      maxIntervalSeconds: 2.65,
      aimErrorMeters: 1.8,
    },
  },
  {
    id: 'festival-town',
    title: 'Праздничный город',
    durationSeconds: 15,
    seedOffset: 11000,
    environment: 'festival-town',
    ai: {
      minIntervalSeconds: 1.85,
      maxIntervalSeconds: 2.55,
      aimErrorMeters: 1.7,
    },
  },
] as const;
