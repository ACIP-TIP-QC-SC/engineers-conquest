import { describe, expect, it } from 'vitest';
import { ABOARD, GAS_STRIDE, STATE_CORRODED, STATE_INSIDE, STATE_LOAD_SHIFT, STATE_OVERDRIVE, U_FLAGS, U_STATE, UNIT_STRIDE, World, matchConfig } from '../../src/sim/world';
import { BS_WORKING, BUILDING_STRIDE } from '../../src/sim/base';
import { BUILDINGS, COMBAT, ECONOMY, FACTIONS, FACTION_CHEMICAL, FACTION_CIVIL, FACTION_ELECTRICAL, FACTION_MECHANICAL, MAP_OPEN, OPEN_GROUND, UNITS, WEAPONS } from '../../src/sim/catalog';
import { CMD_ABILITY, CMD_BOARD, CMD_FORCE_FIRE, CMD_GET_OUT, CMD_MOVE, CMD_QUEUE, ORDER_ENTER } from '../../src/sim/commands';
import { CONFIG } from '../../src/sim/config';
import * as F from '../../src/sim/fixed';
import { B_DONE } from '../../src/sim/placement';
import './flat-city';

/** Step 4B2: Chemical Engineering. Gas and masks, sprays, Corrode, Stim, the Fume Carrier and its buildings. */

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
const hpOf = (s: string): number => UNITS[unit(s)]!.hp;

/** Two sides on open ground without bases: Chemical against Mechanical unless told otherwise. */
function field(sides: [number, number] = [FACTION_CHEMICAL, FACTION_MECHANICAL], fog = 0): World {
  return new World(3, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), sides, { kind: 'lab', map: MAP_OPEN, opponent: 0, armies: [[], []], fog });
}

function match(sides: [number, number] = [FACTION_CHEMICAL, FACTION_MECHANICAL], fog = 0): World {
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(), sides, { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog });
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

const gassed = (w: World, viewer = -1): number => w.writeGas(viewer).length / GAS_STRIDE;

function state(w: World, u: number, viewer = -1): number {
  const out = new Int32Array(w.unitCount * UNIT_STRIDE);
  w.writeUnits(out, viewer);
  return out[u * UNIT_STRIDE + U_STATE]!;
}

function reloads(w: World, n = 200): void {
  const again = World.fromSave(JSON.parse(JSON.stringify(w.saveState())));
  expect(again.checksum()).toBe(w.checksum());
  steps(w, n);
  steps(again, n);
  expect(again.checksum()).toBe(w.checksum());
}

describe('gas', () => {
  it('does 10 damage a second to soldiers without a mask, for 5 seconds, and nothing to masks or vehicles', () => {
    const w = field();
    const man = quiet(w, 1, 'exoTrooper', 60, 60);
    const tank = quiet(w, 1, 'bulwark', 61, 61.5);
    const mine = quiet(w, 0, 'maskedTrooper', 59.5, 60.5);
    w.layGas(0, at(60.5), at(60.5), 2048);
    expect(gassed(w)).toBeGreaterThan(8);
    steps(w, 15);
    expect(hpOf('exoTrooper') - w.hp[man]!).toBeGreaterThanOrEqual(8);
    expect(hpOf('exoTrooper') - w.hp[man]!).toBeLessThanOrEqual(12);
    steps(w, 100);
    const lost = hpOf('exoTrooper') - w.hp[man]!;
    expect(lost).toBeGreaterThanOrEqual(45);
    expect(lost).toBeLessThanOrEqual(55);
    expect([w.hp[tank], w.hp[mine]]).toEqual([hpOf('bulwark'), hpOf('maskedTrooper')]);
    expect(gassed(w)).toBe(0);
    expect(w.gas.every((v) => v === 0)).toBe(true);
  });

  it('clouds on top of each other do no more damage, and a new one makes the old last longer', () => {
    const lost = (clouds: number): number => {
      const w = field();
      const man = quiet(w, 1, 'exoTrooper', 60.5, 60.5);
      for (let k = 0; k < clouds; k++) w.layGas(0, at(60.5), at(60.5), 1024);
      steps(w, 90);
      return hpOf('exoTrooper') - w.hp[man]!;
    };
    expect(lost(5)).toBe(lost(1));
    const w = field();
    w.layGas(0, at(60.5), at(60.5), 1024);
    const n = gassed(w);
    steps(w, 60);
    w.layGas(0, at(60.5), at(60.5), 1024);
    steps(w, 40);
    expect(gassed(w)).toBe(n);
  });

  it('two Chemical sides are both immune', () => {
    const w = field([FACTION_CHEMICAL, FACTION_CHEMICAL]);
    const man = quiet(w, 1, 'sprayer', 60, 60);
    w.layGas(0, at(60), at(60), 2048);
    steps(w, 60);
    expect(w.hp[man]).toBe(hpOf('sprayer'));
  });

  it('counts for the side that laid it when it kills', () => {
    const w = field();
    const man = quiet(w, 1, 'rivetman', 60.5, 60.5);
    w.hp[man] = 5;
    w.layGas(0, at(60.5), at(60.5), 1024);
    steps(w, 20);
    expect(w.alive[man]).toBe(0);
    expect(w.base!.players[0]!.killed).toBe(1);
  });

  it('shows only where the player sees, and reloads exactly from a save', () => {
    const w = field(undefined, 1);
    quiet(w, 0, 'maskedTrooper', 30.5, 30.5);
    quiet(w, 1, 'exoTrooper', 90.5, 90.5);
    steps(w, 6);
    w.layGas(0, at(90.5), at(90.5), 1024);
    expect(gassed(w)).toBeGreaterThan(0);
    expect(gassed(w, 0)).toBe(0);
    expect(gassed(w, 1)).toBe(gassed(w));
    w.layGas(0, at(30.5), at(30.5), 1024);
    expect(gassed(w, 0)).toBe(gassed(w, 1));
    reloads(w, 100);
  });
});

