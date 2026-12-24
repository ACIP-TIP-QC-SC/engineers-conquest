import * as F from './fixed';
import { ROUGH, type Ground } from './terrain';

/** Ground of at least this many tiles is a piece of the map of its own, once a bridge fell. */
const PIECE = 200;

/** Neighbour offsets, in a fixed order so ties always break the same way. */
export const DIR_X = [1, -1, 0, 0, 1, -1, 1, -1] as const;
export const DIR_Y = [0, 0, 1, -1, 1, 1, -1, -1] as const;

/** Size classes for routes: soldiers fit through a gap of one tile, tanks need two. */
export const SMALL = 0;
export const WIDE = 1;
/** Wide units that rough ground stops as well (most harvesters). */
export const HAUL = 2;
/** Aircraft, which fly over everything. */
export const AIR = 3;

/**
 * The tile grid: which tiles are blocked by rock, and which open tiles can be
 * reached from the first spawn area. Tile (tx, ty) is cell ty * width + tx.
 */
export class TileMap {
  readonly width: number;
  readonly height: number;
  readonly ground: Ground;
  readonly blocked: Uint8Array;
  /** 1 where an open tile is connected to the first spawn area. */
  readonly reachable: Uint8Array;
  /** Building standing on each tile (match mode), or -1. Buildings block like rock. */
  readonly building: Int32Array;
  /** 1 where the map itself is blocked (rock, city blocks, forest), whatever stands on it. */
  readonly rock: Uint8Array;
  /** 1 where a live fence keeps soldiers out (vehicles pass), on a side's own map. Call refresh() after changing it. */
  readonly fence: Uint8Array;
  /** 1 where this tile or one of the eight round it is blocked, rough or fenced: everywhere else there is nothing to run into. */
  readonly near: Uint8Array;
  /** Goes up with every change, so that what was worked out from the map can be told to be out of date. */
  version = 1;
  /**
   * Per size class (SMALL, WIDE, HAUL): bit d set when a unit may step from a tile in
   * direction d. Wide units (tanks) need a gap of two tiles; soldiers fit through one.
   */
  readonly steps: readonly [Uint8Array, Uint8Array, Uint8Array];
  /** Per size class (and AIR): the connected area each tile belongs to (its lowest tile), or -1. */
  readonly region: readonly [Int32Array, Int32Array, Int32Array, Int32Array];
  /** Per size class: the largest connected area. */
  readonly mainRegion: [number, number, number, number] = [-1, -1, -1, 0];
  /** True once a bridge fell: every large piece of ground then counts as reachable, not only the largest. */
  split = false;

  /** Kept between uses, so working out the areas makes no garbage. */
  private readonly queue: Int32Array;

  /** `start`: a tile of the first spawn area. */
  constructor(ground: Ground, start: number) {
    const { width, height } = ground;
    const cells = width * height;
    this.ground = ground;
    this.width = width;
    this.height = height;
    this.building = new Int32Array(cells).fill(-1);
    this.rock = ground.rock;
    this.fence = new Uint8Array(cells);
    this.near = new Uint8Array(cells);
    this.blocked = ground.rock.slice();
    this.queue = new Int32Array(cells);
    const steps = [new Uint8Array(cells), new Uint8Array(cells)] as const;
    const region = [new Int32Array(cells), new Int32Array(cells)] as const;
    // Without rough ground, harvesters go where other vehicles go.
    this.steps = [...steps, ground.hasRough ? new Uint8Array(cells) : steps[WIDE]];
    // For aircraft the whole map is one open area.
    this.region = [...region, ground.hasRough ? new Int32Array(cells) : region[WIDE], new Int32Array(cells)];
    this.relabel();
    this.reachable = this.flood(start);
  }

