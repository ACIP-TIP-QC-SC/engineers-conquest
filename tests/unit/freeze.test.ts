import { describe, expect, it } from 'vitest';
import { BUILDINGS, FACTIONS, MAPS, UNITS, unitCapOf } from '../../src/sim/catalog';
import { CMD_BUILD, CMD_FORCE_FIRE, CMD_HARVEST, CMD_RESEARCH, CMD_WAYPOINTS, CMD_MOVE, MOVE_NORMAL, ORDER_ATTACK_MOVE, ORDER_FORCE_FIRE, ORDER_FORCE_MOVE, ORDER_HARVEST, ORDER_MOVE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { Rng } from '../../src/sim/rng';
import { World, matchConfig } from '../../src/sim/world';

/**
 * Orders after which the player's units stood still (reported after a long match on
 * Desert Lake): two that stopped the whole match, with an error in every update, and
 * one that left half an army waiting for the other half.
 */

const DESERT = MAPS.findIndex((m) => m.name === 'Desert Lake');
const map = MAPS[DESERT]!;
const unit = (id: string): number => UNITS.findIndex((u) => u.id === id);

/** A match of faction `mine` against Mechanical without a computer player. */
function match(mine = 0): World {
  return new World(3, unitCapOf(map), 'match', matchConfig(CONFIG, map), [mine, 1], { kind: 'base', map: DESERT, opponent: 0, armies: [[], []], fog: 0 });
}

/** Puts a unit of the player's on open ground near tile (x, y). */
function put(w: World, type: number, x: number, y: number): number {
  const [px, py] = w.snapToReachable(F.fromInt(x), F.fromInt(y))!;
  return w.addUnit(0, type, px, py);
}

const steps = (w: World, n: number): void => {
  for (let k = 0; k < n; k++) w.step();
};
const gone = (w: World, u: number, from: readonly [number, number]): number => F.distance(w.x[u]!, w.y[u]!, from[0], from[1]);

describe('Force fire', () => {
  const unarmed = UNITS.filter((u) => u.faction >= 0 && u.weapon < 0);
  it.each(unarmed.map((u) => [u.id, u] as const))('with a %s among the units selected, the match goes on and the rest still fire', (_, u) => {
    const w = match(u.faction);
    const idle = put(w, u.index, 60, 60);
    const gun = put(w, UNITS.find((t) => t.faction === u.faction && t.weapon >= 0)!.index, 62, 60);
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [idle, gun], x: w.x[idle]! + 3 * F.ONE, y: w.y[idle]! });
    expect(w.order[idle]).not.toBe(ORDER_FORCE_FIRE);
    expect(w.order[gun]).toBe(ORDER_FORCE_FIRE);
    expect(() => steps(w, 60)).not.toThrow();
  });

  it('leaves a harvester at its work', () => {
    const w = match();
    const h = put(w, unit('dumpHauler'), 60, 60);
    w.applyCommand({ kind: CMD_HARVEST, units: [h], target: 0 });
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [h], x: F.fromInt(62), y: F.fromInt(60) });
    expect(w.order[h]).toBe(ORDER_HARVEST);
  });

  it('a match saved after it stopped this way goes on again', () => {
    const w = match();
    const h = put(w, unit('dumpHauler'), 60, 60);
    w.resetOrder(h);
    w.order[h] = ORDER_FORCE_FIRE;
    const again = World.fromSave(w.saveState());
    expect(() => steps(again, 60)).not.toThrow();
    expect(again.order[h]).not.toBe(ORDER_FORCE_FIRE);
  });

  const flyers = UNITS.filter((u) => u.weapon >= 0 && u.armor === UNITS[unit('skyCrane')]!.armor);
  it.each(flyers.map((u) => [u.id, u] as const))('sends a %s to a spot far away', (_, u) => {
    const w = match(u.faction);
    const i = put(w, u.index, 60, 60);
    const from = [w.x[i]!, w.y[i]!] as const;
    const [x, y] = w.snapToReachable(F.fromInt(110), F.fromInt(60))!;
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [i], x, y });
    expect(() => steps(w, 90)).not.toThrow();
    expect(gone(w, i, from)).toBeGreaterThan(5 * F.ONE);
  });
});

