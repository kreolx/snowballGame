import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/game/config/balance';
import { DuelState } from '../src/game/simulation/DuelState';
import type { DuelOutcome } from '../src/game/simulation/DuelState';
import type { Participant } from '../src/game/types';

describe('DuelState initialization and snapshot', () => {
  it('starts in countdown with balance defaults and forbids throwing and scoring', () => {
    const state = new DuelState();

    expect(state.getSnapshot()).toEqual({
      phase: 'countdown',
      countdownRemainingSeconds: BALANCE.countdownSeconds,
      duelRemainingSeconds: BALANCE.duelDurationSeconds,
      finishingRemainingSeconds: BALANCE.finishingSeconds,
      playerScore: 0,
      aiScore: 0,
      outcome: null,
    });
    expect(state.canThrow()).toBe(false);

    state.addScore('player', BALANCE.scoreByZone.head);
    state.addScore('ai', BALANCE.scoreByZone.body);

    expect(state.getSnapshot().playerScore).toBe(0);
    expect(state.getSnapshot().aiScore).toBe(0);
  });

  it('uses custom durations independently of the balance defaults', () => {
    const shortDuel = new DuelState(60, 1, 0.5);
    expect(shortDuel.getSnapshot()).toMatchObject({
      countdownRemainingSeconds: 1,
      duelRemainingSeconds: 60,
      finishingRemainingSeconds: 0.5,
    });

    const longDuel = new DuelState(90);
    expect(longDuel.getSnapshot()).toMatchObject({
      countdownRemainingSeconds: BALANCE.countdownSeconds,
      duelRemainingSeconds: 90,
      finishingRemainingSeconds: BALANCE.finishingSeconds,
    });
  });

  it('returns a snapshot copy that cannot mutate internal state', () => {
    const state = new DuelState();
    const snapshot = state.getSnapshot();

    snapshot.phase = 'result';
    snapshot.countdownRemainingSeconds = 0;
    snapshot.duelRemainingSeconds = 0;
    snapshot.finishingRemainingSeconds = 0;
    snapshot.playerScore = 999;
    snapshot.aiScore = 999;
    snapshot.outcome = 'win';

    expect(state.getSnapshot()).not.toBe(snapshot);
    expect(state.getSnapshot()).toEqual({
      phase: 'countdown',
      countdownRemainingSeconds: BALANCE.countdownSeconds,
      duelRemainingSeconds: BALANCE.duelDurationSeconds,
      finishingRemainingSeconds: BALANCE.finishingSeconds,
      playerScore: 0,
      aiScore: 0,
      outcome: null,
    });
  });
});

describe('countdown and phase transitions', () => {
  it('counts down in partial steps before entering playing', () => {
    const state = new DuelState(75, 3, 2);

    state.step(1, 0);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'countdown',
      countdownRemainingSeconds: 2,
      duelRemainingSeconds: 75,
    });
    expect(state.canThrow()).toBe(false);

    state.step(1.5, 0);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'countdown',
      countdownRemainingSeconds: 0.5,
      duelRemainingSeconds: 75,
    });
    expect(state.canThrow()).toBe(false);

    state.step(0.5, 0);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: 75,
    });
    expect(state.canThrow()).toBe(true);
  });

  it('transitions on exact 60 Hz fixed-step boundaries without floating-point drift', () => {
    const state = new DuelState();

    for (let index = 0; index < 180; index += 1) {
      state.step(BALANCE.fixedStepSeconds, 0);
    }
    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: BALANCE.duelDurationSeconds,
    });

    for (let index = 0; index < BALANCE.duelDurationSeconds * 60; index += 1) {
      state.step(BALANCE.fixedStepSeconds, 0);
    }
    expect(state.getSnapshot()).toMatchObject({
      phase: 'result',
      duelRemainingSeconds: 0,
      outcome: 'draw',
    });
  });

  it('enters playing on the first positive step when countdown duration is zero', () => {
    const state = new DuelState(75, 0, 2);
    expect(state.getSnapshot().phase).toBe('countdown');

    state.step(0.25, 0);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: 74.75,
    });
    expect(state.canThrow()).toBe(true);
  });

  it('carries partial delta overflow across countdown and duel boundaries', () => {
    const state = new DuelState(75, 3, 2);

    state.step(3.5, 0);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: 74.5,
    });

    state.step(74.25, 1);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      duelRemainingSeconds: 0.25,
    });
    expect(state.canThrow()).toBe(true);

    state.step(0.75, 1);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'finishing',
      duelRemainingSeconds: 0,
      finishingRemainingSeconds: 1.5,
    });
    expect(state.canThrow()).toBe(false);
  });
});

