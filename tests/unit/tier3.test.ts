import { describe, expect, it } from 'vitest';
import { BURIED, EVENT_STRIDE, EV_BURROW, EV_LEAP, STATE_BURIED, STATE_INSIDE, U_FLAGS, U_STATE, U_X, UNIT_STRIDE, World, matchConfig } from '../../src/sim/world';
import { EV_REFUSED } from '../../src/sim/base';
import {
  BUILDINGS,
  COMBAT,
  ECONOMY,
  FACTION_CHEMICAL,
  FACTION_CIVIL,
  FACTION_ELECTRICAL,
  FACTION_MECHANICAL,
  MAPS,
  MAP_OPEN,
  OPEN_GROUND,
  UNITS,
  WEAPONS,
  canGarrison,
  placesFor,
} from '../../src/sim/catalog';
import { CMD_ABILITY, CMD_ATTACK, CMD_BOARD, CMD_MOVE, MOVE_FORCE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE, B_GONE, PLACE_NO_GROUND, PLACE_UNEXPLORED } from '../../src/sim/placement';
import { WIDE } from '../../src/sim/map';
import './flat-city';

/** Step 4D: Tier 3 units and Catalyst Vats. */

const unit = (s: string): number => {
  const k = UNITS.findIndex((u) => u.id === s);
  if (k < 0) throw new Error(s);
  return k;
};
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const at = (tiles: number): number => Math.round(tiles * F.ONE);
const steps = (w: World, n: number): void => {
  for (let t = 0; t < n; t++) w.step();
};

/** Two sides on open ground without bases. */
function field(sides: [number, number]): World {
  return new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), sides, { kind: 'lab', map: MAP_OPEN, opponent: 0, armies: [[], []], fog: 0 });
}

function match(sides: [number, number], opponent = 0, fog = 0): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(CONFIG, MAPS[0]!), sides, { kind: 'base', map: 0, opponent, armies: [[], []], fog });
}

interface Inner {
  addBuilding(type: number, owner: number, tx: number, ty: number, state: number): number;
  mapChanged(): void;
  updatePower(): void;
}

function add(w: World, type: string, owner: number, tx: number, ty: number): number {
  const b = w.base! as unknown as Inner;
  const id = b.addBuilding(building(type), owner, tx, ty, B_DONE);
  b.mapChanged();
  b.updatePower();
  return id;
}

const put = (w: World, team: number, type: string, x: number, y: number): number => w.addUnit(team, unit(type), at(x), at(y));

/** A unit that never fires. */
function quiet(w: World, team: number, type: string, x: number, y: number): number {
  const u = put(w, team, type, x, y);
  w.reload[u] = 1_000_000;
  return u;
}

function until(w: World, n: number, done: () => boolean): number {
  for (let t = 0; t < n; t++) {
    if (done()) return t;
    w.step();
  }
  return done() ? n : -1;
}

function events(w: World, type: number, list = w.events.subarray(0, w.eventCount * EVENT_STRIDE)): number[][] {
  const out: number[][] = [];
  for (let e = 0; e < list.length; e += EVENT_STRIDE) if (list[e] === type) out.push([...list.subarray(e + 1, e + EVENT_STRIDE)]);
  return out;
}

function reloads(w: World, n = 200): void {
  const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
  expect(again.checksum()).toBe(w.checksum());
  steps(w, n);
  steps(again, n);
  expect(again.checksum()).toBe(w.checksum());
}

const apart = (w: World, u: number, x: number, y: number): number => F.distance(w.x[u]!, w.y[u]!, at(x), at(y));