describe('sprays', () => {
  it('hit every enemy in the cone, not those behind or beside it, and leave gas', () => {
    const w = field();
    const front = [quiet(w, 1, 'exoTrooper', 62, 60), quiet(w, 1, 'exoTrooper', 62.6, 60.6)];
    const side = quiet(w, 1, 'exoTrooper', 60, 62.4);
    const back = quiet(w, 1, 'exoTrooper', 57.5, 60);
    const friend = quiet(w, 0, 'maskedTrooper', 61.2, 60.1);
    const spray = weaponOf('sprayer');
    w.launch(at(60), at(60), w.x[front[0]!]!, w.y[front[0]!]!, front[0]!, spray, 0, 0, -1);
    w.step();
    w.step();
    const hit = Math.trunc((spray.damage * 150) / 100);
    for (const u of front) expect(hpOf('exoTrooper') - w.hp[u]!).toBeGreaterThanOrEqual(hit);
    expect([w.hp[side], w.hp[back]]).toEqual([hpOf('exoTrooper'), hpOf('exoTrooper')]);
    expect(w.hp[friend]).toBe(hpOf('maskedTrooper'));
    expect(gassed(w)).toBeGreaterThan(0);
  });

  it('Force fire sprays friends too', () => {
    const w = field();
    const mine = w.addUnit(0, unit('sprayer'), at(60), at(60));
    const friend = quiet(w, 0, 'maskedTrooper', 62, 60);
    w.reload[mine] = 0;
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: [mine], x: at(62.5), y: at(60) });
    steps(w, 30);
    expect(w.hp[friend]).toBeLessThan(hpOf('maskedTrooper'));
    expect(w.hp[mine]).toBe(hpOf('sprayer'));
  });

  it('do triple damage to a soldier inside a Pillbox, one at a time', () => {
    const w = match([FACTION_CHEMICAL, FACTION_CIVIL]);
    const box = add(w, 'pillbox', 1, 60, 60);
    const men = [0, 1].map(() => {
      const u = quiet(w, 1, 'hardhat', 61, 61);
      w.inside[u] = box;
      return u;
    });
    const spray = weaponOf('sprayer');
    w.base!.hurtBuilding(box, spray, 100, 0);
    expect(hpOf('hardhat') - w.hp[men[0]!]!).toBe(Math.trunc((spray.damage * 150 * 300) / 10000));
    expect(w.hp[men[1]!]).toBe(hpOf('hardhat'));
    // Other weapons don't get in.
    w.base!.hurtBuilding(box, weaponOf('acidGrenadier'), 100, 0);
    expect(w.hp[men[1]!]).toBe(hpOf('hardhat'));
    // Six Sprayers empty it before they break it.
    const six = Array.from({ length: 6 }, (_, k) => w.addUnit(0, unit('sprayer'), at(58), at(58.5 + k * 0.7)));
    for (const u of six) w.hp[u] = 1000;
    for (let t = 0; t < 400 && men.some((u) => w.alive[u]); t++) w.step();
    expect(men.some((u) => w.alive[u])).toBe(false);
    expect(w.base!.standing(box)).toBe(true);
  });

  it('a Vapor Sprayer gasses soldiers that come near, with power only', () => {
    for (const power of [true, false]) {
      const w = match();
      if (power) add(w, 'biogasDigester', 0, 20, 60);
      add(w, 'vaporSprayer', 0, 57, 60);
      const man = quiet(w, 1, 'exoTrooper', 62, 61);
      steps(w, 40);
      expect(w.hp[man]! < hpOf('exoTrooper'), String(power)).toBe(power);
      expect(gassed(w) > 0).toBe(power);
    }
  });
});