describe('an army spread over the map', () => {
  /** Twenty units at the front and twenty at home, all told to go to one spot. */
  function spread(): { w: World; front: number[]; home: number[] } {
    const w = match();
    const [hx, hy] = map.hq[0];
    const block = (x: number, y: number): number[] => Array.from({ length: 20 }, (_, k) => put(w, unit(k % 3 ? 'compactor' : 'hardhat'), x + (k % 5) * 2, y + Math.trunc(k / 5) * 2));
    return { w, front: block(150, 60), home: block(hx + 6, hy + 8) };
  }
  const go = (w: World, units: number[]): void => w.applyCommand({ kind: CMD_MOVE, units, x: F.fromInt(180), y: F.fromInt(125), mode: MOVE_NORMAL });

  it('sets off at once, wherever its units stand, and again after every order', () => {
    const { w, front, home } = spread();
    for (let round = 0; round < 2; round++) {
      const at = [...front, ...home].map((u) => [u, w.x[u]!, w.y[u]!] as const);
      go(w, [...front, ...home]);
      steps(w, 150);
      for (const [u, x, y] of at) expect(gone(w, u, [x, y]), `unit ${u}, order ${round + 1}`).toBeGreaterThan(2 * F.ONE);
    }
  });

  it('gets there, all of it', () => {
    const { w, front, home } = spread();
    const all = [...front, ...home];
    go(w, all);
    steps(w, 2700);
    const left = all.filter((u) => [ORDER_MOVE, ORDER_ATTACK_MOVE, ORDER_FORCE_MOVE].includes(w.order[u]!));
    expect(left).toEqual([]);
    for (const u of all) expect(gone(w, u, [F.fromInt(180), F.fromInt(125)])).toBeLessThan(12 * F.ONE);
  });
});

describe('orders of every kind, at random', () => {
  it.each(FACTIONS.map((f) => [f.name, f.index] as const))('never stop a match of %s', (_, faction) => {
    const w = match(faction);
    const rng = new Rng(faction + 1);
    const [hx, hy] = map.hq[0];
    const mine: number[] = [];
    // Some of every unit, one of every building.
    for (const u of UNITS) if (u.faction === faction) for (let k = 0; k < 4; k++) mine.push(put(w, u.index, hx + 8 + rng.nextInt(20), hy - 10 + rng.nextInt(20)));
    for (const b of BUILDINGS) if (b.faction === faction && b.role !== 'hq') w.base!.computerBuilds(0, b.index, hx, hy);
    const [foe, foeY] = map.hq[1];
    for (let k = 0; k < 20; k++) {
      const [x, y] = w.snapToReachable(F.fromInt(foe - 12 + (k % 5) * 2), F.fromInt(foeY + (k >> 2)))!;
      mine.push(w.addUnit(0, UNITS.filter((u) => u.faction === faction)[k % 8]!.index, x, y));
    }
    for (let t = 0; t < 1500; t++) {
      w.base!.players[0]!.cScrap = 1_000_000;
      if (t % 3 === 0) {
        const all = w.base!.buildings.length;
        const x = rng.nextInt(F.fromInt(map.width));
        const y = rng.nextInt(F.fromInt(map.height));
        const kind = 1 + rng.nextInt(CMD_RESEARCH);
        w.applyCommand({
          kind,
          units: mine.filter(() => rng.nextInt(3) === 0),
          x: kind === CMD_BUILD ? hx + rng.nextInt(30) : x,
          y: kind === CMD_BUILD ? hy - 15 + rng.nextInt(30) : y,
          mode: rng.nextInt(3),
          target: rng.nextInt(rng.nextInt(2) ? all : w.unitCount),
          building: rng.nextInt(BUILDINGS.length),
          unit: rng.nextInt(UNITS.length),
          upgrade: rng.nextInt(12) - 1,
          on: rng.nextInt(2),
          ...(kind === CMD_WAYPOINTS ? { points: [x, y, y, x], loop: rng.nextInt(2) } : {}),
        });
      }
      w.step();
    }
    expect(w.tick).toBe(1500);
  });
});
