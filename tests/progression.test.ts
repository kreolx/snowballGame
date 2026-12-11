import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../src/game/config/missions';
import { UPGRADES, getPlayerModifiers } from '../src/game/config/upgrades';
import type { UpgradeId } from '../src/game/config/upgrades';
import { Progression, createLocalProgression } from '../src/game/progression/Progression';
import {
  LOCAL_SAVE_KEY,
  SAVE_SCHEMA_VERSION,
  SaveRepository,
  createDefaultSaveData,
  sanitizeSaveData,
  serializeSaveData,
} from '../src/game/progression/SaveRepository';
import type { SaveBackend } from '../src/game/progression/SaveRepository';

function createMemoryBackend(initial: string | null = null) {
  let stored = initial;
  const writes: string[] = [];
  let failWrites = false;
  let failReads = false;

  const backend: SaveBackend = {
    async read() {
      if (failReads) {
        throw new Error('read failed');
      }
      return stored;
    },
    async write(serialized: string) {
      if (failWrites) {
        throw new Error('write failed');
      }
      stored = serialized;
      writes.push(serialized);
    },
  };

  return {
    backend,
    writes,
    getStored: () => stored,
    setFailWrites: (value: boolean) => {
      failWrites = value;
    },
    setFailReads: (value: boolean) => {
      failReads = value;
    },
  };
}

async function createTestProgression(initial: string | null = null) {
  const memory = createMemoryBackend(initial);
  const progression = await Progression.create(new SaveRepository(memory.backend));
  return { progression, memory };
}

async function earnPoints(progression: Progression, total: number): Promise<void> {
  let remaining = total;
  let index = 0;
  while (remaining > 0) {
    const reward = Math.min(3, remaining);
    const diff = reward === 3 ? 60 : reward === 2 ? 30 : 0;
    await progression.completeDuel({
      duelId: `earn-${index++}`,
      missionId: 'winter-yard',
      playerScore: diff,
      aiScore: 0,
    });
    remaining -= reward;
  }
}

const NEW_UPGRADE_IDS = UPGRADES.map((upgrade) => upgrade.id).filter(
  (id) => id !== 'power' && id !== 'quickHands' && id !== 'trajectory',
);

describe('Progression initial state and views', () => {
  it('unlocks only the first mission and exposes catalog view models', async () => {
    const { progression } = await createTestProgression();

    expect(progression.getMissionViews()).toEqual(
      MISSIONS.map((mission, index) => ({
        id: mission.id,
        title: mission.title,
        durationSeconds: mission.durationSeconds,
        unlocked: index === 0,
        bestScore: 0,
        bestReward: 0,
        plays: 0,
      })),
    );
    expect(progression.getUpgradeViews()).toEqual(
      UPGRADES.map((upgrade) => ({
        id: upgrade.id,
        title: upgrade.title,
        description: upgrade.description,
        level: 0,
        maxLevel: upgrade.maxLevel,
        cost: upgrade.costs[0] ?? null,
        affordable: false,
      })),
    );
    expect(progression.isMissionUnlocked('unknown')).toBe(false);
  });

  it('returns defensive snapshot copies that cannot mutate internal state', async () => {
    const { progression } = await createTestProgression();
    await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });

    const snapshot = progression.getSnapshot();
    snapshot.rewardPoints = 999;
    snapshot.missionResults['winter-yard']!.bestScore = 999;
    snapshot.upgradeLevels.power = 3;
    snapshot.settings.soundEnabled = false;

    const fresh = progression.getSnapshot();
    expect(fresh.rewardPoints).toBe(3);
    expect(fresh.missionResults['winter-yard']?.bestScore).toBe(60);
    expect(fresh.upgradeLevels.power).toBeUndefined();
    expect(fresh.settings.soundEnabled).toBe(true);
  });
});

