import type { TileMap } from './map';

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

/** Neighbour offsets, in a fixed order so ties always break the same way. */
export const DIR_X = [1, -1, 0, 0, 1, -1, 1, -1] as const;
export const DIR_Y = [0, 0, 1, -1, 1, 1, -1, -1] as const;
const DIR_COST = [10, 10, 10, 10, 14, 14, 14, 14] as const;

export class FlowField {
  /** Direction index (0..7) per tile, DIR_GOAL at the goal, DIR_NONE where unreachable. */
  readonly dir: Uint8Array;
  readonly goal: number;
  lastUsed = 0;

  constructor(goal: number, dir: Uint8Array) {
    this.goal = goal;
    this.dir = dir;
  }
}

/** Direction that points back the opposite way. */
const OPPOSITE = [1, 0, 3, 2, 7, 6, 5, 4] as const;
const UNSEEN = 0x7fffffff;

/**
 * Builds flow fields with a bucket queue (Dial's method): costs are small
 * whole numbers, so pending tiles sit in 16 rotating buckets by distance,
 * which is much faster than a heap. Each tile records the step back toward
 * the tile that first reached it at its lowest cost, so ties always break the
 * same way. Scratch buffers are reused between builds.
 */
export class FlowFieldBuilder {
  private readonly map: TileMap;
  /** Bit d set when a unit may step from a tile in direction d. */
  private readonly stepMask: Uint8Array;
  private readonly offset: Int32Array;
  private readonly dist: Int32Array;
  private readonly head = new Int32Array(16);
  private entryCell: Int32Array;
  private entryNext: Int32Array;

  constructor(map: TileMap) {
    this.map = map;
    const { size } = map;
    const cells = size * size;
    this.dist = new Int32Array(cells);
    this.entryCell = new Int32Array(cells * 4);
    this.entryNext = new Int32Array(cells * 4);
    this.offset = new Int32Array(8);
    for (let d = 0; d < 8; d++) this.offset[d] = DIR_Y[d]! * size + DIR_X[d]!;
    this.stepMask = new Uint8Array(cells);
    this.refresh();
  }

  /** Re-reads which steps are open, after buildings were placed or removed. */
  refresh(): void {
    const size = this.map.size;
    const cells = size * size;
    for (let c = 0; c < cells; c++) {
      if (this.map.blocked[c]) {
        this.stepMask[c] = 0;
        continue;
      }
      const tx = c % size;
      const ty = (c - tx) / size;
      let mask = 0;
      for (let d = 0; d < 8; d++) if (this.canStep(tx, ty, d)) mask |= 1 << d;
      this.stepMask[c] = mask;
    }
  }

  build(goal: number): FlowField {
    const cells = this.map.size * this.map.size;
    const dir = new Uint8Array(cells).fill(DIR_NONE);
    if (this.map.blocked[goal]) return new FlowField(goal, dir);
    const dist = this.dist;
    dist.fill(UNSEEN);
    const head = this.head;
    head.fill(-1);
    const stepMask = this.stepMask;
    const offset = this.offset;

    let used = 0;
    let pending = 0;
    const push = (cell: number, key: number): void => {
      if (used === this.entryCell.length) this.growEntries();
      this.entryCell[used] = cell;
      this.entryNext[used] = head[key & 15]!;
      head[key & 15] = used++;
      pending++;
    };

    dist[goal] = 0;
    dir[goal] = DIR_GOAL;
    push(goal, 0);
    let cur = 0;
    while (pending > 0) {
      let e = head[cur & 15]!;
      while (e < 0) {
        cur++;
        e = head[cur & 15]!;
      }
      head[cur & 15] = this.entryNext[e]!;
      pending--;
      const c = this.entryCell[e]!;
      if (dist[c] !== cur) continue; // reached more cheaply already
      const mask = stepMask[c]!;
      for (let d = 0; d < 8; d++) {
        if (!(mask & (1 << d))) continue;
        const nc = c + offset[d]!;
        const nd = cur + DIR_COST[d]!;
        if (nd < dist[nc]!) {
          dist[nc] = nd;
          // Steps are symmetric, so the neighbour can step back the opposite way.
          dir[nc] = OPPOSITE[d]!;
          push(nc, nd);
        }
      }
    }
    return new FlowField(goal, dir);
  }

  /** Whether a unit may step from tile (tx, ty) in direction d. */
  private canStep(tx: number, ty: number, d: number): boolean {
    const dx = DIR_X[d]!;
    const dy = DIR_Y[d]!;
    if (this.map.isBlocked(tx + dx, ty + dy)) return false;
    if (dx !== 0 && dy !== 0) {
      // No cutting corners past rock.
      if (this.map.isBlocked(tx + dx, ty) || this.map.isBlocked(tx, ty + dy)) return false;
    }
    return true;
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

/**
 * Keeps recently used fields, evicting the least recently used one (lowest
 * goal index on a tie) when full, so memory stays fixed.
 */
export class FlowFieldCache {
  private readonly fields = new Map<number, FlowField>();
  private readonly capacity: number;
  private readonly builder: FlowFieldBuilder;
  builds = 0;

  constructor(map: TileMap, capacity: number) {
    this.builder = new FlowFieldBuilder(map);
    this.capacity = capacity;
  }

  get(goal: number, tick: number): FlowField | undefined {
    const field = this.fields.get(goal);
    if (field) field.lastUsed = tick;
    return field;
  }

  build(goal: number, tick: number): FlowField {
    const existing = this.get(goal, tick);
    if (existing) return existing;
    if (this.fields.size >= this.capacity) {
      let victim: FlowField | undefined;
      for (const f of this.fields.values()) {
        if (!victim || f.lastUsed < victim.lastUsed || (f.lastUsed === victim.lastUsed && f.goal < victim.goal)) {
          victim = f;
        }
      }
      if (victim) this.fields.delete(victim.goal);
    }
    const field = this.builder.build(goal);
    field.lastUsed = tick;
    this.fields.set(goal, field);
    this.builds++;
    return field;
  }

  get size(): number {
    return this.fields.size;
  }

  /** The cached routes as goal, last-used pairs, for a save. */
  saveEntries(): number[] {
    const out: number[] = [];
    for (const f of this.fields.values()) out.push(f.goal, f.lastUsed);
    return out;
  }

  /**
   * Rebuilds the cached routes of a save from the current map, in the same order
   * and with the same last-used updates, so later builds and evictions match.
   */
  restoreEntries(entries: readonly number[], builds: number): void {
    this.reset();
    for (let k = 0; k + 1 < entries.length; k += 2) {
      const field = this.builder.build(entries[k]!);
      field.lastUsed = entries[k + 1]!;
      this.fields.set(field.goal, field);
    }
    this.builds = builds;
  }

  /** Builds a route outside the cache (for a computer squad's saved route). */
  buildLoose(goal: number): FlowField {
    return this.builder.build(goal);
  }

  /** Forgets every field and re-reads the map: routes change when buildings go up or come down. */
  reset(): void {
    this.fields.clear();
    this.builder.refresh();
  }
}
