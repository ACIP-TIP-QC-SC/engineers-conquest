import * as A from './angle';
import * as F from './fixed';
import type { Fixed } from './fixed';
import { BUILDINGS, ECONOMY, FACTIONS, UNITS, type FieldDef, type MapDef } from './catalog';
import {
  CMD_BUILD,
  CMD_BUILD_WALL,
  CMD_DEQUEUE,
  CMD_HARVEST,
  CMD_QUEUE,
  CMD_RALLY,
  CMD_SELL,
  ORDER_BUILD,
  ORDER_HARVEST,
  ORDER_IDLE,
  type Command,
} from './commands';
import {
  B_DONE,
  B_GONE,
  B_PLANNED,
  B_RISING,
  PLACE_NO_BUILDER,
  PLACE_NOT_BUILDABLE,
  PLACE_OK,
  PLACE_UNREACHABLE,
  canPlace,
  type PlaceWorld,
} from './placement';
import type { World } from './world';
import { pack, unpack, type Packed } from './save';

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
  /** Unit types waiting to be made here, the first one in production. */
  queue: number[];
  /** cScrap paid so far for the first unit in the queue. */
  qSpent: number;
  /** Where new units drive to, in sub-tiles, or -1 for no rally point. */
  rallyX: number;
  rallyY: number;
  /** Repair paid but not yet turned into a whole hit point (see repair()). */
  repairRem: number;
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
export const BUILDING_STRIDE = 17;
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
/** Units in the queue, then up to QUEUE_SLOTS unit types (-1 when empty). */
export const BS_QUEUE_LEN = 8;
export const BS_QUEUE = 9;
export const QUEUE_SLOTS = 5;
/** Progress of the first unit in the queue, 0..1000. */
export const BS_QUEUE_PROGRESS = 14;
/** Rally point in sub-tiles, or -1. */
export const BS_RALLY_X = 15;
export const BS_RALLY_Y = 16;

/** Values per player in a snapshot: faction, Scrap (whole), power made, power used. */
export const PLAYER_STRIDE = 4;
/** Values per salvage field in a snapshot: x, y, radius (tiles), amount, max. */
export const FIELD_STRIDE = 5;

export const EV_BUILT = 4;
export const EV_REFUSED = 5;
export const EV_UNIT_READY = 6;
/** A building was sold: id, type, owner, Scrap back. */
export const EV_SOLD = 7;
/** A building was destroyed: id, type, owner. */
export const EV_BUILDING_LOST = 8;

/** Base state in a save (see World.saveState). */
export interface BaseSave {
  arrays: Packed;
  players: Player[];
  buildings: Building[];
  fields: [number, number][];
  crew: number[];
  crewRepair: number[];
}

