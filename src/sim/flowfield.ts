import { DIR_X, DIR_Y, SMALL, WIDE, type TileMap } from './map';

/**
 * Flow fields: for one destination tile, every open tile stores which of its
 * eight neighbours is one step closer along the shortest route around rock.
 * One field serves every unit headed to that tile, however many there are,
 * which is what makes large crowds, and later harvesters, cheap to route.
 *
 * Costs are whole numbers: 10 for a straight step, 14 for a diagonal one.
 * Diagonal steps may not cut a rock's corner.
 */

export const DIR_GOAL = 8;
export const DIR_NONE = 255;

export { DIR_X, DIR_Y };
/** Cost of a step in directions 0 to 3, and in directions 4 to 7. */
const STRAIGHT = 10;
const DIAGONAL = 14;

/** The one empty list of parked tiles, so lists can be told apart by identity. */
export const NONE_PARKED: readonly number[] = [];

export class FlowField {
  /** Direction index (0..7) per tile, DIR_GOAL at the goal, DIR_NONE where unreachable. */
  readonly dir: Uint8Array;
  readonly goal: number;
  /** Size class the route is for (SMALL or WIDE). */
  readonly cls: number;
  /** Tiles where units stood in the way when it was built (see World.parked). */
  readonly parked: readonly number[];
  builtAt = 0;
  lastUsed = 0;

  constructor(goal: number, dir: Uint8Array, cls = SMALL, parked: readonly number[] = NONE_PARKED) {
    this.goal = goal;
    this.dir = dir;
    this.cls = cls;
    this.parked = parked;
  }
}

/** Extra cost of a tile where units stand still: worth a detour of about six tiles. */
const PARKED_COST = 60;
/** More than the dearest step, so the rotating buckets never mix two distances. */
const BUCKETS = 128;

/** Direction that points back the opposite way. */
const OPPOSITE = Uint8Array.of(1, 0, 3, 2, 7, 6, 5, 4);
const UNSEEN = 0x7fffffff;

/**
 * Builds flow fields with a bucket queue (Dial's method): costs are small
 * whole numbers, so pending tiles sit in rotating buckets by distance,
 * which is much faster than a heap. Each tile records the step back toward
 * the tile that first reached it at its lowest cost, so ties always break the
 * same way. Scratch buffers are reused between builds.
 */
export class FlowFieldBuilder {
  private readonly map: TileMap;
  private readonly offset: Int32Array;
  private readonly dist: Int32Array;
  private readonly head = new Int32Array(BUCKETS);
  private readonly extra: Uint8Array;
  private entryCell: Int32Array;
  private entryNext: Int32Array;

  constructor(map: TileMap) {
    this.map = map;
    const cells = map.width * map.height;
    this.dist = new Int32Array(cells);
    this.entryCell = new Int32Array(cells * 4);
    this.entryNext = new Int32Array(cells * 4);
    this.offset = new Int32Array(8);
    for (let d = 0; d < 8; d++) this.offset[d] = DIR_Y[d]! * map.width + DIR_X[d]!;
    this.extra = new Uint8Array(cells);
  }

  build(goal: number, cls = SMALL, parked: readonly number[] = NONE_PARKED): FlowField {
    const cells = this.map.width * this.map.height;
    const dir = new Uint8Array(cells).fill(DIR_NONE);
    if (this.map.blocked[goal]) return new FlowField(goal, dir, cls, parked);
    const dist = this.dist;
    dist.fill(UNSEEN);
    const head = this.head;
    head.fill(-1);
    const stepMask = this.map.steps[cls]!;
    const extra = this.extra;
    for (const c of parked) extra[c] = PARKED_COST;
    const offset = this.offset;

    let entryCell = this.entryCell;
    let entryNext = this.entryNext;
    dist[goal] = 0;
    dir[goal] = DIR_GOAL;
    entryCell[0] = goal;
    entryNext[0] = -1;
    head[0] = 0;
    let used = 1;
    let pending = 1;
    let cur = 0;
    while (pending > 0) {
      let e = head[cur & (BUCKETS - 1)]!;
      while (e < 0) {
        cur++;
        e = head[cur & (BUCKETS - 1)]!;
      }
      head[cur & (BUCKETS - 1)] = entryNext[e]!;
      pending--;
      const c = entryCell[e]!;
      if (dist[c] !== cur) continue; // reached more cheaply already
      const straight = cur + STRAIGHT + extra[c]!;
      const diagonal = cur + DIAGONAL + extra[c]!;
      for (let mask = stepMask[c]!, d = 0; mask; mask >>= 1, d++) {
        if (!(mask & 1)) continue;
        const nc = c + offset[d]!;
        const nd = d < 4 ? straight : diagonal;
        if (nd < dist[nc]!) {
          dist[nc] = nd;
          // Steps are symmetric, so the neighbour can step back the opposite way.
          dir[nc] = OPPOSITE[d]!;
          if (used === entryCell.length) {
            this.growEntries();
            entryCell = this.entryCell;
            entryNext = this.entryNext;
          }
          entryCell[used] = nc;
          entryNext[used] = head[nd & (BUCKETS - 1)]!;
          head[nd & (BUCKETS - 1)] = used++;
          pending++;
        }
      }
    }
    for (const c of parked) extra[c] = 0;
    return new FlowField(goal, dir, cls, parked);
  }

