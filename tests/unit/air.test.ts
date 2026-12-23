import { describe, expect, it } from 'vitest';
import { ABOARD, EVENT_STRIDE, STATE_VEHICLES_SHIFT, STATE_LOAD_SHIFT, UNIT_STRIDE, U_STATE, WRECK_STRIDE, World, matchConfig } from '../../src/sim/world';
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
  flies,
} from '../../src/sim/catalog';
import { CMD_ABILITY, CMD_ATTACK, CMD_BOARD, CMD_GET_OUT, CMD_MOVE, CMD_QUEUE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE, PLACE_NO_LANDING, PLACE_NO_SCRAP } from '../../src/sim/placement';
import './flat-city';

/** Step 4C, part 3: aircraft. */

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

function match(sides: [number, number], opponent = 0, map = 0): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(CONFIG, MAPS[map]!), sides, { kind: 'base', map, opponent, armies: [[], []], fog: 0 });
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

/** Steps until `done`; returns how many updates it took, or -1. */
function until(w: World, n: number, done: () => boolean): number {
  for (let t = 0; t < n; t++) {
    if (done()) return t;
    w.step();
  }
  return done() ? n : -1;
}

function events(w: World, type: number): number[][] {
  const out: number[][] = [];
  for (let e = 0; e < w.eventCount * EVENT_STRIDE; e += EVENT_STRIDE) if (w.events[e] === type) out.push([...w.events.subarray(e + 1, e + EVENT_STRIDE)]);
  return out;
}

/** What load() says of a crane with a vehicle below it. */
const LIFTED = 1 << (STATE_VEHICLES_SHIFT - STATE_LOAD_SHIFT);

function load(w: World, u: number): number {
  const out = new Int32Array(w.unitCount * UNIT_STRIDE);
  w.writeUnits(out);
  return out[u * UNIT_STRIDE + U_STATE]! >> STATE_LOAD_SHIFT;
}

function reloads(w: World, n = 200): void {
  const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
  expect(again.checksum()).toBe(w.checksum());
  steps(w, n);
  steps(again, n);
  expect(again.checksum()).toBe(w.checksum());
}

/** Rock that stops shots, with open ground on both sides of it, on the match map: a tile on each side in the same row. */
function acrossRock(w: World): [number, number, number] {
  const { reachable, width, height, ground } = w.map;
  const rock = ground.stops;
  for (let y = 20; y < height - 20; y++) {
    for (let x = 20; x < width - 20; x++) {
      const c = y * width + x;
      if (!reachable[c] || !reachable[c - 1]) continue;
      let n = 1;
      while (n < 9 && rock[c + n]) n++;
      if (n >= 4 && n < 9 && reachable[c + n] && reachable[c + n + 1]) return [x, y, n];
    }
  }
  throw new Error('no such rock');
}

describe('flying', () => {
  it('aircraft go straight over a mountain or city block that others drive round', () => {
    const w = match([FACTION_MECHANICAL, FACTION_CIVIL]);
    const [x, y, n] = acrossRock(w);
    const u = quiet(w, 0, 'gyrocopter', x - 0.5, y + 0.5);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(x + n + 1.5), y: at(y + 0.5) });
    let overRock = 0;
    const took = until(w, 90, () => {
      if (w.map.blocked[w.map.cellAt(w.x[u]!, w.y[u]!)]) overRock++;
      return F.distance(w.x[u]!, w.y[u]!, at(x + n + 1.5), at(y + 0.5)) < F.ONE;
    });
    expect(took).toBeGreaterThan(0);
    expect(overRock).toBeGreaterThan(2);
  });

  it('aircraft can stop over rock, and share the air with nobody on the ground', () => {
    const w = match([FACTION_MECHANICAL, FACTION_CIVIL]);
    const [x, y] = acrossRock(w);
    const u = quiet(w, 0, 'gyrocopter', x - 6, y + 0.5);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(x + 2.5), y: at(y + 0.5) });
    steps(w, 120);
    expect(F.distance(w.x[u]!, w.y[u]!, at(x + 2.5), at(y + 0.5))).toBeLessThan(F.ONE);
    const f = field([FACTION_MECHANICAL, FACTION_CIVIL]);
    const tank = quiet(f, 0, 'bulwark', 50, 50);
    const over = quiet(f, 0, 'gyrocopter', 50.2, 50);
    steps(f, 30);
    expect([f.x[tank], f.x[over]]).toEqual([at(50), at(50.2)]);
    const other = quiet(f, 0, 'gyrocopter', 50.4, 50);
    steps(f, 30);
    expect(F.distance(f.x[over]!, f.y[over]!, f.x[other]!, f.y[other]!)).toBeGreaterThan(F.ONE);
  });

  it('a group of aircraft flies at its own speed, not at that of tanks', () => {
    const w = field([FACTION_ELECTRICAL, FACTION_CIVIL]);
    const us = [0, 1, 2, 3].map((k) => quiet(w, 0, 'staticDrone', 30, 40 + 2 * k));
    w.applyCommand({ kind: CMD_MOVE, units: us, x: at(80), y: at(43) });
    // 50 tiles at 380 sub-tiles an update is 135 updates.
    expect(until(w, 190, () => us.every((u) => w.x[u]! > at(76)))).toBeGreaterThan(100);
  });
});

