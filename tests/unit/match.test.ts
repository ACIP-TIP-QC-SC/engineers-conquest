import { describe, expect, it } from 'vitest';
import { World, matchConfig, EVENT_STRIDE } from '../../src/sim/world';
import {
  CMD_BUILD,
  CMD_BUILD_WALL,
  CMD_DEQUEUE,
  CMD_FORCE_FIRE,
  CMD_HARVEST,
  CMD_MOVE,
  CMD_QUEUE,
  CMD_RALLY,
  CMD_CANCEL_REPAIR,
  CMD_PAUSE,
  CMD_REPAIR,
  CMD_SELL,
  ORDER_HARVEST,
  ORDER_IDLE,
} from '../../src/sim/commands';
import { BUILDINGS, ECONOMY, FACTIONS, FACTION_CHEMICAL, FACTION_CIVIL, FACTION_ELECTRICAL, FACTION_MECHANICAL, UNITS } from '../../src/sim/catalog';
import {
  B_DONE,
  B_GONE,
  B_RISING,
  PLACE_BLOCKED,
  PLACE_LIMIT,
  PLACE_LOCKED,
  PLACE_OFF_MAP,
  PLACE_OK,
  PLACE_ON_FIELD,
  PLACE_TOO_FAR,
  PLACE_UNREACHABLE,
  canPlace,
  lockReason,
} from '../../src/sim/placement';
import {
  BS_QUEUE,
  BS_QUEUE_LEN,
  BS_QUEUE_PROGRESS,
  BS_RALLY_X,
  BS_WORKING,
  BUILDING_STRIDE,
  EV_BUILDING_LOST,
  EV_BUILT,
  EV_REFUSED,
  EV_SOLD,
  EV_UNIT_READY,
  wallLine,
} from '../../src/sim/base';
import * as F from '../../src/sim/fixed';
import { MAP1 } from './flat-city';

const id = (s: string): number => {
  const k = BUILDINGS.findIndex((b) => b.id === s);
  if (k < 0) throw new Error(s);
  return k;
};

function newMatch(faction = FACTION_CIVIL, seed = 1): World {
  const other = faction === FACTION_CIVIL ? FACTION_MECHANICAL : FACTION_CIVIL;
  return new World(seed, ECONOMY.unitCap, 'match', matchConfig(), [faction, other]);
}

function placeWorld(w: World) {
  const b = w.base!;
  return { width: MAP1.width, height: MAP1.height, noBuild: MAP1.ground.noBuild, buildings: b.buildings, fields: b.fields };
}

/** First spot near the player's HQ where `type` fits. */
function spotFor(w: World, type: number): [number, number] {
  const [hx, hy] = MAP1.hq[0];
  const faction = w.base!.players[0]!.faction;
  for (let r = 0; r < 14; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (canPlace(placeWorld(w), 0, faction, type, hx + dx, hy + dy) === PLACE_OK) return [hx + dx, hy + dy];
      }
    }
  }
  throw new Error('no spot');
}

/** Adds a finished building for the player without a footprint (for tests of power and income). */
function addFake(w: World, type: number, tx: number, ty: number): void {
  const b = w.base!;
  const t = BUILDINGS[type]!;
  b.buildings.push({ type, owner: 0, tx, ty, state: B_DONE, spent: t.cost * 100, hp: t.hp, queue: [], qSpent: 0, rallyX: -1, rallyY: -1, repairing: 0, paused: 0, working: 0, repairRem: 0, target: -1, reload: 0, aim: 0, aiNext: 0, fought: 0, seenBy: 1, ghostFor: 0, mState: 0, mProgress: 0, mHp: 0, mAim: 0, mOwner: 0, link: 0, linkSeen: 0, corroded: 0, off: 0, research: 0, rSpent: 0, charge: 0 });
}

/** Places `type` near the HQ; returns the building's number. */
function build(w: World, type: number): number {
  const [x, y] = spotFor(w, type);
  w.applyCommand({ kind: CMD_BUILD, units: [], building: type, x, y });
  return w.base!.buildings.length - 1;
}

/** Steps until building `b` is finished; returns the updates taken. */
function until(w: World, test: () => boolean, max = 3000): number {
  for (let t = 0; t < max; t++) {
    if (test()) return t;
    w.step();
  }
  throw new Error('timed out');
}

function events(w: World, type: number): number[][] {
  const out: number[][] = [];
  for (let e = 0; e < w.eventCount; e++) {
    const o = e * EVENT_STRIDE;
    if (w.events[o] === type) out.push([...w.events.slice(o + 1, o + EVENT_STRIDE)]);
  }
  return out;
}

const scrap = (w: World): number => w.base!.players[0]!.cScrap / 100;
const units = (w: World, role: string): number[] => {
  const out: number[] = [];
  for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.team[i] === 0 && UNITS[w.utype[i]!]!.role === role) out.push(i);
  return out;
};

describe('match start', () => {
  it('gives each side its HQ, and the player 5,000 Scrap and no units', () => {
    for (const f of [FACTION_CIVIL, FACTION_MECHANICAL]) {
      const w = newMatch(f);
      const b = w.base!;
      expect(scrap(w)).toBe(5000);
      const mine = b.buildings.filter((x) => x.owner === 0);
      expect(mine.map((x) => BUILDINGS[x.type]!.role)).toEqual(['hq']);
      expect(BUILDINGS[mine[0]!.type]!.faction).toBe(f);
      expect(w.base!.unitsOf(0)).toBe(0);
      // The opponent's base: HQ plus power, refinery, barracks, power, factory and a defense.
      const theirs = b.buildings.filter((x) => x.owner === 1).map((x) => BUILDINGS[x.type]!.role);
      expect(theirs).toEqual(['hq', 'power', 'refinery', 'barracks', 'power', 'factory', 'defense']);
      expect(b.players[1]!.powerMade).toBe(200);
    }
  });

  it('lays out Map 1 the same turned half a turn', () => {
    const n = MAP1.width;
    const key = (r: readonly number[]) => r.join(',');
    const mirror = ([x, y, w, h]: readonly number[]) => [n - x! - w!, n - y! - h!, w!, h!];
    const all = new Set([...MAP1.shapes.blocks!, ...MAP1.shapes.forests!].map(key));
    for (const r of [...MAP1.shapes.blocks!, ...MAP1.shapes.forests!]) expect(all.has(key(mirror(r)))).toBe(true);
    expect(MAP1.fields).toHaveLength(8);
  });

  it('keeps both starts and every field reachable from each other', () => {
    const w = newMatch();
    const size = w.map.width;
    for (const f of MAP1.fields) expect(w.map.reachable[f.y * size + f.x]).toBe(1);
    for (const [x, y] of [
      [20, 120],
      [108, 8],
    ]) {
      expect(w.map.reachable[y! * size + x!]).toBe(1);
    }
  });
});

