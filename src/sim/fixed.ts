/**
 * Fixed-point math for the game rules: 1 tile = 1,024 sub-tiles (10 fraction bits).
 *
 * Rules use whole numbers only, never floating point, so the same commands
 * give exactly the same result on every device and every run. That keeps bugs
 * repeatable, makes replays possible, and leaves room for online play.
 */

export type Fixed = number; // a 32-bit integer holding value * 1024

export const FRACTION_BITS = 10;
export const ONE: Fixed = 1 << FRACTION_BITS;
export const HALF: Fixed = ONE >> 1;

export function fromInt(n: number): Fixed {
  return (n << FRACTION_BITS) | 0;
}

/** Only for data loading and tests: rounds a decimal to the nearest fixed value. */
export function fromFloat(x: number): Fixed {
  return Math.round(x * ONE) | 0;
}

/** Only for drawing: rules must never read this back. */
export function toFloat(f: Fixed): number {
  return f / ONE;
}

export function add(a: Fixed, b: Fixed): Fixed {
  return (a + b) | 0;
}

export function sub(a: Fixed, b: Fixed): Fixed {
  return (a - b) | 0;
}

/** Multiply, truncating toward negative infinity; exact for |a*b| < 2^53. */
export function mul(a: Fixed, b: Fixed): Fixed {
  return Math.floor((a * b) / ONE) | 0;
}

export function div(a: Fixed, b: Fixed): Fixed {
  if (b === 0) throw new RangeError('fixed-point division by zero');
  return Math.floor((a * ONE) / b) | 0;
}

const TWO_32 = 0x100000000;
/** For 0 to 255: the smallest whole number whose square is larger. */
const ROOT_ABOVE = new Uint8Array(256);
for (let n = 0, r = 1; n < 256; n++) {
  if (r * r <= n) r++;
  ROOT_ABOVE[n] = r;
}

/**
 * Whole-number square root: the largest r with r * r <= n, for 0 <= n < 2^53.
 * Integer Newton steps; each division is exact after Math.floor because every
 * value stays below 2^53. Deterministic, no Math.sqrt.
 */
export function isqrt(n: number): number {
  if (n < 0) throw new RangeError('square root of a negative number');
  if (n < 2) return n;
  // Start a little above the root: the root of the number's first bits, rounded up.
  const bits = n < TWO_32 ? 32 - Math.clz32(n) : 64 - Math.clz32(Math.floor(n / TWO_32));
  const half = bits > 8 ? (bits - 7) >> 1 : 0;
  const scale = 1 << half;
  let x = ROOT_ABOVE[Math.floor(n / scale / scale)]! * scale;
  for (;;) {
    const y = Math.floor((x + Math.floor(n / x)) / 2);
    if (y >= x) return x;
    x = y;
  }
}

/** Square root of a fixed value (result is fixed). */
export function sqrt(a: Fixed): Fixed {
  if (a < 0) throw new RangeError('fixed-point sqrt of a negative number');
  // sqrt(a / ONE) * ONE = sqrt(a * ONE)
  return isqrt(a * ONE) | 0;
}

/** Distance between two points, in fixed units (rounded down). */
export function distance(ax: Fixed, ay: Fixed, bx: Fixed, by: Fixed): Fixed {
  const dx = ax - bx;
  const dy = ay - by;
  // Squares are exact in float64 while |dx|, |dy| < 2^26 sub-tiles (65,536 tiles).
  return isqrt(dx * dx + dy * dy) | 0;
}
