import { describe, expect, it } from 'vitest';
import * as F from '../../src/sim/fixed';

describe('fixed-point math', () => {
  it('converts whole numbers both ways', () => {
    expect(F.toFloat(F.fromInt(7))).toBe(7);
    expect(F.toFloat(F.fromInt(-3))).toBe(-3);
  });

  it('multiplies and divides', () => {
    expect(F.mul(F.fromFloat(1.5), F.fromInt(4))).toBe(F.fromInt(6));
    expect(F.div(F.fromInt(9), F.fromInt(4))).toBe(F.fromFloat(2.25));
  });

  it('takes exact square roots of perfect squares', () => {
    expect(F.sqrt(F.fromInt(16))).toBe(F.fromInt(4));
    expect(F.sqrt(F.fromFloat(0.25))).toBe(F.fromFloat(0.5));
    expect(F.sqrt(0)).toBe(0);
  });

  it('measures a 3-4-5 triangle', () => {
    expect(F.distance(0, 0, F.fromInt(3), F.fromInt(4))).toBe(F.fromInt(5));
  });

  it('takes whole-number square roots that match the exact answer', () => {
    const exact = (n: number): number => Number(bigSqrt(BigInt(n)));
    const samples = [0, 1, 2, 3, 4, 15, 16, 17, 99, 100, 101, 2 ** 31 - 1, 2 ** 32, 2 ** 40 + 12345, 2 ** 52 + 1, 2 ** 53 - 1];
    for (let i = 0; i < 5000; i++) samples.push((i * 2654435761) % 2 ** 36);
    for (const n of samples) expect(F.isqrt(n)).toBe(exact(n));
  });

  it('refuses division by zero', () => {
    expect(() => F.div(F.ONE, 0)).toThrow(RangeError);
  });
});

function bigSqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}