describe('Tunnel Boring Machine', () => {
  it('takes eight soldiers or two vehicles, but no aircraft and no other carrier', () => {
    const t = unit('tunnelBoringMachine');
    const room = UNITS[t]!.carries;
    const fits = (id: string): number => (placesFor(unit(id), t) === 0 ? 0 : Math.trunc(room / placesFor(unit(id), t)));
    expect([fits('hardhat'), fits('compactor'), fits('dumpHauler'), fits('skyCrane'), fits('tunnelBoringMachine')]).toEqual([8, 2, 2, 0, 0]);
    expect(placesFor(t, unit('skyCrane'))).toBe(0);
    expect(placesFor(unit('apexMutant'), unit('fumeCarrier'))).toBe(0);
    expect(canGarrison(unit('apexMutant'))).toBe(false);
  });

  it('goes under, cannot be seen or hit, and comes up 15 seconds later with its load', () => {
    const w = field([FACTION_CIVIL, FACTION_CIVIL]);
    const u = put(w, 0, 'tunnelBoringMachine', 40, 40);
    const tanks = [quiet(w, 0, 'compactor', 37, 40), quiet(w, 0, 'compactor', 40, 43)];
    w.applyCommand({ kind: CMD_BOARD, units: tanks, target: u });
    expect(until(w, 200, () => tanks.every((t) => w.inside[t]! >= 0))).toBeGreaterThan(0);
    const foe = put(w, 1, 'compactor', 45, 40);
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(80), y: at(70) });
    expect(w.inside[u]).toBe(BURIED);
    const hp = w.hp[u];
    const snap = new Int32Array(w.unitCount * UNIT_STRIDE);
    w.writeUnits(snap, 0);
    expect(snap[u * UNIT_STRIDE + U_STATE]! & (STATE_BURIED | STATE_INSIDE)).toBe(STATE_BURIED | STATE_INSIDE);
    expect(snap[u * UNIT_STRIDE + U_X]).toBe(at(80));
    w.step();
    expect(events(w, EV_BURROW)).toHaveLength(1);
    const took = until(w, 400, () => w.inside[u]! < 0);
    expect(took + 1).toBe(COMBAT.burrow.ticks);
    expect(w.target[foe]).toBe(-1);
    expect(w.hp[u]).toBe(hp);
    steps(w, 20);
    expect(apart(w, u, 80, 70)).toBeLessThan(3 * F.ONE);
    for (const t of tanks) {
      expect(w.inside[t]).toBe(-1);
      expect(apart(w, t, 80, 70)).toBeLessThan(5 * F.ONE);
    }
    // Not again before it is ready.
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(40), y: at(40) });
    expect(w.inside[u]).toBe(-1);
  });

  it('comes up only where its player has been, and hidden from the other player', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL], 0, 1);
    const [hx, hy] = MAPS[0]!.hq[0];
    const u = put(w, 0, 'tunnelBoringMachine', hx + 8, hy - 3);
    steps(w, 10);
    const [ex, ey] = MAPS[0]!.hq[1];
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(ex + 2), y: at(ey + 6) });
    expect(w.inside[u]).toBe(-1);
    w.step();
    expect(events(w, EV_REFUSED)[0]![0]).toBe(PLACE_UNEXPLORED);
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(hx + 9), y: at(hy - 6) });
    expect(w.inside[u]).toBe(BURIED);
    w.step();
    expect(events(w, EV_BURROW, w.eventsFor(0))).toHaveLength(1);
    expect(events(w, EV_BURROW, w.eventsFor(1))).toHaveLength(0);
    const snap = new Int32Array(w.unitCount * UNIT_STRIDE);
    w.writeUnits(snap, 1);
    expect(snap[u * UNIT_STRIDE + U_FLAGS]).toBe(0);
    reloads(w, 300);
    expect(w.inside[u]).toBe(-1);
  });

  it('comes up beside a building that went up over its spot, and refuses ground with no room', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL]);
    const map = w.map;
    let spot = -1;
    for (let c = 0; c < map.blocked.length && spot < 0; c++) if (map.blocked[c] && map.nearestIn(WIDE, -1, F.fromInt(c % map.width) + F.HALF, F.fromInt(Math.trunc(c / map.width)) + F.HALF, COMBAT.landingTiles) < 0) spot = c;
    const [hx, hy] = MAPS[0]!.hq[0];
    const u = put(w, 0, 'tunnelBoringMachine', hx + 8, hy - 3);
    if (spot >= 0) {
      w.applyCommand({ kind: CMD_ABILITY, units: [u], x: F.fromInt(spot % map.width), y: F.fromInt(Math.trunc(spot / map.width)) });
      w.step();
      expect(events(w, EV_REFUSED)[0]![0]).toBe(PLACE_NO_GROUND);
    }
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(hx + 9), y: at(hy - 8) });
    add(w, 'batchingPlant', 0, hx + 8, hy - 9);
    until(w, 400, () => w.inside[u]! < 0);
    expect(w.map.region[WIDE]![w.map.cellAt(w.x[u]!, w.y[u]!)]).toBeGreaterThanOrEqual(0);
  });
});

describe('Colossus Walker', () => {
  it('fires at the ground and at aircraft at the same time', () => {
    const w = field([FACTION_MECHANICAL, FACTION_MECHANICAL]);
    put(w, 0, 'colossusWalker', 40, 40);
    const tank = quiet(w, 1, 'bulwark', 46, 40);
    const gyro = quiet(w, 1, 'gyrocopter', 40, 46);
    steps(w, 90);
    expect(w.hp[tank]).toBeLessThan(w.maxHp(tank));
    expect(w.alive[gyro] ? w.hp[gyro]! : 0).toBeLessThan(w.maxHp(gyro));
    reloads(w);
  });

  it('steps on soldiers and light vehicles, not on tanks', () => {
    const w = field([FACTION_MECHANICAL, FACTION_CHEMICAL]);
    const u = quiet(w, 0, 'colossusWalker', 40, 40);
    const light = quiet(w, 1, 'fumeCarrier', 44, 40);
    const man = quiet(w, 1, 'maskedTrooper', 47, 40);
    const heavy = quiet(w, 1, 'corroder', 50, 40);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(55), y: at(40), mode: MOVE_FORCE });
    steps(w, 200);
    expect([w.alive[light], w.alive[man], w.alive[heavy]]).toEqual([0, 0, 1]);
  });
});