describe('Progression duel completion and mission unlocks', () => {
  it.each([
    ['loss', 10, 30, 0],
    ['zero-zero draw', 0, 0, 1],
    ['equal-score draw', 40, 40, 1],
    ['narrow win lower bound', 10, 0, 1],
    ['narrow win upper bound', 59, 30, 1],
    ['confident win lower bound', 30, 0, 2],
    ['confident win upper bound', 89, 30, 2],
    ['big win lower bound', 60, 0, 3],
    ['big win above bound', 90, 0, 3],
  ])('applies reward for %s (%i:%i -> %i)', async (_label, playerScore, aiScore, expected) => {
    const { progression, memory } = await createTestProgression();

    const result = await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore,
      aiScore,
    });

    expect(result).toEqual({
      reward: expected,
      applied: true,
      persisted: true,
      balance: expected,
    });
    const snapshot = progression.getSnapshot();
    expect(snapshot.missionResults['winter-yard']).toEqual({
      bestScore: playerScore,
      bestReward: expected,
      plays: 1,
    });
    expect(snapshot.rewardPoints).toBe(expected);
    expect(snapshot.lifetimeRewardPoints).toBe(expected);
    expect(snapshot.lastResolvedDuelId).toBe('duel-1');
    expect(snapshot.revision).toBe(1);
    expect(memory.writes).toHaveLength(1);
  });

  it('unlocks the next mission after any completed result, including a zero-reward loss', async () => {
    const { progression } = await createTestProgression();

    await progression.completeDuel({
      duelId: 'duel-loss',
      missionId: 'winter-yard',
      playerScore: 0,
      aiScore: 30,
    });

    expect(progression.isMissionUnlocked('winter-yard')).toBe(true);
    expect(progression.isMissionUnlocked('snowy-park')).toBe(true);
    expect(progression.isMissionUnlocked('school-yard')).toBe(false);
    expect(progression.getMissionViews().map((mission) => mission.unlocked)).toEqual(
      MISSIONS.map((_mission, index) => index < 2),
    );

    await progression.completeDuel({
      duelId: 'duel-draw',
      missionId: 'snowy-park',
      playerScore: 20,
      aiScore: 20,
    });

    expect(progression.isMissionUnlocked('school-yard')).toBe(true);
    expect(progression.getMissionViews().map((mission) => mission.unlocked)).toEqual(
      MISSIONS.map((_mission, index) => index < 3),
    );
  });

  it('unlocks all 32 missions sequentially through the final level', async () => {
    const { progression, memory } = await createTestProgression();

    expect(MISSIONS).toHaveLength(32);
    for (let index = 0; index < MISSIONS.length; index += 1) {
      const mission = MISSIONS[index]!;
      expect(progression.isMissionUnlocked(mission.id)).toBe(true);

      const result = await progression.completeDuel({
        duelId: `catalog-duel-${index}`,
        missionId: mission.id,
        playerScore: 0,
        aiScore: 30,
      });

      expect(result).toMatchObject({ applied: true, persisted: true });
      expect(progression.getMissionViews().map((view) => view.unlocked)).toEqual(
        MISSIONS.map((_candidate, candidateIndex) => candidateIndex <= index + 1),
      );
    }

    expect(memory.writes).toHaveLength(MISSIONS.length);
    expect(progression.getMissionViews().every((mission) => mission.unlocked)).toBe(true);
  });

  it('allows repeat duels, keeps best score and best reward, and always grows lifetime rewards', async () => {
    const { progression, memory } = await createTestProgression();

    const first = await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    const second = await progression.completeDuel({
      duelId: 'duel-2',
      missionId: 'winter-yard',
      playerScore: 0,
      aiScore: 40,
    });
    const third = await progression.completeDuel({
      duelId: 'duel-3',
      missionId: 'winter-yard',
      playerScore: 50,
      aiScore: 20,
    });

    expect(first).toMatchObject({ reward: 3, applied: true, balance: 3 });
    expect(second).toMatchObject({ reward: 0, applied: true, balance: 3 });
    expect(third).toMatchObject({ reward: 2, applied: true, balance: 5 });

    const snapshot = progression.getSnapshot();
    expect(snapshot.missionResults['winter-yard']).toEqual({
      bestScore: 90,
      bestReward: 3,
      plays: 3,
    });
    expect(snapshot.rewardPoints).toBe(5);
    expect(snapshot.lifetimeRewardPoints).toBe(5);
    expect(snapshot.lastResolvedDuelId).toBe('duel-3');
    expect(snapshot.revision).toBe(3);
    expect(memory.writes).toHaveLength(3);
  });

  it('keeps plays and revision safe and saturated at the maximum safe integer', async () => {
    const maxSave = {
      ...createDefaultSaveData(),
      revision: Number.MAX_SAFE_INTEGER,
      missionResults: {
        'winter-yard': {
          bestScore: Number.MAX_SAFE_INTEGER,
          bestReward: 3 as const,
          plays: Number.MAX_SAFE_INTEGER,
        },
      },
      rewardPoints: Number.MAX_SAFE_INTEGER,
      lifetimeRewardPoints: Number.MAX_SAFE_INTEGER,
    };
    const { progression, memory } = await createTestProgression(serializeSaveData(maxSave));

    await expect(progression.completeDuel({
      duelId: 'max-safe-duel',
      missionId: 'winter-yard',
      playerScore: 0,
      aiScore: 30,
    })).resolves.toMatchObject({ applied: true, persisted: true });

    const snapshot = progression.getSnapshot();
    expect(snapshot.revision).toBe(Number.MAX_SAFE_INTEGER);
    expect(snapshot.missionResults['winter-yard']?.plays).toBe(Number.MAX_SAFE_INTEGER);
    expect(Number.isSafeInteger(snapshot.revision)).toBe(true);
    expect(Number.isSafeInteger(snapshot.missionResults['winter-yard']?.plays)).toBe(true);
    expect(sanitizeSaveData(JSON.parse(memory.getStored()!))).toEqual(snapshot);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(snapshot);
    expect(reloaded.isMissionUnlocked('snowy-park')).toBe(true);
  });

  it('rejects duplicate duelId without rewarding or writing, including concurrent calls and reload', async () => {
    const { progression, memory } = await createTestProgression();
    const input = {
      duelId: 'duel-same',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    };

    const [first, second] = await Promise.all([
      progression.completeDuel(input),
      progression.completeDuel(input),
    ]);

    expect(first).toMatchObject({ reward: 3, applied: true, balance: 3 });
    expect(second).toMatchObject({ reward: 0, applied: false, balance: 3 });
    expect(progression.getSnapshot().missionResults['winter-yard']?.plays).toBe(1);
    expect(memory.writes).toHaveLength(1);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    const afterReload = await reloaded.completeDuel(input);

    expect(afterReload).toEqual({
      reward: 0,
      applied: false,
      persisted: true,
      balance: 3,
    });
    expect(reloaded.getSnapshot().missionResults['winter-yard']?.plays).toBe(1);
    expect(memory.writes).toHaveLength(1);

    const nextDuel = await reloaded.completeDuel({ ...input, duelId: 'duel-next' });
    expect(nextDuel).toMatchObject({ reward: 3, applied: true, balance: 6 });
    expect(reloaded.getSnapshot().missionResults['winter-yard']?.plays).toBe(2);
  });

  it('rejects unknown missions and invalid duel inputs without mutating state or writing', async () => {
    const { progression, memory } = await createTestProgression();

    const unknownMission = await progression.completeDuel({
      duelId: 'duel-unknown',
      missionId: 'missing-mission',
      playerScore: 90,
      aiScore: 0,
    });
    expect(unknownMission).toMatchObject({ reward: 0, applied: false, balance: 0 });

    for (const invalid of [
      { duelId: '', missionId: 'winter-yard', playerScore: 30, aiScore: 0 },
      { duelId: '   ', missionId: 'winter-yard', playerScore: 30, aiScore: 0 },
      { duelId: 'd1', missionId: 'winter-yard', playerScore: -10, aiScore: 0 },
      { duelId: 'd2', missionId: 'winter-yard', playerScore: Number.NaN, aiScore: 0 },
      { duelId: 'd3', missionId: 'winter-yard', playerScore: 30, aiScore: Number.POSITIVE_INFINITY },
      { duelId: 'd4', missionId: 'winter-yard', playerScore: 1.5, aiScore: 0 },
    ]) {
      const result = await progression.completeDuel(invalid);
      expect(result.applied).toBe(false);
      expect(result.reward).toBe(0);
    }

    expect(progression.getSnapshot()).toEqual(createDefaultSaveData());
    expect(memory.writes).toHaveLength(0);
  });
});

