import { describe, expect, it } from 'vitest';
import { BS_LINK, BUILDING_STRIDE, EV_ARC, gridSurplus, lineStep } from '../../src/sim/base';
import { BUILDINGS, COMBAT, ECONOMY, FACTIONS, FACTION_ELECTRICAL, FACTION_MECHANICAL, MAP_OPEN, OPEN_GROUND, UNITS, WEAPONS } from '../../src/sim/catalog';
import { CMD_BUILD, CMD_BUILD_WALL, CMD_SELL } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { SMALL, WIDE } from '../../src/sim/map';
import { B_DONE } from '../../src/sim/placement';
import { EVENT_STRIDE, EV_FIRED, World, matchConfig } from '../../src/sim/world';
import './flat-city';

/** Step 4B1: Electrical Engineering. Chain lightning, Grid Surplus, live fences and its harvester. */

const unit = (s: string): number => UNITS.findIndex((u) => u.id === s);
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const at = (tiles: number): number => Math.round(tiles * F.ONE);
const steps = (w: World, n: number): void => {
  for (let t = 0; t < n; t++) w.step();
};

/** A quiet match on the flat city: side 0 is Electrical unless told otherwise. */
function match(fog = 1, sides: [number, number] = [FACTION_ELECTRICAL, FACTION_MECHANICAL]): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(), sides, { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog });
}

/** Two sides on open ground without bases. */
function field(): World {
  return new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_ELECTRICAL, FACTION_MECHANICAL], { kind: 'lab', map: MAP_OPEN, opponent: 0, armies: [[], []], fog: 0 });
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

function count(w: World, type: number): number {
  let n = 0;
  for (let e = 0; e < w.eventCount; e++) if (w.events[e * EVENT_STRIDE] === type) n++;
  return n;
}

/** Fence tiles with a live fence of any side. */
const live = (w: World): number => w.base!.fence.reduce((n, v) => n + (v ? 1 : 0), 0);

function reloads(w: World): void {
  const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
  expect(again.checksum()).toBe(w.checksum());
  steps(w, 200);
  steps(again, 200);
  expect(again.checksum()).toBe(w.checksum());
}

describe('chain lightning', () => {
  it('jumps to the nearest enemies close by at half damage, never to the same one twice or to a friend', () => {
    const w = field();
    const foes = [0, 1.5, 3, 9].map((x) => w.addUnit(1, unit('bulwark'), at(60 + x), at(60)));
    const friend = w.addUnit(0, unit('stormcoilTank'), at(60), at(61.8));
    const arc = WEAPONS[UNITS[unit('arcRover')]!.weapon]!;
    expect(arc.chain).toBe(2);
    const before = foes.map((u) => w.hp[u]!);
    w.launch(at(56), at(60), w.x[foes[0]!]!, w.y[foes[0]!]!, foes[0]!, arc, 0, 0, -1);
    let arcs = 0;
    for (let t = 0; t < 2; t++) {
      w.step();
      arcs += count(w, EV_ARC);
    }
    const full = Math.trunc((arc.damage * 125) / 100);
    const half = Math.trunc((arc.damage * 125 * COMBAT.chain.damagePercent) / 10000);
    expect(foes.map((u, k) => before[k]! - w.hp[u]!)).toEqual([full, half, half, 0]);
    expect(w.hp[friend]).toBe(UNITS[unit('stormcoilTank')]!.hp);
    expect(arcs).toBe(2);
  });

  it('a miss does not jump', () => {
    const w = field();
    const foe = w.addUnit(1, unit('bulwark'), at(60), at(60));
    const near = w.addUnit(1, unit('bulwark'), at(62), at(60));
    w.launch(at(56), at(60), at(60), at(57), foe, WEAPONS[UNITS[unit('arcRover')]!.weapon]!, 0, 0, -1);
    steps(w, 2);
    expect([w.hp[foe], w.hp[near]]).toEqual([UNITS[unit('bulwark')]!.hp, UNITS[unit('bulwark')]!.hp]);
  });
});

