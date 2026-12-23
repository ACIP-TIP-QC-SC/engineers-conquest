import { describe, expect, it } from 'vitest';
import { EVENT_STRIDE, World, matchConfig, type MatchSetup } from '../../src/sim/world';
import { PLAYER_STRIDE, PS_STRIKE } from '../../src/sim/base';
import {
  BUILDINGS,
  COMBAT,
  ECONOMY,
  FACTIONS,
  FACTION_CHEMICAL,
  FACTION_CIVIL,
  FACTION_ELECTRICAL,
  FACTION_MECHANICAL,
  MAPS,
  UNITS,
} from '../../src/sim/catalog';
import { CMD_ABILITY, CMD_MOVE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE, B_GONE, PLACE_LOCKED, PLACE_OK, lockReason } from '../../src/sim/placement';
import { EV_STRIKE, FULL_CHARGE, STRIKE_CHARGING, STRIKE_HIT, STRIKE_LAUNCHED, STRIKE_READY, STRIKE_STRIDE, strikeCorner, writeStrikes } from '../../src/sim/strikes';
import './flat-city';

/** Step 4D: the four Capstones. */

const unit = (s: string): number => UNITS.findIndex((u) => u.id === s);
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const at = (tiles: number): number => Math.round(tiles * F.ONE);
const steps = (w: World, n: number): void => {
  for (let t = 0; t < n; t++) w.step();
};
const CAPSTONES = ['pileDriverArray', 'grandTrebuchet', 'blackoutPulseEmitter', 'corrosionPlumeLauncher'];

function match(sides: number[], extra: Partial<MatchSetup> = {}): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(CONFIG, MAPS[0]!), sides, { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog: 0, ...extra });
}

interface Inner {
  addBuilding(type: number, owner: number, tx: number, ty: number, state: number): number;
  mapChanged(): void;
}

function add(w: World, type: string, owner: number, tx: number, ty: number): number {
  const b = w.base! as unknown as Inner;
  const id = b.addBuilding(building(type), owner, tx, ty, B_DONE);
  b.mapChanged();
  w.base!.updatePower();
  return id;
}

/** The STRIKE_ phases of the update just made. */
function phases(w: World): number[] {
  const out: number[] = [];
  for (let e = 0; e < w.eventCount * EVENT_STRIDE; e += EVENT_STRIDE) if (w.events[e] === EV_STRIKE) out.push(w.events[e + 5]!);
  return out;
}

const POWER: Record<number, string> = Object.fromEntries(FACTIONS.map((_, f) => [f, BUILDINGS.find((b) => b.faction === f && b.role === 'power' && b.tier === 1)!.id]));

/** Side 0 with a charged Capstone of faction `f` and power for it. */
function armed(f: number, enemy = FACTION_MECHANICAL): { w: World; id: number } {
  const w = match([f, enemy]);
  for (let k = 0; k < 8; k++) add(w, POWER[f]!, 0, 40 + (k % 4) * 4, 100 + (k >> 2) * 4);
  const id = add(w, BUILDINGS.find((b) => b.faction === f && b.strike)!.id, 0, 40, 112);
  w.base!.buildings[id]!.charge = FULL_CHARGE;
  return { w, id };
}

/** Launches Capstone `id` at tile (x, y) and runs until it has just hit. */
function hit(w: World, id: number, x: number, y: number): void {
  w.applyCommand({ kind: CMD_ABILITY, units: [], target: id, x: at(x), y: at(y) });
  expect(w.base!.strikes[0]).not.toBe(0);
  steps(w, COMBAT.strikes.delayTicks + 1);
}

