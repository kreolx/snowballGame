import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../src/game/config/upgrades';
import {
  LOCAL_SAVE_KEY,
  MAX_DUEL_ID_LENGTH,
  SAVE_SCHEMA_VERSION,
  LocalStorageBackend,
  SaveRepository,
  createDefaultSaveData,
  parseSaveData,
  sanitizeSaveData,
  serializeSaveData,
} from '../src/game/progression/SaveRepository';
import type { SaveBackend, SaveData } from '../src/game/progression/SaveRepository';

function createMemoryBackend(initial: string | null = null) {
  let stored = initial;
  const writes: string[] = [];
  const backend: SaveBackend = {
    async read() {
      return stored;
    },
    async write(serialized: string) {
      stored = serialized;
      writes.push(serialized);
    },
  };
  return {
    backend,
    writes,
    getStored: () => stored,
  };
}

function createFakeStorage(initial: Record<string, string> = {}): Storage {
  const entries = new Map(Object.entries(initial));
  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries.clear();
    },
    getItem(key: string) {
      return entries.get(key) ?? null;
    },
    key(index: number) {
      return [...entries.keys()][index] ?? null;
    },
    removeItem(key: string) {
      entries.delete(key);
    },
    setItem(key: string, value: string) {
      entries.set(key, String(value));
    },
  };
}

function createValidSave(): SaveData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    revision: 7,
    missionResults: {
      'winter-yard': { bestScore: 80, bestReward: 3, plays: 4 },
      'snowy-park': { bestScore: 20, bestReward: 1, plays: 1 },
    },
    upgradeLevels: {
      power: 2,
      quickHands: 1,
    },
    rewardPoints: 5,
    lifetimeRewardPoints: 17,
    lastResolvedDuelId: 'duel-7',
    settings: { soundEnabled: false, musicEnabled: true },
  };
}

