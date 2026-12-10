export type AudioAssetKind = 'music' | 'laugh' | 'footsteps' | 'click' | 'hit';
export type AmbientAssetKind = Extract<AudioAssetKind, 'laugh' | 'footsteps'>;
export type SfxAssetKind = Extract<AudioAssetKind, 'click' | 'hit'>;

export interface AudioIntervalRange {
  readonly minSeconds: number;
  readonly maxSeconds: number;
}

export interface AudioConfig {
  readonly assets: Readonly<Record<AudioAssetKind, string>>;
  readonly mix: Readonly<Record<AudioAssetKind, number>>;
  readonly ambientIntervals: Readonly<Record<AmbientAssetKind, AudioIntervalRange>>;
  readonly randomSeed: number;
}

export const AUDIO_ASSET_KINDS: readonly AudioAssetKind[] = [
  'music',
  'laugh',
  'footsteps',
  'click',
  'hit',
];

export const AUDIO_CONFIG: AudioConfig = {
  assets: {
    music: new URL('../../../sounds/фоноваямузыка.ogg', import.meta.url).href,
    laugh: new URL('../../../sounds/детскийсмех.ogg', import.meta.url).href,
    footsteps: new URL('../../../sounds/фоновые шаги.ogg', import.meta.url).href,
    click: new URL('../../../sounds/клик.ogg', import.meta.url).href,
    hit: new URL('../../../sounds/попадание.ogg', import.meta.url).href,
  },
  mix: {
    music: 0.16,
    laugh: 0.22,
    footsteps: 0.12,
    click: 0.25,
    hit: 0.35,
  },
  ambientIntervals: {
    laugh: { minSeconds: 12, maxSeconds: 20 },
    footsteps: { minSeconds: 7, maxSeconds: 12 },
  },
  randomSeed: 0x5eeda11d,
};