describe('Corrode', () => {
  it('makes a unit take 25% more from everything for 10 seconds', () => {
    const w = field();
    const tank = quiet(w, 1, 'bulwark', 60, 60);
    const shell = weaponOf('bulwark');
    const plain = Math.trunc((shell.damage * 110) / 100);
    const hit = (): number => {
      const before = w.hp[tank]!;
      w.hurtUnit(tank, shell, 100, 0);
      return before - w.hp[tank]!;
    };
    expect(hit()).toBe(plain);
    w.hurtUnit(tank, weaponOf('acidGrenadier'), 100, 0);
    expect(hit()).toBe(Math.trunc((plain * 125) / 100));
    expect(state(w, tank) & STATE_CORRODED).toBe(STATE_CORRODED);
    steps(w, COMBAT.corrode.ticks + 1);
    expect(state(w, tank) & STATE_CORRODED).toBe(0);
    expect(hit()).toBe(plain);
  });

  it('weakens buildings too, and reloads exactly', () => {
    const w = match();
    const id = add(w, 'fabricationBay', 1, 60, 60);
    const b = w.base!.buildings[id]!;
    const shell = weaponOf('bulwark');
    const hit = (): number => {
      const before = b.hp;
      w.base!.hurtBuilding(id, shell, 100, 0);
      return before - b.hp;
    };
    const plain = hit();
    w.base!.hurtBuilding(id, weaponOf('acidGrenadier'), 100, 0);
    expect(hit()).toBe(Math.trunc((plain * 125) / 100));
    expect(w.base!.writeBuildings()[id * BUILDING_STRIDE + BS_WORKING]! & 16).toBe(16);
    reloads(w);
    expect(hit()).toBe(plain);
  });

  it('a Decon Bay washes it off its own units, and clears enemy gas', () => {
    const w = match([FACTION_CHEMICAL, FACTION_CHEMICAL]);
    const bay = add(w, 'deconBay', 0, 60, 60);
    const near = quiet(w, 0, 'maskedTrooper', 65, 61);
    const far = quiet(w, 0, 'maskedTrooper', 75, 61);
    const foe = quiet(w, 1, 'fumeCarrier', 65, 65);
    const all = [near, far, foe];
    const acid = (): number[] => {
      for (const u of all) w.corroded[u] = w.tick + 1000;
      w.layGas(1, at(65), at(61), 1024);
      steps(w, 20);
      return all.map((u) => (w.corroded[u]! > w.tick ? 1 : 0));
    };
    expect(acid()).toEqual([1, 1, 1]); // no power
    expect(gassed(w)).toBeGreaterThan(0);
    add(w, 'biogasDigester', 0, 20, 60);
    expect(acid()).toEqual([0, 1, 1]);
    expect(gassed(w)).toBe(0);
    expect(w.base!.standing(bay)).toBe(true);
  });
});

describe('Scrubber Tower', () => {
  it('clears enemy gas within 6 tiles, but not its own side\'s', () => {
    const w = match([FACTION_CHEMICAL, FACTION_CHEMICAL]);
    add(w, 'biogasDigester', 0, 20, 60);
    add(w, 'scrubberTower', 0, 60, 60);
    w.layGas(1, at(64), at(61), 1024);
    w.layGas(1, at(60), at(74), 1024);
    w.layGas(0, at(58), at(61), 1024);
    expect([w.gasAt(1, at(64), at(61)), w.gasAt(1, at(60), at(74)), w.gasAt(0, at(58), at(61))]).toEqual([true, true, true]);
    steps(w, 8);
    expect([w.gasAt(1, at(64), at(61)), w.gasAt(1, at(60), at(74)), w.gasAt(0, at(58), at(61))]).toEqual([false, true, true]);
  });
});

