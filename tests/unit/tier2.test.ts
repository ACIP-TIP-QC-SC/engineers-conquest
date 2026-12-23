import { describe, expect, it } from 'vitest';
import { EVENT_STRIDE, EV_PULSE, STATE_OFF, UNIT_STRIDE, U_STATE, World, matchConfig } from '../../src/sim/world';
import { BS_WORKING, BUILDING_STRIDE, PLAYER_STRIDE, PS_BACKUP, PS_SURGE, PS_SURGE_COOL } from '../../src/sim/base';
import {
  BUILDINGS,
  COMBAT,
  ECONOMY,
  FACTIONS,
  FACTION_CHEMICAL,
  FACTION_CIVIL,
  FACTION_ELECTRICAL,
  FACTION_MECHANICAL,
  MAP_OPEN,
  OPEN_GROUND,
  UNITS,
  WEAPONS,
} from '../../src/sim/catalog';
import { CMD_ABILITY, CMD_MOVE, CMD_QUEUE } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE, unitNeeds } from '../../src/sim/placement';
import './flat-city';

/** Step 4C, part 1: artillery, heavy defenses, the Corroder and the Bruiser, the EMP Van and the Capacitor Bank. */

const unit = (s: string): number => {
  const k = UNITS.findIndex((u) => u.id === s);
  if (k < 0) throw new Error(s);
  return k;
};
const building = (s: string): number => BUILDINGS.findIndex((b) => b.id === s);
const weaponOf = (s: string) => WEAPONS[UNITS[unit(s)]!.weapon]!;
const at = (tiles: number): number => Math.round(tiles * F.ONE);
const steps = (w: World, n: number): void => {
  for (let t = 0; t < n; t++) w.step();
};

/** Two sides on open ground without bases. */
function field(sides: [number, number]): World {
  return new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), sides, { kind: 'lab', map: MAP_OPEN, opponent: 0, armies: [[], []], fog: 0 });
}

function match(sides: [number, number], opponent = 0): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(), sides, { kind: 'base', map: 0, opponent, armies: [[], []], fog: 0 });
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

/** A unit that never fires. */
function quiet(w: World, team: number, type: string, x: number, y: number): number {
  const u = w.addUnit(team, unit(type), at(x), at(y));
  w.reload[u] = 1_000_000;
  return u;
}

function state(w: World, u: number): number {
  const out = new Int32Array(w.unitCount * UNIT_STRIDE);
  w.writeUnits(out);
  return out[u * UNIT_STRIDE + U_STATE]!;
}

function reloads(w: World, n = 200): void {
  const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
  expect(again.checksum()).toBe(w.checksum());
  steps(w, n);
  steps(again, n);
  expect(again.checksum()).toBe(w.checksum());
}

/** Where player 0's HQ stands, and open ground beside it. */
const near = (w: World, dx: number, dy: number): [number, number] => [w.base!.map.hq[0]![0] + dx, w.base!.map.hq[0]![1] + dy];

