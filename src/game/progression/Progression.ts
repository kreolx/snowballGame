import { MISSIONS } from '../config/missions';
import { UPGRADES } from '../config/upgrades';
import type { UpgradeId } from '../config/upgrades';
import type { MissionViewModel, UpgradeViewModel } from '../uiTypes';
import { calculateRewardPoints } from './Rewards';
import type { RewardPoints } from './Rewards';
import {
  LOCAL_SAVE_KEY,
  LocalStorageBackend,
  MAX_DUEL_ID_LENGTH,
  SaveRepository,
  cloneSaveData,
  createDefaultSaveData,
  sanitizeSaveData,
} from './SaveRepository';
import type { SaveBackend, SaveData } from './SaveRepository';

export interface CompleteDuelInput {
  duelId: string;
  missionId: string;
  playerScore: number;
  aiScore: number;
}

export interface CompleteDuelResult {
  reward: RewardPoints;
  applied: boolean;
  persisted: boolean;
  balance: number;
}

export type PurchaseFailureReason = 'insufficient' | 'max' | 'unknown' | 'load-failed';

export type PurchaseResult =
  | {
      ok: true;
      reason: null;
      persisted: boolean;
      balance: number;
      level: number;
    }
  | {
      ok: false;
      reason: PurchaseFailureReason;
      persisted: boolean;
      balance: number;
      level: number;
    };

const MISSION_IDS: ReadonlySet<string> = new Set(MISSIONS.map((mission) => mission.id));

function isValidScore(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isValidDuelId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= MAX_DUEL_ID_LENGTH
  );
}

