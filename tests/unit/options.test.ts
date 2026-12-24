import { describe, expect, it } from 'vitest';
import { World, matchConfig, STATE_PERK, U_STATE, UNIT_STRIDE, type MatchSetup, type WorldSave } from '../../src/sim/world';
import { BUILDINGS, ECONOMY, MAPS, MAP_CANYON, UNITS, WEAPONS, unitCapOf } from '../../src/sim/catalog';
import { CMD_BUILD, CMD_FORCE_FIRE } from '../../src/sim/commands';
import { B_DONE, B_GONE, PLACE_NO_HQ, PLACE_OK, PLACE_TOO_FAR, canPlace } from '../../src/sim/placement';
import { WINNER_NONE } from '../../src/sim/base';
import { CRATES, CRATE_SHOWN, CRATE_STRIDE, PERK_ARMOR, PERK_FIRE, PERK_SPEED, openAs, writeCrates, type CrateId } from '../../src/sim/crates';
import { BRIDGE_HP } from '../../src/sim/bridges';
import { BRIDGE, WATER } from '../../src/sim/terrain';
import { TICK_MS, tickMs } from '../../src/sim/protocol';
import * as F from '../../src/sim/fixed';
import { SMALL } from '../../src/sim/map';

const MAP_ISLANDS = 3;
const type = (id: string): number => BUILDINGS.findIndex((b) => b.id === id);
const unit = (id: string): number => UNITS.findIndex((u) => u.id === id);

function match(setup: Partial<MatchSetup>, factions = [0, 1]): World {
  const map = MAPS[setup.map ?? 0]!;
  return new World(7, unitCapOf(map, factions.length), 'match', matchConfig(undefined, map), factions, { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog: 1, ...setup });
}
const run = (w: World, ticks: number): void => {
  for (let k = 0; k < ticks; k++) w.step();
};
const reload = (w: World): World => World.fromSave(JSON.parse(JSON.stringify(w.saveState())) as WorldSave);
const hqOf = (w: World, p: number): number => w.base!.buildings.findIndex((b) => b.owner === p && BUILDINGS[b.type]!.role === 'hq');
/** Brings building `id` down with one hit. */
const topple = (w: World, id: number): void => {
  w.base!.buildings[id]!.hp = 1;
  w.base!.hurtBuilding(id, WEAPONS[UNITS[unit('compactor')]!.weapon]!, 100, 1 - w.base!.buildings[id]!.owner);
};

describe('starting spots, credits and sides', () => {
  it('puts each player on the start they chose, also when a map has more starts than players', () => {
    const w = match({ map: MAP_CANYON, starts: [2, 0, 3], sides: [0, 1, 1] }, [0, 1, 2]);
    const { hq } = MAPS[MAP_CANYON]!;
    [2, 0, 3].forEach((s, p) => {
      const b = w.base!.buildings[hqOf(w, p)]!;
      expect([b.tx, b.ty]).toEqual([...hq[s]!]);
      expect(w.base!.homeTile(p)).toEqual(hq[s]);
    });
    expect(w.sides).toBe(2);
    expect(w.foes(1, 2)).toBe(false);
  });

  it('starts with the chosen Scrap, or the usual amount', () => {
    expect(match({ credits: 20000 }).base!.players.map((p) => p.cScrap)).toEqual([2_000_000, 2_000_000]);
    expect(match({}).base!.players[0]!.cScrap).toBe(ECONOMY.startScrap * 100);
  });

  it('the clock goes slower or faster, and the rules stay the same', () => {
    expect(tickMs({ speed: 200 })).toBe(TICK_MS / 2);
    expect(tickMs({})).toBe(TICK_MS);
    const [a, b] = [match({ speed: 150 }), match({})];
    run(a, 60);
    run(b, 60);
    expect(a.checksum()).toBe(b.checksum());
  });
});