describe('SaveRepository load and save', () => {
  it('returns a safe default when no save exists yet', async () => {
    const memory = createMemoryBackend(null);
    const repository = new SaveRepository(memory.backend);

    await expect(repository.load()).resolves.toEqual(createDefaultSaveData());
    expect(memory.writes).toHaveLength(0);
  });

  it('writes a single compact JSON value and restores it on load', async () => {
    const memory = createMemoryBackend();
    const repository = new SaveRepository(memory.backend);
    const save = createValidSave();

    await repository.save(save);

    expect(memory.writes).toHaveLength(1);
    const raw = memory.getStored();
    expect(raw).not.toBeNull();
    expect(raw).toBe(JSON.stringify(save));
    expect(raw).not.toMatch(/\s/);
    expect(raw!.length).toBeLessThan(2236);

    const reloaded = await new SaveRepository(memory.backend).load();
    expect(reloaded).toEqual(save);
    expect(reloaded).not.toBe(save);
    expect(reloaded.missionResults).not.toBe(save.missionResults);
    expect(reloaded.upgradeLevels).not.toBe(save.upgradeLevels);
    expect(reloaded.settings).not.toBe(save.settings);
  });

  it('sanitizes data before writing so invalid runtime values never reach storage', async () => {
    const memory = createMemoryBackend();
    const repository = new SaveRepository(memory.backend);
    const corrupted = {
      ...createValidSave(),
      rewardPoints: -10,
      upgradeLevels: { power: 99, hacked: 3 },
    } as unknown as SaveData;

    await repository.save(corrupted);

    const stored = JSON.parse(memory.getStored()!) as SaveData;
    expect(stored.rewardPoints).toBe(0);
    expect(stored.upgradeLevels).toEqual({ power: 0 });
  });

  it('rejects load when backend read rejects instead of masking the error as default', async () => {
    const failingBackend: SaveBackend = {
      async read() {
        throw new Error('bridge unavailable');
      },
      async write() {
        throw new Error('bridge unavailable');
      },
    };
    const repository = new SaveRepository(failingBackend);

    await expect(repository.load()).rejects.toThrow('bridge unavailable');
    await expect(repository.save(createDefaultSaveData())).rejects.toThrow('bridge unavailable');
  });

  it('distinguishes missing or corrupted payloads (default) from read errors and timeouts (reject)', async () => {
    for (const payload of [null, '', '{broken-json']) {
      const repository = new SaveRepository({
        async read() {
          return payload;
        },
        async write() {},
      });
      await expect(repository.load()).resolves.toEqual(createDefaultSaveData());
    }

    const timeoutRepository = new SaveRepository({
      async read() {
        throw new Error('VK storage read timed out after 10000 ms');
      },
      async write() {},
    });
    await expect(timeoutRepository.load()).rejects.toThrow('VK storage read timed out');
  });

  it('serializes writes in order without overlapping backend calls', async () => {
    const resolvers: Array<() => void> = [];
    const started: string[] = [];
    let activeWrites = 0;
    let maxActiveWrites = 0;
    const backend: SaveBackend = {
      async read() {
        return null;
      },
      async write(serialized: string) {
        activeWrites += 1;
        maxActiveWrites = Math.max(maxActiveWrites, activeWrites);
        started.push(serialized);
        await new Promise<void>((resolve) => {
          resolvers.push(() => {
            activeWrites -= 1;
            resolve();
          });
        });
      },
    };
    const repository = new SaveRepository(backend);
    const first = { ...createDefaultSaveData(), revision: 1 };
    const second = { ...createDefaultSaveData(), revision: 2 };

    const firstSave = repository.save(first);
    const secondSave = repository.save(second);
    await Promise.resolve();

    expect(started).toEqual([JSON.stringify(first)]);
    expect(maxActiveWrites).toBe(1);

    resolvers.shift()!();
    await firstSave;
    await Promise.resolve();

    expect(started).toEqual([JSON.stringify(first), JSON.stringify(second)]);
    expect(maxActiveWrites).toBe(1);

    resolvers.shift()!();
    await secondSave;
    expect(maxActiveWrites).toBe(1);
  });

  it('continues queued writes after a previous write failure', async () => {
    const attempted: string[] = [];
    let failNext = true;
    const backend: SaveBackend = {
      async read() {
        return null;
      },
      async write(serialized: string) {
        attempted.push(serialized);
        if (failNext) {
          failNext = false;
          throw new Error('quota exceeded');
        }
      },
    };
    const repository = new SaveRepository(backend);
    const first = { ...createDefaultSaveData(), revision: 1 };
    const second = { ...createDefaultSaveData(), revision: 2 };

    const firstSave = repository.save(first);
    const secondSave = repository.save(second);

    await expect(firstSave).rejects.toThrow('quota exceeded');
    await expect(secondSave).resolves.toBeUndefined();
    expect(attempted).toEqual([JSON.stringify(first), JSON.stringify(second)]);
  });
});