describe('Grid Surplus', () => {
  it('gives 5% for every 50 spare power, 25% at most, and nothing in a shortage', () => {
    expect([-10, 0, 49, 50, 149, 250, 900].map(gridSurplus)).toEqual([0, 0, 0, 5, 10, 25, 25]);
  });

  it('makes an Arc Tower fire faster, only for Electrical, and ends as soon as the plants go', () => {
    const shots = (plants: number): number => {
      const w = match(0);
      add(w, 'arcTower', 0, 57, 60);
      for (let k = 0; k < plants; k++) add(w, 'turbinePlant', 0, 20 + 3 * k, 60);
      const foe = w.addUnit(1, unit('bulwark'), at(62), at(61));
      let n = 0;
      for (let t = 0; t < 600; t++) {
        w.hp[foe] = 1000;
        w.x[foe] = at(62);
        w.y[foe] = at(61);
        w.step();
        n += count(w, EV_FIRED);
      }
      w.alive[foe] = 0;
      return n;
    };
    const plain = shots(1); // 75 spare: 5%
    const fast = shots(3); // 375 spare: 25%
    expect(fast / plain).toBeGreaterThan(1.1);
    const w = match();
    add(w, 'turbinePlant', 0, 20, 60);
    expect(w.base!.surplusPercent(0)).toBe(15);
    const other = match(1, [FACTION_MECHANICAL, FACTION_ELECTRICAL]);
    add(other, 'combustionPlant', 0, 20, 60);
    expect(other.base!.surplusPercent(0)).toBe(0);
  });
});