const BASE_SKIP = new Set(['world', 'map', 'players', 'buildings', 'fields', 'place', 'crew', 'crewRepair']);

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
  /** Per building: the sum of those builders' repair speeds (percent). */
  private crewRepair: number[] = [];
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

  saveState(): BaseSave {
    return {
      arrays: pack(this, BASE_SKIP),
      players: this.players.map((p) => ({ ...p })),
      buildings: this.buildings.map((b) => ({ ...b, queue: [...b.queue] })),
      fields: this.fields.map((f) => [f.amount, f.max]),
      crew: [...this.crew],
      crewRepair: [...this.crewRepair],
    };
  }

  /** Puts a saved base back. The lists are refilled in place: placement reads them by reference. */
  loadState(s: BaseSave): void {
    unpack(this, s.arrays);
    s.players.forEach((p, k) => Object.assign(this.players[k]!, p));
    this.buildings.length = 0;
    for (const b of s.buildings) this.buildings.push({ ...b, queue: [...b.queue] });
    s.fields.forEach(([amount, max], k) => {
      this.fields[k]!.amount = amount;
      this.fields[k]!.max = max;
    });
    this.crew = [...s.crew];
    this.crewRepair = [...s.crewRepair];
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
    this.buildings.push({
      type,
      owner,
      tx,
      ty,
      state,
      spent: state === B_DONE ? t.cost * 100 : 0,
      hp: t.hp,
      queue: [],
      qSpent: 0,
      rallyX: -1,
      rallyY: -1,
      repairRem: 0,
    });
    this.crew.push(0);
    this.crewRepair.push(0);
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
    this.updateProduction();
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
    for (let b = 0; b < this.crew.length; b++) {
      this.crew[b] = 0;
      this.crewRepair[b] = 0;
    }
    for (let i = 0; i < w.unitCount; i++) {
      if (this.working[i] && w.alive[i] && w.order[i] === ORDER_BUILD) {
        const id = w.orderTarget[i]!;
        this.crew[id]!++;
        this.crewRepair[id]! += UNITS[w.utype[i]!]!.repairPercent;
      }
      this.working[i] = 0;
    }
    let changed = false;
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      const builders = this.crew[id]!;
      if (builders === 0) continue;
      if (b.state === B_DONE) {
        this.repair(id);
        continue;
      }
      if (b.state !== B_PLANNED && b.state !== B_RISING) continue;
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

  /**
   * Builders mend a finished building. A full repair from nothing costs half the
   * building's price (repairBasis for free buildings such as the HQ); builders
   * pay at the build rate times their repair speed.
   */
  private repair(id: number): void {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    if (b.hp >= t.hp) {
      this.releaseBuilders(id);
      return;
    }
    const p = this.players[b.owner]!;
    const basis = (t.cost > 0 ? t.cost : ECONOMY.repairBasis) * 100;
    let rate = Math.trunc((ECONOMY.buildCScrapPerTick * this.crewRepair[id]!) / 100);
    if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
    // What the rest of the repair costs, rounded up.
    const left = Math.trunc(((t.hp - b.hp) * basis + 2 * t.hp - 1) / (2 * t.hp));
    const pay = Math.min(rate, left, p.cScrap);
    p.cScrap -= pay;
    b.repairRem += pay * 2 * t.hp;
    const gain = Math.trunc(b.repairRem / basis);
    b.repairRem -= gain * basis;
    b.hp = Math.min(t.hp, b.hp + gain);
    if (b.hp >= t.hp) {
      b.repairRem = 0;
      this.releaseBuilders(id);
    }
  }

  /** Units train one at a time in each building's queue, paying as they go. */
  private updateProduction(): void {
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      if (b.state !== B_DONE || b.queue.length === 0) continue;
      const u = UNITS[b.queue[0]!]!;
      const p = this.players[b.owner]!;
      let rate = ECONOMY.buildCScrapPerTick;
      if (this.lowPower(b.owner)) rate = Math.trunc((rate * ECONOMY.lowPowerPercent) / 100);
      const pay = Math.min(rate, u.cost * 100 - b.qSpent, p.cScrap);
      p.cScrap -= pay;
      b.qSpent += pay;
      // Ready: it rolls out unless the match is full, then it waits.
      if (b.qSpent >= u.cost * 100 && this.rollOut(id, u.index) >= 0) {
        b.queue.shift();
        b.qSpent = 0;
      }
    }
  }

  /** A new unit leaves building `id` by its exit and heads for the rally point. Returns it, or -1. */
  private rollOut(id: number, type: number): number {
    const w = this.world;
    const b = this.buildings[id]!;
    const [ex, ey] = this.dock(id);
    const [cx, cy] = this.besideCell(id, ex, ey);
    const u = w.addUnit(b.owner, type, cx, cy);
    if (u < 0) return -1;
    if (UNITS[type]!.role === 'harvester') this.startHarvest(u, -1);
    else if (b.rallyX >= 0) w.moveUnit(u, b.rallyX, b.rallyY);
    w.emit(EV_UNIT_READY, u, type, b.owner, 0, 0, 0);
    return u;
  }

  /** Builders on building `id` stop, then each looks for a nearby site that has nobody on it. */
  private releaseBuilders(id: number): void {
    const w = this.world;
    const freed: number[] = [];
    for (let i = 0; i < w.unitCount; i++) {
      if (w.alive[i] && w.order[i] === ORDER_BUILD && w.orderTarget[i] === id) {
        w.resetOrder(i);
        freed.push(i);
      }
    }
    for (const i of freed) this.nextSite(i);
  }

  /** Sends builder i to the nearest unfinished site of its side within reach that has no builder. */
  private nextSite(i: number): void {
    const w = this.world;
    const reach = ECONOMY.nextSiteRadius * F.ONE;
    let best = -1;
    let bestD = 0;
    for (let id = 0; id < this.buildings.length; id++) {
      const b = this.buildings[id]!;
      if (b.owner !== w.team[i] || (b.state !== B_PLANNED && b.state !== B_RISING)) continue;
      const d = this.edgeDistance(i, id);
      if (d > reach || (best >= 0 && d >= bestD) || this.assigned(id) > 0) continue;
      best = id;
      bestD = d;
    }
    if (best < 0) return;
    w.order[i] = ORDER_BUILD;
    w.orderTarget[i] = best;
  }

  /** Builders sent to building `id`. */
  private assigned(id: number): number {
    const w = this.world;
    let n = 0;
    for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.order[i] === ORDER_BUILD && w.orderTarget[i] === id) n++;
    return n;
  }

  /** Distance from unit i to the nearest point of building `id`. */
  private edgeDistance(i: number, id: number): number {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const x = w.x[i]!;
    const y = w.y[i]!;
    const left = F.fromInt(b.tx);
    const top = F.fromInt(b.ty);
    const right = left + t.w * F.ONE;
    const bottom = top + t.h * F.ONE;
    return F.distance(x, y, x < left ? left : x > right ? right : x, y < top ? top : y > bottom ? bottom : y);
  }

  /** Takes a building off the map (sold or destroyed). */
  private removeBuilding(id: number): void {
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    const hadFootprint = b.state === B_RISING || b.state === B_DONE;
    b.state = B_GONE;
    b.queue = [];
    b.qSpent = 0;
    b.repairRem = 0;
    if (hadFootprint) {
      this.world.map.setFootprint(b.tx, b.ty, t.w, t.h, -1);
      this.mapChanged();
    }
    this.updatePower();
    this.releaseBuilders(id);
  }

  /** A shell fired at the ground landed at (x, y): it damages the building there. */
  shellHit(x: Fixed, y: Fixed, damage: number): void {
    const w = this.world;
    const id = w.map.building[w.map.cellAt(x, y)]!;
    if (id < 0) return;
    const b = this.buildings[id]!;
    if (b.state !== B_RISING && b.state !== B_DONE) return;
    b.hp -= damage;
    if (b.hp <= 0) {
      b.hp = 0;
      this.removeBuilding(id);
      w.emit(EV_BUILDING_LOST, id, b.type, b.owner, 0, 0, 0);
    }
  }

  private finish(id: number): void {
    const w = this.world;
    const b = this.buildings[id]!;
    const t = BUILDINGS[b.type]!;
    b.state = B_DONE;
    b.hp = t.hp;
    this.updatePower();
    this.releaseBuilders(id);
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

  /** Match commands for the player (owner 0). `units` are the player's living units, in ID order. */
  command(cmd: Command, units: number[]): void {
    const w = this.world;
    switch (cmd.kind) {
      case CMD_HARVEST: {
        const f = cmd.target ?? -1;
        if (!Number.isInteger(f) || f < 0 || f >= this.fields.length) return;
        for (const u of units) if (UNITS[w.utype[u]!]!.role === 'harvester') this.startHarvest(u, f);
        return;
      }
      case CMD_BUILD:
        this.commandBuild(cmd, units);
        return;
      case CMD_BUILD_WALL:
        this.commandWall(cmd, units);
        return;
      case CMD_QUEUE: {
        const b = this.ownDone(cmd.target);
        const u = cmd.unit ?? -1;
        if (!b || !BUILDINGS[b.type]!.trains.includes(u) || b.queue.length >= ECONOMY.queueLength) return;
        b.queue.push(u);
        return;
      }
      case CMD_DEQUEUE: {
        const b = this.ownDone(cmd.target);
        const slot = cmd.slot ?? -1;
        if (!b || !Number.isInteger(slot) || slot < 0 || slot >= b.queue.length) return;
        b.queue.splice(slot, 1);
        if (slot === 0) {
          this.players[0]!.cScrap += b.qSpent;
          b.qSpent = 0;
        }
        return;
      }
      case CMD_RALLY: {
        const b = this.ownDone(cmd.target);
        const x = cmd.x ?? -1;
        const y = cmd.y ?? -1;
        if (!b || !Number.isInteger(x) || !Number.isInteger(y)) return;
        const max = F.fromInt(w.map.size) - 1;
        b.rallyX = Math.max(0, Math.min(max, x));
        b.rallyY = Math.max(0, Math.min(max, y));
        return;
      }
      case CMD_SELL: {
        const id = cmd.target ?? -1;
        const b = Number.isInteger(id) ? this.buildings[id] : undefined;
        if (!b || b.owner !== 0 || b.state === B_GONE || BUILDINGS[b.type]!.role === 'hq') return;
        const t = BUILDINGS[b.type]!;
        // Half back for a finished building; a site not finished gives back all it took.
        const back = (b.state === B_DONE ? Math.trunc((t.cost * 100) / 2) : b.spent) + b.qSpent;
        this.players[0]!.cScrap += back;
        this.removeBuilding(id);
        w.emit(EV_SOLD, id, b.type, 0, Math.trunc(back / 100), 0, 0);
        return;
      }
    }
  }

  /** The player's finished building `id`, if it is one. */
  private ownDone(id: number | undefined): Building | undefined {
    if (id === undefined || !Number.isInteger(id)) return undefined;
    const b = this.buildings[id];
    return b && b.owner === 0 && b.state === B_DONE ? b : undefined;
  }

  /** Place a site and send builders, or send builders to a site or to a damaged building. */
  private commandBuild(cmd: Command, units: number[]): void {
    const w = this.world;
    let builders = units.filter((u) => UNITS[w.utype[u]!]!.role === 'builder');
    let id = cmd.target ?? -1;
    if (id >= 0) {
      // Join a site already placed, or repair.
      const b = Number.isInteger(id) ? this.buildings[id] : undefined;
      if (!b || b.owner !== 0) return;
      const repair = b.state === B_DONE && b.hp < BUILDINGS[b.type]!.hp;
      if (b.state !== B_PLANNED && b.state !== B_RISING && !repair) return;
      if (builders.length === 0) {
        const t = BUILDINGS[b.type]!;
        const best = this.nearestBuilder(F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty) + ((t.h * F.ONE) >> 1));
        if (best < 0) {
          w.emit(EV_REFUSED, PLACE_NO_BUILDER, b.type, 0, 0, 0, 0);
          return;
        }
        builders = [best];
      }
    } else {
      const type = cmd.building ?? -1;
      const tx = cmd.x ?? -1;
      const ty = cmd.y ?? -1;
      if (![type, tx, ty].every(Number.isInteger)) return;
      const why = this.checkSite(type, tx, ty);
      if (why !== PLACE_OK) {
        w.emit(EV_REFUSED, why, type, 0, 0, 0, 0);
        return;
      }
      if (builders.length === 0) {
        const t = BUILDINGS[type]!;
        const best = this.nearestBuilder(F.fromInt(tx) + ((t.w * F.ONE) >> 1), F.fromInt(ty) + ((t.h * F.ONE) >> 1));
        if (best < 0) {
          w.emit(EV_REFUSED, PLACE_NO_BUILDER, type, 0, 0, 0, 0);
          return;
        }
        builders = [best];
      }
      id = this.addBuilding(type, 0, tx, ty, B_PLANNED);
    }
    for (const u of builders) this.sendBuilder(u, id);
  }

  /** A straight line of wall segments; segments that may not go there are left out. */
  private commandWall(cmd: Command, units: number[]): void {
    const w = this.world;
    const type = cmd.building ?? -1;
    const x = cmd.x ?? -1;
    const y = cmd.y ?? -1;
    const x2 = cmd.x2 ?? x;
    const y2 = cmd.y2 ?? y;
    if (![type, x, y, x2, y2].every(Number.isInteger)) return;
    if (BUILDINGS[type]?.role !== 'wall') {
      w.emit(EV_REFUSED, PLACE_NOT_BUILDABLE, type, 0, 0, 0, 0);
      return;
    }
    const tiles = wallLine(x, y, x2, y2);
    // Every segment is checked against the base as it stands, so a line can't
    // reach past the build radius by leaning on its own segments.
    const ok: number[] = [];
    let firstWhy = PLACE_OK;
    for (let k = 0; k < tiles.length; k += 2) {
      const why = this.checkSite(type, tiles[k]!, tiles[k + 1]!);
      if (why === PLACE_OK) ok.push(tiles[k]!, tiles[k + 1]!);
      else if (firstWhy === PLACE_OK) firstWhy = why;
    }
    if (ok.length === 0) {
      w.emit(EV_REFUSED, firstWhy, type, 0, 0, 0, 0);
      return;
    }
    let builders = units.filter((u) => UNITS[w.utype[u]!]!.role === 'builder');
    if (builders.length === 0) {
      const best = this.nearestBuilder(F.fromInt(ok[0]!) + F.HALF, F.fromInt(ok[1]!) + F.HALF);
      if (best < 0) {
        w.emit(EV_REFUSED, PLACE_NO_BUILDER, type, 0, 0, 0, 0);
        return;
      }
      builders = [best];
    }
    const ids: number[] = [];
    for (let k = 0; k < ok.length; k += 2) ids.push(this.addBuilding(type, 0, ok[k]!, ok[k + 1]!, B_PLANNED));
    // One builder to a segment from the start of the line; builders then move on to the next free one.
    builders.forEach((u, k) => this.sendBuilder(u, ids[k < ids.length ? k : 0]!));
  }

  /** PLACE_OK when the player may start a building of `type` at (tx, ty) and builders can reach it. */
  private checkSite(type: number, tx: number, ty: number): number {
    const w = this.world;
    const why = canPlace(this.place, 0, this.players[0]!.faction, type, tx, ty);
    if (why !== PLACE_OK) return why;
    const t = BUILDINGS[type]!;
    for (let y = ty; y < ty + t.h; y++) {
      for (let x = tx; x < tx + t.w; x++) if (!w.map.reachable[y * w.map.size + x]) return PLACE_UNREACHABLE;
    }
    return PLACE_OK;
  }

  /** The player's builder nearest (x, y), an idle one first; -1 if there is none. */
  private nearestBuilder(x: Fixed, y: Fixed): number {
    const w = this.world;
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < w.unitCount; i++) {
      if (!w.alive[i] || w.team[i] !== 0 || UNITS[w.utype[i]!]!.role !== 'builder') continue;
      const score = F.distance(w.x[i]!, w.y[i]!, x, y) + (w.order[i] === ORDER_IDLE ? 0 : 1 << 24);
      if (best < 0 || score < bestScore) {
        best = i;
        bestScore = score;
      }
    }
    return best;
  }

  private sendBuilder(u: number, id: number): void {
    const w = this.world;
    w.resetOrder(u);
    w.order[u] = ORDER_BUILD;
    w.orderTarget[u] = id;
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
    const repair = !!b && b.state === B_DONE && b.hp < BUILDINGS[b.type]!.hp;
    if (!b || (b.state !== B_PLANNED && b.state !== B_RISING && !repair)) {
      w.resetOrder(i);
      this.nextSite(i);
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
      out[o + BS_QUEUE_LEN] = b.queue.length;
      for (let k = 0; k < QUEUE_SLOTS; k++) out[o + BS_QUEUE + k] = k < b.queue.length ? b.queue[k]! : -1;
      const head = b.queue.length > 0 ? UNITS[b.queue[0]!]!.cost * 100 : 0;
      out[o + BS_QUEUE_PROGRESS] = head > 0 ? Math.trunc((b.qSpent * 1000) / head) : 0;
      out[o + BS_RALLY_X] = b.rallyX;
      out[o + BS_RALLY_Y] = b.rallyY;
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
      mix(b.queue.length);
      for (const q of b.queue) mix(q);
      mix(b.qSpent);
      mix(b.rallyX);
      mix(b.rallyY);
      mix(b.repairRem);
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

/**
 * Tiles of a wall line from (x, y) towards (x2, y2): straight along the longer
 * direction, at most wallMaxSegments long. Returns x, y pairs.
 */
export function wallLine(x: number, y: number, x2: number, y2: number): number[] {
  const dx = x2 - x;
  const dy = y2 - y;
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const n = Math.min(ECONOMY.wallMaxSegments, (alongX ? Math.abs(dx) : Math.abs(dy)) + 1);
  const step = (alongX ? dx : dy) < 0 ? -1 : 1;
  const out: number[] = [];
  for (let k = 0; k < n; k++) out.push(alongX ? x + k * step : x, alongX ? y : y + k * step);
  return out;
}

export { B_DONE, B_GONE, B_PLANNED, B_RISING };