  /** Puts building `id` on a rectangle of tiles, or clears it with -1. Call refresh() after. */
  setFootprint(tx: number, ty: number, w: number, h: number, id: number): void {
    this.version++;
    for (let y = ty; y < ty + h; y++) {
      for (let x = tx; x < tx + w; x++) {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
        const c = y * this.width + x;
        this.building[c] = id;
        this.blocked[c] = this.rock[c] || id >= 0 ? 1 : 0;
        if (this.blocked[c]) this.markNear(c);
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
    if (this.split) {
      const sizes = new Map<number, number>();
      for (const r of small) if (r >= 0) sizes.set(r, (sizes.get(r) ?? 0) + 1);
      for (let c = 0; c < small.length; c++) this.reachable[c] = small[c]! >= 0 && sizes.get(small[c]!)! >= PIECE ? 1 : 0;
      return;
    }
    for (let c = 0; c < small.length; c++) this.reachable[c] = main >= 0 && small[c] === main ? 1 : 0;
  }

  /** Works out steps and areas from the blocked tiles (nothing here needs saving). */
  relabel(): void {
    this.version++;
    const rough = this.ground.hasRough;
    const fenced = this.fence.includes(1);
    this.findSteps(fenced ? -1 : SMALL, WIDE, false);
    if (fenced) this.findSteps(SMALL, -1, false);
    if (rough) this.findSteps(-1, HAUL, true);
    this.label(SMALL);
    this.label(WIDE);
    if (rough) this.label(HAUL);
    else this.mainRegion[HAUL] = this.mainRegion[WIDE];
    this.findNear();
  }

  private findNear(): void {
    const { blocked, fence, near } = this;
    const kind = this.ground.kind;
    near.fill(0);
    for (let c = 0; c < blocked.length; c++) {
      if (!blocked[c] && !fence[c] && kind[c] !== ROUGH) continue;
      this.markNear(c);
    }
  }

  private markNear(c: number): void {
    const { width, height, near } = this;
    const x = c % width;
    const y = (c - x) / width;
    for (let ty = Math.max(0, y - 1); ty <= Math.min(height - 1, y + 1); ty++) {
      for (let tx = Math.max(0, x - 1); tx <= Math.min(width - 1, x + 1); tx++) near[ty * width + tx] = 1;
    }
  }

  /** Steps for soldiers (`one`) and for vehicles (`two`), -1 for none; with `rough`, rough ground is closed too. Live fences close ground to soldiers done on their own. */
  private findSteps(one: number, two: number, rough: boolean): void {
    const { width, height, blocked } = this;
    const small = one < 0 ? null : this.steps[one]!;
    const wide = two < 0 ? null : this.steps[two]!;
    const fence = two < 0 ? this.fence : null;
    const kind = this.ground.kind;
    // A frame of closed tiles round the map, so its edge needs no special care.
    const w2 = width + 2;
    const shut = new Uint8Array(w2 * (height + 2)).fill(1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const c = y * width + x;
        if (!blocked[c] && !(rough && kind[c] === ROUGH) && !fence?.[c]) shut[(y + 1) * w2 + x + 1] = 0;
      }
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const c = y * width + x;
        const s = (y + 1) * w2 + x + 1;
        if (small) small[c] = 0;
        if (wide) wide[c] = 0;
        if (shut[s]) continue;
        const e = !shut[s + 1];
        const w = !shut[s - 1];
        const d = !shut[s + w2];
        const u = !shut[s - w2];
        const de = !shut[s + w2 + 1];
        const dw = !shut[s + w2 - 1];
        const ue = !shut[s - w2 + 1];
        const uw = !shut[s - w2 - 1];
        // Bits follow DIR_X and DIR_Y. A diagonal step may not cut a corner.
        const diag = (de && e && d ? 16 : 0) | (dw && w && d ? 32 : 0) | (ue && e && u ? 64 : 0) | (uw && w && u ? 128 : 0);
        if (small) small[c] = (e ? 1 : 0) | (w ? 2 : 0) | (d ? 4 : 0) | (u ? 8 : 0) | diag;
        if (!wide) continue;
        // Pinched between two corners, a tile is too tight for a wide unit to cross.
        if ((!ue && !dw) || (!uw && !de)) continue;
        // A wide unit needs the two tiles on one side of the step open as well.
        wide[c] =
          (e && ((d && de) || (u && ue)) ? 1 : 0) |
          (w && ((d && dw) || (u && uw)) ? 2 : 0) |
          (d && ((e && de) || (w && dw)) ? 4 : 0) |
          (u && ((e && ue) || (w && uw)) ? 8 : 0) |
          diag;
      }
    }
    if (!wide) return;
    // Steps go both ways: drop steps into tiles that have none.
    for (let c = 0; c < wide.length; c++) {
      if (wide[c] === 0) continue;
      for (let d = 0; d < 8; d++) {
        if (wide[c]! & (1 << d) && wide[c + DIR_Y[d]! * width + DIR_X[d]!] === 0) wide[c]! &= ~(1 << d);
      }
    }
  }

