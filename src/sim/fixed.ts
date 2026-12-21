/**
 * Fixed-point math (Q16.16) for the game rules.
 *
 * Rules use whole numbers only, never floating point, so the same commands
 * give exactly the same result on every device and every run. That keeps bugs
 * repeatable, makes replays possible, and leaves room for online play.
 */

export type Fixed = number; // a 32-bit integer holding value * 65536

export const FRACTION_BITS = 16;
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

/** Integer square root of a fixed value (result is fixed). Deterministic, no Math.sqrt. */
export function sqrt(a: Fixed): Fixed {
  if (a < 0) throw new RangeError('fixed-point sqrt of a negative number');
  // sqrt(a / 2^16) * 2^16 = sqrt(a * 2^16), found with integer Newton steps.
  const n = BigInt(a) << 16n;
  if (n < 2n) return Number(n);
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return Number(x) | 0;
}

/** Distance between two points, in fixed units. */
export function distance(ax: Fixed, ay: Fixed, bx: Fixed, by: Fixed): Fixed {
  const dx = ax - bx;
  const dy = ay - by;
  // Square in float64: exact while |dx|,|dy| < 2^26 (1,024 tiles), then shift down.
  return sqrt(Math.floor((dx * dx + dy * dy) / ONE));
}