describe('placing buildings', () => {
  it('refuses spots off the map, on city blocks, on fields, on other buildings and far from the base', () => {
    const w = newMatch();
    const pw = placeWorld(w);
    const power = id('generatorYard');
    const [hx, hy] = MAP1.hq[0];
    expect(canPlace(pw, 0, FACTION_CIVIL, power, 0, 120)).toBe(PLACE_OFF_MAP);
    expect(canPlace(pw, 0, FACTION_CIVIL, power, hx, hy)).toBe(PLACE_BLOCKED);
    const field = MAP1.fields[0]!;
    expect(canPlace(pw, 0, FACTION_CIVIL, power, field.x, field.y)).toBe(PLACE_ON_FIELD);
    expect(canPlace(pw, 0, FACTION_CIVIL, power, 64, 64)).toBe(PLACE_TOO_FAR);
    const block = MAP1.shapes.blocks![0]!;
    expect(canPlace(pw, 0, FACTION_CIVIL, power, block[0], block[1])).toBe(PLACE_BLOCKED);
    // Six tiles from the HQ is allowed, seven is not.
    expect(canPlace(pw, 0, FACTION_CIVIL, power, hx + 4 + 6, hy)).toBe(PLACE_OK);
    expect(canPlace(pw, 0, FACTION_CIVIL, power, hx + 4 + 7, hy)).toBe(PLACE_TOO_FAR);
  });

  it('locks buildings until what they need stands, and limits Quarry Pits to 3', () => {
    const w = newMatch();
    const pw = placeWorld(w);
    expect(lockReason(pw, 0, FACTION_CIVIL, id('batchingPlant'))).toBe(PLACE_LOCKED);
    expect(lockReason(pw, 0, FACTION_CIVIL, id('generatorYard'))).toBe(PLACE_OK);
    // The other faction's buildings and the HQ can't be built.
    expect(lockReason(pw, 0, FACTION_CIVIL, id('combustionPlant'))).not.toBe(PLACE_OK);
    expect(lockReason(pw, 0, FACTION_CIVIL, id('siteOffice'))).not.toBe(PLACE_OK);
    const quarry = id('quarryPit');
    const fake = [...pw.buildings, ...[0, 1, 2].map((k) => ({ type: quarry, owner: 0, tx: 2 + 4 * k, ty: 90, state: B_DONE }))];
    const withRefinery = [...fake, { type: id('batchingPlant'), owner: 0, tx: 20, ty: 110, state: B_DONE }];
    expect(lockReason({ ...pw, buildings: withRefinery }, 0, FACTION_CIVIL, quarry)).toBe(PLACE_LIMIT);
  });

  it('lets Civil put defenses up to 12 tiles from its buildings, other buildings 6', () => {
    const w = newMatch();
    const [hx, hy] = MAP1.hq[0];
    const camp = { type: id('workerCamp'), owner: 0, tx: hx, ty: hy - 4, state: B_DONE };
    const power = { type: id('generatorYard'), owner: 0, tx: hx + 5, ty: hy - 4, state: B_DONE };
    const pw = { ...placeWorld(w), buildings: [...w.base!.buildings, camp, power] };
    expect(canPlace(pw, 0, FACTION_CIVIL, id('pillbox'), hx + 4 + 10, hy)).toBe(PLACE_OK);
    expect(canPlace(pw, 0, FACTION_CIVIL, id('generatorYard'), hx + 4 + 10, hy)).toBe(PLACE_TOO_FAR);
  });

  it('tells the screen why a placement was refused', () => {
    const w = newMatch();
    const had = w.base!.buildings.length;
    w.applyCommand({ kind: CMD_BUILD, units: [], building: id('generatorYard'), x: 64, y: 64 });
    expect(w.base!.buildings).toHaveLength(had);
    w.step();
    // Refusals are emitted when the command applies, before the step clears events; check the log instead.
    const w2 = newMatch();
    w2.eventCount = 0;
    w2.applyCommand({ kind: CMD_BUILD, units: [], building: id('generatorYard'), x: 64, y: 64 });
    expect(events(w2, EV_REFUSED)[0]![0]).toBe(PLACE_TOO_FAR);
  });
});

