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

/** The step bits that go up, and where each leads. */
const UP_BITS = [8, 64, 128] as const;
const UP_X = [0, 1, -1] as const;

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

  /** Per size class: the closed tiles its steps were worked out from (with a frame), its steps before those into dead ends were dropped, and whether that was ever done. */
  private readonly shut: readonly Uint8Array[];
  private readonly first: readonly Uint8Array[];
  private readonly known = [false, false, false];
  /** Kept between uses, so working out the areas makes no garbage. For label(): the stretch each tile is in, then for each stretch the one it is joined to, its lowest tile and its size. */
  private readonly queue: Int32Array;
  private readonly joined: Int32Array;
  private readonly lowest: Int32Array;
  private readonly size: Int32Array;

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
    this.joined = new Int32Array(cells);
    this.lowest = new Int32Array(cells);
    this.size = new Int32Array(cells);
    const classes = ground.hasRough ? [0, 0, 0] : [0, 0];
    this.shut = classes.map(() => new Uint8Array((width + 2) * (height + 2)).fill(1));
    this.first = classes.map(() => new Uint8Array(cells));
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
    this.update(SMALL, this.fence, 1);
    this.update(WIDE, null, 0);
    if (rough) this.update(HAUL, this.ground.kind, ROUGH);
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

  /**
   * Brings the steps and areas of a size class up to date: only round the tiles that opened or
   * closed since the last time, since a building going up changes a few of the many thousands.
   * Beside the blocked tiles, those where `also` is `value` are closed to the class.
   */
  private update(cls: number, also: Uint8Array | null, value: number): void {
    const { width, height, blocked } = this;
    const shut = this.shut[cls]!;
    const changed = this.queue;
    let n = 0;
    for (let y = 0, c = 0; y < height; y++) {
      for (let s = (y + 1) * (width + 2) + 1, end = s + width; s < end; s++, c++) {
        const now = blocked[c] || (also !== null && also[c] === value) ? 1 : 0;
        if (shut[s] === now) continue;
        shut[s] = now;
        changed[n++] = c;
      }
    }
    if (n === 0 && this.known[cls]) return;
    const all = !this.known[cls] || n > (width * height) >> 5;
    this.known[cls] = true;
    if (cls === SMALL) this.around(n, 1, all, (c) => this.smallSteps(c));
    else {
      this.around(n, 1, all, (c) => this.wideSteps(cls, c));
      this.around(n, 2, all, (c) => this.dropSteps(cls, c));
    }
    this.label(cls);
  }

  /** Calls `each` with every tile at most `r` from one of the first `n` in the queue (some more than once), or with all tiles. */
  private around(n: number, r: number, all: boolean, each: (c: number) => void): void {
    const { width, height, queue } = this;
    if (all) {
      for (let c = 0; c < width * height; c++) each(c);
      return;
    }
    for (let k = 0; k < n; k++) {
      const c = queue[k]!;
      const x = c % width;
      const y = (c - x) / width;
      const x1 = Math.min(width - 1, x + r);
      const y1 = Math.min(height - 1, y + r);
      for (let ty = Math.max(0, y - r); ty <= y1; ty++) for (let tx = Math.max(0, x - r); tx <= x1; tx++) each(ty * width + tx);
    }
  }

  /** Where tile c is in the `shut` arrays, which have a frame of closed tiles round the map, so its edge needs no special care. */
  private framed(c: number): number {
    const x = c % this.width;
    return ((c - x) / this.width + 1) * (this.width + 2) + x + 1;
  }

  /** Steps for soldiers. Bits follow DIR_X and DIR_Y. A diagonal step may not cut a corner. */
  private smallSteps(c: number): void {
    const shut = this.shut[SMALL]!;
    const w2 = this.width + 2;
    const s = this.framed(c);
    let bits = 0;
    if (!shut[s]) {
      const e = !shut[s + 1];
      const w = !shut[s - 1];
      if (e) bits |= 1;
      if (w) bits |= 2;
      if (!shut[s + w2]) bits |= 4 | (e && !shut[s + w2 + 1] ? 16 : 0) | (w && !shut[s + w2 - 1] ? 32 : 0);
      if (!shut[s - w2]) bits |= 8 | (e && !shut[s - w2 + 1] ? 64 : 0) | (w && !shut[s - w2 - 1] ? 128 : 0);
    }
    this.steps[SMALL][c] = bits;
  }

  /** Steps for vehicles out of tile c, whether or not they can go on from the next tile. */
  private wideSteps(cls: number, c: number): void {
    const shut = this.shut[cls]!;
    const w2 = this.width + 2;
    const s = this.framed(c);
    let bits = 0;
    if (!shut[s]) {
      const e = !shut[s + 1];
      const w = !shut[s - 1];
      const d = !shut[s + w2];
      const u = !shut[s - w2];
      const de = !shut[s + w2 + 1];
      const dw = !shut[s + w2 - 1];
      const ue = !shut[s - w2 + 1];
      const uw = !shut[s - w2 - 1];
      // Pinched between two corners, a tile is too tight for a wide unit to cross.
      if ((ue || dw) && (uw || de)) {
        // A wide unit needs the two tiles on one side of the step open as well.
        bits =
          (e && ((d && de) || (u && ue)) ? 1 : 0) |
          (w && ((d && dw) || (u && uw)) ? 2 : 0) |
          (d && ((e && de) || (w && dw)) ? 4 : 0) |
          (u && ((e && ue) || (w && uw)) ? 8 : 0) |
          (de && e && d ? 16 : 0) |
          (dw && w && d ? 32 : 0) |
          (ue && e && u ? 64 : 0) |
          (uw && w && u ? 128 : 0);
      }
    }
    this.first[cls]![c] = bits;
  }

  /** Steps go both ways: drops the steps of tile c into tiles that have none. */
  private dropSteps(cls: number, c: number): void {
    const first = this.first[cls]!;
    let bits = first[c]!;
    for (let d = 0; d < 8; d++) {
      if (bits & (1 << d) && first[c + DIR_Y[d]! * this.width + DIR_X[d]!] === 0) bits &= ~(1 << d);
    }
    this.steps[cls]![c] = bits;
  }

  /**
   * Numbers the connected areas by their lowest tile. Steps go both ways, so one pass over the rows
   * joins each stretch of tiles to those it touches in the row above, and a second one writes the numbers.
   */
  private label(cls: number): void {
    const { width, height, blocked, fence, queue: run } = this;
    const steps = this.steps[cls]!;
    const region = this.region[cls]!;
    const joined = this.joined;
    const lowest = this.lowest;
    let runs = 0;
    let last = -1; // the stretch above that the present one was joined to last
    const root = (r: number): number => {
      while (joined[r]! !== r) r = joined[r] = joined[joined[r]!]!;
      return r;
    };
    for (let y = 0, c = 0; y < height; y++) {
      for (let x = 0; x < width; x++, c++) {
        const bits = steps[c]!;
        // Every open tile is ground for a soldier, even one with no way out.
        if (bits === 0 && (cls !== SMALL || blocked[c] || fence[c])) {
          run[c] = -1;
          continue;
        }
        let here: number;
        if (bits & 2) here = run[c - 1]!;
        else {
          here = runs++;
          last = -1;
          joined[here] = here;
          lowest[here] = c;
        }
        run[c] = here;
        if (!(bits & 200)) continue;
        for (let k = 0; k < 3; k++) {
          // Up, up right and up left.
          if (!(bits & UP_BITS[k]!)) continue;
          const above = run[c - width + UP_X[k]!]!;
          if (above === last) continue;
          last = above;
          const [a, b] = [root(above), root(here)];
          // The lower number stays, and with it the lowest tile.
          if (a < b) joined[b] = a;
          else if (b < a) joined[a] = b;
        }
      }
    }
    const size = this.size;
    for (let r = 0; r < runs; r++) {
      joined[r] = root(r);
      size[r] = 0;
    }
    for (let c = 0; c < region.length; c++) {
      if (run[c]! < 0) {
        region[c] = -1;
        continue;
      }
      const r = joined[run[c]!]!;
      region[c] = lowest[r]!;
      size[r]!++;
    }
    let best = -1;
    let bestSize = 0;
    for (let r = 0; r < runs; r++) {
      if (size[r]! <= bestSize) continue;
      bestSize = size[r]!;
      best = lowest[r]!;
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
