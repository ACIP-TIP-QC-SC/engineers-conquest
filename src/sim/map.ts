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

  constructor(size: number, rocks: readonly Rect[], spawn: Rect) {
    this.size = size;
    this.blocked = new Uint8Array(size * size);
    for (const [x, y, w, h] of rocks) {
      for (let ty = y; ty < y + h; ty++) {
        for (let tx = x; tx < x + w; tx++) {
          if (tx >= 0 && ty >= 0 && tx < size && ty < size) this.blocked[ty * size + tx] = 1;
        }
      }
    }
    this.reachable = this.flood(spawn[1] * size + spawn[0]);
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