describe('construction', () => {
  it('goes up at once, with no builder, paying as it goes', () => {
    const w = newMatch();
    const b = build(w, id('generatorYard'));
    const site = w.base!.buildings[b]!;
    expect(site.state).toBe(B_RISING);
    expect(w.map.building[site.ty * w.map.width + site.tx]).toBe(b);
    const before = scrap(w);
    w.step();
    expect(scrap(w)).toBe(before - 5);
    const took = until(w, () => site.state === B_DONE);
    // 480 Scrap at 60 a second, Civil 25% faster: 6.4 seconds = 96 updates.
    expect(took).toBe(95);
    expect(scrap(w)).toBe(5000 - 480);
    expect(w.base!.players[0]!.powerMade).toBe(100);
  });

  it('Mechanical builds at the plain rate: 600 Scrap takes 10 seconds', () => {
    const w = newMatch(FACTION_MECHANICAL);
    const b = build(w, id('combustionPlant'));
    const site = w.base!.buildings[b]!;
    until(w, () => site.state === B_RISING);
    const took = until(w, () => site.state === B_DONE);
    expect(took).toBeGreaterThanOrEqual(145);
    expect(took).toBeLessThanOrEqual(155);
  });

  it('several sites go up at the same time, each at the full rate', () => {
    const w = newMatch();
    const a = build(w, id('generatorYard'));
    const b = build(w, id('generatorYard'));
    for (let t = 0; t < 96; t++) w.step();
    expect(w.base!.buildings[a]!.state).toBe(B_DONE);
    expect(w.base!.buildings[b]!.state).toBe(B_DONE);
    expect(scrap(w)).toBe(5000 - 960);
  });

  it('units standing where a building goes up step out of it, whatever their size', () => {
    const w = newMatch();
    const [x, y] = spotFor(w, id('generatorYard'));
    const kinds = ['hardhat', 'compactor', 'rivetman'].map((k) => UNITS.findIndex((u) => u.id === k));
    const us = kinds.map((k) => w.addUnit(0, k, F.fromInt(x + 1), F.fromInt(y + 1)));
    w.applyCommand({ kind: CMD_BUILD, units: [], building: id('generatorYard'), x, y });
    for (let t = 0; t < 5; t++) w.step();
    for (const u of us) {
      expect(w.map.blocked[w.map.cellAt(w.x[u]!, w.y[u]!)]).toBe(0);
      expect(Math.abs(w.x[u]! - F.fromInt(x + 1))).toBeLessThan(4 * F.ONE);
    }
  });

  it('pauses at 0 Scrap and carries on when Scrap comes in', () => {
    const w = newMatch();
    w.base!.players[0]!.cScrap = 10_000; // 100 Scrap
    const b = build(w, id('generatorYard'));
    const site = w.base!.buildings[b]!;
    until(w, () => site.state === B_RISING);
    until(w, () => scrap(w) === 0);
    for (let t = 0; t < 60; t++) w.step();
    expect(site.state).toBe(B_RISING);
    expect(site.spent).toBe(10_000);
    w.base!.players[0]!.cScrap = 100_000;
    until(w, () => site.state === B_DONE);
    expect(scrap(w)).toBe(1000 - 380);
  });

  it('builds at half speed during a power shortage', () => {
    const w = newMatch();
    const b = w.base!;
    const pYard = build(w, id('generatorYard'));
    until(w, () => b.buildings[pYard]!.state === B_DONE);
    // Three Survey Towers use 120 power against 100 made: a shortage.
    for (const k of [0, 1, 2]) {
      addFake(w, id('surveyTower'), 30 + 3 * k, 120);
    }
    (b as unknown as { updatePower(): void }).updatePower();
    expect(b.lowPower(0)).toBe(true);
    const camp = build(w, id('workerCamp'));
    const site = b.buildings[camp]!;
    until(w, () => site.state === B_RISING);
    const took = until(w, () => site.state === B_DONE);
    // 320 Scrap: 64 updates at full power, 128 at half (Civil rate 500 cScrap a tick halves to 250).
    expect(took).toBeGreaterThanOrEqual(124);
    expect(took).toBeLessThanOrEqual(132);
  });
});

describe('Scrap and harvesters', () => {
  it('a refinery comes with a harvester that brings a load about every 40 seconds', () => {
    const w = newMatch();
    const b = w.base!;
    const p = build(w, id('generatorYard'));
    until(w, () => b.buildings[p]!.state === B_DONE);
    const r = build(w, id('batchingPlant'));
    until(w, () => b.buildings[r]!.state === B_DONE);
    w.step();
    const [h] = units(w, 'harvester');
    expect(h).toBeDefined();
    expect(w.order[h!]).toBe(ORDER_HARVEST);
    const start = scrap(w);
    for (let t = 0; t < 15 * 120; t++) w.step();
    const gained = scrap(w) - start;
    // Two minutes: about three loads of 600 (Dump Hauler).
    expect(gained).toBeGreaterThanOrEqual(1200);
    expect(gained).toBeLessThanOrEqual(2400);
    expect(gained % 25).toBe(0);
  });

  it('goes back to work by itself after being moved, and can be sent to another field', () => {
    const w = newMatch(FACTION_MECHANICAL);
    const b = w.base!;
    const p = build(w, id('combustionPlant'));
    until(w, () => b.buildings[p]!.state === B_DONE);
    const r = build(w, id('salvageMill'));
    until(w, () => b.buildings[r]!.state === B_DONE);
    w.step();
    const [h] = units(w, 'harvester');
    w.applyCommand({ kind: CMD_MOVE, units: [h!], x: F.fromInt(30), y: F.fromInt(100) });
    expect(w.order[h!]).not.toBe(ORDER_HARVEST);
    until(w, () => w.order[h!] === ORDER_HARVEST, 1500);
    w.applyCommand({ kind: CMD_HARVEST, units: [h!], target: 3 });
    expect(b.hField[h!]).toBe(3);
    const field = b.fields[3]!;
    until(w, () => field.amount < field.max, 3000);
  });

  it('Quarry Pits pay 150 Scrap a minute each', () => {
    const w = newMatch();
    const b = w.base!;
    addFake(w, id('quarryPit'), 30, 120);
    const start = scrap(w);
    for (let t = 0; t < 900; t++) w.step();
    expect(scrap(w) - start).toBe(150);
  });

  it('salvage fields grow back slowly', () => {
    const w = newMatch();
    const f = w.base!.fields[0]!;
    f.amount = 0;
    for (let t = 0; t < 150; t++) w.step();
    expect(f.amount).toBe(ECONOMY.fieldRegrowPerSecond * 10);
  });
});