  private label(cls: number): void {
    const steps = this.steps[cls]!;
    const region = this.region[cls]!;
    const cells = region.length;
    const queue = this.queue;
    const width = this.width;
    region.fill(-1);
    let best = -1;
    let bestSize = 0;
    for (let c = 0; c < cells; c++) {
      if (region[c]! >= 0 || this.blocked[c] || (cls === SMALL ? this.fence[c] : steps[c] === 0)) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = c;
      region[c] = c;
      while (head < tail) {
        const at = queue[head++]!;
        for (let d = 0; d < 8; d++) {
          if (!(steps[at]! & (1 << d))) continue;
          const n = at + DIR_Y[d]! * width + DIR_X[d]!;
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
  nearestIn(cls: number, want: number, x: F.Fixed, y: F.Fixed, maxRing = Math.max(this.width, this.height)): number {
    const region = this.region[cls]!;
    const fits = (c: number): boolean => (want < 0 ? region[c]! >= 0 : region[c] === want);
    const at = this.cellAt(x, y);
    if (fits(at)) return at;
    const tx = at % this.width;
    const ty = (at - tx) / this.width;
    for (let r = 1; r <= maxRing; r++) {
      let best = -1;
      let bestD = 0;
      for (let dy = -r; dy <= r; dy++) {
        const edge = dy === -r || dy === r;
        for (let dx = -r; dx <= r; dx += edge ? 1 : 2 * r) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
          const c = ny * this.width + nx;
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

  /**
   * The connected area for size class `cls` that is at home round a rectangle of tiles: the
   * largest one, or once a bridge fell, the one with the most tiles near it.
   */
  areaRound(cls: number, tx: number, ty: number, w: number, h: number): number {
    if (!this.split || cls === AIR) return this.mainRegion[cls]!;
    const region = this.region[cls]!;
    const near = new Map<number, number>();
    for (let y = Math.max(0, ty - 5); y < Math.min(this.height, ty + h + 5); y++) {
      for (let x = Math.max(0, tx - 5); x < Math.min(this.width, tx + w + 5); x++) {
        const r = region[y * this.width + x]!;
        if (r >= 0) near.set(r, (near.get(r) ?? 0) + 1);
      }
    }
    let best = this.mainRegion[cls]!;
    let most = 0;
    for (const [r, n] of near) {
      if (n > most || (n === most && r < best)) {
        best = r;
        most = n;
      }
    }
    return best;
  }

  isBlocked(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return true;
    return this.blocked[ty * this.width + tx] === 1;
  }

  /** Tile index holding a fixed-point position. */
  cellAt(x: F.Fixed, y: F.Fixed): number {
    const tx = Math.min(this.width - 1, Math.max(0, x >> F.FRACTION_BITS));
    const ty = Math.min(this.height - 1, Math.max(0, y >> F.FRACTION_BITS));
    return ty * this.width + tx;
  }

  private flood(start: number): Uint8Array {
    const seen = new Uint8Array(this.width * this.height);
    if (this.blocked[start]) return seen;
    const queue = this.queue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const c = queue[head++]!;
      const tx = c % this.width;
      const ty = (c - tx) / this.width;
      const next = [
        [tx + 1, ty],
        [tx - 1, ty],
        [tx, ty + 1],
        [tx, ty - 1],
      ] as const;
      for (const [nx, ny] of next) {
        if (this.isBlocked(nx, ny)) continue;
        const n = ny * this.width + nx;
        if (seen[n]) continue;
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
    return seen;
  }
}