describe('weapons and aircraft', () => {
  it('only weapons that hit aircraft fire at them', () => {
    const w = field([FACTION_CIVIL, FACTION_MECHANICAL]);
    const gyro = quiet(w, 1, 'gyrocopter', 50, 50);
    put(w, 0, 'compactor', 46, 50);
    put(w, 0, 'hardhat', 47, 50);
    steps(w, 60);
    expect(w.hp[gyro]).toBe(w.maxHp(gyro));
    const s = field([FACTION_MECHANICAL, FACTION_MECHANICAL]);
    const target = quiet(s, 1, 'gyrocopter', 50, 50);
    put(s, 0, 'strider', 46, 50);
    steps(s, 60);
    expect(s.hp[target]).toBeLessThan(s.maxHp(target));
  });

  it('every faction has a defense that shoots aircraft down, also one that flies past', () => {
    for (const [f, id] of [
      [FACTION_CIVIL, 'flakNest'],
      [FACTION_MECHANICAL, 'flakTurret'],
      [FACTION_ELECTRICAL, 'sparkGapAA'],
      [FACTION_CHEMICAL, 'flareStack'],
    ] as const) {
      const w = field([f, FACTION_ELECTRICAL]);
      const power = BUILDINGS.find((b) => b.faction === f && b.role === 'power')!.id;
      add(w, power, 0, 30, 30);
      add(w, id, 0, 50, 50);
      const drone = quiet(w, 1, 'staticDrone', 42, 48);
      w.moveUnit(drone, at(62), at(48));
      expect(until(w, 60, () => w.hp[drone]! < w.maxHp(drone)), id).toBeGreaterThan(0);
      const still = quiet(w, 1, 'gyrocopter', 56, 51);
      expect(until(w, 300, () => !w.alive[still]), id).toBeGreaterThan(0);
    }
  });

  it('rock gives no cover from an aircraft, nor to one', () => {
    const w = match([FACTION_MECHANICAL, FACTION_ELECTRICAL]);
    const [x, y, n] = acrossRock(w);
    // Room for the rock and half a tile on both sides.
    expect(n + 1).toBeLessThanOrEqual(WEAPONS[UNITS[unit('strider')]!.weapon]!.range / F.ONE + 4);
    const gyro = put(w, 0, 'gyrocopter', x + 0.5, y + 0.5);
    const tank = quiet(w, 1, 'stormcoilTank', x + n + 0.5, y + 0.5);
    if (n < 5) expect(w.clearShot(w.x[gyro]!, w.y[gyro]!, w.x[tank]!, w.y[tank]!)).toBe(false);
    w.applyCommand({ kind: CMD_ATTACK, units: [gyro], target: tank });
    steps(w, 100);
    expect(w.hp[tank]).toBeLessThan(w.maxHp(tank));
  });

  it('artillery lobs its shells over rock; tanks have to go round', () => {
    const w = match([FACTION_CIVIL, FACTION_ELECTRICAL]);
    const [x, y, n] = acrossRock(w);
    const target = quiet(w, 1, 'stormcoilTank', x + n + 1, y + 0.5);
    const lob = put(w, 0, 'rockfallLauncher', x - 0.5, y + 0.5);
    w.applyCommand({ kind: CMD_ATTACK, units: [lob], target });
    const from = [w.x[lob], w.y[lob]];
    steps(w, 100);
    expect(w.hp[target]).toBeLessThan(w.maxHp(target));
    expect(F.distance(from[0]!, from[1]!, w.x[lob]!, w.y[lob]!)).toBeLessThan(F.ONE);
  });

  it('a pulse, gas and live fences do nothing to aircraft', () => {
    const w = field([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const van = put(w, 0, 'empVan', 50, 50);
    const gyro = quiet(w, 1, 'gyrocopter', 52, 50);
    w.applyCommand({ kind: CMD_ABILITY, units: [van] });
    w.layGas(0, w.x[gyro]!, w.y[gyro]!, 2048);
    steps(w, 30);
    expect(w.off[gyro]).toBe(0);
    expect(w.hp[gyro]).toBe(w.maxHp(gyro));
  });

  it('an aircraft shot down leaves a wreck on open ground, but not on rock', () => {
    const w = match([FACTION_MECHANICAL, FACTION_ELECTRICAL]);
    const [x, y] = acrossRock(w);
    const a = quiet(w, 1, 'staticDrone', x + 1.5, y + 0.5);
    const b = quiet(w, 1, 'staticDrone', x - 0.5, y + 0.5);
    w.kill(a, 0, -1);
    expect(w.writeWrecks().length).toBe(0);
    w.kill(b, 0, -1);
    expect(w.writeWrecks().length).toBe(WRECK_STRIDE);
  });
});

describe('the four aircraft', () => {
  it('need the Tier 2 lab and fly', () => {
    for (const [f, id] of [
      [FACTION_CIVIL, 'skyCrane'],
      [FACTION_MECHANICAL, 'gyrocopter'],
      [FACTION_ELECTRICAL, 'staticDrone'],
      [FACTION_CHEMICAL, 'cropDuster'],
    ] as const) {
      const u = UNITS[unit(id)]!;
      expect(u.faction).toBe(f);
      expect(flies(u.index)).toBe(true);
      expect(BUILDINGS[u.requires[0]!]!.role).toBe('lab');
      expect(BUILDINGS.some((b) => b.faction === f && b.trains.includes(u.index)), id).toBe(true);
    }
  });

  it('a Static Drone does more to aircraft than to soldiers or tanks', () => {
    const w = WEAPONS[UNITS[unit('staticDrone')]!.weapon]!;
    const [soldier, , heavy, , air] = [0, 1, 2, 3, 4].map((a) => World.hitPercent(w, a));
    expect(air!).toBeGreaterThan(2 * soldier!);
    expect(air!).toBeGreaterThan(heavy!);
  });

  it('a Crop Duster flies over its target and back, leaving gas along its way', () => {
    const w = field([FACTION_CHEMICAL, FACTION_CIVIL]);
    const duster = put(w, 0, 'cropDuster', 30, 50);
    const men = [0, 1, 2].map((k) => quiet(w, 1, 'hardhat', 50, 49 + k));
    for (const u of men) w.hp[u] = 1000;
    w.applyCommand({ kind: CMD_ATTACK, units: [duster], target: men[1]! });
    let beyond = 0;
    let gas = 0;
    let stood = 0;
    for (let t = 0; t < 200; t++) {
      const x = w.x[duster]!;
      w.step();
      if (w.x[duster]! > at(52)) beyond++;
      if (t > 5 && w.x[duster] === x) stood++;
      if (w.gasAt(0, at(51.5), at(50))) gas++;
    }
    expect(beyond).toBeGreaterThan(0);
    expect(gas).toBeGreaterThan(0);
    expect(stood).toBeLessThan(3);
    for (const u of men) expect(w.hp[u]).toBeLessThan(1000);
    // Straight over the one it was sent at.
    expect(w.hp[men[1]!]).toBe(Math.min(...men.map((u) => w.hp[u]!)));
  });
});

describe('Sky Crane', () => {
  it('is made at the Helipad', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL]);
    const [hx, hy] = w.base!.map.hq[0]!;
    w.base!.players[0]!.cScrap = 1_000_000;
    add(w, 'materialsTestingLab', 0, hx + 8, hy + 6);
    const pad = add(w, 'helipad', 0, hx + 8, hy);
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: pad, unit: unit('skyCrane'), count: 1 });
    const made = (): boolean => [...w.alive].some((a, i) => a === 1 && w.utype[i] === unit('skyCrane'));
    expect(until(w, 2000, made)).toBeGreaterThan(0);
  });

  it('lifts one vehicle or five soldiers, over anything, and sets them down', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL]);
    const [x, y, n] = acrossRock(w);
    const crane = put(w, 0, 'skyCrane', x - 4, y + 0.5);
    const tanks = [quiet(w, 0, 'compactor', x - 6, y + 0.5), quiet(w, 0, 'compactor', x - 9, y + 0.5)];
    w.applyCommand({ kind: CMD_BOARD, units: tanks, target: crane });
    expect(until(w, 200, () => load(w, crane) === LIFTED)).toBeGreaterThan(0);
    expect(w.inside[tanks[1]!]).toBe(-1);
    const men = [0, 1].map((k) => put(w, 0, 'hardhat', x - 3, y + k));
    w.applyCommand({ kind: CMD_BOARD, units: men, target: crane });
    steps(w, 60);
    expect(load(w, crane)).toBe(LIFTED);
    reloads(w, 30);
    w.applyCommand({ kind: CMD_MOVE, units: [crane], x: at(x + n + 1), y: at(y + 0.5) });
    steps(w, 150);
    w.applyCommand({ kind: CMD_GET_OUT, units: [crane] });
    w.step();
    expect(w.inside[tanks[0]!]).toBe(-1);
    expect(w.map.region[1][w.map.cellAt(w.x[tanks[0]!]!, w.y[tanks[0]!]!)]).toBeGreaterThanOrEqual(0);
    expect(F.distance(w.x[tanks[0]!]!, w.y[tanks[0]!]!, w.x[crane]!, w.y[crane]!)).toBeLessThan(4 * F.ONE);
    const squad = [0, 1, 2, 3, 4, 5].map((k) => put(w, 0, 'hardhat', x + n + 1, y + 1 + k / 2));
    w.applyCommand({ kind: CMD_BOARD, units: squad, target: crane });
    steps(w, 150);
    expect(load(w, crane)).toBe(5);
  });

  it('keeps its load over wide rock, and shot down there takes it along', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL], 0, 2);
    const { rock, width, height } = w.map;
    const r = COMBAT.landingTiles + 1;
    let spot = -1;
    for (let c = 0; c < rock.length && spot < 0; c++) {
      const [x, y] = [c % width, Math.trunc(c / width)];
      if (x < r + 2 || y < r + 2 || x > width - r - 3 || y > height - r - 3) continue;
      let all = true;
      for (let dy = -r; dy <= r && all; dy++) for (let dx = -r; dx <= r; dx++) if (!w.map.blocked[c + dy * width + dx]) all = false;
      if (all) spot = c;
    }
    expect(spot).toBeGreaterThan(0);
    const crane = put(w, 0, 'skyCrane', (spot % width) + 0.5, Math.trunc(spot / width) + 0.5);
    const man = put(w, 0, 'hardhat', 30, 30);
    w.inside[man] = ABOARD + crane;
    expect(load(w, crane)).toBe(1);
    w.applyCommand({ kind: CMD_GET_OUT, units: [crane] });
    w.step();
    expect(events(w, EV_REFUSED).some((e) => e[0] === PLACE_NO_LANDING)).toBe(true);
    expect(load(w, crane)).toBe(1);
    w.kill(crane, 1, -1);
    expect(w.alive[man]).toBe(0);
  });

  it('sets a finished Pillbox down for its price, once, until a Helipad hooks up the next', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL]);
    const b = w.base!;
    const [hx, hy] = b.map.hq[0]!;
    const crane = put(w, 0, 'skyCrane', 64, 64);
    const [cx, cy] = w.snapToReachable(at(64), at(64))!;
    [w.x[crane], w.y[crane]] = [cx, cy];
    const drop = (): void => {
      w.applyCommand({ kind: CMD_ABILITY, units: [crane] });
      w.step();
    };
    const boxes = (): number => b.buildings.filter((k) => k.type === building('pillbox') && k.owner === 0 && k.state === B_DONE).length;
    b.players[0]!.cScrap = 39_900;
    drop();
    expect(events(w, EV_REFUSED).some((e) => e[0] === PLACE_NO_SCRAP)).toBe(true);
    expect(boxes()).toBe(0);
    b.players[0]!.cScrap = 100_000;
    drop();
    expect(boxes()).toBe(1);
    expect(b.players[0]!.cScrap).toBe(60_000);
    const { cooldownTicks } = COMBAT.dropPillbox;
    steps(w, cooldownTicks + 10);
    expect(w.cool[crane]).toBe(cooldownTicks); // far from home
    reloads(w, 60);
    add(w, 'helipad', 0, hx + 8, hy);
    w.applyCommand({ kind: CMD_MOVE, units: [crane], x: at(hx + 9.5), y: at(hy + 1.5) });
    expect(until(w, 2000, () => w.cool[crane] === 0)).toBeGreaterThan(cooldownTicks);
  });
});

describe('the computer and aircraft', () => {
  it('builds aircraft once it has its lab, and anti-air defenses when it sees some', () => {
    const w = match([FACTION_ELECTRICAL, FACTION_MECHANICAL], 1);
    const [hx, hy] = w.base!.map.hq[1]!;
    const lab = add(w, 'machineShop', 1, hx - 10, hy + 4);
    expect(w.base!.buildings[lab]!.owner).toBe(1);
    w.base!.players[1]!.cScrap = 5_000_000;
    const own = (): boolean => [...w.alive].some((a, i) => a === 1 && w.team[i] === 1 && w.utype[i] === unit('gyrocopter'));
    expect(until(w, 6000, own)).toBeGreaterThan(0);
    const flak = (): number => w.base!.buildings.filter((b) => b.owner === 1 && b.type === building('flakTurret')).length;
    expect(flak()).toBe(0);
    const drones = [0, 1, 2].map((k) => quiet(w, 0, 'staticDrone', hx + 2 + k * 2, hy - 6));
    for (const u of drones) w.hp[u] = 100_000;
    expect(until(w, 2500, () => flak() === 2)).toBeGreaterThan(0);
  });
});
