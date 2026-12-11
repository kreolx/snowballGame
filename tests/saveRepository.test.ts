import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../src/game/config/missions';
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
import { VK_STORAGE_MAX_VALUE_LENGTH } from '../src/platform/VkStorageBackend';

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

function getMissionIndex(missionId: string): number {
  const index = MISSIONS.findIndex((mission) => mission.id === missionId);
  if (index < 0) {
    throw new Error(`Unknown mission in test: ${missionId}`);
  }
  return index;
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

  it('writes a single compact v2 JSON value with mission tuples and restores it on load', async () => {
    const memory = createMemoryBackend();
    const repository = new SaveRepository(memory.backend);
    const save = createValidSave();

    await repository.save(save);

    expect(memory.writes).toHaveLength(1);
    const raw = memory.getStored();
    expect(raw).not.toBeNull();
    const expectedPayload = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 7,
      missionResults: [
        [getMissionIndex('winter-yard'), 80, 3, 4],
        [getMissionIndex('snowy-park'), 20, 1, 1],
      ],
      upgradeLevels: { power: 2, quickHands: 1 },
      rewardPoints: 5,
      lifetimeRewardPoints: 17,
      lastResolvedDuelId: 'duel-7',
      settings: { soundEnabled: false, musicEnabled: true },
    };
    expect(raw).toBe(JSON.stringify(expectedPayload));
    expect(raw).not.toMatch(/\s/);
    expect(raw!.length).toBeLessThan(VK_STORAGE_MAX_VALUE_LENGTH);

    const reloaded = await new SaveRepository(memory.backend).load();
    expect(reloaded).toEqual(save);
    expect(reloaded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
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
      missionResults: {
        ...createValidSave().missionResults,
        'snowy-park': { bestScore: -5, bestReward: 9, plays: 1.5 },
        'unknown-mission': { bestScore: 100, bestReward: 3, plays: 3 },
      },
      upgradeLevels: { power: 99, hacked: 3 },
    } as unknown as SaveData;

    await repository.save(corrupted);

    const stored = JSON.parse(memory.getStored()!) as Record<string, unknown>;
    expect(stored.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(stored.rewardPoints).toBe(0);
    expect(stored.upgradeLevels).toEqual({ power: 0 });
    expect(stored.missionResults).toEqual([
      [getMissionIndex('winter-yard'), 80, 3, 4],
      [getMissionIndex('snowy-park'), 0, 0, 0],
    ]);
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

    expect(started).toEqual([serializeSaveData(first)]);
    expect(JSON.parse(started[0]!)).toMatchObject({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 1,
      missionResults: [],
    });
    expect(maxActiveWrites).toBe(1);

    resolvers.shift()!();
    await firstSave;
    await Promise.resolve();

    expect(started).toEqual([serializeSaveData(first), serializeSaveData(second)]);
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
    expect(attempted).toEqual([serializeSaveData(first), serializeSaveData(second)]);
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
    ['newer version', { schemaVersion: 3, rewardPoints: 10 }],
    ['far future version', { schemaVersion: 99, rewardPoints: 10 }],
    ['negative version', { schemaVersion: -1, rewardPoints: 10 }],
    ['fractional version', { schemaVersion: 1.5, rewardPoints: 10 }],
    ['string current version', { schemaVersion: '2', rewardPoints: 10 }],
    ['string legacy version', { schemaVersion: '1', rewardPoints: 10 }],
    ['null version', { schemaVersion: null, rewardPoints: 10 }],
  ])('returns default for unsupported schemaVersion (%s)', (_label, payload) => {
    expect(sanitizeSaveData(payload)).toEqual(createDefaultSaveData());
    expect(parseSaveData(JSON.stringify(payload))).toEqual(createDefaultSaveData());
  });

  it('migrates legacy v1 saves through load, save and parse round-trip', async () => {
    const legacyPayload = {
      schemaVersion: 1,
      revision: 7,
      missionResults: {
        'winter-yard': { bestScore: 80, bestReward: 3, plays: 4 },
        'snowy-park': { bestScore: -10, bestReward: 7, plays: 'many' },
        'removed-mission': { bestScore: 999, bestReward: 3, plays: 99 },
      },
      upgradeLevels: { power: 2, quickHands: 99, removedUpgrade: 1 },
      rewardPoints: 5,
      lifetimeRewardPoints: 17,
      lastResolvedDuelId: 'duel-7',
      settings: { soundEnabled: false, musicEnabled: true },
    };
    const memory = createMemoryBackend(JSON.stringify(legacyPayload));

    const migrated = await new SaveRepository(memory.backend).load();
    const expected: SaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 7,
      missionResults: {
        'winter-yard': { bestScore: 80, bestReward: 3, plays: 4 },
        'snowy-park': { bestScore: 0, bestReward: 0, plays: 0 },
      },
      upgradeLevels: { power: 2, quickHands: 0 },
      rewardPoints: 5,
      lifetimeRewardPoints: 17,
      lastResolvedDuelId: 'duel-7',
      settings: { soundEnabled: false, musicEnabled: true },
    };
    expect(migrated).toEqual(expected);

    await new SaveRepository(memory.backend).save(migrated);

    const stored = memory.getStored()!;
    expect(JSON.parse(stored)).toEqual({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 7,
      missionResults: [
        [getMissionIndex('winter-yard'), 80, 3, 4],
        [getMissionIndex('snowy-park'), 0, 0, 0],
      ],
      upgradeLevels: { power: 2, quickHands: 0 },
      rewardPoints: 5,
      lifetimeRewardPoints: 17,
      lastResolvedDuelId: 'duel-7',
      settings: { soundEnabled: false, musicEnabled: true },
    });
    expect(parseSaveData(stored)).toEqual(expected);
    await expect(new SaveRepository(memory.backend).load()).resolves.toEqual(expected);
  });

  it('serializes in-memory v1 data directly to v2 and skips missing mission results', () => {
    const legacySave: SaveData = {
      ...createValidSave(),
      schemaVersion: 1,
      missionResults: {
        'snowy-park': { bestScore: 20, bestReward: 1, plays: 1 },
        'winter-yard': { bestScore: 80, bestReward: 3, plays: 4 },
      },
    };

    const serialized = serializeSaveData(legacySave);
    const parsed = JSON.parse(serialized) as { schemaVersion: number; missionResults: unknown[] };

    expect(parsed.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(parsed.missionResults).toEqual([
      [getMissionIndex('winter-yard'), 80, 3, 4],
      [getMissionIndex('snowy-park'), 20, 1, 1],
    ]);
    expect(parsed.missionResults).toHaveLength(2);
    expect(parseSaveData(serialized)).toEqual(createValidSave());
  });

  it('filters unknown mission and upgrade IDs from v1 while keeping known entries', () => {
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

    expect(sanitized.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(sanitized.missionResults).toEqual({
      'winter-yard': { bestScore: 60, bestReward: 3, plays: 2 },
    });
    expect(sanitized.upgradeLevels).toEqual({ power: 3, thermosCocoa: 2 });
  });

  it.each<[string, unknown]>([
    ['numeric-keyed object instead of array', { 0: { bestScore: 80, bestReward: 3, plays: 4 } }],
    ['unknown mission record', { 'removed-mission': { bestScore: 80, bestReward: 3, plays: 4 } }],
    ['malformed record entry', { 'winter-yard': [80, 3, 4] }],
    ['null', null],
    ['number', 42],
    ['string', 'bad'],
    ['flat numbers', [0, 80, 3, 4]],
    ['null entry', [null]],
    ['object entry', [{ missionIndex: 0, bestScore: 80, bestReward: 3, plays: 4 }]],
    ['short tuple', [[getMissionIndex('winter-yard'), 80, 3]]],
    ['long tuple', [[getMissionIndex('winter-yard'), 80, 3, 4, 99]]],
    ['negative index', [[-1, 80, 3, 4]]],
    ['out-of-range index', [[MISSIONS.length, 80, 3, 4]]],
    ['unsafe index', [[Number.MAX_SAFE_INTEGER + 1, 80, 3, 4]]],
    ['fractional index', [[0.5, 80, 3, 4]]],
    ['NaN index', [[Number.NaN, 80, 3, 4]]],
    ['string index', [['0', 80, 3, 4]]],
    ['null index', [[null, 80, 3, 4]]],
    ['object index', [[{}, 80, 3, 4]]],
    ['proto string index', [['__proto__', 80, 3, 4]]],
  ])('drops malformed v2 missionResults (%s) without discarding other fields', (_label, missionResults) => {
    const sanitized = sanitizeSaveData({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 3,
      rewardPoints: 8,
      missionResults,
    });

    expect(sanitized.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(sanitized.missionResults).toEqual({});
    expect(sanitized.revision).toBe(3);
    expect(sanitized.rewardPoints).toBe(8);
  });

  it('keeps valid v2 tuples while skipping malformed neighbours', () => {
    const winterIndex = getMissionIndex('winter-yard');
    const snowyParkIndex = getMissionIndex('snowy-park');

    const sanitized = sanitizeSaveData({
      schemaVersion: SAVE_SCHEMA_VERSION,
      missionResults: [
        null,
        [MISSIONS.length, 999, 3, 99],
        [snowyParkIndex, 20, 1, 1],
        'broken',
        [winterIndex, 60, 3, 2],
      ],
    });

    expect(sanitized.missionResults).toEqual({
      'snowy-park': { bestScore: 20, bestReward: 1, plays: 1 },
      'winter-yard': { bestScore: 60, bestReward: 3, plays: 2 },
    });
  });

  it('handles duplicate and out-of-order v2 mission tuples deterministically', () => {
    const winterIndex = getMissionIndex('winter-yard');
    const snowyParkIndex = getMissionIndex('snowy-park');
    const payload = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      missionResults: [
        [snowyParkIndex, 20, 1, 1],
        [winterIndex, 80, 3, 4],
        [winterIndex, 120, 2, 5],
      ],
    };

    const sanitized = sanitizeSaveData(payload);
    expect(sanitized.missionResults).toEqual({
      'winter-yard': { bestScore: 120, bestReward: 2, plays: 5 },
      'snowy-park': { bestScore: 20, bestReward: 1, plays: 1 },
    });

    const reserialized = JSON.parse(serializeSaveData(sanitized)) as { missionResults: unknown };
    expect(reserialized.missionResults).toEqual([
      [winterIndex, 120, 2, 5],
      [snowyParkIndex, 20, 1, 1],
    ]);
  });

  it('rejects v2 tuples declared as v1', () => {
    expect(
      sanitizeSaveData({
        schemaVersion: 1,
        missionResults: [[getMissionIndex('winter-yard'), 80, 3, 4]],
      }).missionResults,
    ).toEqual({});
  });

  it('sanitizes normalized in-memory v2 records idempotently', () => {
    const winterIndex = getMissionIndex('winter-yard');
    const fromWire = sanitizeSaveData({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 4,
      missionResults: [
        [winterIndex, 80, 3, 4],
        [winterIndex, 999, 0, 1],
        [MISSIONS.length, 10, 1, 1],
      ],
      rewardPoints: 6,
    });

    expect(fromWire.missionResults).toEqual({
      'winter-yard': { bestScore: 999, bestReward: 0, plays: 1 },
    });
    expect(sanitizeSaveData(fromWire)).toEqual(fromWire);
    expect(sanitizeSaveData(createValidSave())).toEqual(createValidSave());
  });

  it('keeps levels for all ten catalog upgrades and drops unknown or out-of-range entries', () => {
    const allMaxed = Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, upgrade.maxLevel]));

    const sanitized = sanitizeSaveData({
      schemaVersion: SAVE_SCHEMA_VERSION,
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

  it('ignores prototype-polluting keys in v1 and v2 payloads and serialized saves', () => {
    const v1Payload = JSON.parse(
      '{"schemaVersion":1,"missionResults":{"__proto__":{"plays":5},"constructor":{"plays":6}},"upgradeLevels":{"__proto__":3,"constructor":2}}',
    ) as unknown;
    const v1Sanitized = sanitizeSaveData(v1Payload);
    expect(v1Sanitized.missionResults).toEqual({});
    expect(v1Sanitized.upgradeLevels).toEqual({});

    const v2Payload = JSON.parse(
      '{"schemaVersion":2,"missionResults":[["__proto__",80,3,4],[0,80,3,4]],"upgradeLevels":{"__proto__":3,"constructor":2}}',
    ) as unknown;
    const v2Sanitized = sanitizeSaveData(v2Payload);
    expect(v2Sanitized.missionResults).toEqual({
      'winter-yard': { bestScore: 80, bestReward: 3, plays: 4 },
    });
    expect(v2Sanitized.upgradeLevels).toEqual({});

    const pollutedSave = {
      ...createDefaultSaveData(),
      missionResults: JSON.parse(
        '{"__proto__":{"bestScore":1,"bestReward":3,"plays":5},"constructor":{"bestScore":1,"bestReward":3,"plays":6}}',
      ) as SaveData['missionResults'],
      upgradeLevels: JSON.parse('{"__proto__":3,"constructor":2}') as SaveData['upgradeLevels'],
    };
    const parsedSerialized = JSON.parse(serializeSaveData(pollutedSave)) as Record<string, unknown>;
    expect(parsedSerialized.missionResults).toEqual([]);
    expect(parsedSerialized.upgradeLevels).toEqual({});

    expect(({} as Record<string, unknown>).plays).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it.each([1, SAVE_SCHEMA_VERSION])(
    'resets negative, fractional, unsafe and wrong-typed counters to zero (schema v%i)',
    (schemaVersion) => {
      const invalidNumbers = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '10', true, null, {}, []];
      const winterIndex = getMissionIndex('winter-yard');

      for (const bad of invalidNumbers) {
        const sanitized = sanitizeSaveData({
          schemaVersion,
          revision: bad,
          rewardPoints: bad,
          lifetimeRewardPoints: bad,
          missionResults:
            schemaVersion === 1
              ? { 'winter-yard': { bestScore: bad, bestReward: bad, plays: bad } }
              : [[winterIndex, bad, bad, bad]],
          upgradeLevels: { power: bad },
        });

        expect(sanitized.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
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
    },
  );

  it.each([1, SAVE_SCHEMA_VERSION])(
    'enforces bestReward 0..3 and upgrade level 0..maxLevel bounds (schema v%i)',
    (schemaVersion) => {
      const winterIndex = getMissionIndex('winter-yard');

      for (const badReward of [-1, 4, 1.5, '2', null]) {
        const sanitized = sanitizeSaveData({
          schemaVersion,
          missionResults:
            schemaVersion === 1
              ? { 'winter-yard': { bestScore: 30, bestReward: badReward, plays: 1 } }
              : [[winterIndex, 30, badReward, 1]],
        });
        expect(sanitized.missionResults['winter-yard']?.bestReward).toBe(0);
      }

      for (const badLevel of [-1, 4, 1.5, '2', null]) {
        const sanitized = sanitizeSaveData({
          schemaVersion,
          upgradeLevels: { power: badLevel },
        });
        expect(sanitized.upgradeLevels.power).toBe(0);
      }

      const maxed = sanitizeSaveData({
        schemaVersion,
        upgradeLevels: { power: 3, quickHands: 0 },
      });
      expect(maxed.upgradeLevels).toEqual({ power: 3, quickHands: 0 });
    },
  );

  it('sanitizes malformed nested containers, duel id and settings independently', () => {
    const sanitized = sanitizeSaveData({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 3,
      rewardPoints: 8,
      missionResults: {},
      upgradeLevels: 'none',
      lastResolvedDuelId: 12345,
      settings: { soundEnabled: 'no', musicEnabled: false },
    });

    expect(sanitized).toEqual({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 3,
      missionResults: {},
      upgradeLevels: {},
      rewardPoints: 8,
      lifetimeRewardPoints: 0,
      lastResolvedDuelId: null,
      settings: { soundEnabled: true, musicEnabled: false },
    });

    expect(sanitizeSaveData({ schemaVersion: 1, missionResults: [] }).missionResults).toEqual({});
    expect(sanitizeSaveData({ schemaVersion: 1, missionResults: { 'winter-yard': 5 } }).missionResults).toEqual({});
    expect(sanitizeSaveData({ schemaVersion: SAVE_SCHEMA_VERSION, missionResults: [5] }).missionResults).toEqual({});
    expect(sanitizeSaveData({ schemaVersion: SAVE_SCHEMA_VERSION, lastResolvedDuelId: '' }).lastResolvedDuelId).toBeNull();
    expect(
      sanitizeSaveData({ schemaVersion: SAVE_SCHEMA_VERSION, lastResolvedDuelId: 'x'.repeat(MAX_DUEL_ID_LENGTH + 1) })
        .lastResolvedDuelId,
    ).toBeNull();
    expect(
      sanitizeSaveData({ schemaVersion: SAVE_SCHEMA_VERSION, lastResolvedDuelId: 'x'.repeat(MAX_DUEL_ID_LENGTH) })
        .lastResolvedDuelId,
    ).toHaveLength(MAX_DUEL_ID_LENGTH);
  });

  it('keeps maximal valid saves with every current mission below the VK Storage value limit', () => {
    const maxSave: SaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: Number.MAX_SAFE_INTEGER,
      missionResults: Object.fromEntries(
        MISSIONS.map((mission) => [
          mission.id,
          { bestScore: Number.MAX_SAFE_INTEGER, bestReward: 3 as const, plays: Number.MAX_SAFE_INTEGER },
        ]),
      ),
      upgradeLevels: Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, upgrade.maxLevel])),
      rewardPoints: Number.MAX_SAFE_INTEGER,
      lifetimeRewardPoints: Number.MAX_SAFE_INTEGER,
      lastResolvedDuelId: 'd'.repeat(MAX_DUEL_ID_LENGTH),
      settings: { soundEnabled: true, musicEnabled: true },
    };

    const serialized = serializeSaveData(maxSave);
    const parsed = JSON.parse(serialized) as {
      schemaVersion: number;
      missionResults: unknown[];
      lastResolvedDuelId: string;
    };

    expect(parsed.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(parsed.missionResults).toHaveLength(MISSIONS.length);
    expect(parsed.lastResolvedDuelId).toHaveLength(MAX_DUEL_ID_LENGTH);
    expect(serialized.length).toBeLessThan(VK_STORAGE_MAX_VALUE_LENGTH);
    expect(parseSaveData(serialized)).toEqual(maxSave);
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

    expect(storage.getItem('snowball-fight.save')).toBe(serializeSaveData(save));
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