describe('Stim', () => {
  it('makes Stim Runners half as fast again for 6 seconds, at no cost in HP', () => {
    const run = (stim: boolean): number => {
      const w = field();
      const men = [0, 1, 2].map((k) => w.addUnit(0, unit('stimRunner'), at(30), at(60 + k)));
      w.applyCommand({ kind: CMD_MOVE, units: men, x: at(100), y: at(61) });
      steps(w, 30);
      const from = w.x[men[1]!]!;
      if (stim) w.applyCommand({ kind: CMD_ABILITY, units: men });
      expect((state(w, men[1]!) & STATE_OVERDRIVE) !== 0).toBe(stim);
      steps(w, COMBAT.stim.ticks);
      expect(w.hp[men[1]!]).toBe(hpOf('stimRunner'));
      expect(w.drive[men[1]!]).toBe(0);
      return w.x[men[1]!]! - from;
    };
    const ratio = run(true) / run(false);
    expect(ratio).toBeGreaterThan(1.35);
    expect(ratio).toBeLessThan(1.55);
  });
});

describe('Fume Carrier', () => {
  /** A carrier with `n` soldiers beside it, told to climb in. */
  function loaded(n: number): { w: World; car: number; men: number[] } {
    const w = field();
    const car = w.addUnit(0, unit('fumeCarrier'), at(60), at(60));
    const men = Array.from({ length: n }, (_, k) => w.addUnit(0, unit('maskedTrooper'), at(55), at(57 + k)));
    w.applyCommand({ kind: CMD_BOARD, units: men, target: car });
    return { w, car, men };
  }

  it('takes 5 soldiers and no more, hidden and safe inside', () => {
    const { w, car, men } = loaded(7);
    expect(men.filter((u) => w.order[u] === ORDER_ENTER)).toHaveLength(5);
    steps(w, 100);
    const inside = men.filter((u) => w.inside[u] === ABOARD + car);
    expect(inside).toHaveLength(5);
    expect(state(w, car) >> STATE_LOAD_SHIFT).toBe(5);
    expect(state(w, inside[0]!) & STATE_INSIDE).toBe(STATE_INSIDE);
    // The enemy learns neither who is inside nor how many.
    expect(state(w, car, 1) >> STATE_LOAD_SHIFT).toBe(0);
    const out = new Int32Array(w.unitCount * UNIT_STRIDE);
    w.writeUnits(out, 1);
    expect(out[inside[0]! * UNIT_STRIDE + U_FLAGS]).toBe(0);
    reloads(w);
  });

  it('carries them and lets them out beside it', () => {
    const { w, car, men } = loaded(5);
    steps(w, 100);
    w.applyCommand({ kind: CMD_MOVE, units: [car], x: at(90), y: at(60) });
    steps(w, 300);
    expect(w.x[car]! >> 10).toBeGreaterThan(87);
    w.applyCommand({ kind: CMD_GET_OUT, units: [car] });
    for (const u of men) {
      expect(w.inside[u]).toBe(-1);
      expect(F.distance(w.x[u]!, w.y[u]!, w.x[car]!, w.y[car]!)).toBeLessThan(at(1.5));
    }
    steps(w, 30);
    const spots = new Set(men.map((u) => `${w.x[u]! >> 8},${w.y[u]! >> 8}`));
    expect(spots.size).toBe(5);
  });

  it('when it is destroyed they get out with half their HP', () => {
    const { w, car, men } = loaded(3);
    steps(w, 100);
    w.hurtUnit(car, weaponOf('bulwark'), 10_000, 1);
    expect(w.alive[car]).toBe(0);
    for (const u of men) expect([w.alive[u], w.inside[u], w.hp[u]]).toEqual([1, -1, hpOf('maskedTrooper') >> 1]);
  });

  it('soldiers on their way stop when it is gone, and enemies cannot board', () => {
    const { w, car, men } = loaded(2);
    steps(w, 5);
    w.hurtUnit(car, weaponOf('bulwark'), 10_000, 1);
    steps(w, 5);
    expect(men.map((u) => [w.inside[u], w.order[u] === ORDER_ENTER])).toEqual([[-1, false], [-1, false]]);
    const other = field();
    const theirs = other.addUnit(1, unit('strider'), at(60), at(60));
    const man = other.addUnit(0, unit('maskedTrooper'), at(58), at(60));
    other.applyCommand({ kind: CMD_BOARD, units: [man], target: theirs });
    expect(other.order[man]).not.toBe(ORDER_ENTER);
  });

  it('leaves a trail of gas for 8 seconds', () => {
    const w = field();
    const car = w.addUnit(0, unit('fumeCarrier'), at(40), at(60));
    w.applyCommand({ kind: CMD_MOVE, units: [car], x: at(80), y: at(60) });
    steps(w, 20);
    w.applyCommand({ kind: CMD_ABILITY, units: [car] });
    steps(w, 60);
    expect(gassed(w)).toBeGreaterThan(15);
    expect(w.hp[car]).toBe(hpOf('fumeCarrier'));
    reloads(w, 100);
    steps(w, 100);
    expect(gassed(w)).toBe(0);
  });
});

