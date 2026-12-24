import { describe, expect, it } from 'vitest';
import { B_DONE, BS_OWNER, BS_STATE, BUILDING_STRIDE, EV_OCCUPIED, H_LOAD, NEUTRAL } from '../../src/sim/base';
import { BUILDINGS, ECONOMY, FACTIONS, MAPS, MAP_CANYON, TECH, UNITS, WEAPONS } from '../../src/sim/catalog';
import { CMD_ATTACK, CMD_BOARD, CMD_GARRISON, CMD_MEND, CMD_MOVE, CMD_REPAIR, CMD_SELL, CMD_UNLOAD, ORDER_IDLE, ORDER_MEND } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { PLACE_OK, PLACE_TOO_FAR, canPlace } from '../../src/sim/placement';
import { EVENT_STRIDE, World, matchConfig, type MatchSetup } from '../../src/sim/world';

const unit = (id: string): number => UNITS.findIndex((u) => u.id === id);
const building = (id: string): number => BUILDINGS.findIndex((b) => b.id === id);
const ENGINEERS = ['civilEngineer', 'mechanicalEngineer', 'electricalEngineer', 'chemicalEngineer'];
const HE = WEAPONS[UNITS[unit('bulwark')]!.weapon]!;

/** A match without a computer playing, on Snowline City unless told otherwise. */
function match(factions = [0, 1], setup: Partial<MatchSetup> = {}): World {
  const map = MAPS[setup.map ?? 0]!;
  return new World(1, 256, 'match', matchConfig(CONFIG, map), factions, { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog: 1, ...setup });
}

const techAt = (w: World, id: string, nth = 0): number => w.base!.buildings.map((b, k) => (BUILDINGS[b.type]!.id === id ? k : -1)).filter((k) => k >= 0)[nth]!;

/** A unit just below building `id`, `off` tiles from its bottom edge. */
function beside(w: World, team: number, type: string, id: number, off = 3): number {
  const b = w.base!.buildings[id]!;
  const t = BUILDINGS[b.type]!;
  const [x, y] = w.snapToReachable(F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty + t.h + off))!;
  return w.addUnit(team, unit(type), x, y);
}

const run = (w: World, seconds: number): void => {
  for (let t = 0; t < seconds * 15; t++) w.step();
};

/** Puts an Engineer of player `team` into building `id`. */
function occupy(w: World, team: number, id: number): number {
  const u = beside(w, team, ENGINEERS[w.base!.players[team]!.faction]!, id, 1);
  if (team === 0) w.applyCommand({ kind: CMD_GARRISON, units: [u], target: id });
  else w.base!.garrison(id, [u]);
  run(w, 4);
  expect([w.inside[u], w.base!.buildings[id]!.owner]).toEqual([id, team]);
  return u;
}