describe('short game', () => {
  it('builds twice as fast', () => {
    const [hx, hy] = MAPS[0]!.hq[0];
    const spent = (short: number): number => {
      const w = match({ short });
      w.applyCommand({ kind: CMD_BUILD, units: [], building: type('generatorYard'), x: hx + 6, y: hy });
      run(w, 20);
      return w.base!.buildings.at(-1)!.spent;
    };
    expect(spent(1)).toBe(2 * spent(0));
    expect(spent(0)).toBeGreaterThan(0);
  });
});

describe("building next to an ally's base", () => {
  it('is allowed only with the option, and never next to an enemy', () => {
    const t = type('generatorYard');
    for (const allyBuild of [0, 1]) {
      const w = match({ map: MAP_CANYON, sides: [0, 1, 1, 0], allyBuild }, [0, 1, 2, 3]);
      const near = (p: number): number => {
        const [x, y] = w.base!.homeTile(p);
        const tries = [[6, 0], [-6, 0], [0, 6], [0, -6]].map(([dx, dy]) => canPlace(w.base!.place, 0, 0, t, x + dx!, y + dy!));
        return tries.includes(PLACE_OK) ? PLACE_OK : tries.includes(PLACE_TOO_FAR) ? PLACE_TOO_FAR : tries[0]!;
      };
      expect(near(3)).toBe(allyBuild ? PLACE_OK : PLACE_TOO_FAR);
      expect(near(1)).toBe(PLACE_TOO_FAR);
    }
  });
});

describe('Instant Capture off', () => {
  it('a player fights on without an HQ, builds nothing new, and is out with the last building but walls', () => {
    const w = match({ instant: 0, levels: [0, 1] });
    const b = w.base!;
    const [x, y] = b.homeTile(1);
    const plant = b.addBuilding(type('combustionPlant'), 1, x + 6, y, B_DONE);
    b.addBuilding(type('steelPlateWall'), 1, x + 6, y + 6, B_DONE);
    b.mapChanged();
    expect(b.known(plant, 0)).toBe(false);
    topple(w, hqOf(w, 1));
    run(w, 40);
    expect(b.winner).toBe(WINNER_NONE);
    expect(b.players[1]!.headless).toBe(1);
    expect(b.known(plant, 0)).toBe(true);
    expect(canPlace(b.place, 1, 1, type('combustionPlant'), x + 6, y + 3)).toBe(PLACE_NO_HQ);
    const c = reload(w);
    expect(c.checksum()).toBe(w.checksum());
    topple(w, plant);
    run(w, 20);
    expect(b.winner).toBe(0);
  });

  it('left on, losing the HQ loses', () => {
    const w = match({ instant: 1 });
    const [x, y] = w.base!.homeTile(1);
    w.base!.addBuilding(type('combustionPlant'), 1, x + 6, y, B_DONE);
    topple(w, hqOf(w, 1));
    run(w, 20);
    expect(w.base!.winner).toBe(0);
  });
});