describe('playing, scoring and duel end', () => {
  it('accumulates independent scores for player and ai during playing', () => {
    const state = new DuelState();
    state.step(BALANCE.countdownSeconds, 0);

    state.addScore('player', BALANCE.scoreByZone.head);
    state.addScore('ai', BALANCE.scoreByZone.body);
    state.addScore('ai', BALANCE.scoreByZone.legs);
    state.step(0.5, 0);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      playerScore: 30,
      aiScore: 30,
      duelRemainingSeconds: BALANCE.duelDurationSeconds - 0.5,
    });
  });

  it('ends immediately in result without entering finishing when no projectiles remain', () => {
    const state = new DuelState(10, 1, 2);
    state.step(1, 0);
    state.addScore('player', BALANCE.scoreByZone.body);

    state.step(10, 0);

    expect(state.getSnapshot()).toEqual({
      phase: 'result',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: 0,
      finishingRemainingSeconds: 0,
      playerScore: 20,
      aiScore: 0,
      outcome: 'win',
    });
    expect(state.canThrow()).toBe(false);
  });

  it('skips finishing when the last projectile resolves on the exact duel-end step', () => {
    const state = new DuelState(10, 0, 2);
    state.step(0.25, 1);
    expect(state.getSnapshot().phase).toBe('playing');

    state.step(9.75, 0);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'result',
      duelRemainingSeconds: 0,
      finishingRemainingSeconds: 0,
      outcome: 'draw',
    });
  });

  it('finishes in a single large step spanning countdown, playing and finishing', () => {
    const state = new DuelState(75, 3, 2);

    state.step(79, 1);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'finishing',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: 0,
      finishingRemainingSeconds: 1,
    });

    state.step(1, 1);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'result',
      finishingRemainingSeconds: 0,
      outcome: 'draw',
    });
  });
});

describe('finishing phase', () => {
  it('enters finishing when time expires with active projectiles and forbids new throws', () => {
    const state = new DuelState(5, 1, 2);
    state.step(1, 0);

    state.step(5, 2);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'finishing',
      duelRemainingSeconds: 0,
      finishingRemainingSeconds: 2,
    });
    expect(state.canThrow()).toBe(false);
  });

  it('counts a hit from the last active snowball and ends once it resolves', () => {
    const state = new DuelState(5, 1, 2);
    state.step(1, 0);
    state.addScore('player', BALANCE.scoreByZone.legs);
    state.addScore('ai', BALANCE.scoreByZone.body);

    state.step(5, 1);
    expect(state.getSnapshot().phase).toBe('finishing');

    state.addScore('player', BALANCE.scoreByZone.head);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'finishing',
      playerScore: 40,
      aiScore: 20,
    });

    state.step(0.25, 0);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'result',
      playerScore: 40,
      aiScore: 20,
      finishingRemainingSeconds: 0,
      outcome: 'win',
    });
  });

  it('waits for all active projectiles before ending early', () => {
    const state = new DuelState(5, 1, 2);
    state.step(6, 3);
    expect(state.getSnapshot().phase).toBe('finishing');

    state.step(0.5, 2);
    expect(state.getSnapshot().phase).toBe('finishing');

    state.step(0.5, 1);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'finishing',
      finishingRemainingSeconds: 1,
    });

    state.step(0.25, 0);
    expect(state.getSnapshot().phase).toBe('result');
  });

  it.each([
    ['draw', 30, 20, 0, 10, 'draw'],
    ['loss', 10, 20, 0, 30, 'loss'],
  ] as const)(
    'allows hits during finishing to change the outcome to %s',
    (_label, playerBefore, aiBefore, playerFinishing, aiFinishing, expected: DuelOutcome) => {
      const state = new DuelState(5, 0, 2);
      state.step(0.25, 0);
      state.addScore('player', playerBefore);
      state.addScore('ai', aiBefore);

      state.step(5, 1);
      state.addScore('player', playerFinishing);
      state.addScore('ai', aiFinishing);
      state.step(0.25, 0);

      expect(state.getSnapshot()).toMatchObject({
        phase: 'result',
        playerScore: playerBefore + playerFinishing,
        aiScore: aiBefore + aiFinishing,
        outcome: expected,
      });
    },
  );

  it('ends at the finishing limit even if projectiles remain and ignores late hits', () => {
    const state = new DuelState(5, 1, 2);
    state.step(1, 0);
    state.addScore('player', BALANCE.scoreByZone.body);
    state.addScore('ai', BALANCE.scoreByZone.body);

    state.step(5, 1);
    state.step(1.5, 1);
    expect(state.getSnapshot()).toMatchObject({
      phase: 'finishing',
      finishingRemainingSeconds: 0.5,
    });

    state.addScore('ai', BALANCE.scoreByZone.legs);
    state.step(0.5, 1);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'result',
      playerScore: 20,
      aiScore: 30,
      finishingRemainingSeconds: 0,
      outcome: 'loss',
    });

    state.addScore('player', BALANCE.scoreByZone.head);
    expect(state.getSnapshot().playerScore).toBe(20);
  });

  it('ends immediately at duel expiry when finishing duration is zero', () => {
    const state = new DuelState(5, 1, 0);

    state.step(6, 3);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'result',
      duelRemainingSeconds: 0,
      finishingRemainingSeconds: 0,
    });
  });
});