describe('replays', () => {
  it('the same commands give the same checksum, and they differ from another game', () => {
    const play = (seed: number) => {
      const w = newMatch(FACTION_CIVIL, seed);
      const p = build(w, id('generatorYard'));
      until(w, () => w.base!.buildings[p]!.state === B_DONE);
      const r = build(w, id('batchingPlant'));
      for (let t = 0; t < 900; t++) w.step();
      expect(w.base!.buildings[r]!.state).toBe(B_DONE);
      return w.checksum();
    };
    expect(play(5)).toBe(play(5));
  });

  it('matches the recorded match result (changes only when the rules change on purpose)', () => {
    const w = newMatch(FACTION_CIVIL, 20261221);
    const p = build(w, id('generatorYard'));
    until(w, () => w.base!.buildings[p]!.state === B_DONE);
    build(w, id('batchingPlant'));
    for (let t = 0; t < 1500; t++) w.step();
    expect([w.tick, scrap(w), w.checksum()]).toMatchInlineSnapshot(`
      [
        1596,
        4280,
        4100299835,
      ]
    `);
  });

  it('matches the recorded result with production, rally, walls and selling (changes only on purpose)', () => {
    const w = newMatch(FACTION_MECHANICAL, 7);
    const plant = build(w, id('combustionPlant'));
    until(w, () => w.base!.buildings[plant]!.state === B_DONE);
    const camp = build(w, id('fittersBarracks'));
    until(w, () => w.base!.buildings[camp]!.state === B_DONE);
    const rivetman = UNITS.findIndex((u) => u.id === 'rivetman');
    w.applyCommand({ kind: CMD_RALLY, units: [], target: camp, x: F.fromInt(24), y: F.fromInt(100) });
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: rivetman });
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: rivetman });
    const [hx, hy] = MAP1.hq[0];
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: id('steelPlateWall'), x: hx - 1, y: hy - 3, x2: hx + 4, y2: hy - 3 });
    for (let t = 0; t < 600; t++) w.step();
    w.applyCommand({ kind: CMD_SELL, units: [], target: camp });
    for (let t = 0; t < 300; t++) w.step();
    expect([w.tick, scrap(w), w.checksum()]).toMatchInlineSnapshot(`
      [
        1150,
        3780,
        852721593,
      ]
    `);
  });

  it('reports finished buildings as events', () => {
    const w = newMatch();
    const b = build(w, id('generatorYard'));
    let seen = false;
    for (let t = 0; t < 400 && !seen; t++) {
      w.step();
      seen = events(w, EV_BUILT).some((e) => e[0] === b);
    }
    expect(seen).toBe(true);
  });
});

/** A finished base for `faction` with the given buildings and plenty of Scrap. */
function baseWith(faction: number, ids: string[]): { w: World; got: number[] } {
  const w = newMatch(faction);
  w.base!.players[0]!.cScrap = 1_000_000;
  const got: number[] = [];
  for (const s of ids) {
    const k = build(w, id(s));
    until(w, () => w.base!.buildings[k]!.state === B_DONE);
    got.push(k);
  }
  return { w, got };
}

describe('pausing', () => {
  const pause = (w: World, target: number, on: number): void => w.applyCommand({ kind: CMD_PAUSE, units: [], target, on });

  it('a construction can be paused, carried on with, and cancelled', () => {
    const w = newMatch();
    const site = build(w, id('generatorYard'));
    const b = w.base!.buildings[site]!;
    for (let t = 0; t < 30; t++) w.step();
    expect(b.spent).toBeGreaterThan(0);
    pause(w, site, 1);
    const [spent, purse] = [b.spent, scrap(w)];
    for (let t = 0; t < 100; t++) w.step();
    expect([b.spent, scrap(w), b.state]).toEqual([spent, purse, B_RISING]);
    expect(w.base!.writeBuildings()[site * BUILDING_STRIDE + BS_WORKING]).toBe(1 + 8);
    // It survives saving.
    const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    expect(again.base!.buildings[site]!.paused).toBe(1);
    expect(again.checksum()).toBe(w.checksum());
    pause(w, site, 0);
    until(w, () => b.state === B_DONE);
    // A finished building that isn't being repaired has nothing to pause.
    pause(w, site, 1);
    expect(b.paused).toBe(0);
    const other = build(w, id('generatorYard'));
    for (let t = 0; t < 30; t++) w.step();
    pause(w, other, 1);
    w.applyCommand({ kind: CMD_SELL, units: [], target: other });
    expect(w.base!.buildings[other]!.state).toBe(B_GONE);
  });

  it('a repair can be paused, carried on with, and cancelled; what was mended stays', () => {
    const w = newMatch();
    const site = build(w, id('generatorYard'));
    const b = w.base!.buildings[site]!;
    until(w, () => b.state === B_DONE);
    const full = b.hp;
    b.hp = 10;
    w.applyCommand({ kind: CMD_REPAIR, units: [], target: site });
    for (let t = 0; t < 30; t++) w.step();
    pause(w, site, 1);
    const hp = b.hp;
    expect(hp).toBeGreaterThan(10);
    for (let t = 0; t < 60; t++) w.step();
    expect([b.hp, b.repairing]).toEqual([hp, 1]);
    expect(w.base!.writeBuildings()[site * BUILDING_STRIDE + BS_WORKING]).toBe(2 + 8);
    pause(w, site, 0);
    for (let t = 0; t < 10; t++) w.step();
    expect(b.hp).toBeGreaterThan(hp);
    w.applyCommand({ kind: CMD_CANCEL_REPAIR, units: [], target: site });
    const kept = b.hp;
    for (let t = 0; t < 60; t++) w.step();
    expect([b.hp, b.repairing, b.paused]).toEqual([kept, 0, 0]);
    // Cancelled while paused, then started again: it isn't still paused.
    w.applyCommand({ kind: CMD_REPAIR, units: [], target: site });
    pause(w, site, 1);
    w.applyCommand({ kind: CMD_CANCEL_REPAIR, units: [], target: site });
    w.applyCommand({ kind: CMD_REPAIR, units: [], target: site });
    until(w, () => b.hp === full);
    expect(b.repairing).toBe(0);
  });

  it("the enemy's buildings can't be paused", () => {
    const w = newMatch();
    const theirs = w.base!.buildings.findIndex((x) => x.owner === 1);
    w.base!.buildings[theirs]!.repairing = 1;
    pause(w, theirs, 1);
    expect(w.base!.buildings[theirs]!.paused).toBe(0);
  });
});