describe('the Chemical side', () => {
  it('trains soldiers 25% faster for the same price', () => {
    const took = (faction: number, camp: string, plant: string, who: string): number => {
      const w = match([faction, FACTION_CIVIL]);
      const [hx, hy] = [w.base!.buildings[0]!.tx, w.base!.buildings[0]!.ty];
      add(w, plant, 0, hx + 6, hy);
      const id = add(w, camp, 0, hx + 6, hy + 4);
      const before = w.base!.players[0]!.cScrap;
      w.applyCommand({ kind: CMD_QUEUE, units: [], target: id, unit: unit(who) });
      let t = 0;
      while (w.base!.buildings[id]!.queue.length > 0 && t < 1000) {
        w.step();
        t++;
      }
      expect(before - w.base!.players[0]!.cScrap).toBe(UNITS[unit(who)]!.cost * 100);
      return t;
    };
    expect(took(FACTION_CHEMICAL, 'musterHall', 'biogasDigester', 'acidGrenadier')).toBe(300 / 5);
    expect(took(FACTION_ELECTRICAL, 'lineworkerDepot', 'turbinePlant', 'coilgunner')).toBe(400 / 4);
  });

  it('has buildings with 20% less HP than Mechanical\'s of the same role', () => {
    const hp = (f: number, role: string): number => BUILDINGS.find((b) => b.faction === f && b.role === role)!.hp;
    for (const role of ['hq', 'power', 'refinery', 'barracks', 'factory', 'radar', 'repair', 'lab']) {
      expect(hp(FACTION_CHEMICAL, role), role).toBe((hp(FACTION_MECHANICAL, role) * 4) / 5);
    }
    expect(FACTIONS[FACTION_CHEMICAL]!.masked).toBe(1);
    expect(BUILDINGS.filter((b) => b.faction === FACTION_CHEMICAL)).toHaveLength(12);
  });

  it('as the computer: starts built up with a Vapor Sprayer and two barracks, trains and attacks', () => {
    const w = new World(1, ECONOMY.unitCap, 'match', matchConfig(), [FACTION_MECHANICAL, FACTION_CHEMICAL]);
    const b = w.base!;
    const ids = b.buildings.filter((x) => x.owner === 1).map((x) => BUILDINGS[x.type]!.id);
    expect(ids).toEqual(expect.arrayContaining(['processControlCenter', 'biogasDigester', 'leachRefinery', 'musterHall', 'tankerDepot', 'vaporSprayer']));
    expect(ids.filter((s) => s === 'musterHall')).toHaveLength(2);
    expect(b.lowPower(1)).toBe(false);
    steps(w, 15 * 60 * 6);
    expect(b.players[1]!.built).toBeGreaterThan(20);
    expect(b.aiWaves[1]).toBeGreaterThan(0);
  });

  it('a big fight with gas, acid and garrisons gives the same result twice, and reloads mid-battle', () => {
    const start = (): World =>
      new World(5, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [FACTION_CHEMICAL, FACTION_CIVIL], {
        kind: 'lab',
        map: MAP_OPEN,
        opponent: 1,
        armies: [
          [[unit('maskedTrooper'), 20], [unit('sprayer'), 20], [unit('acidGrenadier'), 10]],
          [[unit('hardhat'), 40], [unit('compactor'), 4]],
        ],
        fog: 1,
      });
    const [a, b] = [start(), start()];
    steps(a, 400);
    steps(b, 400);
    expect(gassed(a)).toBeGreaterThan(0);
    expect(b.checksum()).toBe(a.checksum());
    reloads(a);
  });
});
