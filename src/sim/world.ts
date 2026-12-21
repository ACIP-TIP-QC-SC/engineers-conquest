import * as A from './angle';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { CONFIG } from './config';
import type { Rect, StressConfig } from './config';
import { DIR_GOAL, DIR_NONE, DIR_X, DIR_Y, FlowFieldCache } from './flowfield';
import type { FlowField } from './flowfield';
import { TileMap } from './map';
import { Rng } from './rng';
import { BucketGrid } from './spatial';

/**
 * Phase 1 stress-test rules: two teams of tanks in squads drive along flow
 * fields, push apart from each other and from rock, aim their turrets, fire
 * shells, take damage and come back after a delay so the count stays fixed.
 *
 * Everything here is whole-number math in a fixed order (unit ID order), so
 * the same seed and unit count always give the same checksum.
 */

export const MAP_TILES = CONFIG.map.tiles;

/** Values per unit in a snapshot written by writeUnits(). */
export const UNIT_STRIDE = 6;
/** Unit snapshot fields. */
export const U_X = 0;
export const U_Y = 1;
export const U_HULL = 2;
export const U_TURRET = 3;
export const U_FLAGS = 4;
export const U_HP = 5;
/** Flag bits. */
export const FLAG_ALIVE = 1;
export const FLAG_TEAM = 2;

/** Values per event. */
export const EVENT_STRIDE = 7;
/** [EV_FIRED, unit, startX, startY, endX, endY, flightTicks] */
export const EV_FIRED = 1;
/** [EV_DESTROYED, unit, x, y, 0, 0, 0] */
export const EV_DESTROYED = 2;

const BUCKET_TILES_LOG2 = 2; // 4 x 4 tile buckets

interface Squad {
  team: number;
  goal: number;
  field: FlowField | null;
  pendingGoal: number;
  retargetAt: number;
}

export class World {
  tick = 0;
  readonly rng: Rng;
  readonly map: TileMap;
  readonly count: number;
  readonly config: StressConfig;

  // Per-unit state (structure of arrays).
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly hull: Int32Array;
  readonly turret: Int32Array;
  readonly hp: Int32Array;
  readonly alive: Uint8Array;
  readonly team: Uint8Array;
  readonly squadOf: Int32Array;
  readonly target: Int32Array;
  readonly reload: Int32Array;
  readonly respawn: Int32Array;
  private readonly pushX: Int32Array;
  private readonly pushY: Int32Array;

  // Shells in flight.
  private shellCount = 0;
  private shellImpact: Int32Array;
  private shellX: Int32Array;
  private shellY: Int32Array;
  private shellTarget: Int32Array;

  readonly squads: Squad[] = [];
  private readonly fields: FlowFieldCache;
  private readonly grid: BucketGrid;

  /** Events from the last step(), EVENT_STRIDE values each. */
  events: Int32Array = new Int32Array(64 * EVENT_STRIDE);
  eventCount = 0;

  constructor(seed: number, unitCount: number, config: StressConfig = CONFIG) {
    this.config = config;
    this.rng = new Rng(seed);
    this.count = unitCount;
    this.map = new TileMap(config.map.tiles, config.map.rocks, config.map.spawns[0]);
    this.fields = new FlowFieldCache(this.map, config.pathfinding.cacheSize);
    this.grid = new BucketGrid(config.map.tiles, BUCKET_TILES_LOG2);

    const n = unitCount;
    this.x = new Int32Array(n);
    this.y = new Int32Array(n);
    this.hull = new Int32Array(n);
    this.turret = new Int32Array(n);
    this.hp = new Int32Array(n);
    this.alive = new Uint8Array(n);
    this.team = new Uint8Array(n);
    this.squadOf = new Int32Array(n);
    this.target = new Int32Array(n);
    this.reload = new Int32Array(n);
    this.respawn = new Int32Array(n);
    this.pushX = new Int32Array(n);
    this.pushY = new Int32Array(n);
    const shellCap = n + 16;
    this.shellImpact = new Int32Array(shellCap);
    this.shellX = new Int32Array(shellCap);
    this.shellY = new Int32Array(shellCap);
    this.shellTarget = new Int32Array(shellCap);

    // Units alternate teams; each team's units are grouped into squads in ID order.
    const size = config.squad.size;
    const perTeam = [Math.ceil(n / 2), n >> 1];
    for (let t = 0; t < 2; t++) {
      const squads = Math.ceil(perTeam[t]! / size);
      for (let s = 0; s < squads; s++) {
        this.squads.push({ team: t, goal: -1, field: null, pendingGoal: -1, retargetAt: 0 });
      }
    }
    const firstSquad = [0, Math.ceil(perTeam[0]! / size)];
    for (let i = 0; i < n; i++) {
      const t = i & 1;
      this.team[i] = t;
      this.squadOf[i] = firstSquad[t]! + Math.floor((i >> 1) / size);
      this.spawn(i);
    }
    for (let s = 0; s < this.squads.length; s++) this.chooseGoal(s);
  }

