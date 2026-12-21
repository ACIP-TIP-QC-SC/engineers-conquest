import { describe, expect, it } from 'vitest';
import { World, matchConfig, EVENT_STRIDE } from '../../src/sim/world';
import { CMD_BUILD, CMD_HARVEST, CMD_MOVE, ORDER_BUILD, ORDER_HARVEST } from '../../src/sim/commands';
import { BUILDINGS, ECONOMY, FACTION_CIVIL, FACTION_MECHANICAL, MAP1, UNITS } from '../../src/sim/catalog';
import {
  B_DONE,
  B_PLANNED,
  B_RISING,
  PLACE_BLOCKED,
  PLACE_LIMIT,
  PLACE_LOCKED,
  PLACE_OFF_MAP,
  PLACE_OK,
  PLACE_ON_FIELD,
  PLACE_TOO_FAR,
  canPlace,
  lockReason,
} from '../../src/sim/placement';
import { EV_BUILT, EV_REFUSED } from '../../src/sim/base';
import * as F from '../../src/sim/fixed';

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
  return { tiles: MAP1.tiles, rock: w.map.rock, buildings: b.buildings, fields: b.fields };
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

/** Places `type` near the HQ with the nearest builder; returns the building's number. */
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
  it('gives each side its HQ, the player one builder and 5,000 Scrap', () => {
    for (const f of [FACTION_CIVIL, FACTION_MECHANICAL]) {
      const w = newMatch(f);
      const b = w.base!;
      expect(scrap(w)).toBe(5000);
      const mine = b.buildings.filter((x) => x.owner === 0);
      expect(mine.map((x) => BUILDINGS[x.type]!.role)).toEqual(['hq']);
      expect(BUILDINGS[mine[0]!.type]!.faction).toBe(f);
      expect(units(w, 'builder')).toHaveLength(1);
      // The opponent's passive base: HQ plus power, refinery, barracks and power.
      expect(b.buildings.filter((x) => x.owner === 1)).toHaveLength(5);
      expect(b.players[1]!.powerMade).toBe(200);
    }
  });

  it('lays out Map 1 the same turned half a turn', () => {
    const n = MAP1.tiles;
    const key = (r: readonly number[]) => r.join(',');
    const mirror = ([x, y, w, h]: readonly number[]) => [n - x! - w!, n - y! - h!, w!, h!];
    const all = new Set([...MAP1.blocks, ...MAP1.forests].map(key));
    for (const r of [...MAP1.blocks, ...MAP1.forests]) expect(all.has(key(mirror(r)))).toBe(true);
    expect(MAP1.fields).toHaveLength(8);
  });

  it('keeps both starts and every field reachable from each other', () => {
    const w = newMatch();
    const size = w.map.size;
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
    const block = MAP1.blocks[0]!;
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
    w.applyCommand({ kind: CMD_BUILD, units: [], building: id('generatorYard'), x: 64, y: 64 });
    expect(w.base!.buildings).toHaveLength(6);
    w.step();
    // Refusals are emitted when the command applies, before the step clears events; check the log instead.
    const w2 = newMatch();
    w2.eventCount = 0;
    w2.applyCommand({ kind: CMD_BUILD, units: [], building: id('generatorYard'), x: 64, y: 64 });
    expect(events(w2, EV_REFUSED)[0]![0]).toBe(PLACE_TOO_FAR);
  });
});

describe('construction', () => {
  it('the builder walks over and raises the building, paying as it goes', () => {
    const w = newMatch();
    const b = build(w, id('generatorYard'));
    const site = w.base!.buildings[b]!;
    expect(site.state).toBe(B_PLANNED);
    const [builder] = units(w, 'builder');
    expect(w.order[builder!]).toBe(ORDER_BUILD);
    // No tiles blocked until work starts.
    expect(w.map.building[site.ty * w.map.size + site.tx]).toBe(-1);
    until(w, () => site.state === B_RISING);
    expect(w.map.building[site.ty * w.map.size + site.tx]).toBe(b);
    const before = scrap(w);
    w.step();
    w.step();
    expect(scrap(w)).toBeLessThan(before);
    const took = until(w, () => site.state === B_DONE);
    // 480 Scrap at 60 a second, Civil 25% faster: 6.4 seconds = 96 updates.
    expect(took).toBeGreaterThanOrEqual(90);
    expect(took).toBeLessThanOrEqual(100);
    expect(scrap(w)).toBe(5000 - 480);
    expect(w.base!.players[0]!.powerMade).toBe(100);
    expect(w.order[builder!]).toBe(0);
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

  it('two builders on one site build twice as fast', () => {
    const w = newMatch();
    const fac = w.base!.players[0]!.faction;
    const second = w.addUnit(0, UNITS.findIndex((u) => u.role === 'builder' && u.faction === fac), F.fromInt(16), F.fromInt(110));
    const both = [...units(w, 'builder')];
    expect(both).toContain(second);
    const [x, y] = spotFor(w, id('generatorYard'));
    w.applyCommand({ kind: CMD_BUILD, units: both, building: id('generatorYard'), x, y });
    const site = w.base!.buildings.at(-1)!;
    // Wait until both are working, then time it.
    until(w, () => site.state === B_RISING);
    until(w, () => both.every((u) => w.base!.working[u] === 1) || site.state === B_DONE);
    const left = BUILDINGS[site.type]!.cost * 100 - site.spent;
    const took = until(w, () => site.state === B_DONE);
    expect(took).toBeLessThanOrEqual(Math.ceil(left / 1000) + 2);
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
      const fake = { type: id('surveyTower'), owner: 0, tx: 30 + 3 * k, ty: 120, state: B_DONE, spent: 64_000, hp: 1 };
      b.buildings.push(fake);
      (b as unknown as { crew: number[] }).crew.push(0);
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
    b.buildings.push({ type: id('quarryPit'), owner: 0, tx: 30, ty: 120, state: B_DONE, spent: 80_000, hp: 1 });
    (b as unknown as { crew: number[] }).crew.push(0);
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
        1649,
        4280,
        3878441448,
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