describe('live fences', () => {
  /** A line of pylons down the map's open middle, owned by side 0. */
  function fenced(fog = 1): { w: World; pylons: number[]; plant: number } {
    const w = match(fog);
    const plant = add(w, 'turbinePlant', 0, 20, 60);
    const pylons = [55, 60, 65].map((y) => add(w, 'fencePylon', 0, 60, y));
    return { w, pylons, plant };
  }

  it('link pylons in a line up to 5 tiles apart, over open ground only', () => {
    const { w, pylons } = fenced();
    expect(live(w)).toBe(8);
    expect(pylons.map((p) => w.base!.buildings[p]!.link)).toEqual([5 << 3, 5 << 3, 0]);
    add(w, 'fencePylon', 0, 66, 60); // 6 tiles: too far
    expect(live(w)).toBe(8);
    add(w, 'steelPlateWall', 1, 60, 57);
    expect(live(w)).toBe(4);
  });

  it('go off without power and come back with it, and when a pylon falls', () => {
    const { w, pylons, plant } = fenced();
    w.applyCommand({ kind: CMD_SELL, units: [], target: plant });
    expect(live(w)).toBe(0);
    add(w, 'turbinePlant', 0, 20, 60);
    expect(live(w)).toBe(8);
    w.applyCommand({ kind: CMD_SELL, units: [], target: pylons[2]! });
    expect(live(w)).toBe(4);
  });

  it('go when either end is sold or destroyed', () => {
    for (const end of [0, 1, 2]) {
      const sold = fenced();
      sold.w.applyCommand({ kind: CMD_SELL, units: [], target: sold.pylons[end]! });
      expect(live(sold.w), `sold ${end}`).toBe(end === 1 ? 0 : 4);
      const shot = fenced();
      shot.w.base!.hurtBuilding(shot.pylons[end]!, WEAPONS[UNITS[unit('bulwark')]!.weapon]!, 10_000, 1, -1);
      expect(shot.w.base!.buildings[shot.pylons[end]!]!.state).not.toBe(B_DONE);
      expect(live(shot.w), `destroyed ${end}`).toBe(end === 1 ? 0 : 4);
    }
  });

  it('keep enemy soldiers out, let your own through', () => {
    const { w } = fenced();
    const foe = w.addUnit(1, unit('rivetman'), at(57), at(58));
    const mine = w.addUnit(0, unit('voltRifleman'), at(57), at(62.5));
    for (let t = 0; t < 60; t++) {
      // Both march east, straight at the fence.
      for (const u of [foe, mine]) {
        w.hp[u] = 1000;
        w.reload[u] = 99;
      }
      w.step();
    }
    w.moveUnit(foe, at(64), at(58));
    w.moveUnit(mine, at(64), at(62.5));
    let through = false;
    for (let t = 0; t < 400; t++) {
      for (const u of [foe, mine]) {
        w.hp[u] = 1000;
        w.reload[u] = 99;
      }
      w.step();
      const c = w.map.cellAt(w.x[foe]!, w.y[foe]!);
      if (w.base!.fence[c]) through = true;
    }
    expect(through).toBe(false);
    // It went round the end of the fence instead; yours walked through.
    expect(w.x[foe]! >> 10).toBeGreaterThanOrEqual(63);
    expect(w.x[mine]! >> 10).toBeGreaterThanOrEqual(63);
  });

  it('shock enemy vehicles that cross, not your own', () => {
    const { w } = fenced();
    const foe = w.addUnit(1, unit('bulwark'), at(56), at(57.5));
    const mine = w.addUnit(0, unit('stormcoilTank'), at(56), at(62.5));
    for (const u of [foe, mine]) w.moveUnit(u, at(64), u === foe ? at(57.5) : at(62.5));
    for (let t = 0; t < 120; t++) {
      for (const u of [foe, mine]) w.reload[u] = 99;
      w.step();
    }
    expect(w.x[foe]! >> 10).toBeGreaterThan(61);
    const lost = UNITS[unit('bulwark')]!.hp - w.hp[foe]!;
    const hit = Math.trunc((COMBAT.fence.damage * 125) / 100);
    expect(lost % hit).toBe(0);
    expect(lost).toBeGreaterThanOrEqual(hit);
    expect(w.hp[mine]).toBe(UNITS[unit('stormcoilTank')]!.hp);
  });

  it('are planned round by the other side only once it has seen them', () => {
    const { w } = fenced();
    steps(w, 6);
    const c = 57 * w.map.width + 60;
    const enemy = w.viewOf(1);
    expect(enemy.fence[c]).toBe(0);
    expect(w.viewOf(0).fence[c]).toBe(0);
    w.hp[w.addUnit(1, unit('strider'), at(68), at(58))] = 1000;
    steps(w, 6);
    expect(enemy.fence[c]).toBe(1);
    expect(enemy.region[SMALL][c]).toBe(-1);
    expect(enemy.region[WIDE][c]).toBeGreaterThanOrEqual(0);
    expect(w.viewOf(0).fence[c]).toBe(0);
  });

  it('that go are forgotten by the other side only when it sees that', () => {
    for (const watching of [true, false]) {
      const { w, pylons, plant } = fenced();
      const scout = w.addUnit(1, unit('strider'), at(68), at(58));
      w.reload[scout] = 9999;
      steps(w, 6);
      const c = 57 * w.map.width + 60;
      expect(w.viewOf(1).fence[c]).toBe(1);
      if (!watching) {
        w.alive[scout] = 0;
        steps(w, 6);
      }
      w.applyCommand({ kind: CMD_SELL, units: [], target: watching ? pylons[0]! : plant });
      steps(w, 6);
      expect(live(w)).toBe(watching ? 4 : 0);
      expect(w.viewOf(1).fence[c]).toBe(watching ? 0 : 1);
      // Someone comes to look.
      w.reload[w.addUnit(1, unit('strider'), at(68), at(58))] = 9999;
      steps(w, 6);
      expect(w.viewOf(1).fence[c]).toBe(0);
    }
  });

  it('show on the screen as last seen, and reload exactly from a save', () => {
    const { w, pylons } = fenced();
    const link = (viewer: number): number => w.base!.writeBuildings(viewer)[pylons[0]! * BUILDING_STRIDE + BS_LINK]!;
    expect([link(0), link(1)]).toEqual([5 << 3, 0]);
    w.addUnit(1, unit('strider'), at(68), at(58));
    steps(w, 6);
    expect(link(1)).toBe(5 << 3);
    reloads(w);
  });

  it('a line of pylons is drawn with one stroke, as far apart as they link', () => {
    const w = match();
    const [hx, hy] = [w.base!.buildings[0]!.tx, w.base!.buildings[0]!.ty];
    add(w, 'turbinePlant', 0, hx + 6, hy);
    const type = building('fencePylon');
    expect(lineStep(type)).toBe(5);
    const n = w.base!.buildings.length;
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: type, x: hx, y: hy - 3, x2: hx + 7, y2: hy - 3 });
    const made = w.base!.buildings.slice(n);
    expect(made.map((b) => [b.tx, b.ty])).toEqual([[hx, hy - 3], [hx + 5, hy - 3]]);
    steps(w, 200);
    expect(live(w)).toBe(4);
    // Something built between them cuts the fence.
    w.applyCommand({ kind: CMD_BUILD, units: [], building: building('turbinePlant'), x: hx + 2, y: hy - 4 });
    expect(live(w)).toBe(0);
  });
});