  get unitCount(): number {
    return this.count;
  }

  step(): void {
    this.eventCount = 0;
    this.updateSquads();
    this.updateRespawns();
    this.grid.rebuild(this.x, this.y, this.alive, this.count);
    this.updateCombat();
    this.updateMovement();
    this.updateShells();
    this.tick++;
  }

  // ---- squads and pathfinding -------------------------------------------

  private updateSquads(): void {
    const { retargetMinTicks, retargetMaxTicks } = this.config.squad;
    for (let s = 0; s < this.squads.length; s++) {
      const squad = this.squads[s]!;
      if (this.tick >= squad.retargetAt) {
        this.chooseGoal(s);
        squad.retargetAt = this.tick + retargetMinTicks + this.rng.nextInt(retargetMaxTicks - retargetMinTicks + 1);
      }
    }
    // Build at most a few new fields per update, in squad order; squads keep
    // following their old field until the new one is ready.
    let budget = this.config.pathfinding.buildsPerTick;
    for (let s = 0; s < this.squads.length; s++) {
      const squad = this.squads[s]!;
      if (squad.pendingGoal < 0) continue;
      let field = this.fields.get(squad.pendingGoal, this.tick);
      if (!field) {
        if (budget <= 0) continue;
        budget--;
        field = this.fields.build(squad.pendingGoal, this.tick);
      }
      squad.field = field;
      squad.goal = squad.pendingGoal;
      squad.pendingGoal = -1;
    }
    for (const squad of this.squads) if (squad.field) squad.field.lastUsed = this.tick;
  }

  private chooseGoal(s: number): void {
    this.squads[s]!.pendingGoal = this.randomOpenCell(this.config.map.goalArea);
  }

  private randomOpenCell(rect: Rect): number {
    const [rx, ry, rw, rh] = rect;
    const size = this.map.size;
    for (;;) {
      const tx = rx + this.rng.nextInt(rw);
      const ty = ry + this.rng.nextInt(rh);
      const c = ty * size + tx;
      if (this.map.reachable[c]) return c;
    }
  }

  // ---- spawning ---------------------------------------------------------

  private spawn(i: number): void {
    const cell = this.randomOpenCell(this.config.map.spawns[this.team[i]!]!);
    const size = this.map.size;
    const tx = cell % size;
    const ty = (cell - tx) / size;
    this.x[i] = F.fromInt(tx) + this.rng.nextInt(F.ONE);
    this.y[i] = F.fromInt(ty) + this.rng.nextInt(F.ONE);
    const centre = F.fromInt(size >> 1);
    this.hull[i] = A.atan2(centre - this.y[i]!, centre - this.x[i]!);
    this.turret[i] = this.hull[i]!;
    this.hp[i] = this.config.tank.hp;
    this.alive[i] = 1;
    this.target[i] = -1;
    this.reload[i] = this.config.tank.reloadTicks;
    this.respawn[i] = 0;
  }

  private updateRespawns(): void {
    for (let i = 0; i < this.count; i++) {
      if (this.alive[i]) continue;
      if (--this.respawn[i]! <= 0) this.spawn(i);
    }
  }

  // ---- combat -----------------------------------------------------------

