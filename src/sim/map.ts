import * as F from './fixed';
import type { Rect } from './config';

/** Neighbour offsets, in a fixed order so ties always break the same way. */
export const DIR_X = [1, -1, 0, 0, 1, -1, 1, -1] as const;
export const DIR_Y = [0, 0, 1, -1, 1, 1, -1, -1] as const;

/** Size classes for routes: soldiers fit through a gap of one tile, tanks need two. */
export const SMALL = 0;
export const WIDE = 1;

/**
 * The tile grid: which tiles are blocked by rock, and which open tiles can be
 * reached from the first spawn area. Tile (tx, ty) is cell ty * size + tx.
 */
export class TileMap {
  readonly size: number;
  readonly blocked: Uint8Array;
  /** 1 where an open tile is connected to the first spawn area. */
  readonly reachable: Uint8Array;
  /** Building standing on each tile (match mode), or -1. Buildings block like rock. */
  readonly building: Int32Array;
  /** 1 where the map itself is blocked (rock, city blocks, forest), whatever stands on it. */
  readonly rock: Uint8Array;
  /**
   * Per size class (SMALL, WIDE): bit d set when a unit may step from a tile in
   * direction d. Wide units (tanks) need a gap of two tiles; soldiers fit through one.
   */
  readonly steps: readonly [Uint8Array, Uint8Array];
  /** Per size class: the connected area each tile belongs to (its lowest tile), or -1. */
  readonly region: readonly [Int32Array, Int32Array];
  /** Per size class: the largest connected area. */
  readonly mainRegion: [number, number] = [-1, -1];

  constructor(size: number, rocks: readonly Rect[], spawn: Rect) {
    this.size = size;
    this.blocked = new Uint8Array(size * size);
    this.building = new Int32Array(size * size).fill(-1);
    for (const [x, y, w, h] of rocks) {
      for (let ty = y; ty < y + h; ty++) {
        for (let tx = x; tx < x + w; tx++) {
          if (tx >= 0 && ty >= 0 && tx < size && ty < size) this.blocked[ty * size + tx] = 1;
        }
      }
    }
    this.rock = this.blocked.slice();
    this.steps = [new Uint8Array(size * size), new Uint8Array(size * size)];
    this.region = [new Int32Array(size * size), new Int32Array(size * size)];
    this.relabel();
    this.reachable = this.flood(spawn[1] * size + spawn[0]);
  }

  /** Puts building `id` on a rectangle of tiles, or clears it with -1. Call refresh() after. */
  setFootprint(tx: number, ty: number, w: number, h: number, id: number): void {
    for (let y = ty; y < ty + h; y++) {
      for (let x = tx; x < tx + w; x++) {
        if (x < 0 || y < 0 || x >= this.size || y >= this.size) continue;
        const c = y * this.size + x;
        this.building[c] = id;
        this.blocked[c] = this.rock[c] || id >= 0 ? 1 : 0;
      }
    }
  }

  /**
   * Recomputes which steps are open, the connected areas, and reachable ground:
   * the largest connected open area (the lowest tile wins a tie), so a building
   * on a start tile can't cut the map off.
   */
  refresh(): void {
    this.relabel();
    const small = this.region[SMALL];
    const main = this.mainRegion[SMALL];
    for (let c = 0; c < small.length; c++) this.reachable[c] = main >= 0 && small[c] === main ? 1 : 0;
  }

  /** Works out steps and areas from the blocked tiles (nothing here needs saving). */
  relabel(): void {
    this.findSteps();
    this.label(SMALL);
    this.label(WIDE);
  }