describe('tech buildings', () => {
  it('stand on every map from the start, belong to nobody, and every side knows where', () => {
    for (const map of [0, MAP_CANYON]) {
      const w = match(map ? [0, 1, 2, 3] : [0, 1], { map, ...(map ? { sides: [0, 1, 2, 3] } : {}) });
      const tech = w.base!.buildings.filter((_, id) => w.base!.isTech(id));
      expect(tech.length).toBe(MAPS[map]!.tech.length);
      expect(tech.every((b) => b.owner === NEUTRAL && b.state === B_DONE && b.seenBy === (1 << w.sides) - 1)).toBe(true);
      const seen = w.base!.writeBuildings(0);
      for (const b of tech) {
        const id = w.base!.buildings.indexOf(b);
        expect([seen[id * BUILDING_STRIDE + BS_OWNER], seen[id * BUILDING_STRIDE + BS_STATE]]).toEqual([NEUTRAL, B_DONE]);
      }
      run(w, 5);
      expect(tech.every((b) => b.owner === NEUTRAL)).toBe(true);
    }
  });

  it('take one Engineer, and nobody else', () => {
    const w = match();
    const id = techAt(w, 'techHospital');
    const soldier = beside(w, 0, 'hardhat', id, 2);
    w.applyCommand({ kind: CMD_GARRISON, units: [soldier], target: id });
    run(w, 4);
    expect([w.inside[soldier], w.base!.buildings[id]!.owner]).toEqual([-1, NEUTRAL]);
    const two = [beside(w, 0, 'civilEngineer', id, 2), beside(w, 0, 'civilEngineer', id, 4)];
    w.applyCommand({ kind: CMD_GARRISON, units: two, target: id });
    let told = 0;
    for (let t = 0; t < 90; t++) {
      w.step();
      for (let e = 0; e < w.eventCount * EVENT_STRIDE; e += EVENT_STRIDE) {
        if (w.events[e] !== EV_OCCUPIED) continue;
        told++;
        expect([...w.events.slice(e + 1, e + 5)]).toEqual([id, w.base!.buildings[id]!.type, 0, NEUTRAL]);
      }
    }
    expect(told).toBe(1);
    expect(w.base!.buildings[id]!.owner).toBe(0);
    expect(two.filter((u) => w.inside[u] === id).length).toBe(1);
    // It can't be sold, and lets nobody build round it.
    w.applyCommand({ kind: CMD_SELL, units: [], target: id });
    run(w, 1);
    expect(w.base!.buildings[id]!.state).toBe(B_DONE);
    const b = w.base!.buildings[id]!;
    const spots = [[b.tx - 4, b.ty], [b.tx + 5, b.ty], [b.tx, b.ty + 5], [b.tx, b.ty - 4]].map(([x, y]) => canPlace(w.base!.place, 0, 0, building('generatorYard'), x!, y!));
    expect(spots).toContain(PLACE_TOO_FAR);
    expect(spots).not.toContain(PLACE_OK);
    // Out again: it is nobody's.
    w.applyCommand({ kind: CMD_UNLOAD, units: [], target: id });
    run(w, 1);
    expect(b.owner).toBe(NEUTRAL);
    expect(two.every((u) => w.alive[u] && w.inside[u]! < 0)).toBe(true);
  });

  it('go to the Engineer who gets there first when both sides send one', () => {
    const w = match();
    const id = techAt(w, 'techOutpost');
    const near = beside(w, 1, 'mechanicalEngineer', id, 2);
    const late = beside(w, 0, 'civilEngineer', id, 7);
    w.base!.garrison(id, [near]);
    w.applyCommand({ kind: CMD_GARRISON, units: [late], target: id });
    run(w, 6);
    expect(w.base!.buildings[id]!.owner).toBe(1);
    expect([w.inside[near], w.inside[late], w.order[late]]).toEqual([id, -1, ORDER_IDLE]);
  });

  it('are never destroyed: shot down to nothing, the Engineer is driven out unhurt and they mend by themselves', () => {
    const w = match();
    const id = techAt(w, 'oilDerrick');
    const b = w.base!.buildings[id]!;
    const full = BUILDINGS[b.type]!.hp;
    // Nobody's: nothing hurts it.
    w.base!.hurtBuilding(id, HE, 100, 0);
    w.base!.strikeBuilding(id, 5000, 0);
    expect(b.hp).toBe(full);
    const u = occupy(w, 1, id);
    for (let k = 0; k < 100 && b.owner === 1; k++) w.base!.hurtBuilding(id, HE, 100, 0);
    expect([b.owner, b.state, b.hp]).toEqual([NEUTRAL, B_DONE, Math.trunc((full * TECH.holdPercent) / 100)]);
    expect([w.alive[u], w.inside[u], w.hp[u]]).toEqual([1, -1, UNITS[w.utype[u]!]!.hp]);
    expect([w.base!.players[1]!.bLost, w.base!.players[0]!.bKilled]).toEqual([0, 0]);
    run(w, 60);
    expect(b.hp).toBe(full);
  });

  it('are attacked by units only while an enemy holds them', () => {
    const w = match();
    const id = techAt(w, 'oilDerrick');
    expect([w.base!.targetable(id, 0), w.base!.targetable(id, 1)]).toEqual([false, false]);
    occupy(w, 1, id);
    expect([w.base!.targetable(id, 0), w.base!.targetable(id, 1)]).toEqual([true, false]);
    const gun = beside(w, 0, 'compactor', id, 4);
    w.applyCommand({ kind: CMD_ATTACK, units: [gun], building: id });
    run(w, 60);
    // It drove the Engineer out, and holds its fire now.
    expect(w.base!.buildings[id]!.owner).toBe(NEUTRAL);
    expect(w.target[gun]).toBe(-1);
  });

  it('are shown as last seen while out of sight', () => {
    const w = match();
    const id = techAt(w, 'techOutpost', 1);
    occupy(w, 1, id);
    expect(w.base!.writeBuildings(0)[id * BUILDING_STRIDE + BS_OWNER]).toBe(NEUTRAL);
    beside(w, 0, 'hardhat', id, 5);
    run(w, 1);
    expect(w.base!.writeBuildings(0)[id * BUILDING_STRIDE + BS_OWNER]).toBe(1);
  });

  it('go back to nobody when their player is out', () => {
    const w = match([0, 1, 2, 3], { map: MAP_CANYON, sides: [0, 1, 2, 3] });
    const id = techAt(w, 'techHospital');
    occupy(w, 2, id);
    w.base!.strikeBuilding(2, 5000, 0);
    w.base!.strikeBuilding(2, 5000, 0);
    run(w, 5);
    expect(w.base!.players[2]!.out).toBe(1);
    expect([w.base!.buildings[id]!.owner, w.base!.buildings[id]!.state]).toEqual([NEUTRAL, B_DONE]);
  });

  it('come back from a save exactly', () => {
    const w = match();
    occupy(w, 0, techAt(w, 'techHospital'));
    occupy(w, 1, techAt(w, 'oilDerrick', 1));
    const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    expect(again.checksum()).toBe(w.checksum());
    run(w, 20);
    run(again, 20);
    expect(again.checksum()).toBe(w.checksum());
  });
});