  private updateCombat(): void {
    const tank = this.config.tank;
    const range2 = tank.range * tank.range;
    const reach = Math.ceil(tank.range / (this.grid.bucketTiles * F.ONE));
    const { start, items, side } = this.grid;

    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      const xi = this.x[i]!;
      const yi = this.y[i]!;
      const ti = this.team[i]!;

      // Drop a target that died or left range.
      let tgt = this.target[i]!;
      if (tgt >= 0) {
        const dx = this.x[tgt]! - xi;
        const dy = this.y[tgt]! - yi;
        if (!this.alive[tgt] || dx * dx + dy * dy > range2) tgt = -1;
      }
      // Look for the nearest enemy every few updates, staggered by ID.
      if (tgt < 0 && (i + this.tick) % tank.targetScanTicks === 0) {
        let best = range2 + 1;
        const bx = this.grid.bucketCoord(xi);
        const by = this.grid.bucketCoord(yi);
        for (let gy = Math.max(0, by - reach); gy <= Math.min(side - 1, by + reach); gy++) {
          for (let gx = Math.max(0, bx - reach); gx <= Math.min(side - 1, bx + reach); gx++) {
            const b = gy * side + gx;
            for (let k = start[b]!; k < start[b + 1]!; k++) {
              const j = items[k]!;
              if (this.team[j] === ti) continue;
              const dx = this.x[j]! - xi;
              const dy = this.y[j]! - yi;
              const d2 = dx * dx + dy * dy;
              if (d2 < best || (d2 === best && j < tgt)) {
                best = d2;
                tgt = j;
              }
            }
          }
        }
      }
      this.target[i] = tgt;

      // Turn the turret toward the target, or back to the front.
      const aim = tgt >= 0 ? A.atan2(this.y[tgt]! - yi, this.x[tgt]! - xi) : this.hull[i]!;
      this.turret[i] = A.turnToward(this.turret[i]!, aim, tank.turretTurnRate);

      if (this.reload[i]! > 0) this.reload[i]!--;
      if (tgt >= 0 && this.reload[i] === 0) {
        const off = A.diff(this.turret[i]!, aim);
        if (off <= tank.aimTolerance && off >= -tank.aimTolerance) this.fire(i, tgt);
      }
    }
  }

  private fire(i: number, tgt: number): void {
    const tank = this.config.tank;
    if (this.shellCount >= this.shellImpact.length) return;
    const t = this.turret[i]!;
    const sx = this.x[i]! + ((A.cos(t) * tank.barrelLength) >> 10);
    const sy = this.y[i]! + ((A.sin(t) * tank.barrelLength) >> 10);
    const ex = this.x[tgt]!;
    const ey = this.y[tgt]!;
    const dist = F.distance(sx, sy, ex, ey);
    const flight = Math.max(1, Math.floor((dist + tank.shellSpeed - 1) / tank.shellSpeed));
    const s = this.shellCount++;
    this.shellImpact[s] = this.tick + flight;
    this.shellX[s] = ex;
    this.shellY[s] = ey;
    this.shellTarget[s] = tgt;
    this.reload[i] = tank.reloadTicks + this.rng.nextInt(tank.reloadJitterTicks + 1);
    this.emit(EV_FIRED, i, sx, sy, ex, ey, flight);
  }

  private updateShells(): void {
    const tank = this.config.tank;
    const hit2 = tank.hitRadius * tank.hitRadius;
    let s = 0;
    while (s < this.shellCount) {
      if (this.shellImpact[s]! > this.tick) {
        s++;
        continue;
      }
      const tgt = this.shellTarget[s]!;
      if (this.alive[tgt]) {
        const dx = this.x[tgt]! - this.shellX[s]!;
        const dy = this.y[tgt]! - this.shellY[s]!;
        if (dx * dx + dy * dy <= hit2) {
          this.hp[tgt]! -= tank.damage;
          if (this.hp[tgt]! <= 0) {
            this.alive[tgt] = 0;
            this.respawn[tgt] = tank.respawnTicks;
            this.target[tgt] = -1;
            this.emit(EV_DESTROYED, tgt, this.x[tgt]!, this.y[tgt]!, 0, 0, 0);
          }
        }
      }
      // Remove by moving the last shell into this slot.
      const last = --this.shellCount;
      this.shellImpact[s] = this.shellImpact[last]!;
      this.shellX[s] = this.shellX[last]!;
      this.shellY[s] = this.shellY[last]!;
      this.shellTarget[s] = this.shellTarget[last]!;
    }
  }

  // ---- movement ---------------------------------------------------------

  private updateMovement(): void {
    const tank = this.config.tank;
    const size = this.map.size;
    const arrive2 = this.config.squad.arriveRadius * this.config.squad.arriveRadius;
    const half = F.HALF;

    // 1. Push apart from neighbours, from current positions (order-independent).
    this.computeSeparation();

    // 2. Drive along the squad's flow field.
    for (let i = 0; i < this.count; i++) {
      if (!this.alive[i]) continue;
      let x = this.x[i]!;
      let y = this.y[i]!;
      const squad = this.squads[this.squadOf[i]!]!;
      let speed = 0;
      if (squad.field) {
        const gx = (squad.goal % size) * F.ONE + half;
        const gy = Math.floor(squad.goal / size) * F.ONE + half;
        const dgx = gx - x;
        const dgy = gy - y;
        if (dgx * dgx + dgy * dgy > arrive2) {
          const cell = this.map.cellAt(x, y);
          const d = squad.field.dir[cell]!;
          let tx = gx;
          let ty = gy;
          if (d !== DIR_GOAL && d !== DIR_NONE) {
            const cx = cell % size;
            const cy = (cell - cx) / size;
            tx = (cx + DIR_X[d]!) * F.ONE + half;
            ty = (cy + DIR_Y[d]!) * F.ONE + half;
          }
          const want = A.atan2(ty - y, tx - x);
          this.hull[i] = A.turnToward(this.hull[i]!, want, tank.hullTurnRate);
          const off = A.diff(this.hull[i]!, want);
          // Turn mostly in place when facing well away from the way to go.
          speed = off > 512 || off < -512 ? tank.speed >> 2 : tank.speed;
        }
      }
      const h = this.hull[i]!;
      x += ((A.cos(h) * speed) >> 10) + this.pushX[i]!;
      y += ((A.sin(h) * speed) >> 10) + this.pushY[i]!;
      this.resolveRocks(x, y, tank.radius);
      this.x[i] = this.outX;
      this.y[i] = this.outY;
    }
  }

  private computeSeparation(): void {
    const tank = this.config.tank;
    const minSep = tank.radius * 2;
    const minSep2 = minSep * minSep;
    const maxPush = tank.speed;
    const { start, items, side } = this.grid;
    for (let i = 0; i < this.count; i++) {
      this.pushX[i] = 0;
      this.pushY[i] = 0;
      if (!this.alive[i]) continue;
      const xi = this.x[i]!;
      const yi = this.y[i]!;
      const bx = this.grid.bucketCoord(xi);
      const by = this.grid.bucketCoord(yi);
      let px = 0;
      let py = 0;
      for (let gy = Math.max(0, by - 1); gy <= Math.min(side - 1, by + 1); gy++) {
        for (let gx = Math.max(0, bx - 1); gx <= Math.min(side - 1, bx + 1); gx++) {
          const b = gy * side + gx;
          for (let k = start[b]!; k < start[b + 1]!; k++) {
            const j = items[k]!;
            if (j === i) continue;
            const dx = xi - this.x[j]!;
            const dy = yi - this.y[j]!;
            const d2 = dx * dx + dy * dy;
            if (d2 >= minSep2) continue;
            const d = F.isqrt(d2);
            const push = (minSep - d) >> 1;
            if (d === 0) {
              // Exactly on top of each other: split along an ID-based direction.
              const a = i < j ? (i * 1237) & 4095 : ((j * 1237) & 4095) + A.HALF_TURN;
              px += (A.cos(a) * push) >> 10;
              py += (A.sin(a) * push) >> 10;
            } else {
              px += Math.trunc((dx * push) / d);
              py += Math.trunc((dy * push) / d);
            }
          }
        }
      }
      this.pushX[i] = px > maxPush ? maxPush : px < -maxPush ? -maxPush : px;
      this.pushY[i] = py > maxPush ? maxPush : py < -maxPush ? -maxPush : py;
    }
  }

  private outX = 0;
  private outY = 0;

  /** Moves a circle of radius r out of rock tiles and inside the map edge; result in outX, outY. */
  private resolveRocks(x: Fixed, y: Fixed, r: Fixed): void {
    const limit = F.fromInt(this.map.size);
    x = x < r ? r : x > limit - r ? limit - r : x;
    y = y < r ? r : y > limit - r ? limit - r : y;
    const r2 = r * r;
    const tx0 = (x - r) >> F.FRACTION_BITS;
    const tx1 = (x + r) >> F.FRACTION_BITS;
    const ty0 = (y - r) >> F.FRACTION_BITS;
    const ty1 = (y + r) >> F.FRACTION_BITS;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (!this.map.isBlocked(tx, ty)) continue;
        const left = tx << F.FRACTION_BITS;
        const top = ty << F.FRACTION_BITS;
        const right = left + F.ONE;
        const bottom = top + F.ONE;
        const cx = x < left ? left : x > right ? right : x;
        const cy = y < top ? top : y > bottom ? bottom : y;
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        if (d2 === 0) {
          // Centre inside the rock tile: leave by the nearest side.
          const outL = x - left + r;
          const outR = right - x + r;
          const outT = y - top + r;
          const outB = bottom - y + r;
          const m = Math.min(outL, outR, outT, outB);
          if (m === outL) x = left - r;
          else if (m === outR) x = right + r;
          else if (m === outT) y = top - r;
          else y = bottom + r;
        } else {
          const d = F.isqrt(d2);
          const push = r - d;
          x += Math.trunc((dx * push) / d) + (dx > 0 ? 1 : dx < 0 ? -1 : 0);
          y += Math.trunc((dy * push) / d) + (dy > 0 ? 1 : dy < 0 ? -1 : 0);
        }
      }
    }
    this.outX = x;
    this.outY = y;
  }

  // ---- output -----------------------------------------------------------

  private emit(type: number, a: number, b: number, c: number, d: number, e: number, f: number): void {
    const at = this.eventCount * EVENT_STRIDE;
    if (at + EVENT_STRIDE > this.events.length) {
      const bigger = new Int32Array(this.events.length * 2);
      bigger.set(this.events);
      this.events = bigger;
    }
    const ev = this.events;
    ev[at] = type;
    ev[at + 1] = a;
    ev[at + 2] = b;
    ev[at + 3] = c;
    ev[at + 4] = d;
    ev[at + 5] = e;
    ev[at + 6] = f;
    this.eventCount++;
  }

  /** Writes every unit's state, UNIT_STRIDE whole numbers each. */
  writeUnits(out: Int32Array): void {
    for (let i = 0; i < this.count; i++) {
      const o = i * UNIT_STRIDE;
      out[o + U_X] = this.x[i]!;
      out[o + U_Y] = this.y[i]!;
      out[o + U_HULL] = this.hull[i]!;
      out[o + U_TURRET] = this.turret[i]!;
      out[o + U_FLAGS] = (this.alive[i] ? FLAG_ALIVE : 0) | (this.team[i] ? FLAG_TEAM : 0);
      out[o + U_HP] = this.hp[i]!;
    }
  }

  get shellsInFlight(): number {
    return this.shellCount;
  }

  get fieldsBuilt(): number {
    return this.fields.builds;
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
    mix(this.count);
    for (let i = 0; i < this.count; i++) {
      mix(this.x[i]!);
      mix(this.y[i]!);
      mix(this.hull[i]!);
      mix(this.turret[i]!);
      mix(this.hp[i]!);
      mix(this.alive[i]!);
      mix(this.target[i]!);
      mix(this.reload[i]!);
      mix(this.respawn[i]!);
    }
    for (const s of this.squads) {
      mix(s.goal);
      mix(s.pendingGoal);
      mix(s.retargetAt);
    }
    mix(this.shellCount);
    for (let s = 0; s < this.shellCount; s++) {
      mix(this.shellImpact[s]!);
      mix(this.shellX[s]!);
      mix(this.shellY[s]!);
      mix(this.shellTarget[s]!);
    }
    return h >>> 0;
  }
}