describe('Tier 2 labs', () => {
  it('every faction has something behind its lab, trained where the rest of its kind is', () => {
    for (const f of [FACTION_CIVIL, FACTION_MECHANICAL, FACTION_ELECTRICAL, FACTION_CHEMICAL]) {
      const lab = BUILDINGS.find((b) => b.faction === f && b.role === 'lab' && b.tier === 2)!;
      const units = UNITS.filter((u) => u.faction === f && u.requires.includes(lab.index));
      expect(units.length, FACTIONS[f]!.name).toBeGreaterThan(0);
      for (const u of units) expect(BUILDINGS.some((b) => b.faction === f && b.trains.includes(u.index)), u.id).toBe(true);
    }
  });

  it('a unit that needs the lab can only be ordered once the lab stands', () => {
    const w = match([FACTION_CIVIL, FACTION_CIVIL]);
    const b = w.base!;
    b.players[0]!.cScrap = 1_000_000;
    const depot = add(w, 'heavyEquipmentDepot', 0, ...near(w, 8, 0));
    const u = unit('rockfallLauncher');
    const order = () => w.applyCommand({ kind: CMD_QUEUE, units: [], target: depot, unit: u, count: 1 });
    expect(unitNeeds(b, 0, u)).toBe(building('materialsTestingLab'));
    order();
    expect(b.buildings[depot]!.queue).toEqual([]);
    add(w, 'materialsTestingLab', 0, ...near(w, 8, 6));
    expect(unitNeeds(b, 0, u)).toBe(-1);
    order();
    expect(b.buildings[depot]!.queue).toEqual([u]);
  });

  it('the computer puts up its lab after a while, then trains what it unlocks', () => {
    for (const f of [FACTION_MECHANICAL, FACTION_CHEMICAL]) {
      const w = match([FACTION_CIVIL, f], 1);
      const b = w.base!;
      const hq = b.buildings[0]!; // kept whole, so that the match goes on
      const go = (n: number): void => {
        for (let t = 0; t < n; t++) {
          hq.hp = 1_000_000;
          w.step();
        }
      };
      go(COMBAT.opponent.techTicks - 30);
      const has = (role: string): boolean => b.buildings.some((x) => x.owner === 1 && BUILDINGS[x.type]!.role === role);
      expect(has('lab')).toBe(false);
      let seen = false;
      for (let t = 0; t < 15 * 60 * 8 && !seen; t += 15) {
        go(15);
        for (let i = 0; i < w.unitCount; i++) if (w.team[i] === 1 && UNITS[w.utype[i]!]!.requires.length > 0) seen = true;
      }
      expect(has('lab'), FACTIONS[f]!.name).toBe(true);
      expect(seen, FACTIONS[f]!.name).toBe(true);
    }
  }, 60_000);
});

describe('artillery', () => {
  it('reaches further than any Tier 1 defense, and sees as far as it fires', () => {
    const defenses = BUILDINGS.filter((b) => b.role === 'defense' && b.tier === 1 && b.weapon >= 0 && WEAPONS[b.weapon]!.ground);
    const reach = Math.max(...defenses.map((b) => WEAPONS[b.weapon]!.range));
    for (const s of ['rockfallLauncher', 'hammerfallWalker', 'canisterMortarTruck']) {
      expect(weaponOf(s).range, s).toBeGreaterThan(reach);
      expect(UNITS[unit(s)]!.sight * F.ONE, s).toBeGreaterThanOrEqual(weaponOf(s).range);
    }
  });

  it('the Hammerfall Walker fires only once it has stood still to brace', () => {
    const w = field([FACTION_MECHANICAL, FACTION_CIVIL]);
    const h = w.addUnit(0, unit('hammerfallWalker'), at(50), at(60));
    const foe = quiet(w, 1, 'compactor', 80, 60);
    w.applyCommand({ kind: CMD_MOVE, units: [h], x: at(76), y: at(60) });
    let still = 0;
    let fired = -1;
    const before = w.hp[foe]!;
    for (let t = 0; t < 15 * 40 && fired < 0; t++) {
      const x = w.x[h]!;
      w.step();
      still = Math.abs(w.x[h]! - x) >= COMBAT.crush.minSpeed ? 0 : still + 1;
      if (w.shellsInFlight > 0) fired = still;
    }
    expect(fired).toBeGreaterThanOrEqual(UNITS[unit('hammerfallWalker')]!.brace);
    steps(w, 60);
    expect(w.hp[foe]!).toBeLessThan(before);
  });

  it("the Canister Mortar's gas lies for its own, longer time", () => {
    const w = field([FACTION_CHEMICAL, FACTION_MECHANICAL]);
    const m = w.addUnit(0, unit('canisterMortarTruck'), at(50), at(60));
    quiet(w, 1, 'strider', 57, 60);
    let first = -1;
    for (let t = 0; t < 300 && first < 0; t++) {
      w.step();
      if (w.writeGas(-1).length > 0) first = t;
    }
    expect(first).toBeGreaterThan(0);
    w.reload[m] = 1_000_000;
    steps(w, weaponOf('canisterMortarTruck').gasTicks - 5);
    expect(w.writeGas(-1).length).toBeGreaterThan(0);
    steps(w, 80);
    expect(w.writeGas(-1).length).toBe(0);
    expect(weaponOf('canisterMortarTruck').gasTicks).toBeGreaterThan(COMBAT.gas.ticks);
  });
});

