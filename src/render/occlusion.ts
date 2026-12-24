/**
 * Shade where parts of a model meet: under a bonnet, between an arm and a body, along the foot of a wall.
 * It is worked out once, when a model is built, and kept in the colour of its corners, so it costs
 * nothing while playing. The model is filled into a coarse grid, and each corner looks round it.
 */

/** Ways to look: spread evenly over a ball. */
const LOOKS = 26;
const WX = new Float64Array(LOOKS);
const WY = new Float64Array(LOOKS);
const WZ = new Float64Array(LOOKS);
for (let k = 0; k < LOOKS; k++) {
  const y = 1 - (2 * (k + 0.5)) / LOOKS;
  const r = Math.sqrt(1 - y * y);
  WX[k] = Math.cos(k * 2.39996) * r;
  WY[k] = y;
  WZ[k] = Math.sin(k * 2.39996) * r;
}
/** How many cells far each look goes, the most cells in a grid, and the darkest a corner gets. */
const FAR = 7;
const MOST_CELLS = 260_000;
const DARKEST = 0.36;
const TURNING = 0.82;
/** A model that reaches this far below 0 flies: no ground is near it. */
const FLIES_BELOW = -0.12;

/**
 * Darkens `paint` (four numbers a corner; the last says when it gives light: 4 and more) by what stands round each corner.
 * Those for which `turns` is true go round and round, so they all get the same shade. */
export function shadeCorners(pos: readonly number[], nor: readonly number[], paint: number[], turns: (corner: number) => boolean): void {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pos.length; k++) {
    const a = k % 3;
    lo[a] = Math.min(lo[a]!, pos[k]!);
    hi[a] = Math.max(hi[a]!, pos[k]!);
  }
  if (!(hi[0]! > lo[0]!)) return;
  const span = [0, 1, 2].map((a) => hi[a]! - lo[a]!);
  const largest = Math.max(...span);
  const cell = Math.max(largest * 0.02, 0.026, Math.cbrt((span[0]! * span[1]! * span[2]!) / MOST_CELLS));
  const [nx, ny, nz] = span.map((s) => Math.ceil(s / cell) + 3) as [number, number, number];
  const full = new Uint8Array(nx * ny * nz);
  const ground = lo[1]! > FLIES_BELOW;

  // Fill the grid with the triangles.
  for (let t = 0; t < pos.length; t += 9) {
    const [ax, ay, az] = [pos[t]! - lo[0]!, pos[t + 1]! - lo[1]!, pos[t + 2]! - lo[2]!];
    const [ux, uy, uz] = [pos[t + 3]! - pos[t]!, pos[t + 4]! - pos[t + 1]!, pos[t + 5]! - pos[t + 2]!];
    const [vx, vy, vz] = [pos[t + 6]! - pos[t]!, pos[t + 7]! - pos[t + 1]!, pos[t + 8]! - pos[t + 2]!];
    const n = Math.min(160, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (cell * 0.8)) + 1);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      for (let j = 0; j <= n - i; j++) {
        const v = j / n;
        const gx = ((ax + ux * u + vx * v) / cell + 1) | 0;
        const gy = ((ay + uy * u + vy * v) / cell + 1) | 0;
        const gz = ((az + uz * u + vz * v) / cell + 1) | 0;
        full[(gy * nz + gz) * nx + gx] = 1;
      }
    }
  }

  // Where the ground is, in cells; a model in the air has none near.
  const floor = ground ? 1 - lo[1]! / cell : -Infinity;
  // Corners that lie in one spot and face one way are looked up once.
  const known = new Map<number, number>();
  for (let k = 0, c = 0; k < pos.length; k += 3, c += 4) {
    if (paint[c + 3]! >= 4) continue;
    if (turns(k / 3)) {
      for (const q of [c, c + 1, c + 2]) paint[q]! *= TURNING;
      continue;
    }
    const [px, py, pz, mx, my, mz] = [pos[k]!, pos[k + 1]!, pos[k + 2]!, nor[k]!, nor[k + 1]!, nor[k + 2]!];
    const at = ((Math.round((px - lo[0]!) * 300) * 2048 + Math.round((py - lo[1]!) * 300)) * 16384 + Math.round((pz - lo[2]!) * 300)) * 343;
    const key = at + Math.round(mx * 3 + 3) * 49 + Math.round(my * 3 + 3) * 7 + Math.round(mz * 3 + 3);
    let light = known.get(key);
    if (light === undefined) {
      let open = 0;
      let all = 0;
      // From a little off the surface, so that it doesn't shade itself.
      const gx0 = (px - lo[0]!) / cell + 1 + mx * 1.7;
      const gy0 = (py - lo[1]!) / cell + 1 + my * 1.7;
      const gz0 = (pz - lo[2]!) / cell + 1 + mz * 1.7;
      // Written plainly, without arrays: this runs millions of times when a match opens.
      for (let w = 0; w < LOOKS; w++) {
        const wx = WX[w]!;
        const wy = WY[w]!;
        const wz = WZ[w]!;
        const facing = wx * mx + wy * my + wz * mz;
        if (facing < 0.12) continue;
        // More light comes from above than from the sides.
        const weight = facing * (0.7 + 0.3 * wy);
        all += weight;
        let seen = 1;
        // In cells of the grid, one step at a time.
        let x = gx0;
        let y = gy0;
        let z = gz0;
        for (let s = 1; s <= FAR; s++) {
          x += wx;
          y += wy;
          z += wz;
          if (y < floor) {
            seen = Math.min(1, 0.45 + s * 0.07);
            break;
          }
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
          if (full[((y | 0) * nz + (z | 0)) * nx + (x | 0)]) {
            seen = (s - 1) / FAR;
            break;
          }
        }
        open += weight * seen;
      }
      const share = all > 0 ? open / all : 1;
      light = DARKEST + (1 - DARKEST) * Math.min(1, share * 1.12);
      known.set(key, light);
    }
    paint[c]! *= light;
    paint[c + 1]! *= light;
    paint[c + 2]! *= light;
  }
}
