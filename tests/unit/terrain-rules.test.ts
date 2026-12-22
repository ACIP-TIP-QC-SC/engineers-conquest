import { describe, expect, it } from 'vitest';
import { COMBAT, MAPS, UNITS, WEAPONS, makeMap, type MapDef } from '../../src/sim/catalog';
import { CMD_ATTACK, CMD_FORCE_FIRE, CMD_MOVE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { World, matchConfig } from '../../src/sim/world';

/**
 * A map for these tests: a plateau on the left with one ramp down to the right
 * (its top at x 30), a mountain on the low ground, a lake, and a strip of rough
 * ground with a gap at the bottom. Wider than it is high.
 */
const HILL = makeMap({
  name: 'Hill',
  look: 'snow',
  width: 96,
  height: 64,
  hq: [4, 4],
  plateaus: [
    [
      [0, 0],
      [30, 0],
      [30, 64],
      [0, 64],
    ],
  ],
  ramps: [[30, 40, 7, 12, 'W']],
  mountains: [
    [
      [50, 10],
      [56, 10],
      [56, 22],
      [50, 22],
    ],
  ],
  water: [
    [
      [50, 40],
      [56, 40],
      [56, 46],
      [50, 46],
    ],
  ],
  rough: [
    [
      [70, 0],
      [74, 0],
      [74, 56],
      [70, 56],
    ],
  ],
  fields: [],
});
const HILL_INDEX = (MAPS as MapDef[]).push(HILL) - 1;

const type = (id: string): number => UNITS.findIndex((u) => u.id === id);
const at = (tile: number): number => tile * F.ONE + F.HALF;
const rangeOf = (id: string): number => WEAPONS[UNITS[type(id)]!.weapon]!.range / F.ONE;

function hill(): World {
  return new World(3, 256, 'match', matchConfig(CONFIG, HILL), [0, 1], { kind: 'lab', map: HILL_INDEX, opponent: 0, armies: [[], []], fog: 0 });
}
const put = (w: World, team: number, id: string, x: number, y: number): number => w.addUnit(team, type(id), at(x), at(y));

function run(w: World, ticks: number, each?: () => void): void {
  for (let t = 0; t < ticks; t++) {
    w.step();
    each?.();
  }
}

describe('high ground', () => {
  const r = rangeOf('rivetman');
  // The enemy just past normal range, holding its fire (a harvester).
  const fight = (x: number, y: number, ex: number): number => {
    const w = hill();
    const u = put(w, 0, 'hardhat', x, y);
    const e = put(w, 1, 'scrapCrawler', ex, y);
    w.y[e] = w.y[u]!;
    w.x[e] = w.x[u]! + rangeOf('hardhat') * F.ONE + 900;
    const before = w.hp[e]!;
    run(w, 40);
    return before - w.hp[e]!;
  };

  it('adds a tile of range against low ground, and only then', () => {
    expect(r).toBe(5);
    expect(COMBAT.highGroundRange).toBe(F.ONE);
    expect(fight(28, 20, 34)).toBeGreaterThan(0); // down from the plateau
    expect(fight(14, 20, 20)).toBe(0); // along the plateau
    expect(fight(40, 30, 46)).toBe(0); // on low ground
  });

  it('gives nothing to a unit below firing up', () => {
    const w = hill();
    const u = put(w, 0, 'hardhat', 34, 20);
    const e = put(w, 1, 'scrapCrawler', 28, 20);
    w.x[u] = w.x[e]! + rangeOf('hardhat') * F.ONE + 900;
    const before = w.hp[e]!;
    run(w, 40);
    expect(w.hp[e]).toBe(before);
  });

  it('keeps an attacker on the plateau when it can hit from there', () => {
    const w = hill();
    const u = put(w, 0, 'compactor', 27, 20);
    const e = put(w, 1, 'scrapCrawler', 35, 20);
    w.applyCommand({ kind: CMD_ATTACK, units: [u], target: e });
    run(w, 200);
    expect(w.hp[e]).toBeLessThan(UNITS[type('scrapCrawler')]!.hp);
    expect(w.map.ground.level[w.map.cellAt(w.x[u]!, w.y[u]!)]).toBe(1);
  });

  it('hides nothing: units below see units on the plateau', () => {
    const w = new World(3, 256, 'match', matchConfig(CONFIG, HILL), [0, 1], { kind: 'lab', map: HILL_INDEX, opponent: 0, armies: [[], []], fog: 1 });
    put(w, 0, 'hardhat', 32, 20);
    const e = put(w, 1, 'scrapCrawler', 27, 20);
    run(w, 10);
    expect(w.sees(0, w.x[e]!, w.y[e]!)).toBe(true);
  });
});

describe('rock stops shots', () => {
  it('for a unit choosing for itself: it neither fires at nor chooses an enemy behind a mountain', () => {
    const w = hill();
    const u = put(w, 0, 'compactor', 48, 16);
    const e = put(w, 1, 'scrapCrawler', 49, 16);
    [w.x[u], w.x[e]] = [at(49) - 500, at(56) + 300]; // under 8 tiles apart, all of it rock
    w.x[u] = w.x[e]! - rangeOf('compactor') * F.ONE;
    w.x[u] = Math.min(w.x[u]!, at(49) - 400);
    expect(w.clearShot(w.x[u]!, w.y[u]!, w.x[e]!, w.y[e]!)).toBe(false);
    expect(w.clearShot(w.x[e]!, w.y[e]!, w.x[u]!, w.y[u]!)).toBe(false);
    run(w, 60);
    expect(w.hp[e]).toBe(UNITS[type('scrapCrawler')]!.hp);
  });

  it('but cliffs, ramps and water do not', () => {
    const w = hill();
    expect(w.clearShot(at(25), at(20), at(35), at(20))).toBe(true);
    expect(w.clearShot(at(28), at(45), at(40), at(45))).toBe(true);
    expect(w.clearShot(at(48), at(43), at(58), at(43))).toBe(true);
    expect(w.clearShot(at(48), at(12), at(58), at(20))).toBe(false);
    // Past the corner of the mountain.
    expect(w.clearShot(at(46), at(8), at(58), at(8))).toBe(true);
  });

  it.each([
    ['Attack', CMD_ATTACK],
    ['Force fire', CMD_FORCE_FIRE],
  ])('%s behind a mountain: the unit moves until its line is clear, then fires', (_n, kind) => {
    const w = hill();
    const u = put(w, 0, 'compactor', 48, 20);
    const e = put(w, 1, 'scrapCrawler', 58, 20);
    const full = w.hp[e]!;
    if (kind === CMD_ATTACK) w.applyCommand({ kind, units: [u], target: e });
    else w.applyCommand({ kind, units: [u], x: w.x[e]!, y: w.y[e]! });
    let firedBlocked = false;
    let last = w.fought[u];
    run(w, 300, () => {
      const fired = w.fought[u] !== last;
      last = w.fought[u];
      if (fired && !w.clearShot(w.x[u]!, w.y[u]!, w.x[e]!, w.y[e]!)) firedBlocked = true;
    });
    expect(firedBlocked).toBe(false);
    expect(w.hp[e]).toBeLessThan(full);
  });
});

describe('moving on two levels', () => {
  it('a unit told to go below the cliff takes the ramp and never crosses the rim', () => {
    const w = hill();
    const u = put(w, 0, 'compactor', 26, 10);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(36), y: at(10) });
    let ramp = false;
    run(w, 900, () => {
      const c = w.map.cellAt(w.x[u]!, w.y[u]!);
      expect(w.map.ground.rock[c]).toBe(0);
      if (w.map.ground.rampOf[c]) ramp = true;
    });
    expect(ramp).toBe(true);
    expect(F.distance(w.x[u]!, w.y[u]!, at(36), at(10))).toBeLessThan(2 * F.ONE);
  });

  it('a hundred units go down the ramp and all arrive, nobody over the cliff', () => {
    const w = hill();
    const units = Array.from({ length: 100 }, (_, k) => put(w, 0, k % 3 ? 'hardhat' : 'compactor', 3 + (k % 10) * 2, 12 + Math.trunc(k / 10) * 2));
    w.applyCommand({ kind: CMD_MOVE, units, x: at(60), y: at(32) });
    run(w, 1200, () => {
      if (w.tick % 5) return;
      for (const u of units) if (w.map.ground.rock[w.map.cellAt(w.x[u]!, w.y[u]!)]) throw new Error(`unit ${u} on a cliff in update ${w.tick}`);
    });
    const near = units.filter((u) => w.x[u]! > at(40)).length;
    expect(near).toBe(100);
  });

  it('a harvester goes round rough ground, a Scrap Crawler and a tank straight over it', () => {
    const crossed = (id: string, team: number): boolean => {
      const w = hill();
      const u = put(w, team, id, 66, 20);
      if (team === 0) w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(80), y: at(20) });
      else w.moveUnit(u, at(80), at(20));
      let rough = false;
      run(w, 900, () => {
        if (w.map.ground.kind[w.map.cellAt(w.x[u]!, w.y[u]!)] === 1) rough = true;
      });
      expect(F.distance(w.x[u]!, w.y[u]!, at(80), at(20))).toBeLessThan(2 * F.ONE);
      return rough;
    };
    expect(crossed('dumpHauler', 0)).toBe(false);
    expect(crossed('scrapCrawler', 1)).toBe(true);
    expect(crossed('compactor', 0)).toBe(true);
  });

  it('a map wider than high keeps units on it', () => {
    const w = hill();
    const u = put(w, 0, 'hardhat', 90, 60);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: at(200), y: at(200) });
    run(w, 120);
    expect(w.x[u]).toBeLessThan(96 * F.ONE);
    expect(w.y[u]).toBeLessThan(64 * F.ONE);
    expect(w.x[u]).toBeGreaterThan(at(92));
  });

  it('a save on this map reloads exactly', () => {
    const w = hill();
    const units = Array.from({ length: 30 }, (_, k) => put(w, 0, 'hardhat', 3 + (k % 10) * 2, 12 + Math.trunc(k / 10) * 2));
    w.applyCommand({ kind: CMD_MOVE, units, x: at(60), y: at(32) });
    run(w, 200);
    const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    expect(again.checksum()).toBe(w.checksum());
    run(w, 200);
    run(again, 200);
    expect(again.checksum()).toBe(w.checksum());
  });
});