export class Progression {
  private data: SaveData;
  private persistedRevision: number;
  private lastWriteFailed = false;
  private loadFailed: boolean;
  private readQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly repository: SaveRepository,
    initialData: SaveData = createDefaultSaveData(),
    loadFailed = false,
  ) {
    this.data = cloneSaveData(sanitizeSaveData(initialData));
    this.persistedRevision = this.data.revision;
    this.loadFailed = loadFailed;
  }

  static async create(repository: SaveRepository): Promise<Progression> {
    try {
      const data = await repository.load();
      return new Progression(repository, data, false);
    } catch {
      return new Progression(repository, createDefaultSaveData(), true);
    }
  }

  getSnapshot(): SaveData {
    return cloneSaveData(this.data);
  }

  hasLoadFailure(): boolean {
    return this.loadFailed;
  }

  hasUnsavedChanges(): boolean {
    return this.loadFailed || this.lastWriteFailed || this.persistedRevision < this.data.revision;
  }

  retryLoad(): Promise<boolean> {
    const attempt = this.readQueue.then(() => this.performRetryLoad());
    this.readQueue = attempt.then(
      () => undefined,
      () => undefined,
    );
    return attempt;
  }

  async retrySave(): Promise<boolean> {
    if (this.loadFailed) {
      return false;
    }
    return this.persist(this.getSnapshot());
  }

  async setAudioEnabled(enabled: boolean): Promise<boolean> {
    if (this.loadFailed) {
      return false;
    }

    if (
      this.data.settings.soundEnabled === enabled &&
      this.data.settings.musicEnabled === enabled
    ) {
      return !this.hasUnsavedChanges();
    }

    this.data.settings.soundEnabled = enabled;
    this.data.settings.musicEnabled = enabled;
    this.data.revision = Math.min(Number.MAX_SAFE_INTEGER, this.data.revision + 1);

    return this.persist(this.getSnapshot());
  }

  isMissionUnlocked(missionId: string): boolean {
    const index = MISSIONS.findIndex((mission) => mission.id === missionId);
    if (index < 0) {
      return false;
    }
    if (index === 0) {
      return true;
    }

    const previousMission = MISSIONS[index - 1];
    if (!previousMission) {
      return false;
    }
    return (this.data.missionResults[previousMission.id]?.plays ?? 0) > 0;
  }

  getMissionViews(): MissionViewModel[] {
    return MISSIONS.map((mission) => {
      const result = this.data.missionResults[mission.id];
      return {
        id: mission.id,
        title: mission.title,
        durationSeconds: mission.durationSeconds,
        unlocked: this.isMissionUnlocked(mission.id),
        bestScore: result?.bestScore ?? 0,
        bestReward: result?.bestReward ?? 0,
        plays: result?.plays ?? 0,
      };
    });
  }

  getUpgradeViews(): UpgradeViewModel[] {
    return UPGRADES.map((upgrade) => {
      const level = this.data.upgradeLevels[upgrade.id] ?? 0;
      const cost = level < upgrade.maxLevel ? (upgrade.costs[level] ?? null) : null;
      return {
        id: upgrade.id,
        title: upgrade.title,
        description: upgrade.description,
        level,
        maxLevel: upgrade.maxLevel,
        cost,
        affordable: cost !== null && cost > 0 && this.data.rewardPoints >= cost,
      };
    });
  }

  async completeDuel(input: CompleteDuelInput): Promise<CompleteDuelResult> {
    if (this.loadFailed) {
      return {
        reward: 0,
        applied: false,
        persisted: false,
        balance: this.data.rewardPoints,
      };
    }

    if (!input || typeof input !== 'object') {
      return {
        reward: 0,
        applied: false,
        persisted: !this.hasUnsavedChanges(),
        balance: this.data.rewardPoints,
      };
    }

    const { duelId, missionId, playerScore, aiScore } = input;
    if (
      !isValidDuelId(duelId) ||
      !MISSION_IDS.has(missionId) ||
      !isValidScore(playerScore) ||
      !isValidScore(aiScore) ||
      this.data.lastResolvedDuelId === duelId
    ) {
      return {
        reward: 0,
        applied: false,
        persisted: !this.hasUnsavedChanges(),
        balance: this.data.rewardPoints,
      };
    }

    const reward = calculateRewardPoints(playerScore, aiScore);
    const previous = this.data.missionResults[missionId] ?? {
      bestScore: 0,
      bestReward: 0,
      plays: 0,
    };

    this.data.missionResults[missionId] = {
      bestScore: Math.max(previous.bestScore, playerScore),
      bestReward: reward > previous.bestReward ? reward : previous.bestReward,
      plays: Math.min(Number.MAX_SAFE_INTEGER, previous.plays + 1),
    };
    this.data.rewardPoints = Math.min(
      Number.MAX_SAFE_INTEGER,
      this.data.rewardPoints + reward,
    );
    this.data.lifetimeRewardPoints = Math.min(
      Number.MAX_SAFE_INTEGER,
      this.data.lifetimeRewardPoints + reward,
    );
    this.data.lastResolvedDuelId = duelId;
    this.data.revision = Math.min(Number.MAX_SAFE_INTEGER, this.data.revision + 1);
    const balance = this.data.rewardPoints;
    const snapshot = this.getSnapshot();

    const persisted = await this.persist(snapshot);
    return {
      reward,
      applied: true,
      persisted,
      balance,
    };
  }

  async purchase(upgradeId: UpgradeId): Promise<PurchaseResult> {
    if (this.loadFailed) {
      const blockedDefinition = UPGRADES.find((upgrade) => upgrade.id === upgradeId);
      return {
        ok: false,
        reason: 'load-failed',
        persisted: false,
        balance: this.data.rewardPoints,
        level: blockedDefinition ? (this.data.upgradeLevels[blockedDefinition.id] ?? 0) : 0,
      };
    }

    const definition = UPGRADES.find((upgrade) => upgrade.id === upgradeId);
    if (!definition) {
      return {
        ok: false,
        reason: 'unknown',
        persisted: !this.hasUnsavedChanges(),
        balance: this.data.rewardPoints,
        level: 0,
      };
    }

    const level = this.data.upgradeLevels[definition.id] ?? 0;
    const cost = level < definition.maxLevel ? definition.costs[level] : undefined;
    if (level >= definition.maxLevel || typeof cost !== 'number' || !Number.isSafeInteger(cost) || cost <= 0) {
      return {
        ok: false,
        reason: 'max',
        persisted: !this.hasUnsavedChanges(),
        balance: this.data.rewardPoints,
        level,
      };
    }

    if (this.data.rewardPoints < cost) {
      return {
        ok: false,
        reason: 'insufficient',
        persisted: !this.hasUnsavedChanges(),
        balance: this.data.rewardPoints,
        level,
      };
    }

    this.data.rewardPoints -= cost;
    this.data.upgradeLevels[definition.id] = level + 1;
    this.data.revision = Math.min(Number.MAX_SAFE_INTEGER, this.data.revision + 1);
    const balance = this.data.rewardPoints;
    const nextLevel = level + 1;
    const snapshot = this.getSnapshot();

    const persisted = await this.persist(snapshot);
    return {
      ok: true,
      reason: null,
      persisted,
      balance,
      level: nextLevel,
    };
  }

  private async performRetryLoad(): Promise<boolean> {
    if (!this.loadFailed && this.hasUnsavedChanges()) {
      return this.retrySave();
    }

    const revisionBeforeLoad = this.data.revision;
    let loaded: SaveData;
    try {
      loaded = await this.repository.load();
    } catch {
      return false;
    }

    if (this.loadFailed || this.data.revision === revisionBeforeLoad) {
      this.data = cloneSaveData(sanitizeSaveData(loaded));
      this.persistedRevision = this.data.revision;
      this.lastWriteFailed = false;
      this.loadFailed = false;
      return true;
    }

    return this.retrySave();
  }

  private async persist(snapshot: SaveData): Promise<boolean> {
    if (this.loadFailed) {
      return false;
    }

    try {
      await this.repository.save(snapshot);
      this.persistedRevision = Math.max(this.persistedRevision, snapshot.revision);
      this.lastWriteFailed = false;
      return true;
    } catch {
      this.lastWriteFailed = true;
      return false;
    }
  }
}

export function createProgression(backend: SaveBackend): Promise<Progression> {
  return Progression.create(new SaveRepository(backend));
}

export function createLocalProgression(storage?: Storage | null): Promise<Progression> {
  const backend =
    storage === undefined
      ? new LocalStorageBackend(LOCAL_SAVE_KEY)
      : new LocalStorageBackend(LOCAL_SAVE_KEY, storage);
  return createProgression(backend);
}