describe('Railgun Carriage', () => {
  const gun = WEAPONS[UNITS[unit('railgunCarriage')]!.weapon]!;

  it('hits every enemy on its line, out to its full range, and nobody beside it', () => {
    const w = field([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const u = put(w, 0, 'railgunCarriage', 40, 40);
    const row = [44, 47, 50].map((x) => quiet(w, 1, 'bulwark', x, 40));
    const beside = quiet(w, 1, 'bulwark', 47, 44);
    const friend = quiet(w, 0, 'stormcoilTank', 45.5, 40);
    w.applyCommand({ kind: CMD_ATTACK, units: [u], target: row[0]! });
    const all = [...row, beside, friend];
    until(w, 100, () => w.hp[row[0]!]! < w.maxHp(row[0]!));
    const lost = all.map((j) => w.maxHp(j) - w.hp[j]!);
    const full = Math.trunc((gun.damage * COMBAT.damagePercent[1]![2]!) / 100);
    expect(lost).toEqual([full, full, full, 0, 0]);
  });

  it('breaks buildings from outside a cannon tower\'s reach', () => {
    const w = match([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const [hx, hy] = MAPS[0]!.hq[0];
    const id = add(w, 'smelter', 1, hx + 4, hy - 14);
    const u = put(w, 0, 'railgunCarriage', hx + 5, hy - 4);
    w.applyCommand({ kind: CMD_ATTACK, units: [u], building: id });
    expect(until(w, 1500, () => w.base!.buildings[id]!.state === B_GONE)).toBeGreaterThan(0);
  });
});

describe('Apex Mutant', () => {
  it('leaps where it is told, six tiles at most, over walls and rock', () => {
    const w = field([FACTION_CHEMICAL, FACTION_CIVIL]);
    const u = put(w, 0, 'apexMutant', 40, 40);
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(60), y: at(40) });
    w.step();
    expect(events(w, EV_LEAP)).toHaveLength(1);
    steps(w, COMBAT.leap.ticks);
    expect(apart(w, u, 46, 40)).toBeLessThan(at(0.1));
    const x = w.x[u];
    steps(w, 30);
    expect(w.x[u]).toBe(x);
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(40), y: at(40) });
    steps(w, 30);
    expect(w.x[u]).toBe(x); // not ready yet
  });

  it('stuns enemy vehicles where it lands for two seconds, not friends, soldiers or aircraft', () => {
    const w = field([FACTION_CHEMICAL, FACTION_MECHANICAL]);
    const u = quiet(w, 0, 'apexMutant', 40, 40);
    const near = quiet(w, 1, 'bulwark', 46, 41);
    const far = quiet(w, 1, 'bulwark', 50, 40);
    const man = quiet(w, 1, 'rivetman', 45, 39);
    const gyro = quiet(w, 1, 'gyrocopter', 45, 41);
    const mate = quiet(w, 0, 'corroder', 44, 41);
    w.applyCommand({ kind: CMD_ABILITY, units: [u], x: at(45), y: at(40) });
    until(w, 30, () => w.off[near]! > 0);
    const left = w.off[near]! - w.tick;
    expect(left).toBeGreaterThan(COMBAT.leap.stunTicks - 3);
    expect(left).toBeLessThanOrEqual(COMBAT.leap.stunTicks);
    expect([w.off[far], w.off[man], w.off[gyro], w.off[mate]]).toEqual([0, 0, 0, 0]);
  });

  it('leaps at what it attacks of its own accord, and saves in mid air', () => {
    const w = field([FACTION_CHEMICAL, FACTION_MECHANICAL]);
    const u = put(w, 0, 'apexMutant', 40, 40);
    const foe = quiet(w, 1, 'bulwark', 50, 40);
    w.applyCommand({ kind: CMD_ATTACK, units: [u], target: foe });
    expect(until(w, 100, () => events(w, EV_LEAP).length > 0)).toBeGreaterThan(5);
    steps(w, 4);
    reloads(w, 30);
    expect(w.hp[foe]).toBeLessThan(w.maxHp(foe));
  });

  it('gets its health back by itself', () => {
    const w = field([FACTION_CHEMICAL, FACTION_CIVIL]);
    const u = put(w, 0, 'apexMutant', 40, 40);
    w.hp[u] = 500;
    steps(w, 150);
    expect(w.hp[u]).toBeGreaterThan(650);
  });
});

describe('Catalyst Vats', () => {
  it('heal soldiers near them by one percent a second, not vehicles or those further off', () => {
    const w = match([FACTION_CHEMICAL, FACTION_CIVIL]);
    const [hx, hy] = MAPS[0]!.hq[0];
    add(w, 'biogasDigester', 0, hx + 7, hy - 12);
    add(w, 'catalystVats', 0, hx + 1, hy - 8);
    const near = quiet(w, 0, 'sprayer', hx + 5, hy - 7);
    const tank = quiet(w, 0, 'corroder', hx + 7, hy - 7);
    const far = quiet(w, 0, 'sprayer', hx + 18, hy - 7);
    for (const u of [near, tank, far]) w.hp[u] = 50;
    steps(w, 151);
    expect(w.hp[near]).toBe(60);
    expect([w.hp[tank], w.hp[far]]).toEqual([50, 50]);
  });
});