describe('SaveData validation and sanitizing', () => {
  it.each(['', '   ', '{', 'not-json', 'null', '[]', '[1,2]', '42', '"text"', 'true'])(
    'returns default for empty or corrupted payload %j',
    (payload) => {
      expect(parseSaveData(payload)).toEqual(createDefaultSaveData());
    },
  );

  it.each([
    ['missing version', { revision: 3, rewardPoints: 10 }],
    ['older version', { schemaVersion: 0, rewardPoints: 10 }],
    ['newer version', { schemaVersion: 2, rewardPoints: 10 }],
    ['string version', { schemaVersion: '1', rewardPoints: 10 }],
    ['null version', { schemaVersion: null, rewardPoints: 10 }],
  ])('returns default for unsupported schemaVersion (%s)', (_label, payload) => {
    expect(sanitizeSaveData(payload)).toEqual(createDefaultSaveData());
  });

  it('filters unknown mission and upgrade IDs while keeping known entries', () => {
    const sanitized = sanitizeSaveData({
      schemaVersion: 1,
      missionResults: {
        'winter-yard': { bestScore: 60, bestReward: 3, plays: 2 },
        'removed-mission': { bestScore: 999, bestReward: 3, plays: 99 },
      },
      upgradeLevels: {
        power: 3,
        thermosCocoa: 2,
        removedUpgrade: 3,
      },
      rewardPoints: 4,
      lifetimeRewardPoints: 12,
    });

    expect(sanitized.missionResults).toEqual({
      'winter-yard': { bestScore: 60, bestReward: 3, plays: 2 },
    });
    expect(sanitized.upgradeLevels).toEqual({ power: 3, thermosCocoa: 2 });
  });

  it('keeps levels for all ten catalog upgrades and drops unknown or out-of-range entries', () => {
    const allMaxed = Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, 3]));

    const sanitized = sanitizeSaveData({
      schemaVersion: 1,
      upgradeLevels: {
        ...allMaxed,
        hacked: 2,
        power: 42,
        quickHands: -3,
      },
    });

    expect(UPGRADES).toHaveLength(10);
    expect(sanitized.upgradeLevels).toEqual({ ...allMaxed, power: 0, quickHands: 0 });
  });

  it('ignores prototype-polluting keys in records', () => {
    const payload = JSON.parse(
      '{"schemaVersion":1,"missionResults":{"__proto__":{"plays":5}},"upgradeLevels":{"__proto__":3,"constructor":2}}',
    ) as unknown;
    const sanitized = sanitizeSaveData(payload);

    expect(sanitized.missionResults).toEqual({});
    expect(sanitized.upgradeLevels).toEqual({});
    expect(({} as Record<string, unknown>).plays).toBeUndefined();
  });

  it('resets negative, fractional, unsafe and wrong-typed counters to zero', () => {
    const invalidNumbers = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '10', true, null, {}, []];

    for (const bad of invalidNumbers) {
      const sanitized = sanitizeSaveData({
        schemaVersion: 1,
        revision: bad,
        rewardPoints: bad,
        lifetimeRewardPoints: bad,
        missionResults: {
          'winter-yard': { bestScore: bad, bestReward: bad, plays: bad },
        },
        upgradeLevels: { power: bad },
      });

      expect(sanitized.revision).toBe(0);
      expect(sanitized.rewardPoints).toBe(0);
      expect(sanitized.lifetimeRewardPoints).toBe(0);
      expect(sanitized.missionResults['winter-yard']).toEqual({
        bestScore: 0,
        bestReward: 0,
        plays: 0,
      });
      expect(sanitized.upgradeLevels.power).toBe(0);
    }
  });

  it('enforces bestReward 0..3 and upgrade level 0..maxLevel bounds', () => {
    for (const badReward of [-1, 4, 1.5, '2', null]) {
      const sanitized = sanitizeSaveData({
        schemaVersion: 1,
        missionResults: { 'winter-yard': { bestScore: 30, bestReward: badReward, plays: 1 } },
      });
      expect(sanitized.missionResults['winter-yard']?.bestReward).toBe(0);
    }

    for (const badLevel of [-1, 4, 1.5, '2', null]) {
      const sanitized = sanitizeSaveData({
        schemaVersion: 1,
        upgradeLevels: { power: badLevel },
      });
      expect(sanitized.upgradeLevels.power).toBe(0);
    }

    const maxed = sanitizeSaveData({
      schemaVersion: 1,
      upgradeLevels: { power: 3, quickHands: 0 },
    });
    expect(maxed.upgradeLevels).toEqual({ power: 3, quickHands: 0 });
  });

  it('sanitizes malformed nested containers, duel id and settings independently', () => {
    const sanitized = sanitizeSaveData({
      schemaVersion: 1,
      revision: 3,
      rewardPoints: 8,
      missionResults: [],
      upgradeLevels: 'none',
      lastResolvedDuelId: 12345,
      settings: { soundEnabled: 'no', musicEnabled: false },
    });

    expect(sanitized).toEqual({
      schemaVersion: 1,
      revision: 3,
      missionResults: {},
      upgradeLevels: {},
      rewardPoints: 8,
      lifetimeRewardPoints: 0,
      lastResolvedDuelId: null,
      settings: { soundEnabled: true, musicEnabled: false },
    });

    expect(sanitizeSaveData({ schemaVersion: 1, missionResults: { 'winter-yard': 5 } }).missionResults).toEqual({});
    expect(sanitizeSaveData({ schemaVersion: 1, lastResolvedDuelId: '' }).lastResolvedDuelId).toBeNull();
    expect(
      sanitizeSaveData({ schemaVersion: 1, lastResolvedDuelId: 'x'.repeat(MAX_DUEL_ID_LENGTH + 1) })
        .lastResolvedDuelId,
    ).toBeNull();
    expect(
      sanitizeSaveData({ schemaVersion: 1, lastResolvedDuelId: 'x'.repeat(MAX_DUEL_ID_LENGTH) })
        .lastResolvedDuelId,
    ).toHaveLength(MAX_DUEL_ID_LENGTH);
  });

  it('keeps maximal valid saves well below the VK Storage value limit', () => {
    const maxSave: SaveData = {
      schemaVersion: 1,
      revision: Number.MAX_SAFE_INTEGER,
      missionResults: {
        'winter-yard': { bestScore: Number.MAX_SAFE_INTEGER, bestReward: 3, plays: Number.MAX_SAFE_INTEGER },
        'snowy-park': { bestScore: Number.MAX_SAFE_INTEGER, bestReward: 3, plays: Number.MAX_SAFE_INTEGER },
        'school-yard': { bestScore: Number.MAX_SAFE_INTEGER, bestReward: 3, plays: Number.MAX_SAFE_INTEGER },
      },
      upgradeLevels: Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, 3])),
      rewardPoints: Number.MAX_SAFE_INTEGER,
      lifetimeRewardPoints: Number.MAX_SAFE_INTEGER,
      lastResolvedDuelId: 'd'.repeat(MAX_DUEL_ID_LENGTH),
      settings: { soundEnabled: true, musicEnabled: true },
    };

    expect(serializeSaveData(maxSave).length).toBeLessThan(2236);
  });
});