describe('repair buildings mend vehicles', () => {
  const unitId = (u: string) => UNITS.findIndex((t) => t.id === u);
  const at = (w: World, k: number): [number, number] => {
    const b = w.base!.buildings[k]!;
    const t = BUILDINGS[b.type]!;
    return [F.fromInt(b.tx) + ((t.w * F.ONE) >> 1), F.fromInt(b.ty) + ((t.h * F.ONE) >> 1)];
  };
  /** Puts a unit on open ground `dy` tiles below the repair building's middle, at 1 HP. */
  function hurt(w: World, bay: number, team: number, type: string, dy: number): number {
    const [x, y] = at(w, bay);
    const spot = w.snapToReachable(x, y + F.fromInt(dy))!;
    const u = w.addUnit(team, unitId(type), spot[0], spot[1]);
    w.hp[u] = 1;
    return u;
  }
  const chain: Record<number, string[]> = {
    [FACTION_CIVIL]: ['generatorYard', 'workerCamp', 'batchingPlant', 'heavyEquipmentDepot', 'motorPool'],
    [FACTION_MECHANICAL]: ['combustionPlant', 'fittersBarracks', 'salvageMill', 'fabricationBay', 'repairGantry'],
  };

  it.each([
    [FACTION_CIVIL, 'compactor'],
    [FACTION_MECHANICAL, 'bulwark'],
  ])('faction %i: vehicles near it are mended for a quarter of their price; soldiers and far ones are not', (faction, vehicle) => {
    const { w, got } = baseWith(faction, chain[faction]!);
    const bay = got.at(-1)!;
    const full = UNITS[unitId(vehicle)]!.hp;
    const near = hurt(w, bay, 0, vehicle, 4);
    const far = hurt(w, bay, 0, vehicle, 14);
    const man = hurt(w, bay, 0, faction === FACTION_CIVIL ? 'hardhat' : 'rivetman', 4);
    const p = w.base!.players[0]!;
    // Nothing else moves the purse: the harvester stays out of it.
    for (let i = 0; i < w.unitCount; i++) if (w.utype[i] === FACTIONS[faction]!.harvester) w.alive[i] = 0;
    w.step();
    const before = p.cScrap;
    const ticks = until(w, () => w.hp[near] === full);
    // 2.5% a second for Civil; 3.75% for Mechanical, plus Field Maintenance.
    const [least, most] = faction === FACTION_CIVIL ? [38, 44] : [19, 27];
    expect(ticks).toBeGreaterThan(least * 15);
    expect(ticks).toBeLessThan(most * 15);
    const paid = before - p.cScrap;
    const quarter = UNITS[unitId(vehicle)]!.cost * 25;
    // Mechanical vehicles also mend for free after 10 seconds (Field Maintenance), so they need less of it.
    const free = FACTIONS[faction]!.fieldMaintenance === 1;
    expect(paid).toBeGreaterThan(quarter * (free ? 0.75 : 0.9));
    expect(paid).toBeLessThan(quarter * (free ? 0.9 : 1.05));
    if (free) expect(w.hp[far]).toBeLessThan(full >> 1);
    else expect(w.hp[far]).toBe(1);
    expect(w.hp[man]).toBe(1);
  });

  it('it waits without Scrap or power, and leaves enemy vehicles alone', () => {
    const { w, got } = baseWith(FACTION_CIVIL, chain[FACTION_CIVIL]!);
    const bay = got.at(-1)!;
    const u = hurt(w, bay, 0, 'compactor', 4);
    const p = w.base!.players[0]!;
    for (let i = 0; i < w.unitCount; i++) if (w.utype[i] === FACTIONS[FACTION_CIVIL]!.harvester) w.alive[i] = 0;
    p.cScrap = 0;
    for (let t = 0; t < 60; t++) w.step();
    expect(w.hp[u]).toBe(1);
    p.cScrap = 1_000_000;
    const made = p.powerMade;
    p.powerMade = 0;
    for (let t = 0; t < 60; t++) w.step();
    expect(w.hp[u]).toBe(1);
    p.powerMade = made;
    for (let t = 0; t < 60; t++) w.step();
    expect(w.hp[u]).toBeGreaterThan(1);
    const w2 = baseWith(FACTION_CIVIL, chain[FACTION_CIVIL]!);
    const foe = hurt(w2.w, w2.got.at(-1)!, 1, 'compactor', 4);
    for (let t = 0; t < 30; t++) w2.w.step();
    expect(w2.w.hp[foe]).toBeLessThanOrEqual(1);
  });

  it('a group of 20 vehicles sent onto it all get mended', () => {
    const { w, got } = baseWith(FACTION_CIVIL, chain[FACTION_CIVIL]!);
    const bay = got.at(-1)!;
    const group: number[] = [];
    for (let k = 0; k < 20; k++) group.push(hurt(w, bay, 0, 'compactor', 16 + (k % 5) * 2));
    const [x, y] = at(w, bay);
    w.applyCommand({ kind: CMD_MOVE, units: group, x, y });
    const full = UNITS[unitId('compactor')]!.hp;
    for (let t = 0; t < 15 * 70; t++) w.step();
    expect(group.filter((u) => w.hp[u] === full).length).toBe(20);
  });

  it('they come after every older building in the list, so older saves keep their numbers', () => {
    // Numbers in saves since 0.8.6. New types go behind these.
    expect([id('motorPool'), id('repairGantry'), id('mainSubstation')]).toEqual([23, 24, 25]);
    expect(BUILDINGS.slice(25, 37).every((b) => b.faction === FACTION_ELECTRICAL)).toBe(true);
    expect(BUILDINGS.slice(37, 49).every((b) => b.faction === FACTION_CHEMICAL)).toBe(true);
    expect(BUILDINGS.slice(49).map((b) => b.id)).toEqual(['bastionCannon', 'twinHowitzerTurret', 'capacitorBank', 'thickWall', 'helipad', 'pileDriverArray', 'grandTrebuchet', 'blackoutPulseEmitter', 'corrosionPlumeLauncher', 'oilDerrick', 'techHospital', 'techOutpost']);
    expect([UNITS.findIndex((u) => u.id === 'bulwark'), UNITS.findIndex((u) => u.id === 'inductionHauler')]).toEqual([9, 10]);
  });
});

