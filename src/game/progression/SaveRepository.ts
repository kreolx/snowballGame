import { MISSIONS } from '../config/missions';
import { UPGRADES } from '../config/upgrades';
import type { UpgradeDefinition } from '../config/upgrades';
import { isRewardPoints } from './Rewards';
import type { RewardPoints } from './Rewards';

export const SAVE_SCHEMA_VERSION = 1;
export const LOCAL_SAVE_KEY = 'snowball-fight.save';
export const MAX_DUEL_ID_LENGTH = 128;

export interface SaveBackend {
  read(): Promise<string | null>;
  write(serialized: string): Promise<void>;
}

export interface MissionResultSave {
  bestScore: number;
  bestReward: RewardPoints;
  plays: number;
}

export interface SaveSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
}

export interface SaveData {
  schemaVersion: number;
  revision: number;
  missionResults: Record<string, MissionResultSave>;
  upgradeLevels: Record<string, number>;
  rewardPoints: number;
  lifetimeRewardPoints: number;
  lastResolvedDuelId: string | null;
  settings: SaveSettings;
}

const MISSION_IDS: ReadonlySet<string> = new Set(MISSIONS.map((mission) => mission.id));
const UPGRADE_BY_ID: ReadonlyMap<string, UpgradeDefinition> = new Map(
  UPGRADES.map((upgrade) => [upgrade.id, upgrade]),
);
const DEFAULT_SETTINGS: SaveSettings = {
  soundEnabled: true,
  musicEnabled: true,
};

export function createDefaultSaveData(): SaveData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    revision: 0,
    missionResults: {},
    upgradeLevels: {},
    rewardPoints: 0,
    lifetimeRewardPoints: 0,
    lastResolvedDuelId: null,
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function cloneSaveData(data: SaveData): SaveData {
  const missionResults: Record<string, MissionResultSave> = {};
  for (const [missionId, result] of Object.entries(data.missionResults)) {
    missionResults[missionId] = { ...result };
  }

  return {
    schemaVersion: data.schemaVersion,
    revision: data.revision,
    missionResults,
    upgradeLevels: { ...data.upgradeLevels },
    rewardPoints: data.rewardPoints,
    lifetimeRewardPoints: data.lifetimeRewardPoints,
    lastResolvedDuelId: data.lastResolvedDuelId,
    settings: { ...data.settings },
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function readUpgradeLevel(value: unknown, maxLevel: number): number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= maxLevel
    ? value
    : 0;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function sanitizeSaveData(value: unknown): SaveData {
  if (!isPlainRecord(value) || value.schemaVersion !== SAVE_SCHEMA_VERSION) {
    return createDefaultSaveData();
  }

  const missionResults: Record<string, MissionResultSave> = {};
  if (isPlainRecord(value.missionResults)) {
    for (const [missionId, entry] of Object.entries(value.missionResults)) {
      if (!MISSION_IDS.has(missionId) || !isPlainRecord(entry)) {
        continue;
      }
      missionResults[missionId] = {
        bestScore: readNonNegativeInt(entry.bestScore),
        bestReward: isRewardPoints(entry.bestReward) ? entry.bestReward : 0,
        plays: readNonNegativeInt(entry.plays),
      };
    }
  }

  const upgradeLevels: Record<string, number> = {};
  if (isPlainRecord(value.upgradeLevels)) {
    for (const [upgradeId, level] of Object.entries(value.upgradeLevels)) {
      const definition = UPGRADE_BY_ID.get(upgradeId);
      if (!definition) {
        continue;
      }
      upgradeLevels[upgradeId] = readUpgradeLevel(level, definition.maxLevel);
    }
  }

  const rawSettings = isPlainRecord(value.settings) ? value.settings : {};
  const lastResolvedDuelId =
    typeof value.lastResolvedDuelId === 'string' &&
    value.lastResolvedDuelId.length > 0 &&
    value.lastResolvedDuelId.length <= MAX_DUEL_ID_LENGTH
      ? value.lastResolvedDuelId
      : null;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    revision: readNonNegativeInt(value.revision),
    missionResults,
    upgradeLevels,
    rewardPoints: readNonNegativeInt(value.rewardPoints),
    lifetimeRewardPoints: readNonNegativeInt(value.lifetimeRewardPoints),
    lastResolvedDuelId,
    settings: {
      soundEnabled: readBoolean(rawSettings.soundEnabled, DEFAULT_SETTINGS.soundEnabled),
      musicEnabled: readBoolean(rawSettings.musicEnabled, DEFAULT_SETTINGS.musicEnabled),
    },
  };
}

export function parseSaveData(serialized: string | null): SaveData {
  if (typeof serialized !== 'string' || serialized.trim().length === 0) {
    return createDefaultSaveData();
  }

  try {
    return sanitizeSaveData(JSON.parse(serialized));
  } catch {
    return createDefaultSaveData();
  }
}

export function serializeSaveData(data: SaveData): string {
  return JSON.stringify(sanitizeSaveData(data));
}

export function getDefaultLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export class LocalStorageBackend implements SaveBackend {
  constructor(
    private readonly key: string = LOCAL_SAVE_KEY,
    private readonly storage: Storage | null = getDefaultLocalStorage(),
  ) {}

  async read(): Promise<string | null> {
    if (!this.storage) {
      return null;
    }
    return this.storage.getItem(this.key);
  }

  async write(serialized: string): Promise<void> {
    if (!this.storage) {
      throw new Error('Local storage is unavailable');
    }
    this.storage.setItem(this.key, serialized);
  }
}

export class SaveRepository {
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly backend: SaveBackend) {}

  async load(): Promise<SaveData> {
    const serialized = await this.backend.read();
    return parseSaveData(serialized);
  }

  save(data: SaveData): Promise<void> {
    const serialized = serializeSaveData(data);
    const write = this.writeQueue.then(() => this.backend.write(serialized));
    this.writeQueue = write.catch(() => undefined);
    return write;
  }
}
