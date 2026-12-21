import * as A from './angle';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { BUILDINGS, ECONOMY, FACTIONS, UNITS, type FieldDef, type MapDef } from './catalog';
import { CMD_BUILD, CMD_HARVEST, ORDER_BUILD, ORDER_HARVEST, ORDER_IDLE, type Command } from './commands';
import {
  B_DONE,
  B_GONE,
  B_PLANNED,
  B_RISING,
  PLACE_NO_BUILDER,
  PLACE_OK,
  PLACE_UNREACHABLE,
  canPlace,
  type PlaceWorld,
} from './placement';
import type { World } from './world';

/**
 * Phase 3 base and economy rules (match mode): buildings, builders, Scrap,
 * power, salvage fields, harvesters and Quarry Pits. Whole numbers only.
 * Scrap is kept in hundredths (cScrap) so build rates and the low-power
 * slowdown never need fractions.
 */

export interface Building {
  type: number;
  owner: number;
  tx: number;
  ty: number;
  state: number;
  /** cScrap paid so far; finished at cost * 100. */
  spent: number;
  hp: number;
}

export interface Player {
  faction: number;
  /** Scrap in hundredths. */
  cScrap: number;
  powerMade: number;
  powerUsed: number;
}

export interface Field extends FieldDef {
  max: number;
}

/** Harvester steps. */
export const H_SEEK = 0;
export const H_TO_FIELD = 1;
export const H_LOAD = 2;
export const H_TO_REFINERY = 3;
export const H_UNLOAD = 4;
export const H_WAIT = 5;

/** Values per building in a snapshot. */
export const BUILDING_STRIDE = 8;
export const BS_TYPE = 0;
export const BS_OWNER = 1;
export const BS_TX = 2;
export const BS_TY = 3;
export const BS_STATE = 4;
/** Build progress, 0..1000. */
export const BS_PROGRESS = 5;
export const BS_HP = 6;
/** 1 while builders are working on it this update. */
export const BS_WORKING = 7;

/** Values per player in a snapshot: faction, Scrap (whole), power made, power used. */
export const PLAYER_STRIDE = 4;
/** Values per salvage field in a snapshot: x, y, radius (tiles), amount, max. */
export const FIELD_STRIDE = 5;

export const EV_BUILT = 4;
export const EV_REFUSED = 5;
export const EV_UNIT_READY = 6;

export class Base {
  readonly world: World;
  readonly map: MapDef;
  readonly players: Player[];
  readonly buildings: Building[] = [];
  readonly fields: Field[];
  /** Per unit: 1 when it worked on its building this update. */
  readonly working: Uint8Array;
  readonly hState: Uint8Array;
  readonly cargo: Int32Array;
  readonly hField: Int32Array;
  readonly hRefinery: Int32Array;
  readonly idle: Int32Array;
  /** Per building: builders that worked on it in the last update. */
  private crew: number[] = [];
  private readonly place: PlaceWorld;

  constructor(world: World, map: MapDef, factions: readonly [number, number]) {
    this.world = world;
    this.map = map;
    const n = world.unitCount;
    this.working = new Uint8Array(n);
    this.hState = new Uint8Array(n);
    this.cargo = new Int32Array(n);
    this.hField = new Int32Array(n).fill(-1);
    this.hRefinery = new Int32Array(n).fill(-1);
    this.idle = new Int32Array(n);
    this.players = factions.map((faction) => ({ faction, cScrap: ECONOMY.startScrap * 100, powerMade: 0, powerUsed: 0 }));
    this.fields = map.fields.map((f) => ({ ...f, max: f.amount }));
    this.place = { tiles: map.tiles, rock: world.map.rock, buildings: this.buildings, fields: this.fields };

    // Each side starts with its HQ; the player also gets a builder, the passive
    // opponent a few finished buildings to look at.
    for (let p = 0; p < 2; p++) {
      const fac = FACTIONS[factions[p]!]!;
      const [hx, hy] = map.hq[p]!;
      this.addBuilding(fac.hq, p, hx, hy, B_DONE);
    }
    const fac = FACTIONS[factions[0]]!;
    const [hx, hy] = map.hq[0];
    world.addUnit(0, fac.builder, F.fromInt(hx + 5) + F.HALF, F.fromInt(hy + 2));
    const enemy = FACTIONS[factions[1]]!;
    for (const role of ['power', 'refinery', 'barracks', 'power'] as const) {
      const t = BUILDINGS.find((b) => b.faction === enemy.index && b.role === role)!;
      const [ex, ey] = map.hq[1];
      const spot = this.findSpot(1, t.index, ex, ey);
      if (spot) this.addBuilding(t.index, 1, spot[0], spot[1], B_DONE);
    }
    this.mapChanged();
    this.updatePower();
  }

