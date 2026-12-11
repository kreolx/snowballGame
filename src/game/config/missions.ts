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
  | 'festival-town'
  | 'frozen-waterfall'
  | 'snowy-harbor'
  | 'birch-grove'
  | 'geyser-valley'
  | 'polar-night'
  | 'ice-castle'
  | 'snowy-station'
  | 'covered-bridge'
  | 'mountain-village'
  | 'old-mill'
  | 'winter-market'
  | 'candy-land'
  | 'toy-workshop'
  | 'snowman-parade'
  | 'lantern-festival'
  | 'ice-cave'
  | 'dinosaur-park'
  | 'space-observatory'
  | 'cloud-kingdom'
  | 'whale-iceberg';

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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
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
    durationSeconds: 40,
    seedOffset: 11000,
    environment: 'festival-town',
    ai: {
      minIntervalSeconds: 1.85,
      maxIntervalSeconds: 2.55,
      aimErrorMeters: 1.7,
    },
  },
  {
    id: 'frozen-waterfall',
    title: 'Ледяной водопад',
    durationSeconds: 40,
    seedOffset: 12000,
    environment: 'frozen-waterfall',
    ai: {
      minIntervalSeconds: 1.84,
      maxIntervalSeconds: 2.54,
      aimErrorMeters: 1.65,
    },
  },
  {
    id: 'snowy-harbor',
    title: 'Заснеженная гавань',
    durationSeconds: 40,
    seedOffset: 13000,
    environment: 'snowy-harbor',
    ai: {
      minIntervalSeconds: 1.83,
      maxIntervalSeconds: 2.53,
      aimErrorMeters: 1.64,
    },
  },
  {
    id: 'birch-grove',
    title: 'Берёзовая роща',
    durationSeconds: 40,
    seedOffset: 14000,
    environment: 'birch-grove',
    ai: {
      minIntervalSeconds: 1.82,
      maxIntervalSeconds: 2.52,
      aimErrorMeters: 1.63,
    },
  },
  {
    id: 'geyser-valley',
    title: 'Долина гейзеров',
    durationSeconds: 40,
    seedOffset: 15000,
    environment: 'geyser-valley',
    ai: {
      minIntervalSeconds: 1.81,
      maxIntervalSeconds: 2.51,
      aimErrorMeters: 1.62,
    },
  },
  {
    id: 'polar-night',
    title: 'Полярная ночь',
    durationSeconds: 40,
    seedOffset: 16000,
    environment: 'polar-night',
    ai: {
      minIntervalSeconds: 1.8,
      maxIntervalSeconds: 2.5,
      aimErrorMeters: 1.61,
    },
  },
  {
    id: 'ice-castle',
    title: 'Ледяной дворец',
    durationSeconds: 40,
    seedOffset: 17000,
    environment: 'ice-castle',
    ai: {
      minIntervalSeconds: 1.79,
      maxIntervalSeconds: 2.49,
      aimErrorMeters: 1.6,
    },
  },
  {
    id: 'snowy-station',
    title: 'Зимняя станция',
    durationSeconds: 40,
    seedOffset: 18000,
    environment: 'snowy-station',
    ai: {
      minIntervalSeconds: 1.78,
      maxIntervalSeconds: 2.48,
      aimErrorMeters: 1.59,
    },
  },
  {
    id: 'covered-bridge',
    title: 'Крытый мост',
    durationSeconds: 40,
    seedOffset: 19000,
    environment: 'covered-bridge',
    ai: {
      minIntervalSeconds: 1.77,
      maxIntervalSeconds: 2.47,
      aimErrorMeters: 1.58,
    },
  },
  {
    id: 'mountain-village',
    title: 'Горное селение',
    durationSeconds: 40,
    seedOffset: 20000,
    environment: 'mountain-village',
    ai: {
      minIntervalSeconds: 1.76,
      maxIntervalSeconds: 2.46,
      aimErrorMeters: 1.57,
    },
  },
  {
    id: 'old-mill',
    title: 'Старая мельница',
    durationSeconds: 40,
    seedOffset: 21000,
    environment: 'old-mill',
    ai: {
      minIntervalSeconds: 1.75,
      maxIntervalSeconds: 2.45,
      aimErrorMeters: 1.56,
    },
  },
  {
    id: 'winter-market',
    title: 'Зимняя ярмарка',
    durationSeconds: 40,
    seedOffset: 22000,
    environment: 'winter-market',
    ai: {
      minIntervalSeconds: 1.74,
      maxIntervalSeconds: 2.44,
      aimErrorMeters: 1.55,
    },
  },
  {
    id: 'candy-land',
    title: 'Страна сладостей',
    durationSeconds: 40,
    seedOffset: 23000,
    environment: 'candy-land',
    ai: {
      minIntervalSeconds: 1.73,
      maxIntervalSeconds: 2.43,
      aimErrorMeters: 1.54,
    },
  },
  {
    id: 'toy-workshop',
    title: 'Мастерская игрушек',
    durationSeconds: 40,
    seedOffset: 24000,
    environment: 'toy-workshop',
    ai: {
      minIntervalSeconds: 1.72,
      maxIntervalSeconds: 2.42,
      aimErrorMeters: 1.53,
    },
  },
  {
    id: 'snowman-parade',
    title: 'Парад снеговиков',
    durationSeconds: 40,
    seedOffset: 25000,
    environment: 'snowman-parade',
    ai: {
      minIntervalSeconds: 1.71,
      maxIntervalSeconds: 2.41,
      aimErrorMeters: 1.52,
    },
  },
  {
    id: 'lantern-festival',
    title: 'Фестиваль фонарей',
    durationSeconds: 40,
    seedOffset: 26000,
    environment: 'lantern-festival',
    ai: {
      minIntervalSeconds: 1.7,
      maxIntervalSeconds: 2.4,
      aimErrorMeters: 1.51,
    },
  },
  {
    id: 'ice-cave',
    title: 'Ледяная пещера',
    durationSeconds: 40,
    seedOffset: 27000,
    environment: 'ice-cave',
    ai: {
      minIntervalSeconds: 1.69,
      maxIntervalSeconds: 2.39,
      aimErrorMeters: 1.5,
    },
  },
  {
    id: 'dinosaur-park',
    title: 'Парк динозавров',
    durationSeconds: 40,
    seedOffset: 28000,
    environment: 'dinosaur-park',
    ai: {
      minIntervalSeconds: 1.68,
      maxIntervalSeconds: 2.38,
      aimErrorMeters: 1.49,
    },
  },
  {
    id: 'space-observatory',
    title: 'Зимняя обсерватория',
    durationSeconds: 40,
    seedOffset: 29000,
    environment: 'space-observatory',
    ai: {
      minIntervalSeconds: 1.67,
      maxIntervalSeconds: 2.37,
      aimErrorMeters: 1.48,
    },
  },
  {
    id: 'cloud-kingdom',
    title: 'Облачное королевство',
    durationSeconds: 40,
    seedOffset: 30000,
    environment: 'cloud-kingdom',
    ai: {
      minIntervalSeconds: 1.66,
      maxIntervalSeconds: 2.36,
      aimErrorMeters: 1.47,
    },
  },
  {
    id: 'whale-iceberg',
    title: 'Айсберг и кит',
    durationSeconds: 40,
    seedOffset: 31000,
    environment: 'whale-iceberg',
    ai: {
      minIntervalSeconds: 1.65,
      maxIntervalSeconds: 2.35,
      aimErrorMeters: 1.46,
    },
  },
] as const;
