import { describe, expect, it } from 'vitest';
import * as A from '../../src/sim/angle';

const toRad = (a: number): number => (a * 2 * Math.PI) / A.TURN;

describe('angle table', () => {
  it('matches sine and cosine to within one step of 1/1024', () => {
    for (let a = 0; a < A.TURN; a++) {
      expect(Math.abs(A.sin(a) - Math.sin(toRad(a)) * 1024)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(A.cos(a) - Math.cos(toRad(a)) * 1024)).toBeLessThanOrEqual(0.5);
    }
  });

  it('wraps negative and large angles', () => {
    expect(A.sin(-1024)).toBe(-1024);
    expect(A.sin(1024 + 4096 * 3)).toBe(1024);
    expect(A.cos(2048)).toBe(-1024);
  });

  it('finds the angle of any vector to within two steps', () => {
    for (let i = 0; i < 2000; i++) {
      const dx = ((i * 7919) % 4001) - 2000;
      const dy = ((i * 104729) % 4001) - 2000;
      if (dx === 0 && dy === 0) continue;
      const expected = ((Math.atan2(dy, dx) / (2 * Math.PI)) * A.TURN + A.TURN) % A.TURN;
      const err = Math.abs(A.diff(Math.round(expected) & 4095, A.atan2(dy, dx)));
      expect(err).toBeLessThanOrEqual(2);
    }
    expect(A.atan2(0, 5)).toBe(0);
    expect(A.atan2(5, 0)).toBe(1024);
    expect(A.atan2(0, -5)).toBe(2048);
    expect(A.atan2(-5, 0)).toBe(3072);
  });

  it('turns the short way round', () => {
    expect(A.diff(4000, 100)).toBe(196);
    expect(A.diff(100, 4000)).toBe(-196);
    expect(A.turnToward(4000, 100, 50)).toBe(4050);
    expect(A.turnToward(4000, 100, 500)).toBe(100);
  });
});