  /** Clears a unit slot's base state when a new unit takes it. */
  resetUnit(i: number): void {
    this.working[i] = 0;
    this.hState[i] = H_SEEK;
    this.cargo[i] = 0;
    this.hField[i] = -1;
    this.hRefinery[i] = -1;
    this.idle[i] = 0;
  }

  // ---- buildings ----------------------------------------------------------

  private addBuilding(type: number, owner: number, tx: number, ty: number, state: number): number {
    const t = BUILDINGS[type]!;
    const id = this.buildings.length;
    this.buildings.push({ type, owner, tx, ty, state, spent: state === B_DONE ? t.cost * 100 : 0, hp: t.hp });
    this.crew.push(0);
    if (state !== B_PLANNED) this.world.map.setFootprint(tx, ty, t.w, t.h, id);
    return id;
  }

  /** Nearest free spot to (x, y) where `owner` may place `type`, searching outward (for the opponent's start). */
  private findSpot(owner: number, type: number, x: number, y: number): [number, number] | null {
    const faction = this.players[owner]!.faction;
    for (let r = 1; r < 16; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = x + dx * 2;
          const ty = y + dy * 2;
          // Leave a lane between buildings.
          if (canPlace(this.place, owner, faction, type, tx, ty) !== PLACE_OK) continue;
          if (!this.lanesClear(type, tx, ty)) continue;
          return [tx, ty];
        }
      }
    }
    return null;
  }

  private lanesClear(type: number, tx: number, ty: number): boolean {
    const t = BUILDINGS[type]!;
    const size = this.world.map.size;
    for (let y = ty - 1; y <= ty + t.h; y++) {
      for (let x = tx - 1; x <= tx + t.w; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) return false;
        if (this.world.map.building[y * size + x]! >= 0) return false;
      }
    }
    return true;
  }

  /** Buildings went up or came down: routes and reachable ground change. */
  private mapChanged(): void {
    this.world.map.refresh();
    this.world.resetRoutes();
  }

  private updatePower(): void {
    for (const p of this.players) {
      p.powerMade = 0;
      p.powerUsed = 0;
    }
    for (const b of this.buildings) {
      if (b.state !== B_DONE) continue;
      const power = BUILDINGS[b.type]!.power;
      const p = this.players[b.owner]!;
      if (power > 0) p.powerMade += power;
      else p.powerUsed -= power;
    }
  }

  lowPower(owner: number): boolean {
    const p = this.players[owner]!;
    return p.powerUsed > p.powerMade;
  }

  // ---- each update --------------------------------------------------------

  /** Runs before units move: building work, income and field regrowth. */
  update(): void {
    const tick = this.world.tick;
    this.updateConstruction();
    if (tick % 60 === 59) {
      const income = Math.trunc((ECONOMY.quarryIncomePerMinute * 100) / 15);
      for (const b of this.buildings) {
        if (b.state === B_DONE && BUILDINGS[b.type]!.role === 'quarry') this.players[b.owner]!.cScrap += income;
      }
    }
    if (tick % 15 === 14) {
      for (const f of this.fields) f.amount = Math.min(f.max, f.amount + ECONOMY.fieldRegrowPerSecond);
    }
    // Harvesters left idle (after a move order, say) go back to work.
    const w = this.world;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || UNITS[w.utype[i]!]!.role !== 'harvester') continue;
      if (w.order[i] !== ORDER_IDLE) {
        this.idle[i] = 0;
        continue;
      }
      if (++this.idle[i]! >= ECONOMY.harvesterResumeTicks) this.startHarvest(i, this.hField[i]!);
    }
  }

  private updateConstruction(): void {
    const w = this.world;
    for (let b = 0; b < this.crew.length; b++) this.crew[b] = 0;
    for (let i = 0; i < w.unitCount; i++) {
      if (this.working[i] && w.alive[i] && w.order[i] === ORDER_BUILD) this.crew[w.orderTarget[i]!]!++;
      this.working[i] = 0;
    }
    let changed = false;
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      const builders = this.crew[id]!;
      if (builders === 0 || (b.state !== B_PLANNED && b.state !== B_RISING)) continue;
      const t = BUILDINGS[b.type]!;
      if (b.state === B_PLANNED) {
        b.state = B_RISING;
        w.map.setFootprint(b.tx, b.ty, t.w, t.h, id);
        changed = true;
      }
      const p = this.players[b.owner]!;
      let rate = Math.trunc((ECONOMY.buildCScrapPerTick * FACTIONS[p.faction]!.buildRatePercent) / 100) * builders;
      if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
      const pay = Math.min(rate, t.cost * 100 - b.spent, p.cScrap);
      p.cScrap -= pay;
      b.spent += pay;
      if (b.spent >= t.cost * 100) this.finish(id);
    }
    if (changed) this.mapChanged();
  }

  private finish(id: number): void {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    b.state = B_DONE;
    b.hp = t.hp;
    for (let i = 0; i < w.unitCount; i++) {
      if (w.alive[i] && w.order[i] === ORDER_BUILD && w.orderTarget[i] === id) w.resetOrder(i);
    }
    this.updatePower();
    w.emit(EV_BUILT, id, b.type, b.owner, 0, 0, 0);
    if (t.role === 'refinery') {
      // A refinery comes with a harvester, which starts work at once.
      const fac = FACTIONS[this.players[b.owner]!.faction]!;
      const [dx, dy] = this.dock(id);
      const u = w.addUnit(b.owner, fac.harvester, dx, dy);
      if (u >= 0) {
        this.hRefinery[u] = id;
        this.startHarvest(u, -1);
        w.emit(EV_UNIT_READY, u, fac.harvester, b.owner, 0, 0, 0);
      }
    }
  }

  /** The spot just below the middle of a building's bottom edge, where harvesters unload. */
  private dock(id: number): [Fixed, Fixed] {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    return [F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty + t.h) + F.HALF];
  }

  // ---- commands -------------------------------------------------------------

  /** CMD_BUILD and CMD_HARVEST for the player (owner 0). `units` are the player's living units. */
  command(cmd: Command, units: number[]): void {
    const w = this.world;
    if (cmd.kind === CMD_HARVEST) {
      const f = cmd.target ?? -1;
      if (!Number.isInteger(f) || f < 0 || f >= this.fields.length) return;
      for (const u of units) if (UNITS[w.utype[u]!]!.role === 'harvester') this.startHarvest(u, f);
      return;
    }
    if (cmd.kind !== CMD_BUILD) return;
    let builders = units.filter((u) => UNITS[w.utype[u]!]!.role === 'builder' && w.team[u] === 0);
    let id = cmd.target ?? -1;
    if (id >= 0) {
      // Join a site already placed.
      const b = this.buildings[id];
      if (!Number.isInteger(id) || !b || b.owner !== 0 || (b.state !== B_PLANNED && b.state !== B_RISING)) return;
    } else {
      const type = cmd.building ?? -1;
      const tx = cmd.x ?? -1;
      const ty = cmd.y ?? -1;
      if (![type, tx, ty].every(Number.isInteger)) return;
      const why = canPlace(this.place, 0, this.players[0]!.faction, type, tx, ty);
      if (why !== PLACE_OK) {
        w.emit(EV_REFUSED, why, type, 0, 0, 0, 0);
        return;
      }
      const t = BUILDINGS[type]!;
      for (let y = ty; y < ty + t.h; y++) {
        for (let x = tx; x < tx + t.w; x++) {
          if (!w.map.reachable[y * w.map.size + x]) {
            w.emit(EV_REFUSED, PLACE_UNREACHABLE, type, 0, 0, 0, 0);
            return;
          }
        }
      }
      if (builders.length === 0) {
        // Nobody chosen: the nearest builder takes it, an idle one first.
        const cx = F.fromInt(tx) + ((t.w * F.ONE) >> 1);
        const cy = F.fromInt(ty) + ((t.h * F.ONE) >> 1);
        let best = -1;
        let bestScore = 0;
        for (let i = 0; i < w.unitCount; i++) {
          if (!w.alive[i] || w.team[i] !== 0 || UNITS[w.utype[i]!]!.role !== 'builder') continue;
          const score = F.distance(w.x[i]!, w.y[i]!, cx, cy) + (w.order[i] === ORDER_IDLE ? 0 : 1 << 24);
          if (best < 0 || score < bestScore) {
            best = i;
            bestScore = score;
          }
        }
        if (best < 0) {
          w.emit(EV_REFUSED, PLACE_NO_BUILDER, type, 0, 0, 0, 0);
          return;
        }
        builders = [best];
      }
      id = this.addBuilding(type, 0, tx, ty, B_PLANNED);
    }
    for (const u of builders) {
      w.resetOrder(u);
      w.order[u] = ORDER_BUILD;
      w.orderTarget[u] = id;
    }
  }

  private startHarvest(u: number, field: number): void {
    const w = this.world;
    w.resetOrder(u);
    w.order[u] = ORDER_HARVEST;
    this.hField[u] = field;
    this.hState[u] = this.cargo[u]! >= UNITS[w.utype[u]!]!.load ? H_TO_REFINERY : H_SEEK;
    this.idle[u] = 0;
  }

  // ---- steering (called from the world's movement, in unit order) --------------

  /** Builder: walk to the site and work on it. Returns the speed. */
  steerBuilder(i: number): number {
    const w = this.world;
    const id = w.orderTarget[i]!;
    const b = this.buildings[id];
    if (!b || (b.state !== B_PLANNED && b.state !== B_RISING)) {
      w.resetOrder(i);
      return 0;
    }
    return this.approach(i, id, () => {
      this.working[i] = 1;
    });
  }

  /**
   * Drives unit i to the edge of building `id`; calls `arrived` (and returns 0)
   * once it is within reach of the walls.
   */
  private approach(i: number, id: number, arrived: () => void): number {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const x = w.x[i]!;
    const y = w.y[i]!;
    const left = F.fromInt(b.tx);
    const top = F.fromInt(b.ty);
    const right = left + t.w * F.ONE;
    const bottom = top + t.h * F.ONE;
    const nx = x < left ? left : x > right ? right : x;
    const ny = y < top ? top : y > bottom ? bottom : y;
    const d = F.distance(x, y, nx, ny);
    // Work from outside the walls: a unit inside the footprint would be pushed out when they rise.
    if (d <= ECONOMY.workReach && d >= F.HALF) {
      // Face the work.
      const cx = (left + right) >> 1;
      const cy = (top + bottom) >> 1;
      w.hull[i] = A.turnToward(w.hull[i]!, A.atan2(cy - y, cx - x), w.config.tank.hullTurnRate);
      arrived();
      return 0;
    }
    const [tx, ty, cell] = this.besideCell(id, x, y);
    return w.driveToward(i, tx, ty, cell, true);
  }

  /** The reachable tile next to building `id` that is nearest (x, y): its centre and index. */
  private besideCell(id: number, x: Fixed, y: Fixed): [Fixed, Fixed, number] {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const size = w.map.size;
    let best = -1;
    let bestD = 0;
    for (let ty = b.ty - 1; ty <= b.ty + t.h; ty++) {
      for (let tx = b.tx - 1; tx <= b.tx + t.w; tx++) {
        if (tx >= b.tx && tx < b.tx + t.w && ty >= b.ty && ty < b.ty + t.h) continue;
        if (tx < 0 || ty < 0 || tx >= size || ty >= size) continue;
        const c = ty * size + tx;
        if (!w.map.reachable[c]) continue;
        const d = F.distance(x, y, F.fromInt(tx) + F.HALF, F.fromInt(ty) + F.HALF);
        if (best < 0 || d < bestD) {
          best = c;
          bestD = d;
        }
      }
    }
    if (best < 0) {
      const c = w.map.cellAt(F.fromInt(b.tx), F.fromInt(b.ty));
      return [F.fromInt(b.tx) + F.HALF, F.fromInt(b.ty) + F.HALF, c];
    }
    const cx = best % size;
    return [F.fromInt(cx) + F.HALF, F.fromInt((best - cx) / size) + F.HALF, best];
  }

  /** Harvester: field, load, refinery, unload, repeat. Returns the speed. */
  steerHarvester(i: number): number {
    const w = this.world;
    const load = UNITS[w.utype[i]!]!.load;
    switch (this.hState[i]) {
      case H_SEEK: {
        let f = this.hField[i]!;
        if (f < 0 || this.fields[f]!.amount <= 0) f = this.nearestField(i);
        if (f < 0) {
          this.hState[i] = this.cargo[i]! > 0 ? H_TO_REFINERY : H_WAIT;
          return 0;
        }
        this.hField[i] = f;
        this.hState[i] = H_TO_FIELD;
        return 0;
      }
      case H_TO_FIELD: {
        const f = this.fields[this.hField[i]!]!;
        const cx = F.fromInt(f.x) + F.HALF;
        const cy = F.fromInt(f.y) + F.HALF;
        if (F.distance(w.x[i]!, w.y[i]!, cx, cy) <= f.radius * F.ONE) {
          this.hState[i] = H_LOAD;
          return 0;
        }
        // Each harvester heads for its own spot in the field, so they don't queue.
        const a = (i * 1237) & 4095;
        const r = Math.trunc(((f.radius - 1) * F.ONE * ((i % 3) + 1)) / 3);
        const sx = cx + Math.trunc((A.cos(a) * r) / 1024);
        const sy = cy + Math.trunc((A.sin(a) * r) / 1024);
        return w.driveToward(i, sx, sy, w.map.cellAt(cx, cy), true);
      }
      case H_LOAD: {
        const f = this.fields[this.hField[i]!]!;
        const take = Math.min(ECONOMY.loadPerTick, f.amount, load - this.cargo[i]!);
        f.amount -= take;
        this.cargo[i]! += take;
        if (this.cargo[i]! >= load || f.amount <= 0) this.hState[i] = this.cargo[i]! > 0 ? H_TO_REFINERY : H_SEEK;
        return 0;
      }
      case H_TO_REFINERY: {
        let r = this.hRefinery[i]!;
        if (!this.isRefinery(r, w.team[i]!)) r = this.nearestRefinery(i);
        if (r < 0) {
          this.hState[i] = H_WAIT;
          return 0;
        }
        this.hRefinery[i] = r;
        return this.approach(i, r, () => {
          this.hState[i] = H_UNLOAD;
        });
      }
      case H_UNLOAD: {
        const give = Math.min(ECONOMY.unloadPerTick, this.cargo[i]!);
        this.cargo[i]! -= give;
        this.players[w.team[i]!]!.cScrap += give * 100;
        if (this.cargo[i] === 0) this.hState[i] = H_SEEK;
        return 0;
      }
      default:
        // Waiting for a field with Scrap, or for a refinery.
        if ((w.tick + i) % 15 === 0) this.hState[i] = this.cargo[i]! >= load ? H_TO_REFINERY : H_SEEK;
        return 0;
    }
  }

  private isRefinery(id: number, owner: number): boolean {
    const b = this.buildings[id];
    return !!b && b.owner === owner && b.state === B_DONE && BUILDINGS[b.type]!.role === 'refinery';
  }

  private nearestRefinery(i: number): number {
    const w = this.world;
    let best = -1;
    let bestD = 0;
    for (let id = 0; id < this.buildings.length; id++) {
      if (!this.isRefinery(id, w.team[i]!)) continue;
      const [dx, dy] = this.dock(id);
      const d = F.distance(w.x[i]!, w.y[i]!, dx, dy);
      if (best < 0 || d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  private nearestField(i: number): number {
    const w = this.world;
    let best = -1;
    let bestD = 0;
    for (let f = 0; f < this.fields.length; f++) {
      const field = this.fields[f]!;
      if (field.amount <= 0) continue;
      const d = F.distance(w.x[i]!, w.y[i]!, F.fromInt(field.x), F.fromInt(field.y));
      if (best < 0 || d < bestD) {
        best = f;
        bestD = d;
      }
    }
    return best;
  }

  // ---- output -----------------------------------------------------------------

  writeBuildings(): Int32Array {
    const out = new Int32Array(this.buildings.length * BUILDING_STRIDE);
    this.buildings.forEach((b, id) => {
      const o = id * BUILDING_STRIDE;
      const cost = BUILDINGS[b.type]!.cost * 100;
      out[o + BS_TYPE] = b.type;
      out[o + BS_OWNER] = b.owner;
      out[o + BS_TX] = b.tx;
      out[o + BS_TY] = b.ty;
      out[o + BS_STATE] = b.state;
      out[o + BS_PROGRESS] = cost > 0 ? Math.trunc((b.spent * 1000) / cost) : 1000;
      out[o + BS_HP] = b.hp;
      out[o + BS_WORKING] = this.crew[id]! > 0 ? 1 : 0;
    });
    return out;
  }

  writePlayers(): Int32Array {
    const out = new Int32Array(this.players.length * PLAYER_STRIDE);
    this.players.forEach((p, k) => {
      out[k * PLAYER_STRIDE] = p.faction;
      out[k * PLAYER_STRIDE + 1] = Math.trunc(p.cScrap / 100);
      out[k * PLAYER_STRIDE + 2] = p.powerMade;
      out[k * PLAYER_STRIDE + 3] = p.powerUsed;
    });
    return out;
  }

  writeFields(): Int32Array {
    const out = new Int32Array(this.fields.length * FIELD_STRIDE);
    this.fields.forEach((f, k) => {
      out.set([f.x, f.y, f.radius, f.amount, f.max], k * FIELD_STRIDE);
    });
    return out;
  }

  /** Feeds every rules value into the checksum. */
  mixInto(mix: (v: number) => void): void {
    for (const p of this.players) {
      mix(p.faction);
      mix(p.cScrap);
      mix(p.powerMade);
      mix(p.powerUsed);
    }
    mix(this.buildings.length);
    for (const b of this.buildings) {
      mix(b.type);
      mix(b.owner);
      mix(b.tx);
      mix(b.ty);
      mix(b.state);
      mix(b.spent);
      mix(b.hp);
    }
    for (const f of this.fields) mix(f.amount);
    const w = this.world;
    for (let i = 0; i < w.unitCount; i++) {
      mix(this.working[i]!);
      mix(this.hState[i]!);
      mix(this.cargo[i]!);
      mix(this.hField[i]!);
      mix(this.hRefinery[i]!);
      mix(this.idle[i]!);
    }
  }
}

export { B_DONE, B_GONE, B_PLANNED, B_RISING };
