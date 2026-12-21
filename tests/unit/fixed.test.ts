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

  it('refuses division by zero', () => {
    expect(() => F.div(F.ONE, 0)).toThrow(RangeError);
  });
});