describe('outcomes', () => {
  it.each([
    ['zero-zero draw', 0, 0, 'draw'],
    ['equal-score draw', 40, 40, 'draw'],
    ['player win', 30, 20, 'win'],
    ['player loss', 10, 30, 'loss'],
  ] as const)(
    'resolves %s (%i vs %i) as %s',
    (_label, playerPoints, aiPoints, expected: DuelOutcome) => {
      const state = new DuelState(10, 0, 1);
      state.step(0.25, 0);
      state.addScore('player', playerPoints);
      state.addScore('ai', aiPoints);

      state.step(10, 0);

      expect(state.getSnapshot()).toMatchObject({
        phase: 'result',
        playerScore: playerPoints,
        aiScore: aiPoints,
        outcome: expected,
      });
    },
  );
});

describe('terminal result and restart', () => {
  it('keeps result unchanged across repeated steps', () => {
    const state = new DuelState(5, 1, 2);
    state.step(1, 0);
    state.addScore('player', BALANCE.scoreByZone.head);
    state.step(5, 1);
    state.step(2, 1);

    const finished = state.getSnapshot();
    expect(finished).toMatchObject({ phase: 'result', outcome: 'win', playerScore: 30 });

    state.step(0, 0);
    state.step(0.5, 0);
    state.step(100, 5);

    expect(state.getSnapshot()).toEqual(finished);
    expect(state.canThrow()).toBe(false);
  });

  it('starts a restart as a fresh instance without resetting the finished one', () => {
    const first = new DuelState(5, 1, 2);
    first.step(1, 0);
    first.addScore('ai', BALANCE.scoreByZone.body);
    first.step(5, 0);
    const finished = first.getSnapshot();

    const second = new DuelState(5, 1, 2);

    expect(second.getSnapshot()).toEqual({
      phase: 'countdown',
      countdownRemainingSeconds: 1,
      duelRemainingSeconds: 5,
      finishingRemainingSeconds: 2,
      playerScore: 0,
      aiScore: 0,
      outcome: null,
    });
    expect(first.getSnapshot()).toEqual(finished);
    expect(first.getSnapshot()).toMatchObject({ phase: 'result', outcome: 'loss', aiScore: 20 });
  });
});

describe('invalid inputs', () => {
  it('ignores zero, negative and non-finite delta seconds', () => {
    const state = new DuelState();
    state.step(1, 0);
    const before = state.getSnapshot();

    for (const delta of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      state.step(delta, 0);
      expect(state.getSnapshot()).toEqual(before);
    }
  });

  it('treats invalid or negative projectile counts as no active projectiles', () => {
    for (const count of [0, -2, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const state = new DuelState(2, 0, 2);
      state.step(0.25, 0);
      state.step(2, count);
      expect(state.getSnapshot().phase).toBe('result');
    }
  });

  it('ignores negative and non-finite points and unknown participants', () => {
    const state = new DuelState(2, 0, 1);
    state.step(0.25, 0);

    for (const points of [-10, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      state.addScore('player', points);
      state.addScore('ai', points);
    }
    state.addScore('player', 0);
    state.addScore('unknown' as Participant, 30);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'playing',
      playerScore: 0,
      aiScore: 0,
    });
  });

  it('sanitizes invalid constructor durations safely', () => {
    const state = new DuelState(Number.NaN, -1, Number.POSITIVE_INFINITY);

    expect(state.getSnapshot()).toMatchObject({
      phase: 'countdown',
      countdownRemainingSeconds: 0,
      duelRemainingSeconds: BALANCE.duelDurationSeconds,
      finishingRemainingSeconds: BALANCE.finishingSeconds,
    });
  });
});