describe('supply crates', () => {
  const kind = (id: CrateId): number => CRATES.kinds.findIndex((c) => c.id === id);

  it('fall now and then, only so many, and are opened by the unit that gets there', () => {
    const w = match({ crates: 1 });
    run(w, CRATES.everyTicks * 8);
    const lying = (): number[] => {
      const out: number[] = [];
      for (let k = 0; k < w.base!.crates.length; k += CRATE_STRIDE) if (w.base!.crates[k]) out.push(k);
      return out;
    };
    expect(lying()).toHaveLength(2 + CRATES.extra);
    expect(writeCrates(w.base!, 0)).toHaveLength(0); // out of sight
    const at = lying()[0]!;
    w.addUnit(0, unit('hardhat'), w.base!.crates[at + 1]!, w.base!.crates[at + 2]!);
    w.step(); // sight is worked out every few updates
    run(w, 5);
    expect(w.base!.crates[at]).toBe(0);
    const again = reload(w);
    expect(again.checksum()).toBe(w.checksum());
    run(w, 900);
    run(again, 900);
    expect(again.checksum()).toBe(w.checksum());
  });

  it('shows a crate the player has seen', () => {
    const w = match({ crates: 1 });
    run(w, CRATES.everyTicks * 3);
    const c = w.base!.crates;
    w.addUnit(0, unit('hardhat'), c[1]! + 4 * F.ONE, c[2]!);
    run(w, 6);
    expect(writeCrates(w.base!, 0)).toHaveLength(CRATE_SHOWN);
  });

  it('gives what is in it', () => {
    const w = match({ crates: 1 });
    const b = w.base!;
    const [hx, hy] = b.homeTile(0);
    const [x, y] = [F.fromInt(hx + 8), F.fromInt(hy + 2)];
    const i = w.addUnit(0, unit('compactor'), x, y);
    const friend = w.addUnit(0, unit('hardhat'), x + F.ONE, y);
    const far = w.addUnit(0, unit('hardhat'), x, y + 12 * F.ONE);
    const give = (id: CrateId): void => openAs(b, i, x, y, kind(id));
    for (const id of ['firepower', 'armor', 'speed'] as const) give(id);
    expect([w.perk[i], w.perk[friend], w.perk[far]]).toEqual([PERK_FIRE | PERK_ARMOR | PERK_SPEED, PERK_FIRE | PERK_ARMOR | PERK_SPEED, 0]);
    const out = new Int32Array(w.unitCount * UNIT_STRIDE);
    w.writeUnits(out, 0);
    expect(out[i * UNIT_STRIDE + U_STATE]! & STATE_PERK).toBe(STATE_PERK);
    give('rank');
    expect([w.rank[i], w.rank[friend], w.rank[far]]).toEqual([1, 1, 0]);
    w.hp[far] = 1;
    b.buildings[0]!.hp = 5;
    give('repair');
    expect(w.hp[far]).toBe(w.maxHp(far));
    expect(b.buildings[0]!.hp).toBe(BUILDINGS[b.buildings[0]!.type]!.hp);
    const scrap = b.players[0]!.cScrap;
    give('scrap');
    expect(b.players[0]!.cScrap - scrap).toBe(CRATES.scrap * 100);
    const units = b.unitsOf(0);
    give('unit');
    expect(b.unitsOf(0)).toBe(units + 1);
    expect(b.known(hqOf(w, 1), 0)).toBe(false);
    give('scan');
    run(w, 10);
    expect(b.known(hqOf(w, 1), 0)).toBe(true);
    const [ex, ey] = b.homeOf(1);
    expect(w.sees(0, ex, ey)).toBe(true);
    run(w, CRATES.scanTicks);
    expect(w.sees(0, ex, ey)).toBe(false);
  });

  it('without the option none fall, and the match is the one it always was', () => {
    const w = match({ crates: 0 });
    run(w, CRATES.everyTicks * 4);
    expect(w.base!.crates.some((v) => v)).toBe(false);
  });
});