describe('LocalStorageBackend', () => {
  it('reads and writes under the snowball-fight.save key', async () => {
    const storage = createFakeStorage();
    const backend = new LocalStorageBackend(LOCAL_SAVE_KEY, storage);
    const repository = new SaveRepository(backend);

    expect(LOCAL_SAVE_KEY).toBe('snowball-fight.save');
    await expect(repository.load()).resolves.toEqual(createDefaultSaveData());

    const save = createValidSave();
    await repository.save(save);

    expect(storage.getItem('snowball-fight.save')).toBe(JSON.stringify(save));
    await expect(new SaveRepository(backend).load()).resolves.toEqual(save);
  });

  it('returns null on read and rejects on write when storage is unavailable', async () => {
    const backend = new LocalStorageBackend(LOCAL_SAVE_KEY, null);

    await expect(backend.read()).resolves.toBeNull();
    await expect(backend.write('{}')).rejects.toThrow('Local storage is unavailable');
  });

  it('propagates storage access errors so repository handles them explicitly', async () => {
    const blockedStorage = createFakeStorage();
    blockedStorage.getItem = () => {
      throw new Error('SecurityError');
    };
    blockedStorage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const repository = new SaveRepository(new LocalStorageBackend(LOCAL_SAVE_KEY, blockedStorage));

    await expect(repository.load()).rejects.toThrow('SecurityError');
    await expect(repository.save(createDefaultSaveData())).rejects.toThrow('QuotaExceededError');
  });
});
