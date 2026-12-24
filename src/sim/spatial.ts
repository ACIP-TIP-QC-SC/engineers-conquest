import * as F from './fixed';

/**
 * A grid of map buckets for finding nearby units quickly. Rebuilt every rules
 * update with a counting sort, so units sit in each bucket in ID order and
 * every search visits them in the same order on every device.
 */
export class BucketGrid {
  readonly bucketTiles: number;
  readonly side: number;
  /** start[b]..start[b + 1] indexes `items` for bucket b. */
  readonly start: Int32Array;
  items: Int32Array;
  /** For each bucket, a bit for every side with a unit in it (after noteSides). */
  readonly holds: Int32Array;
  private readonly cursor: Int32Array;
  private readonly shift: number;

  constructor(mapTiles: number, bucketTilesLog2: number) {
    this.bucketTiles = 1 << bucketTilesLog2;
    this.shift = F.FRACTION_BITS + bucketTilesLog2;
    this.side = Math.ceil(mapTiles / this.bucketTiles);
    this.start = new Int32Array(this.side * this.side + 1);
    this.items = new Int32Array(0);
    this.cursor = new Int32Array(this.side * this.side);
    this.holds = new Int32Array(this.side * this.side);
  }

  /** Notes which sides have units in each bucket. Call after rebuild. */
  noteSides(team: Uint8Array | Int8Array | Int32Array, sideOf: ArrayLike<number>): void {
    const { start, items, holds } = this;
    for (let b = 0; b < holds.length; b++) {
      let bits = 0;
      for (let k = start[b]!, end = start[b + 1]!; k < end; k++) bits |= 1 << sideOf[team[items[k]!]!]!;
      holds[b] = bits;
    }
  }

  bucketCoord(v: F.Fixed): number {
    const b = v >> this.shift;
    return b < 0 ? 0 : b >= this.side ? this.side - 1 : b;
  }

  /** Sorts the units with alive[i] = 1 into buckets. */
  rebuild(x: Int32Array, y: Int32Array, alive: Uint8Array, count: number): void {
    if (this.items.length < count) this.items = new Int32Array(count);
    const start = this.start;
    start.fill(0);
    for (let i = 0; i < count; i++) {
      if (!alive[i]) continue;
      start[this.bucketCoord(y[i]!) * this.side + this.bucketCoord(x[i]!) + 1]!++;
    }
    for (let b = 1; b < start.length; b++) start[b]! += start[b - 1]!;
    const cursor = this.cursor;
    cursor.set(start.subarray(0, cursor.length));
    for (let i = 0; i < count; i++) {
      if (!alive[i]) continue;
      const b = this.bucketCoord(y[i]!) * this.side + this.bucketCoord(x[i]!);
      this.items[cursor[b]!++] = i;
    }
  }
}
