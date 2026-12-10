export class SeededRandom {
  private state = 0;

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number): void {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return 0;
    }
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    return low + (high - low) * this.next();
  }
}