describe('destroyable bridges', () => {
  /** A unit on each side of the first bridge of Island City, and one on it. */
  const [bx, by, bw, bh] = MAPS[MAP_ISLANDS]!.shapes.bridges![0]!;
  const mid = [F.fromInt(bx) + ((bw * F.ONE) >> 1), F.fromInt(by) + ((bh * F.ONE) >> 1)] as const;

  it('stand a lot of Force fire, then fall with what is on them', () => {
    const w = match({ map: MAP_ISLANDS, bridges: 1 });
    const b = w.base!;
    const on = w.addUnit(0, unit('hardhat'), ...mid);
    const cell = w.map.cellAt(...mid);
    const shot = WEAPONS[UNITS[unit('compactor')]!.weapon]!;
    b.hitAt(...mid, shot, 0);
    expect(b.bridgeHp[0]).toBeLessThan(BRIDGE_HP);
    expect(b.bridgeHp[0]).toBeGreaterThan(BRIDGE_HP - 1000);
    expect(w.map.ground.kind[cell]).toBe(BRIDGE);
    while (b.bridgeHp[0]) b.hitAt(...mid, shot, 0);
    expect(w.alive[on]).toBe(0);
    expect(w.map.ground.kind[cell]).toBe(WATER);
    expect(w.viewOf(1).blocked[cell]).toBe(1);
    // The map itself is as it was, for the next match.
    expect(MAPS[MAP_ISLANDS]!.ground.kind[cell]).toBe(BRIDGE);
    run(w, 30);
    const c = reload(w);
    expect(c.checksum()).toBe(w.checksum());
    expect(c.map.ground.kind[cell]).toBe(WATER);
    run(w, 100);
    run(c, 100);
    expect(c.checksum()).toBe(w.checksum());
  });

  it('a gun told to fire at one brings it down in the end, and then stops', () => {
    const w = match({ map: MAP_ISLANDS, bridges: 1 });
    const spot = w.snapToReachable(F.fromInt(bw > bh ? bx - 3 : bx + (bw >> 1)), F.fromInt(bw > bh ? by + (bh >> 1) : by - 3))!;
    const i = w.addUnit(0, unit('compactor'), ...spot);
    w.base!.bridgeHp[0] = 200;
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [i], x: bw > bh ? F.fromInt(bx + 3) : mid[0], y: bw > bh ? mid[1] : F.fromInt(by + 3) });
    run(w, 600);
    expect(w.alive[i]).toBe(1);
    expect(w.base!.bridgeHp[0]).toBe(0);
    expect(w.order[i]).toBe(0);
  });

  it('with every bridge down both players still build and train on their own island', () => {
    const w = match({ map: MAP_ISLANDS, bridges: 1 });
    const b = w.base!;
    b.bridges.forEach((r, k) => {
      while (b.bridgeHp[k]) b.hitAt(F.fromInt(r[0]) + ((r[2] * F.ONE) >> 1), F.fromInt(r[1]) + ((r[3] * F.ONE) >> 1), WEAPONS[UNITS[unit('compactor')]!.weapon]!, 0);
    });
    for (const p of [0, 1]) {
      const [x, y] = b.homeTile(p);
      const camp = b.addBuilding(type(p ? 'fittersBarracks' : 'workerCamp'), p, x + 6, y, B_DONE);
      b.mapChanged();
      b.players[p]!.powerMade = 100;
      b.buildings[camp]!.queue.push(unit(p ? 'rivetman' : 'hardhat'));
    }
    run(w, 300);
    for (const p of [0, 1]) {
      const i = w.team.findIndex((t, k) => t === p && w.alive[k] === 1);
      expect(i).toBeGreaterThanOrEqual(0);
      const [hx, hy] = b.homeOf(p);
      expect(F.distance(w.x[i]!, w.y[i]!, hx, hy)).toBeLessThan(14 * F.ONE);
      expect(w.map.reachable[w.map.cellAt(w.x[i]!, w.y[i]!)]).toBe(1);
    }
    const home = (p: number): number => w.map.region[SMALL][w.map.nearestIn(SMALL, -1, ...b.homeOf(p))]!;
    expect(home(0)).not.toBe(home(1));
  });

  it('without the option a bridge takes no damage', () => {
    const w = match({ map: MAP_ISLANDS });
    w.base!.hitAt(...mid, WEAPONS[UNITS[unit('compactor')]!.weapon]!, 0, 1_000_000);
    expect(w.map.ground.kind[w.map.cellAt(...mid)]).toBe(BRIDGE);
    expect(w.base!.bridgeHp).toHaveLength(0);
  });
});

describe('whole matches between computers with every option on', () => {
  it('play on, fetch crates, and reload to the same match', { timeout: 120_000 }, () => {
    const w = match({ map: MAP_ISLANDS, opponent: 1, levels: [3, 3], crates: 1, bridges: 1, short: 1, instant: 0, allyBuild: 1, credits: 10000 }, [0, 3]);
    run(w, 6000);
    const c = reload(w);
    expect(c.checksum()).toBe(w.checksum());
    run(w, 600);
    run(c, 600);
    expect(c.checksum()).toBe(w.checksum());
    expect(w.base!.players.every((p) => p.built > 20)).toBe(true);
    expect(w.base!.buildings.filter((b) => b.state !== B_GONE).length).toBeGreaterThan(12);
  });
});