describe('the Electrical side', () => {
  it('unloads twice as fast', () => {
    expect(UNITS[FACTIONS[FACTION_ELECTRICAL]!.harvester]!.unloadPercent).toBe(200);
    const w = match();
    const id = add(w, 'smelter', 0, 24, 100);
    const h = w.addUnit(0, unit('inductionHauler'), at(25.5), at(104));
    w.base!.cargo[h] = 500;
    w.base!.hRefinery[h] = id;
    w.base!.hState[h] = 4; // unloading
    w.order[h] = 9;
    const money = w.base!.players[0]!.cScrap;
    // Set to work by its own routine, whatever the order's number is.
    w.base!.steerHarvester(h);
    expect(w.base!.players[0]!.cScrap - money).toBe(ECONOMY.unloadPerTick * 2 * 100);
  });

  it('as the computer: starts built up with an Arc Tower, harvests, trains and attacks', () => {
    const w = new World(1, ECONOMY.unitCap, 'match', matchConfig(), [FACTION_MECHANICAL, FACTION_ELECTRICAL]);
    const b = w.base!;
    const ids = b.buildings.filter((x) => x.owner === 1).map((x) => BUILDINGS[x.type]!.id);
    expect(ids).toEqual(expect.arrayContaining(['mainSubstation', 'turbinePlant', 'smelter', 'lineworkerDepot', 'motorWorks', 'arcTower']));
    expect(b.lowPower(1)).toBe(false);
    steps(w, 15 * 60 * 6);
    expect(b.players[1]!.built).toBeGreaterThan(8);
    expect(b.aiWaves[1]).toBeGreaterThan(0);
  });

  it('as the computer: its enemy soldiers walled off by a fence break a pylon', () => {
    const w = new World(1, ECONOMY.unitCap, 'match', matchConfig(), [FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const hq = w.base!.buildings[0]!;
    add(w, 'turbinePlant', 0, hq.tx, hq.ty - 3);
    // A closed ring of fences round the HQ and its plant.
    const [x0, y0] = [hq.tx - 5, hq.ty - 8];
    const ring: number[] = [];
    for (let k = 0; k <= 3; k++) {
      for (const [x, y] of [[x0 + 5 * k, y0], [x0 + 5 * k, y0 + 15], [x0, y0 + 5 * k], [x0 + 15, y0 + 5 * k]] as const) {
        if (w.map.building[y * w.map.width + x]! < 0 && !w.map.blocked[y * w.map.width + x]) ring.push(add(w, 'fencePylon', 0, x, y));
      }
    }
    const men = [0, 1, 2, 3, 4, 5].map((k) => w.addUnit(1, unit('rivetman'), at(x0 + 24), at(y0 + 4 + k)));
    w.attackMove(men, at(hq.tx + 2), at(hq.ty + 2));
    let broken = 0;
    for (let t = 0; t < 15 * 120 && !broken; t++) {
      w.step();
      for (const u of men) w.hp[u] = 1000;
      broken = ring.filter((id) => w.base!.buildings[id]!.state !== B_DONE).length;
    }
    expect(broken).toBeGreaterThan(0);
  });
});
