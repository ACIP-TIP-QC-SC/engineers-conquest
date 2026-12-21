import * as F from './fixed';
import type { Fixed } from './fixed';
import { Rng } from './rng';

/**
 * Placeholder rules for Phase 0: units drive to random waypoints on an open map.
 * Phase 1 (stress test) adds avoidance and firing; later phases replace this
 * with the real game rules. Everything here is deterministic.
 */

export const MAP_TILES = 128;
const SPEED: Fixed = F.fromFloat(0.25); // tiles per tick (3.75 tiles a second)
const ARRIVE: Fixed = F.fromFloat(0.5);

export class World {
  tick = 0;
  readonly rng: Rng;
  private x: Int32Array;
  private y: Int32Array;
  private tx: Int32Array;
  private ty: Int32Array;
  private count = 0;

  constructor(seed: number, unitCount: number) {
    this.rng = new Rng(seed);
    this.x = new Int32Array(0);
    this.y = new Int32Array(0);
    this.tx = new Int32Array(0);
    this.ty = new Int32Array(0);
    this.setUnitCount(unitCount);
  }

  get unitCount(): number {
    return this.count;
  }

  setUnitCount(n: number): void {
    const grow = (a: Int32Array): Int32Array => {
      const b = new Int32Array(n);
      b.set(a.subarray(0, Math.min(a.length, n)));
      return b;
    };
    const old = this.count;
    this.x = grow(this.x);
    this.y = grow(this.y);
    this.tx = grow(this.tx);
    this.ty = grow(this.ty);
    this.count = n;
    for (let i = old; i < n; i++) {
      this.x[i] = this.randomCoord();
      this.y[i] = this.randomCoord();
      this.pickTarget(i);
    }
  }

  step(): void {
    for (let i = 0; i < this.count; i++) {
      const x = this.x[i]!;
      const y = this.y[i]!;
      const tx = this.tx[i]!;
      const ty = this.ty[i]!;
      const d = F.distance(x, y, tx, ty);
      if (d <= ARRIVE) {
        this.pickTarget(i);
        continue;
      }
      const stepLen = d < SPEED ? d : SPEED;
      this.x[i] = F.add(x, F.div(F.mul(F.sub(tx, x), stepLen), d));
      this.y[i] = F.add(y, F.div(F.mul(F.sub(ty, y), stepLen), d));
    }
    this.tick++;
  }

  /** Positions in tiles, for drawing. */
  writePositions(out: Float32Array): void {
    for (let i = 0; i < this.count; i++) {
      out[i * 2] = F.toFloat(this.x[i]!);
      out[i * 2 + 1] = F.toFloat(this.y[i]!);
    }
  }

  writeHeadings(out: Float32Array): void {
    for (let i = 0; i < this.count; i++) {
      out[i] = Math.atan2(F.toFloat(this.ty[i]! - this.y[i]!), F.toFloat(this.tx[i]! - this.x[i]!));
    }
  }

  /** FNV-1a hash of the whole rules state: equal checksums mean identical games. */
  checksum(): number {
    let h = 0x811c9dc5;
    const mix = (v: number): void => {
      h = Math.imul(h ^ (v & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 8) & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 16) & 0xff), 0x01000193);
      h = Math.imul(h ^ (v >>> 24), 0x01000193);
    };
    mix(this.tick);
    mix(this.rng.seed);
    for (let i = 0; i < this.count; i++) {
      mix(this.x[i]!);
      mix(this.y[i]!);
      mix(this.tx[i]!);
      mix(this.ty[i]!);
    }
    return h >>> 0;
  }

  private randomCoord(): Fixed {
    return this.rng.nextInt(MAP_TILES * F.ONE);
  }

  private pickTarget(i: number): void {
    this.tx[i] = this.randomCoord();
    this.ty[i] = this.randomCoord();
  }
}