describe('Progression upgrades shop', () => {
  it('exposes exactly ten unique upgrades in catalog order, each with three levels at 3/6/10', async () => {
    const { progression } = await createTestProgression();

    expect(UPGRADES).toHaveLength(10);
    expect(new Set(UPGRADES.map((upgrade) => upgrade.id)).size).toBe(UPGRADES.length);
    for (const upgrade of UPGRADES) {
      expect(upgrade.maxLevel).toBe(3);
      expect(upgrade.costs).toEqual([3, 6, 10]);
    }
    expect(progression.getUpgradeViews().map((view) => view.id)).toEqual(
      UPGRADES.map((upgrade) => upgrade.id),
    );
  });

  it.each(NEW_UPGRADE_IDS)(
    'purchases new upgrade %s to max level and restores it after reload',
    async (id) => {
      const definition = UPGRADES.find((upgrade) => upgrade.id === id);
      expect(definition).toBeDefined();

      const seed = JSON.stringify({
        ...createDefaultSaveData(),
        rewardPoints: 100,
        lifetimeRewardPoints: 100,
      });
      const { progression, memory } = await createTestProgression(seed);

      let balance = 100;
      for (let level = 1; level <= definition!.maxLevel; level += 1) {
        const result = await progression.purchase(id);
        balance -= definition!.costs[level - 1]!;
        expect(result).toEqual({ ok: true, reason: null, persisted: true, balance, level });
      }

      expect(getPlayerModifiers({ [id]: definition!.maxLevel })).not.toEqual(
        getPlayerModifiers({}),
      );
      expect(progression.getUpgradeViews().find((view) => view.id === id)).toMatchObject({
        level: definition!.maxLevel,
        cost: null,
        affordable: false,
      });

      const maxed = await progression.purchase(id);
      expect(maxed).toEqual({
        ok: false,
        reason: 'max',
        persisted: true,
        balance,
        level: definition!.maxLevel,
      });

      const reloaded = await Progression.create(new SaveRepository(memory.backend));
      expect(reloaded.getSnapshot().upgradeLevels).toEqual({ [id]: definition!.maxLevel });
      expect(reloaded.getSnapshot().rewardPoints).toBe(balance);
    },
  );

  it('purchases all three levels at 3/6/10 and blocks further purchases at max', async () => {
    const { progression, memory } = await createTestProgression();
    await earnPoints(progression, 19);
    const writesBefore = memory.writes.length;

    expect(progression.getUpgradeViews()[0]).toMatchObject({ level: 0, cost: 3, affordable: true });

    const first = await progression.purchase('power');
    expect(first).toEqual({ ok: true, reason: null, persisted: true, balance: 16, level: 1 });
    expect(progression.getUpgradeViews()[0]).toMatchObject({ level: 1, cost: 6, affordable: true });

    const second = await progression.purchase('power');
    expect(second).toEqual({ ok: true, reason: null, persisted: true, balance: 10, level: 2 });
    expect(progression.getUpgradeViews()[0]).toMatchObject({ level: 2, cost: 10, affordable: true });

    const third = await progression.purchase('power');
    expect(third).toEqual({ ok: true, reason: null, persisted: true, balance: 0, level: 3 });
    expect(progression.getUpgradeViews()[0]).toMatchObject({
      level: 3,
      maxLevel: 3,
      cost: null,
      affordable: false,
    });

    const fourth = await progression.purchase('power');
    expect(fourth).toEqual({ ok: false, reason: 'max', persisted: true, balance: 0, level: 3 });

    const snapshot = progression.getSnapshot();
    expect(snapshot.upgradeLevels).toEqual({ power: 3 });
    expect(snapshot.rewardPoints).toBe(0);
    expect(snapshot.lifetimeRewardPoints).toBe(19);
    expect(memory.writes.length).toBe(writesBefore + 3);
    expect(getPlayerModifiers(snapshot.upgradeLevels)).toEqual({
      maxSpeedBonus: 3,
      cooldownMultiplier: 1,
      trajectoryDurationBonus: 0,
      snowballRadiusBonus: 0,
      aiIntervalMultiplier: 1,
      aiAimErrorMultiplier: 1,
      playerScoreBonusByZone: { head: 0, body: 0, legs: 0 },
      opponentScoreReductionByZone: { head: 0, body: 0, legs: 0 },
    });
  });

  it('rejects insufficient balance, exact-boundary purchases and unknown upgrade IDs without charging', async () => {
    const { progression, memory } = await createTestProgression();
    await earnPoints(progression, 3);

    await progression.completeDuel({
      duelId: 'spend-setup',
      missionId: 'winter-yard',
      playerScore: 0,
      aiScore: 10,
    });

    const unknown = await progression.purchase('cheat' as UpgradeId);
    expect(unknown).toEqual({ ok: false, reason: 'unknown', persisted: true, balance: 3, level: 0 });

    const exact = await progression.purchase('quickHands');
    expect(exact).toEqual({ ok: true, reason: null, persisted: true, balance: 0, level: 1 });

    const writesAfterPurchase = memory.writes.length;
    const insufficient = await progression.purchase('trajectory');
    expect(insufficient).toEqual({
      ok: false,
      reason: 'insufficient',
      persisted: true,
      balance: 0,
      level: 0,
    });
    expect(memory.writes).toHaveLength(writesAfterPurchase);
    expect(getPlayerModifiers(progression.getSnapshot().upgradeLevels)).toEqual({
      maxSpeedBonus: 0,
      cooldownMultiplier: 0.9,
      trajectoryDurationBonus: 0,
      snowballRadiusBonus: 0,
      aiIntervalMultiplier: 1,
      aiAimErrorMultiplier: 1,
      playerScoreBonusByZone: { head: 0, body: 0, legs: 0 },
      opponentScoreReductionByZone: { head: 0, body: 0, legs: 0 },
    });
  });

  it('keeps upgrade views affordable flag in sync with balance', async () => {
    const { progression } = await createTestProgression();
    await earnPoints(progression, 9);

    expect(progression.getUpgradeViews().every((view) => view.affordable)).toBe(true);
    await progression.purchase('power');
    expect(progression.getUpgradeViews().map((view) => view.affordable)).toEqual(
      UPGRADES.map(() => true),
    );
    await progression.purchase('power');
    expect(progression.getUpgradeViews().map((view) => view.affordable)).toEqual(
      UPGRADES.map(() => false),
    );
  });

  it('serializes rapid double-clicks and parallel purchases without double-spending', async () => {
    const { progression: lowBalance, memory: lowMemory } = await createTestProgression();
    await earnPoints(lowBalance, 3);
    const writesBefore = lowMemory.writes.length;

    const [first, second] = await Promise.all([
      lowBalance.purchase('power'),
      lowBalance.purchase('power'),
    ]);

    expect(first).toMatchObject({ ok: true, balance: 0, level: 1 });
    expect(second).toMatchObject({ ok: false, reason: 'insufficient', balance: 0, level: 1 });
    expect(lowBalance.getSnapshot().rewardPoints).toBe(0);
    expect(lowBalance.getSnapshot().upgradeLevels.power).toBe(1);
    expect(lowMemory.writes.length).toBe(writesBefore + 1);

    const { progression: highBalance, memory: highMemory } = await createTestProgression();
    await earnPoints(highBalance, 9);
    const highWritesBefore = highMemory.writes.length;

    const results = await Promise.all([
      highBalance.purchase('power'),
      highBalance.purchase('power'),
      highBalance.purchase('power'),
    ]);

    expect(results[0]).toMatchObject({ ok: true, balance: 6, level: 1 });
    expect(results[1]).toMatchObject({ ok: true, balance: 0, level: 2 });
    expect(results[2]).toMatchObject({ ok: false, reason: 'insufficient', balance: 0, level: 2 });
    expect(highBalance.getSnapshot().rewardPoints).toBe(0);
    expect(highBalance.getSnapshot().upgradeLevels.power).toBe(2);
    expect(highMemory.writes.length).toBe(highWritesBefore + 2);
  });

  it('keeps mixed parallel duel completions and purchases consistent', async () => {
    const { progression, memory } = await createTestProgression();
    await earnPoints(progression, 3);

    const [duel, purchase] = await Promise.all([
      progression.completeDuel({
        duelId: 'parallel-duel',
        missionId: 'snowy-park',
        playerScore: 90,
        aiScore: 0,
      }),
      progression.purchase('power'),
    ]);

    expect(duel).toMatchObject({ applied: true, persisted: true });
    expect(purchase).toMatchObject({ ok: true, persisted: true });

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(progression.getSnapshot());
    expect(reloaded.getSnapshot().rewardPoints).toBe(3);
    expect(reloaded.getSnapshot().upgradeLevels.power).toBe(1);
    expect(reloaded.isMissionUnlocked('snowy-park')).toBe(true);
    expect(reloaded.isMissionUnlocked('school-yard')).toBe(true);
  });
});

