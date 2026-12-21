/**
 * Seeded random numbers for the game rules (xorshift32).
 * The same seed always gives the same sequence on every device.
 * Never use Math.random() in rules code.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    // Zero would lock xorshift at zero forever.
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  /** Next unsigned 32-bit integer. */
  nextU32(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state;
  }

  /** Integer in [0, max). */
  nextInt(max: number): number {
    if (max <= 0) throw new RangeError('max must be positive');
    return this.nextU32() % max;
  }

  /** Carries on from a saved state. */
  restore(state: number): void {
    this.state = state >>> 0 || 0x9e3779b9;
  }

  /** Current state, for saving and checksums. */
  get seed(): number {
    return this.state;
  }
}
