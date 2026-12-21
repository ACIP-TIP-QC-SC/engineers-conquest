import * as F from './fixed';
import type { Rect } from './config';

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
   * Recomputes reachable ground as the largest connected open area (the lowest
   * tile wins a tie), so a building on a start tile can't cut the map off.
   */
  refresh(): void {
    const cells = this.size * this.size;
    const label = new Int32Array(cells).fill(-1);
    let best = -1;
    let bestSize = 0;
    for (let c = 0; c < cells; c++) {
      if (this.blocked[c] || label[c]! >= 0) continue;
      const area = this.flood(c);
      let n = 0;
      for (let k = 0; k < cells; k++) {
        if (area[k]) {
          label[k] = c;
          n++;
        }
      }
      if (n > bestSize) {
        bestSize = n;
        best = c;
      }
    }
    for (let c = 0; c < cells; c++) this.reachable[c] = best >= 0 && label[c] === best ? 1 : 0;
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
