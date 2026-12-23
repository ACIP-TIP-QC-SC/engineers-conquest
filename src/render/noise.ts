/** Smooth random numbers for painting the ground: the same spot always gives the same value. Only for the screen. */

function hash(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}

/** 0..1, changing over about one unit of x and y. With `period` it repeats after that many units. */
export function noise(x: number, y: number, seed = 0, period = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let u = x - x0;
  let v = y - y0;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const wrap = (n: number): number => (period ? ((n % period) + period) % period : n);
  const [ax, bx, ay, by] = [wrap(x0), wrap(x0 + 1), wrap(y0), wrap(y0 + 1)];
  const top = hash(ax, ay, seed) * (1 - u) + hash(bx, ay, seed) * u;
  const low = hash(ax, by, seed) * (1 - u) + hash(bx, by, seed) * u;
  return top * (1 - v) + low * v;
}

/** Several sizes of noise laid over each other: `octaves` of them, each half as large and half as strong. */
export function fbm(x: number, y: number, octaves: number, seed = 0, period = 0): number {
  let sum = 0;
  let total = 0;
  let strong = 1;
  let f = 1;
  for (let k = 0; k < octaves; k++) {
    sum += noise(x * f, y * f, seed + k, period * f) * strong;
    total += strong;
    strong *= 0.5;
    f *= 2;
  }
  return sum / total;
}

/** Cells like cracked mud: the distance to the nearest and second-nearest seed, and the nearest one's own number. Repeats after `period`. */
export function cells(x: number, y: number, seed: number, period: number): [near: number, next: number, id: number] {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let near = 9;
  let next = 9;
  let id = 0;
  const wrap = (n: number): number => ((n % period) + period) % period;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const [cx, cy] = [wrap(x0 + dx), wrap(y0 + dy)];
      const d = Math.hypot(x0 + dx + hash(cx, cy, seed) - x, y0 + dy + hash(cx, cy, seed + 1) - y);
      if (d < near) {
        next = near;
        near = d;
        id = hash(cx, cy, seed + 2);
      } else if (d < next) next = d;
    }
  }
  return [near, next, id];
}

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 below `from`, 1 above `to`, smooth in between. */
export function smooth(from: number, to: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
