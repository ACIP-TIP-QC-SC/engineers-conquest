import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/sim/rng';

describe('seeded random numbers', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 1000; i++) expect(a.nextU32()).toBe(b.nextU32());
  });

  it('gives a different sequence for a different seed', () => {
    expect(new Rng(1).nextU32()).not.toBe(new Rng(2).nextU32());
  });

  it('stays within range', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const n = rng.nextInt(10);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(10);
    }
  });

  it('never gets stuck on a zero seed', () => {
    expect(new Rng(0).nextU32()).not.toBe(0);
  });
});