describe('the Catalyzed Bruiser', () => {
  it('heals by itself anywhere, and no vehicle runs it over', () => {
    const w = field([FACTION_CHEMICAL, FACTION_MECHANICAL]);
    const b = quiet(w, 0, 'catalyzedBruiser', 60, 60);
    w.hp[b] = 100;
    steps(w, 15 * 10);
    expect(w.hp[b]!).toBeGreaterThan(140);
    const tank = quiet(w, 1, 'bulwark', 54, 60);
    w.applyCommand({ kind: CMD_MOVE, units: [b], x: at(48), y: at(60) });
    w.order[tank] = 1;
    steps(w, 15 * 6);
    expect(w.alive[b]).toBe(1);
  });

  it('has to come close to hit, and hits hard', () => {
    const w = field([FACTION_CHEMICAL, FACTION_CIVIL]);
    w.addUnit(0, unit('catalyzedBruiser'), at(60), at(60));
    const far = quiet(w, 1, 'compactor', 66, 60);
    const full = w.hp[far]!;
    steps(w, 60);
    expect(w.hp[far]).toBe(full);
    const close = quiet(w, 1, 'compactor', 61.3, 60);
    steps(w, 60);
    expect(w.hp[close]!).toBeLessThan(full);
  });
});

describe('the EMP Van', () => {
  const pulse = (w: World, van: number): void => w.applyCommand({ kind: CMD_ABILITY, units: [van] });

  it('switches off enemy vehicles and mechs near it for 6 seconds: no driving, no firing', () => {
    const w = field([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const van = w.addUnit(0, unit('empVan'), at(60), at(60));
    const near = w.addUnit(1, unit('bulwark'), at(63), at(60));
    const far = quiet(w, 1, 'bulwark', 70, 60);
    const man = quiet(w, 1, 'rivetman', 60, 62);
    const friend = quiet(w, 0, 'arcRover', 60, 58);
    pulse(w, van);
    w.step();
    const ev = Array.from({ length: w.events.length / EVENT_STRIDE }, (_, k) => w.events[k * EVENT_STRIDE]);
    expect(ev).toContain(EV_PULSE);
    expect([near, far, man, friend].map((u) => (state(w, u) & STATE_OFF ? 1 : 0))).toEqual([1, 0, 0, 0]);
    const hp = w.hp[van]!;
    const x = w.x[near]!;
    steps(w, COMBAT.emp.ticks - 5);
    expect(w.hp[van]).toBe(hp);
    expect(Math.abs(w.x[near]! - x)).toBeLessThan(F.ONE >> 2);
    steps(w, 60);
    expect(w.hp[van]!).toBeLessThan(hp);
  });

  it('stops a harvester too', () => {
    const w = match([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const [x, y] = near(w, 10, 8);
    const van = w.addUnit(0, unit('empVan'), F.fromInt(x), F.fromInt(y));
    const h = w.addUnit(1, unit('scrapCrawler'), F.fromInt(x + 2), F.fromInt(y));
    pulse(w, van);
    steps(w, 2);
    const at0 = [w.x[h], w.y[h]];
    (w as unknown as { base: { startHarvest(u: number, f: number): void } }).base.startHarvest(h, -1);
    steps(w, COMBAT.emp.ticks - 10);
    expect([w.x[h], w.y[h]]).toEqual(at0);
    steps(w, 60);
    expect([w.x[h], w.y[h]]).not.toEqual(at0);
  });

  it('switches off enemy defenses, and needs 30 seconds before the next pulse', () => {
    const w = match([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const [x, y] = near(w, 10, 0);
    const guns = add(w, 'twinHowitzerTurret', 1, x, y);
    add(w, 'combustionPlant', 1, ...near(w, 10, 8));
    const van = w.addUnit(0, unit('empVan'), F.fromInt(x + 4), F.fromInt(y + 1));
    pulse(w, van);
    const hp = w.hp[van]!;
    const off = (): number => w.base!.writeBuildings()[guns * BUILDING_STRIDE + BS_WORKING]! & 32;
    steps(w, 5);
    expect(off()).toBe(32);
    expect(w.cool[van]!).toBeGreaterThan(COMBAT.emp.cooldownTicks - 10);
    steps(w, COMBAT.emp.ticks - 10);
    expect(w.hp[van]).toBe(hp);
    pulse(w, van); // too soon
    steps(w, 60);
    expect(off()).toBe(0);
    expect(w.hp[van]!).toBeLessThan(hp);
  });

  it('a save made during a pulse carries on the same', () => {
    const w = field([FACTION_ELECTRICAL, FACTION_MECHANICAL]);
    const van = w.addUnit(0, unit('empVan'), at(60), at(60));
    for (let k = 0; k < 4; k++) w.addUnit(1, unit('strider'), at(62), at(58 + k));
    pulse(w, van);
    steps(w, 20);
    reloads(w);
  });
});

describe('the Capacitor Bank', () => {
  /** An Electrical base whose tower needs more power than there is. */
  function dark(bank: boolean): { w: World; foe: number } {
    const w = match([FACTION_ELECTRICAL, FACTION_CIVIL]);
    const [x, y] = near(w, 10, 0);
    add(w, 'arcTower', 0, x, y);
    if (bank) add(w, 'capacitorBank', 0, ...near(w, 10, 8));
    expect(w.base!.players[0]!.powerMade).toBe(0);
    return { w, foe: quiet(w, 1, 'compactor', x + 4, y + 1) };
  }
  const player = (w: World, k: number): number => w.base!.writePlayers()[k]!;

  it('keeps powered defenses firing through a blackout for 30 seconds', () => {
    const none = dark(false);
    const full = none.w.hp[none.foe]!;
    steps(none.w, 90);
    expect(none.w.hp[none.foe]).toBe(full);
    const { w, foe } = dark(true);
    steps(w, 90);
    expect(w.hp[foe]!).toBeLessThan(full);
    expect(player(w, PS_BACKUP)).toBeLessThan(COMBAT.bank.backupTicks - 80);
    steps(w, COMBAT.bank.backupTicks);
    expect(player(w, PS_BACKUP)).toBe(0);
    w.hp[foe] = full;
    steps(w, 90);
    expect(w.hp[foe]).toBe(full);
    // Enough power again: it fills back up.
    add(w, 'turbinePlant', 0, ...near(w, 16, 8));
    steps(w, COMBAT.bank.backupTicks * COMBAT.bank.refillTicks + 10);
    expect(player(w, PS_BACKUP)).toBe(COMBAT.bank.backupTicks);
    expect(w.base!.writePlayers().length).toBe(2 * PLAYER_STRIDE);
  });

  it('Surge makes defenses fire half again as fast for 20 seconds, every 3 minutes', () => {
    const shots = (surge: boolean): number => {
      const w = match([FACTION_ELECTRICAL, FACTION_CIVIL]);
      const [x, y] = near(w, 10, 0);
      const tower = add(w, 'arcTower', 0, x, y);
      const bank = add(w, 'capacitorBank', 0, ...near(w, 10, 8));
      add(w, 'turbinePlant', 0, ...near(w, 16, 8));
      const foe = quiet(w, 1, 'compactor', x + 4, y + 1);
      if (surge) {
        w.applyCommand({ kind: CMD_ABILITY, units: [], target: bank });
        w.applyCommand({ kind: CMD_ABILITY, units: [], target: bank }); // the second does nothing
        expect([player(w, PS_SURGE), player(w, PS_SURGE_COOL)]).toEqual([COMBAT.bank.surgeTicks, COMBAT.bank.cooldownTicks]);
      }
      let n = 0;
      let last = 0;
      for (let t = 0; t < COMBAT.bank.surgeTicks; t++) {
        w.step();
        w.hp[foe] = UNITS[unit('compactor')]!.hp;
        const r = w.base!.buildings[tower]!.reload;
        if (r > last) n++;
        last = r;
      }
      if (surge) reloads(w, 30);
      return n;
    };
    const [plain, fast] = [shots(false), shots(true)];
    expect(fast).toBeGreaterThanOrEqual(Math.floor(plain * 1.35));
  });
});