describe('what tech buildings do', () => {
  it('an Oil Derrick makes the fields grow back faster where its player harvests, and no others', () => {
    const w = match();
    const b = w.base!;
    occupy(w, 0, techAt(w, 'oilDerrick'));
    const h = w.addUnit(0, FACTIONS[0]!.harvester, F.fromInt(b.fields[0]!.x), F.fromInt(b.fields[0]!.y));
    b.startHarvest(h, 0);
    run(w, 1);
    expect(b.hState[h]).toBe(H_LOAD);
    b.cargo[h] = 0;
    for (const f of b.fields) f.amount = 1000;
    const taken = b.cargo[h]!;
    run(w, 10);
    const grown = b.fields[0]!.amount - 1000 + (b.cargo[h]! - taken);
    expect(grown).toBe(10 * (ECONOMY.fieldRegrowPerSecond + 6));
    expect(b.fields[1]!.amount - 1000).toBe(10 * ECONOMY.fieldRegrowPerSecond);
  });

  it("a Hospital heals its player's soldiers near it, not vehicles, and not while it is nobody's", () => {
    const w = match();
    const id = techAt(w, 'techHospital');
    const hurt = [beside(w, 0, 'hardhat', id, 5), beside(w, 0, 'compactor', id, 7), beside(w, 1, 'rivetman', id, 40)];
    for (const u of hurt) w.hp[u] = 50;
    run(w, 5);
    expect(hurt.map((u) => w.hp[u])).toEqual([50, 50, 50]);
    occupy(w, 0, id);
    run(w, 40);
    expect(w.hp[hurt[0]!]).toBe(125);
    expect(w.hp[hurt[1]!]).toBe(50);
  });

  it('an Outpost mends vehicles near it for the price a repair building asks, at full speed without power', () => {
    const w = match();
    const id = techAt(w, 'techOutpost');
    const tank = beside(w, 0, 'compactor', id, 5);
    occupy(w, 0, id);
    w.hp[tank] = 600;
    const before = w.base!.players[0]!.cScrap;
    run(w, 10);
    expect(w.base!.players[0]!.powerMade).toBe(0);
    expect(w.hp[tank]).toBe(600 + 10 * 30); // 2.5% of 1,200 a second
    expect(before - w.base!.players[0]!.cScrap).toBe((300 * 1200 * ECONOMY.bayCostPercent) / 1200);
  });
});