  private growEntries(): void {
    const cells = new Int32Array(this.entryCell.length * 2);
    cells.set(this.entryCell);
    this.entryCell = cells;
    const next = new Int32Array(this.entryNext.length * 2);
    next.set(this.entryNext);
    this.entryNext = next;
  }
}

/** A cached route in a save: goal, size class, last used, built at, and which list of parked tiles it used. */
export type SavedRoute = [number, number, number, number, number];

/**
 * Keeps recently used fields, evicting the least recently used one (lowest
 * goal index on a tie) when full, so memory stays fixed.
 */
export class FlowFieldCache {
  private readonly fields = new Map<number, FlowField>();
  private readonly capacity: number;
  private readonly builder: FlowFieldBuilder;
  private readonly cells: number;
  builds = 0;

  constructor(map: TileMap, capacity: number) {
    this.builder = new FlowFieldBuilder(map);
    this.capacity = capacity;
    this.cells = map.width * map.height;
  }

  get(goal: number, tick: number, cls = SMALL): FlowField | undefined {
    const field = this.fields.get(cls * this.cells + goal);
    if (field) field.lastUsed = tick;
    return field;
  }

  build(goal: number, tick: number, cls = SMALL, parked: readonly number[] = NONE_PARKED): FlowField {
    const existing = this.get(goal, tick, cls);
    return existing ?? this.rebuild(goal, tick, cls, parked);
  }

  /** Builds the field again even if there is one (units may have parked in its way since). */
  rebuild(goal: number, tick: number, cls = SMALL, parked: readonly number[] = NONE_PARKED): FlowField {
    this.fields.delete(cls * this.cells + goal);
    if (this.fields.size >= this.capacity) {
      let victim: FlowField | undefined;
      for (const f of this.fields.values()) {
        if (
          !victim ||
          f.lastUsed < victim.lastUsed ||
          (f.lastUsed === victim.lastUsed && (f.goal < victim.goal || (f.goal === victim.goal && f.cls < victim.cls)))
        ) {
          victim = f;
        }
      }
      if (victim) this.fields.delete(victim.cls * this.cells + victim.goal);
    }
    const field = this.builder.build(goal, cls, parked);
    field.lastUsed = tick;
    field.builtAt = tick;
    this.fields.set(cls * this.cells + goal, field);
    this.builds++;
    return field;
  }

  get size(): number {
    return this.fields.size;
  }

  /** The cached routes for a save, and the lists of parked tiles they were built with (`latest` first). */
  saveEntries(latest: readonly number[]): { routes: SavedRoute[]; parked: number[][] } {
    const lists: (readonly number[])[] = [latest];
    const routes: SavedRoute[] = [];
    for (const f of this.fields.values()) {
      let k = lists.indexOf(f.parked);
      if (k < 0) k = lists.push(f.parked) - 1;
      routes.push([f.goal, f.cls, f.lastUsed, f.builtAt, k]);
    }
    return { routes, parked: lists.map((l) => [...l]) };
  }

  /**
   * Rebuilds the cached routes of a save from the current map, in the same order
   * and with the same last-used updates, so later builds and evictions match.
   * Returns the latest list of parked tiles.
   */
  restoreEntries(saved: { routes: readonly SavedRoute[]; parked: readonly number[][] }, builds: number): readonly number[] {
    this.reset();
    const lists = saved.parked.map((l) => (l.length === 0 ? NONE_PARKED : l));
    for (const [goal, cls, lastUsed, builtAt, k] of saved.routes) {
      const field = this.builder.build(goal, cls, lists[k]!);
      field.lastUsed = lastUsed;
      field.builtAt = builtAt;
      this.fields.set(cls * this.cells + goal, field);
    }
    this.builds = builds;
    return lists[0]!;
  }

  /** Builds a route outside the cache (for a computer squad's saved route). */
  buildLoose(goal: number): FlowField {
    return this.builder.build(goal);
  }

  /** Forgets every field: routes change when buildings go up or come down. */
  reset(): void {
    this.fields.clear();
  }
}

export { SMALL, WIDE };
