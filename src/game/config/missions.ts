export interface MissionAiTuning {
  minIntervalSeconds: number;
  maxIntervalSeconds: number;
  aimErrorMeters: number;
}

export interface MissionDefinition {
  id: string;
  title: string;
  durationSeconds: number;
  seedOffset: number;
  ai: MissionAiTuning;
}

export const MISSIONS: readonly MissionDefinition[] = [
  {
    id: 'winter-yard',
    title: 'Зимняя площадка',
    durationSeconds: 75,
    seedOffset: 0,
    ai: {
      minIntervalSeconds: 2.4,
      maxIntervalSeconds: 3.2,
      aimErrorMeters: 2.75,
    },
  },
  {
    id: 'snowy-park',
    title: 'Снежный парк',
    durationSeconds: 75,
    seedOffset: 1000,
    ai: {
      minIntervalSeconds: 2.3,
      maxIntervalSeconds: 3,
      aimErrorMeters: 2.5,
    },
  },
  {
    id: 'school-yard',
    title: 'Школьный двор',
    durationSeconds: 90,
    seedOffset: 2000,
    ai: {
      minIntervalSeconds: 2.2,
      maxIntervalSeconds: 2.9,
      aimErrorMeters: 2.35,
    },
  },
] as const;