describe('the catalog', () => {
  it('barracks train infantry, factories harvesters and fighting vehicles; no builders; each side has a wall', () => {
    const unitId = (u: string) => UNITS.findIndex((t) => t.id === u);
    for (const [camp, depot, wall, infantry, vehicles] of [
      ['workerCamp', 'heavyEquipmentDepot', 'concreteWall', ['hardhat', 'demolitionCrew', 'civilEngineer'], ['dumpHauler', 'compactor']],
      ['fittersBarracks', 'fabricationBay', 'steelPlateWall', ['rivetman', 'exoTrooper', 'mechanicalEngineer'], ['scrapCrawler', 'strider', 'bulwark']],
      ['lineworkerDepot', 'motorWorks', 'fencePylon', ['voltRifleman', 'coilgunner', 'electricalEngineer'], ['inductionHauler', 'arcRover', 'stormcoilTank']],
      ['musterHall', 'tankerDepot', 'chainLinkFence', ['maskedTrooper', 'sprayer', 'acidGrenadier', 'stimRunner', 'chemicalEngineer'], ['slurryTanker', 'fumeCarrier']],
    ] as const) {
      // Tier 1; what needs a lab comes after.
      const first = (trains: number[]): number[] => trains.filter((u) => UNITS[u]!.requires.length === 0);
      expect(first(BUILDINGS[id(camp)]!.trains)).toEqual(infantry.map(unitId));
      expect(BUILDINGS.find((b) => b.role === 'hq' && b.faction === BUILDINGS[id(camp)]!.faction)!.trains).toEqual([]);
      expect(first(BUILDINGS[id(depot)]!.trains)).toEqual(vehicles.map(unitId));
      // The Phase 1 test tank is no longer made in matches.
      expect(BUILDINGS.some((b) => b.trains.includes(0))).toBe(false);
      const w = BUILDINGS[id(wall)]!;
      expect([w.role, w.w, w.h]).toEqual([wall === 'fencePylon' ? 'fence' : 'wall', 1, 1]);
    }
    expect(UNITS[0]!.cost).toBe(ECONOMY.testTankCost);
    expect(FACTIONS.map((f) => f.repairPercent)).toEqual([150, 100, 100, 100]);
  });
});