describe('Progression audio settings', () => {
  it('updates both channels synchronously, bumps revision and restores the setting after reload', async () => {
    const { progression, memory } = await createTestProgression();
    await progression.completeDuel({
      duelId: 'duel-before-audio',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });
    await progression.purchase('power');

    const pending = progression.setAudioEnabled(false);
    const immediate = progression.getSnapshot();
    expect(immediate.settings).toEqual({ soundEnabled: false, musicEnabled: false });
    expect(immediate.revision).toBe(3);

    await expect(pending).resolves.toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(false);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot().settings).toEqual({ soundEnabled: false, musicEnabled: false });
    expect(reloaded.getSnapshot()).toEqual(immediate);

    await expect(reloaded.setAudioEnabled(true)).resolves.toBe(true);
    const reEnabled = await Progression.create(new SaveRepository(memory.backend));
    expect(reEnabled.getSnapshot().settings).toEqual({ soundEnabled: true, musicEnabled: true });
    expect(reEnabled.getSnapshot().rewardPoints).toBe(0);
    expect(reEnabled.getSnapshot().upgradeLevels.power).toBe(1);
    expect(reEnabled.getSnapshot().missionResults['winter-yard']?.plays).toBe(1);
  });

  it('treats an unchanged setting as a no-op without bumping revision or writing', async () => {
    const { progression, memory } = await createTestProgression();

    await expect(progression.setAudioEnabled(true)).resolves.toBe(true);
    expect(progression.getSnapshot().revision).toBe(0);
    expect(memory.writes).toHaveLength(0);

    await progression.setAudioEnabled(false);
    const writesAfterDisable = memory.writes.length;
    await expect(progression.setAudioEnabled(false)).resolves.toBe(true);

    expect(progression.getSnapshot().revision).toBe(1);
    expect(memory.writes).toHaveLength(writesAfterDisable);
    expect(progression.hasUnsavedChanges()).toBe(false);
  });

  it('keeps the new setting and dirty flag on write failure and recovers through retrySave', async () => {
    const { progression, memory } = await createTestProgression();
    memory.setFailWrites(true);

    await expect(progression.setAudioEnabled(false)).resolves.toBe(false);
    expect(progression.getSnapshot().settings).toEqual({ soundEnabled: false, musicEnabled: false });
    expect(progression.getSnapshot().revision).toBe(1);
    expect(progression.hasUnsavedChanges()).toBe(true);

    await expect(progression.setAudioEnabled(false)).resolves.toBe(false);
    expect(progression.getSnapshot().revision).toBe(1);
    expect(memory.writes).toHaveLength(0);

    const beforeRetry = progression.getSnapshot();
    await expect(progression.retrySave()).resolves.toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(true);

    memory.setFailWrites(false);
    await expect(progression.retrySave()).resolves.toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(progression.getSnapshot()).toEqual(beforeRetry);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(beforeRetry);
    expect(reloaded.getSnapshot().settings).toEqual({ soundEnabled: false, musicEnabled: false });
  });

  it('recovers dirty state from a failed duel write when audio setting is saved next', async () => {
    const { progression, memory } = await createTestProgression();
    memory.setFailWrites(true);

    const duel = await progression.completeDuel({
      duelId: 'duel-offline-audio',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    expect(duel.persisted).toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(true);

    memory.setFailWrites(false);
    await expect(progression.setAudioEnabled(false)).resolves.toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(progression.getSnapshot().revision).toBe(2);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(progression.getSnapshot());
    expect(reloaded.getSnapshot().rewardPoints).toBe(3);
    expect(reloaded.getSnapshot().settings.soundEnabled).toBe(false);
  });

  it('keeps parallel audio toggles and duel completions serialized without lost updates', async () => {
    const { progression, memory } = await createTestProgression();

    const [off, on, duel] = await Promise.all([
      progression.setAudioEnabled(false),
      progression.setAudioEnabled(true),
      progression.completeDuel({
        duelId: 'duel-parallel-audio',
        missionId: 'winter-yard',
        playerScore: 30,
        aiScore: 0,
      }),
    ]);

    expect(off).toBe(true);
    expect(on).toBe(true);
    expect(duel).toMatchObject({ applied: true, persisted: true, balance: 2 });

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(progression.getSnapshot());
    expect(reloaded.getSnapshot().settings).toEqual({ soundEnabled: true, musicEnabled: true });
    expect(reloaded.getSnapshot().rewardPoints).toBe(2);
    expect(reloaded.getSnapshot().revision).toBe(3);
  });
});

describe('Progression persistence and backend failures', () => {
  it('restores missions, unlocks, balance, upgrades and settings in a fresh instance', async () => {
    const memory = createMemoryBackend();
    const first = await Progression.create(new SaveRepository(memory.backend));

    await first.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });
    await first.completeDuel({
      duelId: 'duel-2',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    await first.completeDuel({
      duelId: 'duel-3',
      missionId: 'winter-yard',
      playerScore: 10,
      aiScore: 30,
    });
    await first.purchase('power');
    await first.purchase('trajectory');

    const second = await Progression.create(new SaveRepository(memory.backend));

    expect(second.getSnapshot()).toEqual(first.getSnapshot());
    expect(second.getSnapshot()).toMatchObject({
      schemaVersion: SAVE_SCHEMA_VERSION,
      revision: 5,
      rewardPoints: 0,
      lifetimeRewardPoints: 6,
      lastResolvedDuelId: 'duel-3',
      upgradeLevels: { power: 1, trajectory: 1 },
      missionResults: {
        'winter-yard': { bestScore: 90, bestReward: 3, plays: 3 },
      },
    });
    expect(second.isMissionUnlocked('snowy-park')).toBe(true);
    expect(second.getUpgradeViews().find((view) => view.id === 'power')).toMatchObject({
      level: 1,
      cost: 6,
    });
  });

  it('boots without blocking when backend read fails and exposes load failure state', async () => {
    const memory = createMemoryBackend();
    memory.setFailReads(true);

    const progression = await Progression.create(new SaveRepository(memory.backend));

    expect(progression.getSnapshot()).toEqual(createDefaultSaveData());
    expect(progression.hasLoadFailure()).toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(true);
    expect(progression.isMissionUnlocked(MISSIONS[0]!.id)).toBe(true);
  });

  it('reports persisted=false on write failure while keeping in-memory progress and recovering later', async () => {
    const memory = createMemoryBackend();
    const progression = await Progression.create(new SaveRepository(memory.backend));
    memory.setFailWrites(true);

    const duel = await progression.completeDuel({
      duelId: 'duel-offline',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    expect(duel).toEqual({ reward: 3, applied: true, persisted: false, balance: 3 });
    expect(progression.isMissionUnlocked('snowy-park')).toBe(true);

    const duplicate = await progression.completeDuel({
      duelId: 'duel-offline',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    expect(duplicate).toMatchObject({ applied: false, persisted: false, balance: 3 });

    const failedPurchase = await progression.purchase('quickHands');
    expect(failedPurchase).toEqual({
      ok: true,
      reason: null,
      persisted: false,
      balance: 0,
      level: 1,
    });

    const insufficient = await progression.purchase('power');
    expect(insufficient).toMatchObject({ ok: false, reason: 'insufficient', persisted: false });
    expect(memory.writes).toHaveLength(0);

    memory.setFailWrites(false);
    const recovered = await progression.completeDuel({
      duelId: 'duel-online',
      missionId: 'winter-yard',
      playerScore: 20,
      aiScore: 20,
    });
    expect(recovered).toEqual({ reward: 1, applied: true, persisted: true, balance: 1 });

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(progression.getSnapshot());
    expect(reloaded.getSnapshot().upgradeLevels.quickHands).toBe(1);
    expect(reloaded.getSnapshot().missionResults['winter-yard']?.plays).toBe(2);
  });
});

describe('createLocalProgression', () => {
  it('uses the provided Storage under snowball-fight.save without touching globals', async () => {
    const entries = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return entries.size;
      },
      clear: () => entries.clear(),
      getItem: (key) => entries.get(key) ?? null,
      key: (index) => [...entries.keys()][index] ?? null,
      removeItem: (key) => entries.delete(key),
      setItem: (key, value) => entries.set(key, value),
    };

    const first = await createLocalProgression(storage);
    await first.completeDuel({
      duelId: 'local-1',
      missionId: 'winter-yard',
      playerScore: 30,
      aiScore: 0,
    });

    expect(entries.has(LOCAL_SAVE_KEY)).toBe(true);

    const second = await createLocalProgression(storage);
    expect(second.getSnapshot().rewardPoints).toBe(2);
    expect(second.getSnapshot().lastResolvedDuelId).toBe('local-1');
  });

  it('boots with unavailable storage and reports writes as not persisted', async () => {
    const progression = await createLocalProgression(null);

    const result = await progression.completeDuel({
      duelId: 'no-storage',
      missionId: 'winter-yard',
      playerScore: 0,
      aiScore: 0,
    });

    expect(result).toEqual({ reward: 1, applied: true, persisted: false, balance: 1 });
  });
});

describe('Progression unsaved changes and retrySave', () => {
  it('starts clean and does not report false dirty on no-op operations after successful writes', async () => {
    const { progression, memory } = await createTestProgression();

    expect(progression.hasUnsavedChanges()).toBe(false);

    await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });
    expect(progression.hasUnsavedChanges()).toBe(false);

    const duplicate = await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });
    expect(duplicate).toMatchObject({ applied: false, persisted: true });
    expect(progression.hasUnsavedChanges()).toBe(false);

    await progression.purchase('power');
    const writesBefore = memory.writes.length;
    const insufficient = await progression.purchase('quickHands');

    expect(insufficient).toMatchObject({ ok: false, reason: 'insufficient', persisted: true });
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(memory.writes).toHaveLength(writesBefore);
  });

  it('tracks dirty after write failure and clears it on retrySave success without changing economy or revision', async () => {
    const { progression, memory } = await createTestProgression();
    memory.setFailWrites(true);

    const duel = await progression.completeDuel({
      duelId: 'duel-offline',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    expect(duel).toMatchObject({ applied: true, persisted: false, balance: 3 });
    expect(progression.hasUnsavedChanges()).toBe(true);

    const beforeRetry = progression.getSnapshot();

    await expect(progression.retrySave()).resolves.toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(true);
    expect(progression.getSnapshot()).toEqual(beforeRetry);
    expect(memory.writes).toHaveLength(0);

    memory.setFailWrites(false);
    await expect(progression.retrySave()).resolves.toBe(true);

    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(progression.getSnapshot()).toEqual(beforeRetry);
    expect(progression.getSnapshot().revision).toBe(1);
    expect(memory.writes).toEqual([serializeSaveData(beforeRetry)]);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(beforeRetry);
    expect(reloaded.hasUnsavedChanges()).toBe(false);
  });

  it('clears dirty after a subsequent normal successful operation without retrySave', async () => {
    const { progression, memory } = await createTestProgression();
    memory.setFailWrites(true);

    await progression.completeDuel({
      duelId: 'duel-offline',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    const purchase = await progression.purchase('power');
    expect(purchase).toMatchObject({ ok: true, persisted: false, balance: 0, level: 1 });
    expect(progression.hasUnsavedChanges()).toBe(true);

    memory.setFailWrites(false);
    const online = await progression.completeDuel({
      duelId: 'duel-online',
      missionId: 'snowy-park',
      playerScore: 20,
      aiScore: 20,
    });

    expect(online).toEqual({ reward: 1, applied: true, persisted: true, balance: 1 });
    expect(progression.hasUnsavedChanges()).toBe(false);

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(progression.getSnapshot());
    expect(reloaded.getSnapshot().upgradeLevels.power).toBe(1);
    expect(reloaded.getSnapshot().missionResults['snowy-park']?.plays).toBe(1);
  });

  it('keeps dirty set when a newer operation starts while retrySave is still in flight', async () => {
    let stored: string | null = null;
    let failFirstWrite = true;
    const pendingWrites: Array<{ serialized: string; resolve: () => void; reject: (error: Error) => void }> = [];
    const backend: SaveBackend = {
      async read() {
        return stored;
      },
      async write(serialized: string) {
        if (failFirstWrite) {
          failFirstWrite = false;
          throw new Error('offline');
        }
        await new Promise<void>((resolve, reject) => {
          pendingWrites.push({ serialized, resolve, reject });
        });
        stored = serialized;
      },
    };
    const progression = await Progression.create(new SaveRepository(backend));

    await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 90,
      aiScore: 0,
    });
    expect(progression.hasUnsavedChanges()).toBe(true);

    const retry = progression.retrySave();
    const nextDuel = progression.completeDuel({
      duelId: 'duel-2',
      missionId: 'winter-yard',
      playerScore: 20,
      aiScore: 20,
    });
    await Promise.resolve();

    expect(pendingWrites).toHaveLength(1);
    pendingWrites[0]!.resolve();

    await expect(retry).resolves.toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(true);

    await Promise.resolve();
    expect(pendingWrites).toHaveLength(2);
    pendingWrites[1]!.reject(new Error('still offline'));

    await expect(nextDuel).resolves.toMatchObject({ applied: true, persisted: false });
    expect(progression.hasUnsavedChanges()).toBe(true);

    const finalRetry = progression.retrySave();
    await Promise.resolve();
    expect(pendingWrites).toHaveLength(3);
    pendingWrites[2]!.resolve();

    await expect(finalRetry).resolves.toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(sanitizeSaveData(JSON.parse(stored!))).toEqual(progression.getSnapshot());
    expect(progression.getSnapshot().revision).toBe(2);
  });
});

describe('Progression load failure recovery', () => {
  function createCloudSave() {
    return {
      schemaVersion: 1,
      revision: 5,
      missionResults: {
        'winter-yard': { bestScore: 90, bestReward: 3 as const, plays: 4 },
        'snowy-park': { bestScore: 40, bestReward: 2 as const, plays: 1 },
      },
      upgradeLevels: { power: 2 },
      rewardPoints: 12,
      lifetimeRewardPoints: 32,
      lastResolvedDuelId: 'cloud-duel',
      settings: { soundEnabled: true, musicEnabled: true },
    };
  }

  it('blocks duel, purchase, audio and retrySave while loadFailed without writing or mutating data', async () => {
    const cloudSave = createCloudSave();
    const memory = createMemoryBackend(JSON.stringify(cloudSave));
    memory.setFailReads(true);

    const progression = await Progression.create(new SaveRepository(memory.backend));

    expect(progression.hasLoadFailure()).toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(true);
    const blockedSnapshot = progression.getSnapshot();
    expect(blockedSnapshot).toEqual(createDefaultSaveData());

    await expect(
      progression.completeDuel({
        duelId: 'blocked-duel',
        missionId: 'winter-yard',
        playerScore: 90,
        aiScore: 0,
      }),
    ).resolves.toEqual({ reward: 0, applied: false, persisted: false, balance: 0 });

    await expect(progression.purchase('power')).resolves.toEqual({
      ok: false,
      reason: 'load-failed',
      persisted: false,
      balance: 0,
      level: 0,
    });

    await expect(progression.setAudioEnabled(false)).resolves.toBe(false);
    await expect(progression.retrySave()).resolves.toBe(false);

    expect(progression.getSnapshot()).toEqual(blockedSnapshot);
    expect(memory.writes).toHaveLength(0);
    expect(memory.getStored()).toBe(JSON.stringify(cloudSave));
  });

  it('recovers cloud balance, missions and upgrades via retryLoad and then writes without loss', async () => {
    const cloudSave = createCloudSave();
    const memory = createMemoryBackend(JSON.stringify(cloudSave));
    memory.setFailReads(true);

    const progression = await Progression.create(new SaveRepository(memory.backend));

    await expect(progression.retryLoad()).resolves.toBe(false);
    expect(progression.hasLoadFailure()).toBe(true);
    expect(progression.hasUnsavedChanges()).toBe(true);
    expect(memory.writes).toHaveLength(0);

    memory.setFailReads(false);
    await expect(progression.retryLoad()).resolves.toBe(true);

    expect(progression.hasLoadFailure()).toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(progression.getSnapshot()).toEqual(sanitizeSaveData(cloudSave));
    expect(progression.isMissionUnlocked('snowy-park')).toBe(true);
    expect(progression.isMissionUnlocked('school-yard')).toBe(true);
    expect(memory.writes).toHaveLength(0);

    const duel = await progression.completeDuel({
      duelId: 'after-recovery',
      missionId: 'snowy-park',
      playerScore: 30,
      aiScore: 0,
    });
    expect(duel).toEqual({ reward: 2, applied: true, persisted: true, balance: 14 });

    const purchase = await progression.purchase('power');
    expect(purchase).toEqual({ ok: true, reason: null, persisted: true, balance: 4, level: 3 });

    const reloaded = await Progression.create(new SaveRepository(memory.backend));
    expect(reloaded.getSnapshot()).toEqual(progression.getSnapshot());
    expect(reloaded.getSnapshot()).toMatchObject({
      revision: 7,
      rewardPoints: 4,
      lifetimeRewardPoints: 34,
      upgradeLevels: { power: 3 },
      missionResults: {
        'winter-yard': { bestScore: 90, bestReward: 3, plays: 4 },
        'snowy-park': { bestScore: 40, bestReward: 2, plays: 2 },
      },
    });
    expect(reloaded.hasLoadFailure()).toBe(false);
  });

  it('treats missing or corrupted cloud data on retryLoad as a clean default without load failure', async () => {
    for (const stored of [null, '{corrupted']) {
      const memory = createMemoryBackend(stored);
      memory.setFailReads(true);
      const progression = await Progression.create(new SaveRepository(memory.backend));
      expect(progression.hasLoadFailure()).toBe(true);

      memory.setFailReads(false);
      await expect(progression.retryLoad()).resolves.toBe(true);

      expect(progression.hasLoadFailure()).toBe(false);
      expect(progression.hasUnsavedChanges()).toBe(false);
      expect(progression.getSnapshot()).toEqual(createDefaultSaveData());

      const duel = await progression.completeDuel({
        duelId: 'fresh-duel',
        missionId: 'winter-yard',
        playerScore: 0,
        aiScore: 0,
      });
      expect(duel).toEqual({ reward: 1, applied: true, persisted: true, balance: 1 });
      expect(memory.writes).toHaveLength(1);
    }
  });

  it('repeated retryLoad without failure preserves clean state and revision without writes', async () => {
    const { progression, memory } = await createTestProgression();
    await progression.completeDuel({
      duelId: 'duel-1',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });
    const snapshot = progression.getSnapshot();
    const writesCount = memory.writes.length;

    await expect(progression.retryLoad()).resolves.toBe(true);
    await expect(progression.retryLoad()).resolves.toBe(true);

    expect(progression.getSnapshot()).toEqual(snapshot);
    expect(progression.hasLoadFailure()).toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(memory.writes).toHaveLength(writesCount);
  });

  it('does not overwrite unsaved local progress when retryLoad is called without load failure', async () => {
    const { progression, memory } = await createTestProgression();
    memory.setFailWrites(true);

    await progression.completeDuel({
      duelId: 'unsaved-duel',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    });
    expect(progression.hasLoadFailure()).toBe(false);
    expect(progression.hasUnsavedChanges()).toBe(true);
    const unsaved = progression.getSnapshot();

    memory.setFailWrites(false);
    await expect(progression.retryLoad()).resolves.toBe(true);

    expect(progression.getSnapshot()).toEqual(unsaved);
    expect(progression.hasUnsavedChanges()).toBe(false);
    expect(memory.getStored()).toBe(serializeSaveData(unsaved));
  });

  it('preserves and saves a duel completed while a clean retryLoad is in flight', async () => {
    const staleSave = createDefaultSaveData();
    let stored = serializeSaveData(staleSave);
    let readCalls = 0;
    let resolveRead!: (value: string) => void;
    const backend: SaveBackend = {
      async read() {
        readCalls += 1;
        if (readCalls === 1) {
          return stored;
        }
        return new Promise<string>((resolve) => {
          resolveRead = resolve;
        });
      },
      async write(serialized) {
        stored = serialized;
      },
    };
    const progression = await Progression.create(new SaveRepository(backend));

    const retry = progression.retryLoad();
    await Promise.resolve();
    expect(readCalls).toBe(2);

    await expect(progression.completeDuel({
      duelId: 'during-retry-load',
      missionId: 'winter-yard',
      playerScore: 60,
      aiScore: 0,
    })).resolves.toMatchObject({ applied: true, persisted: true });
    resolveRead(serializeSaveData(staleSave));
    await expect(retry).resolves.toBe(true);

    const snapshot = progression.getSnapshot();
    expect(snapshot.missionResults['winter-yard']).toEqual({ bestScore: 60, bestReward: 3, plays: 1 });
    expect(snapshot.lastResolvedDuelId).toBe('during-retry-load');
    expect(sanitizeSaveData(JSON.parse(stored))).toEqual(snapshot);
    expect(progression.hasUnsavedChanges()).toBe(false);
  });

  it('serializes concurrent retryLoad calls so an older failure cannot overwrite a newer success', async () => {
    let readCalls = 0;
    let rejectFirstRead!: (error: Error) => void;
    let resolveSecondRead!: (value: string) => void;
    const cloudSave = { ...createDefaultSaveData(), revision: 4, rewardPoints: 9, lifetimeRewardPoints: 9 };
    const backend: SaveBackend = {
      async read() {
        readCalls += 1;
        if (readCalls === 1) {
          throw new Error('initial offline');
        }
        if (readCalls === 2) {
          return new Promise<string>((_resolve, reject) => {
            rejectFirstRead = reject;
          });
        }
        return new Promise<string>((resolve) => {
          resolveSecondRead = resolve;
        });
      },
      async write() {},
    };
    const progression = await Progression.create(new SaveRepository(backend));
    expect(progression.hasLoadFailure()).toBe(true);

    const firstRetry = progression.retryLoad();
    const secondRetry = progression.retryLoad();
    await Promise.resolve();

    expect(readCalls).toBe(2);
    rejectFirstRead(new Error('still offline'));

    await expect(firstRetry).resolves.toBe(false);
    expect(progression.hasLoadFailure()).toBe(true);
    expect(readCalls).toBe(3);

    resolveSecondRead(JSON.stringify(cloudSave));
    await expect(secondRetry).resolves.toBe(true);
    expect(progression.hasLoadFailure()).toBe(false);
    expect(progression.getSnapshot()).toEqual(cloudSave);
  });
});
