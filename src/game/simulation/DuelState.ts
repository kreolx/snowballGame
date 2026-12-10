import { BALANCE } from '../config/balance';
import type { Participant } from '../types';

export type DuelPhase = 'countdown' | 'playing' | 'finishing' | 'result';
export type DuelOutcome = 'win' | 'loss' | 'draw';

export interface DuelSnapshot {
  phase: DuelPhase;
  countdownRemainingSeconds: number;
  duelRemainingSeconds: number;
  finishingRemainingSeconds: number;
  playerScore: number;
  aiScore: number;
  outcome: DuelOutcome | null;
}

const TIME_EPSILON = 1e-9;

function sanitizeDuration(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

function sanitizeDelta(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function hasActiveProjectiles(count: number): boolean {
  return Number.isFinite(count) && count > 0;
}

export class DuelState {
  private readonly duelDurationSeconds: number;
  private readonly countdownDurationSeconds: number;
  private readonly finishingDurationSeconds: number;

  private phase: DuelPhase = 'countdown';
  private countdownRemainingSeconds: number;
  private duelRemainingSeconds: number;
  private finishingRemainingSeconds: number;
  private playerScore = 0;
  private aiScore = 0;
  private outcome: DuelOutcome | null = null;

  constructor(
    durationSeconds: number = BALANCE.duelDurationSeconds,
    countdownSeconds: number = BALANCE.countdownSeconds,
    finishingSeconds: number = BALANCE.finishingSeconds,
  ) {
    this.duelDurationSeconds = sanitizeDuration(durationSeconds, BALANCE.duelDurationSeconds);
    this.countdownDurationSeconds = sanitizeDuration(countdownSeconds, BALANCE.countdownSeconds);
    this.finishingDurationSeconds = sanitizeDuration(finishingSeconds, BALANCE.finishingSeconds);
    this.countdownRemainingSeconds = this.countdownDurationSeconds;
    this.duelRemainingSeconds = this.duelDurationSeconds;
    this.finishingRemainingSeconds = this.finishingDurationSeconds;
  }

  getSnapshot(): DuelSnapshot {
    return {
      phase: this.phase,
      countdownRemainingSeconds: this.countdownRemainingSeconds,
      duelRemainingSeconds: this.duelRemainingSeconds,
      finishingRemainingSeconds: this.finishingRemainingSeconds,
      playerScore: this.playerScore,
      aiScore: this.aiScore,
      outcome: this.outcome,
    };
  }

  step(deltaSeconds: number, activeProjectileCount: number): void {
    if (this.phase === 'result') {
      return;
    }

    let remainingDelta = sanitizeDelta(deltaSeconds);
    if (remainingDelta === 0) {
      return;
    }

    const hasProjectiles = hasActiveProjectiles(activeProjectileCount);

    if (this.phase === 'countdown') {
      const consumed = Math.min(this.countdownRemainingSeconds, remainingDelta);
      this.countdownRemainingSeconds = Math.max(0, this.countdownRemainingSeconds - consumed);
      remainingDelta = Math.max(0, remainingDelta - consumed);

      if (this.countdownRemainingSeconds > TIME_EPSILON) {
        return;
      }

      this.countdownRemainingSeconds = 0;
      this.phase = 'playing';
    }

    if (this.phase === 'playing') {
      const consumed = Math.min(this.duelRemainingSeconds, remainingDelta);
      this.duelRemainingSeconds = Math.max(0, this.duelRemainingSeconds - consumed);
      remainingDelta = Math.max(0, remainingDelta - consumed);

      if (this.duelRemainingSeconds > TIME_EPSILON) {
        return;
      }

      this.duelRemainingSeconds = 0;
      if (!hasProjectiles || this.finishingDurationSeconds === 0) {
        this.finish();
        return;
      }

      this.phase = 'finishing';
      this.finishingRemainingSeconds = this.finishingDurationSeconds;
    }

    if (this.phase === 'finishing') {
      if (!hasProjectiles) {
        this.finish();
        return;
      }

      const consumed = Math.min(this.finishingRemainingSeconds, remainingDelta);
      this.finishingRemainingSeconds = Math.max(0, this.finishingRemainingSeconds - consumed);

      if (this.finishingRemainingSeconds <= TIME_EPSILON) {
        this.finish();
      }
    }
  }

  canThrow(): boolean {
    return this.phase === 'playing';
  }

  addScore(participant: Participant, points: number): void {
    if (this.phase !== 'playing' && this.phase !== 'finishing') {
      return;
    }
    if (!Number.isFinite(points) || points < 0) {
      return;
    }

    if (participant === 'player') {
      this.playerScore += points;
    } else if (participant === 'ai') {
      this.aiScore += points;
    }
  }

  private finish(): void {
    this.phase = 'result';
    this.countdownRemainingSeconds = 0;
    this.duelRemainingSeconds = 0;
    this.finishingRemainingSeconds = 0;

    if (this.playerScore > this.aiScore) {
      this.outcome = 'win';
    } else if (this.playerScore < this.aiScore) {
      this.outcome = 'loss';
    } else {
      this.outcome = 'draw';
    }
  }
}