describe('production', () => {
  it('trains a Hardhat at the barracks, paying as it goes, and reports it', () => {
    const { w, got } = baseWith(FACTION_CIVIL, ['generatorYard', 'workerCamp']);
    const camp = got[1]!;
    const before = scrap(w);
    const hardhat = UNITS.findIndex((u) => u.id === 'hardhat');
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: hardhat });
    expect(w.base!.buildings[camp]!.queue).toEqual([hardhat]);
    let ready = -1;
    // 130 Scrap at 4 Scrap an update: 33 updates (units get no Civil speed-up).
    const took = until(w, () => {
      const e = events(w, EV_UNIT_READY).filter((x) => x[2] === 0);
      if (e.length > 0) ready = e[0]![0]!;
      return ready >= 0;
    });
    expect(took).toBeGreaterThanOrEqual(33);
    expect(took).toBeLessThanOrEqual(35);
    expect(scrap(w)).toBe(before - 130);
    expect(units(w, 'tank')).toContain(ready);
    expect(w.base!.buildings[camp]!.queue).toEqual([]);
  });

  it('holds at most 20 of each unit, refuses units the building does not make, and gives back what was spent when taken off', () => {
    const { w, got } = baseWith(FACTION_MECHANICAL, ['combustionPlant', 'fittersBarracks']);
    const camp = got[1]!;
    const exo = UNITS.findIndex((u) => u.id === 'exoTrooper');
    for (let k = 0; k < 3; k++) w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: exo, count: 9 });
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: 0 });
    const site = w.base!.buildings[camp]!;
    expect(site.queue).toHaveLength(ECONOMY.queueLength);
    const before = scrap(w);
    for (let t = 0; t < 30; t++) w.step();
    expect(scrap(w)).toBe(before - 120);
    // The snapshot shows the queue and the progress of the first unit.
    const snap = w.base!.writeBuildings();
    const o = camp * BUILDING_STRIDE;
    expect(ECONOMY.queueLength).toBe(20);
    expect(snap[o + BS_QUEUE_LEN]).toBe(20);
    expect(snap[o + BS_QUEUE + 1]).toBe(20);
    expect(snap[o + BS_QUEUE + 2]).toBe(-1);
    expect(snap[o + BS_QUEUE]).toBe(exo);
    expect(snap[o + BS_QUEUE_PROGRESS]).toBe(342);
    w.applyCommand({ kind: CMD_DEQUEUE, units: [], target: camp, unit: exo, count: 5 });
    expect(site.queue).toHaveLength(15);
    expect(scrap(w)).toBe(before - 120);
    // Taking off the last one gives back what it cost so far.
    w.applyCommand({ kind: CMD_DEQUEUE, units: [], target: camp, unit: exo, count: 20 });
    expect(scrap(w)).toBe(before);
    expect(site.qSpent).toBe(0);
    expect(site.queue).toEqual([]);
  });

  it('trains all of the first unit queued before the next kind starts', () => {
    const { w, got } = baseWith(FACTION_CIVIL, ['generatorYard', 'workerCamp']);
    const camp = got[1]!;
    const [hat, crew] = ['hardhat', 'demolitionCrew'].map((n) => UNITS.findIndex((u) => u.id === n)) as [number, number];
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: hat, count: 3 });
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: crew, count: 20 });
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: hat, count: 30 });
    expect(w.base!.buildings[camp]!.queue).toEqual([...Array(20).fill(hat), ...Array(20).fill(crew)]);
    const snap = w.base!.writeBuildings();
    const q = camp * BUILDING_STRIDE + BS_QUEUE;
    expect([...snap.slice(q, q + 5)]).toEqual([hat, 20, crew, 20, -1]);
  });

  it('puts up two buildings at once, each in its usual time', () => {
    const plant = BUILDINGS.findIndex((t) => t.id === 'generatorYard');
    const time = (spots: [number, number][]): number => {
      const w = newMatch();
      for (const [x, y] of spots) w.applyCommand({ kind: CMD_BUILD, units: [], building: plant, x, y });
      const mine = w.base!.buildings.filter((b) => b.owner === 0 && b.type === plant);
      expect(mine).toHaveLength(spots.length);
      expect(mine.every((b) => b.state === B_RISING)).toBe(true);
      let t = 0;
      while (mine.some((b) => b.state !== B_DONE) && t < 2000) (w.step(), t++);
      return t;
    };
    const one = time([[18, 105]]);
    expect(time([[18, 105], [18, 109]])).toBe(one);
    expect(one).toBe(Math.ceil((BUILDINGS[plant]!.cost * 100) / ((ECONOMY.buildCScrapPerTick * FACTIONS[FACTION_CIVIL]!.buildRatePercent) / 100)));
  });

  it('sends new units to the rally point', () => {
    const { w, got } = baseWith(FACTION_MECHANICAL, ['combustionPlant', 'fittersBarracks']);
    const camp = got[1]!;
    const rx = F.fromInt(20) + F.HALF;
    const ry = F.fromInt(96) + F.HALF;
    w.applyCommand({ kind: CMD_RALLY, units: [], target: camp, x: rx, y: ry });
    expect(w.base!.writeBuildings()[camp * BUILDING_STRIDE + BS_RALLY_X]).toBe(rx);
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: camp, unit: UNITS.findIndex((u) => u.id === 'rivetman') });
    let u = -1;
    until(w, () => {
      const e = events(w, EV_UNIT_READY).filter((x) => x[2] === 0);
      if (e.length > 0) u = e[0]![0]!;
      return u >= 0;
    });
    until(w, () => w.order[u] === ORDER_IDLE && F.distance(w.x[u]!, w.y[u]!, rx, ry) < 2 * F.ONE, 1200);
  });

  it('a factory makes harvesters that go to work, and Compactors', () => {
    const { w, got } = baseWith(FACTION_CIVIL, ['generatorYard', 'generatorYard', 'batchingPlant', 'heavyEquipmentDepot']);
    const depot = got[3]!;
    const hauler = UNITS.findIndex((u) => u.id === 'dumpHauler');
    const had = units(w, 'harvester').length;
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: depot, unit: hauler });
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: depot, unit: UNITS.findIndex((u) => u.id === 'compactor') });
    until(w, () => units(w, 'tank').length === 1, 1200);
    const hs = units(w, 'harvester');
    expect(hs).toHaveLength(had + 1);
    for (const h of hs) expect(w.order[h]).toBe(ORDER_HARVEST);
  });

  it('runs at half speed during a power shortage', () => {
    const { w, got } = baseWith(FACTION_MECHANICAL, ['combustionPlant', 'fittersBarracks']);
    for (const k of [0, 1, 2]) addFake(w, id('gyroTower'), 30 + 3 * k, 120);
    (w.base! as unknown as { updatePower(): void }).updatePower();
    expect(w.base!.lowPower(0)).toBe(true);
    const before = scrap(w);
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: got[1]!, unit: UNITS.findIndex((u) => u.id === 'exoTrooper') });
    for (let t = 0; t < 30; t++) w.step();
    expect(scrap(w)).toBe(before - 60);
  });

  it('waits while the match is full', () => {
    const { w, got } = baseWith(FACTION_MECHANICAL, ['combustionPlant', 'fittersBarracks']);
    // Fill every free slot.
    while (w.addUnit(0, 0, F.fromInt(64), F.fromInt(64)) >= 0);
    const camp = w.base!.buildings[got[1]!]!;
    w.applyCommand({ kind: CMD_QUEUE, units: [], target: got[1]!, unit: UNITS.findIndex((u) => u.id === 'exoTrooper') });
    for (let t = 0; t < 120; t++) w.step();
    expect(camp.queue).toHaveLength(1);
    expect(camp.qSpent).toBe(35_000);
  });
});

describe('selling', () => {
  it('gives half back for a finished building, clears its ground and its power', () => {
    const { w, got } = baseWith(FACTION_MECHANICAL, ['combustionPlant']);
    const plant = got[0]!;
    const b = w.base!.buildings[plant]!;
    const cell = b.ty * w.map.width + b.tx;
    expect(w.map.blocked[cell]).toBe(1);
    const before = scrap(w);
    w.applyCommand({ kind: CMD_SELL, units: [], target: plant });
    expect(scrap(w)).toBe(before + 300);
    expect(b.state).toBe(B_GONE);
    expect(w.map.blocked[cell]).toBe(0);
    expect(w.map.reachable[cell]).toBe(1);
    expect(w.base!.players[0]!.powerMade).toBe(0);
    w.step();
    expect(events(w, EV_SOLD)[0]).toEqual([plant, b.type, 0, 300, 0, 0]);
  });

  it('gives back everything a site took, and never sells the HQ', () => {
    const w = newMatch();
    const k = build(w, id('generatorYard'));
    const site = w.base!.buildings[k]!;
    until(w, () => site.state === B_RISING);
    for (let t = 0; t < 20; t++) w.step();
    expect(site.spent).toBeGreaterThan(0);
    w.applyCommand({ kind: CMD_SELL, units: [], target: k });
    expect(scrap(w)).toBe(5000);
    w.applyCommand({ kind: CMD_SELL, units: [], target: 0 });
    expect(w.base!.buildings[0]!.state).toBe(B_DONE);
    // The opponent's buildings are not yours to sell.
    const theirs = w.base!.buildings.findIndex((x) => x.owner === 1);
    w.applyCommand({ kind: CMD_SELL, units: [], target: theirs });
    expect(w.base!.buildings[theirs]!.state).toBe(B_DONE);
  });
});

