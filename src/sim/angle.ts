import { ATAN_TABLE, SIN_QUARTER } from './angle-tables';

/**
 * Whole-number angles for the game rules. A full turn is 4,096 steps.
 * Angle 0 points along +x and angles grow toward +y. Sine and cosine come
 * from a lookup table (scaled by 1,024, like fixed.ts), never from Math.sin.
 */

export type Angle = number;

export const TURN = 4096;
export const HALF_TURN = 2048;
export const QUARTER_TURN = 1024;
const MASK = TURN - 1;

/** Wraps any whole number into 0..4095. */
export function wrap(a: number): Angle {
  return a & MASK;
}

/** sin(a), scaled by 1,024. */
export function sin(a: Angle): number {
  const t = a & MASK;
  if (t < QUARTER_TURN) return SIN_QUARTER[t]!;
  if (t < HALF_TURN) return SIN_QUARTER[HALF_TURN - t]!;
  if (t < HALF_TURN + QUARTER_TURN) return -SIN_QUARTER[t - HALF_TURN]!;
  return -SIN_QUARTER[TURN - t]!;
}

/** cos(a), scaled by 1,024. */
export function cos(a: Angle): number {
  return sin(a + QUARTER_TURN);
}

/** Angle of the vector (dx, dy), 0..4095. Returns 0 for (0, 0). */
export function atan2(dy: number, dx: number): Angle {
  if (dx === 0 && dy === 0) return 0;
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  // Angle within the first octant, from the ratio of the smaller side to the larger.
  let a: number;
  if (ay <= ax) {
    a = ATAN_TABLE[Math.floor((ay * 1024) / ax)]!;
  } else {
    a = QUARTER_TURN - ATAN_TABLE[Math.floor((ax * 1024) / ay)]!;
  }
  if (dx < 0) a = HALF_TURN - a;
  if (dy < 0) a = TURN - a;
  return a & MASK;
}

/** Signed shortest difference to - from, in -2048..2047. */
export function diff(from: Angle, to: Angle): number {
  return ((to - from + HALF_TURN) & MASK) - HALF_TURN;
}

/** Turns `from` toward `to` by at most `rate` steps. */
export function turnToward(from: Angle, to: Angle, rate: number): Angle {
  const d = diff(from, to);
  if (d > rate) return (from + rate) & MASK;
  if (d < -rate) return (from - rate) & MASK;
  return to & MASK;
}