describe('Capstones', () => {
  it('each faction has one: Tier 3, 5,000 Scrap, one per player, after its Tier 3 lab', () => {
    for (let f = 0; f < FACTIONS.length; f++) {
      const all = BUILDINGS.filter((b) => b.faction === f && b.strike);
      expect(all).toHaveLength(1);
      const t = all[0]!;
      expect(CAPSTONES).toContain(t.id);
      expect([t.cost, t.tier, t.max, t.role]).toEqual([5000, 3, 1, 'capstone']);
      expect(BUILDINGS[t.requires[0]!]!.tier).toBe(3);
      expect(t.power).toBe(f === FACTION_ELECTRICAL ? -250 : -200);
    }
    expect(COMBAT.strikes.chargeTicks).toBe(6 * 60 * 15);
  });

  it('can be switched off for a match', () => {
    const type = building('grandTrebuchet');
    const world = (capstones?: number) => ({ width: 200, height: 200, noBuild: new Uint8Array(1), fields: [], buildings: [{ type: building('provingGrounds'), owner: 0, tx: 0, ty: 0, state: B_DONE }], ...(capstones === undefined ? {} : { capstones }) });
    expect(lockReason(world(), 0, FACTION_MECHANICAL, type)).toBe(PLACE_OK);
    expect(lockReason(world(1), 0, FACTION_MECHANICAL, type)).toBe(PLACE_OK);
    expect(lockReason(world(0), 0, FACTION_MECHANICAL, type)).not.toBe(PLACE_OK);
    expect(lockReason({ ...world(), buildings: [] }, 0, FACTION_MECHANICAL, type)).toBe(PLACE_LOCKED);
  });

  it('charges for six minutes with power, at half speed when short of it, and tells everybody the time left', () => {
    const { w, id } = armed(FACTION_CIVIL);
    const b = w.base!.buildings[id]!;
    const left = (): number => w.base!.writePlayers()[PS_STRIKE]! - 1;
    b.charge = 0;
    expect(left()).toBe(COMBAT.strikes.chargeTicks);
    expect(w.base!.writePlayers()[PLAYER_STRIDE + PS_STRIKE]).toBe(0);
    steps(w, 10);
    expect(b.charge).toBe(1000);
    expect(left()).toBe(COMBAT.strikes.chargeTicks - 10);
    // Short of power.
    for (const x of w.base!.buildings) if (BUILDINGS[x.type]!.role === 'power') x.off = 1e9;
    w.base!.updatePower();
    const made = w.base!.players[0]!.powerMade;
    steps(w, 10);
    expect(b.charge).toBe(made > 0 ? 1500 : 1000);
    for (const x of w.base!.buildings) x.off = 0;
    w.base!.updatePower();
    // Too early to strike.
    w.applyCommand({ kind: CMD_ABILITY, units: [], target: id, x: at(50), y: at(50) });
    expect(w.base!.strikes.some((v) => v)).toBe(false);
    b.charge = FULL_CHARGE - 100;
    w.step();
    expect(phases(w)).toEqual([STRIKE_READY]);
    expect(left()).toBe(0);
  });

  it('starts charging the moment it is finished', () => {
    const { w, id } = armed(FACTION_CIVIL);
    const b = w.base!.buildings[id]!;
    (w.base as unknown as { finish(id: number): void }).finish(id);
    expect(phases(w)).toEqual([STRIKE_CHARGING]);
    expect(b.state).toBe(B_DONE);
  });

  it('gives a warning before it hits, then needs a new charge', () => {
    const { w, id } = armed(FACTION_MECHANICAL);
    w.applyCommand({ kind: CMD_ABILITY, units: [], target: id, x: at(80.5), y: at(80.5) });
    expect(w.base!.buildings[id]!.charge).toBe(0);
    expect([...writeStrikes(w.base!)]).toEqual([building('grandTrebuchet'), 0, at(80.5), at(80.5), w.tick + COMBAT.strikes.delayTicks, w.tick + COMBAT.strikes.delayTicks + 15]);
    expect(phases(w)).toEqual([STRIKE_LAUNCHED]);
    steps(w, COMBAT.strikes.delayTicks);
    expect(phases(w)).toEqual([]);
    w.step();
    expect(phases(w)).toEqual([STRIKE_HIT]);
    steps(w, 30);
    expect(writeStrikes(w.base!)).toHaveLength(0);
  });

  it('only the owner can use it', () => {
    const { w } = armed(FACTION_CIVIL);
    const theirs = add(w, 'grandTrebuchet', 1, 100, 60);
    w.base!.buildings[theirs]!.charge = FULL_CHARGE;
    w.applyCommand({ kind: CMD_ABILITY, units: [], target: theirs, x: at(50), y: at(50) });
    expect(w.base!.strikes.some((v) => v)).toBe(false);
  });

  it('keeps its square inside the map', () => {
    const s = BUILDINGS[building('blackoutPulseEmitter')]!.strike!;
    expect(strikeCorner(s, 0, 0, 200, 160)).toEqual([0, 0]);
    expect(strikeCorner(s, at(199), at(159), 200, 160)).toEqual([190, 150]);
    expect(strikeCorner(s, at(50), at(60), 200, 160)).toEqual([45, 55]);
  });

  it('Seismic Strike: 2,000 to buildings and 600 to ground units, own ones too, and rubble that slows for 30 s', () => {
    const { w, id } = armed(FACTION_CIVIL);
    const lab = add(w, 'provingGrounds', 1, 100, 60);
    const far = add(w, 'machineShop', 1, 107, 60);
    const [mine, theirs, plane] = [w.addUnit(0, unit('colossusWalker'), at(99), at(62)), w.addUnit(1, unit('colossusWalker'), at(99), at(64)), w.addUnit(1, unit('gyrocopter'), at(101), at(64))];
    const hp = [lab, far].map((b) => w.base!.buildings[b]!.hp);
    for (const u of [mine, theirs, plane]) w.off[u] = 1e6; // no shooting
    const before = [mine, theirs, plane].map((u) => w.hp[u]!);
    hit(w, id, 101, 62);
    expect(w.base!.buildings[lab]!.hp).toBe(Math.max(0, hp[0]! - 2000));
    expect(w.base!.buildings[far]!.hp).toBe(hp[1]);
    expect(before[0]! - w.hp[mine]!).toBe(600);
    expect(before[1]! - w.hp[theirs]!).toBe(600);
    expect(w.hp[plane]).toBe(before[2]);
    // Another drives in later, and is slowed until the rubble is gone.
    const late = w.addUnit(1, unit('bulwark'), at(103), at(64));
    steps(w, 300);
    expect(w.slowed[late]).toBeGreaterThan(w.tick);
    steps(w, 160);
    expect(w.slowed[late]).toBeLessThanOrEqual(w.tick);
  });

  it('Wrecking Slug: 4,000 in 3 x 3 tiles', () => {
    const { w, id } = armed(FACTION_MECHANICAL);
    const hq = w.base!.buildings.findIndex((b) => b.owner === 1 && BUILDINGS[b.type]!.role === 'hq');
    const shop = add(w, 'machineShop', 1, 100, 60);
    const beside = add(w, 'machineShop', 1, 104, 60);
    const man = w.addUnit(1, unit('colossusWalker'), at(101), at(63.6));
    hit(w, id, 101, 62.4);
    expect(w.base!.buildings[shop]!.state).toBe(B_GONE);
    expect(w.base!.buildings[beside]!.hp).toBe(BUILDINGS[building('machineShop')]!.hp);
    expect(w.alive[man]).toBe(0);
    // An HQ loses half of its HP at most, so one strike never ends a match.
    const main = w.base!.buildings[hq]!;
    const full = BUILDINGS[main.type]!.hp;
    w.base!.buildings[id]!.charge = FULL_CHARGE;
    hit(w, id, main.tx + 2, main.ty + 2);
    expect(main.hp).toBe(full / 2);
    expect(w.base!.winner).toBeLessThan(0);
  });

  it('Blackout Pulse: 200 damage, and vehicles, aircraft, defenses and power plants are off for 20 s', () => {
    const { w, id } = armed(FACTION_ELECTRICAL);
    const plants = [add(w, POWER[FACTION_MECHANICAL]!, 1, 98, 60), add(w, POWER[FACTION_MECHANICAL]!, 1, 118, 60)];
    const gun = add(w, BUILDINGS.find((b) => b.faction === FACTION_MECHANICAL && b.role === 'defense' && b.tier === 1)!.id, 1, 101, 64);
    const made = w.base!.players[1]!.powerMade;
    const [tank, plane, man] = [w.addUnit(1, unit('bulwark'), at(103), at(62)), w.addUnit(1, unit('gyrocopter'), at(104), at(60)), w.addUnit(1, unit('rivetman'), at(105), at(62))];
    const hp = [tank, plane].map((u) => w.hp[u]!);
    hit(w, id, 102, 62);
    expect(hp[0]! - w.hp[tank]!).toBe(200);
    expect(hp[1]! - w.hp[plane]!).toBe(200);
    expect(w.off[tank]).toBeGreaterThan(w.tick);
    expect(w.off[plane]).toBeGreaterThan(w.tick);
    expect(w.off[man]).toBe(0);
    expect(w.base!.buildings[gun]!.off).toBeGreaterThan(w.tick);
    expect(w.base!.players[1]!.powerMade).toBe(made - BUILDINGS[w.base!.buildings[plants[0]!]!.type]!.power);
    // It stays where it is.
    w.applyCommand({ kind: CMD_MOVE, units: [tank], x: at(120), y: at(62) });
    const x = w.x[tank]!;
    steps(w, 280);
    expect(w.x[tank]).toBe(x);
    expect(w.base!.players[1]!.powerMade).toBeLessThan(made);
    steps(w, 30);
    expect(w.base!.players[1]!.powerMade).toBe(made);
    expect(w.base!.buildings[gun]!.off).toBeLessThanOrEqual(w.tick);
  });

  it('Corrosion Plume: a cloud for 30 s that hurts everyone in it but masked soldiers, and corrodes', () => {
    const { w, id } = armed(FACTION_CHEMICAL);
    const shop = add(w, 'machineShop', 1, 100, 60);
    const [man, masked, tank] = [w.addUnit(1, unit('rivetman'), at(98.5), at(62)), w.addUnit(1, unit('maskedTrooper'), at(98.5), at(64)), w.addUnit(1, unit('colossusWalker'), at(104), at(64))];
    for (const u of [man, masked, tank]) w.hp[u] = 1500;
    w.base!.buildings[shop]!.hp = 1200;
    // They stand still and leave each other alone.
    for (const u of [man, masked, tank]) w.off[u] = 1e6;
    hit(w, id, 101, 62);
    expect([man, masked, tank].map((u) => 1500 - w.hp[u]!)).toEqual([40, 0, 15]);
    expect(w.corroded[tank]).toBeGreaterThan(w.tick);
    expect(w.base!.buildings[shop]!.corroded).toBeGreaterThan(w.tick);
    steps(w, 149);
    // From the second time on Corrode adds its 25%.
    expect(1500 - w.hp[man]!).toBe(40 + 9 * 50);
    expect(w.hp[masked]).toBe(1500);
    expect(1200 - w.base!.buildings[shop]!.hp).toBe(15 + 9 * 18);
    steps(w, 320);
    expect(writeStrikes(w.base!)).toHaveLength(0);
    const left = w.hp[man];
    steps(w, 60);
    expect(w.hp[man]).toBe(left);
  });

  it('a strike under way and a charge are kept in a save', () => {
    const { w, id } = armed(FACTION_CHEMICAL);
    w.addUnit(1, unit('colossusWalker'), at(100), at(62));
    w.applyCommand({ kind: CMD_ABILITY, units: [], target: id, x: at(100), y: at(62) });
    steps(w, 100);
    const back = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
    expect(back.checksum()).toBe(w.checksum());
    expect(writeStrikes(back.base!)).toEqual(writeStrikes(w.base!));
    steps(w, 200);
    steps(back, 200);
    expect(back.checksum()).toBe(w.checksum());
    expect(back.base!.buildings[id]!.charge).toBe(w.base!.buildings[id]!.charge);
  });

  it('a computer strikes the most valuable buildings it can, and spares its own', () => {
    const w = match([FACTION_CIVIL, FACTION_MECHANICAL], { opponent: 1 });
    w.base!.players[1]!.cScrap = 0;
    for (let k = 0; k < 6; k++) add(w, POWER[FACTION_MECHANICAL]!, 1, 150 + (k % 3) * 4, 20 + (k >> 1) * 4);
    const id = add(w, 'grandTrebuchet', 1, 140, 30);
    w.base!.buildings[id]!.charge = FULL_CHARGE;
    steps(w, 40);
    const s = writeStrikes(w.base!);
    expect(s).toHaveLength(STRIKE_STRIDE);
    const hq = w.base!.buildings.find((b) => b.owner === 0 && BUILDINGS[b.type]!.role === 'hq')!;
    // On the HQ here: nothing else of the player's is worth as much.
    expect(Math.abs(s[2]! / F.ONE - hq.tx - 2)).toBeLessThan(3);
    expect(w.base!.buildings[id]!.charge).toBeLessThan(FULL_CHARGE);
  });
});