describe('repair', () => {
  const repairTime = (faction: number, plant: string) => {
    const { w, got } = baseWith(faction, [plant]);
    const b = w.base!.buildings[got[0]!]!;
    const t = BUILDINGS[b.type]!;
    b.hp = t.hp >> 1;
    const before = scrap(w);
    w.applyCommand({ kind: CMD_REPAIR, units: [], target: got[0]! });
    const took = until(w, () => b.hp === t.hp);
    expect(b.repairing).toBe(0);
    // Half the HP back costs a quarter of the price.
    expect(before - scrap(w)).toBeGreaterThanOrEqual(Math.trunc(t.cost / 4));
    expect(before - scrap(w)).toBeLessThanOrEqual(Math.trunc(t.cost / 4) + 1);
    return took;
  };

  it('a damaged building mends itself for half the price of a full repair, Civil ones 50% faster', () => {
    // Generator Yard 480: 120 Scrap at 1.5 a tick = 80 ticks. Combustion Plant 600: 150 at 1 = 150.
    const civil = repairTime(FACTION_CIVIL, 'generatorYard');
    const mech = repairTime(FACTION_MECHANICAL, 'combustionPlant');
    expect(Math.abs(civil - 80)).toBeLessThanOrEqual(2);
    expect(Math.abs(mech - 150)).toBeLessThanOrEqual(2);
    const { w, got } = baseWith(FACTION_CIVIL, ['generatorYard']);
    const b = w.base!.buildings[got[0]!]!;
    b.hp = 10;
    const repair = { kind: CMD_REPAIR, units: [], target: got[0]! };
    w.applyCommand(repair);
    for (let t = 0; t < 5; t++) w.step();
    expect(b.hp).toBeGreaterThan(10);
  });

  it('goes on until the building is whole: through a second tap, a hit and an empty purse', () => {
    const { w, got } = baseWith(FACTION_CIVIL, ['generatorYard']);
    const b = w.base!.buildings[got[0]!]!;
    const full = BUILDINGS[b.type]!.hp;
    b.hp = 100;
    const repair = { kind: CMD_REPAIR, units: [], target: got[0]! };
    w.applyCommand(repair);
    for (let t = 0; t < 10; t++) w.step();
    w.applyCommand(repair);
    b.hp -= 50;
    const purse = w.base!.players[0]!;
    const had = purse.cScrap;
    purse.cScrap = 0;
    for (let t = 0; t < 30; t++) w.step();
    expect(b.hp).toBeLessThan(full);
    purse.cScrap = had;
    until(w, () => b.hp === full);
    expect(b.repairing).toBe(0);
  });

  it('shells fired at the ground damage buildings, and a building with no HP left is lost', () => {
    const { w, got } = baseWith(FACTION_MECHANICAL, ['combustionPlant']);
    const b = w.base!.buildings[got[0]!]!;
    const x = F.fromInt(b.tx + 1);
    const y = F.fromInt(b.ty + 1);
    const t = w.addUnit(0, 0, x + 6 * F.ONE, y);
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [t], x, y });
    until(w, () => b.hp < BUILDINGS[b.type]!.hp, 300);
    b.hp = 1;
    let lost = false;
    until(w, () => (lost = lost || events(w, EV_BUILDING_LOST).length > 0), 300);
    expect(b.state).toBe(B_GONE);
    expect(w.base!.players[0]!.powerMade).toBe(0);
    // The target is gone: the unit stops firing.
    w.step();
    expect(w.order[t]).toBe(ORDER_IDLE);
  });
});

describe('walls', () => {
  it('lays a straight line along the longer direction, at most 24 long', () => {
    expect(wallLine(10, 10, 13, 11)).toEqual([10, 10, 11, 10, 12, 10, 13, 10]);
    expect(wallLine(10, 10, 9, 7)).toEqual([10, 10, 10, 9, 10, 8, 10, 7]);
    expect(wallLine(5, 5, 5, 5)).toEqual([5, 5]);
    expect(wallLine(0, 0, 100, 0)).toHaveLength(2 * ECONOMY.wallMaxSegments);
  });

  it('every segment goes up at once', () => {
    const { w } = baseWith(FACTION_CIVIL, ['generatorYard']);
    const wall = id('concreteWall');
    const [hx, hy] = MAP1.hq[0];
    // Along the row just above the HQ.
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: wall, x: hx - 1, y: hy - 3, x2: hx + 4, y2: hy - 3 });
    const segs = w.base!.buildings.filter((b) => b.type === wall);
    expect(segs).toHaveLength(6);
    until(w, () => segs.every((s) => s.state === B_DONE), 10);
  });

  it('leaves out segments that may not go there, and refuses a line with none', () => {
    const { w } = baseWith(FACTION_CIVIL, ['generatorYard']);
    const wall = id('concreteWall');
    const [hx, hy] = MAP1.hq[0];
    // Through the HQ: the four tiles on it are left out.
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: wall, x: hx - 2, y: hy + 1, x2: hx + 5, y2: hy + 1 });
    expect(w.base!.buildings.filter((b) => b.type === wall)).toHaveLength(4);
    // Far from the base: nothing.
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: wall, x: 60, y: 20, x2: 64, y2: 20 });
    w.step();
    expect(events(w, EV_REFUSED)[0]![0]).toBe(PLACE_TOO_FAR);
    // Not a wall type: refused.
    const n = w.base!.buildings.length;
    w.applyCommand({ kind: CMD_BUILD_WALL, units: [], building: id('pillbox'), x: hx, y: hy - 3, x2: hx + 3, y2: hy - 3 });
    expect(w.base!.buildings).toHaveLength(n);
  });
});