describe('Engineers', () => {
  it('are trained by the barracks of every faction, without a gun', () => {
    ENGINEERS.forEach((id, f) => {
      const u = UNITS[unit(id)]!;
      expect([u.faction, u.name, u.weapon, u.engineer, u.requires.length]).toEqual([f, 'Engineer', -1, 1, 0]);
      expect(BUILDINGS.find((b) => b.faction === f && b.role === 'barracks')!.trains).toContain(u.index);
    });
    // Those of Civil Engineering repair half as fast again.
    const [civil, ...others] = ENGINEERS.map((id) => UNITS[unit(id)]!.patch);
    for (const o of others) expect(civil! * 2).toBe(o * 3);
  });

  it('walk to a damaged building and repair it until it is whole, for free', () => {
    const w = match();
    const hq = w.base!.buildings[0]!;
    const { hp } = BUILDINGS[hq.type]!;
    const u = beside(w, 0, 'civilEngineer', 0, 12);
    hq.hp = hp - 360;
    const before = w.base!.players[0]!.cScrap;
    w.applyCommand({ kind: CMD_MEND, units: [u], target: 0 });
    run(w, 1);
    expect([w.order[u], hq.hp]).toEqual([ORDER_MEND, hp - 360]);
    run(w, 25);
    expect([w.order[u], hq.hp]).toEqual([ORDER_IDLE, hp]);
    expect(w.base!.players[0]!.cScrap).toBe(before);
  });

  it('standing next to a damaged building repair it unasked; several are faster, and it adds to a paid repair', () => {
    const gain = (n: number, paid: boolean): number => {
      const w = match([1, 1]);
      const hq = w.base!.buildings[0]!;
      for (let k = 0; k < n; k++) beside(w, 0, 'mechanicalEngineer', 0, 1);
      run(w, 3);
      hq.hp = 1000;
      if (paid) w.applyCommand({ kind: CMD_REPAIR, units: [], target: 0 });
      run(w, 10);
      return hq.hp - 1000;
    };
    expect(gain(0, false)).toBe(0);
    expect(gain(1, false)).toBe(240);
    expect(gain(3, false)).toBe(720);
    expect(gain(1, true)).toBeGreaterThan(gain(1, false));
  });

  it("don't repair an enemy's building, and other soldiers don't repair at all", () => {
    const w = match();
    w.base!.buildings[1]!.hp = 1000;
    w.base!.buildings[0]!.hp = 1000;
    const spy = beside(w, 0, 'civilEngineer', 1, 1);
    const soldier = beside(w, 0, 'hardhat', 0, 1);
    w.applyCommand({ kind: CMD_MEND, units: [spy], target: 1 });
    w.applyCommand({ kind: CMD_MEND, units: [soldier], target: 0 });
    run(w, 5);
    expect([w.base!.buildings[0]!.hp, w.base!.buildings[1]!.hp]).toEqual([1000, 1000]);
  });

  it('ride in carriers and stay out of Pillboxes', () => {
    const w = match([3, 1]);
    const car = w.addUnit(0, unit('fumeCarrier'), F.fromInt(40), F.fromInt(150));
    const u = w.addUnit(0, unit('chemicalEngineer'), F.fromInt(40), F.fromInt(152));
    w.applyCommand({ kind: CMD_BOARD, units: [u], target: car });
    run(w, 3);
    expect(w.base!.aboard(car)).toEqual([u]);
    const c = match();
    const box = c.base!.addBuilding(building('pillbox'), 0, 40, 150, B_DONE);
    const e = c.addUnit(0, unit('civilEngineer'), F.fromInt(41), F.fromInt(155));
    c.applyCommand({ kind: CMD_GARRISON, units: [e], target: box });
    run(c, 4);
    expect(c.base!.garrisonOf(box)).toEqual([]);
  });

  it('take any other order while they repair', () => {
    const w = match();
    w.base!.buildings[0]!.hp = 500;
    const u = beside(w, 0, 'civilEngineer', 0, 1);
    w.applyCommand({ kind: CMD_MEND, units: [u], target: 0 });
    run(w, 2);
    const hp = w.base!.buildings[0]!.hp;
    expect(hp).toBeGreaterThan(500);
    w.applyCommand({ kind: CMD_MOVE, units: [u], x: F.fromInt(45), y: F.fromInt(150) });
    run(w, 25);
    expect(w.order[u]).toBe(ORDER_IDLE);
    expect(F.distance(w.x[u]!, w.y[u]!, F.fromInt(45), F.fromInt(150))).toBeLessThan(2 * F.ONE);
  });
});

describe('the computer and tech buildings', () => {
  it.each([
    [2, 1],
    [4, 2],
  ])('level %i holds at least %i after nine minutes against a player who does nothing', (level, least) => {
    const w = match([0, 1], { opponent: 1, levels: [0, level] });
    w.base!.buildings[0]!.hp = 1 << 28; // the match goes on
    let most = 0;
    for (let t = 0; t < 9 * 900; t++) {
      w.step();
      if (t % 150 === 0) most = Math.max(most, w.base!.buildings.filter((b, id) => b.owner === 1 && w.base!.isTech(id)).length);
    }
    expect(most).toBeGreaterThanOrEqual(least);
  }, 60_000);
});