  private findSteps(): void {
    const size = this.size;
    const [small, wide] = this.steps;
    for (let c = 0; c < size * size; c++) {
      small[c] = 0;
      wide[c] = 0;
      if (this.blocked[c]) continue;
      const tx = c % size;
      const ty = (c - tx) / size;
      const open = (dx: number, dy: number): boolean => !this.isBlocked(tx + dx, ty + dy);
      for (let d = 0; d < 8; d++) {
        const dx = DIR_X[d]!;
        const dy = DIR_Y[d]!;
        if (!open(dx, dy)) continue;
        if (dx !== 0 && dy !== 0) {
          // No cutting corners past rock.
          if (!open(dx, 0) || !open(0, dy)) continue;
          small[c]! |= 1 << d;
          wide[c]! |= 1 << d;
        } else {
          small[c]! |= 1 << d;
          // A wide unit needs the two tiles on one side of the step open as well.
          const a = dx !== 0 ? open(0, 1) && open(dx, 1) : open(1, 0) && open(1, dy);
          const b = dx !== 0 ? open(0, -1) && open(dx, -1) : open(-1, 0) && open(-1, dy);
          if (a || b) wide[c]! |= 1 << d;
        }
      }
      // Pinched between two corners, a tile is too tight to cross.
      if ((!open(1, -1) && !open(-1, 1)) || (!open(-1, -1) && !open(1, 1))) wide[c] = 0;
    }
    // Steps go both ways: drop steps into tiles that have none.
    for (let c = 0; c < size * size; c++) {
      for (let d = 0; d < 8; d++) {
        if (wide[c]! & (1 << d) && wide[c + DIR_Y[d]! * size + DIR_X[d]!] === 0) wide[c]! &= ~(1 << d);
      }
    }
  }

  private label(cls: number): void {
    const steps = this.steps[cls]!;
    const region = this.region[cls]!;
    const cells = this.size * this.size;
    const queue = new Int32Array(cells);
    region.fill(-1);
    let best = -1;
    let bestSize = 0;
    for (let c = 0; c < cells; c++) {
      if (region[c]! >= 0 || this.blocked[c] || (cls === WIDE && steps[c] === 0)) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = c;
      region[c] = c;
      while (head < tail) {
        const at = queue[head++]!;
        for (let d = 0; d < 8; d++) {
          if (!(steps[at]! & (1 << d))) continue;
          const n = at + DIR_Y[d]! * this.size + DIR_X[d]!;
          if (region[n]! >= 0) continue;
          region[n] = c;
          queue[tail++] = n;
        }
      }
      if (tail > bestSize) {
        bestSize = tail;
        best = c;
      }
    }
    this.mainRegion[cls] = best;
  }

  /**
   * The tile nearest (x, y) in connected area `want` for size class `cls` (with
   * want -1, in any area), or -1. The tile (x, y) stands on wins when it fits.
   */
  nearestIn(cls: number, want: number, x: F.Fixed, y: F.Fixed, maxRing = this.size): number {
    const region = this.region[cls]!;
    const fits = (c: number): boolean => (want < 0 ? region[c]! >= 0 : region[c] === want);
    const at = this.cellAt(x, y);
    if (fits(at)) return at;
    const tx = at % this.size;
    const ty = (at - tx) / this.size;
    for (let r = 1; r <= maxRing; r++) {
      let best = -1;
      let bestD = 0;
      for (let dy = -r; dy <= r; dy++) {
        const edge = dy === -r || dy === r;
        for (let dx = -r; dx <= r; dx += edge ? 1 : 2 * r) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= this.size || ny >= this.size) continue;
          const c = ny * this.size + nx;
          if (!fits(c)) continue;
          const d = F.distance(x, y, F.fromInt(nx) + F.HALF, F.fromInt(ny) + F.HALF);
          if (best < 0 || d < bestD) {
            best = c;
            bestD = d;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  isBlocked(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.size || ty >= this.size) return true;
    return this.blocked[ty * this.size + tx] === 1;
  }

  /** Tile index holding a fixed-point position. */
  cellAt(x: F.Fixed, y: F.Fixed): number {
    const tx = Math.min(this.size - 1, Math.max(0, x >> F.FRACTION_BITS));
    const ty = Math.min(this.size - 1, Math.max(0, y >> F.FRACTION_BITS));
    return ty * this.size + tx;
  }

  private flood(start: number): Uint8Array {
    const seen = new Uint8Array(this.size * this.size);
    if (this.blocked[start]) return seen;
    const queue = new Int32Array(this.size * this.size);
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const c = queue[head++]!;
      const tx = c % this.size;
      const ty = (c - tx) / this.size;
      const next = [
        [tx + 1, ty],
        [tx - 1, ty],
        [tx, ty + 1],
        [tx, ty - 1],
      ] as const;
      for (const [nx, ny] of next) {
        if (this.isBlocked(nx, ny)) continue;
        const n = ny * this.size + nx;
        if (seen[n]) continue;
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
    return seen;
  }
}
